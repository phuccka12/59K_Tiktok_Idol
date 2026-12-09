@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   TIKTOK LIVE ANALYTICS STUDIO (Next.js + FastAPI)
echo   Giao dien Next.js: http://localhost:3000
echo   Backend FastAPI  : http://127.0.0.1:8000
echo ============================================================
start "TikTok Backend API" cmd /k "cd /d "%~dp0" && .\.venv\Scripts\python.exe -m uvicorn web_app:app --host 127.0.0.1 --port 8000"
timeout /t 2 /nobreak >nul
start "" http://localhost:3000
cd /d "%~dp0frontend"
npm run dev
pause
