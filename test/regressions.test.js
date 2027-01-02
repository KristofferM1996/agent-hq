'use strict';
// One test for each fault that was found in the review of 2.4.0, so none of them comes back.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const http = require('http');
const net = require('net');
const { spawn, spawnSync } = require('child_process');
const { createApp } = require('../server/app');
const { discover } = require('../server/discovery');
const { Tailer } = require('../server/tailer');
const { History } = require('../server/history');
const { ApprovalQueue } = require('../server/approvals');
const { SessionStore } = require('../server/sessions');
const hooks = require('../server/hooks');
const samples = require('../server/samples');
const employees = require('../server/employees');
const codex = require('../server/parsers/codex');
const claude = require('../server/parsers/claude');
const ag = require('../server/parsers/antigravity');
const status = require('../web/js/status');
const { tmpdir, fakePaths, clock, request, freePort, appDir } = require('./helpers');

const wait = ms => new Promise(r => setTimeout(r, ms));
const jsonl = list => list.map(o => JSON.stringify(o)).join('\n') + '\n';
const id = n => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
const at = (ago = 0) => new Date(Date.now() - ago).toISOString();
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const dayFolder = t => [t.getFullYear(), String(t.getMonth() + 1).padStart(2, '0'), String(t.getDate()).padStart(2, '0')].join('/');
const codexFile = (p, n, daysAgo = 0) => path.join(p.codex, 'sessions', dayFolder(new Date(Date.now() - daysAgo * 864e5)), `rollout-2026-01-01T00-00-00-${id(n)}.jsonl`);
const claudeFile = (p, n) => path.join(p.claude, 'projects', 'C--code', id(n) + '.jsonl');
const codexLog = (cwd, text, filler = 0) => jsonl([
  { timestamp: at(9000), type: 'session_meta', payload: { id: id(1), cwd } },
  ...Array.from({ length: filler }, () => ({ timestamp: at(8000), type: 'event_msg', payload: { type: 'token_count', pad: 'x'.repeat(1000) } })),
  { timestamp: at(5000), type: 'event_msg', payload: { type: 'user_message', message: text } }]);
const prompt = (cwd, text, n = 1, ago = 1000) => ({ type: 'user', cwd, sessionId: id(n), timestamp: at(ago), message: { content: text } });

async function boot(config, { paths = fakePaths(), ...opts } = {}) {
  if (config) put(path.join(paths.data, 'config.json'), JSON.stringify(config));
  const port = await freePort(), app = createApp({ paths, port, appDir, approvalTtlMs: 60e3, ...opts });
  await new Promise(r => app.start(r));
  const token = app.guard.token, origin = `http://localhost:${port}`;
  const api = (method, p, body, headers = {}) => request(port, { method, path: p, body, headers: { 'X-Agent-Office-Token': token, Origin: origin, ...headers } });
  const sse = http.get({ host: '127.0.0.1', port, path: `/api/events?t=${token}`, headers: { Host: `localhost:${port}` } });
  sse.on('error', () => { });
  await wait(80);
  const hook = body => request(port, { method: 'POST', path: '/api/hook/claude', body, headers: { 'X-Agent-Office': '1', 'X-Agent-Office-Secret': app.hookSecret } });
  return { app, paths, port, token, api, hook, state: async () => (await api('GET', '/api/state')).json, done: () => new Promise(r => { sse.destroy(); app.stop(r); }) };
}
const using = async (args, fn) => { const s = await boot(...args); try { await fn(s); } finally { await s.done(); } };
const SOURCES = { include: [], exclude: [], confidential: [], excludeSessions: [] };

/* ---------------- privacy ---------------- */
test('a long log is checked against the folder at its start: excluded and confidential sessions stay hidden', async () => {
  for (const [rule, expect] of [['exclude', 0], ['confidential', 1]]) {
    const paths = fakePaths();
    put(codexFile(paths, 1), codexLog('C:\\code\\client-x', 'SECRET plan', 400));
    await using([{ sources: { ...SOURCES, [rule]: ['client-x'] } }, { paths }], async s => {
      const st = await s.state();
      assert.equal(st.sessions.length, expect);
      assert.ok(!JSON.stringify(st).includes('SECRET'), rule);
    });
  }
});

