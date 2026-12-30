'use strict';
// Finds the session logs each provider writes on this PC.
const fs = require('fs');
const path = require('path');

const AG_APPS = { 'antigravity-cli': 'Antigravity CLI', 'antigravity': 'Antigravity app', 'antigravity-ide': 'Antigravity IDE' };
const UUID_RE = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

function listDir(d) { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } }
function exists(p) { try { fs.accessSync(p); return true; } catch { return false; } }
const ymd = d => [String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')];

function discover(p, { freshMs, now = Date.now() }) {
  const out = [];
  const add = (file, provider, sessionId, appLabel) => {
    try { const s = fs.statSync(file); if (s.isFile() && now - s.mtimeMs < freshMs) out.push({ file, provider, sessionId, appLabel: appLabel || '', mtime: s.mtimeMs, size: s.size }); } catch { }
  };
  // Claude Code: projects/<project>/<session-id>.jsonl  (helper transcripts in subfolders are skipped)
  for (const proj of listDir(path.join(p.claude, 'projects'))) {
    if (!proj.isDirectory()) continue;
    const dir = path.join(p.claude, 'projects', proj.name);
    for (const f of listDir(dir)) if (f.isFile() && f.name.endsWith('.jsonl')) add(path.join(dir, f.name), 'claude-code', f.name.slice(0, -6));
  }
  // Codex: sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl for today and yesterday
  for (const back of [0, 1]) {
    const dir = path.join(p.codex, 'sessions', ...ymd(new Date(now - back * 864e5)));
    for (const f of listDir(dir)) if (f.isFile() && /^rollout-.*\.jsonl$/.test(f.name)) add(path.join(dir, f.name), 'codex', (UUID_RE.exec(f.name) || [])[1] || f.name.slice(0, -6));
  }
  // Antigravity: <app>/brain/<conversation>/.system_generated/logs/transcript.jsonl
  for (const [app, label] of Object.entries(AG_APPS)) {
    const brain = path.join(p.gemini, app, 'brain');
    for (const c of listDir(brain)) if (c.isDirectory()) add(path.join(brain, c.name, '.system_generated', 'logs', 'transcript.jsonl'), 'antigravity', c.name, label);
  }
  return out;
}

// What the status panel shows about each provider's log folder.
function sourceFolders(p) {
  return {
    'claude-code': { dir: path.join(p.claude, 'projects'), found: exists(path.join(p.claude, 'projects')) },
    'codex': { dir: path.join(p.codex, 'sessions'), found: exists(path.join(p.codex, 'sessions')) },
    'antigravity': { dir: p.gemini, found: Object.keys(AG_APPS).some(a => exists(path.join(p.gemini, a))) }
  };
}

module.exports = { discover, sourceFolders, AG_APPS };
