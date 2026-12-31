'use strict';
// End-to-end tests of the HTTP server: security, hooks, approvals, multi-session, privacy and config.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const { createApp } = require('../server/app');
const { fakePaths, request, freePort, appDir } = require('./helpers');

async function boot(opts = {}) {
  const paths = fakePaths(), port = await freePort();
  const app = createApp({ paths, port, appDir, approvalTtlMs: opts.ttl || 60e3, ...opts });
  await new Promise(r => app.start(r));
  const t = app.guard.token, origin = `http://localhost:${port}`;
  const api = (method, p, body, headers = {}) => request(port, { method, path: p, body, headers: { 'X-Agent-Office-Token': t, Origin: origin, ...headers } });
  // Keep an event-stream client connected, as the open office page would be.
  const sse = http.get({ host: '127.0.0.1', port, path: `/api/events?t=${t}`, headers: { Host: `localhost:${port}` } });
  sse.on('error', () => { });
  await new Promise(r => setTimeout(r, 100));
  const hook = body => request(port, { method: 'POST', path: '/api/hook/claude', body, headers: { 'X-Agent-Office': '1', 'X-Agent-Office-Secret': app.hookSecret } });
  const done = () => new Promise(r => { sse.destroy(); app.stop(r); });
  return { app, paths, port, api, hook, done };
}
const wait = ms => new Promise(r => setTimeout(r, ms));

test('security headers, host check, token and origin checks', async () => {
  const s = await boot();
  try {
    const page = await request(s.port, { path: '/' });
    assert.equal(page.status, 200);
    assert.equal(page.headers['x-frame-options'], 'DENY');
    assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.match(page.headers['content-security-policy'], /default-src 'self'/);
    assert.ok(page.body.includes(s.app.guard.token), 'the token is placed in the served page');
    assert.equal((await request(s.port, { path: '/', headers: { Host: 'evil.example:80' } })).status, 403, 'DNS rebinding is refused');
    assert.equal((await request(s.port, { path: '/api/state' })).status, 403, 'no token');
    assert.equal((await s.api('GET', '/api/state')).status, 200);
    assert.equal((await s.api('PUT', '/api/config', { config: {} }, { Origin: 'https://evil.example' })).status, 403, 'foreign origin');
    assert.equal((await s.api('PUT', '/api/config', { config: {} }, { Origin: '' })).status, 403, 'missing origin');
    assert.equal((await request(s.port, { method: 'POST', path: '/api/hook/claude', body: {}, headers: { 'X-Agent-Office': '1', Origin: `http://localhost:${s.port}` } })).status, 403, 'browsers cannot post hook events');
    assert.equal((await request(s.port, { path: '/js/../../agent-office.js' })).status, 404, 'no path traversal');
  } finally { await s.done(); }
});

test('approvals from the office are off by default: the hook gets no decision and the provider asks as usual', async () => {
  const s = await boot();
  try {
    const r = await s.hook({ session_id: 'A', cwd: '/c/shop-api', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npm install x' } });
    assert.equal(r.status, 200); assert.equal(r.body, '{}');
    const st = (await s.api('GET', '/api/state')).json;
    assert.equal(st.requests[0].state, 'notified');
    assert.equal(st.requests[0].answerable, false);
    assert.equal(st.requests[0].command, 'npm install x');
  } finally { await s.done(); }
});

test('with approvals on: full round trip, exact command, session-bound, single use, delivery confirmed', async () => {
  const s = await boot();
  try {
    const cfg = (await s.api('GET', '/api/state')).json.config;
    assert.equal((await s.api('PUT', '/api/config', { config: { ...cfg, approveFromOffice: true } })).status, 200);
    const cmd = 'git push origin main   --force-with-lease\n# second line';
    const hookReply = s.hook({ session_id: 'A', cwd: '/c/shop-api', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: cmd, description: 'Push' } });
    await wait(150);
    const req = (await s.api('GET', '/api/state')).json.requests[0];
    assert.equal(req.state, 'pending');
    assert.equal(req.command, cmd, 'shown exactly as received, not trimmed or shortened');
    assert.deepEqual(req.input, { command: cmd, description: 'Push' });
    assert.equal((await s.api('POST', '/api/decide', { id: req.id, sessionKey: 'claude-code:OTHER', commandHash: req.commandHash, decision: 'allow' })).json.error, 'session_mismatch');
    const ok = await s.api('POST', '/api/decide', { id: req.id, sessionKey: req.sessionKey, commandHash: req.commandHash, decision: 'allow' });
    assert.equal(ok.status, 200); assert.equal(ok.json.state, 'approved'); assert.ok(ok.json.deliveredAt);
    const reply = await hookReply;
    assert.deepEqual(JSON.parse(reply.body), { decision: { behavior: 'allow' } });
    assert.equal((await s.api('POST', '/api/decide', { id: req.id, sessionKey: req.sessionKey, commandHash: req.commandHash, decision: 'allow' })).json.error, 'not_pending');
  } finally { await s.done(); }
});

test("concurrent requests from two sessions of the same provider stay separate", async () => {
  const s = await boot();
  try {
    const cfg = (await s.api('GET', '/api/state')).json.config;
    await s.api('PUT', '/api/config', { config: { ...cfg, approveFromOffice: true, assignments: [{ employeeId: 'claude-code', project: 'shop-api' }, { employeeId: 'codex', project: 'billing' }] } });
    const pa = s.hook({ session_id: 'A', cwd: '/c/shop-api', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'cmd-A' } });
    const pb = s.hook({ session_id: 'B', cwd: '/c/billing', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'cmd-B' } });
    await wait(150);
    await s.hook({ session_id: 'B', cwd: '/c/billing', hook_event_name: 'Notification', message: 'Claude needs your permission to use Bash' });
    let st = (await s.api('GET', '/api/state')).json;
    const ra = st.requests.find(r => r.command === 'cmd-A'), rb = st.requests.find(r => r.command === 'cmd-B');
    assert.equal(ra.employeeId, 'claude-code'); assert.equal(rb.employeeId, 'codex');
    assert.equal(st.requests.filter(r => r.sessionKey === 'claude-code:B').length, 1, 'no duplicate for B');
    await s.api('POST', '/api/decide', { id: rb.id, sessionKey: rb.sessionKey, commandHash: rb.commandHash, decision: 'deny' });
    st = (await s.api('GET', '/api/state')).json;
    assert.equal(st.requests.find(r => r.id === ra.id).state, 'pending', "A's request is untouched");
    assert.equal(st.employees['claude-code'].status, 'waiting');
    assert.deepEqual(JSON.parse((await pb).body).decision.behavior, 'deny');
    await s.api('POST', '/api/decide', { id: ra.id, sessionKey: ra.sessionKey, commandHash: ra.commandHash, decision: 'allow' });
    await pa;
  } finally { await s.done(); }
});

