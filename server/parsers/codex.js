'use strict';
// Codex session logs (CLI, IDE extension and desktop app): <CODEX_HOME>/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl
const { clip, base, detail, lineTs, isObj, textOf, failureLabel, seeFolder, newFolders, remember } = require('./util');

const READ_CMD = /^(rg|grep|cat|type|sed|head|tail|ls|dir|find|fd|wc|nl|less|more|bat|tree|pwd|get-content|get-childitem|select-string|git\s+(show|log|diff|status|grep|blame))\b/i;
const CHANGES = /^sed\b.*\s(?:-[a-z]*i|--in-place)|^(?:find|fd)\b.*\s-(?:delete|exec\w*|ok\w*|x|X)\b|^fd\b.*\s--exec/i;
// Filters that only pass text along, after something that reads.
const FILTER = /^(?:cd|sort|uniq|cut|select-object|sort-object|where-object|measure-object|format-\w+|out-string)\b/i;
const SHELL_TOOLS = ['exec_command', 'shell', 'container.exec', 'local_shell', 'shell_command'];

// Only reading if every part of the command reads. "cat a && npm test" runs something, and so does "sed -i" or writing to a file.
function readsOnly(cmd) {
  const plain = cmd.replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, '""').replace(/\d?>\s*(?:&\d|\/dev\/null|\$null)/gi, '');
  if (/>|`|\$\(/.test(plain)) return false;
  const parts = plain.split(/&&|\|\||[;|\n]/).map(s => s.trim()).filter(Boolean);
  const work = parts.filter(s => !FILTER.test(s));
  return work.length > 0 && work.every(s => READ_CMD.test(s) && !CHANGES.test(s));
}
function shell(raw, text) {
  const cmd = String(text || '').replace(/^(bash|zsh|sh|pwsh|powershell)(\.exe)?\s+(-lc|-c|-Command)\s+/i, '').replace(/^(["'])([\s\S]*)\1$/, '$2').trim();
  if (!cmd) return { kind: 'run', raw, label: 'Running a command', detail: '' };
  return readsOnly(cmd) ? { kind: 'read', raw, label: 'Reading: ' + clip(cmd, 40) } : { kind: 'run', raw, label: 'Running ' + clip(cmd, 48), detail: detail(cmd) };
}

// Newer versions wrap their tools in one called "exec", whose input is a small script: await tools.exec_command({cmd: "npm test"})
const WEIGHT = { edit: 5, ask: 4, run: 3, web: 2, read: 1 };
const STRING = /"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`/;
function unquote(s) {
  const body = s.slice(1, -1);
  return body.replace(/\\(u[0-9a-f]{4}|x[0-9a-f]{2}|[\s\S])/gi, (m, c) => (c.length > 1 ? String.fromCharCode(parseInt(c.slice(1), 16)) : { n: '\n', t: '\t', r: '\r' }[c] || c));
}
function script(raw, text) {
  const src = String(text || ''), found = [];
  for (const m of src.matchAll(/\btools\.(\w+)\s*\(/g)) {
    const args = src.slice(m.index + m[0].length, m.index + m[0].length + 20000), name = m[1];
    const cmd = new RegExp(`\\bcmd["']?\\s*:\\s*(${STRING.source})`).exec(args);
    if (name === 'exec_command') found.push(shell(raw, cmd ? unquote(cmd[1]) : ''));
    else if (name === 'write_stdin') found.push({ kind: 'run', raw, label: 'Running a command', detail: '' });
    else if (name === 'apply_patch') { const p = new RegExp(`^\\s*(${STRING.source})`).exec(args); found.push(tool(name, p ? unquote(p[1]) : src)); }
    else found.push({ ...tool(name, {}), raw: name });
  }
  const best = found.sort((a, b) => (WEIGHT[b.kind] || 0) - (WEIGHT[a.kind] || 0))[0];
  return best || { kind: 'think', raw, label: 'Running a script' };
}

function tool(name, argv) {
  let a = argv;
  if (typeof a === 'string') { try { a = JSON.parse(a); } catch { a = { raw: argv }; } }
  a = isObj(a) ? a : {};
  const raw = name || 'tool';
  if (SHELL_TOOLS.includes(name)) return shell(raw, a.cmd || (Array.isArray(a.command) ? a.command.join(' ') : a.command) || a.raw);
  if (name === 'exec') return a.cmd || a.command ? shell(raw, a.cmd || (Array.isArray(a.command) ? a.command.join(' ') : a.command)) : script(raw, typeof argv === 'string' ? argv : a.code || a.input);
  if (name === 'write_stdin' || name === 'wait') return { kind: 'run', raw, label: 'Waiting for a command' };
  if (name === 'apply_patch') {
    const src = typeof argv === 'string' ? argv : (a.input || a.raw || a.patch || '');
    const f = /\*\*\* (?:Update|Add|Delete) File: (.+)/.exec(String(src));
    return f ? { kind: 'edit', raw, label: 'Editing ' + base(f[1].trim()), file: base(f[1].trim()), op: 'edit' } : { kind: 'edit', raw, label: 'Editing files' };
  }
  if (name === 'update_plan') return { kind: 'plan', raw, label: 'Planning the steps' };
  if (name === 'spawn_agent') return { kind: 'sub-start', raw, label: clip(a.message || a.task || a.prompt || 'Helping out', 40) };
  if (/^(?:wait_agents?|close_agent|send_input|resume_agent)$/.test(name || '')) return { kind: 'think', raw, label: 'Working with a helper' };
  if (/^request_user_input/.test(name || '')) return { kind: 'ask', raw, label: 'Has a question for you' };
  if (name === 'view_image') return { kind: 'read', raw, label: 'Looking at an image' };
  if (/search/i.test(name || '')) return { kind: 'web', raw, label: 'Searching the web' };
  return { kind: 'think', raw, label: 'Using ' + clip(String(name || 'a tool').replace(/^mcp__/, '').replace(/__/g, ' '), 32) };   // unknown: general work, not editing
}

/* ---------------- results ---------------- */
const json = s => { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : null; } catch { return null; } };
// Exit codes, only from the places Codex reports them. Words like "exit 1" in a command's own output are not a result.
function exitCode(out) {
  const parts = Array.isArray(out) ? out.map(x => (typeof x === 'string' ? x : (x && x.text) || '')) : [out];
  let code = null;
  for (const p of parts) {
    const o = isObj(p) ? p : json(p);
    let c = null;
    if (o) { const v = [o.exit_code, o.exitCode, isObj(o.metadata) ? o.metadata.exit_code : null].find(Number.isInteger); if (v != null) c = v; }
    else if (typeof p === 'string') {
      const head = p.split(/^(?:Output|stdout):/im)[0], m = /^\s*(?:Process exited with code|Exit code:?|exit_code["']?\s*[:=])\s*(-?\d+)\s*$/im.exec(head);
      if (m) c = +m[1];
    }
    if (c != null && !code) code = c;                    // the first failure wins over a zero
  }
  return code;
}
const failed = out => { const c = exitCode(out); return c != null && c !== 0; };

// Starting a helper returns at once. It has finished only when a later result says so.
const FINAL = /^(?:completed|errored|failed|shutdown|closed|interrupted|not_found)$/i;
const agentId = o => o && [o.agent_id, o.agentId, o.id, o.task_name].find(v => typeof v === 'string' && v);
function finishedHelpers(out, ctx) {
  const text = typeof out === 'string' ? out : Array.isArray(out) ? textOf(out) : '', o = isObj(out) ? out : json(text), done = [];
  const st = o && (isObj(o.status) ? o.status : isObj(o.statuses) ? o.statuses : null);
  for (const id of ctx.agents) {
    const s = st ? st[id] : o && agentId(o) === id ? o.status : null;
    const word = typeof s === 'string' ? s : isObj(s) ? Object.keys(s)[0] : '';
    if (FINAL.test(word || '')) done.push(id);
  }
  return done;
}

function parse(o, ctx) {
  const out = [];
  if (!isObj(o)) return out;
  const p = isObj(o.payload) ? o.payload : {}, t = o.type, pt = p.type, ts = lineTs(o.timestamp);
  const stop = () => out.push({ kind: 'sub-stop', raw: 'agent finished', label: 'Helper finished', ts });
  seeFolder(ctx, p.cwd);
  if (t === 'session_meta' && p.id) ctx.sessionId = String(p.id);
  if ((t === 'turn_context' || t === 'session_meta') && typeof p.model === 'string' && p.model) ctx.model = p.model;
  if (t === 'event_msg') {
    if (pt === 'task_started') out.push({ kind: 'think', raw: 'task_started', label: 'Started a task', ts });
    else if (pt === 'user_message' && p.message) out.push({ kind: 'think', raw: 'user_message', label: 'New task: ' + clip(p.message, 46), detail: detail(p.message), ts });
    else if (pt === 'task_complete') { ctx.agents.clear(); out.push({ kind: 'done', raw: 'task_complete', label: 'Finished the task', ts }); }
    else if (pt === 'turn_aborted') out.push({ kind: 'idle', raw: 'turn_aborted', label: 'Stopped', ts });
  } else if (t === 'response_item') {
    if (pt === 'function_call' || pt === 'custom_tool_call' || pt === 'local_shell_call') {
      const argv = pt === 'custom_tool_call' ? (p.input ?? p.arguments) : p.arguments;
      const e = pt === 'local_shell_call'
        ? tool('local_shell', isObj(p.action) && p.action.command ? { command: p.action.command } : {})
        : tool(p.name, argv);
      const args = isObj(argv) ? argv : json(argv);
      if (p.call_id) remember(ctx.calls, p.call_id, { ...e, name: p.name, target: args && (args.id || args.agent_id || args.target) });
      out.push({ ...e, ts });
    } else if (pt === 'web_search_call') out.push({ kind: 'web', raw: 'web_search', label: 'Searching the web', ts });
    else if (pt === 'function_call_output' || pt === 'custom_tool_call_output' || pt === 'local_shell_call_output') {
      const c = ctx.calls.get(p.call_id) || {};
      ctx.calls.delete(p.call_id);
      if (c.kind === 'sub-start') {
        const r = isObj(p.output) ? p.output : json(typeof p.output === 'string' ? p.output : textOf(p.output)), id = agentId(r) || 'call:' + p.call_id;
        if (r && typeof r.status === 'string' && FINAL.test(r.status)) stop(); else ctx.agents.add(id);
      } else if (c.name === 'close_agent') { if (ctx.agents.delete(c.target)) stop(); }
      else if (/^wait(?:_agents?)?$/.test(c.name || '') && ctx.agents.size) { for (const id of finishedHelpers(p.output, ctx)) { ctx.agents.delete(id); stop(); } }
      if (c.kind === 'run' && failed(p.output)) out.push({ kind: 'react', raw: 'command failed', label: failureLabel(c.detail || c.label), ts });
      if (c.kind !== 'ask') out.push({ kind: 'progress', raw: 'tool result', ts });
    }
  }
  return out;
}

const newContext = () => ({ ...newFolders(), sessionId: '', model: '', calls: new Map(), agents: new Set() });
module.exports = { provider: 'codex', parse, newContext, tool, exitCode };
