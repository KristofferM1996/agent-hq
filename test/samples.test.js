'use strict';
// Anonymised samples: no content survives, and the log readers still see the same events.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { analyse, sanitizeLines, command, exportSamples } = require('../server/samples');
const employees = require('../server/employees');
const { fakePaths } = require('./helpers');

const SECRETS = ['Alexandra', 'demo-api', 'rate-limit', 'term sheet', 'C:\\code', 'C:/code', 'acme-secret', 'payments.test', 'hunter2', 'example.org', 'Draft the reply', 'invoice'];
const iso = s => `2026-12-19T09:00:${String(s).padStart(2, '0')}Z`;
const FIXTURES = {
  'claude-code': [
    { type: 'user', cwd: 'C:\\code\\demo-api', sessionId: '7d1f0c2a-4b8e-4f61-9a3d-2c5e8b9f1a01', timestamp: iso(1), message: { role: 'user', content: 'Draft the reply to Alexandra about the term sheet' } },
    { type: 'user', cwd: 'C:\\code\\demo-api', timestamp: iso(2), message: { role: 'user', content: '<command-name>/clear</command-name>' } },
    { type: 'assistant', timestamp: iso(3), message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'I will look at rate-limit.ts' }, { type: 'tool_use', id: 'toolu_1', name: 'Read', input: { file_path: 'C:\\code\\demo-api\\src\\rate-limit.ts' } }] } },
    { type: 'assistant', timestamp: iso(4), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 'toolu_2', name: 'Bash', input: { command: 'npm test -- payments.test --password hunter2', description: 'Run the payments tests' } }] } },
    { type: 'user', timestamp: iso(5), message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_2', is_error: true, content: '2 tests failed in payments.test.ts' }] } },
    { type: 'assistant', timestamp: iso(6), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 'toolu_3', name: 'Task', input: { description: 'Search acme-secret usages', subagent_type: 'Explore' } }] } },
    { type: 'user', timestamp: iso(7), message: { content: [{ type: 'tool_result', tool_use_id: 'toolu_3', content: 'Found acme-secret in 3 files' }] } },
    { type: 'assistant', timestamp: iso(8), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 'toolu_4', name: 'WebFetch', input: { url: 'https://example.org/docs' } }, { type: 'tool_use', id: 'toolu_5', name: 'mcp__github__create_issue', input: { title: 'invoice bug' } }] } },
    { type: 'user', timestamp: iso(9), message: { content: '[Request interrupted by user]' } },
    { type: 'assistant', timestamp: iso(10), message: { model: 'claude-opus-5-5', stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done with demo-api' }] } }
  ],
  'codex': [
    { timestamp: iso(1), type: 'session_meta', payload: { id: '019b2c3d-4e5f-7a8b-9c0d-1e2f3a4b5c06', cwd: 'C:\\code\\demo-api', git: { branch: 'feature/rate-limit', repository_url: 'https://github.com/acme-secret/repo' } } },
    { timestamp: iso(2), type: 'turn_context', payload: { model: 'gpt-5.5', cwd: 'C:\\code\\demo-api' } },
    { timestamp: iso(3), type: 'event_msg', payload: { type: 'user_message', message: 'Fix the invoice totals for Alexandra' } },
    { timestamp: iso(4), type: 'response_item', payload: { type: 'function_call', name: 'exec_command', arguments: '{"cmd":"rg -n \\"acme-secret\\" src"}', call_id: 'c1' } },
    { timestamp: iso(5), type: 'response_item', payload: { type: 'function_call_output', call_id: 'c1', output: 'src/invoice.ts:3 acme-secret' } },
    { timestamp: iso(6), type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch', input: '*** Begin Patch\n*** Update File: src/invoice.ts\n+const key = "hunter2"\n*** End Patch', call_id: 'c2' } },
    { timestamp: iso(7), type: 'response_item', payload: { type: 'function_call', name: 'exec_command', arguments: '{"cmd":"pytest -q tests/payments.test.py"}', call_id: 'c3' } },
    { timestamp: iso(8), type: 'response_item', payload: { type: 'function_call_output', call_id: 'c3', output: '1 failed\nProcess exited with code 1' } },
    { timestamp: iso(9), type: 'response_item', payload: { type: 'function_call', name: 'spawn_agent', arguments: '{"message":"Check invoice callers"}', call_id: 'c4' } },
    { timestamp: iso(10), type: 'response_item', payload: { type: 'function_call_output', call_id: 'c4', output: 'ok' } },
    { timestamp: iso(11), type: 'event_msg', payload: { type: 'task_complete' } }
  ],
  'antigravity': [
    { step_index: 0, type: 'USER_INPUT', content: 'Compare acme-secret pricing for Alexandra', created_at: iso(1) },
    { step_index: 1, type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'read_file', args: { Path: '"C:/code/demo-api/src/invoice.ts"' } }], created_at: iso(2) },
    { step_index: 2, type: 'EXECUTION_RESULT', content: 'file text with hunter2', created_at: iso(3) },
    { step_index: 3, type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'run_command', args: { CommandLine: '"npm run build -- --env=prod-acme-secret"' } }, { name: 'read_url_content', args: { Url: '"https://example.org/pricing"' } }], created_at: iso(4) },
    { step_index: 4, type: 'PLANNER_RESPONSE', content: 'All done for demo-api', created_at: iso(5) }
  ]
};
const kinds = (provider, objects) => analyse(provider, objects.map(o => JSON.stringify(o))).perLine.map(x => x && x.kinds);

