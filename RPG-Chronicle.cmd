@echo off
setlocal
title RPG Chronicle
cd /d "%~dp0"
set "runtime=node"
if exist "local\runtime\node.exe" set "runtime=local\runtime\node.exe"
"%runtime%" --version >nul 2>nul
if errorlevel 1 (
  echo Node.js 24 doit etre installe pour lancer RPG Chronicle.
  goto :failed
)
if not exist "node_modules\discord.js\package.json" goto :bootstrap
if not exist "node_modules\electron\package.json" goto :bootstrap
if not exist "dist\voice\cli.js" goto :bootstrap
if not exist "dist\voice\ambiance-desktop.js" goto :bootstrap
goto :start

:bootstrap
echo Premier lancement. Installation des dependances et compilation en cours.
where corepack.cmd >nul 2>nul
if errorlevel 1 goto :npm
call corepack yarn install --immutable
if errorlevel 1 goto :failed
call corepack yarn build
if errorlevel 1 goto :failed
goto :start

:npm
where npm.cmd >nul 2>nul
if errorlevel 1 (
  echo Installe npm ou Corepack avec Node.js 24, puis relance RPG Chronicle.
  goto :failed
)
for /f "delims=" %%V in ('%runtime% -p "require('./package.json').packageManager.split('@').pop()"') do set "yarnVersion=%%V"
if not defined yarnVersion goto :failed
call npm.cmd exec --yes --package=@yarnpkg/cli-dist@%yarnVersion% -- yarn install --immutable
if errorlevel 1 goto :failed
call npm.cmd exec --yes --package=@yarnpkg/cli-dist@%yarnVersion% -- yarn build
if errorlevel 1 goto :failed

:start
"%runtime%" --env-file-if-exists=.env dist\voice\cli.js panel
if not errorlevel 1 exit /b 0

:failed
echo RPG Chronicle n'a pas pu demarrer. Les details figurent ci-dessus.
pause
exit /b 1
