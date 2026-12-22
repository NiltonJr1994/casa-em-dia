@echo off
cd /d "%~dp0"
rem Usa o Node.js que vem dentro deste projeto, sem mexer no do Windows.
set "PATH=%~dp0node_modules\node-win-x64\bin;%PATH%"
title Casa em Dia - publicar o beta
if not exist node_modules\node-win-x64\bin\node.exe call npm install
findstr /c:"COLE_AQUI_O_ID_DO_BANCO_BETA" wrangler.jsonc >nul && (echo Antes, siga a parte "Publicar o beta" do LEIA-ME. Falta o ID do banco. & pause & exit /b)
call npx wrangler d1 migrations apply casa-em-dia-beta --remote --env beta || (pause & exit /b)
call npx wrangler deploy --env beta
pause
