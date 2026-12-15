@echo off
cd /d "%~dp0..\backend"
if not exist .env (
    copy .env.example .env >nul
    echo Created backend\.env - open it, put your PostgreSQL passwords in, then run this again.
    notepad .env
    pause
    exit /b
)
if not exist venv (
    python -m venv venv
)
venv\Scripts\python -m pip install -r requirements.txt
venv\Scripts\python scripts\setup_database.py
cd /d "%~dp0..\frontend"
call npm install
call npm run build
echo.
echo Setup finished. Run scripts\start.bat to open QueryMind AI.
pause
