@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
title Smart Clinic - Launcher

echo ==============================
echo   Smart Clinic - starting the app
echo ==============================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing. Installing it now - please accept any Windows prompt...
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  echo.
  echo Node.js installed. CLOSE this window and double-click START.bat again.
  pause
  exit /b 0
)

if not exist package.json (
  echo ERROR: put START.bat and setup-db.js inside the project folder
  echo ^(the folder that contains package.json^), then run it again.
  pause
  exit /b 1
)

if not exist .env.local (
  set CLIP=
  for /f "usebackq delims=" %%i in (`powershell -NoProfile -Command "Get-Clipboard"`) do if not defined CLIP set CLIP=%%i
  set CLIP=!CLIP:"=!
  if /i "!CLIP:~0,8!"=="postgres" (
    >.env.local echo DATABASE_URL=!CLIP!
    echo Database link taken from your clipboard.
  ) else (
    echo Copy your Neon connection string ^(starts with postgresql://^) then paste it here.
    echo Tip: right-click inside this window to paste, then press Enter.
    echo.
    set /p DBURL=Connection string: 
    set DBURL=!DBURL:"=!
    >.env.local echo DATABASE_URL=!DBURL!
  )
)

if not exist node_modules (
  echo.
  echo [1/3] Installing packages - this can take a few minutes...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

if not exist .db_ready (
  echo.
  echo [2/3] Creating database tables...
  node setup-db.js
  if errorlevel 1 (
    pause
    exit /b 1
  )
  call npx drizzle-kit push --force
  if errorlevel 1 (
    echo Database setup failed. Check your connection string in .env.local
    echo Delete .env.local and run START.bat again to re-enter it.
    pause
    exit /b 1
  )
  echo done> .db_ready
)

echo.
echo [3/3] Starting the app. The browser will open in a few seconds.
echo Keep this window open while you use the app. Close it to stop.
echo.
start "" cmd /c "timeout /t 8 >nul & start http://localhost:3000"
call npm run dev
pause
