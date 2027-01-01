// Browser smoke test for Agent Office: the demo page, and the live page against a real connector with sample logs.
// Needs Playwright with Chromium (not a dependency of Agent Office itself). Run: npm run test:ui [-- --shots docs/screenshots]
// It uses temporary folders only and never touches your real Claude Code, Codex or Antigravity files.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.log('Playwright is not installed, so the browser smoke test was skipped.'); process.exit(0); }
const { createApp } = require(path.join(ROOT, 'server/app.js'));

const args = process.argv.slice(2);
const SHOTS = args.includes('--shots') ? path.resolve(args[args.indexOf('--shots') + 1]) : null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let failures = 0;
const ok = (cond, msg) => { console.log(`${cond ? 'ok    ' : 'FAIL  '} ${msg}`); if (!cond) failures++; };
const wait = ms => new Promise(r => setTimeout(r, ms));
// Daytime in the office, whatever the time is here.
const DAY = `(()=>{const R=Date,n=R.now(),t=new R(n);t.setHours(10,40,0,0);const off=t-n;
class D extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off);}static now(){return R.now()+off;}}window.Date=D;})();`;
const shot = async (page, name, opts = {}) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name), ...opts }); };
function watch(page, allowHost) {
  const errs = [];
  page.on('pageerror', e => errs.push('page error: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text() + ' ' + m.location().url)) errs.push('console: ' + m.text()); });
  page.on('request', r => { const u = new URL(r.url()); if (!['file:', 'data:', 'blob:'].includes(u.protocol) && u.host !== allowHost) errs.push('external request: ' + r.url()); });
  return errs;
}

// Software rendering at 2x is very slow here. After the 3D screenshots, low-power mode keeps clicks responsive.
const lighten = page => SHOTS ? page.evaluate(() => { SET.lowPower = true; applyLow(); }) : null;
// A slow screenshot can outlast the 20-second confirmation. Then wait for it to lapse and confirm again, quickly.
async function confirmFresh(page) {
  if (SHOTS) {
    await page.waitForSelector('#qlist .apr.confirm', { state: 'detached', timeout: 25000 }).catch(() => { });
    await page.click('#qlist button.ap');
  }
  await page.click('#qlist .apr.confirm button.ap');
}

/* ---------------- demo ---------------- */
async function demo(browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await page.addInitScript(DAY);
  const errs = watch(page, '');
  await page.goto(pathToFileURL(path.join(ROOT, 'web/index.html')).href);
  await page.waitForFunction(() => document.getElementById('load').hidden, null, { timeout: 15000 });
  ok(true, 'demo: the 3D office loads from the folder, without a server');
  ok((await page.$$('#roster .card')).length === 4, 'demo: four agents in the team list');
  ok(await page.isVisible('#g-go') && await page.isHidden('#conn'), 'demo: the guide explains the office, and the connection bar is hidden');
  ok(await page.evaluate(() => window.scrollY) === 0, 'demo: the page opens at the top');
  const rosterText = await page.textContent('#roster');
  ok(rosterText.includes('Claude Code') && !/\b[A-Z]{1,6}-\d{3}\b/.test(await page.textContent('body')), 'demo: agents are shown by name, with no internal IDs on screen');
  await page.click('#speed button[data-s="4"]');   // software rendering can be slow; speed the demo up while waiting
  await page.waitForSelector('#qlist .req.open', { timeout: 60000 });
  await page.click('#speed button[data-s="1"]');
  ok(true, 'demo: an agent asks you, and the request appears in the queue');
  await wait(4000);
  await shot(page, 'office-day.png');
  await lighten(page);
  const adv = await page.textContent('[data-k="card-chatgpt"]');
  ok(!/Private planning notes|Review of priorities|Private research/.test(adv), 'demo: the confidential advisor shows no conversation content');
  await page.click('#play');   // pause the simulation, so the demo request can't time out while the test reviews it
  await page.click('#qlist .req.open .qhead');
  await page.click('#qlist button.ap');
  await page.waitForSelector('#qlist .apr.confirm', { timeout: 5000 }).catch(() => { });
  ok((await page.textContent('#qlist')).includes('Confirm approval'), 'demo: approving needs a second, explicit click');
  await page.locator('#queue').scrollIntoViewIfNeeded();
  await shot(page, 'queue-confirm.png', { clip: await page.locator('#queue').boundingBox() });
  await confirmFresh(page);   // slow screenshots can outlast the 20-second confirmation, so start it again
  await page.waitForFunction(() => /Approved|Delivered/.test(document.getElementById('qlist').textContent), null, { timeout: 5000 }).catch(() => { });   // the check below reports it
  ok(/Approved|Delivered/.test(await page.textContent('#qlist')), 'demo: the decision is confirmed in the queue');
  await page.click('#play');
  await page.click('#b-log'); await page.waitForSelector('#log-body');
  ok((await page.textContent('#log-body')).includes('Approved'), 'demo: the decision appears in the decision log');
  await page.keyboard.press('Escape');
  await page.click('#b-emp');
  await page.click('[data-k="mi-codex"]');
  await page.selectOption('[data-k="f-desk"]', '0');
  ok((await page.textContent('#mgr-errs')).includes('Desk 1 is given to both'), 'demo: the agent manager refuses two people at one desk');
  ok(await page.$eval('#mgr-save', b => b.disabled), 'demo: Save stays disabled while the setup is invalid');
  await page.selectOption('[data-k="f-desk"]', '1');
  await page.fill('[data-k="f-name"]', 'Mira');
  await shot(page, 'employee-manager.png');
  await page.click('#mgr-save');
  await wait(300);
  await page.waitForSelector('[data-k="card-codex"]:has-text("Mira")', { timeout: 5000 }).catch(() => { });
  ok((await page.textContent('[data-k="card-codex"]')).includes('Mira'), 'demo: renaming an agent updates the office without code changes');
  const teamSize = n => page.waitForFunction(k => document.querySelectorAll('#roster .card').length === k, n, { timeout: 15000 }).catch(() => { });   // the check below reports it
  await page.click('#b-emp'); await page.click('[data-k="m-add"]');
  await page.fill('[data-k="f-role"]', 'Data Analyst');
  await page.click('#mgr-save'); await teamSize(5);
  ok((await page.$$('#roster .card')).length === 5, 'demo: a new agent gets the free desk and appears in the office');
  await page.click('#b-emp'); await page.click('[data-k="mi-employee-5"]');
  // two clicks to remove; on a slow machine the first can lapse (5 seconds), so try again until employee-5 is gone
  for (let i = 0; i < 3 && await page.$('[data-k="mi-employee-5"]'); i++) { await page.click('[data-k="m-del"]'); await page.click('[data-k="m-del"]'); }
  await page.click('#mgr-save'); await teamSize(4);
  ok((await page.$$('#roster .card')).length === 4, 'demo: removing an agent takes them out of the office');
  await page.evaluate(() => localStorage.clear());
  ok(errs.length === 0, 'demo: no errors and no requests to other sites' + (errs.length ? '\n        ' + errs.join('\n        ') : ''));
  await page.close();
}

/* ---------------- live ---------------- */
function writeLines(file, lines) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.appendFileSync(file, lines.map(l => JSON.stringify(l)).join('\n') + '\n'); }
const iso = (msAgo = 0) => new Date(Date.now() - msAgo).toISOString();
const SID = { api: '7d1f0c2a-4b8e-4f61-9a3d-2c5e8b9f1a01', core: '3b9e6d14-0c7a-4d2f-8e51-6f4a2b7c9d02', notes: 'c4a8f2e6-1d3b-4c7e-9f05-8a6b4d2e1f03', codexBill: '019b2c3d-4e5f-7a8b-9c0d-1e2f3a4b5c06', codexSite: '019b2c3d-4e5f-7a8b-9c0d-1e2f3a4b5c07' };
function sampleLogs(p) {
  const cl = (proj, sid) => path.join(p.claude, 'projects', proj, sid + '.jsonl');
  const user = (cwd, sid, text, ago) => ({ type: 'user', cwd, sessionId: sid, timestamp: iso(ago), message: { role: 'user', content: text } });
  const tool = (cwd, sid, name, input, ago, id = 't' + Math.random()) => ({ type: 'assistant', cwd, sessionId: sid, timestamp: iso(ago), message: { model: 'claude-opus-5-5', role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } });
  const result = (cwd, sid, id, text, isErr, ago) => ({ type: 'user', cwd, sessionId: sid, timestamp: iso(ago), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: isErr }] } });
  const A = 'C:\\code\\demo-api', C = 'C:\\code\\demo-core', N = 'C:\\code\\advisory-notes';
  writeLines(cl('C--code-demo-api', SID.api), [user(A, SID.api, 'Add rate limiting to the public API', 90e3), tool(A, SID.api, 'Read', { file_path: A + '\\src\\routes.ts' }, 80e3), tool(A, SID.api, 'Edit', { file_path: A + '\\src\\middleware\\rate-limit.ts' }, 20e3)]);
  writeLines(cl('C--code-demo-core', SID.core), [user(C, SID.core, 'Find out why the payments test is flaky', 120e3), tool(C, SID.core, 'Bash', { command: 'npm test -- payments' }, 30e3, 'tc1'), result(C, SID.core, 'tc1', '2 failed', true, 25e3)]);
  writeLines(cl('C--code-advisory-notes', SID.notes), [user(N, SID.notes, 'CONFIDENTIAL: draft the private reply', 60e3), tool(N, SID.notes, 'Edit', { file_path: N + '\\term-sheet.md' }, 15e3)]);
  const day = new Date(), ymd = [String(day.getFullYear()), String(day.getMonth() + 1).padStart(2, '0'), String(day.getDate()).padStart(2, '0')];
  const cx = (sid) => path.join(p.codex, 'sessions', ...ymd, `rollout-2026-12-20T10-00-00-${sid}.jsonl`);
  writeLines(cx(SID.codexBill), [
    { timestamp: iso(100e3), type: 'session_meta', payload: { id: SID.codexBill, cwd: 'C:\\code\\billing-service' } },
    { timestamp: iso(100e3), type: 'turn_context', payload: { model: 'gpt-5.5', cwd: 'C:\\code\\billing-service' } },
    { timestamp: iso(95e3), type: 'event_msg', payload: { type: 'user_message', message: 'Make invoice totals use integer cents' } },
    { timestamp: iso(40e3), type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch', input: '*** Begin Patch\n*** Update File: src/invoice.ts\n', call_id: 'p1' } }]);
  writeLines(cx(SID.codexSite), [
    { timestamp: iso(100e3), type: 'session_meta', payload: { id: SID.codexSite, cwd: 'C:\\code\\market-site' } },
    { timestamp: iso(100e3), type: 'turn_context', payload: { model: 'gpt-5.5', cwd: 'C:\\code\\market-site' } },
    { timestamp: iso(90e3), type: 'event_msg', payload: { type: 'user_message', message: 'Draft the pricing page copy' } },
    { timestamp: iso(10e3), type: 'response_item', payload: { type: 'function_call', name: 'exec_command', arguments: '{"cmd":"rg -n pricing src"}', call_id: 'r1' } }]);
  writeLines(path.join(p.gemini, 'antigravity', 'brain', 'conv-7f3a', '.system_generated', 'logs', 'transcript.jsonl'), [
    { step_index: 0, type: 'USER_INPUT', content: 'Compare three libraries', created_at: iso(70e3) },
    { step_index: 1, type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'read_url_content', args: { Url: '"https://example.com"' } }], created_at: iso(5e3) }]);
  return { A, C };
}
function req(port, { method = 'GET', p, body, headers = {} }) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `localhost:${port}`, ...(data ? { 'Content-Type': 'application/json' } : {}), ...headers } }, res => {
      let out = ''; res.on('data', d => { out += d; }); res.on('end', () => { let json = null; try { json = JSON.parse(out); } catch { } resolve({ status: res.statusCode, json, body: out }); });
    });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
