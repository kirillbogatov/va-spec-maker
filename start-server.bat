@echo off
cd /d "%~dp0"

rem Server mode: projects and users are stored in the data folder next to the app.
if not exist node_modules\.bin\tsx.cmd (
  echo Installing dependencies...
  call npm install
  if errorlevel 1 goto error
)

echo Building client for server mode...
call npm run build:server
if errorlevel 1 goto error

if "%PORT%"=="" set PORT=8080
echo Starting VA Spec Maker server at http://localhost:%PORT%
start "" /b cmd /c "timeout /t 4 >nul & start http://localhost:%PORT%"
call npm run start:server
goto :eof

:error
echo Server start failed.
pause
