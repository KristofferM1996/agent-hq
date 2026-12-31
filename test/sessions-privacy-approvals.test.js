'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('events');
const E = require('../server/employees');
const { SessionStore } = require('../server/sessions');
const { ApprovalQueue, commandHash } = require('../server/approvals');
const { notificationText, classify } = require('../server/privacy');
const { clock } = require('./helpers');

function setup(cfgPatch = {}) {
  const c = clock();
  let cfg = E.normalize({ ...E.DEFAULT_CONFIG, ...cfgPatch });
  const approvals = new ApprovalQueue({ clock: c, ttlMs: 60e3 });
  const store = new SessionStore({ getConfig: () => cfg, approvals, clock: c });
  return { c, approvals, store, setCfg: v => { cfg = E.normalize(v); store.reassignAll(); } };
}
// A stand-in for the HTTP response a waiting hook holds open.
function fakeRes() { const r = new EventEmitter(); r.writableEnded = false; r.destroyed = false; r.writeHead = (c) => { r.code = c; }; r.end = b => { r.body = b; r.writableEnded = true; r.emit('close'); }; return r; }

const rules = [{ employeeId: 'claude-code', project: 'shop-api' }, { employeeId: 'codex', project: 'billing' }];

test('two sessions from the same provider keep independent state and agents', () => {
  const { c, store } = setup({ assignments: rules });
  const a = store.ensure({ provider: 'claude-code', sessionId: 'A' }); store.meta(a, { cwd: '/c/shop-api', project: 'shop-api' });
  const b = store.ensure({ provider: 'claude-code', sessionId: 'B' }); store.meta(b, { cwd: '/c/billing', project: 'billing' });
  store.ingest(a, [{ kind: 'edit', label: 'Editing a.ts', ts: c(), file: 'a.ts', op: 'edit' }]);
  store.ingest(b, [{ kind: 'run', label: 'Running npm test', ts: c() }]);
  assert.equal(a.employeeId, 'claude-code'); assert.equal(b.employeeId, 'codex');
  assert.equal(store.status(a), 'implementing'); assert.equal(store.status(b), 'testing');
  assert.equal(store.employeeStatus('claude-code'), 'implementing');
  assert.equal(store.employeeStatus('antigravity'), 'disconnected');
});

test('one agent with several sessions shows the most urgent status and keeps each session separate', () => {
  const { c, store, approvals } = setup({ assignments: [{ employeeId: 'claude-code', project: 'shop-api' }, { employeeId: 'claude-code', project: 'web' }] });
  const a = store.ensure({ provider: 'claude-code', sessionId: 'A' }); store.meta(a, { cwd: '/c/shop-api', project: 'shop-api' });
  const b = store.ensure({ provider: 'codex', sessionId: 'B' }); store.meta(b, { cwd: '/c/web', project: 'web' });
  store.ingest(a, [{ kind: 'edit', label: 'Editing', ts: c() }]);
  approvals.request(b, 'claude-code', { tool: 'Bash', input: { command: 'rm -rf build' } });
  assert.equal(store.forEmployee('claude-code').length, 2);
  assert.equal(store.status(a), 'implementing');
  assert.equal(store.status(b), 'waiting');
  assert.equal(store.employeeStatus('claude-code'), 'waiting');
});

test("a new event from one session never clears another session's pending request", () => {
  const { c, store, approvals } = setup({ assignments: rules });
  const a = store.ensure({ provider: 'claude-code', sessionId: 'A' }); store.meta(a, { cwd: '/c/shop-api', project: 'shop-api' });
  const b = store.ensure({ provider: 'claude-code', sessionId: 'B' }); store.meta(b, { cwd: '/c/billing', project: 'billing' });
  const res = fakeRes();
  const req = approvals.request(a, 'claude-code', { tool: 'Bash', input: { command: 'npm install x' }, res });
  c.advance(5000);
  store.ingest(b, [{ kind: 'progress', ts: c() }, { kind: 'think', label: 'New task', ts: c() }, { kind: 'done', label: 'Done', ts: c() }]);
  assert.equal(approvals.get(req.id).state, 'pending');
  assert.equal(approvals.openCount(a.key), 1);
  assert.equal(approvals.openCount(b.key), 0);
});

test('a notified request closes as answered-in-provider when its own session makes progress', () => {
  const { c, store, approvals } = setup();
  const a = store.ensure({ provider: 'claude-code', sessionId: 'A' });
  const r = approvals.notice(a, null, 'Needs your permission');
  assert.equal(approvals.notice(a, null, 'again').id, r.id, 'only one open notice per session');
  c.advance(2000);
  store.ingest(a, [{ kind: 'progress', ts: c() }]);
  assert.equal(approvals.get(r.id).state, 'answered-in-provider');
});

test('an older log line never moves the state backwards', () => {
  const { c, store } = setup();
  const a = store.ensure({ provider: 'codex', sessionId: 'A' });
  store.ingest(a, [{ kind: 'ask', label: 'Wants to use Bash', ts: c() }]);
  store.ingest(a, [{ kind: 'run', label: 'Running x', ts: c() - 300 }]);
  assert.equal(a.kind, 'ask');
  assert.equal(a.events.length, 2);
});