test('privacy mode keeps commands out of the browser until revealed, and requires review before deciding', async () => {
  const s = await boot();
  try {
    const cfg = (await s.api('GET', '/api/state')).json.config;
    await s.api('PUT', '/api/config', { config: { ...cfg, approveFromOffice: true, privacy: { mode: true, hideProjects: false } } });
    const p = s.hook({ session_id: 'A', cwd: '/c/shop-api', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'cat ~/.ssh/id_rsa' } });
    await wait(150);
    const st = (await s.api('GET', '/api/state')).json;
    assert.ok(!JSON.stringify(st).includes('id_rsa'), 'the command is not sent to the browser');
    const req = st.requests[0];
    assert.equal(req.needsReveal, true);
    assert.equal((await s.api('POST', '/api/decide', { id: req.id, sessionKey: req.sessionKey, commandHash: req.commandHash, decision: 'allow' })).json.error, 'not_reviewed');
    const shown = await s.api('POST', '/api/reveal', { id: req.id });
    assert.equal(shown.json.request.command, 'cat ~/.ssh/id_rsa');
    assert.equal((await s.api('POST', '/api/decide', { id: req.id, sessionKey: req.sessionKey, commandHash: req.commandHash, decision: 'deny' })).status, 200);
    await p;
  } finally { await s.done(); }
});

test('log sessions are discovered, assigned only by explicit rules, and statuses come through', async () => {
  const s = await boot();
  try {
    const dir = path.join(s.paths.claude, 'projects', 'C--code-shop-api');
    fs.mkdirSync(dir, { recursive: true });
    const now = new Date().toISOString();
    fs.writeFileSync(path.join(dir, 'sess-1.jsonl'), JSON.stringify({ type: 'user', cwd: 'C:\\code\\shop-api', sessionId: 'sess-1', timestamp: now, message: { content: 'Fix the login bug' } }) + '\n' +
      JSON.stringify({ type: 'assistant', timestamp: now, message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 't', name: 'Edit', input: { file_path: 'C:\\code\\shop-api\\login.ts' } }] } }) + '\n');
    s.app.scan();
    let st = (await s.api('GET', '/api/state')).json;
    const sess = st.sessions.find(x => x.sessionId === 'sess-1');
    assert.equal(sess.project, 'shop-api'); assert.equal(sess.observedModel, 'claude-opus-5-5');
    assert.equal(sess.status, 'implementing');
    assert.equal(sess.employeeId, null, 'not assigned just because it is Claude Code');
    const r = await s.api('POST', '/api/assign', { sessionKey: sess.key, employeeId: 'claude-code', scope: 'project' });
    assert.equal(r.status, 200);
    st = (await s.api('GET', '/api/state')).json;
    assert.equal(st.sessions.find(x => x.sessionId === 'sess-1').employeeId, 'claude-code');
    assert.equal(st.employees['claude-code'].status, 'implementing');
    // Excluding the session drops it.
    await s.api('POST', '/api/exclude-session', { sessionKey: sess.key });
    st = (await s.api('GET', '/api/state')).json;
    assert.equal(st.sessions.find(x => x.sessionId === 'sess-1'), undefined);
  } finally { await s.done(); }
});

