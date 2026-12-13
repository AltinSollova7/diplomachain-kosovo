@echo off
title Push DiplomaChain to GitHub
cd /d "%~dp0"
if not exist .git git init
git config user.name "Altin Sollova"
git config user.email "AltinSollova7@users.noreply.github.com"
git add -A
git commit -m "DiplomaChain Kosovo: verifiable diplomas on the Compellio Registry API"
git branch -M main
git remote remove origin 2>nul
git remote add origin https://github.com/AltinSollova7/diplomachain-kosovo.git
echo If a GitHub sign-in window opens, sign in with your account.
git push -u origin main
echo.
echo Done: https://github.com/AltinSollova7/diplomachain-kosovo
pause