for (const [provider, lines] of Object.entries(FIXTURES)) {
  test(`${provider}: anonymised lines keep the same events and lose all content`, () => {
    const clean = sanitizeLines(lines);
    assert.deepEqual(kinds(provider, clean), kinds(provider, lines), 'the parser sees the same events');
    const text = JSON.stringify(clean);
    for (const s of SECRETS) assert.ok(!text.includes(s) && !text.includes(s.replace(/\\/g, '\\\\')), `"${s}" was removed`);
  });
}

test('commands keep tools, sub-commands and flags, and lose their arguments', () => {
  assert.equal(command('npm test -- payments --password hunter2'), 'npm test -- … --password …');
  assert.equal(command('rg -n "acme secret" src'), 'rg -n …');
  assert.equal(command('git push origin feature/x --force-with-lease'), 'git push … --force-with-lease');
  assert.equal(command('curl https://example.org/?token=abc'), 'curl …');
});

test('the export reads recent logs, leaves out confidential and excluded sessions, and contains no content', () => {
  const p = fakePaths();
  const write = (rel, objs) => { const f = path.join(p.claude, 'projects', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, objs.map(o => JSON.stringify(o)).join('\n') + '\n'); };
  const at = (proj, sid) => FIXTURES['claude-code'].map(o => ({ ...o, cwd: `C:\\code\\${proj}`, sessionId: sid, timestamp: new Date().toISOString() }));
  write('C--code-demo-api/aaaaaaaa-0000-4000-8000-000000000001.jsonl', at('demo-api', 'aaaaaaaa-0000-4000-8000-000000000001'));
  write('C--code-board-notes/aaaaaaaa-0000-4000-8000-000000000002.jsonl', at('board-notes', 'aaaaaaaa-0000-4000-8000-000000000002'));
  write('C--code-private/aaaaaaaa-0000-4000-8000-000000000003.jsonl', at('private', 'aaaaaaaa-0000-4000-8000-000000000003'));
  const cfg = employees.normalize({ ...employees.DEFAULT_CONFIG, assignments: [{ employeeId: 'chatgpt', project: 'board-notes' }], sources: { include: [], exclude: ['private'], confidential: [], excludeSessions: [] } });
  const out = exportSamples({ paths: p, config: cfg, version: 'test' });
  assert.equal(out.providers['claude-code'].length, 1, 'only the visible session');
  assert.equal(out.skipped.confidentialOrExcluded, 2, 'the advisor\u2019s confidential session and the excluded project are left out');
  const s = out.providers['claude-code'][0];
  assert.ok(s.stats.kinds.read >= 1 && s.stats.unknownTools['mcp__github__create_issue'] === 1, 'the stats show what the reader made of it');
  const text = JSON.stringify(out);
  for (const x of [...SECRETS, 'board-notes', 'private']) assert.ok(!text.includes(x) && !text.includes(x.replace(/\\/g, '\\\\')), `"${x}" is not in the export`);
});
