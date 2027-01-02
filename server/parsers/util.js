'use strict';
const fs = require('fs');
const path = require('path');

const clip = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const base = p => (p ? path.basename(String(p).replace(/\\/g, '/').replace(/\/+$/, '')) : '');
const hostOf = u => { try { return new URL(u).hostname; } catch { return clip(u, 30); } };
const textOf = c => typeof c === 'string' ? c : Array.isArray(c) ? c.map(x => (x && (x.text || (typeof x.content === 'string' ? x.content : ''))) || '').join(' ') : '';
// Some tools JSON-encode string arguments ("\"git status\""); decode those.
const unq = v => { if (typeof v === 'string' && /^".*"$/s.test(v)) { try { return JSON.parse(v); } catch { } } return v; };
// Longer details (prompts, commands) are kept for the activity view, up to a limit that is marked clearly.
const DETAIL_MAX = 4000;
const detail = s => { s = String(s == null ? '' : s); return s.length > DETAIL_MAX ? s.slice(0, DETAIL_MAX) + '\n… (shortened in the activity view)' : s; };
// Use the time written in the log line when it is valid and not in the future; otherwise now.
function lineTs(v, now = Date.now()) {
  const t = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(t) && t > 0 && t <= now + 5000 ? t : now;
}
const isObj = o => !!o && typeof o === 'object' && !Array.isArray(o);

// Commands that run tests. Only these can give "Tests failed".
const TEST_CMD = /\b(tests?|pytest|jest|vitest|mocha|phpunit|rspec|playwright|cypress)\b/i;
const failureLabel = cmd => (TEST_CMD.test(cmd || '') ? 'Tests failed' : 'Command failed');

// Every folder a session has worked in. Privacy rules look at all of them, so moving to a subfolder never lifts a rule.
// "home" is the first one: it names the project and decides which agent the session belongs to.
function seeFolder(ctx, cwd) {
  if (typeof cwd !== 'string' || !cwd) return;
  if (!ctx.home) ctx.home = cwd;
  ctx.cwd = cwd; ctx.project = base(cwd);
  ctx.folders.add(cwd);
}
const newFolders = () => ({ cwd: '', project: '', home: '', folders: new Set() });

// Remember a tool call until its result arrives. Calls that never get one must not pile up in long sessions.
const MAX_CALLS = 500;
function remember(map, key, value) {
  map.set(key, value);
  if (map.size > MAX_CALLS) map.delete(map.keys().next().value);
}

const isAbsolute = p => /^(?:[a-z]:[\\/]|\/|\\\\)/i.test(p);
// A file:// address or an encoded path, as a plain path.
function plainPath(p) {
  let s = String(p || '');
  if (/^file:\/\//i.test(s)) { s = s.replace(/^file:\/\//i, ''); try { s = decodeURIComponent(s); } catch { } if (/^\/[a-z]:/i.test(s)) s = s.slice(1); }
  return isAbsolute(s) ? s : '';
}
const ROOT_MARKS = ['.git', 'package.json', 'pyproject.toml', 'Cargo.toml', 'go.mod'];
// The project folder a file belongs to: the nearest parent with a repository or a project file. Empty if there is none.
function projectRoot(file) {
  let dir = path.dirname(file);
  for (let i = 0; i < 12; i++) {
    if (ROOT_MARKS.some(m => { try { return fs.existsSync(path.join(dir, m)); } catch { return false; } })) return dir;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return '';
}

module.exports = { clip, base, hostOf, textOf, unq, detail, lineTs, isObj, TEST_CMD, failureLabel, seeFolder, newFolders, remember, plainPath, projectRoot };
