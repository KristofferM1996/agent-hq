'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('../web/js/status');
const E = require('../server/employees');
const { tmpdir } = require('./helpers');

test('status taxonomy distinguishes every required state', () => {
  const now = 1e9;
  const st = (kind, label, ago = 1000, extra = {}) => S.sessionStatus({ kind, label, ts: now - ago, failure: false, pending: 0, ...extra }, now);
  assert.equal(st('think'), 'working');
  assert.equal(st('plan'), 'planning');
  assert.equal(st('read'), 'researching');
  assert.equal(st('web'), 'researching');
  assert.equal(st('edit'), 'implementing');
  assert.equal(st('run', 'Running npm test'), 'testing');
  assert.equal(st('run', 'Running git status'), 'working');
  assert.equal(st('edit', '', 1000, { pending: 1 }), 'waiting');
  assert.equal(st('react', 'Tests failed', 3 * 60e3, { failure: true }), 'blocked');
  assert.equal(st('react', 'Tests failed', 30e3, { failure: true }), 'testing');
  assert.equal(st('done', '', 60e3), 'completed');
  assert.equal(st('done', '', 11 * 60e3), 'idle');
  assert.equal(st('idle'), 'idle');
  assert.equal(st('edit', '', 16 * 60e3), 'unknown');
  assert.equal(S.sessionStatus(null, now), 'unknown');
  assert.equal(S.combine([]), 'disconnected');
  assert.equal(S.combine(['idle', 'waiting', 'implementing']), 'waiting');
  assert.equal(S.combine(['completed', 'testing']), 'testing');
  for (const k of ['working', 'planning', 'researching', 'implementing', 'testing', 'waiting', 'blocked', 'completed', 'idle', 'disconnected', 'unknown']) assert.ok(S.label(k));
});

test('the default organisation is valid, with one founder and ChatGPT confidential', () => {
  const cfg = E.normalize(E.DEFAULT_CONFIG);
  assert.deepEqual(E.validate(cfg), []);
  assert.deepEqual(cfg.employees.map(e => e.id), ['founder', 'chatgpt', 'claude-code', 'codex', 'antigravity']);
  assert.equal(cfg.employees[0].founder, true);
  assert.equal(cfg.employees[1].confidential, true);
  assert.equal(cfg.approveFromOffice, false);
});

test('validation catches duplicate IDs, shared desks, bad desks, missing founder and provider-only rules', () => {
  const cfg = E.normalize(E.DEFAULT_CONFIG);
  cfg.employees.push({ ...cfg.employees[2], id: 'claude-code' });
  cfg.employees.push({ ...cfg.employees[3], id: 'employee-9', desk: 0 });
  cfg.employees.push({ ...cfg.employees[3], id: 'employee-10', desk: 7 });
  cfg.assignments.push({ employeeId: 'claude-code', provider: 'claude-code', sessionId: '', project: '' });
  const errs = E.validate(cfg).join('\n');
  assert.match(errs, /claude-code is used twice/);
  assert.match(errs, /Desk 1 is given to both/);
  assert.match(errs, /has desk 8/);
  assert.match(errs, /must name a session or a project/);
  const noFounder = E.normalize({ employees: [{ id: 'chatgpt', role: 'x' }] });
  assert.match(E.validate(noFounder).join(), /exactly one person marked as you/);
});

test('identity is never inferred from the provider alone', () => {
  const cfg = E.normalize({ ...E.DEFAULT_CONFIG, assignments: [{ employeeId: 'claude-code', provider: 'claude-code', project: 'shop-api' }] });
  // Same provider, different project: no agent.
  assert.equal(E.resolveEmployee(cfg, { provider: 'claude-code', sessionId: 'x', cwd: '/code/other', project: 'other' }), null);
  // Matching project and provider: assigned.
  assert.equal(E.resolveEmployee(cfg, { provider: 'claude-code', sessionId: 'x', cwd: '/code/shop-api', project: 'shop-api' }), 'claude-code');
  // Matching project, other provider: not assigned by this rule.
  assert.equal(E.resolveEmployee(cfg, { provider: 'codex', sessionId: 'x', cwd: '/code/shop-api', project: 'shop-api' }), null);
  // A rule with no session and no project never matches anything.
  const bad = E.normalize({ ...E.DEFAULT_CONFIG, assignments: [{ employeeId: 'codex', provider: 'codex' }] });
  assert.equal(E.resolveEmployee(bad, { provider: 'codex', sessionId: 'y', cwd: '/a/b', project: 'b' }), null);
});

