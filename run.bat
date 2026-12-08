@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   TIKTOK LIVE CRAWLER - Loc User Nuoc Ngoai Cap 21-27
echo   Copy link live tren Chrome la tool tu bat va ket noi!
echo   Nhan Ctrl+C de dung va luu file Excel/CSV/Markdown.
echo ============================================================
echo.
.\.venv\Scripts\python.exe main.py check-live --file idols.txt --crawl --watch-clipboard --auto-pk --max-rooms 5
echo.
pause