test('invalid configuration is rejected with clear errors and nothing is saved', async () => {
  const s = await boot();
  try {
    const cfg = (await s.api('GET', '/api/state')).json.config;
    const bad = { ...cfg, assignments: [{ employeeId: 'claude-code', provider: 'codex' }] };
    const r = await s.api('PUT', '/api/config', { config: bad });
    assert.equal(r.status, 400);
    assert.match(r.json.errors.join(), /must name a session or a project/);
    assert.equal(fs.existsSync(path.join(s.paths.data, 'config.json')), false);
  } finally { await s.done(); }
});

test('history can be deleted from the app', async () => {
  const s = await boot();
  try {
    fs.writeFileSync(path.join(s.paths.data, 'history-2026-12-01.json'), '{"employees":{}}');
    const r = await s.api('POST', '/api/history/delete', {});
    assert.equal(r.json.ok, true); assert.equal(r.json.deleted, 1);
  } finally { await s.done(); }
});

test('a confidential employee\u2019s sessions send no prompts, files, folders or project names to the browser', async () => {
  const s = await boot();
  try {
    const cfg = (await s.api('GET', '/api/state')).json.config;
    await s.api('PUT', '/api/config', { config: { ...cfg, assignments: [{ employeeId: 'chatgpt', project: 'board-notes', provider: '', sessionId: '' }] } });
    const dir = path.join(s.paths.claude, 'projects', 'C--code-board-notes');
    fs.mkdirSync(dir, { recursive: true });
    const now = new Date().toISOString();
    fs.writeFileSync(path.join(dir, 'adv-1.jsonl'), JSON.stringify({ type: 'user', cwd: 'C:\\code\\board-notes', sessionId: 'adv-1', timestamp: now, message: { content: 'Draft the reply to the term sheet' } }) + '\n' +
      JSON.stringify({ type: 'assistant', timestamp: now, message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 't', name: 'Edit', input: { file_path: 'C:\\code\\board-notes\\term-sheet.md' } }] } }) + '\n');
    s.app.scan();
    const st = (await s.api('GET', '/api/state')).json;
    const sess = st.sessions.find(x => x.sessionId === 'adv-1');
    assert.equal(sess.employeeId, 'chatgpt');
    assert.equal(sess.visibility, 'confidential');
    assert.equal(sess.status, 'implementing', 'the status still shows');
    const text = JSON.stringify(st.sessions);
    for (const secret of ['term sheet', 'term-sheet', 'board-notes', 'C:\\\\code']) assert.ok(!text.includes(secret), `"${secret}" is not sent`);
  } finally { await s.done(); }
});

test('hook events need the secret from the data folder; the real hook.js sends it', async () => {
  const s = await boot();
  try {
    const { hookSecretFile } = require('../server/config');
    const file = hookSecretFile(s.paths.data);
    assert.match(fs.readFileSync(file, 'utf8').trim(), /^[0-9a-f]{64}$/, 'a random secret is created');
    if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o077, 0, 'only the owner can read it');
    const body = { session_id: 'S', hook_event_name: 'Stop' };
    const post = headers => request(s.port, { method: 'POST', path: '/api/hook/claude', body, headers });
    assert.equal((await post({ 'X-Agent-Office': '1' })).status, 403, 'no secret');
    assert.equal((await post({ 'X-Agent-Office': '1', 'X-Agent-Office-Secret': 'f'.repeat(64) })).status, 403, 'wrong secret');
    assert.equal((await post({ 'X-Agent-Office-Secret': s.app.hookSecret })).status, 403, 'missing X-Agent-Office header');
    assert.equal((await post({ 'X-Agent-Office': '1', 'X-Agent-Office-Secret': s.app.hookSecret })).status, 204, 'right secret');
    // Setup can replace the secret while the connector runs: the new one is picked up.
    const fresh = 'a'.repeat(64);
    fs.writeFileSync(file, fresh + '\n');
    assert.equal((await post({ 'X-Agent-Office': '1', 'X-Agent-Office-Secret': fresh })).status, 204, 'replaced secret is read again');
    // The real hook script, as Claude Code runs it.
    const { spawnSync } = require('child_process');
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'hook.js')], { input: JSON.stringify({ session_id: 'H', cwd: '/c/hq', hook_event_name: 'Notification', message: 'Claude needs your permission to use Bash' }), env: { ...process.env, AGENT_OFFICE_PORT: String(s.port), AGENT_OFFICE_DATA: s.paths.data }, timeout: 5000 });
    assert.equal(r.status, 0);
    await wait(100);
    const st = (await s.api('GET', '/api/state')).json;
    assert.ok(st.requests.some(q => q.sessionId === 'H' && q.state === 'notified'), 'hook.js reached the connector with the secret');
  } finally { await s.done(); }
});
