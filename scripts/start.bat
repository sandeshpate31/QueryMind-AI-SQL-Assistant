@echo off
cd /d "%~dp0..\backend"
start "" cmd /c "timeout /t 4 >nul & start http://127.0.0.1:8000"
venv\Scripts\python -m uvicorn app.main:app --host 127.0.0.1 --port 8000
pause
