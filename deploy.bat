@echo off
rem Double-click to build and start/update the app under PM2.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy.ps1"
pause
