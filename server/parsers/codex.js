'use strict';
// Codex session logs (CLI, IDE extension and desktop app): <CODEX_HOME>/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl
const { clip, base, detail, lineTs, isObj } = require('./util');

const READ_CMD = /^(rg|grep|cat|type|sed|head|tail|ls|dir|find|fd|wc|nl|less|more|bat|tree|pwd|get-content|select-string|git\s+(show|log|diff|status|grep|blame))\b/i;
const SHELL_TOOLS = ['exec_command', 'shell', 'container.exec', 'local_shell', 'shell_command'];

function tool(name, argv) {
  let a = argv;
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = { raw: argv }; } }
  a = isObj(a) ? a : {};
  const raw = name || 'tool';
  if (SHELL_TOOLS.includes(name)) {
    let cmd = a.cmd || (Array.isArray(a.command) ? a.command.join(' ') : a.command) || a.raw || '';
    cmd = String(cmd).replace(/^(bash|zsh|sh|pwsh|powershell)(\.exe)?\s+(-lc|-c|-Command)\s+/i, '').replace(/^["']|["']$/g, '');
    return READ_CMD.test(cmd.trim()) ? { kind: 'read', raw, label: 'Reading: ' + clip(cmd, 40) } : { kind: 'run', raw, label: 'Running ' + clip(cmd, 48), detail: detail(cmd) };
  }
  if (name === 'apply_patch') {
    const src = typeof argv === 'string' ? argv : (a.input || a.raw || a.patch || '');
    const f = /\*\*\* (?:Update|Add|Delete) File: (.+)/.exec(String(src));
    return f ? { kind: 'edit', raw, label: 'Editing ' + base(f[1].trim()), file: base(f[1].trim()), op: 'edit' } : { kind: 'edit', raw, label: 'Editing files' };
  }
  if (name === 'update_plan') return { kind: 'plan', raw, label: 'Planning the steps' };
  if (name === 'spawn_agent') return { kind: 'sub-start', raw, label: clip(a.message || a.task || a.prompt || 'Helping out', 40) };
  if (name === 'view_image') return { kind: 'read', raw, label: 'Looking at an image' };
  if (/search/i.test(name || '')) return { kind: 'web', raw, label: 'Searching the web' };
  return { kind: 'think', raw, label: 'Using ' + clip(name || 'a tool', 32) };   // unknown: general work, not editing
}

const failed = out => /exit(?:ed)?(?: with)?(?: code|_code)?["':\s]*[1-9]/i.test(typeof out === 'string' ? out : JSON.stringify(out || ''));

function parse(o, ctx) {
  const out = [];
  if (!isObj(o)) return out;
  const p = isObj(o.payload) ? o.payload : {}, t = o.type, pt = p.type, ts = lineTs(o.timestamp);
  if (typeof p.cwd === 'string' && p.cwd) { ctx.cwd = p.cwd; ctx.project = base(p.cwd); }
  if (t === 'session_meta' && p.id) ctx.sessionId = String(p.id);
  if ((t === 'turn_context' || t === 'session_meta') && typeof p.model === 'string' && p.model) ctx.model = p.model;
  if (t === 'event_msg') {
    if (pt === 'task_started') out.push({ kind: 'think', raw: 'task_started', label: 'Started a task', ts });
    else if (pt === 'user_message' && p.message) out.push({ kind: 'think', raw: 'user_message', label: 'New task: ' + clip(p.message, 46), detail: detail(p.message), ts });
    else if (pt === 'task_complete') out.push({ kind: 'done', raw: 'task_complete', label: 'Finished the task', ts });
    else if (pt === 'turn_aborted') out.push({ kind: 'idle', raw: 'turn_aborted', label: 'Stopped', ts });
  } else if (t === 'response_item') {
    if (pt === 'function_call' || pt === 'custom_tool_call' || pt === 'local_shell_call') {
      const e = pt === 'local_shell_call'
        ? tool('local_shell', isObj(p.action) && p.action.command ? { command: p.action.command } : {})
        : tool(p.name, pt === 'custom_tool_call' ? (p.input ?? p.arguments) : p.arguments);
      if (p.call_id) ctx.calls.set(p.call_id, e);
      out.push({ ...e, ts });
    } else if (pt === 'web_search_call') out.push({ kind: 'web', raw: 'web_search', label: 'Searching the web', ts });
    else if (pt === 'function_call_output' || pt === 'custom_tool_call_output' || pt === 'local_shell_call_output') {
      const c = ctx.calls.get(p.call_id) || {};
      ctx.calls.delete(p.call_id);
      if (c.kind === 'sub-start') out.push({ kind: 'sub-stop', raw: 'agent finished', label: 'Helper finished', ts });
      else if (c.kind === 'run' && failed(p.output)) out.push({ kind: 'react', raw: 'command failed', label: /test|pytest|jest|vitest|mocha/i.test((c.label || '') + ' ' + JSON.stringify(p.output || '')) ? 'Tests failed' : 'Command failed', ts });
      out.push({ kind: 'progress', raw: 'tool result', ts });
    }
  }
  return out;
}

const newContext = () => ({ cwd: '', project: '', sessionId: '', model: '', calls: new Map() });
module.exports = { provider: 'codex', parse, newContext, tool };
