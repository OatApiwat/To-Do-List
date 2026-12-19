@echo off
rem Double-click (or drop a .dump file on it) to load a backup into this machine's database.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\restore.ps1" %1
pause
