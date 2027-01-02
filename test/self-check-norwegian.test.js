'use strict';
// Every line the self-check can write has a Norwegian translation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { runChecks } = require('../server/doctor');
const hooks = require('../server/hooks');
const { fakePaths, appDir } = require('./helpers');

const src = f => fs.readFileSync(path.join(appDir, 'web/js', f), 'utf8');
const { checkLine, reportText, NO_CHECK } = vm.runInNewContext(src('i18n.js').replace(/^translatePage\(\);$/m, '') + src('i18n-check.js') + '\n;({checkLine,reportText,NO_CHECK})', {});
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const id = n => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;

test('every line of the self-check is translated, whatever it finds', async () => {
  const seen = new Set(), run = async (paths, o = {}) => { const r = await runChecks({ paths, appDir, port: 4317, env: {}, probePort: async () => ({ state: 'free' }), shortcutStatus: () => ({ Desktop: 'none', Startup: 'none' }), ...o }); for (const c of r.checks) for (const s of [c.text, ...c.details]) seen.add(s); return r; };
  const config = (p, c) => put(path.join(p.data, 'config.json'), typeof c === 'string' ? c : JSON.stringify(c));

  // nothing there
  let p = fakePaths();
  await run(p, { appDir: path.join(p.home, 'empty'), env: { CODEX_HOME: 'D:\\codex' }, shortcutStatus: () => null });
  // logs, unknown tools, a damaged log, a confidential session and settings with no rules
  p = fakePaths();
  const at = new Date().toISOString(), log = (n, lines) => put(path.join(p.claude, 'projects', 'C--code-' + n, id(n) + '.jsonl'), lines.map(l => typeof l === 'string' ? l : JSON.stringify(l)).join('\n') + '\n');
  log(1, [{ type: 'assistant', cwd: 'C:\\code\\a', timestamp: at, message: { model: 'claude-opus-5-6', content: [{ type: 'tool_use', id: 't', name: 'mcp__x__y', input: {} }] } }, { type: 'custom-title', cwd: 'C:\\code\\a', timestamp: at }, '{broken', '{broken', '{broken']);
  log(2, [{ type: 'user', cwd: 'C:\\code\\secret', timestamp: at, message: { content: 'x' } }]);
  fs.mkdirSync(path.join(p.codex, 'sessions'), { recursive: true });
  put(path.join(p.gemini, 'antigravity', 'brain', 'c1', '.system_generated', 'logs', 'transcript.jsonl'), '{}\n');
  config(p, { sources: { confidential: ['secret'] }, approveFromOffice: true });
  put(path.join(p.data, 'history-2026-12-30.json'), '{}');
  hooks.backup(p.claude, p.data);
  await run(p, { probePort: async () => ({ state: 'agent-office', version: '2.5.1' }), shortcutStatus: () => ({ Desktop: 'here', Startup: 'here' }) });
  // damaged settings, damaged backup, busy port, hooks elsewhere plus someone else's hook
  config(p, '{broken');
  for (const f of fs.readdirSync(path.join(p.data, 'backups'))) if (f.endsWith('.meta.json')) fs.rmSync(path.join(p.data, 'backups', f));
  put(path.join(p.claude, 'settings.json'), JSON.stringify({ hooks: { PermissionRequest: [{ hooks: [{ command: 'node "C:/agent-hq/hook.js"' }, { command: 'other' }] }] } }));
  await run(p, { probePort: async () => ({ state: 'other', status: 'no answer' }), shortcutStatus: () => ({ Desktop: 'other', Startup: 'other' }) });
  // this copy's hooks, without and with the secret; settings that don't add up
  hooks.setHooks(p.claude, p.data, appDir, false);
  config(p, { employees: [{ id: 'founder', founder: true, name: 'You' }, { id: 'a', name: 'A', desk: 0 }, { id: 'b', name: 'B', desk: 0 }] });
  await run(p);
  put(path.join(p.data, 'hook-secret'), 'a'.repeat(64)); await run(p);
  put(path.join(p.claude, 'settings.json'), '{broken'); await run(p);
  put(path.join(p.home, 'file'), 'x'); const blocked = await run({ ...p, data: path.join(p.home, 'file', 'data') });

  // the lines that depend on the machine
  seen.add('Agent Office 2.5.1, Node.js 18.1.0 (needs 22 or newer), Windows_NT 10 x64');
  // shortcuts are checked on Windows only
  for (const x of ['The shortcuts could not be checked.', 'Desktop shortcut present; start with Windows on.', 'Desktop shortcut not found; start with Windows off.',
    'Desktop shortcut points to another folder (run Setup again); start with Windows on, but for another folder (run Setup again).']) seen.add(x);
  seen.add('Claude Code hooks are not installed (optional: needed to see and answer permission requests).');
  const missing = [...seen].filter(s => checkLine(s) == null);
  assert.deepEqual(missing, []);
  assert.ok(seen.size > 35, `only ${seen.size} lines were seen`);
  const words = [...seen].map(checkLine).join('\n');
  assert.doesNotMatch(words, /\b(?:the|yet|session\(s\)|ago|is given|kept for|not found|folder)\b/i);
  // and no translation is left over from a line that no longer exists
  const unused = [];
  for (const [re] of NO_CHECK) if (![...seen].some(s => re.test(s))) unused.push(re.source);
  assert.deepEqual(unused, []);
  const text = reportText(blocked);
  assert.match(text, /^Selvsjekk av Agent Office/);
  assert.match(text, /\[FEIL\]/);
});