test('while the folder is unknown and there are project rules, only presence is shown', async () => {
  const paths = fakePaths(), log = [{ step_index: 0, type: 'USER_INPUT', content: 'SECRET idea', created_at: at(2000) }];
  put(path.join(paths.gemini, 'antigravity', 'brain', id(1), '.system_generated', 'logs', 'transcript.jsonl'), jsonl(log));
  await using([{ sources: { ...SOURCES, exclude: ['client-x'] } }, { paths }], async s => {
    const st = await s.state();
    assert.equal(st.sessions[0].visibility, 'unverified');
    assert.ok(!JSON.stringify(st).includes('SECRET'));
  });
  await using([null, { paths: (() => { const p = fakePaths(); put(path.join(p.gemini, 'antigravity', 'brain', id(1), '.system_generated', 'logs', 'transcript.jsonl'), jsonl(log)); return p; })() }], async s => {
    assert.equal((await s.state()).sessions[0].visibility, 'visible', 'without rules there is nothing to wait for');
  });
});

test('a rule still holds when the session moves to a subfolder', async () => {
  const paths = fakePaths();
  put(claudeFile(paths, 1), jsonl([prompt('C:\\code\\client-x', 'start', 1, 3000), prompt('C:\\code\\client-x\\docs', 'SECRET', 1, 1000)]));
  await using([{ sources: { ...SOURCES, confidential: ['client-x'] } }, { paths }], async s => {
    const st = await s.state();
    assert.equal(st.sessions[0].visibility, 'confidential');
    assert.ok(!JSON.stringify(st).includes('SECRET'));
  });
});

test('excluding a session removes its requests, and the waiting hook is released without a decision', async () => {
  await using([{ approveFromOffice: true }], async s => {
    const pending = s.hook({ session_id: 'A', cwd: '/c/shop', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'SECRET cmd' } });
    await wait(80);
    assert.equal((await s.state()).requests.length, 1);
    const cfg = (await s.api('GET', '/api/state')).json.config;
    cfg.sources.exclude = ['shop'];
    assert.equal((await s.api('PUT', '/api/config', { config: cfg })).status, 200);
    assert.equal((await pending).body, '{}');
    const st = await s.state();
    assert.equal(st.requests.length, 0);
    assert.ok(!JSON.stringify(st).includes('SECRET'));
  });
});

test('a confidential request stays confidential after its session is forgotten, and is cleared when it expires', () => {
  const c = clock(), q = new ApprovalQueue({ clock: c, ttlMs: 1000 });
  const r = q.notice({ key: 'x:1', sessionId: '1', provider: 'claude-code', visibility: 'confidential', project: 'p', cwd: '/p' }, null, 'Needs you');
  assert.equal(r.confidential, true);
  r.input = { a: 1 }; r.command = 'SECRET'; r.revealed = true;
  q.abandon('x:1');
  assert.equal(r.command, null); assert.equal(r.input, null); assert.equal(r.revealed, false);
});

test('the decision log hides the folder in privacy mode', async () => {
  await using([{ approveFromOffice: true }], async s => {
    const pending = s.hook({ session_id: 'A', cwd: '/c/shop-secret', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'ls' } });
    await wait(80);
    const q = (await s.state()).requests[0];
    await s.api('POST', '/api/decide', { id: q.id, decision: 'allow', sessionKey: q.sessionKey, commandHash: q.commandHash });
    await pending;
    const cfg = (await s.state()).config; cfg.privacy.mode = true;
    await s.api('PUT', '/api/config', { config: cfg });
    const d = await s.api('GET', '/api/decisions');
    assert.ok(d.json.entries.length, 'the decision is logged');
    assert.ok(!d.body.includes('/c/shop-secret'));
  });
});

test('damaged settings switch privacy mode on instead of showing everything', async () => {
  const paths = fakePaths(); put(path.join(paths.data, 'config.json'), '{ broken');
  await using([null, { paths }], async s => {
    const st = await s.state();
    assert.equal(st.config.privacy.mode, true);
    assert.match(st.problems[0].text, /damaged/);
    assert.equal(fs.readFileSync(path.join(paths.data, 'config.json'), 'utf8'), '{ broken', 'the file is not overwritten');
  });
});

