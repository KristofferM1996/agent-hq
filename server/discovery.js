'use strict';
// Finds the session logs each provider writes on this PC.
const fs = require('fs');
const path = require('path');

const AG_APPS = { 'antigravity-cli': 'Antigravity CLI', 'antigravity': 'Antigravity app', 'antigravity-ide': 'Antigravity IDE' };
const ROLLOUT_RE = /^rollout-.*\.jsonl$/;
const UUID_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

function listDir(d) { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } }
function exists(p) { try { fs.accessSync(p); return true; } catch { return false; } }
const ymd = d => [String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')];

// quick: look for new Codex logs in today's and yesterday's folders only, plus the files already being followed.
// A full search goes through every dated folder, because Codex continues an old conversation in its original file.
function discover(p, { freshMs, now = Date.now(), quick = false, known = [] }) {
  const out = [], seen = new Set();
  const add = (file, provider, sessionId, appLabel) => {
    if (seen.has(file)) return;
    seen.add(file);
    try { const s = fs.statSync(file); if (s.isFile() && now - s.mtimeMs < freshMs) out.push({ file, provider, sessionId, appLabel: appLabel || '', mtime: s.mtimeMs, size: s.size }); } catch { }
  };
  // Claude Code: projects/<project>/<session-id>.jsonl  (helper transcripts in subfolders are skipped)
  for (const proj of listDir(path.join(p.claude, 'projects'))) {
    if (!proj.isDirectory()) continue;
    const dir = path.join(p.claude, 'projects', proj.name);
    for (const f of listDir(dir)) if (f.isFile() && f.name.endsWith('.jsonl')) add(path.join(dir, f.name), 'claude-code', f.name.slice(0, -6));
  }
  // Codex: sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl
  const root = path.join(p.codex, 'sessions');
  const codexId = name => (UUID_RE.exec(name) || [])[1] || name.slice(0, -6);
  const codexDay = dir => { for (const f of listDir(dir)) if (f.isFile() && ROLLOUT_RE.test(f.name)) add(path.join(dir, f.name), 'codex', codexId(f.name)); };
  for (const back of [0, 1]) codexDay(path.join(root, ...ymd(new Date(now - back * 864e5))));
  if (quick) { for (const f of known) if (f.startsWith(root + path.sep)) add(f, 'codex', codexId(path.basename(f))); }
  else {
    const dated = (dir, re) => listDir(dir).filter(x => x.isDirectory() && re.test(x.name)).map(x => path.join(dir, x.name));
    for (const y of dated(root, /^\d{4}$/)) for (const m of dated(y, /^\d{2}$/)) for (const d of dated(m, /^\d{2}$/)) codexDay(d);
  }
  // Antigravity: <app>/brain/<conversation>/.system_generated/logs/transcript.jsonl
  for (const [app, label] of Object.entries(AG_APPS)) {
    const brain = path.join(p.gemini, app, 'brain');
    for (const c of listDir(brain)) if (c.isDirectory()) add(path.join(brain, c.name, '.system_generated', 'logs', 'transcript.jsonl'), 'antigravity', c.name, label);
  }
  return out;
}

// The folders to watch for changes.
const logRoots = p => [path.join(p.claude, 'projects'), path.join(p.codex, 'sessions'), ...Object.keys(AG_APPS).map(a => path.join(p.gemini, a, 'brain'))];

// What the status panel shows about each provider's log folder.
function sourceFolders(p) {
  return {
    'claude-code': { dir: path.join(p.claude, 'projects'), found: exists(path.join(p.claude, 'projects')) },
    'codex': { dir: path.join(p.codex, 'sessions'), found: exists(path.join(p.codex, 'sessions')) },
    'antigravity': { dir: p.gemini, found: Object.keys(AG_APPS).some(a => exists(path.join(p.gemini, a))) }
  };
}

module.exports = { discover, logRoots, sourceFolders, AG_APPS };
