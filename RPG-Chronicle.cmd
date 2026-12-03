@echo off
setlocal
title RPG Chronicle
cd /d "%~dp0"
set "runtime=node"
if exist "local\runtime\node.exe" set "runtime=local\runtime\node.exe"
"%runtime%" --env-file-if-exists=.env dist\voice\cli.js panel
if errorlevel 1 pause
