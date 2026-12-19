@echo off
rem Double-click to save a backup to the backups folder right now (in addition to the scheduled ones).
cd /d "%~dp0"
docker compose run --rm backup once
pause
