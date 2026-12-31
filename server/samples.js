'use strict';
// Anonymised log samples, for checking Agent Office's log readers against real files without seeing their content.
// Every piece of free text, file name, folder, URL and command argument is replaced; only the structure that the
// parsers rely on is kept (field names, event types, tool names, model names, flags, common command words, exit codes).
// Sessions that Agent Office treats as confidential or excluded are never included. The file is written locally only.
const fs = require('fs');
const path = require('path');
const employees = require('./employees');
const { classify } = require('./privacy');
const { discover } = require('./discovery');
const PARSERS = { 'claude-code': require('./parsers/claude'), 'codex': require('./parsers/codex'), 'antigravity': require('./parsers/antigravity') };

/* ---------------- reading the start and end of a log ---------------- */
function readSlice(file, start, length) {
  let fd;
  try { fd = fs.openSync(file, 'r'); const buf = Buffer.alloc(length); const n = fs.readSync(fd, buf, 0, length, start); return buf.subarray(0, n).toString('utf8'); }
  catch { return ''; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch { } }
}
// Whole lines only: a line cut at the edge of the slice is left out.
function readLines(file, { headBytes = 64 * 1024, tailBytes = 1024 * 1024 } = {}) {
  let size = 0;
  try { size = fs.statSync(file).size; } catch { return { head: [], tail: [] }; }
  if (size <= headBytes + tailBytes) { const all = readSlice(file, 0, size).split('\n'); if (!/\n$/.test(all[all.length - 1] || '')) all.pop(); return { head: [], tail: all.filter(l => l.trim()) }; }
  const head = readSlice(file, 0, headBytes).split('\n'); head.pop();
  const tail = readSlice(file, size - tailBytes, tailBytes).split('\n'); tail.shift(); tail.pop();
  return { head: head.filter(l => l.trim()), tail: tail.filter(l => l.trim()) };
}

/* ---------------- what the parser makes of a log ---------------- */
function analyse(provider, lines, ctx = PARSERS[provider].newContext()) {
  const parser = PARSERS[provider], stats = { lines: 0, badLines: 0, silentLines: 0, kinds: {}, unknownTools: {}, silentTypes: {} };
  const perLine = [];
  for (const l of lines) {
    stats.lines++;
    let o; try { o = JSON.parse(l); } catch { stats.badLines++; perLine.push(null); continue; }
    let evs = [];
    try { evs = parser.parse(o, ctx); } catch { stats.badLines++; }
    const kinds = evs.map(e => e.kind);
    perLine.push({ o, kinds });
    if (!evs.length) { stats.silentLines++; const t = String((o && (o.type || (o.payload && o.payload.type))) || '?').slice(0, 40); stats.silentTypes[t] = (stats.silentTypes[t] || 0) + 1; }
    for (const e of evs) {
      stats.kinds[e.kind] = (stats.kinds[e.kind] || 0) + 1;
      if (/^Using /.test(e.label || '')) { const t = String(e.raw || '?').replace(/^PreToolUse /, '').slice(0, 60); stats.unknownTools[t] = (stats.unknownTools[t] || 0) + 1; }
    }
  }
  return { stats, perLine, ctx };
}

// Read a session log and decide whether Agent Office would show it, exactly as the connector does.
function inspect(d, cfg) {
  const { head, tail } = readLines(d.file);
  const parser = PARSERS[d.provider], ctx = parser.newContext();
  if (head.length) analyse(d.provider, head, ctx);         // the start of a Codex log holds its folder
  const a = analyse(d.provider, tail, ctx);
  const s = { key: `${d.provider}:${ctx.sessionId || d.sessionId}`, provider: d.provider, sessionId: ctx.sessionId || d.sessionId, project: ctx.project, cwd: ctx.cwd };
  const empId = employees.resolveEmployee(cfg, s), emp = cfg.employees.find(e => e.id === empId);
  return { ...a, tailLines: tail, visibility: classify(cfg, s, emp), model: ctx.model };
}