test('samples drop values glued to short flags and names inside tool input', () => {
  assert.equal(samples.command('mysql -uAdmin -pHunter2 db'), '…');
  assert.ok(!/Admin|Hunter2/.test(samples.command('npm run x -uAdmin -pHunter2')));
  const clean = JSON.stringify(samples.sanitizeLines([{ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'mcp__crm__find', input: { name: 'secret-customer', source: 'internal-repo', amount: 48211, rows: { 'acme-ltd': { status: 'late' } } } }] } }]));
  for (const x of ['secret-customer', 'internal-repo', '48211', 'acme-ltd', 'late']) assert.ok(!clean.includes(x), x);
  assert.ok(clean.includes('mcp__crm__find'), 'the tool name is kept');
});

test('Antigravity sessions get their project from the files they touch, so project rules work', async () => {
  const paths = fakePaths(), repo = path.join(paths.home, 'code', 'site');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true }); fs.mkdirSync(path.join(repo, 'src'));
  put(path.join(paths.gemini, 'antigravity', 'brain', id(1), '.system_generated', 'logs', 'transcript.jsonl'), jsonl([
    { step_index: 0, type: 'USER_INPUT', content: 'hi', created_at: at(3000) },
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: at(2000), tool_calls: [{ name: 'view_file', args: { AbsolutePath: JSON.stringify(path.join(repo, 'src', 'a.ts')) } }] }]));
  await using([{ sources: { ...SOURCES, include: ['site'] } }, { paths }], async s => {
    const st = await s.state();
    assert.equal(st.sessions.length, 1, '"Only include" finds it');
    assert.equal(st.sessions[0].project, 'site');
  });
});

/* ---------------- sessions, requests and assignment ---------------- */
test('assigning a project again, and Unassign, take effect, and open requests follow', async () => {
  await using([{}], async s => {
    const ev = { session_id: 'A', cwd: '/c/shop', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'ls' } };
    await s.hook(ev);
    const key = (await s.state()).sessions[0].key;
    const assign = async (employeeId, scope) => { const r = await s.api('POST', '/api/assign', { sessionKey: key, employeeId, scope }); assert.equal(r.status, 200, r.body); const st = await s.state(); assert.equal(st.requests[0].employeeId, st.sessions[0].employeeId, 'the open request follows'); return st.sessions[0].employeeId; };
    assert.equal(await assign('claude-code', 'project'), 'claude-code');
    assert.equal(await assign('codex', 'project'), 'codex');
    assert.equal(await assign('', 'session'), null);
    assert.equal(await assign('antigravity', 'session'), 'antigravity');
  });
});

test('a session that wakes up after hours of silence is shown again, and keeps its folder', async () => {
  const c = clock(Date.now()), paths = fakePaths(), f = put(claudeFile(paths, 1), jsonl([prompt('/c/shop', 'first')]));
  await using([null, { paths, clock: c, freshMs: 60e3 }], async s => {
    assert.equal(s.app.store.sessions.size, 1);
    c.advance(10 * 60e3); s.app.store.prune();
    assert.equal(s.app.store.sessions.size, 0);
    fs.appendFileSync(f, jsonl([{ type: 'user', timestamp: new Date(c()).toISOString(), message: { content: 'again' } }]));
    await wait(1300);
    const st = await s.state();
    assert.equal(st.sessions.length, 1); assert.equal(st.sessions[0].project, 'shop');
  });
});

test('after a restart an unanswered question is still shown, and an answered one is not', async () => {
  const ask = { type: 'assistant', timestamp: at(5 * 60e3), message: { content: [{ type: 'tool_use', id: 'q', name: 'AskUserQuestion', input: {} }] } };
  const answer = { type: 'user', timestamp: at(60e3), message: { content: [{ type: 'tool_result', tool_use_id: 'q', content: 'yes' }] } };
  for (const [lines, open] of [[[ask], 1], [[ask, answer], 0]]) {
    const paths = fakePaths(); put(claudeFile(paths, 1), jsonl([prompt('/c/shop', 'go', 1, 6 * 60e3), ...lines]));
    await using([null, { paths }], async s => assert.equal((await s.state()).requests.filter(r => r.state === 'notified').length, open));
  }
});

