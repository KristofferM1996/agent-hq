@echo off
title Agent Office setup
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode
node agent-office.js --setup
pause
exit /b 0

:nonode
echo Agent Office needs Node.js, a free program that runs it.
where winget >nul 2>nul
if errorlevel 1 goto manual
choice /m "Install Node.js LTS now with winget"
if errorlevel 2 goto manual
winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
if errorlevel 1 goto failed
echo.
echo Node.js is installed. Close this window and double-click Setup again to finish.
pause
exit /b 0

:failed
echo.
echo Node.js was not installed.

:manual
echo Install the LTS version of Node.js from nodejs.org, then double-click Setup again.
choice /m "Open nodejs.org in your browser now"
if errorlevel 2 exit /b 1
start "" https://nodejs.org
pause
exit /b 1
