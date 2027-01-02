'use strict';
// Claude Code session logs: <config>/projects/<project>/<session-id>.jsonl, one JSON object per line.
const { clip, base, hostOf, textOf, detail, lineTs, isObj, failureLabel, seeFolder, newFolders, remember } = require('./util');

function tool(name, input) {
  const i = isObj(input) ? input : {};
  const raw = 'PreToolUse ' + name, file = base(i.file_path || i.notebook_path), shown = file || 'a file';
  switch (name) {
    case 'Read': case 'NotebookRead': return { kind: 'read', raw, label: 'Reading ' + shown, file, op: 'read' };
    case 'Grep': return { kind: 'read', raw, label: i.pattern ? 'Searching: ' + clip(i.pattern, 32) : 'Searching the code' };
    case 'Glob': case 'LS': return { kind: 'read', raw, label: 'Looking for ' + (clip(i.pattern || i.path, 32) || 'files') };
    case 'Edit': case 'MultiEdit': case 'NotebookEdit': return { kind: 'edit', raw, label: 'Editing ' + shown, file, op: 'edit' };
    case 'Write': return { kind: 'edit', raw, label: 'Writing ' + shown, file, op: 'edit' };
    case 'Bash': case 'PowerShell': case 'BashOutput': case 'KillShell': case 'KillBash':
      return { kind: 'run', raw, label: 'Running ' + clip(i.command || i.description || name, 48), detail: i.command ? detail(i.command) : '' };
    case 'WebSearch': return { kind: 'web', raw, label: i.query ? 'Searching: ' + clip(i.query, 40) : 'Searching the web' };
    case 'WebFetch': return { kind: 'web', raw, label: 'Reading ' + (hostOf(i.url) || 'a web page') };
    case 'TodoWrite': case 'EnterPlanMode': case 'ExitPlanMode': return { kind: 'plan', raw, label: 'Planning the steps' };
    case 'Task': case 'Agent': return { kind: 'sub-start', raw, label: clip(i.description || i.subagent_type || 'Helping out', 40) };
    case 'AskUserQuestion': return { kind: 'ask', raw, label: 'Has a question for you' };
    case 'TaskCreate': case 'TaskUpdate': case 'TaskList': case 'TaskGet': return { kind: 'plan', raw, label: 'Updating the task list' };
    case 'ToolSearch': case 'ListMcpResourcesTool': case 'ReadMcpResourceTool': return { kind: 'read', raw, label: 'Looking up tools' };
    // Anything else is shown as general work, not as editing: Agent Office can't tell what an unknown tool does.
    default: return { kind: 'think', raw, label: 'Using ' + clip(String(name).replace(/^mcp__/, '').replace(/__/g, ' '), 36) };
  }
}

// A helper started in the background answers at once, but is not finished until Claude Code says so.
const STILL_WORKING = /^\s*(?:async agent launched|agent .{0,80}\b(?:launched|running) in the background)/i;
const subStop = ts => ({ kind: 'sub-stop', raw: 'SubagentStop', label: 'Helper finished', ts });

function parse(o, ctx) {
  const out = [];
  if (!isObj(o)) return out;
  const ts = lineTs(o.timestamp);
  seeFolder(ctx, o.cwd);
  if (typeof o.sessionId === 'string' && o.sessionId) ctx.sessionId = o.sessionId;
  if (o.isSidechain) return out;                       // a helper's own steps; shown as the helper instead
  const m = isObj(o.message) ? o.message : {};
  if (o.type === 'assistant' && typeof m.model === 'string' && m.model && m.model !== '<synthetic>') ctx.model = m.model;
  if (o.type === 'user' && !o.isMeta) {
    const c = m.content;
    let results = 0;
    if (Array.isArray(c)) for (const x of c) {
      if (!isObj(x) || x.type !== 'tool_result') continue;
      results++;
      if (ctx.tasks.has(x.tool_use_id)) { if (!STILL_WORKING.test(textOf(x.content))) { ctx.tasks.delete(x.tool_use_id); out.push(subStop(ts)); } }
      else if (x.is_error && ctx.bash.has(x.tool_use_id)) out.push({ kind: 'react', raw: 'PostToolUse Bash error', label: failureLabel(ctx.bash.get(x.tool_use_id)), ts });
      ctx.bash.delete(x.tool_use_id);
    }
    if (results) out.push({ kind: 'progress', raw: 'tool result', ts });
    const text = (typeof c === 'string' ? c : Array.isArray(c) ? c.filter(x => isObj(x) && x.type === 'text').map(x => x.text).join(' ') : '').trim();
    if (text) {
      if (/^\[Request interrupted/i.test(text)) out.push({ kind: 'idle', raw: 'interrupted', label: 'Stopped by you', ts });
      else if (!text.startsWith('<')) out.push({ kind: 'think', raw: 'UserPromptSubmit', label: 'New task: ' + clip(text, 46), detail: detail(text), ts });
      else if (text.startsWith('<task-notification')) { const id = (/<tool-use-id>([^<]+)</.exec(text) || [])[1]; if (id && ctx.tasks.delete(id)) out.push(subStop(ts)); }
    }
  } else if (o.type === 'assistant') {
    const c = Array.isArray(m.content) ? m.content : [];
    let used = false;
    for (const x of c) {
      if (!isObj(x) || x.type !== 'tool_use') continue;
      used = true;
      const e = tool(String(x.name || 'tool'), x.input);
      if (e.kind === 'sub-start') remember(ctx.tasks, x.id, true);
      if (e.kind === 'run') remember(ctx.bash, x.id, e.detail || e.label);
      out.push({ ...e, ts });
    }
    if (!used && m.stop_reason === 'end_turn') out.push({ kind: 'done', raw: 'Stop', label: 'Finished the task', ts });
  }
  return out;
}

const newContext = () => ({ ...newFolders(), sessionId: '', model: '', tasks: new Map(), bash: new Map() });
module.exports = { provider: 'claude-code', parse, newContext, tool };
