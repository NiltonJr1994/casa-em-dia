@echo off
cd /d "%~dp0"
rem Usa o Node.js que vem dentro deste projeto, sem mexer no do Windows.
set "PATH=%~dp0node_modules\node-win-x64\bin;%PATH%"
if not exist node_modules\node-win-x64\bin\node.exe call npm install
call npm run teste
pause
