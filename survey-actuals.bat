@echo off
rem Double-click to mark the machine surveys under topic 5 as done on their planned dates (Actual = Plan).
rem Only surveys already past their plan date and not updated yet; it lists them and asks first.
cd /d "%~dp0"
node scripts\survey-actuals.mjs %*
pause
