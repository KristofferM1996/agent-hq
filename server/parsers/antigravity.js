'use strict';
// Google Antigravity transcripts (CLI, desktop app, IDE):
// <home>/.gemini/<app>/brain/<conversation>/.system_generated/logs/transcript.jsonl
// Only read_file, run_command and grep_search are confirmed tool names. Others are matched by pattern,
// and anything unrecognised is shown as "Using <tool>".
const { clip, base, hostOf, textOf, unq, detail, lineTs, isObj } = require('./util');

function tool(name, argv) {
  const a = {};
  if (isObj(argv)) for (const [k, v] of Object.entries(argv)) a[k.toLowerCase()] = unq(v);
  const n = String(name || '').toLowerCase(), raw = name || 'tool';
  const file = base(a.path || a.absolutepath || a.targetfile || a.file || a.filepath || a.uri || '');
  if (/browser|url|search_web|web_search/.test(n)) return { kind: 'web', raw, label: a.query ? 'Searching: ' + clip(a.query, 40) : a.url ? 'Browser: ' + hostOf(a.url) : 'Using the browser' };
  if (/run_command|command|terminal|shell/.test(n)) { const c = String(a.commandline || a.command || a.cmd || ''); return { kind: 'run', raw, label: 'Running ' + clip(c || 'a command', 48), detail: detail(c) }; }
  if (/write|replace|edit|create_file|delete_file|patch/.test(n)) return { kind: 'edit', raw, label: file ? 'Editing ' + file : 'Editing files', file, op: 'edit' };
  if (/grep|search/.test(n)) return { kind: 'read', raw, label: 'Searching: ' + clip(a.query || a.pattern || a.searchpath || '', 32) };
  if (/read|view|list_dir|find|outline|codebase/.test(n)) return { kind: 'read', raw, label: file ? 'Reading ' + file : 'Reading code', file, op: 'read' };
  if (/plan|task_boundary|todo/.test(n)) return { kind: 'plan', raw, label: 'Planning the steps' };
  if (/notify_user|ask_user|request_review|request_feedback/.test(n)) return { kind: 'ask', raw, label: 'Waiting for your review' };
  if (/subagent|spawn/.test(n)) return { kind: 'sub-start', raw, label: 'Helping out' };
  return { kind: 'think', raw, label: 'Using ' + clip(name || 'a tool', 32) };   // unknown: general work, not editing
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
    for (const tc of o.tool_calls) out.push({ ...tool(isObj(tc) && tc.name, isObj(tc) && tc.args), ts });
  } else if (/PLANNER/.test(t) && String(o.content || '').trim()) out.push({ kind: 'done', raw: t, label: 'Finished the task', ts });
  else if (o.step_index > 0 && t !== 'CONVERSATION_HISTORY') out.push({ kind: 'progress', raw: t || 'step result', ts });
  return out;
}

const newContext = () => ({ cwd: '', project: '', sessionId: '', model: '' });
module.exports = { provider: 'antigravity', parse, newContext, tool };
