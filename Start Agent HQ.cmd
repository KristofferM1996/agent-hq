@echo off
title Agent HQ
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed yet. Double-click Setup.cmd first.
  pause
  exit /b 1
)
node agent-hq.js --open
pause
