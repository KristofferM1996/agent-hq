'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const claude = require('../server/parsers/claude');
const codex = require('../server/parsers/codex');
const ag = require('../server/parsers/antigravity');

const run = (parser, lines) => { const ctx = parser.newContext(); const out = []; for (const l of lines) out.push(...parser.parse(l, ctx)); return { ctx, out }; };

test('Claude Code: prompt, tools, failure, helper and finish, with log timestamps, folder and model', () => {
  const { ctx, out } = run(claude, [
    { type: 'user', cwd: 'C:\\code\\shop-api', sessionId: 's1', timestamp: '2026-12-19T09:00:00Z', message: { content: 'Add rate limiting' } },
    { type: 'assistant', timestamp: '2026-12-19T09:00:05Z', message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 't1', name: 'Read', input: { file_path: 'C:\\code\\shop-api\\src\\routes.ts' } }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't2', name: 'Bash', input: { command: 'npm test' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't2', is_error: true, content: '2 tests failed' }] } },
    { type: 'assistant', message: { content: [{ type: 'tool_use', id: 't3', name: 'Task', input: { description: 'Find callers' } }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't3', content: 'done' }] } },
    { type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] } }
  ]);
  assert.equal(ctx.project, 'shop-api');
  assert.equal(ctx.cwd, 'C:\\code\\shop-api');
  assert.equal(ctx.model, 'claude-opus-5-5');
  assert.deepEqual(out.map(e => e.kind), ['think', 'read', 'run', 'react', 'progress', 'sub-start', 'sub-stop', 'progress', 'done']);
  assert.equal(out[0].ts, Date.parse('2026-12-19T09:00:00Z'));
  assert.equal(out[0].detail, 'Add rate limiting');
  assert.equal(out[1].file, 'routes.ts');
  assert.equal(out[2].detail, 'npm test');
  assert.equal(out[3].label, 'Tests failed');
});

test('Claude Code: ignores helper transcripts, meta lines, command tags and non-objects', () => {
  const { out } = run(claude, [
    { type: 'user', isSidechain: true, message: { content: 'helper prompt' } },
    { type: 'user', isMeta: true, message: { content: 'meta' } },
    { type: 'user', message: { content: '<command-name>/clear</command-name>' } },
    null, 42, 'text', [1, 2]
  ]);
  assert.equal(out.length, 0);
});

test('Claude Code: a future timestamp is replaced by now', () => {
  const { out } = run(claude, [{ type: 'user', timestamp: '2999-01-01T00:00:00Z', message: { content: 'hi' } }]);
  assert.ok(out[0].ts <= Date.now());
});

test('Codex: session id, folder, model, read vs run, patch file, failed tests, helper, finish', () => {
  const { ctx, out } = run(codex, [
    { type: 'session_meta', payload: { id: 'abc', cwd: '/home/me/invoice-app' } },
    { type: 'turn_context', payload: { model: 'gpt-5.5' } },
    { type: 'event_msg', payload: { type: 'user_message', message: 'Speed up export' } },
    { type: 'response_item', payload: { type: 'function_call', name: 'exec_command', arguments: '{"cmd":"rg -n export app"}', call_id: 'c1' } },
    { type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch', input: '*** Begin Patch\n*** Update File: app/export.py\n', call_id: 'c2' } },
    { type: 'response_item', payload: { type: 'function_call', name: 'exec_command', arguments: '{"cmd":"pytest -q"}', call_id: 'c3' } },
    { type: 'response_item', payload: { type: 'function_call_output', call_id: 'c3', output: '1 failed\nProcess exited with code 1' } },
    { type: 'response_item', payload: { type: 'function_call', name: 'spawn_agent', arguments: '{"message":"Check callers"}', call_id: 'c4' } },
    { type: 'response_item', payload: { type: 'function_call_output', call_id: 'c4', output: 'ok' } },
    { type: 'event_msg', payload: { type: 'task_complete' } }
  ]);
  assert.equal(ctx.sessionId, 'abc'); assert.equal(ctx.project, 'invoice-app'); assert.equal(ctx.model, 'gpt-5.5');
  assert.deepEqual(out.map(e => e.kind), ['think', 'read', 'edit', 'run', 'react', 'progress', 'sub-start', 'progress', 'done'], 'starting a helper does not mean it has finished');
  assert.equal(out[2].file, 'export.py');
  assert.equal(out[4].label, 'Tests failed');
});

test('Codex: malformed arguments do not throw', () => {
  const { out } = run(codex, [{ type: 'response_item', payload: { type: 'function_call', name: 'exec_command', arguments: '{not json', call_id: 'x' } }]);
  assert.equal(out[0].kind, 'run');
});

test('Antigravity: prompt, confirmed tools, encoded arguments, result step and finish', () => {
  const { out } = run(ag, [
    { step_index: 0, type: 'USER_INPUT', content: 'Make the header sticky', created_at: '2026-12-19T08:00:00Z' },
    { step_index: 1, type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'read_file', args: { Path: '"C:/site/src/Header.tsx"' } }] },
    { step_index: 2, type: 'EXECUTION_RESULT' },
    { step_index: 3, type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'run_command', args: { CommandLine: '"npm run build"' } }, { name: 'grep_search', args: { query: 'TODO' } }] },
    { step_index: 5, type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'mystery_tool', args: {} }] },
    { step_index: 7, type: 'PLANNER_RESPONSE', content: 'All done' },
    { not: 'a step' }
  ]);
  assert.deepEqual(out.map(e => e.kind), ['think', 'read', 'progress', 'run', 'read', 'think', 'done']);
  assert.equal(out[1].label, 'Reading Header.tsx');
  assert.equal(out[3].label, 'Running npm run build');
  assert.equal(out[5].label, 'Using mystery_tool');
  assert.equal(out[5].kind, 'think', 'an unknown tool is general work, not editing');
  assert.equal(out[0].ts, Date.parse('2026-12-19T08:00:00Z'));
});

test('Claude Code: task-list tools are planning, tool search is research, unknown tools are general work', () => {
  const claude = require('../server/parsers/claude');
  assert.equal(claude.tool('TaskCreate', {}).kind, 'plan');
  assert.equal(claude.tool('TaskUpdate', {}).kind, 'plan');
  assert.equal(claude.tool('ToolSearch', {}).kind, 'read');
  const u = claude.tool('mcp__github__create_issue', { title: 'x' });
  assert.equal(u.kind, 'think'); assert.equal(u.label, 'Using github create_issue');
});
