@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   TIKTOK LIVE ANALYTICS STUDIO — ONLINE MIEN PHI ($0)
echo   Cloudflare Tunnel HTTPS -> Next.js (:3000) -> FastAPI (:8000)
echo   Giu cua so nay mo trong khi chia se web cho team!
echo ============================================================
echo.

REM Kiem tra neu port 8000 chua chay thi tu mo Backend
netstat -ano | findstr ":8000 " | findstr "LISTENING" >nul
if errorlevel 1 (
    start "TikTok Backend API (:8000)" cmd /k "cd /d "%~dp0" && .\.venv\Scripts\python.exe -m uvicorn web_app:app --host 127.0.0.1 --port 8000"
    timeout /t 2 /nobreak >nul
)

REM Kiem tra neu port 3000 chua chay thi tu mo Frontend Next.js
netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul
if errorlevel 1 (
    start "TikTok Next.js Web (:3000)" cmd /k "cd /d "%~dp0frontend" && npm run start -- -H 127.0.0.1 -p 3000"
    timeout /t 3 /nobreak >nul
)

echo Dang tao link HTTPS cong khai mien phi qua Cloudflare Tunnel...
echo Copy dong link https://....trycloudflare.com ben duoi de gui cho team!
echo.
set "CF_EXE=cloudflared"
where cloudflared >nul 2>&1 || (
    if exist "C:\Program Files (x86)\cloudflared\cloudflared.exe" set "CF_EXE=C:\Program Files (x86)\cloudflared\cloudflared.exe"
    if exist "C:\Program Files\cloudflared\cloudflared.exe" set "CF_EXE=C:\Program Files\cloudflared\cloudflared.exe"
)
"%CF_EXE%" tunnel --url http://127.0.0.1:3000
pause
