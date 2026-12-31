'use strict';
// The decision log: what is recorded, what is never recorded, retention and deletion.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { DecisionLog } = require('../server/decisions');
const { createApp } = require('../server/app');
const { tmpdir, fakePaths, request, freePort, appDir, clock } = require('./helpers');
const wait = ms => new Promise(r => setTimeout(r, ms));

test('entries are appended per month, listed newest first, and damaged lines are skipped', () => {
  const c = clock(Date.parse('2026-11-30T23:00:00Z')), log = new DecisionLog(tmpdir('dl'), c);
  log.record({ type: 'decision', requestId: 'a' });
  c.advance(2 * 3600e3);
  log.record({ type: 'decision', requestId: 'b' });
  fs.appendFileSync(log.file(c()), '{not json\n');
  log.record({ type: 'confirmed', requestId: 'b' });
  assert.deepEqual(fs.readdirSync(log.dir).sort(), ['decisions-2026-11.jsonl', 'decisions-2026-12.jsonl']);
  assert.deepEqual(log.list().map(e => e.requestId + e.type), ['bconfirmed', 'bdecision', 'adecision']);
  assert.equal(log.count(), 4, 'the damaged line is counted as a line but not listed');
});

test('retention removes old entries, and everything can be deleted', () => {
  const c = clock(Date.parse('2026-09-10T10:00:00Z')), log = new DecisionLog(tmpdir('dl'), c);
  log.record({ requestId: 'sept' });
  c.set(Date.parse('2026-12-01T10:00:00Z')); log.record({ requestId: 'dec-1' });
  c.set(Date.parse('2026-12-20T10:00:00Z')); log.record({ requestId: 'dec-20' });
  log.prune(10);
  assert.deepEqual(log.list().map(e => e.requestId), ['dec-20'], 'whole old months and older lines of this month are gone');
  assert.equal(log.deleteAll(), 1);
  assert.deepEqual(log.list(), []);
});

async function boot() {
  const paths = fakePaths(), port = await freePort();
  const app = createApp({ paths, port, appDir, approvalTtlMs: 300 });
  await new Promise(r => app.start(r));
  const t = app.guard.token, origin = `http://localhost:${port}`;
  const api = (method, p, body) => request(port, { method, path: p, body, headers: { 'X-Agent-Office-Token': t, Origin: origin } });
  const sse = http.get({ host: '127.0.0.1', port, path: `/api/events?t=${t}`, headers: { Host: `localhost:${port}` } }); sse.on('error', () => { });
  await wait(100);
  const hook = body => request(port, { method: 'POST', path: '/api/hook/claude', body, headers: { 'X-Agent-Office': '1', 'X-Agent-Office-Secret': app.hookSecret } });
  const cfg = (await api('GET', '/api/state')).json.config;
  await api('PUT', '/api/config', { config: { ...cfg, approveFromOffice: true, assignments: [{ employeeId: 'claude-code', sessionId: 'A', provider: '', project: '' }, { employeeId: 'chatgpt', sessionId: 'C', provider: '', project: '' }] } });
  return { app, paths, api, hook, done: () => new Promise(r => { sse.destroy(); app.stop(r); }) };
}
const decide = async (s, decision) => {
  const q = (await s.api('GET', '/api/state')).json.requests[0];
  return s.api('POST', '/api/decide', { id: q.id, sessionKey: q.sessionKey, commandHash: q.commandHash, decision });
};

test('a decision is logged with the exact command, the agent, the result, and later whether the session continued', async () => {
  const s = await boot();
  try {
    const cmd = 'git push origin main  \\\n  --tags';
    const p = s.hook({ session_id: 'A', cwd: '/c/api', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: cmd } });
    await wait(80);
    assert.equal((await decide(s, 'allow')).status, 200);
    await p;
    await wait(600);                                                 // progress counts from half a second after the request
    await s.hook({ session_id: 'A', hook_event_name: 'Stop' });     // the session moves on
    await wait(100);
    const { entries } = (await s.api('GET', '/api/decisions')).json;
    const d = entries.find(e => e.type === 'decision');
    assert.equal(d.decision, 'allow'); assert.equal(d.result, 'delivered'); assert.equal(d.by, 'founder');
    assert.equal(d.employeeId, 'claude-code'); assert.equal(d.command, cmd, 'exact command'); assert.equal(d.tool, 'Bash');
    assert.ok(entries.some(e => e.type === 'confirmed' && e.requestId === d.requestId), 'the session continued after the approval');
    // a second try is refused and logged as such
    assert.equal((await decide(s, 'deny')).status, 409);
    assert.equal((await s.api('GET', '/api/decisions')).json.entries[0].result, 'not_pending');
  } finally { await s.done(); }
});

test('expired requests are logged; confidential sessions are logged without the command; privacy mode hides commands in the viewer', async () => {
  const s = await boot();
  try {
    await s.hook({ session_id: 'A', cwd: '/c/api', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npm publish' } });   // nobody answers
    let entries = (await s.api('GET', '/api/decisions')).json.entries;
    assert.equal(entries[0].type, 'expired'); assert.equal(entries[0].command, 'npm publish');
    const p = s.hook({ session_id: 'C', cwd: '/c/board-notes', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'cat term-sheet.md' } });
    await wait(60);
    const q = (await s.api('GET', '/api/state')).json.requests[0];
    await s.api('POST', '/api/reveal', { id: q.id });
    await s.api('POST', '/api/decide', { id: q.id, sessionKey: q.sessionKey, commandHash: q.commandHash, decision: 'deny' });
    await p;
    const raw = fs.readFileSync(path.join(s.paths.data, 'decisions', fs.readdirSync(path.join(s.paths.data, 'decisions'))[0]), 'utf8');
    assert.ok(!raw.includes('term-sheet') && !raw.includes('board-notes'), 'nothing from the confidential session is written to disk');
    entries = (await s.api('GET', '/api/decisions')).json.entries;
    const c = entries.find(e => e.employeeId === 'chatgpt' && e.type === 'decision');
    assert.equal(c.confidential, true); assert.equal(c.command, null); assert.match(c.commandHash, /^[0-9a-f]{64}$/);
    const cfg = (await s.api('GET', '/api/state')).json.config;
    await s.api('PUT', '/api/config', { config: { ...cfg, privacy: { mode: true, hideProjects: false } } });
    entries = (await s.api('GET', '/api/decisions')).json.entries;
    assert.ok(!JSON.stringify(entries).includes('npm publish'), 'privacy mode keeps commands out of the browser');
    assert.equal((await s.api('POST', '/api/decisions/delete', {})).json.ok, true);
    assert.deepEqual((await s.api('GET', '/api/decisions')).json.entries, []);
  } finally { await s.done(); }
});
