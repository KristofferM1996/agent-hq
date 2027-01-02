'use strict';
// Windows shortcuts: made by Setup, removed by --uninstall.
// AGENT_OFFICE_SHORTCUTS replaces the desktop and Startup folders with one folder, so tests never touch the real ones.
const path = require('path');
const { execFileSync } = require('child_process');

const q = s => `'${String(s).replace(/'/g, "''")}'`;
const folder = name => (process.env.AGENT_OFFICE_SHORTCUTS ? q(path.join(process.env.AGENT_OFFICE_SHORTCUTS, name)) : `[Environment]::GetFolderPath('${name}')`);
const powershell = script => execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop';${script}`], { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' });

function create(where, appDir, extra, minimized) {
  if (process.platform !== 'win32') return 'skipped (Windows only)';
  try {
    powershell(`$s=(New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path (${folder(where)}) 'Agent Office.lnk'));` +
      `$s.TargetPath=${q(process.execPath)};$s.Arguments=${q(`"${path.join(appDir, 'agent-office.js')}" ${extra}`)};$s.WorkingDirectory=${q(appDir)};$s.WindowStyle=${minimized ? 7 : 1};$s.Description='Agent Office';$s.Save()`);
    return 'created';
  } catch { return 'could not be created'; }
}

// Removes only shortcuts that start this copy. Another copy of Agent Office on the same PC keeps its own.
function removeOwn(appDir) {
  if (process.platform !== 'win32') return 0;
  try {
    return Number(powershell(`$w=New-Object -ComObject WScript.Shell;$n=0;foreach($f in (${folder('Desktop')}),(${folder('Startup')})){foreach($name in 'Agent Office','Agent HQ'){` +
      `$p=Join-Path $f "$name.lnk";if((Test-Path -LiteralPath $p) -and $w.CreateShortcut($p).WorkingDirectory -eq ${q(appDir)}){Remove-Item -LiteralPath $p;$n++}}};$n`)) || 0;
  } catch { return 0; }
}

// Where the shortcuts point: 'here' (this copy), 'other' or 'none'. Windows is asked for the folders, as they can be on OneDrive.
function status(appDir) {
  if (process.platform !== 'win32') return null;
  try {
    const out = powershell(`[Console]::OutputEncoding=[Text.Encoding]::UTF8;$w=New-Object -ComObject WScript.Shell;foreach($f in (${folder('Desktop')}),(${folder('Startup')})){` +
      `$p=Join-Path $f 'Agent Office.lnk';if(Test-Path -LiteralPath $p){if($w.CreateShortcut($p).WorkingDirectory -eq ${q(appDir)}){'here'}else{'other'}}else{'none'}}`).trim().split(/\s+/);
    return out.length === 2 ? { Desktop: out[0], Startup: out[1] } : null;
  } catch { return null; }
}

module.exports = { create, removeOwn, status };
