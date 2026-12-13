@echo off
title DiplomaChain - install Docker Desktop and Node.js
echo Installing Node.js LTS and Docker Desktop with winget (official packages)...
echo Windows will ask for administrator permission: click Yes.
winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
winget install -e --id Docker.DockerDesktop --accept-source-agreements --accept-package-agreements
echo.
echo Done. If Docker asks you to restart Windows, restart, then open Docker Desktop once
echo and wait until it says "Engine running". Then double-click 2-start.bat
pause
