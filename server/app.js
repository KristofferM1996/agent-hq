'use strict';
// Agent Office application: watches session logs, keeps sessions and requests, serves the web app and API.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { VERSION, PROVIDERS, readJSON, writeJSONAtomic, ensureHookSecret, readHookSecret } = require('./config');
const employees = require('./employees');
const { redactLabel, notificationText } = require('./privacy');
const { ApprovalQueue, OPEN } = require('./approvals');
const { SessionStore } = require('./sessions');
const { History } = require('./history');
const { DecisionLog } = require('./decisions');
const { Tailer, readHead } = require('./tailer');
const { discover, logRoots, sourceFolders } = require('./discovery');
const { LogWatcher } = require('./watch');
const hooks = require('./hooks');
const { createGuard, secureHeaders, sameSecret } = require('./security');
const { base } = require('./parsers/util');
const PARSERS = { 'claude-code': require('./parsers/claude'), 'codex': require('./parsers/codex'), 'antigravity': require('./parsers/antigravity') };

const STATIC_RE = /^\/(office\.css|favicon\.svg|js\/[\w-]+\.js|vendor\/[\w.-]+\.(?:js|txt))$/;
const TYPES = { '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8' };

function createApp({ paths, port, appDir, clock = Date.now, freshMs = 6 * 3600e3, approvalTtlMs = 100e3, catchUpBytes = 256 * 1024, log = () => { } }) {
  const webDir = path.join(appDir, 'web');
  const configFile = path.join(paths.data, 'config.json');
  const problems = {};                  // what the user should know about: id -> text
  const savedConfig = fs.existsSync(configFile) ? readJSON(configFile, null) : employees.DEFAULT_CONFIG;
  let config = employees.normalize(savedConfig);
  if (!savedConfig || employees.validate(config).length) {
    // The privacy rules can't be read, so nothing is shown until the user has looked at the settings.
    config = employees.normalize({ ...employees.DEFAULT_CONFIG, privacy: { mode: true, hideProjects: true } });
    problems.config = 'Your saved settings are damaged, so the default team is used and privacy mode is on. Check Settings and save to replace them.';
  }
  // Settings from an older version: save them once with the new agent IDs.
  else if (Array.isArray(savedConfig.employees) && savedConfig.employees.some((e, i) => e && config.employees[i] && e.id !== config.employees[i].id)) { try { writeJSONAtomic(configFile, config); } catch (e) { problems.config = `Settings could not be saved (${e.code || e.message}).`; } }
  const getConfig = () => config;

  const guard = createGuard(port);
  let hookSecret = ensureHookSecret(paths.data);
  // On a mismatch the file is read again, in case Setup replaced it while the connector was running.
  function hookSecretOk(v) {
    if (sameSecret(v, hookSecret)) return true;
    const now = readHookSecret(paths.data);
    if (now && now !== hookSecret) { hookSecret = now; return sameSecret(v, hookSecret); }
    return false;
  }
  const approvals = new ApprovalQueue({ clock, ttlMs: approvalTtlMs });
  const store = new SessionStore({ getConfig, approvals, clock, freshMs });
  const history = new History(paths.data, { clock });
  const decisions = new DecisionLog(paths.data, clock);
  const tails = new Map();     // file -> { tailer, parser, ctx, id, resets }
  const clients = new Set();
  const lastSeen = {};
  let timer = null, stopped = false, ticks = 0, scans = 0;

  /* ---------- views sent to the browser (privacy applied here, on the server) ---------- */
  const hidden = s => config.privacy.mode || s.visibility !== 'visible';
  function sessionView(s, now) {
    const priv = hidden(s), hideProj = config.privacy.hideProjects;
    return {
      key: s.key, provider: s.provider, providerName: PROVIDERS[s.provider] || s.provider, sessionId: s.sessionId, appLabel: s.appLabel,
      project: hideProj ? 'Hidden project' : s.visibility === 'confidential' ? 'Confidential' : s.visibility === 'unverified' ? 'Folder not known yet' : (s.project || ''), hasFolder: !!(s.cwd || s.project), cwd: hideProj || priv ? '' : s.cwd, observedModel: s.observedModel,
      employeeId: s.employeeId, visibility: s.visibility, kind: s.kind, label: redactLabel(s.kind, s.label, priv), ts: s.ts, lastTs: s.lastTs,
      status: store.status(s, now), certainty: store.certainty(s, now), failure: s.failure, pending: approvals.openCount(s.key), completions: s.completions, failures: s.failures, helpers: s.helpers,
      task: priv ? '' : s.task, command: priv ? '' : s.command,
      files: priv ? [] : [...s.files].reverse().map(([name, f]) => ({ name, op: f.op, ts: f.ts })), fileCount: s.files.size,
      events: s.events.slice(-25).reverse().map(e => ({ ts: e.ts, seq: e.seq, kind: e.kind, label: redactLabel(e.kind, e.label, priv) }))
    };
  }
  function requestView(r) {
    const priv = config.privacy.mode || r.confidential;
    const show = !priv || r.revealed;
    return {
      id: r.id, kind: r.kind, state: r.state, answerable: r.answerable, sessionKey: r.sessionKey, sessionId: r.sessionId, provider: r.provider,
      providerName: PROVIDERS[r.provider] || r.provider, employeeId: r.employeeId, project: config.privacy.hideProjects ? 'Hidden project' : r.confidential && !show ? 'Confidential' : r.project,
      cwd: show && !config.privacy.hideProjects ? r.cwd : '', tool: r.tool, label: r.label, commandHash: r.commandHash, needsReveal: priv && !r.revealed && !r.cleared,
      command: show ? r.command : null, input: show ? r.input : null,
      createdAt: r.createdAt, expiresAt: r.expiresAt, decidedAt: r.decidedAt, deliveredAt: r.deliveredAt, confirmedAt: r.confirmedAt, closedAt: r.closedAt, decision: r.decision, note: r.note
    };
  }
  function sources() {
    const f = sourceFolders(paths), out = {};
    for (const p of Object.keys(f)) out[p] = { ...f[p], sessions: [...store.sessions.values()].filter(s => s.provider === p && s.visibility !== 'excluded').length, last: lastSeen[p] || null };
    return out;
  }
  // Every open request is sent, however many there are. Only closed ones are limited.
  function requestList() { let closed = 0; return approvals.all().filter(r => OPEN.has(r.state) || closed++ < 100).map(requestView); }
  function problemList() {
    const p = { ...problems };
    if (history.error) p.history = `Activity history could not be saved (${history.error}).`;
    if (decisions.error) p.decisions = `The decision log could not be saved (${decisions.error}).`;
    return Object.entries(p).map(([id, text]) => ({ id, text }));
  }
  function state() {
    const now = clock();
    const sess = [...store.sessions.values()].filter(s => s.visibility !== 'excluded').map(s => sessionView(s, now));
    const emp = {};
    for (const e of config.employees) if (!e.founder) emp[e.id] = { status: store.employeeStatus(e.id, now) };
    return {
      version: VERSION, now, providers: PROVIDERS, desks: employees.DESKS, config, hooks: hooks.installed(paths.claude, appDir),
      employees: emp, sessions: sess, requests: requestList(), sources: sources(), clients: clients.size, problems: problemList()
    };
  }
  // A browser that went away, or stopped reading, is dropped instead of taking the connector down.
  function send(res, text) {
    if (res.destroyed || res.writableEnded || res.writableLength > 16e6) { clients.delete(res); res.destroy(); return; }
    try { res.write(text); } catch { clients.delete(res); }
  }
  function broadcast(msg) { if (!clients.size) return; const line = `data: ${JSON.stringify(msg)}\n\n`; for (const res of [...clients]) send(res, line); }
  function schedule() { if (timer || stopped || !clients.size) return; timer = setTimeout(() => { timer = null; broadcast({ type: 'state', state: state() }); }, 250); }
  store.on('change', schedule);
  approvals.on('change', schedule);
  approvals.on('new', r => {
    const e = config.employees.find(x => x.id === r.employeeId);
    broadcast({ type: 'alert', id: r.id, employeeId: r.employeeId, answerable: r.answerable, ...notificationText(e, r) });
  });
  // Decision log: your decisions, requests that expired unanswered, and approvals the session then acted on.
  function decisionMeta(r) {
    const e = config.employees.find(x => x.id === r.employeeId);
    const conf = !!(r.confidential || (e && e.confidential));
    return {
      requestId: r.id, employeeId: r.employeeId, employee: e ? (e.name ? `${e.name} (${e.role})` : e.role) : null, provider: r.provider, sessionKey: r.sessionKey, sessionId: r.sessionId,
      project: conf ? null : r.project, cwd: conf ? null : r.cwd, tool: r.tool, confidential: conf,
      command: conf ? null : r.command, input: conf ? null : r.input, commandHash: r.commandHash, requestedAt: r.createdAt
    };
  }
  store.on('outcome', (s, what) => history.outcome(s.employeeId, what));
  approvals.on('expired', (r, note) => { if (r.kind === 'approval' && r.answerable) decisions.record({ type: 'expired', result: 'expired', note, ...decisionMeta(r) }); schedule(); });
  approvals.on('confirmed', r => { decisions.record({ type: 'confirmed', result: 'continued', requestId: r.id, employeeId: r.employeeId, provider: r.provider, sessionKey: r.sessionKey, confirmedAt: r.confirmedAt }); schedule(); });
  function decisionView(e) {
    const v = { ...e };
    if (config.privacy.mode) { v.command = null; v.input = null; v.cwd = null; v.hidden = !e.confidential && e.command != null; }
    if (config.privacy.hideProjects) { v.project = e.project == null ? null : 'Hidden project'; v.cwd = null; }
    return v;
  }

  /* ---------- following logs ---------- */
  let scannedAt = 0;
  function scan() {
    const seen = new Set(), first = scans === 0; scannedAt = Date.now();
    for (const d of discover(paths, { freshMs, now: clock(), quick: scans++ % 12 !== 0, known: [...tails.keys()] })) {
      seen.add(d.file);
      if (!tails.has(d.file)) follow(d, first);
    }
    for (const f of [...tails.keys()]) if (!seen.has(f)) tails.delete(f);
  }
  // Start following a log. Of a long one only the end is read, plus the start, which holds the folder the privacy
  // rules need. Lines from before now set the state but raise no alerts, also when an old conversation is resumed.
  function follow(d, first) {
    const parser = PARSERS[d.provider], t = { parser, tailer: new Tailer(d.file), ctx: parser.newContext(), id: { provider: d.provider, sessionId: d.sessionId, appLabel: d.appLabel }, resets: 0 };
    tails.set(d.file, t);
    if (d.size > catchUpBytes) {
      const head = readHead(d.file, parser, parser.newContext());
      for (const k of ['home', 'cwd', 'project', 'model', 'sessionId']) if (head[k]) t.ctx[k] = head[k];
      for (const f of head.folders) t.ctx.folders.add(f);
      t.tailer.startFromTail(d.size, catchUpBytes);
    }
    readTail(t, first || d.size > catchUpBytes ? Infinity : clock() - 60e3);
    store.resumeQuestion(sessionOf(t));
  }
  // The session may have been forgotten after hours of silence, so it is looked up again each time.
  function sessionOf(t) {
    const s = store.ensure(t.id);
    store.meta(s, { cwd: t.ctx.home, project: base(t.ctx.home), folders: t.ctx.folders, model: t.ctx.model });
    return s;
  }
  // oldBefore: lines written before this time are history.
  function readTail(t, oldBefore = 0) {
    for (let i = 0; i < 4; i++) {                       // at most 4 MB per file per tick
      const { objects, more } = t.tailer.read();
      if (t.tailer.resets !== t.resets) { t.resets = t.tailer.resets; t.ctx = t.parser.newContext(); oldBefore = clock() - 60e3; }   // the file was replaced
      if (objects.length) {
        const events = [];
        for (const o of objects) { try { for (const e of t.parser.parse(o, t.ctx)) events.push(e); } catch { t.tailer.badLines++; } }
        const s = sessionOf(t);
        if (events.length) {
          const old = events.filter(e => e.ts < oldBefore);
          store.ingest(s, old, { catchUp: true });
          store.ingest(s, old.length ? events.filter(e => e.ts >= oldBefore) : events);
          if (s.visibility !== 'excluded') for (const e of events) lastSeen[t.id.provider] = Math.max(lastSeen[t.id.provider] || 0, e.ts);
        }
      }
      if (!more) break;
    }
  }
  // When the system says a log has changed, it is read at once. Several changes in a row are read together.
  const changed = new Set(); let soon = null;
  const watcher = new LogWatcher(logRoots(paths), file => { changed.add(file); if (!soon && !stopped) soon = setTimeout(readChanged, 100); });
  function readChanged() {
    soon = null; const files = [...changed]; changed.clear();
    // Other files the tools write may change often, so a search for new logs is made at most every other second.
    if (Date.now() - scannedAt > 2000 && files.some(f => !tails.has(f) && !ignored(f))) scan();
    for (const f of files) if (tails.has(f)) readTail(tails.get(f));
  }
  // Helper transcripts change often but are not followed, so they don't start a search for new logs.
  const ignored = f => f.startsWith(path.join(paths.claude, 'projects') + path.sep) && path.relative(path.join(paths.claude, 'projects'), f).split(path.sep).length !== 2;
  // Every log is also checked regularly: each second, or each third where changes are reported. Logs that have been
  // quiet for ten minutes are checked a fifth as often.
  function tick() {
    ticks++;
    for (const [f, t] of tails) { const every = (watcher.covers(f) ? 3 : 1) * (clock() - t.tailer.mtime < 10 * 60e3 ? 1 : 5); if (ticks % every === 0) readTail(t); }
  }

  /* ---------- provider hooks (Claude Code) ---------- */
  function hookEvent(o, res) {
    const sid = String((o && o.session_id) || '').slice(0, 200) || 'unknown-session';
    const s = store.ensure({ provider: 'claude-code', sessionId: sid });
    // The log decides where the session started. A hook may report a subfolder.
    if (o.cwd) store.meta(s, s.cwd ? { folders: [String(o.cwd)] } : { cwd: String(o.cwd), project: base(o.cwd) });
    const ev = o.hook_event_name;
    const reply = (code, body) => { if (res.writableEnded) return; res.writeHead(code, body ? { 'Content-Type': 'application/json' } : {}); res.end(body ? JSON.stringify(body) : undefined); };
    if (s.visibility === 'excluded') return reply(ev === 'PermissionRequest' ? 200 : 204, ev === 'PermissionRequest' ? {} : null);
    if (ev === 'PermissionRequest') {
      const answerable = config.approveFromOffice && clients.size > 0;
      const input = o.tool_input === undefined ? null : o.tool_input;
      const req = approvals.request(s, s.employeeId, { tool: o.tool_name, input: s.visibility !== 'visible' && !answerable ? null : input, res: answerable ? res : null });
      store.setActivity(s, 'ask', req.label);
      if (!answerable) reply(200, {});
      return;
    }
    if (ev === 'Notification') {
      const msg = String(o.message || '');
      if (/permission/i.test(msg)) { approvals.notice(s, s.employeeId, 'Needs your permission'); store.setActivity(s, 'ask', 'Needs your permission'); }
      else if (/waiting for your input/i.test(msg)) store.setActivity(s, 'idle', 'Waiting for you');
    } else if (ev === 'Stop') { if (s.kind !== 'done') store.setActivity(s, 'done', 'Finished the task'); }
    reply(204);
  }

  /* ---------- config changes ---------- */
  function saveConfig(next) {
    const cfg = employees.normalize(next);
    const errors = employees.validate(cfg);
    if (errors.length) return { ok: false, errors };
    try { writeJSONAtomic(configFile, cfg); }
    catch (e) { return { ok: false, code: 500, errors: [`The settings could not be saved: ${e.code || e.message}. Nothing was changed.`] }; }
    config = cfg; delete problems.config;
    store.reassignAll();
    history.prune(config.retentionDays);
    decisions.prune(config.decisionLogDays);
    schedule();
    return { ok: true, config };
  }

  /* ---------- HTTP ---------- */
  const json = (res, code, body) => { secureHeaders(res, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.writeHead(code); res.end(JSON.stringify(body)); };
  const saved = (res, out) => json(res, out.ok ? 200 : out.code || 400, out);
  function readBody(req, cb) {
    const parts = [];                                   // joined before decoding: a letter like å can be split between two parts
    let size = 0;
    req.on('error', () => { size = Infinity; });
    req.on('data', d => { size += d.length; if (size > 2e6) req.destroy(); else parts.push(d); });
    req.on('end', () => { if (size > 2e6) return; let o = null; try { o = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { } cb(o && typeof o === 'object' && !Array.isArray(o) ? o : null); });
  }
  const server = http.createServer((req, res) => {
    try { handle(req, res); }
    catch (e) { log(`A request failed: ${e.message}`); if (!res.headersSent) json(res, 500, { ok: false, error: 'internal' }); else res.destroy(); }
  });
  function handle(req, res) {
    res.on('error', () => clients.delete(res));
    if (!guard.hostOk(req)) { res.writeHead(403); res.end(); return; }
    let url;
    try { url = new URL(req.url, 'http://localhost'); } catch { res.writeHead(400); res.end(); return; }
    const p = url.pathname;
    // Provider hooks: local programs, never browsers (browsers always send an Origin header on POST).
    if (req.method === 'POST' && p === '/api/hook/claude') {
      // Only hook.js: no browser Origin, our header, and the secret from the data folder.
      if (req.headers.origin || req.headers['x-agent-office'] !== '1' || !hookSecretOk(req.headers['x-agent-office-secret'])) { res.writeHead(403); res.end(); return; }
      return readBody(req, o => (o ? hookEvent(o, res) : (res.writeHead(400), res.end())));
    }
    if (req.method === 'GET' && (p === '/' || p === '/index.html')) {
      return fs.readFile(path.join(webDir, 'index.html'), 'utf8', (err, html) => {
        if (err) { res.writeHead(500); res.end('web/index.html is missing'); return; }
        secureHeaders(res, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-store' });
        res.writeHead(200); res.end(html.replace('<meta name="agent-office-token" content="">', `<meta name="agent-office-token" content="${guard.token}">`));
      });
    }
    if (req.method === 'GET' && STATIC_RE.test(p)) {
      const f = path.join(webDir, ...p.slice(1).split('/'));
      return fs.readFile(f, (err, buf) => {
        if (err) { res.writeHead(404); res.end(); return; }
        secureHeaders(res, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': p.startsWith('/vendor/') ? 'max-age=86400' : 'no-store' });
        res.writeHead(200); res.end(buf);
      });
    }
    if (p === '/health') return json(res, 200, { ok: true, version: VERSION });
    if (!p.startsWith('/api/')) { res.writeHead(404); res.end(); return; }
    if (!guard.tokenOk(req, req.method === 'GET' && p === '/api/events' ? url.searchParams.get('t') : '')) return json(res, 403, { ok: false, error: 'token' });
    if (req.method === 'GET' && p === '/api/events') {
      secureHeaders(res, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.writeHead(200);
      res.write(`retry: 2000\n\ndata: ${JSON.stringify({ type: 'state', state: state() })}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (req.method === 'GET' && p === '/api/state') return json(res, 200, state());
    if (req.method === 'GET' && p === '/api/history/days') return json(res, 200, { days: history.days(), retentionDays: config.retentionDays });
    if (req.method === 'GET' && p === '/api/history') { const d = url.searchParams.has('day') ? history.get(url.searchParams.get('day')) : history.today(); return json(res, d ? 200 : 400, d || { ok: false, error: 'bad_day' }); }
    if (req.method === 'GET' && p === '/api/doctor') {
      const { runChecks, format } = require('./doctor');
      runChecks({ paths, appDir, port, probePort: async () => ({ state: 'agent-office', version: VERSION }) })
        .then(r => json(res, 200, { ok: true, text: format(r), createdAt: r.createdAt, checks: r.checks, problems: r.problems, warnings: r.warnings }), e => json(res, 500, { ok: false, error: String(e.message) }));
      return;
    }
    if (req.method === 'GET' && p === '/api/decisions') return json(res, 200, { entries: decisions.list(300).map(decisionView), days: config.decisionLogDays, folder: decisions.dir });
    // Everything below changes something: it must come from our own page.
    if (!guard.originOk(req)) return json(res, 403, { ok: false, error: 'origin' });
    readBody(req, body => {
      if (!body) return json(res, 400, { ok: false, error: 'bad_json' });
      if (req.method === 'POST' && p === '/api/decide') {
        const r = approvals.get(String(body.id || ''));
        if (r && r.state === 'pending' && (config.privacy.mode || r.confidential) && !r.revealed)
          return json(res, 409, { ok: false, error: 'not_reviewed', message: 'Show the full request before deciding.' });
        const meta = r ? decisionMeta(r) : null;
        const out = approvals.decide({ id: body.id, sessionKey: body.sessionKey, commandHash: body.commandHash, decision: body.decision });
        if (meta) decisions.record({ type: 'decision', decision: body.decision === 'allow' || body.decision === 'deny' ? body.decision : 'invalid', result: out.body.ok ? 'delivered' : out.body.error, by: (config.employees.find(e => e.founder) || {}).id || null, deliveredAt: r.deliveredAt, ...meta });
        return json(res, out.code, out.body);
      }
      if (req.method === 'POST' && p === '/api/reveal') {
        const r = approvals.get(String(body.id || ''));
        if (!r) return json(res, 404, { ok: false, error: 'not_found' });
        if (!r.cleared) r.revealed = true;
        schedule();
        return json(res, 200, { ok: true, request: requestView(r) });
      }
      if (req.method === 'PUT' && p === '/api/config') {
        if (!body.config || !Array.isArray(body.config.employees)) return json(res, 400, { ok: false, errors: ['No settings were sent. Nothing was changed.'] });
        return saved(res, saveConfig(body.config));
      }
      if (req.method === 'POST' && p === '/api/assign') {
        const s = store.sessions.get(String(body.sessionKey || ''));
        if (!s) return json(res, 404, { ok: false, error: 'not_found' });
        if (body.employeeId && body.scope === 'project' && !(s.cwd || s.project)) return json(res, 400, { ok: false, error: 'no_folder', message: 'The folder of this session is not known yet. Assign the session instead.' });
        const next = employees.clone(config);
        next.assignments = employees.assign(next, s, body.employeeId ? String(body.employeeId) : '', body.scope);
        return saved(res, saveConfig(next));
      }
      if (req.method === 'POST' && p === '/api/exclude-session') {
        const s = store.sessions.get(String(body.sessionKey || ''));
        if (!s) return json(res, 404, { ok: false, error: 'not_found' });
        const next = employees.clone(config);
        if (!next.sources.excludeSessions.includes(s.key)) next.sources.excludeSessions.push(s.key);
        return saved(res, saveConfig(next));
      }
      if (req.method === 'POST' && p === '/api/export-samples') {
        const { exportSamples } = require('./samples');
        const out = exportSamples({ paths, config, version: VERSION, now: clock() });
        const dir = path.join(appDir, 'diagnostics'), file = path.join(dir, `log-samples-${new Date(clock()).toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-')}.json`);
        try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(out, null, 1)); } catch (e) { return json(res, 500, { ok: false, error: 'write_failed', message: String(e.message) }); }
        return json(res, 200, { ok: true, file, sessions: Object.values(out.providers).reduce((a, l) => a + l.length, 0), skipped: out.skipped.confidentialOrExcluded });
      }
      if (req.method === 'POST' && p === '/api/decisions/delete') { const n = decisions.deleteAll(), left = decisions.left(); return json(res, 200, { ok: !left, deleted: n, left }); }
      if (req.method === 'POST' && p === '/api/history/delete') { const n = history.deleteAll(), left = history.left(); schedule(); return json(res, 200, { ok: !left, deleted: n, left }); }
      return json(res, 404, { ok: false, error: 'unknown' });
    });
  }

  const intervals = [];
  function start(cb) {
    history.prune(config.retentionDays); decisions.prune(config.decisionLogDays);
    server.listen(port, '127.0.0.1', () => {
      scan(); watcher.refresh();
      intervals.push(setInterval(tick, 1000), setInterval(() => { scan(); watcher.refresh(); }, 5000), setInterval(schedule, 15000),
        setInterval(() => { const st = {}; for (const e of config.employees) if (!e.founder) st[e.id] = store.employeeStatus(e.id); history.sample(st); }, 15000),
        setInterval(() => history.save(), 60000), setInterval(() => { store.prune(); history.prune(config.retentionDays); decisions.prune(config.decisionLogDays); }, 10 * 60000),
        setInterval(() => { for (const c of [...clients]) send(c, ': ping\n\n'); }, 20000));
      intervals.forEach(i => i.unref && i.unref());
      if (cb) cb();
    });
    return server;
  }
  function stop(cb) {
    stopped = true;
    intervals.forEach(clearInterval); clearTimeout(timer); timer = null; clearTimeout(soon); watcher.close();
    approvals.closeAll('Agent Office stopped.');
    history.save();
    for (const c of clients) c.end();
    clients.clear();
    server.close(cb);
    // Give the last replies a moment, then close connections that browsers keep open.
    const close = setTimeout(() => { if (server.closeAllConnections) server.closeAllConnections(); }, 300);
    if (close.unref) close.unref();
  }
  return { get hookSecret() { return hookSecret; }, decisions, server, start, stop, store, approvals, history, guard, state, scan, tick, hookEvent, saveConfig, getConfig, clients };
}

module.exports = { createApp };
