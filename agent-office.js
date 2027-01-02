#!/usr/bin/env node
// Agent Office: a local 3D view of what your AI coding agents are doing.
// It reads session logs that Claude Code, Codex and Antigravity already write on this PC.
// It never calls an AI model and never sends session data off this PC.
'use strict';
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const { spawn } = require('child_process');
const { VERSION, DEFAULT_PORT, paths: getPaths, ensureHookSecret } = require('./server/config');
const hooks = require('./server/hooks');
const shortcuts = require('./server/shortcuts');
const { History } = require('./server/history');
const { DecisionLog } = require('./server/decisions');

const args = process.argv.slice(2);
const arg = name => { const i = args.indexOf(name); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : null; };
const portArg = args.includes('--port') ? arg('--port') : process.env.AGENT_OFFICE_PORT || DEFAULT_PORT;
const PORT = Number(portArg);
if (portArg === true || !Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  console.log(`${portArg === true ? '--port needs a number' : `"${portArg}" is not a valid port`}. Use a number from 1 to 65535, for example --port ${DEFAULT_PORT}.`);
  process.exit(1);
}
const P = getPaths();
const DIR = __dirname;

const HELP = `Agent Office ${VERSION}

  node agent-office.js                  Start Agent Office (http://localhost:${PORT})
  node agent-office.js --open           Start and open it in your browser
  node agent-office.js --setup          Guided setup (asks before changing anything)
  node agent-office.js --install-hooks  Add Agent Office's hooks to Claude Code (backs up settings first)
  node agent-office.js --remove-hooks   Remove Agent Office's hooks from Claude Code (backs up settings first)
  node agent-office.js --list-backups   List backups of Claude Code settings
  node agent-office.js --restore-settings [latest|file]  Restore Claude Code settings from a backup
  node agent-office.js --delete-history Delete all saved activity history
  node agent-office.js --delete-decisions  Delete the decision log
  node agent-office.js --doctor [--save] Check everything Agent Office needs; --save writes the report to the diagnostics folder
  node agent-office.js --export-samples Save anonymised log samples to the diagnostics folder (structure only)
  node agent-office.js --uninstall      Remove hooks and shortcuts
  Options: --port <number>, --no-browser
`;

// Reports for troubleshooting go to the diagnostics folder next to Agent Office, where they are easy to find.
function saveDiagnostic(name, ext, text) {
  const dir = path.join(DIR, 'diagnostics');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  const file = path.join(dir, `${name}-${stamp}.${ext}`);
  fs.writeFileSync(file, text);
  return file;
}
function installHooks(remove) {
  try {
    if (remove && !hooks.installed(P.claude, DIR).own) { console.log('This copy of Agent Office has no hooks in Claude Code. Nothing was changed.'); return true; }
    if (!remove) ensureHookSecret(P.data);
    const b = hooks.setHooks(P.claude, P.data, DIR, remove);
    console.log(remove ? 'Removed Agent Office hooks from Claude Code.' : 'Added Agent Office hooks to Claude Code. Restart open Claude Code sessions to use them.');
    console.log(`Backup of the previous settings: ${b}`);
    console.log('To undo: node agent-office.js --restore-settings latest');
    return true;
  } catch (e) { console.log(`Claude Code settings were not changed: ${e.message}`); return false; }
}

function deleteFiles(store, what) {
  const n = store.deleteAll(), left = store.left();
  console.log(`Deleted ${n} ${what} file(s).`);
  if (left) { console.log(`${left} could not be deleted. Close other programs that use them and try again.`); process.exitCode = 1; }
}

async function setup() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async (q, def) => {
    process.stdout.write(`${q} ${def ? '[Y/n]' : '[y/N]'} `);
    const { value, done } = await lines.next();
    if (done) return false;                              // no more input: change nothing
    const a = value.trim().toLowerCase();
    return a ? a.startsWith('y') : def;
  };
  console.log(`\nAgent Office setup (version ${VERSION})\nNothing is changed unless you answer yes.\n`);
  console.log('1. Claude Code hooks let Agent Office show when Claude Code needs you, and, only if you turn it on');
  console.log('   in Agent Office, let you answer permission requests from your office. Your settings are backed up first.');
  if (await ask('   Add the hooks to Claude Code?', false)) installHooks(false);
  if (await ask('2. Put an "Agent Office" shortcut on your desktop?', true)) console.log('   Desktop shortcut ' + shortcuts.create('Desktop', DIR, '--open', false));
  if (await ask('3. Start Agent Office in the background when Windows starts?', false)) console.log('   Start with Windows: ' + shortcuts.create('Startup', DIR, '', true));
  rl.close();
  console.log('\nSetup finished. Starting Agent Office.\n');
}

