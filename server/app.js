'use strict';
// Agent Office application: watches session logs, keeps sessions and requests, serves the web app and API.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { VERSION, PROVIDERS, readJSON, writeJSONAtomic, ensureHookSecret, readHookSecret } = require('./config');
const employees = require('./employees');
const { redactLabel, notificationText } = require('./privacy');
const { ApprovalQueue } = require('./approvals');
const { SessionStore } = require('./sessions');
const { History } = require('./history');
const { DecisionLog } = require('./decisions');
const { Tailer } = require('./tailer');
const { discover, sourceFolders } = require('./discovery');
const hooks = require('./hooks');
const { createGuard, secureHeaders, sameSecret } = require('./security');
const { base } = require('./parsers/util');
const PARSERS = { 'claude-code': require('./parsers/claude'), 'codex': require('./parsers/codex'), 'antigravity': require('./parsers/antigravity') };

const STATIC_RE = /^\/(office\.css|js\/[\w-]+\.js|vendor\/[\w.-]+\.(?:js|txt))$/;
const TYPES = { '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.html': 'text/html; charset=utf-8' };

function createApp({ paths, port, appDir, clock = Date.now, freshMs = 6 * 3600e3, approvalTtlMs = 100e3, catchUpBytes = 256 * 1024, log = () => { } }) {
  const webDir = path.join(appDir, 'web');
  const configFile = path.join(paths.data, 'config.json');
  const savedConfig = readJSON(configFile, employees.DEFAULT_CONFIG);
  let config = employees.normalize(savedConfig);
  if (employees.validate(config).length) config = employees.normalize(employees.DEFAULT_CONFIG);
  // Settings from an older version: save them once with the new agent IDs.
  else if (Array.isArray(savedConfig.employees) && savedConfig.employees.some((e, i) => e && config.employees[i] && e.id !== config.employees[i].id)) { try { writeJSONAtomic(configFile, config); } catch { } }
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
  const tails = new Map();     // file -> { tailer, provider, session, ctx }
  const clients = new Set();
  const lastSeen = {};
  const revealed = new Set();
  let firstScan = true, timer = null;

  /* ---------- views sent to the browser (privacy applied here, on the server) ---------- */
  const hidden = s => config.privacy.mode || s.visibility === 'confidential';
  function sessionView(s, now) {
    const priv = hidden(s), hideProj = config.privacy.hideProjects;
    return {
      key: s.key, provider: s.provider, providerName: PROVIDERS[s.provider] || s.provider, sessionId: s.sessionId, appLabel: s.appLabel,
      project: hideProj ? 'Hidden project' : s.visibility === 'confidential' ? 'Confidential' : (s.project || ''), cwd: hideProj || priv ? '' : s.cwd, observedModel: s.observedModel,
      employeeId: s.employeeId, visibility: s.visibility, kind: s.kind, label: redactLabel(s.kind, s.label, priv), ts: s.ts, lastTs: s.lastTs,
      status: store.status(s, now), failure: s.failure, pending: approvals.openCount(s.key), completions: s.completions, failures: s.failures, helpers: s.helpers,
      task: priv ? '' : s.task, command: priv ? '' : s.command,
      files: priv ? [] : [...s.files].reverse().map(([name, f]) => ({ name, op: f.op, ts: f.ts })), fileCount: s.files.size,
      events: s.events.slice(-25).reverse().map(e => ({ ts: e.ts, kind: e.kind, label: redactLabel(e.kind, e.label, priv) }))
    };
  }
  function requestView(r) {
    const s = store.sessions.get(r.sessionKey);
    const priv = config.privacy.mode || (s && s.visibility === 'confidential');
    const show = !priv || revealed.has(r.id);
    return {
      id: r.id, kind: r.kind, state: r.state, answerable: r.answerable, sessionKey: r.sessionKey, sessionId: r.sessionId, provider: r.provider,
      providerName: PROVIDERS[r.provider] || r.provider, employeeId: r.employeeId, project: config.privacy.hideProjects ? 'Hidden project' : (s && s.visibility === 'confidential' && !show) ? 'Confidential' : r.project,
      cwd: show && !config.privacy.hideProjects ? r.cwd : '', tool: r.tool, label: r.label, commandHash: r.commandHash, needsReveal: priv && !revealed.has(r.id),
      command: show ? r.command : null, input: show ? r.input : null,
      createdAt: r.createdAt, expiresAt: r.expiresAt, decidedAt: r.decidedAt, deliveredAt: r.deliveredAt, confirmedAt: r.confirmedAt, closedAt: r.closedAt, decision: r.decision, note: r.note
    };
  }
  function sources() {
    const f = sourceFolders(paths), out = {};
    for (const p of Object.keys(f)) out[p] = { ...f[p], sessions: [...store.sessions.values()].filter(s => s.provider === p && s.visibility !== 'excluded').length, last: lastSeen[p] || null };
    return out;
  }
  function state() {
    const now = clock();
    const sess = [...store.sessions.values()].filter(s => s.visibility !== 'excluded').map(s => sessionView(s, now));
    const emp = {};
    for (const e of config.employees) if (!e.founder) emp[e.id] = { status: store.employeeStatus(e.id, now) };
    return {
      version: VERSION, now, providers: PROVIDERS, desks: employees.DESKS, config, hooks: hooks.installed(paths.claude, appDir),
      employees: emp, sessions: sess, requests: approvals.all().slice(0, 100).map(requestView), sources: sources(), clients: clients.size
    };
  }
  function broadcast(msg) { const line = `data: ${JSON.stringify(msg)}\n\n`; for (const res of clients) res.write(line); }
  function schedule() { if (timer) return; timer = setTimeout(() => { timer = null; broadcast({ type: 'state', state: state() }); }, 250); }
  store.on('change', schedule);
  approvals.on('change', schedule);
  approvals.on('new', r => {
    const e = config.employees.find(x => x.id === r.employeeId);
    broadcast({ type: 'alert', id: r.id, employeeId: r.employeeId, answerable: r.answerable, ...notificationText(e, r) });
  });
  // Decision log: your decisions, requests that expired unanswered, and approvals the session then acted on.
  function decisionMeta(r) {
    const s = store.sessions.get(r.sessionKey), e = config.employees.find(x => x.id === r.employeeId);
    const conf = !!((s && s.visibility === 'confidential') || (e && e.confidential));
    return {
      requestId: r.id, employeeId: r.employeeId, employee: e ? (e.name ? `${e.name} (${e.role})` : e.role) : null, provider: r.provider, sessionKey: r.sessionKey, sessionId: r.sessionId,
      project: conf ? null : r.project, cwd: conf ? null : r.cwd, tool: r.tool, confidential: conf,
      command: conf ? null : r.command, input: conf ? null : r.input, commandHash: r.commandHash, requestedAt: r.createdAt
    };
  }
  approvals.on('expired', r => { if (r.kind === 'approval' && r.answerable) decisions.record({ type: 'expired', result: 'expired', note: r.note, ...decisionMeta(r) }); schedule(); });
  approvals.on('confirmed', r => { decisions.record({ type: 'confirmed', result: 'continued', requestId: r.id, employeeId: r.employeeId, provider: r.provider, sessionKey: r.sessionKey, confirmedAt: r.confirmedAt }); schedule(); });
  function decisionView(e) {
    const v = { ...e };
    if (config.privacy.mode) { v.command = null; v.input = null; v.hidden = !e.confidential && e.command != null; }
    if (config.privacy.hideProjects) { v.project = e.project == null ? null : 'Hidden project'; v.cwd = null; }
    return v;
  }

  store.on('helper', (s, ev) => broadcast({ type: 'helper', sessionKey: s.key, employeeId: s.employeeId, kind: ev.kind, label: redactLabel(ev.kind, ev.label, hidden(s)) }));

  /* ---------- following logs ---------- */
  function scan() {
    const seen = new Set();
    for (const d of discover(paths, { freshMs, now: clock() })) {
      seen.add(d.file);
      if (tails.has(d.file)) continue;
      const parser = PARSERS[d.provider];
      const tailer = new Tailer(d.file);
      if (firstScan) tailer.startFromTail(d.size, catchUpBytes);
      const session = store.ensure({ provider: d.provider, sessionId: d.sessionId, appLabel: d.appLabel });
      const t = { tailer, provider: d.provider, session, ctx: parser.newContext(), parser };
      tails.set(d.file, t);
      readTail(t, firstScan);
    }
    for (const f of [...tails.keys()]) if (!seen.has(f)) tails.delete(f);
    firstScan = false;
  }
  function readTail(t, catchUp) {
    for (let i = 0; i < 4; i++) {                       // at most 4 MB per file per tick
      const { objects, more } = t.tailer.read();
      if (objects.length) {
        const events = [];
        for (const o of objects) { try { for (const e of t.parser.parse(o, t.ctx)) events.push(e); } catch { t.tailer.badLines++; } }
        store.meta(t.session, { cwd: t.ctx.cwd, project: t.ctx.project, model: t.ctx.model });
        if (events.length) {
          store.ingest(t.session, events, { catchUp });
          if (t.session.visibility !== 'excluded') lastSeen[t.provider] = Math.max(lastSeen[t.provider] || 0, ...events.map(e => e.ts));
        }
      }
      if (!more) break;
    }
  }
  function tick() { for (const t of tails.values()) readTail(t, false); }

  /* ---------- provider hooks (Claude Code) ---------- */
  function hookEvent(o, res) {
    const sid = String((o && o.session_id) || '').slice(0, 200) || 'unknown-session';
    const s = store.ensure({ provider: 'claude-code', sessionId: sid });
    if (o.cwd) store.meta(s, { cwd: String(o.cwd), project: base(o.cwd) });
    const ev = o.hook_event_name;
    const reply = (code, body) => { if (res.writableEnded) return; res.writeHead(code, body ? { 'Content-Type': 'application/json' } : {}); res.end(body ? JSON.stringify(body) : undefined); };
    if (s.visibility === 'excluded') return reply(ev === 'PermissionRequest' ? 200 : 204, ev === 'PermissionRequest' ? {} : null);
    if (ev === 'PermissionRequest') {
      const answerable = config.approveFromOffice && clients.size > 0;
      const input = o.tool_input === undefined ? null : o.tool_input;
      const req = approvals.request(s, s.employeeId, { tool: o.tool_name, input: s.visibility === 'confidential' && !answerable ? null : input, res: answerable ? res : null });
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
    config = cfg;
    writeJSONAtomic(configFile, config);
    store.reassignAll();
    history.prune(config.retentionDays);
    decisions.prune(config.decisionLogDays);
    schedule();
    return { ok: true, config };
  }

  /* ---------- HTTP ---------- */
  const json = (res, code, body) => { secureHeaders(res, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.writeHead(code); res.end(JSON.stringify(body)); };
  function readBody(req, cb) {
    let b = '', over = false;
    req.on('data', d => { if (over) return; b += d; if (b.length > 1e6) { over = true; req.destroy(); } });
    req.on('end', () => { if (over) return; let o = null; try { o = JSON.parse(b || '{}'); } catch { } cb(o && typeof o === 'object' ? o : null); });
  }
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    if (!guard.hostOk(req)) { res.writeHead(403); res.end(); return; }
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
    if (!guard.tokenOk(req, url)) return json(res, 403, { ok: false, error: 'token' });
    if (req.method === 'GET' && p === '/api/events') {
      secureHeaders(res, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
      res.writeHead(200);
      res.write(`retry: 2000\n\ndata: ${JSON.stringify({ type: 'state', state: state() })}\n\n`);
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }
    if (req.method === 'GET' && p === '/api/state') return json(res, 200, state());
    if (req.method === 'GET' && p === '/api/history') return json(res, 200, history.today());
    if (req.method === 'GET' && p === '/api/doctor') {
      const { runChecks, format } = require('./doctor');
      runChecks({ paths, appDir, port, probePort: async () => ({ state: 'agent-office', version: VERSION }) })
        .then(r => json(res, 200, { ok: true, text: format(r), problems: r.problems, warnings: r.warnings }), e => json(res, 500, { ok: false, error: String(e.message) }));
      return;
    }
    if (req.method === 'GET' && p === '/api/decisions') return json(res, 200, { entries: decisions.list(300).map(decisionView), days: config.decisionLogDays, folder: decisions.dir });
    // Everything below changes something: it must come from our own page.
    if (!guard.originOk(req)) return json(res, 403, { ok: false, error: 'origin' });
    readBody(req, body => {
      if (!body) return json(res, 400, { ok: false, error: 'bad_json' });
      if (req.method === 'POST' && p === '/api/decide') {
        const r = approvals.get(String(body.id || ''));
        const s = r && store.sessions.get(r.sessionKey);
        if (r && r.state === 'pending' && (config.privacy.mode || (s && s.visibility === 'confidential')) && !revealed.has(r.id))
          return json(res, 409, { ok: false, error: 'not_reviewed', message: 'Show the full request before deciding.' });
        const meta = r ? decisionMeta(r) : null;
        const out = approvals.decide({ id: body.id, sessionKey: body.sessionKey, commandHash: body.commandHash, decision: body.decision });
        if (meta) decisions.record({ type: 'decision', decision: body.decision === 'allow' || body.decision === 'deny' ? body.decision : 'invalid', result: out.body.ok ? 'delivered' : out.body.error, by: (config.employees.find(e => e.founder) || {}).id || null, deliveredAt: r.deliveredAt, ...meta });
        if (out.body.ok && s && s.visibility === 'confidential' && r) { r.input = null; r.command = null; }
        return json(res, out.code, out.body);
      }
      if (req.method === 'POST' && p === '/api/reveal') {
        const r = approvals.get(String(body.id || ''));
        if (!r) return json(res, 404, { ok: false, error: 'not_found' });
        revealed.add(r.id); schedule();
        return json(res, 200, { ok: true, request: requestView(r) });
      }
      if (req.method === 'PUT' && p === '/api/config') { const out = saveConfig(body.config); return json(res, out.ok ? 200 : 400, out); }
      if (req.method === 'POST' && p === '/api/assign') {
        const s = store.sessions.get(String(body.sessionKey || ''));
        if (!s) return json(res, 404, { ok: false, error: 'not_found' });
        const next = employees.clone(config);
        next.assignments = next.assignments.filter(r => !(r.sessionId === s.sessionId && (!r.provider || r.provider === s.provider)));
        if (body.employeeId) {
          if (body.scope === 'project' && (s.cwd || s.project)) next.assignments.push({ employeeId: body.employeeId, project: s.cwd || s.project, provider: s.provider, sessionId: '' });
          else next.assignments.push({ employeeId: body.employeeId, sessionId: s.sessionId, provider: s.provider, project: '' });
        }
        const out = saveConfig(next); return json(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'POST' && p === '/api/exclude-session') {
        const s = store.sessions.get(String(body.sessionKey || ''));
        if (!s) return json(res, 404, { ok: false, error: 'not_found' });
        const next = employees.clone(config);
        if (!next.sources.excludeSessions.includes(s.key)) next.sources.excludeSessions.push(s.key);
        const out = saveConfig(next); return json(res, out.ok ? 200 : 400, out);
      }
      if (req.method === 'POST' && p === '/api/export-samples') {
        const { exportSamples } = require('./samples');
        const out = exportSamples({ paths, config, version: VERSION, now: clock() });
        const dir = path.join(appDir, 'diagnostics'), file = path.join(dir, `log-samples-${new Date(clock()).toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-')}.json`);
        try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file, JSON.stringify(out, null, 1)); } catch (e) { return json(res, 500, { ok: false, error: 'write_failed', message: String(e.message) }); }
        return json(res, 200, { ok: true, file, sessions: Object.values(out.providers).reduce((a, l) => a + l.length, 0), skipped: out.skipped.confidentialOrExcluded });
      }
      if (req.method === 'POST' && p === '/api/decisions/delete') { const n = decisions.deleteAll(); return json(res, 200, { ok: true, deleted: n }); }
      if (req.method === 'POST' && p === '/api/history/delete') { const n = history.deleteAll(); schedule(); return json(res, 200, { ok: true, deleted: n }); }
      return json(res, 404, { ok: false, error: 'unknown' });
    });
  });

  const intervals = [];
  function start(cb) {
    history.prune(config.retentionDays); decisions.prune(config.decisionLogDays);
    server.listen(port, '127.0.0.1', () => {
      scan();
      intervals.push(setInterval(tick, 1000), setInterval(scan, 5000), setInterval(schedule, 15000),
        setInterval(() => { const st = {}; for (const e of config.employees) if (!e.founder) st[e.id] = store.employeeStatus(e.id); history.sample(st); }, 15000),
        setInterval(() => history.save(), 60000), setInterval(() => { store.prune(); history.prune(config.retentionDays); decisions.prune(config.decisionLogDays); }, 10 * 60000),
        setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 20000));
      intervals.forEach(i => i.unref && i.unref());
      if (cb) cb();
    });
    return server;
  }
  function stop(cb) {
    intervals.forEach(clearInterval);
    approvals.closeAll('Agent Office stopped.');
    history.save();
    for (const c of clients) c.end();
    server.close(cb);
  }
  return { get hookSecret() { return hookSecret; }, decisions, server, start, stop, store, approvals, history, guard, state, scan, tick, hookEvent, saveConfig, getConfig, clients };
}

module.exports = { createApp };
