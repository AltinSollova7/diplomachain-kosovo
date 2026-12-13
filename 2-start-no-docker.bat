@echo off
title DiplomaChain Kosovo (no Docker)
cd /d "%~dp0"
echo ============================================================
echo  DiplomaChain Kosovo - start WITHOUT Docker
echo  Runs the real Compellio Registry API (DCAP.Web, from GitHub)
echo  + a local Anvil blockchain + the DiplomaChain app.
echo ============================================================

where dotnet >nul 2>&1
if errorlevel 1 (
  echo .NET SDK is missing. Install ".NET 8.0 SDK" from https://dotnet.microsoft.com/download/dotnet/8.0
  pause & exit /b 1
)
where node >nul 2>&1
if errorlevel 1 ( echo Node.js is missing. Install it from https://nodejs.org & pause & exit /b 1 )

if not exist tools mkdir tools
if not exist registry-data mkdir registry-data

echo [1/5] Getting the local blockchain (Anvil, Foundry)...
if not exist tools\anvil.exe (
  curl -L -o tools\foundry.zip https://github.com/foundry-rs/foundry/releases/download/stable/foundry_stable_win32_amd64.zip
  tar -xf tools\foundry.zip -C tools anvil.exe
)

echo [2/5] Getting the Compellio Registry API source (github.com/compellio/DCAP.Web)...
if not exist registry\DCAP.Web (
  git clone --depth 1 https://github.com/compellio/DCAP.Web registry\DCAP.Web
)

echo [3/5] Starting the local blockchain on :8545 ...
start "Blockchain (Anvil) - keep open" tools\anvil.exe --host 127.0.0.1 --port 8545 --chain-id 31337 --state registry-data\anvil.json
timeout /t 4 >nul

echo [4/5] Starting the Compellio Registry API on :8080 (first time builds, ~1-2 min)...
set ASPNETCORE_ENVIRONMENT=Development
set ASPNETCORE_URLS=http://localhost:8080
set DOTNET_ROLL_FORWARD=Major
set DCAP__PrivateKey=0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
set DCAP__BlockchainUrl=http://127.0.0.1:8545/
set DCAP__BlockchainId=31337
set DCAP__StoragePath=%~dp0registry-data\
set DCAP__UriPrefix=https://registry.example.com/
start "Compellio Registry API - keep open" cmd /k dotnet run --no-launch-profile --project registry\DCAP.Web\Compellio.DCAP.Web.csproj

:wait
timeout /t 5 >nul
curl -s -o nul http://localhost:8080/swagger/index.html
if errorlevel 1 ( echo    ...waiting for the Registry API & goto wait )
echo    Registry API is up: http://localhost:8080/swagger

echo [5/5] Starting DiplomaChain on http://localhost:3000 ...
call npm install --no-fund --no-audit
start "" http://localhost:3000/issuer
call npm start
pause
