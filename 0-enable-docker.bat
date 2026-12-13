@echo off
title Enable Virtual Machine Platform for Docker
net session >nul 2>&1
if errorlevel 1 (
  echo Asking for administrator permission... click Yes.
  powershell -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
echo Enabling Virtual Machine Platform and WSL...
dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart
dism.exe /online /enable-feature /featurename:Microsoft-Windows-Subsystem-Linux /all /norestart
echo.
echo ===============================================================
echo  DONE. Now RESTART the computer (Start - Power - Restart).
echo  After restart: open Docker Desktop, wait for "Engine running",
echo  then double-click 2-start.bat
echo ===============================================================
pause
