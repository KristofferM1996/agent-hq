'use strict';
// Claude Code hook installation, with a timestamped backup before every change and exact restore.
// Hooks are only installed when the user explicitly asks (Setup or --install-hooks).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { writeTextAtomic } = require('./config');

const EVENTS = ['Notification', 'Stop', 'PermissionRequest'];

function hookCommand(dir) { return `node "${path.join(dir, 'hook.js').replace(/\\/g, '/')}"`; }
// Recognises hooks from Agent Office and from its predecessor, Agent HQ.
function isOurHook(h, cmd) { return !!h && typeof h.command === 'string' && /hook\.js/.test(h.command) && (h.command === cmd || /agent[- _]?(hq|office)/i.test(h.command)); }

const fold = s => (process.platform === 'win32' ? s.toLowerCase() : s).replace(/\\/g, '/');
const hookFile = c => (/"([^"]*hook\.js)"/.exec(c) || /(\S*hook\.js)/.exec(c) || [])[1] || '';
// Hooks that removing this copy takes with it: its own, and ones left behind by a copy that no longer exists.
const isOwn = (h, cmd) => isOurHook(h, cmd) && (fold(h.command) === fold(cmd) || !fs.existsSync(hookFile(h.command)));

function settingsFile(claudeDir) { return path.join(claudeDir, 'settings.json'); }
function backupDir(dataDir) { return path.join(dataDir, 'backups'); }

function readSettings(file) {
  if (!fs.existsSync(file)) return { existed: false, text: null, cfg: {} };
  const text = fs.readFileSync(file, 'utf8');
  const cfg = text.trim() ? JSON.parse(text) : {};                 // throws on invalid JSON: nothing is changed
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error('settings.json does not contain a JSON object');
  return { existed: true, text, cfg };
}

function backup(claudeDir, dataDir, clock = Date.now) {
  const file = settingsFile(claudeDir);
  const existed = fs.existsSync(file);
  const text = existed ? fs.readFileSync(file) : Buffer.alloc(0);
  const d = new Date(clock()), stamp = d.toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  const dir = backupDir(dataDir);
  fs.mkdirSync(dir, { recursive: true });
  let name = `claude-settings-${stamp}`, i = 1;
  while (fs.existsSync(path.join(dir, name + '.json')) || fs.existsSync(path.join(dir, name + '.meta.json'))) name = `claude-settings-${stamp}-${i++}`;
  fs.writeFileSync(path.join(dir, name + '.json'), text);
  fs.writeFileSync(path.join(dir, name + '.meta.json'), JSON.stringify({ source: file, existed, createdAt: d.toISOString(), sha256: crypto.createHash('sha256').update(text).digest('hex') }, null, 2));
  return path.join(dir, name + '.json');
}

function listBackups(dataDir) {
  const dir = backupDir(dataDir);
  let files = [];
  try { files = fs.readdirSync(dir).filter(f => /^claude-settings-.*\.json$/.test(f) && !f.endsWith('.meta.json')).sort(); } catch { }
  const seq = f => { const m = /-(\d+)\.json$/.exec(f.replace(/^claude-settings-\d{8}-\d{6}/, '')); return m ? +m[1] : 0; };
  // Oldest first. Several backups can share a second, so order by the exact time, then by the -1, -2 suffix.
  return files.map(f => {
    let meta = {};
    try { meta = JSON.parse(fs.readFileSync(path.join(dir, f.replace(/\.json$/, '.meta.json')), 'utf8')); } catch { }
    if (!meta || typeof meta !== 'object') meta = {};
    const t = /^claude-settings-(\d{4})(\d\d)(\d\d)-(\d\d)(\d\d)(\d\d)/.exec(f);   // the time is in the name too, in case the details are lost
    return { file: path.join(dir, f), createdAt: meta.createdAt || (t ? `${t[1]}-${t[2]}-${t[3]}T${t[4]}:${t[5]}:${t[6]}.000Z` : ''), existed: meta.existed !== false, sha256: meta.sha256 || '', source: meta.source || '', seq: seq(f) };
  }).sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.seq - b.seq));
}

