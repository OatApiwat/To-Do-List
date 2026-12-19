@echo off
rem Double-click to save the whole database to the backups folder.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\backup.ps1"
pause
