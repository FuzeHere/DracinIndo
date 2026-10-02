@echo off
title DracinIndo - Streaming Short Drama ^& Series
cd /d "%~dp0"
echo ===================================================
echo     Launching DracinIndo Web Application...
echo ===================================================
echo.
echo Starting Express Server ^& Vite Frontend...
echo Opening http://localhost:3000 in your browser...
echo.

:: Automatically open browser after 2 seconds
start "" powershell -NoProfile -Command "Start-Sleep -Seconds 2; Start-Process 'http://localhost:3000'"

:: Run dev server
npm run dev