// A backup can be checked only with the details saved next to it. Without them it is treated as damaged.
function checkBackup(b) {
  if (!/^[0-9a-f]{64}$/.test(b.sha256)) return 'The details saved with this backup are missing or damaged, so it can\'t be checked and was not restored.';
  try { return crypto.createHash('sha256').update(fs.readFileSync(b.file)).digest('hex') === b.sha256 ? '' : 'The backup file has changed since it was made, so it was not restored.'; }
  catch { return 'The backup file could not be read.'; }
}

// Restore exact bytes (or remove settings.json if it didn't exist when the backup was made).
function restore(claudeDir, dataDir, which = 'latest') {
  const all = listBackups(dataDir);
  const pick = which === 'latest' ? all[all.length - 1] : all.find(b => b.file === which || path.basename(b.file) === which);
  if (!pick) throw new Error(which === 'latest' ? 'There are no backups yet.' : `Backup not found: ${which}`);
  const wrong = checkBackup(pick);
  if (wrong) throw new Error(wrong);
  const bytes = fs.readFileSync(pick.file);
  backup(claudeDir, dataDir);                                       // keep the current state too, so a restore can be undone
  const file = settingsFile(claudeDir);
  if (!pick.existed) { if (fs.existsSync(file)) fs.unlinkSync(file); }
  else writeTextAtomic(file, bytes);
  return pick;
}

function installed(claudeDir, dir) {
  try {
    const { cfg } = readSettings(settingsFile(claudeDir)), h = cfg.hooks || {}, cmd = hookCommand(dir);
    const ours = ev => (Array.isArray(h[ev]) ? h[ev] : []).flatMap(g => (g && Array.isArray(g.hooks) ? g.hooks : []).filter(x => isOurHook(x, cmd)));
    const all = EVENTS.flatMap(ours);
    // current: every Agent Office hook runs this folder's hook.js. Otherwise the folder moved or old Agent HQ hooks remain.
    return { notification: ours('Notification').length > 0, stop: ours('Stop').length > 0, approvals: ours('PermissionRequest').length > 0,
      installed: all.length > 0, current: all.length > 0 && all.every(x => fold(x.command) === fold(cmd)), own: all.some(x => isOwn(x, cmd)), other: [...new Set(all.filter(x => fold(x.command) !== fold(cmd)).map(x => x.command))] };
  } catch { return { notification: false, stop: false, approvals: false, installed: false, current: false, own: false, other: [], error: 'settings.json could not be read' }; }
}

// Add (or remove) Agent Office's hooks. Other hooks are kept as they are. Adding replaces the hooks of other copies,
// because only one can answer; removing leaves them alone. Returns the backup path.
function setHooks(claudeDir, dataDir, dir, remove) {
  const file = settingsFile(claudeDir);
  const { cfg } = readSettings(file);                             // validates before anything is written
  const saved = backup(claudeDir, dataDir);
  const cmd = hookCommand(dir);
  cfg.hooks = cfg.hooks && typeof cfg.hooks === 'object' ? cfg.hooks : {};
  for (const ev of EVENTS) {
    const groups = (Array.isArray(cfg.hooks[ev]) ? cfg.hooks[ev] : []).map(g => ({ ...g, hooks: (Array.isArray(g.hooks) ? g.hooks : []).filter(h => !(remove ? isOwn(h, cmd) : isOurHook(h, cmd))) })).filter(g => g.hooks.length);
    if (!remove) groups.push(ev === 'PermissionRequest'
      ? { matcher: '*', hooks: [{ type: 'command', command: cmd, timeout: 120 }] }
      : { hooks: [{ type: 'command', command: cmd, timeout: 5 }] });
    if (groups.length) cfg.hooks[ev] = groups; else delete cfg.hooks[ev];
  }
  if (!Object.keys(cfg.hooks).length) delete cfg.hooks;
  writeTextAtomic(file, JSON.stringify(cfg, null, 2) + '\n');
  return saved;
}

module.exports = { EVENTS, hookCommand, isOurHook, settingsFile, backup, listBackups, checkBackup, restore, installed, setHooks, readSettings };
