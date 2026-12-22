@echo off
cd /d "%~dp0"
rem Usa o Node.js que vem dentro deste projeto, sem mexer no do Windows.
set "PATH=%~dp0node_modules\node-win-x64\bin;%PATH%"
title Casa em Dia - publicar no BETA
if not exist node_modules\node-win-x64\bin\node.exe (echo Preparando pela primeira vez... & call npm install || (pause & exit /b))

echo.
echo [1 de 4] Conferindo o login na Cloudflare...
call npx wrangler whoami 2>&1 | findstr /i /c:"You are logged in" >nul || (
  echo.
  echo  Este computador ainda nao esta conectado a Cloudflare.
  echo  O navegador vai abrir: entre na sua conta e clique em ALLOW. Depois volte aqui.
  echo.
  call npx wrangler login || (echo NAO PUBLICOU: o login nao foi concluido. & pause & exit /b)
)
set CI=1

echo.
echo [2 de 4] Atualizando o banco do beta...
call npx wrangler d1 migrations apply casa-em-dia-beta --remote --env beta || (echo. & echo NAO PUBLICOU: o banco nao foi atualizado. & pause & exit /b)

echo.
echo [3 de 4] Publicando o app...
call npx wrangler deploy --env beta || (echo. & echo NAO PUBLICOU: veja a mensagem acima. & pause & exit /b)

echo.
echo [4 de 4] Codigo de instalacao...
rem O codigo e criado neste computador, na primeira vez, e nao vai para o GitHub.
if not exist .codigo-instalacao-beta.txt (
  node -e "require('fs').writeFileSync('.codigo-instalacao-beta.txt', require('crypto').randomBytes(12).toString('base64url'))"
  type .codigo-instalacao-beta.txt | call npx wrangler secret put CODIGO_INSTALACAO --env beta || (del .codigo-instalacao-beta.txt & echo NAO gravou o codigo. Rode este arquivo de novo. & pause & exit /b)
)
set CI=

echo.
echo  PUBLICADO:  https://casaemdia-beta.njsoftwares.com.br
echo  (na primeira vez, o endereco pode levar alguns minutos para responder)
echo.
echo  Para criar a casa no primeiro acesso, use o codigo que esta no arquivo
echo  .codigo-instalacao-beta.txt desta pasta. Nao mostre esse codigo a ninguem.
echo.
pause
