'use strict';
// Google Antigravity transcripts (CLI, desktop app, IDE):
// <home>/.gemini/<app>/brain/<conversation>/.system_generated/logs/transcript.jsonl
// Only read_file, run_command and grep_search are confirmed tool names. Others are matched by pattern,
// and anything unrecognised is shown as "Using <tool>".
const { clip, base, hostOf, textOf, unq, detail, lineTs, isObj, seeFolder, newFolders, plainPath, projectRoot } = require('./util');

const lowerArgs = argv => { const a = {}; if (isObj(argv)) for (const [k, v] of Object.entries(argv)) a[k.toLowerCase()] = unq(v); return a; };
function tool(name, argv) {
  const a = lowerArgs(argv);
  const n = String(name || '').toLowerCase(), raw = name || 'tool';
  const file = base(a.path || a.absolutepath || a.targetfile || a.file || a.filepath || a.uri || '');
  if (/browser|url|search_web|web_search/.test(n)) return { kind: 'web', raw, label: a.query ? 'Searching: ' + clip(a.query, 40) : a.url ? 'Browser: ' + hostOf(a.url) : 'Using the browser' };
  if (/run_command|command|terminal|shell/.test(n)) { const c = String(a.commandline || a.command || a.cmd || ''); return { kind: 'run', raw, label: 'Running ' + clip(c || 'a command', 48), detail: detail(c) }; }
  if (/ask_(?:user|question|followup)|notify_user|request_review|request_feedback/.test(n)) return { kind: 'ask', raw, label: /question|followup/.test(n) ? 'Has a question for you' : 'Waiting for your review' };
  if (/write|replace|edit|create_file|delete_file|patch/.test(n)) return { kind: 'edit', raw, label: file ? 'Editing ' + file : 'Editing files', file, op: 'edit' };
  if (/grep|search/.test(n)) { const q = clip(a.query || a.pattern || a.searchpath || '', 32); return { kind: 'read', raw, label: q ? 'Searching: ' + q : 'Searching the code' }; }
  if (/read|view|list_dir|find|outline|codebase/.test(n)) return { kind: 'read', raw, label: file ? 'Reading ' + file : 'Reading code', file, op: 'read' };
  if (/plan|task_boundary|todo/.test(n)) return { kind: 'plan', raw, label: 'Planning the steps' };
  if (/subagent|spawn/.test(n)) return { kind: 'sub-start', raw, label: 'Helping out' };
  return { kind: 'think', raw, label: 'Using ' + clip(name || 'a tool', 32) };   // unknown: general work, not editing
}

// The transcript doesn't name the project, so it is worked out from the folders and files the tools use.
// Antigravity's own notes (under .gemini) say nothing about the project.
const OWN = /[\\/]\.gemini[\\/]/i;
function learnFolder(ctx, argv) {
  const a = lowerArgs(argv), cwd = plainPath(a.cwd || a.workdir || a.workingdirectory);
  if (cwd && !OWN.test(cwd + '/')) return seeFolder(ctx, cwd);
  for (const k of ['path', 'absolutepath', 'targetfile', 'file', 'filepath', 'uri', 'searchpath', 'searchdirectory', 'directorypath']) {
    const f = plainPath(a[k]);
    if (!f || OWN.test(f + '/')) continue;
    const dir = /^(?:search|directory)/.test(k) ? f : f.replace(/[\\/][^\\/]*$/, '');
    if (!dir || ctx.folders.has(dir)) continue;
    if (ctx.folders.size < 300) ctx.folders.add(dir);          // privacy rules look at every folder that was touched
    if (!ctx.home) { const root = projectRoot(/[\\/]$/.test(f) ? f : dir + '/x'); if (root) seeFolder(ctx, root); }
  }
}

function parse(o, ctx) {
  const out = [];
  if (!isObj(o) || typeof o.step_index !== 'number') return out;
  const t = String(o.type || ''), ts = lineTs(o.created_at);
  if (typeof o.model === 'string' && o.model) ctx.model = o.model;
  if (t === 'USER_INPUT') {
    const c = typeof o.content === 'string' ? o.content : textOf(o.content);
    out.push({ kind: 'think', raw: 'USER_INPUT', label: c ? 'New task: ' + clip(c, 46) : 'Started a task', detail: detail(c), ts });
  } else if (Array.isArray(o.tool_calls) && o.tool_calls.length) {
    for (const tc of o.tool_calls) {
      const e = tool(isObj(tc) && tc.name, isObj(tc) && tc.args);
      if (isObj(tc)) learnFolder(ctx, tc.args);
      if (e.kind === 'sub-start') ctx.helpers++;
      out.push({ ...e, ts });
    }
  } else if (/PLANNER/.test(t) && String(o.content || '').trim()) { ctx.helpers = 0; out.push({ kind: 'done', raw: t, label: 'Finished the task', ts }); }
  else if (o.step_index > 0 && t !== 'CONVERSATION_HISTORY') {
    for (; ctx.helpers > 0; ctx.helpers--) out.push({ kind: 'sub-stop', raw: 'helper result', label: 'Helper finished', ts });
    out.push({ kind: 'progress', raw: t || 'step result', ts });
  }
  return out;
}

const newContext = () => ({ ...newFolders(), sessionId: '', model: '', helpers: 0 });
module.exports = { provider: 'antigravity', parse, newContext, tool };
