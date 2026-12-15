@echo off
rem Moves the SismoBit agent to GitHub Actions: stores the keys as encrypted repository
rem secrets (never printed) and starts the first cloud reading. Run setup-github.bat first.
cd /d "%~dp0"
title SismoBit - cloud agent
where gh >nul 2>&1
if errorlevel 1 (
  echo GitHub CLI not found. Installing it...
  winget install --id GitHub.cli -e --accept-source-agreements --accept-package-agreements
  echo Close this window and run setup-cloud.bat again.
  pause
  exit /b
)
gh auth status >nul 2>&1
if errorlevel 1 gh auth login --web
set REPO=gregs-dev/sismobit
for /f "usebackq tokens=1,* delims==" %%a in (".env") do (
  if /i "%%a"=="COINGECKO_API_KEY" gh secret set COINGECKO_API_KEY --repo %REPO% --body "%%b"
  if /i "%%a"=="SOLANA_RPC_URL" gh secret set SOLANA_RPC_URL --repo %REPO% --body "%%b"
)
gh secret set AGENT_KEYPAIR --repo %REPO% < .keys\agent.json
echo.
gh secret list --repo %REPO%
echo.
gh workflow run agent.yml --repo %REPO%
echo The first cloud reading has started: https://github.com/%REPO%/actions
echo From now on it runs every hour on its own. You can turn this computer off.
pause