async function live(browser) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-smoke-'));
  const paths = { home: root, claude: path.join(root, '.claude'), codex: path.join(root, '.codex'), gemini: path.join(root, '.gemini'), data: path.join(root, '.agent-office') };
  for (const d of Object.values(paths)) fs.mkdirSync(d, { recursive: true });
  const { A } = sampleLogs(paths);
  const cfg = JSON.parse(JSON.stringify(require(path.join(ROOT, 'server/employees.js')).DEFAULT_CONFIG));
  cfg.approveFromOffice = true;
  // Each agent works in their own tool. The advisory notes are a confidential project; Antigravity's session starts unassigned.
  cfg.assignments = [
    { employeeId: 'claude-code', sessionId: SID.api, provider: 'claude-code', project: '' },
    { employeeId: 'claude-code', project: 'demo-core', provider: 'claude-code', sessionId: '' },
    { employeeId: 'claude-code', project: 'advisory-notes', provider: 'claude-code', sessionId: '' },
    { employeeId: 'codex', project: 'billing-service', provider: 'codex', sessionId: '' },
    { employeeId: 'codex', project: 'market-site', provider: 'codex', sessionId: '' }];
  cfg.sources.confidential = ['advisory-notes'];
  fs.writeFileSync(path.join(paths.data, 'config.json'), JSON.stringify(cfg));
  const port = 4300 + Math.floor(Math.random() * 600);
  const app = createApp({ paths, port, appDir: ROOT, approvalTtlMs: 90e3, log: () => { } });
  await new Promise(r => app.start(r));
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  await page.addInitScript(DAY);
  const errs = watch(page, `localhost:${port}`);
  try {
    await page.goto(`http://localhost:${port}/`);
    await page.waitForFunction(() => document.getElementById('load').hidden, null, { timeout: 15000 });
    await page.waitForFunction(() => document.querySelectorAll('#roster .card').length === 4, null, { timeout: 10000 });
    await wait(2500);
    ok((await page.textContent('#mode')).startsWith('Live'), 'live: the page knows it is connected to the connector');
    ok(await page.isHidden('#guide') && !/null|undefined/.test(await page.textContent('#conn')), 'live: the connection bar shows the connections, without the demo guide');
    const c2 = await page.textContent('[data-k="card-claude-code"]');
    ok(/3 sessions/.test(c2), 'live: Claude Code has three sessions at once, each tracked separately');
    const c3 = await page.textContent('[data-k="card-codex"]');
    ok(/2 sessions/.test(c3) && /Testing|Blocked|Implementing|Researching|Working/.test(c3), 'live: Codex shows its two sessions and an activity status');
    ok(!/\b[A-Z]{1,6}-\d{3}\b/.test(await page.textContent('body')), 'live: no internal IDs on screen, only names');
    ok(!/private.reply|draft the private/i.test(await page.textContent('body')), 'live: nothing from the confidential advisory session is shown');
    ok((await page.textContent('#ulist')).includes('Antigravity'), 'live: a session with no assignment rule waits in Unassigned sessions, not on anyone\u2019s desk');
    // assign the unassigned Antigravity session to antigravity from the Unassigned sessions list
    await page.selectOption('#ulist select', 'antigravity');
    await page.click('#ulist button:has-text("Assign this session")');
    const agMsg = 'live: assigning the Antigravity session from the list gives the Antigravity agent its session';
    await page.waitForFunction(() => /1 session/.test(document.querySelector('[data-k="card-antigravity"]').textContent), null, { timeout: 5000 }).then(() => ok(true, agMsg), () => ok(false, agMsg));
    ok((await page.textContent('#ulist')).includes('No unassigned sessions'), 'live: the assigned session leaves the Unassigned list');
    // a permission request from session A, with a command that must be shown exactly
    const cmd = 'git push origin feature/rate-limit \\\n  --force-with-lease   # two spaces, a backslash and a newline';
    // the real hook script, as Claude Code would run it
    const hookReply = new Promise(resolve => {
      const ch = spawn(process.execPath, [path.join(ROOT, 'hook.js')], { env: { ...process.env, AGENT_OFFICE_PORT: String(port), AGENT_OFFICE_DATA: paths.data } });
      let out = ''; ch.stdout.on('data', d => { out += d; }); ch.on('close', code => resolve({ code, out }));
      ch.stdin.end(JSON.stringify({ session_id: SID.api, cwd: A, hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: cmd, description: 'Push the branch' } }));
    });
    await page.waitForSelector('#qlist .req.open', { timeout: 5000 });
    ok(true, 'live: the request appears in your queue');
    // another session keeps working: it must not touch session A's request
    writeLines(path.join(paths.claude, 'projects', 'C--code-demo-core', SID.core + '.jsonl'), [{ type: 'assistant', cwd: 'C:\\code\\demo-core', sessionId: SID.core, timestamp: iso(0), message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: 'x9', name: 'Read', input: { file_path: 'C:\\code\\demo-core\\tests\\payments.test.ts' } }] } }]);
    await wait(2500);
    ok((await page.$$('#qlist .req.open')).length === 1, 'live: activity in another session leaves the open request alone');
    ok(/Waiting for you/.test(await page.textContent('[data-k="card-claude-code"]')), 'live: Claude Code is waiting for you');
    await wait(6000);
    await page.evaluate(() => window.scrollTo(0, 0));
    await shot(page, 'live-office.png');
    await lighten(page);
    await page.click('#qlist .req.open .qhead');
    const shown = await page.textContent('#qlist pre.cmd');
    ok(shown === cmd, 'live: the command is shown complete and unmodified');
    await page.click('#qlist button.ap');
    await page.locator('#queue').scrollIntoViewIfNeeded();
    await shot(page, 'live-approval.png', { clip: await page.locator('#queue').boundingBox() });
    await confirmFresh(page);
    const reply = await hookReply;
    let parsed = null; try { parsed = JSON.parse(reply.out); } catch { }
    ok(reply.code === 0 && parsed && parsed.hookSpecificOutput && parsed.hookSpecificOutput.hookEventName === 'PermissionRequest' && parsed.hookSpecificOutput.decision.behavior === 'allow', 'live: hook.js prints an "allow" decision in the format Claude Code expects');
    await wait(600);
    ok(/received your decision/.test(await page.textContent('#qlist')), 'live: the queue confirms the provider received the decision');
    // the decision log records it, with the exact command
    await page.click('#b-log');
    await page.waitForSelector('#log-body .logrow', { timeout: 5000 });
    await page.click('#log-body .logrow:has-text("Approved") summary');
    ok((await page.textContent('#log-body .logrow[open] pre.cmd')) === cmd, 'live: the decision log records the approval with the exact command');
    await shot(page, 'decision-log.png');
    await page.keyboard.press('Escape');
    // a second decision on the same request is refused by the connector
    const st = await req(port, { p: '/api/state', headers: { 'X-Agent-Office-Token': app.guard.token } });
    const r0 = st.json.requests[0];
    const again = await req(port, { method: 'POST', p: '/api/decide', headers: { 'X-Agent-Office-Token': app.guard.token, Origin: `http://localhost:${port}` }, body: { id: r0.id, sessionKey: r0.sessionKey, commandHash: r0.commandHash, decision: 'allow' } });
    ok(again.status === 409, 'live: a decision can only be used once');
    // privacy mode hides prompts and commands, and a request must be shown before deciding
    await page.click('#b-set');
    await page.click('#set-body label.chk:has-text("Privacy mode")');
    await page.click('#set-save'); await wait(800);
    const hook2 = req(port, { method: 'POST', p: '/api/hook/claude', headers: { 'X-Agent-Office': '1', 'X-Agent-Office-Secret': app.hookSecret }, body: { session_id: SID.api, cwd: A, hook_event_name: 'PermissionRequest', tool_name: 'Bash', tool_input: { command: 'npm publish' } } });
    await page.waitForSelector('#qlist .req.open', { timeout: 5000 });
    await page.click('#qlist .req.open .qhead');
    ok(!(await page.textContent('#qlist')).includes('npm publish'), 'live: in privacy mode the command stays hidden until you choose to show it');
    ok(!(await page.textContent('#roster')).includes('rate-limit'), 'live: in privacy mode file names are hidden from the team list');
    await page.click('#qlist .req.open .veil button');
    await wait(500);
    ok((await page.textContent('#qlist .req.open pre.cmd')) === 'npm publish', 'live: Show full request reveals the exact command');
    await page.click('#qlist button.dn'); await page.click('#qlist .apr.confirm button.dn');
    const r2 = await hook2;
    ok(r2.json && r2.json.decision && r2.json.decision.behavior === 'deny', 'live: a denial reaches the hook as "deny"');
    // troubleshooting from Settings: the self-check report and anonymised samples
    await page.click('#b-set');
    await page.click('#set-body button:has-text("Run self-check")');
    await page.waitForSelector('#doc-text', { timeout: 15000 });
    const rep = await page.textContent('#doc-text');
    ok(/Agent Office self-check/.test(rep) && /Claude Code\s+3 session/.test(rep), 'live: the self-check runs from Settings and sees the three Claude Code sessions');
    ok(!/private.reply|demo-api|rate-limit|C:\\code/i.test(rep) && !rep.includes(root), 'live: the self-check report has no project names, file names or private paths');
    await shot(page, 'self-check.png');
    await page.click('#dlg-doc footer button[data-close]');
    const before = new Set(fs.existsSync(path.join(ROOT, 'diagnostics')) ? fs.readdirSync(path.join(ROOT, 'diagnostics')) : []);
    await page.click('#set-body button:has-text("Save anonymised log samples")');
    await page.waitForSelector('.toast:has-text("Samples saved")', { timeout: 10000 });
    const made = fs.readdirSync(path.join(ROOT, 'diagnostics')).filter(f => !before.has(f));
    const sample = made.length ? fs.readFileSync(path.join(ROOT, 'diagnostics', made[0]), 'utf8') : '';
    ok(made.length === 1 && /"claude-code"/.test(sample) && /"confidentialOrExcluded": [1-9]/.test(sample) && !/private.reply|draft the private|demo-api|rate-limit|payments|C:\\\\code/i.test(sample), 'live: anonymised samples are saved with no content, and the advisor’s confidential session is left out');
    for (const f of made) fs.rmSync(path.join(ROOT, 'diagnostics', f));
    await page.keyboard.press('Escape');
    ok(errs.length === 0, 'live: no errors and no requests to other sites' + (errs.length ? '\n        ' + errs.join('\n        ') : ''));
  } finally {
    await page.close();
    await new Promise(r => app.stop(r));
    fs.rmSync(root, { recursive: true, force: true });
  }
}

// UI_BROWSER=chrome uses the Chrome that is already installed, instead of Playwright's own Chromium.
const browser = await chromium.launch(process.env.UI_BROWSER ? { channel: process.env.UI_BROWSER, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {});
try { await demo(browser); await live(browser); }
catch (e) { failures++; console.log('FAIL  ' + (e && e.stack || e)); }
finally { await browser.close(); }
console.log(failures ? `\n${failures} check(s) failed.` : '\nAll browser checks passed.');
process.exit(failures ? 1 : 0);
