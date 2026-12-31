@echo off
title Uninstall Agent Office
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed, so there is nothing for Agent Office to remove from Claude Code.
  echo You can delete this folder.
  pause
  exit /b 0
)
node agent-office.js --uninstall
pause
