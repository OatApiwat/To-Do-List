@echo off
rem Double-click to build the images and start the whole stack (db + app + scheduled backup).
cd /d "%~dp0"
if not exist .env (
  copy .env.docker.example .env >nul
  echo Created .env from .env.docker.example - open it and set JWT_SECRET, then run this again.
  pause
  exit /b 1
)
docker compose up -d --build
if errorlevel 1 (echo Build/start failed. & pause & exit /b 1)
echo Open http://localhost:4000  (default login admin / admin)
pause
