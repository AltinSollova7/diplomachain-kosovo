@echo off
title DiplomaChain Kosovo
cd /d "%~dp0"
echo [1/3] Starting Compellio Registry API + local chain (Docker)...
docker compose up -d
if errorlevel 1 (
  echo Docker is not running. Open Docker Desktop, wait for "Engine running", then run this again.
  pause & exit /b 1
)
echo [2/3] Installing app dependencies...
call npm install --no-fund --no-audit
echo [3/3] Starting DiplomaChain on http://localhost:3000
timeout /t 8 >nul
start "" http://localhost:3000/issuer
call npm start
pause
