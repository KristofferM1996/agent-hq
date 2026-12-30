@echo off
title Uninstall Agent HQ
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed, so there is nothing for Agent HQ to remove from Claude Code.
  echo You can delete this folder.
  pause
  exit /b 0
)
node agent-hq.js --uninstall
pause