test('all open requests are sent, however many there are', async () => {
  await using([{}], async s => {
    for (let i = 0; i < 120; i++) s.app.approvals.notice({ key: 'claude-code:' + i, sessionId: String(i), provider: 'claude-code', visibility: 'visible' }, null, 'Needs you');
    assert.equal((await s.state()).requests.length, 120);
  });
});

test('an approval is not confirmed by a log line from before it was delivered', () => {
  const c = clock(), q = new ApprovalQueue({ clock: c }), r = q.notice({ key: 'x:1', sessionId: '1', provider: 'codex', visibility: 'visible' }, null, 'x');
  r.state = 'approved'; r.deliveredAt = c() + 10e3;
  q.progress('x:1', c() + 5e3); assert.equal(r.confirmedAt, null);
  q.progress('x:1', c() + 11e3); assert.ok(r.confirmedAt);
});

test('an old Codex conversation that is continued today is found', () => {
  const p = fakePaths(); put(codexFile(p, 7, 3), codexLog('/c/shop', 'hello')); put(codexFile(p, 8, 400), codexLog('/c/shop', 'hello'));
  assert.equal(discover(p, { freshMs: 6 * 3600e3 }).length, 2);
});

/* ---------------- reading logs ---------------- */
test('a replaced log is read from the start, also when it is as long as before or longer', () => {
  for (const extra of ['', 'longer than before']) {
    const f = path.join(tmpdir('tail'), 'a.jsonl'), t = new Tailer(f);
    fs.writeFileSync(f, jsonl([{ n: 1, t: 'aaaa' }])); assert.equal(t.read().objects.length, 1);
    fs.writeFileSync(f, jsonl([{ n: 2, t: 'bbbb' + extra }])); fs.utimesSync(f, new Date(), new Date(Date.now() + 5000));
    assert.deepEqual(t.read().objects.map(o => o.n), [2]);
    assert.equal(t.resets, 1);
  }
});

test('one oversized line counts once, however many reads it takes, and reading goes on after it', () => {
  const f = path.join(tmpdir('tail'), 'a.jsonl'), t = new Tailer(f, { maxLine: 100, budget: 64 });
  fs.writeFileSync(f, JSON.stringify({ x: 'y'.repeat(900) }) + '\n{"ok":1}\n');
  const got = []; for (let i = 0; i < 40; i++) got.push(...t.read().objects);
  assert.deepEqual(got, [{ ok: 1 }]); assert.equal(t.droppedLines, 1);
});

/* ---------------- parsers ---------------- */
const run = (parser, lines) => { const ctx = parser.newContext(); return lines.flatMap(l => parser.parse(l, ctx)); };
const call = (name, args, c) => ({ type: 'response_item', payload: { type: 'function_call', name, arguments: JSON.stringify(args), call_id: c } });
const result = (output, c) => ({ type: 'response_item', payload: { type: 'function_call_output', call_id: c, output } });
const kinds = list => list.map(e => e.kind);

test('Codex: a helper is working until Codex says that it has finished', () => {
  const lines = [call('spawn_agent', { message: 'look' }, 'a'), result('{"agent_id":"h1","status":"running"}', 'a'), call('wait', { ids: ['h1'] }, 'b'), result('{"status":{"h1":"running"}}', 'b'), call('wait', { ids: ['h1'] }, 'c'), result('{"status":{"h1":{"completed":"done"}}}', 'c')];
  assert.ok(!kinds(run(codex, lines.slice(0, 4))).includes('sub-stop'));
  assert.equal(kinds(run(codex, lines)).filter(k => k === 'sub-stop').length, 1);
});

test('Claude Code: a helper in the background is finished when its notification arrives', () => {
  const lines = [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 't', name: 'Task', input: {} }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 't', content: 'Async agent launched successfully.' }] } }, { type: 'user', message: { content: '<task-notification><tool-use-id>t</tool-use-id></task-notification>' } }];
  assert.deepEqual(kinds(run(claude, lines)), ['sub-start', 'progress', 'sub-stop']);
});

