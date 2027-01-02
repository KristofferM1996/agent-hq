'use strict';
// Runs the real command line in temporary folders. The real desktop and Claude Code settings are never touched.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn, spawnSync } = require('child_process');
const { tmpdir } = require('./helpers');
const APP = path.join(__dirname, '..');
const windows = process.platform === 'win32';

function env() {
  const root = tmpdir('setup'), links = path.join(root, 'links');
  for (const d of ['claude', 'links/Desktop', 'links/Startup']) fs.mkdirSync(path.join(root, d), { recursive: true });
  const settings = path.join(root, 'claude', 'settings.json');
  fs.writeFileSync(settings, '{"model":"x"}');
  const vars = { ...process.env, AGENT_OFFICE_DATA: path.join(root, 'data'), CLAUDE_CONFIG_DIR: path.join(root, 'claude'), AGENT_OFFICE_SHORTCUTS: links };
  const list = () => ['Desktop', 'Startup'].filter(d => fs.existsSync(path.join(links, d, 'Agent Office.lnk')));
  return { settings, vars, list };
}
// A busy port makes setup stop after the questions instead of starting the server and a browser.
async function setup(vars, answers) {
  const busy = net.createServer(s => s.destroy()).listen(0, '127.0.0.1');
  await new Promise(r => busy.on('listening', r));
  const p = spawn(process.execPath, ['agent-office.js', '--setup', '--no-browser', '--port', String(busy.address().port)], { cwd: APP, env: vars });
  let out = ''; p.stdout.on('data', d => { out += d; }); p.stdin.end(answers);
  await new Promise(r => p.on('close', r));
  await new Promise(r => busy.close(r));
  return out;
}
const uninstall = (vars, dir = APP) => spawnSync(process.execPath, ['agent-office.js', '--uninstall'], { cwd: dir, env: vars, encoding: 'utf8' });

test('setup asks all three questions, and uninstall removes what it made', async () => {
  const e = env();
  const out = await setup(e.vars, 'y\ny\ny\n');
  assert.match(out, /3\. Start Agent Office[\s\S]*Setup finished/);
  assert.match(fs.readFileSync(e.settings, 'utf8'), /hook\.js/);
  if (windows) assert.deepEqual(e.list(), ['Desktop', 'Startup']);
  uninstall(e.vars);
  assert.deepEqual(JSON.parse(fs.readFileSync(e.settings, 'utf8')), { model: 'x' });
  assert.deepEqual(e.list(), []);
});

test('answering no, or closing the input, changes nothing', async () => {
  for (const answers of ['n\nn\nn\n', '']) {
    const e = env();
    assert.match(await setup(e.vars, answers), /Setup finished/);
    assert.equal(fs.readFileSync(e.settings, 'utf8'), '{"model":"x"}');
    assert.deepEqual(e.list(), []);
  }
});

test('uninstalling one copy leaves the shortcuts of another copy', { skip: !windows }, async () => {
  const e = env();
  await setup(e.vars, 'n\ny\ny\n');
  const copy = path.join(tmpdir('copy'), 'agent-office');
  fs.mkdirSync(copy);
  for (const f of ['agent-office.js', 'hook.js', 'package.json', 'server', 'web/js']) fs.cpSync(path.join(APP, f), path.join(copy, f), { recursive: true });
  const r = uninstall(e.vars, copy);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(e.list(), ['Desktop', 'Startup']);
});

test('settings from Agent HQ are kept after the change of name', () => {
  const { dataDir } = require('../server/config');
  const home = tmpdir('home');
  assert.equal(path.basename(dataDir(home)), '.agent-office');
  fs.mkdirSync(path.join(home, '.agent-hq'));
  assert.equal(path.basename(dataDir(home)), '.agent-hq', 'the old folder is used while it is the only one');
  fs.mkdirSync(path.join(home, '.agent-office'));
  assert.equal(path.basename(dataDir(home)), '.agent-office');
});
