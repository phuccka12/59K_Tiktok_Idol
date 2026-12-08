# TikTok Live User & Gifter Analytics Crawler (Lv.21–27)

Tool Python + Giao diện Web cục bộ (`FastAPI`) theo dõi livestream TikTok theo thời gian thực:
- Lọc profile **user nước ngoài, tài khoản công khai đã xác minh (`public_confirmed`), cấp độ 21–27** (tùy chỉnh được khoảng cấp).
- **Chế độ chạy nguyên ngày 24/7 xoay vòng bể idol** (tự bỏ qua phòng offline, tự nhảy sang phòng đang live kế tiếp, tự mở rộng qua PK & Co-host).
- **Theo dõi đập quà trực tiếp (`GiftEvent`) & Top Đóng Góp Phòng (`RoomUserSeqEvent`)** chống đếm trùng combo streak.
- **Chấm điểm Khách hàng tiềm năng (0–100đ)** theo kỳ Hôm nay / Hàng tuần / Hàng tháng, hồ sơ chi tiết từng Gifter, tự tách liên hệ công khai trong Bio (`IG / Telegram / Line / WeChat / Email`), đánh dấu đã nhắn tin & xuất **CSV / Excel `.xlsx` / JSON / Markdown** có gắn ngày giờ.

## Cài đặt

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

*(Tùy chọn: đăng ký API Key miễn phí tại https://www.eulerstream.com/pricing và điền vào `SIGN_API_KEY` trong `.env` để mở nhiều phòng live ổn định hơn).*

## Cách chạy nhanh

### 1. Giao diện Web quản lý (khuyên dùng)
Bấm đúp vào `start_web.bat` hoặc chạy:
```powershell
.\.venv\Scripts\python.exe -m uvicorn web_app:app --host 127.0.0.1 --port 8000
```
Sau đó mở trình duyệt tại `http://127.0.0.1:8000`.

### 2. Chạy dòng lệnh (CLI)
```powershell
# Chạy xoay vòng 24/7 từ idols.txt + tự bắt link Clipboard + tự mở rộng PK/Co-host:
.\.venv\Scripts\python.exe main.py crawl --file idols.txt --watch-clipboard --auto-pk --max-rooms 5

# Xem thống kê / hiển thị bảng cột / xuất lại file:
.\.venv\Scripts\python.exe main.py stats
.\.venv\Scripts\python.exe main.py show
.\.venv\Scripts\python.exe main.py export
```

## Chạy kiểm thử
```powershell
.\.venv\Scripts\python.exe -m pytest -v
```