test('Codex: success and failure come from the exit code, not from words in the output', () => {
  const last = out => kinds(run(codex, [call('exec_command', { cmd: 'npm run build' }, 'a'), result(out, 'a')]));
  assert.ok(!last('Process exited with code 0\nOutput:\nprocess exited with code 1 was fixed\nexit 1').includes('react'));
  assert.ok(last('Process exited with code -1073741510\nOutput:\n').includes('react'), 'negative codes are failures');
  assert.ok(last('{"output":"x","metadata":{"exit_code":2}}').includes('react'));
  const list = kinds(run(codex, [{ type: 'response_item', payload: { type: 'custom_tool_call', name: 'exec', input: 'await tools.exec_command({cmd:"npm run build"})', call_id: 'e' } }, { type: 'response_item', payload: { type: 'custom_tool_call_output', call_id: 'e', output: [{ type: 'text', text: 'Script completed' }, { type: 'text', text: '{"exit_code":1,"output":"x"}' }] } }]));
  assert.deepEqual(list, ['run', 'react', 'progress']);
});

test('only a failed test command says "Tests failed"', () => {
  const label = cmd => run(claude, [{ type: 'assistant', message: { content: [{ type: 'tool_use', id: 'b', name: 'Bash', input: { command: cmd } }] } }, { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'b', is_error: true, content: 'failed to push: tests' }] } }])[1].label;
  assert.equal(label('git push'), 'Command failed'); assert.equal(label('npm test'), 'Tests failed');
  assert.equal(status.sessionStatus({ kind: 'react', label: 'Command failed', ts: 1e9, failure: true }, 1e9), 'working');
});

test('Codex: a command is reading only if every part of it reads', () => {
  const kind = cmd => codex.tool('exec_command', JSON.stringify({ cmd })).kind;
  for (const c of ['cat a.txt', 'rg "a|b > c" src | head -5', 'cd src && ls', 'git diff 2>/dev/null', 'bash -lc "sed -n 1,20p x"']) assert.equal(kind(c), 'read', c);
  for (const c of ['cat a && npm test', "sed -i 's/a/b/' x", 'cat a > b', 'find . -name x -delete', 'ls; rm -rf x', 'sort x']) assert.equal(kind(c), 'run', c);
});

test('Codex: tools inside the new "exec" script are recognised', () => {
  const t = s => codex.tool('exec', s);
  assert.equal(t('const r = await tools.exec_command({cmd: "npm test", workdir: "x"});').label, 'Running npm test');
  assert.equal(t('await tools.exec_command({cmd: "rg -n foo src"})').kind, 'read');
  assert.equal(t('await tools.apply_patch("*** Begin Patch\\n*** Update File: src/a.ts\\n")').label, 'Editing a.ts');
  assert.equal(codex.tool('request_user_input_async', '{}').kind, 'ask');
});

test('labels are never left half empty', () => {
  for (const [p, n, a] of [[claude, 'Read', {}], [claude, 'Edit', {}], [claude, 'WebSearch', {}], [claude, 'Glob', {}], [ag, 'grep_search', {}], [ag, 'search_web', {}], [codex, 'exec_command', '{}']])
    assert.doesNotMatch(p.tool(n, a).label, /(:|Reading|Editing|Running|for)\s*$/, n);
  assert.equal(ag.tool('ask_question', {}).kind, 'ask');
});

/* ---------------- the server ---------------- */
test('the favicon is served, a bad address is refused, and the token is accepted in the address for events only', async () => {
  await using([{}], async s => {
    assert.equal((await request(s.port, { path: '/favicon.svg' })).status, 200);
    assert.equal((await request(s.port, { path: `/api/state?t=${s.token}` })).status, 403);
    const raw = await new Promise(r => { const c = net.connect(s.port, '127.0.0.1', () => c.write(`GET // HTTP/1.1\r\nHost: localhost:${s.port}\r\nConnection: close\r\n\r\n`)); let b = ''; c.on('data', d => { b += d; }); c.on('close', () => r(b)); });
    assert.match(raw, /^HTTP\/1\.1 400/);
    assert.equal((await s.api('GET', '/api/state')).status, 200, 'still running');
  });
});

