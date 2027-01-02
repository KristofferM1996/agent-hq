'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const hooks = require('../server/hooks');
const { tmpdir } = require('./helpers');

const env = () => { const root = tmpdir('hooks'); const claude = path.join(root, '.claude'), data = path.join(root, '.agent-office'); fs.mkdirSync(claude, { recursive: true }); return { claude, data, file: path.join(claude, 'settings.json') }; };
const APP = path.join('C:', 'Users', 'me', 'agent-office');

test('installing keeps existing settings and hooks, adds ours once, and backs up the original', () => {
  const e = env();
  const original = JSON.stringify({ model: 'opus', hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }, null, 4);
  fs.writeFileSync(e.file, original);
  const b1 = hooks.setHooks(e.claude, e.data, APP, false);
  hooks.setHooks(e.claude, e.data, APP, false);
  const cfg = JSON.parse(fs.readFileSync(e.file, 'utf8'));
  assert.equal(cfg.model, 'opus');
  assert.equal(cfg.hooks.Stop.length, 2);
  assert.equal(cfg.hooks.Stop[0].hooks[0].command, 'echo mine');
  assert.equal(cfg.hooks.PermissionRequest.length, 1);
  assert.equal(cfg.hooks.PermissionRequest[0].matcher, '*');
  assert.equal(fs.readFileSync(b1, 'utf8'), original, 'the first backup holds the untouched original');
  assert.equal(hooks.listBackups(e.data).length, 2, 'every change makes a new backup; none is overwritten');
  assert.deepEqual(hooks.installed(e.claude, APP), { notification: true, stop: true, approvals: true, installed: true, current: true, own: true, other: [] });
});

test('removing takes out only our hooks', () => {
  const e = env();
  fs.writeFileSync(e.file, JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } }));
  hooks.setHooks(e.claude, e.data, APP, false);
  hooks.setHooks(e.claude, e.data, APP, true);
  assert.deepEqual(JSON.parse(fs.readFileSync(e.file, 'utf8')), { hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo mine' }] }] } });
});

test('old Agent HQ hooks are recognised and replaced', () => {
  const e = env();
  fs.writeFileSync(e.file, JSON.stringify({ hooks: { Notification: [{ hooks: [{ type: 'command', command: 'node "C:/Users/me/agent-hq/hook.js"' }] }] } }));
  hooks.setHooks(e.claude, e.data, APP, false);
  const cfg = JSON.parse(fs.readFileSync(e.file, 'utf8'));
  assert.equal(cfg.hooks.Notification.length, 1);
  assert.match(cfg.hooks.Notification[0].hooks[0].command, /agent-office/);
});

test('restore brings back the exact original bytes, and can be undone', () => {
  const e = env();
  const original = '{\n  "theme": "dark"\n}\n';
  fs.writeFileSync(e.file, original);
  hooks.setHooks(e.claude, e.data, APP, false);
  const first = hooks.listBackups(e.data)[0];
  hooks.restore(e.claude, e.data, first.file);
  assert.equal(fs.readFileSync(e.file, 'utf8'), original);
  assert.equal(hooks.listBackups(e.data).length, 2, 'restoring also saved the state it replaced');
});

test('if settings.json did not exist, restore removes it again', () => {
  const e = env();
  hooks.setHooks(e.claude, e.data, APP, false);
  assert.ok(fs.existsSync(e.file));
  hooks.restore(e.claude, e.data, hooks.listBackups(e.data)[0].file);
  assert.ok(!fs.existsSync(e.file));
});

test('invalid settings.json is never modified', () => {
  const e = env();
  fs.writeFileSync(e.file, '{ broken');
  assert.throws(() => hooks.setHooks(e.claude, e.data, APP, false));
  assert.equal(fs.readFileSync(e.file, 'utf8'), '{ broken');
  assert.equal(hooks.listBackups(e.data).length, 0);
});

test('a tampered backup is refused', () => {
  const e = env();
  fs.writeFileSync(e.file, '{}');
  hooks.setHooks(e.claude, e.data, APP, false);
  const b = hooks.listBackups(e.data)[0];
  fs.writeFileSync(b.file, '{"tampered":true}');
  assert.throws(() => hooks.restore(e.claude, e.data, b.file), /changed since it was made/);
});

test('"latest" is the newest backup, even when several are made in the same second', () => {
  const e = env();
  fs.writeFileSync(e.file, '{"v":0}');
  const t = Date.parse('2026-12-20T10:00:00.100Z');
  hooks.backup(e.claude, e.data, () => t);
  fs.writeFileSync(e.file, '{"v":1}'); hooks.backup(e.claude, e.data, () => t + 300);
  fs.writeFileSync(e.file, '{"v":2}'); hooks.backup(e.claude, e.data, () => t + 600);
  fs.writeFileSync(e.file, '{"v":3}');
  const all = hooks.listBackups(e.data);
  assert.deepEqual(all.map(b => fs.readFileSync(b.file, 'utf8')), ['{"v":0}', '{"v":1}', '{"v":2}'], 'oldest first');
  hooks.restore(e.claude, e.data, 'latest');
  assert.equal(fs.readFileSync(e.file, 'utf8'), '{"v":2}');
});

test('hook status notices hooks that point to another folder (moved folder or old Agent HQ)', () => {
  const e = env();
  hooks.setHooks(e.claude, e.data, path.join('C:', 'Old', 'agent-office'), false);
  const st = hooks.installed(e.claude, APP);
  assert.equal(st.installed, true);
  assert.equal(st.current, false, 'not this folder');
  assert.equal(st.other.length, 1);
  hooks.setHooks(e.claude, e.data, APP, false);
  assert.equal(hooks.installed(e.claude, APP).current, true, 'installing again replaces the old command');
});
