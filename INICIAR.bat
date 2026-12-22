@echo off
cd /d "%~dp0"
rem Usa o Node.js que vem dentro deste projeto, sem mexer no do Windows.
set "PATH=%~dp0node_modules\node-win-x64\bin;%PATH%"
title Casa em Dia - BETA (so neste computador)
where node >nul 2>nul || (echo Instale o Node.js LTS em https://nodejs.org e tente de novo. & pause & exit /b)
if not exist node_modules\node-win-x64\bin\node.exe (echo Preparando pela primeira vez, pode levar alguns minutos... & call npm install || (pause & exit /b))
rem Apaga arquivos da versao 0.1 que mudaram de pasta na 0.2.
rem O beta roda so neste computador: o publicador de beta nao existe mais.
if exist PUBLICAR-BETA.bat del PUBLICAR-BETA.bat
for %%F in (app.css js\base.js js\alarme.js js\entrar.js js\inicio.js js\contas.js js\gastos.js js\relatorio.js js\mais.js js\qrcode.js) do if exist "public\%%F" del "public\%%F"
set CI=1
call npm run banco || (pause & exit /b)
set CI=
echo.
echo  O navegador abre sozinho em alguns segundos: http://localhost:8787
echo  Para parar, feche esta janela.
echo.
rem Espera o servidor ligar antes de abrir o navegador.
start "" /min cmd /c "timeout /t 10 /nobreak >nul & start http://localhost:8787"
call npm run dev
pause