/* ---------------- anonymising ---------------- */
const KEEP = new Set(['type', 'role', 'name', 'model', 'stop_reason', 'hook_event_name', 'subagent_type', 'status', 'version', 'cli_version', 'originator', 'source', 'subtype', 'level', 'usertype', 'effort', 'mode', 'step_type', 'approval_policy', 'kind', 'operation']);
const IDS = new Set(['id', 'uuid', 'parentuuid', 'sessionid', 'session_id', 'tool_use_id', 'call_id', 'requestid', 'request_id', 'conversation_id', 'conversationid', 'leafuuid', 'messageid', 'message_id', 'turn_id', 'agentid', 'item_id']);
const TIMES = new Set(['timestamp', 'created_at', 'createdat', 'updated_at', 'time', 'started_at', 'ended_at']);
const PATHS = new Set(['file_path', 'notebook_path', 'path', 'absolutepath', 'targetfile', 'file', 'filepath', 'uri', 'cwd', 'directory', 'dir', 'searchpath', 'workdir', 'root', 'old_path', 'new_path', 'directorypath']);
const URLS = new Set(['url', 'repository_url', 'href', 'link']);
const COMMANDS = new Set(['command', 'cmd', 'commandline', 'command_line']);
const FOLDERS = new Set(['cwd', 'directory', 'dir', 'workdir', 'root', 'searchpath', 'directorypath']);
const IDENT = /^[A-Za-z0-9_.:@+\/-]{1,64}$/;
const SAFE_KEY = /^[A-Za-z_$][\w$.-]{0,48}$/;
// Command words kept as they are: tools, sub-commands and shells. Everything else becomes "…".
const WORDS = new Set(('npm npx pnpm yarn bun node deno python python3 py pip pip3 uv poetry pytest jest vitest mocha tsc eslint prettier ruff mypy black cargo go dotnet ' +
  'java mvn gradle make cmake git gh rg grep cat type sed awk head tail ls dir find fd wc nl less more bat tree pwd echo cd mkdir rm cp mv touch chmod curl wget ' +
  'docker kubectl bash sh zsh pwsh powershell cmd get-content select-string get-childitem test tests run build lint check install ci exec start dev typecheck format ' +
  'status diff log show push pull fetch commit add checkout switch branch merge rebase stash blame clone init publish deploy preview watch serve compile coverage e2e').split(' '));

