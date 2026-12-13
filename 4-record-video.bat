@echo off
title DiplomaChain - record demo video
cd /d "%~dp0"
echo The app must be running (2-start-no-docker.bat windows open).
echo A Chrome window will open and play the demo by itself (~2 min). Do not touch it.
set PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
call npm install --no-save --no-fund --no-audit playwright@1.63.0
call npx playwright install ffmpeg
node demo\record-demo.js
if exist demo\video\DiplomaChain-Kosovo-demo.webm start "" demo\video
pause
