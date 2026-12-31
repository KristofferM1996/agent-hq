'use strict';
// The self-check: it finds the usual problems, and its report contains nothing private.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { runChecks, format } = require('../server/doctor');
const hooks = require('../server/hooks');
const { ensureHookSecret } = require('../server/config');
const { fakePaths, appDir } = require('./helpers');

const free = async () => ({ state: 'free' });
const levelOf = (r, area, re) => (r.checks.find(c => c.area === area && (!re || re.test(c.text))) || {}).level;

test('a healthy setup with logs and hooks: counts and versions, and nothing private in the report', async () => {
  const p = fakePaths();
  const dir = path.join(p.claude, 'projects', 'C--code-secret-project');
  fs.mkdirSync(dir, { recursive: true });
  const now = new Date().toISOString();
  fs.writeFileSync(path.join(dir, 'aaaaaaaa-0000-4000-8000-000000000009.jsonl'), [
    { type: 'user', cwd: 'C:\\code\\secret-project', sessionId: 's1', timestamp: now, message: { content: 'Prepare the acquisition memo' } },
    { type: 'assistant', timestamp: now, message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 't1', name: 'Edit', input: { file_path: 'C:\\code\\secret-project\\memo.md' } }, { type: 'tool_use', id: 't2', name: 'mcp__crm__lookup', input: {} }] } }
  ].map(o => JSON.stringify(o)).join('\n') + '\n');
  hooks.setHooks(p.claude, p.data, appDir, false);
  ensureHookSecret(p.data);
  fs.writeFileSync(path.join(p.data, 'config.json'), JSON.stringify({ assignments: [{ employeeId: 'claude-code', project: 'secret-project' }] }));
  const r = await runChecks({ paths: p, appDir, port: 4317, probePort: free, env: {} });
  const text = format(r);
  assert.equal(r.problems, 0, text);
  assert.equal(levelOf(r, 'Hooks'), 'ok');
  assert.equal(levelOf(r, 'Claude Code'), 'ok');
  assert.match(text, /model claude-opus-5-5/);
  assert.match(text, /mcp__crm__lookup \(1\)/, 'unknown tools are listed so the reader can be improved');
  for (const s of ['acquisition', 'memo', 'secret-project', p.home]) assert.ok(!text.includes(s), `"${s}" is not in the report`);
  assert.match(text, /~/, 'the user folder is shown as ~');
});

test('finds damaged settings, hooks for another folder, a busy port and approvals without hooks', async () => {
  const p = fakePaths();
  fs.writeFileSync(path.join(p.data, 'config.json'), '{ not json');
  let r = await runChecks({ paths: p, appDir, port: 4317, probePort: async () => ({ state: 'other', status: 404 }), env: {} });
  assert.equal(levelOf(r, 'Settings'), 'fail');
  assert.equal(levelOf(r, 'Port'), 'fail');
  assert.equal(levelOf(r, 'Claude Code'), 'warn', 'no logs');
  fs.writeFileSync(path.join(p.data, 'config.json'), JSON.stringify({ approveFromOffice: true }));
  r = await runChecks({ paths: p, appDir, port: 4317, probePort: free, env: {} });
  assert.equal(levelOf(r, 'Hooks'), 'warn', 'approvals on, but no hooks');
  hooks.setHooks(p.claude, p.data, path.join(p.home, 'old-folder', 'agent-office'), false);
  r = await runChecks({ paths: p, appDir, port: 4317, probePort: free, env: {} });
  assert.equal(levelOf(r, 'Hooks'), 'warn');
  assert.match(format(r), /another folder/);
  assert.ok(!format(r).includes(p.home), 'the old folder is shown under ~');
  fs.writeFileSync(hooks.settingsFile(p.claude), '{ broken');
  r = await runChecks({ paths: p, appDir, port: 4317, probePort: free, env: {} });
  assert.equal(levelOf(r, 'Hooks'), 'fail', 'invalid settings.json');
  assert.ok(r.problems >= 1);
});