function openBrowser() {
  if (arg('--no-browser')) return;
  const u = `http://localhost:${PORT}`;
  const c = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', u]] : process.platform === 'darwin' ? ['open', [u]] : ['xdg-open', [u]];
  try { spawn(c[0], c[1], { stdio: 'ignore', detached: true }).unref(); } catch { }
}

async function main() {
  if (arg('--help') || arg('-h')) { console.log(HELP); return; }
  if (arg('--version')) { console.log(VERSION); return; }
  if (arg('--install-hooks')) { installHooks(false); return; }
  if (arg('--remove-hooks')) { installHooks(true); return; }
  if (arg('--list-backups')) {
    const all = hooks.listBackups(P.data);
    if (!all.length) console.log('No backups yet.');
    for (const b of all) console.log(`${b.createdAt}  ${b.existed ? '' : '(settings.json did not exist)  '}${b.file}`);
    return;
  }
  if (arg('--restore-settings')) {
    const which = arg('--restore-settings') === true ? 'latest' : arg('--restore-settings');
    try { const b = hooks.restore(P.claude, P.data, which); console.log(`Restored Claude Code settings from ${b.file} (made ${b.createdAt}).`); }
    catch (e) { console.log(`Nothing was restored: ${e.message}`); process.exitCode = 1; }
    return;
  }
  if (arg('--delete-history')) return deleteFiles(new History(P.data), 'history');
  if (arg('--delete-decisions')) return deleteFiles(new DecisionLog(P.data), 'decision log');
  if (arg('--doctor')) {
    const { runChecks, format } = require('./server/doctor');
    const report = await runChecks({ paths: P, appDir: DIR, port: PORT });
    const text = format(report);
    console.log(text);
    if (arg('--save')) console.log('Report saved to ' + saveDiagnostic('self-check', 'txt', text));
    process.exitCode = report.problems ? 1 : 0;
    return;
  }
  if (arg('--export-samples')) {
    const { exportSamples } = require('./server/samples');
    const { readJSON } = require('./server/config');
    const out = exportSamples({ paths: P, config: readJSON(path.join(P.data, 'config.json'), undefined), version: VERSION });
    const n = Object.values(out.providers).reduce((a, l) => a + l.length, 0);
    const file = saveDiagnostic('log-samples', 'json', JSON.stringify(out, null, 1));
    console.log(`Saved anonymised samples from ${n} session(s) to ${file}`);
    console.log(`  ${Object.entries(out.providers).map(([p, l]) => `${p}: ${l.length}`).join(', ')}; left out as confidential or excluded: ${out.skipped.confidentialOrExcluded}`);
    console.log('  Only the structure of the logs is kept. Open the file to check it before you send it to anyone.');
    return;
  }
  if (arg('--uninstall')) {
    const st = hooks.installed(P.claude, DIR);
    if (st.own) installHooks(true);
    else if (st.installed) console.log('The hooks in Claude Code belong to another copy of Agent Office and were left alone.');
    console.log(`Removed ${shortcuts.removeOwn(DIR)} shortcut(s) to this copy of Agent Office.`);
    console.log('Your data folder is ' + P.data + ' (delete it to remove history and settings).');
    return;
  }
  if (arg('--setup')) await setup();

  const { createApp } = require('./server/app');
  const stamp = () => new Date().toTimeString().slice(0, 8);
  const app = createApp({ paths: P, port: PORT, appDir: DIR, log: m => console.log(`${stamp()}  ${m}`) });
  app.server.on('error', async e => {
    if (e.code !== 'EADDRINUSE') { console.log(`Agent Office could not start on port ${PORT}: ${e.message}`); process.exit(1); }
    const who = await require('./server/doctor').probe(PORT);
    if (who.state === 'agent-office') { console.log(`Agent Office is already running at http://localhost:${PORT}`); if (arg('--open') || arg('--setup')) openBrowser(); process.exit(0); }
    console.log(`Another program is using port ${PORT}, so Agent Office could not start.`);
    console.log(`Close it, or choose another port: node agent-office.js --port ${PORT + 1 > 65535 ? DEFAULT_PORT : PORT + 1} (and set AGENT_OFFICE_PORT to the same number, so the hooks find it).`);
    process.exit(1);
  });
  app.start(() => {
    console.log(`Agent Office ${VERSION} is running at http://localhost:${PORT}`);
    console.log(`Claude Code logs:  ${path.join(P.claude, 'projects')}`);
    console.log(`Codex logs:        ${path.join(P.codex, 'sessions')}`);
    console.log(`Antigravity logs:  ${P.gemini}`);
    console.log(`Settings and history: ${P.data}`);
    console.log('Leave this window open while you use Agent Office. Press Ctrl+C to stop.\n');
    if (arg('--open') || arg('--setup')) openBrowser();
  });
  const quit = () => app.stop(() => process.exit(0));
  process.on('SIGINT', quit); process.on('SIGTERM', quit);
}
main();