function fakeId(map, v) {
  if (!map.has(v)) { const n = map.size + 1; map.set(v, /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(v) ? `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` : `id-${n}`); }
  return map.get(v);
}
function text(s) {
  if (!s) return s;
  const intr = /^\[Request interrupted[^\]]*\]/.exec(s);
  let out = intr ? intr[0] : (s.startsWith('<') ? '<…>' : '') + `[text ${s.length}]`;
  const ex = /exit(?:ed)?(?: with)?(?: code|_code)?["':\s]*-?\d+/i.exec(s);
  if (ex) out += ' ' + ex[0].replace(/["']/g, '');
  const words = ['tests', 'test', 'failed', 'fail', 'passed', 'error'].filter(w => new RegExp(`\\b${w}\\b`, 'i').test(s));
  if (words.length) out += ` (${words.join(' ')})`;
  return out;
}
function fileLike(s, folder) {
  const b = String(s).replace(/\\/g, '/').replace(/\/+$/, '').split('/').pop() || '';
  if (folder) return 'C:/work/project';
  const ext = /\.([A-Za-z0-9]{1,8})$/.exec(b);
  return 'C:/work/project/file' + (ext ? '.' + ext[1].toLowerCase() : '');
}
function command(s) {
  if (Array.isArray(s)) return s.map(x => typeof x === 'string' ? command(x) : x);
  return String(s).split(/(\s+)/).map(tok => {
    if (!tok.trim()) return tok.includes('\n') ? '\n' : ' ';
    const t = tok.replace(/^["']|["']$/g, '');
    if (WORDS.has(t.toLowerCase()) || t === '--' || t === '&&' || t === '|' || t === '||' || t === ';' || /^--?[A-Za-z][\w-]{0,24}$/.test(t)) return tok === t ? t : tok[0] + t + tok[0];
    return '…';
  }).join('').replace(/(…\s*){2,}/g, '… ').trim();
}
function patch(s) {
  return String(s).split('\n').filter(l => /^\*\*\* (Begin Patch|End Patch|(Update|Add|Delete) File: )/.test(l))
    .map(l => l.replace(/(File: ).+$/, (m, p) => p + fileLike(m.slice(p.length)).replace('C:/work/project/', ''))).join('\n') + '\n';
}

function sanitize(v, key, st) {
  const k = String(key || '').toLowerCase();
  if (typeof v === 'string') {
    // Some tools JSON-encode their arguments ("\"C:/x.ts\"", or a whole object): clean the inside, then encode again.
    if (/^".*"$/s.test(v)) { try { const inner = JSON.parse(v); if (typeof inner === 'string') return JSON.stringify(sanitize(inner, key, st)); } catch { } }
    if (k === 'arguments' || k === 'args') { try { const o = JSON.parse(v); if (o && typeof o === 'object') return JSON.stringify(sanitize(o, '', st)); } catch { } }
    if (/\*\*\* Begin Patch/.test(v)) return patch(v);
    if (IDS.has(k)) return fakeId(st.ids, v);
    if (TIMES.has(k)) { const t = Date.parse(v); if (!Number.isFinite(t)) return '[time]'; if (st.t0 == null) st.t0 = t; return new Date(st.base + (t - st.t0)).toISOString(); }
    if (PATHS.has(k)) return /^https?:/i.test(v) ? 'https://example.invalid/' : fileLike(v, FOLDERS.has(k));
    if (URLS.has(k)) return 'https://example.invalid/';
    if (COMMANDS.has(k)) return command(v);
    if (KEEP.has(k) && IDENT.test(v)) return v;
    return text(v);
  }
  if (typeof v === 'number' && TIMES.has(k)) { if (st.t0 == null) st.t0 = v; return st.base + (v - st.t0); }
  if (Array.isArray(v)) return COMMANDS.has(k) ? command(v.slice(0, 100)) : v.slice(0, 100).map(x => sanitize(x, key, st));
  if (v && typeof v === 'object') {
    const out = {};
    for (const [kk, vv] of Object.entries(v)) out[SAFE_KEY.test(kk) ? kk : `key${Object.keys(out).length + 1}`] = sanitize(vv, kk, st);
    return out;
  }
  return v;
}
const newState = () => ({ ids: new Map(), t0: null, base: Date.parse('2026-01-01T09:00:00.000Z') });
function sanitizeLines(objects) { const st = newState(); return objects.map(o => sanitize(o, '', st)); }

/* ---------------- the export ---------------- */
function exportSamples({ paths, config, perProvider = 3, maxLines = 300, now = Date.now(), version = '' }) {
  const cfg = employees.normalize(config);
  const found = discover(paths, { freshMs: 7 * 864e5, now }).sort((a, b) => b.mtime - a.mtime);
  const out = { tool: 'Agent Office', version, createdAt: new Date(now).toISOString(), platform: `${process.platform} ${process.arch}`,
    note: 'Structure only. All prompts, replies, file and folder names, URLs, command arguments and IDs are replaced. Times are shifted to 1 January 2026. Sessions Agent Office treats as confidential or excluded are left out.',
    providers: {}, skipped: { confidentialOrExcluded: 0 } };
  for (const p of Object.keys(PARSERS)) out.providers[p] = [];
  for (const d of found) {
    const list = out.providers[d.provider];
    if (!list || list.length >= perProvider) continue;
    const r = inspect(d, cfg);
    if (r.visibility !== 'visible') { out.skipped.confidentialOrExcluded++; continue; }
    const keep = r.perLine.slice(-maxLines);
    const clean = sanitizeLines(keep.map(x => (x ? x.o : null)));
    list.push({ app: d.appLabel || '', model: r.model || '', stats: r.stats, lines: keep.map((x, i) => (x ? { kinds: x.kinds, line: clean[i] } : { kinds: [], line: '[unreadable line]' })) });
  }
  return out;
}

module.exports = { readLines, analyse, inspect, sanitize, sanitizeLines, command, text, exportSamples, PARSERS };