test('a session rule beats a project rule, and paths, folder names and wildcards match on Windows and Unix', () => {
  const cfg = E.normalize({ ...E.DEFAULT_CONFIG, assignments: [
    { employeeId: 'claude-code', project: 'C:\\Code\\demo' },
    { employeeId: 'codex', sessionId: 'special' },
    { employeeId: 'antigravity', project: 'market-*' }
  ] });
  assert.equal(E.resolveEmployee(cfg, { provider: 'codex', sessionId: 'special', cwd: 'c:/code/demo/app', project: 'app' }), 'codex');
  assert.equal(E.resolveEmployee(cfg, { provider: 'codex', sessionId: 'z', cwd: 'c:/code/demo/app', project: 'app' }), 'claude-code');
  assert.equal(E.resolveEmployee(cfg, { provider: 'codex', sessionId: 'z', cwd: 'C:\\Code\\demoOther', project: 'demoOther' }), null);
  assert.equal(E.resolveEmployee(cfg, { provider: 'antigravity', sessionId: 'z', cwd: '/x/market-sizing', project: 'market-sizing' }), 'antigravity');
});

test('adding, renaming and removing agents through the config keeps it valid', () => {
  const cfg = E.normalize(E.DEFAULT_CONFIG);
  cfg.employees.push({ id: 'employee-5', name: 'Ada', role: 'Data Analyst', desk: 4, appearance: { suit: '#123456' } });
  cfg.employees.find(e => e.id === 'claude-code').name = 'Sam';
  cfg.employees.find(e => e.id === 'codex').name = '';
  const next = E.normalize(cfg);
  assert.deepEqual(E.validate(next), []);
  assert.equal(next.employees.find(e => e.id === 'employee-5').appearance.hairStyle, 'short');
  next.employees = next.employees.filter(e => e.id !== 'employee-5');
  assert.deepEqual(E.validate(E.normalize(next)), []);
  assert.equal(E.displayName(next.employees.find(e => e.id === 'claude-code')), 'Sam');
  assert.equal(E.displayName(next.employees.find(e => e.id === 'codex')), 'Quality & Reliability Engineer');
});

test('settings, history and decisions saved with the older numbered IDs are converted', () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const { History, dayOf } = require('../server/history'), { DecisionLog } = require('../server/decisions');
  const old = n => 'AB-' + String(n).padStart(3, '0');
  const saved = E.normalize(E.DEFAULT_CONFIG);
  saved.employees.forEach((e, i) => { e.id = old(i); });
  saved.employees.push({ id: old(5), name: 'Ada', role: 'Data Analyst', desk: 4 });
  saved.assignments = [{ employeeId: old(3), provider: 'codex', project: 'billing', sessionId: '' }];
  const cfg = E.normalize(saved);
  assert.deepEqual(E.validate(cfg), []);
  assert.deepEqual(cfg.employees.map(e => e.id), ['founder', 'chatgpt', 'claude-code', 'codex', 'antigravity', 'employee-5']);
  assert.equal(E.resolveEmployee(cfg, { provider: 'codex', sessionId: 'x', project: 'billing' }), 'codex');
  assert.deepEqual(E.normalize(cfg), cfg, 'converting twice changes nothing');
  const dir = tmpdir('ids');
  try {
    fs.writeFileSync(path.join(dir, `history-${dayOf(Date.now())}.json`), JSON.stringify({ employees: { [old(2)]: [['active', 1, 2]] } }));
    assert.deepEqual(new History(dir).today().employees, { 'claude-code': [['active', 1, 2]] });
    const log = new DecisionLog(dir); log.record({ employeeId: old(3), by: old(0) });
    assert.equal(log.list()[0].employeeId, 'codex'); assert.equal(log.list()[0].by, 'founder');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