test('decisions are bound to the request, its session and the exact command, and accepted once', () => {
  const { store, approvals } = setup();
  const a = store.ensure({ provider: 'claude-code', sessionId: 'A' });
  const input = { command: '  git push --force origin main  ' };
  const res = fakeRes();
  const r = approvals.request(a, null, { tool: 'Bash', input, res });
  assert.equal(r.command, '  git push --force origin main  ', 'the command is kept exactly, spaces included');
  assert.equal(r.commandHash, commandHash('Bash', input));
  assert.equal(approvals.decide({ id: 'nope', sessionKey: a.key, commandHash: r.commandHash, decision: 'allow' }).code, 404);
  assert.equal(approvals.decide({ id: r.id, sessionKey: 'claude-code:B', commandHash: r.commandHash, decision: 'allow' }).body.error, 'session_mismatch');
  assert.equal(approvals.decide({ id: r.id, sessionKey: a.key, commandHash: commandHash('Bash', { command: 'ls' }), decision: 'allow' }).body.error, 'command_mismatch');
  assert.equal(approvals.decide({ id: r.id, sessionKey: a.key, commandHash: r.commandHash, decision: 'maybe' }).code, 400);
  const ok = approvals.decide({ id: r.id, sessionKey: a.key, commandHash: r.commandHash, decision: 'deny' });
  assert.equal(ok.code, 200); assert.equal(ok.body.state, 'denied');
  assert.deepEqual(JSON.parse(res.body), { decision: { behavior: 'deny', message: 'Denied by the user in Agent Office.' } });
  assert.equal(approvals.decide({ id: r.id, sessionKey: a.key, commandHash: r.commandHash, decision: 'allow' }).body.error, 'not_pending');
});

test('stale requests expire, and decisions after expiry or after the hook left are refused', () => {
  const { c, store, approvals } = setup();
  const a = store.ensure({ provider: 'claude-code', sessionId: 'A' });
  const res1 = fakeRes();
  const r1 = approvals.request(a, null, { tool: 'Bash', input: { command: 'x' }, res: res1 });
  c.advance(61e3);
  const late = approvals.decide({ id: r1.id, sessionKey: a.key, commandHash: r1.commandHash, decision: 'allow' });
  assert.equal(late.code, 410); assert.equal(approvals.get(r1.id).state, 'expired');
  assert.equal(res1.body, '{}', 'the hook gets no decision, so the provider asks as usual');
  const res2 = fakeRes();
  const r2 = approvals.request(a, null, { tool: 'Bash', input: { command: 'y' }, res: res2 });
  res2.destroyed = true;
  const failed = approvals.decide({ id: r2.id, sessionKey: a.key, commandHash: r2.commandHash, decision: 'allow' });
  assert.equal(failed.code, 502); assert.equal(approvals.get(r2.id).state, 'failed');
});

test('an approval is confirmed when the session later makes progress', () => {
  const { c, store, approvals } = setup();
  const a = store.ensure({ provider: 'claude-code', sessionId: 'A' });
  const r = approvals.request(a, null, { tool: 'Bash', input: { command: 'npm test' }, res: fakeRes() });
  approvals.decide({ id: r.id, sessionKey: a.key, commandHash: r.commandHash, decision: 'allow' });
  c.advance(3000);
  store.ingest(a, [{ kind: 'progress', ts: c() }]);
  assert.ok(approvals.get(r.id).confirmedAt);
});

test('confidential agents and projects keep presence only; excluded sessions keep nothing', () => {
  const { c, store, setCfg } = setup({ assignments: [{ employeeId: 'chatgpt', project: 'advisory' }, { employeeId: 'claude-code', project: 'research-q' }] });
  const adv = store.ensure({ provider: 'claude-code', sessionId: 'adv' }); store.meta(adv, { cwd: '/c/advisory', project: 'advisory' });
  store.ingest(adv, [{ kind: 'think', label: 'New task: secret plan', detail: 'secret plan', ts: c() }, { kind: 'edit', label: 'Editing board.md', file: 'board.md', op: 'edit', ts: c() }]);
  assert.equal(adv.visibility, 'confidential');
  assert.equal(adv.task, ''); assert.equal(adv.files.size, 0);
  assert.ok(!JSON.stringify(adv.events).includes('secret'));
  assert.ok(!JSON.stringify(adv.events).includes('board.md'));
  assert.equal(store.status(adv), 'implementing', 'status is still shown');

  const q = store.ensure({ provider: 'codex', sessionId: 'q' }); store.meta(q, { cwd: '/c/research-q', project: 'research-q' });
  store.ingest(q, [{ kind: 'edit', label: 'Editing peer-ranking.md', file: 'peer-ranking.md', ts: c() }]);
  setCfg({ ...E.DEFAULT_CONFIG, assignments: [{ employeeId: 'claude-code', project: 'research-q' }], sources: { exclude: ['research-q'] } });
  assert.equal(q.visibility, 'excluded');
  assert.equal(q.events.length, 0); assert.equal(q.files.size, 0);
  store.ingest(q, [{ kind: 'edit', label: 'Editing more.md', ts: c() }]);
  assert.equal(q.events.length, 0, 'nothing is collected after exclusion');
});

test('the include list follows only the named projects', () => {
  const cfg = E.normalize({ ...E.DEFAULT_CONFIG, sources: { include: ['demo-*'] } });
  assert.equal(classify(cfg, { key: 'k', cwd: '/c/demo-app', project: 'demo-app' }), 'visible');
  assert.equal(classify(cfg, { key: 'k', cwd: '/c/personal', project: 'personal' }), 'excluded');
});

test('notification text never contains commands, prompts or file names', () => {
  const emp = E.DEFAULT_CONFIG.employees[2];
  const t = notificationText(emp, { answerable: true, command: 'rm -rf /secret', input: { command: 'rm -rf /secret' } });
  assert.equal(t.title, 'Claude Code needs your approval');
  assert.ok(!JSON.stringify(t).includes('secret'));
});
