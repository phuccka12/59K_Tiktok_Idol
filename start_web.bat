@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   TIKTOK LIVE USER MANAGER (Web UI)
echo   Dang mo giao dien tai: http://127.0.0.1:8000
echo   Giu cua so nay mo trong khi su dung. Nhan Ctrl+C de tat.
echo ============================================================
start "" http://127.0.0.1:8000
.\.venv\Scripts\python.exe -m uvicorn web_app:app --host 127.0.0.1 --port 8000
pause