test('letters split between two network packets arrive whole', async () => {
  await using([{}], async s => {
    const body = Buffer.from(JSON.stringify({ session_id: 'A', cwd: '/c/blåbær', hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'ls' } }));
    const cut = body.indexOf(Buffer.from('å')) + 1;
    await new Promise((ok, no) => { const q = http.request({ host: '127.0.0.1', port: s.port, method: 'POST', path: '/api/hook/claude', headers: { Host: `localhost:${s.port}`, 'X-Agent-Office': '1', 'X-Agent-Office-Secret': s.app.hookSecret } }, r => { r.resume(); r.on('end', ok); }); q.on('error', no); q.write(body.subarray(0, cut)); setTimeout(() => q.end(body.subarray(cut)), 60); });
    assert.equal((await s.state()).sessions[0].project, 'blåbær');
  });
});

test('saving without settings changes nothing, and a failed save is reported', async () => {
  await using([{ retentionDays: 99 }], async s => {
    for (const body of [{}, { config: {} }, { config: [] }]) assert.equal((await s.api('PUT', '/api/config', body)).status, 400);
    assert.equal((await s.state()).config.retentionDays, 99);
    const f = path.join(s.paths.data, 'config.json'), cfg = (await s.state()).config;
    fs.unlinkSync(f); fs.mkdirSync(path.join(f, 'x'), { recursive: true });       // a folder in the way: the write must fail
    cfg.retentionDays = 5;
    const r = await s.api('PUT', '/api/config', { config: cfg });
    assert.equal(r.status, 500); assert.match(r.json.errors[0], /could not be saved/);
    assert.equal((await s.state()).config.retentionDays, 99, 'the old settings still apply');
    assert.deepEqual(fs.readdirSync(s.paths.data).filter(x => /\.tmp-/.test(x)), [], 'no temporary files are left');
  });
});

