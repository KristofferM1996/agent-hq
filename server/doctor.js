'use strict';
// Self-check: everything Agent Office depends on, in one report you can read or send for troubleshooting.
// The report never contains prompts, commands, file names or project names, and your user folder is shown as ~.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { VERSION, readJSON, readHookSecret } = require('./config');
const employees = require('./employees');
const hooks = require('./hooks');
const shortcuts = require('./shortcuts');
const { discover, sourceFolders } = require('./discovery');
const { inspect } = require('./samples');
const { DecisionLog } = require('./decisions');

const NAMES = { 'claude-code': 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' };
const ENV_HINT = { 'claude-code': 'CLAUDE_CONFIG_DIR', codex: 'CODEX_HOME', antigravity: 'AGENT_OFFICE_GEMINI_DIR' };

function redactor(home) {
  const variants = [...new Set([home, os.homedir()].filter(Boolean).flatMap(h => [h, h.replace(/\\/g, '/'), h.replace(/\//g, '\\')]))]
    .sort((a, b) => b.length - a.length).map(h => new RegExp(h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), process.platform === 'win32' ? 'gi' : 'g'));
  return s => variants.reduce((t, re) => t.replace(re, '~'), String(s));
}
const ago = (ms) => ms < 90e3 ? 'just now' : ms < 5400e3 ? Math.round(ms / 60e3) + ' min ago' : ms < 172800e3 ? Math.round(ms / 3600e3) + ' h ago' : Math.round(ms / 864e5) + ' days ago';

// What is listening on the port: Agent Office, something else, or nothing.
function probe(port) {
  return new Promise(resolve => {
    const req = http.get({ host: '127.0.0.1', port, path: '/health', headers: { Host: `localhost:${port}` }, timeout: 1500 }, res => {
      let body = ''; res.setEncoding('utf8'); res.on('data', d => { body += d; });
      res.on('end', () => { let j = null; try { j = JSON.parse(body); } catch { } resolve(j && j.ok ? { state: 'agent-office', version: j.version } : { state: 'other', status: res.statusCode }); });
    });
    req.on('timeout', () => { req.destroy(); resolve({ state: 'other', status: 'no answer' }); });
    req.on('error', e => resolve(e.code === 'ECONNREFUSED' ? { state: 'free' } : { state: 'other', status: e.code }));
  });
}

async function runChecks({ paths, appDir, port, now = Date.now(), probePort = probe, env = process.env, shortcutStatus = shortcuts.status }) {
  const R = redactor(paths.home), checks = [];
  const add = (level, area, text, details = []) => checks.push({ level, area, text: R(text), details: details.map(R) });

  /* system */
  const major = +process.versions.node.split('.')[0];
  add(major >= 22 ? 'ok' : 'fail', 'System', `Agent Office ${VERSION}, Node.js ${process.versions.node}${major >= 22 ? '' : ' (needs 22 or newer)'}, ${os.type()} ${os.release()} ${process.arch}`);
  const overrides = ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENT_OFFICE_GEMINI_DIR', 'AGENT_OFFICE_DATA', 'AGENT_OFFICE_PORT'].filter(k => env[k]);
  if (overrides.length) add('info', 'System', `Custom locations set: ${overrides.map(k => `${k}=${env[k]}`).join(', ')}`);

  /* Agent Office's own files */
  const missing = ['hook.js', 'web/index.html', 'web/office.css', 'web/vendor/three.min.js', 'server/app.js'].filter(f => !fs.existsSync(path.join(appDir, f)));
  add(missing.length ? 'fail' : 'ok', 'Files', missing.length ? `Missing from ${appDir}: ${missing.join(', ')}. Unzip Agent Office again.` : `Agent Office folder: ${appDir}`);

  /* data folder and settings */
  let cfg = employees.normalize(employees.DEFAULT_CONFIG);
  try {
    fs.mkdirSync(paths.data, { recursive: true });
    const probeFile = path.join(paths.data, `.write-test-${process.pid}`);
    fs.writeFileSync(probeFile, 'x'); fs.unlinkSync(probeFile);
    add('ok', 'Data', `Data folder: ${paths.data} (writable)`);
  } catch (e) { add('fail', 'Data', `The data folder ${paths.data} can't be written (${e.code || e.message}). Settings and history won't be saved.`); }
  const cfgFile = path.join(paths.data, 'config.json');
  if (!fs.existsSync(cfgFile)) add('info', 'Settings', 'No settings saved yet: the default team is used.');
  else {
    const raw = readJSON(cfgFile, undefined);
    if (raw === undefined) add('fail', 'Settings', 'config.json is damaged. Agent Office uses the default team with privacy mode on, and does not overwrite the file. Save in Agents or Settings to replace it.');
    else {
      cfg = employees.normalize(raw);
      const errs = employees.validate(cfg);
      if (errs.length) add('fail', 'Settings', 'config.json has problems, so the default team is used with privacy mode on:', errs);
      else {
        const staff = cfg.employees.filter(e => !e.founder);
        add('ok', 'Settings', `${staff.length} agents (${staff.filter(e => e.desk != null).length} at desks, ${staff.filter(e => e.confidential).length} confidential), ${cfg.assignments.length} assignment rules, privacy mode ${cfg.privacy.mode ? 'on' : 'off'}, approve from your office ${cfg.approveFromOffice ? 'on' : 'off'}`);
        if (!cfg.assignments.length) add('warn', 'Settings', 'No assignment rules yet: every session will wait in Unassigned sessions until you assign it.');
      }
    }
  }

  /* port */
  const pr = await probePort(port);
  if (pr.state === 'agent-office') add('ok', 'Port', `Agent Office ${pr.version} is running on port ${port}.`);
  else if (pr.state === 'free') add('info', 'Port', `Port ${port} is free. Agent Office is not running right now.`);
  else add('fail', 'Port', `Another program is using port ${port} (${pr.status}). Close it, or start Agent Office with --port and set AGENT_OFFICE_PORT for the hooks.`);

  /* provider logs */
  const folders = sourceFolders(paths);
  const recent = discover(paths, { freshMs: 7 * 864e5, now });
  for (const p of Object.keys(NAMES)) {
    const f = folders[p];
    if (!f.found) { add('warn', NAMES[p], `No logs found in ${f.dir}. Use ${NAMES[p]} once on this PC, or set ${ENV_HINT[p]} if its folder is elsewhere.`); continue; }
    const mine = recent.filter(d => d.provider === p).sort((a, b) => b.mtime - a.mtime);
    if (!mine.length) { add('info', NAMES[p], `Log folder found (${f.dir}), but no session in the last 7 days.`); continue; }
    const apps = p === 'antigravity' ? ` (${[...new Set(mine.map(d => d.appLabel || 'Antigravity'))].join(', ')})` : '';
    const details = [];
    let skipped = 0, bad = 0, unknown = {}, silent = {}, lines = 0, events = 0, models = new Set();
    for (const d of mine.slice(0, 3)) {
      const r = inspect(d, cfg);
      if (r.visibility !== 'visible') { skipped++; continue; }
      lines += r.stats.lines; bad += r.stats.badLines; events += Object.values(r.stats.kinds).reduce((a, b) => a + b, 0);
      if (r.model) models.add(r.model);
      for (const [k, v] of Object.entries(r.stats.unknownTools)) unknown[k] = (unknown[k] || 0) + v;
      for (const [k, v] of Object.entries(r.stats.silentTypes)) silent[k] = (silent[k] || 0) + v;
    }
    details.push(`Newest session ${ago(now - mine[0].mtime)}. Checked the ${Math.min(3, mine.length)} newest: ${lines} lines, ${events} events${models.size ? ', model ' + [...models].join(', ') : ''}.`);
    if (skipped) details.push(`${skipped} session(s) not checked because they are confidential or excluded.`);
    if (Object.keys(unknown).length) details.push(`Tools shown as "Using …": ${Object.entries(unknown).map(([k, v]) => `${k} (${v})`).join(', ')}`);
    const quiet = Object.entries(silent).sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (quiet.length) details.push(`Line types with no activity: ${quiet.map(([k, v]) => `${k} (${v})`).join(', ')}`);
    const level = bad > 0 && bad >= lines / 4 ? 'warn' : 'ok';
    add(level, NAMES[p], `${mine.length} session(s) in the last 7 days${apps}${bad ? `, ${bad} unreadable line(s)` : ''}.`, details);
  }
  add('info', 'ChatGPT', 'Not connected: ChatGPT has no supported local interface.');

  /* Claude Code hooks */
  const sf = hooks.settingsFile(paths.claude);
  let settingsOk = true;
  try { hooks.readSettings(sf); } catch (e) { settingsOk = false; add('fail', 'Hooks', `Claude Code's settings.json can't be read (${e.message}). Agent Office will not change it until it is valid JSON.`); }
  if (settingsOk) {
    const st = hooks.installed(paths.claude, appDir), secret = readHookSecret(paths.data);
    if (!st.installed) add(cfg.approveFromOffice ? 'warn' : 'info', 'Hooks', cfg.approveFromOffice ? 'Approve from your office is on, but the Claude Code hooks are not installed, so no request can reach Agent Office. Run Setup.' : 'Claude Code hooks are not installed (optional: needed to see and answer permission requests).');
    else if (!st.current) add('warn', 'Hooks', 'Claude Code hooks point to another folder or an older version. Run Setup again from this folder.', st.other.map(c => `Found: ${c}`));
    else if (!secret) add('warn', 'Hooks', 'Hooks are installed, but the hook secret is missing. Start Agent Office once, or run Setup again.');
    else add('ok', 'Hooks', `Installed for ${['notification', 'stop', 'approvals'].filter(k => st[k]).join(', ')}, with the hook secret in place.`);
    try {
      const h = (readJSON(sf, {}) || {}).hooks || {};
      const others = (Array.isArray(h.PermissionRequest) ? h.PermissionRequest : []).flatMap(g => (g && g.hooks) || []).filter(x => !hooks.isOurHook(x, hooks.hookCommand(appDir))).length;
      if (others) add('info', 'Hooks', `${others} other PermissionRequest hook(s) are also installed. If one answers first, Agent Office's answer is not used.`);
    } catch { }
  }

  /* backups */
  const backups = hooks.listBackups(paths.data);
  if (!backups.length) add('info', 'Backups', 'No backups of Claude Code settings yet (one is made before every change).');
  else {
    const damaged = backups.filter(b => hooks.checkBackup(b));
    add(damaged.length ? 'warn' : 'ok', 'Backups', `${backups.length} backup(s) of Claude Code settings, newest ${backups[backups.length - 1].createdAt || 'unknown'}${damaged.length ? `; ${damaged.length} changed or unreadable, which restore will refuse` : ''}.`);
  }

  /* history and decision log */
  let hist = [];
  try { hist = fs.readdirSync(paths.data).filter(f => /^history-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort(); } catch { }
  add('info', 'History', hist.length ? `${hist.length} day(s) of activity history since ${hist[0].slice(8, 18)}, kept for ${cfg.retentionDays} days.` : `No activity history yet. Kept for ${cfg.retentionDays} days.`);
  const dl = new DecisionLog(paths.data);
  add('info', 'Decisions', `${dl.count()} decision log entries, kept for ${cfg.decisionLogDays} days.`);

  /* Windows shortcuts */
  if (process.platform === 'win32') {
    const st = shortcutStatus(appDir), say = { here: 'present', other: 'points to another folder (run Setup again)', none: 'not found' };
    if (!st) add('info', 'Shortcuts', 'The shortcuts could not be checked.');
    else add(st.Desktop === 'other' || st.Startup === 'other' ? 'warn' : 'info', 'Shortcuts', `Desktop shortcut ${say[st.Desktop]}; start with Windows ${{ here: 'on', other: 'on, but for another folder (run Setup again)', none: 'off' }[st.Startup]}.`);
  }

  const count = l => checks.filter(c => c.level === l).length;
  return { createdAt: new Date(now).toISOString(), checks, problems: count('fail'), warnings: count('warn') };
}

function format(report) {
  const tag = { ok: '[ ok ]', warn: '[warn]', fail: '[FAIL]', info: '[info]' };
  const lines = [`Agent Office self-check, ${report.createdAt}`, 'Your user folder is shown as ~. No prompts, commands, file names or project names are included.', ''];
  for (const c of report.checks) {
    lines.push(`${tag[c.level]} ${c.area.padEnd(11)} ${c.text}`);
    for (const d of c.details) lines.push(`${' '.repeat(19)}${d}`);
  }
  lines.push('', report.problems || report.warnings ? `${report.problems} problem(s), ${report.warnings} warning(s).` : 'Everything Agent Office needs is in place.');
  return lines.join('\n') + '\n';
}

module.exports = { runChecks, format, probe, redactor };
