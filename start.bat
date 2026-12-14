@echo off
rem SismoBit: installs, starts the agent and opens the site. The first reading takes about two minutes.
cd /d "%~dp0"
title SismoBit
if not exist node_modules (
  echo Installing dependencies...
  call npm install
)
if not exist .env (
  copy .env.example .env >nul
  echo Created .env. Paste your CoinGecko key in it and run this file again.
  notepad .env
  pause
  exit /b
)
call npm run wallet
start "SismoBit agent" cmd /k npm run agent
start "" http://localhost:5173
call npm run dev
