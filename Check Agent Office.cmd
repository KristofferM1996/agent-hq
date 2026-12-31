@echo off
title Agent Office self-check
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed yet. Double-click Setup.cmd first.
  pause
  exit /b 1
)
node agent-office.js --doctor --save
echo.
choice /m "Also save anonymised log samples (structure only) to send for troubleshooting"
if errorlevel 2 goto done
node agent-office.js --export-samples
:done
echo.
echo The files are in the diagnostics folder next to Agent Office.
pause
