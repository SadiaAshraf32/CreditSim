@echo off
title CreditSim
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js install nahi hai. Pehle https://nodejs.org se LTS version install karo, phir ye file dobara chalao.
  pause
  exit /b
)
if not exist server\node_modules (
  echo Backend install ho raha hai, thora intezar karo...
  pushd server & call npm install & popd
)
if not exist client\node_modules (
  echo Frontend install ho raha hai, thora intezar karo...
  pushd client & call npm install & popd
)
if not exist server\.env (
  copy server\.env.example server\.env >nul
  powershell -NoProfile -Command "$k=-join((48..57)+(97..122)|Get-Random -Count 40|%%{[char]$_}); (Get-Content server\.env) -replace '^JWT_SECRET=.*','JWT_SECRET='+$k | Set-Content server\.env"
)
start "CreditSim Backend" cmd /k "cd /d %~dp0server && npm start"
start "CreditSim Frontend" cmd /k "cd /d %~dp0client && npm run dev"
timeout /t 8 >nul
start http://localhost:5173
echo.
echo App chal gaya. Do chhoti black windows khuli hain, unhein band mat karna.
pause
