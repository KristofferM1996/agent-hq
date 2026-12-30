#!/usr/bin/env node
// Agent HQ: a local 3D view of what your AI coding agents are doing.
// It reads session logs that Claude Code, Codex and Antigravity already write on this PC.
// It never calls an AI model and never sends session data off this PC.
'use strict';
const path = require('path');
const fs = require('fs');
const readline = require('readline');
const { spawn, execFileSync } = require('child_process');
const { VERSION, DEFAULT_PORT, paths: getPaths, ensureHookSecret } = require('./server/config');
const hooks = require('./server/hooks');
const { History } = require('./server/history');
const { DecisionLog } = require('./server/decisions');

const args = process.argv.slice(2);
const arg = name => { const i = args.indexOf(name); return i >= 0 ? (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true) : null; };
const PORT = Number(arg('--port')) || Number(process.env.AGENT_HQ_PORT) || DEFAULT_PORT;
const P = getPaths();
const DIR = __dirname;

const HELP = `Agent HQ ${VERSION}

  node agent-hq.js                  Start Agent HQ (http://localhost:${PORT})
  node agent-hq.js --open           Start and open it in your browser
  node agent-hq.js --setup          Guided setup (asks before changing anything)
  node agent-hq.js --install-hooks  Add Agent HQ's hooks to Claude Code (backs up settings first)
  node agent-hq.js --remove-hooks   Remove Agent HQ's hooks from Claude Code (backs up settings first)
  node agent-hq.js --list-backups   List backups of Claude Code settings
  node agent-hq.js --restore-settings [latest|file]  Restore Claude Code settings from a backup
  node agent-hq.js --delete-history Delete all saved activity history
  node agent-hq.js --delete-decisions  Delete the decision log
  node agent-hq.js --doctor [--save] Check everything Agent HQ needs; --save writes the report to diagnostics\
  node agent-hq.js --export-samples Save anonymised log samples to diagnostics\ (structure only, for troubleshooting)
  node agent-hq.js --uninstall      Remove hooks and shortcuts
  Options: --port <number>
`;

function shortcut(folder, name, extra, minimized) {
  if (process.platform !== 'win32') return 'skipped (Windows only)';
  const q = s => s.replace(/'/g, "''");
  const ps = `$f=[Environment]::GetFolderPath('${folder}');$s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $f '${name}.lnk'));` +
    `$s.TargetPath='${q(process.execPath)}';$s.Arguments='"${q(path.join(DIR, 'agent-hq.js'))}" ${extra}';$s.WorkingDirectory='${q(DIR)}';$s.WindowStyle=${minimized ? 7 : 1};$s.Description='Agent HQ';$s.Save()`;
  try { execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'ignore' }); return 'created'; } catch { return 'could not be created'; }
}
function removeShortcuts() {
  if (process.platform !== 'win32') return;
  const ps = "foreach($k in 'Desktop','Startup'){foreach($n in 'Agent HQ','Agent office'){$p=Join-Path ([Environment]::GetFolderPath($k)) \"$n.lnk\";if(Test-Path $p){Remove-Item $p}}}";
  try { execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', ps], { stdio: 'ignore' }); } catch { }
}
// Reports for troubleshooting go to the diagnostics folder next to Agent HQ, where they are easy to find.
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
    if (!remove) ensureHookSecret(P.data);
    const b = hooks.setHooks(P.claude, P.data, DIR, remove);
    console.log(remove ? 'Removed Agent HQ hooks from Claude Code.' : 'Added Agent HQ hooks to Claude Code. Restart open Claude Code sessions to use them.');
    console.log(`Backup of the previous settings: ${b}`);
    console.log('To undo: node agent-hq.js --restore-settings latest');
    return true;
  } catch (e) { console.log(`Claude Code settings were not changed: ${e.message}`); return false; }
}

async function setup() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ask = (q, def) => new Promise(r => rl.question(`${q} ${def ? '[Y/n]' : '[y/N]'} `, a => { a = a.trim().toLowerCase(); r(a ? a.startsWith('y') : def); }));
  console.log(`\nAgent HQ setup (version ${VERSION})\nNothing is changed unless you answer yes.\n`);
  console.log('1. Claude Code hooks let Agent HQ show when Claude Code needs you, and, only if you turn it on');
  console.log('   in Agent HQ, let you answer permission requests from your office. Your settings are backed up first.');
  if (await ask('   Add the hooks to Claude Code?', false)) installHooks(false);
  if (await ask('2. Put an "Agent HQ" shortcut on your desktop?', true)) console.log('   Desktop shortcut ' + shortcut('Desktop', 'Agent HQ', '--open', false));
  if (await ask('3. Start Agent HQ in the background when Windows starts?', false)) console.log('   Start with Windows: ' + shortcut('Startup', 'Agent HQ', '', true));
  rl.close();
  console.log('\nSetup finished. Starting Agent HQ.\n');
}

function openBrowser() {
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
  if (arg('--delete-history')) { const n = new History(P.data).deleteAll(); console.log(`Deleted ${n} history file(s).`); return; }
  if (arg('--delete-decisions')) { const n = new DecisionLog(P.data).deleteAll(); console.log(`Deleted ${n} decision log file(s).`); return; }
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
    if (hooks.installed(P.claude, DIR).installed) installHooks(true);
    removeShortcuts();
    console.log('Removed Agent HQ shortcuts. Your data folder is ' + P.data + ' (delete it to remove history and settings).');
    return;
  }
  if (arg('--setup')) await setup();

  const { createApp } = require('./server/app');
  const stamp = () => new Date().toTimeString().slice(0, 8);
  const app = createApp({ paths: P, port: PORT, appDir: DIR, log: m => console.log(`${stamp()}  ${m}`) });
  app.server.on('error', e => {
    if (e.code === 'EADDRINUSE') { console.log(`Agent HQ is already running at http://localhost:${PORT}`); if (arg('--open') || arg('--setup')) openBrowser(); process.exit(0); }
    throw e;
  });
  app.start(() => {
    console.log(`Agent HQ ${VERSION} is running at http://localhost:${PORT}`);
    console.log(`Claude Code logs:  ${path.join(P.claude, 'projects')}`);
    console.log(`Codex logs:        ${path.join(P.codex, 'sessions')}`);
    console.log(`Antigravity logs:  ${P.gemini}`);
    console.log(`Settings and history: ${P.data}`);
    console.log('Leave this window open while you use Agent HQ. Press Ctrl+C to stop.\n');
    if (arg('--open') || arg('--setup')) openBrowser();
  });
  const quit = () => app.stop(() => process.exit(0));
  process.on('SIGINT', quit); process.on('SIGTERM', quit);
}
main();
