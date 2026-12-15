@echo off
rem Creates the public GitHub repository gregs-dev/sismobit and pushes the project.
cd /d "%~dp0"
title SismoBit - GitHub
if not exist .git (
  git init -q
  git branch -M main
)
git add -A
git commit -q -m "SismoBit: Solana market seismograph" 2>nul
git remote get-url origin >nul 2>&1
if errorlevel 1 (
  where gh >nul 2>&1
  if errorlevel 1 (
    echo Create an empty PUBLIC repository named sismobit at https://github.com/new
    echo without README or license, then press any key.
    start "" https://github.com/new
    pause >nul
    git remote add origin https://github.com/gregs-dev/sismobit.git
    git push -u origin main
  ) else (
    gh repo create gregs-dev/sismobit --public --source . --push --description "A seismograph for the Solana market. CoinGecko data, persistent homology, readings signed on Solana."
  )
) else (
  rem The cloud agent pushes readings every hour: take them first.
  git pull -q --rebase --autostash origin main
  git push -u origin main
)
echo.
echo Done: https://github.com/gregs-dev/sismobit
pause