/* ---------------- history ---------------- */
test('history deleted from the command line does not come back', () => {
  const dir = tmpdir('hist'), c = clock(), a = new History(dir, { clock: c });
  a.sample({ codex: 'working' }); a.save();
  new History(dir, { clock: c }).deleteAll();
  a.save();
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('earlier days can be read and compared', async () => {
  const c = clock(), dir = tmpdir('hist'), h = new History(dir, { clock: c });
  h.sample({ codex: 'working' }); c.advance(60e3); h.sample({ codex: 'working' }); h.outcome('codex', 'failures'); h.save();
  c.advance(864e5); h.sample({ codex: 'waiting' });
  const days = h.days();
  assert.equal(days.length, 2);
  assert.deepEqual(days[1].agents.codex, { active: 60e3, waiting: 0, blocked: 0, idle: 0, completions: 0, failures: 1 });
  assert.equal(h.get('../../x'), null);
  await using([{}], async s => {
    assert.equal((await s.api('GET', '/api/history?day=2020-01-01')).status, 200);
    assert.equal((await s.api('GET', '/api/history?day=x')).status, 400);
    assert.ok(Array.isArray((await s.api('GET', '/api/history/days')).json.days));
  });
});

test('a status says how sure it is', () => {
  const now = 1e9, c = (kind, ago, x = {}) => status.certainty({ kind, ts: now - ago, label: '', ...x }, now);
  assert.equal(c('edit', 5e3), 'confirmed'); assert.equal(c('edit', 5 * 60e3), 'assumed'); assert.equal(c('edit', 20 * 60e3), 'missing');
  assert.equal(c('edit', 20 * 60e3, { pending: 1 }), 'confirmed'); assert.equal(c('done', 60e3), 'confirmed');
});

/* ---------------- hooks and the command line ---------------- */
test('a backup without its details is refused and reported as damaged', () => {
  const root = tmpdir('hooks'), dir = path.join(root, 'claude'), data = path.join(root, 'data');
  put(path.join(dir, 'settings.json'), '{"a":1}');
  const b = hooks.backup(dir, data), meta = b.replace(/\.json$/, '.meta.json');
  for (const spoil of [() => fs.writeFileSync(meta, '{"existed":true}'), () => fs.writeFileSync(meta, 'x'), () => fs.unlinkSync(meta)]) {
    spoil();
    assert.throws(() => hooks.restore(dir, data, b), /can't be checked/);
    assert.equal(fs.readFileSync(path.join(dir, 'settings.json'), 'utf8'), '{"a":1}');
  }
  assert.ok(hooks.listBackups(data)[0].createdAt, 'the time is taken from the file name');
});

test('removing one copy leaves the hooks of another copy that still exists', () => {
  const root = tmpdir('hooks'), dir = path.join(root, 'claude'), data = path.join(root, 'data'), other = path.join(root, 'agent-office-a');
  fs.mkdirSync(dir); put(path.join(other, 'hook.js'), '');
  hooks.setHooks(dir, data, other, false);
  assert.equal(hooks.installed(dir, appDir).own, false);
  hooks.setHooks(dir, data, appDir, true);
  assert.equal(hooks.installed(dir, other).current, true);
});

test('an agent called dev-001 keeps its ID', () => { assert.equal(employees.cleanId('dev-001'), 'dev-001'); });

test('command line: version, help and port', async () => {
  const cli = (...a) => spawnSync(process.execPath, ['agent-office.js', ...a], { cwd: appDir, encoding: 'utf8', timeout: 15000, env: { ...process.env, AGENT_OFFICE_PORT: '', AGENT_OFFICE_DATA: tmpdir('cli') } });
  assert.equal(cli('--version').stdout.trim(), require('../package.json').version);
  const help = cli('--help').stdout;
  for (const o of ['--doctor', '--export-samples', '--uninstall']) assert.match(help, new RegExp(`^  node agent-office\\.js ${o}`, 'm'));
  for (const a of [['--port'], ['--port', 'abc'], ['--port', '70000']]) assert.equal(cli('--version', ...a).status, 1, a.join(' '));
  const busy = http.createServer((q, r) => { r.writeHead(404); r.end(); });
  await new Promise(r => busy.listen(0, '127.0.0.1', r));
  const p = spawn(process.execPath, ['agent-office.js', '--no-browser', '--port', String(busy.address().port)], { cwd: appDir, env: { ...process.env, AGENT_OFFICE_DATA: tmpdir('cli') } });
  let out = ''; p.stdout.on('data', d => { out += d; });
  const code = await new Promise(r => p.on('close', r));
  busy.closeAllConnections(); await new Promise(r => busy.close(r));
  assert.equal(code, 1); assert.match(out, /Another program is using port/);
});

test('a changed log is read when the system reports it, and a watcher that fails leaves the regular checks in place', async () => {
  const { LogWatcher } = require('../server/watch');
  const { EventEmitter } = require('events');
  const root = tmpdir('watch'), missing = root + '-missing', got = []; let tell, closed = 0;
  const w = new LogWatcher([root, missing], f => got.push(f), { watch: (dir, o, cb) => { tell = cb; const e = new EventEmitter(); e.close = () => { closed++; }; w.fake = e; return e; } });
  w.refresh(); w.refresh();
  tell('change', path.join('a', 'x.jsonl')); tell('change', 'notes.txt'); tell('rename', null);
  assert.deepEqual(got, [path.join(root, 'a', 'x.jsonl')]);
  assert.ok(w.covers(path.join(root, 'a', 'x.jsonl')));
  assert.ok(!w.covers(path.join(missing, 'x.jsonl')));
  w.fake.emit('error', new Error('gone'));
  assert.ok(!w.covers(path.join(root, 'a', 'x.jsonl')));
  assert.equal(closed, 1);
  w.close();
  const none = new LogWatcher([root], () => { }, { watch: () => { throw new Error('not supported'); } });
  none.refresh(); none.close();
});
test('the real watcher reports a new line in a log', async () => {
  const { LogWatcher } = require('../server/watch');
  const root = tmpdir('watch-real'), file = put(path.join(root, 'p', 'x.jsonl'), '{}\n'); let got = '';
  const w = new LogWatcher([root], f => { got = f; });
  w.refresh();
  try { for (let i = 0; i < 40 && !got; i++) { fs.appendFileSync(file, '{}\n'); await wait(100); } assert.equal(got, file); } finally { w.close(); }
});
