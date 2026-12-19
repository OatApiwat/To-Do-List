@echo off
rem Double-click to add the machine survey visits under topic 5 of IoT DX Project (SMEs SIM).
rem It lists what will be added and asks before changing anything. The app must be running.
cd /d "%~dp0"
node scripts\add-machines.mjs %*
pause
