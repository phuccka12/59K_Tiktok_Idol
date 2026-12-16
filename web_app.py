from __future__ import annotations

import asyncio
import csv
import io
import json
import os
import re
import secrets
from collections import deque
from datetime import datetime
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
import httpx
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response, StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from pydantic import BaseModel

from src.auth import AuthError, AuthStorage
from src.crawler import CrawlConfig, TikTokLiveLevelCrawler
from src.discoverer import DiscoveredLiveRoom, save_discovered_to_idols_file
from src.enricher import PublicProfileEnricher
from src.extractor import normalize_tiktok_username
from src.models import EXPORT_COLUMNS, UserProfile, utc_now_iso
from src.storage import ProfileStorage

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = BASE_DIR / "output"
IDOLS_FILE = BASE_DIR / "idols.txt"
ENV_FILE = BASE_DIR / ".env"
HTML_FILE = BASE_DIR / "web" / "index.html"
LOGIN_HTML_FILE = BASE_DIR / "web" / "login.html"
DEFAULT_DB = OUTPUT_DIR / "tiktok_users_lv21_27_foreign_strict.db"
AUTH_DB = OUTPUT_DIR / "auth.db"
SESSION_COOKIE = "tt_session"

app = FastAPI(title="TikTok Live Crawler Manager")

_cors_origins_env = os.getenv("FRONTEND_ORIGINS", "").strip()
_cors_origins = [
    o.strip()
    for o in (_cors_origins_env.split(",") if _cors_origins_env else [])
    if o.strip()
] or ["http://localhost:3000", "http://127.0.0.1:3000"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class CrawlStartRequest(BaseModel):
    links: str = ""
    min_level: int = 18
    max_level: int = 50
    region_mode: str = "foreign_strict"
    verified_public_only: bool = True
    auto_pk: bool = True
    watch_clipboard: bool = True
    continuous_rotate: bool = True
    room_max_minutes: int = 30
    max_rooms: int = 8
    sign_api_key: str = ""


class AddLinksRequest(BaseModel):
    links: str


class UpdateCrmRequest(BaseModel):
    contacted: Optional[bool] = None
    note: Optional[str] = None
    username: str = ""
    nickname: str = ""
    profile_url: str = ""


class OptimizeIdolsRequest(BaseModel):
    links: str = ""
    drop_zero: bool = False


class LoginRequest(BaseModel):
    username: str
    password: str


class RegisterRequest(BaseModel):
    username: str
    display_name: str = ""
    password: str
    note: str = ""


class ChangePasswordRequest(BaseModel):
    old_password: str
    new_password: str


class AdminCreateUserRequest(BaseModel):
    username: str
    display_name: str = ""
    password: str
    role: str = "viewer"
    status: str = "active"
    note: str = ""
    expires_at: str = ""
    max_sessions: int = 1


class AdminUpdateUserRequest(BaseModel):
    display_name: Optional[str] = None
    role: Optional[str] = None
    status: Optional[str] = None
    note: Optional[str] = None
    expires_at: Optional[str] = None
    max_sessions: Optional[int] = None
    new_password: Optional[str] = None


class AdminSettingsRequest(BaseModel):
    allow_self_register: bool


class GoogleSheetSyncRequest(BaseModel):
    webhook_url: str = ""
    dataset: str = "leads"  # 'leads' | 'users' | 'top_gifters'
    sheet_name: str = ""
    filters: dict = {}
    copy_only: bool = False


class CrawlerManager:
    def __init__(self) -> None:
        self.crawler: Optional[TikTokLiveLevelCrawler] = None
        self.task: Optional[asyncio.Task] = None
        self.logs: deque[str] = deque(maxlen=150)
        self.subscribers: set[asyncio.Queue[str]] = set()
        self.current_db_path: Path = DEFAULT_DB
        self.started_at: Optional[str] = None
        self.last_error: str = ""
        self.enrich_task: Optional[asyncio.Task] = None
        self.enrich_status: dict = {
            "running": False,
            "done": 0,
            "total": 0,
            "updated": 0,
            "found_public": 0,
            "found_contacts": 0,
            "last_error": "",
        }

    @property
    def is_running(self) -> bool:
        return self.task is not None and not self.task.done()

    def push_log(self, line: str) -> None:
        self.logs.append(line)

    def publish_event(self, event_type: str, payload: dict) -> None:
        if not self.subscribers:
            return
        frame = f"event: {event_type}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
        dead: list[asyncio.Queue[str]] = []
        for q in list(self.subscribers):
            try:
                if q.full():
                    try:
                        q.get_nowait()
                    except asyncio.QueueEmpty:
                        pass
                q.put_nowait(frame)
            except Exception:
                dead.append(q)
        for q in dead:
            self.subscribers.discard(q)

    def subscribe(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=250)
        self.subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[str]) -> None:
        self.subscribers.discard(q)

    def get_db_path(self) -> Path:
        if self.crawler is not None:
            return self.crawler.storage.db_path
        return self.current_db_path

    async def start(self, req: CrawlStartRequest) -> list[str]:
        if self.is_running:
            raise HTTPException(status_code=400, detail="Crawler đang chạy rồi. Hãy bấm Dừng trước khi chạy cấu hình mới.")

        if req.min_level > req.max_level:
            raise HTTPException(status_code=400, detail="Cấp tối thiểu không được lớn hơn cấp tối đa.")

        idols = _parse_links_blob(req.links)
        if not idols and not req.watch_clipboard:
            raise HTTPException(
                status_code=400,
                detail="Bạn cần dán ít nhất 1 link live idol (hoặc bật chế độ tự bắt Clipboard).",
            )

        if idols:
            save_discovered_to_idols_file(
                [DiscoveredLiveRoom(username=u) for u in idols],
                idols_file=IDOLS_FILE,
                replace=True,
            )

        api_key = req.sign_api_key.strip() or os.getenv("SIGN_API_KEY", "").strip()
        if req.sign_api_key.strip():
            _save_sign_api_key_to_env(req.sign_api_key.strip())
            os.environ["SIGN_API_KEY"] = req.sign_api_key.strip()

        config = CrawlConfig(
            idols=idols,
            min_level=req.min_level,
            max_level=req.max_level,
            output_dir=OUTPUT_DIR,
            db_name=DEFAULT_DB.name,
            sign_api_key=api_key or None,
            enrich_profile=True,
            auto_pk=req.auto_pk,
            max_rooms=max(1, min(req.max_rooms, 20)),
            region_mode=req.region_mode,
            public_only=req.verified_public_only,
            verified_public_only=req.verified_public_only,
            watch_clipboard=req.watch_clipboard,
            idols_file=IDOLS_FILE,
            continuous_rotate=req.continuous_rotate,
            room_max_minutes=max(5, min(req.room_max_minutes, 240)),
        )
        self.current_db_path = config.output_dir / config.db_name
        self.logs.clear()
        self.last_error = ""
        self.started_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        self.crawler = TikTokLiveLevelCrawler(
            config=config,
            log_sink=self.push_log,
            event_sink=self.publish_event,
        )
        self.push_log(
            f"[{datetime.now().strftime('%H:%M:%S')}] Bắt đầu phiên crawl {len(idols)} idol "
            f"(Lv.{req.min_level}–{req.max_level}, {req.region_mode}, công khai={req.verified_public_only})"
        )

        async def _runner() -> None:
            assert self.crawler is not None
            try:
                await self.crawler.run()
            except Exception as exc:
                self.last_error = f"{type(exc).__name__}: {exc}"
                self.push_log(f"[{datetime.now().strftime('%H:%M:%S')}] [LỖI] {self.last_error}")
            finally:
                self.push_log(f"[{datetime.now().strftime('%H:%M:%S')}] Phiên crawl đã dừng và lưu dữ liệu xong.")

        self.task = asyncio.create_task(_runner())
        return idols

    async def stop(self) -> None:
        if self.crawler is not None:
            self.crawler.request_stop()
        if self.task is not None and not self.task.done():
            try:
                await asyncio.wait_for(self.task, timeout=15.0)
            except asyncio.TimeoutError:
                self.task.cancel()

    def add_links(self, raw_links: str) -> list[str]:
        idols = _parse_links_blob(raw_links)
        if not idols:
            return []
        save_discovered_to_idols_file(
            [DiscoveredLiveRoom(username=u) for u in idols],
            idols_file=IDOLS_FILE,
            replace=False,
        )
        added_live: list[str] = []
        if self.is_running and self.crawler is not None:
            for u in idols:
                res = self.crawler.add_idol_live(u)
                if res:
                    added_live.append(res)
        return added_live or idols

    def start_gifter_enrichment(self, min_coins: int = 100, limit: int = 80) -> dict:
        if self.enrich_task is not None and not self.enrich_task.done():
            return dict(self.enrich_status)

        db_path = self.get_db_path()
        st = ProfileStorage(db_path)
        try:
            candidates = st.fetch_unenriched_top_gifters(min_coins=min_coins, limit=limit)
        finally:
            st.close()

        if not candidates:
            self.enrich_status = {
                "running": False,
                "done": 0,
                "total": 0,
                "updated": 0,
                "found_public": 0,
                "found_contacts": 0,
                "last_error": "",
            }
            return dict(self.enrich_status)

        self.enrich_status = {
            "running": True,
            "done": 0,
            "total": len(candidates),
            "updated": 0,
            "found_public": 0,
            "found_contacts": 0,
            "last_error": "",
        }
        self.push_log(
            f"[{datetime.now().strftime('%H:%M:%S')}] [QUÉT BIO ĐẠI GIA] Bắt đầu làm giàu hồ sơ cho "
            f"{len(candidates)} đại gia (≥ {min_coins:,} xu)..."
        )

        async def _run_batch() -> None:
            st_bg = ProfileStorage(db_path)
            try:
                async with PublicProfileEnricher(concurrency=2, delay_seconds=0.8) as enricher:
                    for item in candidates:
                        profile = UserProfile(
                            user_id=str(item["user_id"]),
                            username=str(item.get("username") or ""),
                            nickname=str(item.get("nickname") or ""),
                            profile_url=str(item.get("profile_url") or f"https://www.tiktok.com/@{item.get('username') or ''}"),
                            avatar_url=str(item.get("avatar_url") or ""),
                            gifter_level=item.get("gifter_level"),
                            idol_username="",
                        )
                        try:
                            ok = await enricher.enrich(profile)
                            if ok:
                                st_bg.upsert_gifter_profile(profile, updated_at=utc_now_iso())
                                self.enrich_status["updated"] += 1
                                if profile.privacy_status == "public_confirmed":
                                    self.enrich_status["found_public"] += 1
                                if profile.contact_in_bio:
                                    self.enrich_status["found_contacts"] += 1
                        except Exception as exc:
                            self.enrich_status["last_error"] = f"{type(exc).__name__}: {exc}"
                        finally:
                            self.enrich_status["done"] += 1
            finally:
                st_bg.close()
                self.enrich_status["running"] = False
                self.push_log(
                    f"[{datetime.now().strftime('%H:%M:%S')}] [QUÉT BIO ĐẠI GIA] Hoàn tất "
                    f"{self.enrich_status['updated']}/{self.enrich_status['total']} hồ sơ "
                    f"(Công khai: {self.enrich_status['found_public']}, Có Bio liên hệ: {self.enrich_status['found_contacts']})."
                )

        self.enrich_task = asyncio.create_task(_run_batch())
        return dict(self.enrich_status)


manager = CrawlerManager()


def _parse_links_blob(blob: str) -> list[str]:
    """Đọc mọi link / @username người dùng dán vào (tự sửa lỗi gõ như 'lhttps://')."""
    if not blob:
        return []
    idols: list[str] = []
    seen: set[str] = set()
    for line in blob.splitlines():
        cleaned = line.split("#", 1)[0].strip()
        if not cleaned:
            continue
        # Sửa lỗi gõ dư ký tự trước https:// (VD: lhttps://...)
        m_http = re.search(r"https?://\S+", cleaned)
        if m_http:
            cleaned = m_http.group(0)
        for token in re.split(r"[\s,;]+", cleaned):
            u = normalize_tiktok_username(token)
            if u and u.lower() not in seen:
                seen.add(u.lower())
                idols.append(u)
    return idols


def _save_env_var(var_name: str, value: str) -> None:
    lines: list[str] = []
    replaced = False
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith(f"{var_name}="):
                lines.append(f"{var_name}={value}")
                replaced = True
            else:
                lines.append(line)
    if not replaced:
        lines.append(f"{var_name}={value}")
    ENV_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")


def _save_sign_api_key_to_env(key: str) -> None:
    _save_env_var("SIGN_API_KEY", key)


def _open_auth_storage() -> AuthStorage:
    return AuthStorage(AUTH_DB)


def _bootstrap_admin_account() -> None:
    """Tạo tài khoản Admin mặc định nếu auth.db chưa có Admin nào."""
    auth_st = _open_auth_storage()
    try:
        if auth_st.has_any_admin():
            return
        admin_user = os.getenv("ADMIN_USERNAME", "admin").strip() or "admin"
        admin_pass = os.getenv("ADMIN_PASSWORD", "").strip()
        if not admin_pass:
            admin_pass = "Adm@" + secrets.token_urlsafe(8)
            _save_env_var("ADMIN_USERNAME", admin_user)
            _save_env_var("ADMIN_PASSWORD", admin_pass)
            os.environ["ADMIN_USERNAME"] = admin_user
            os.environ["ADMIN_PASSWORD"] = admin_pass
        auth_st.ensure_default_admin(admin_user, admin_pass)
    finally:
        auth_st.close()


_bootstrap_admin_account()


_PUBLIC_PATHS = {
    "/",
    "/login",
    "/api/auth/config",
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/logout",
    "/api/auth/me",
}


def _get_client_ip(request: Request) -> str:
    cf_ip = request.headers.get("cf-connecting-ip", "").strip()
    if cf_ip:
        return cf_ip
    xff = request.headers.get("x-forwarded-for", "").strip()
    if xff:
        return xff.split(",")[0].strip()
    if request.client and request.client.host:
        return str(request.client.host)
    return "unknown"
_OPERATOR_PATHS = {
    "/api/start",
    "/api/stop",
    "/api/add-links",
    "/api/idols/optimize",
    "/api/enrich-gifters",
}


@app.middleware("http")
async def auth_middleware(request: Request, call_next):
    if request.method == "OPTIONS":
        return await call_next(request)
    token = request.cookies.get(SESSION_COOKIE)
    user = None
    if token:
        auth_st = _open_auth_storage()
        try:
            user = auth_st.get_session_user(token)
        finally:
            auth_st.close()
    request.state.user = user

    path = request.url.path
    if path in _PUBLIC_PATHS or not path.startswith("/api/"):
        return await call_next(request)

    if user is None:
        return JSONResponse({"detail": "Vui lòng đăng nhập để truy cập hệ thống."}, status_code=401)

    if path.startswith("/api/admin") and user["role"] != "admin":
        return JSONResponse({"detail": "Chỉ Admin mới có quyền quản lý tài khoản."}, status_code=403)

    if path in _OPERATOR_PATHS and user["role"] not in ("admin", "operator"):
        return JSONResponse(
            {"detail": "Tài khoản của bạn ở quyền Xem (Viewer) nên không thể bật/tắt Crawler hoặc chỉnh danh sách phòng."},
            status_code=403,
        )

    if request.method == "DELETE" and path.startswith("/api/users/") and user["role"] != "admin":
        return JSONResponse({"detail": "Chỉ Admin mới có quyền xóa dữ liệu user."}, status_code=403)

    return await call_next(request)


def _read_idols_file_text() -> str:
    if not IDOLS_FILE.exists():
        return ""
    urls: list[str] = []
    for line in IDOLS_FILE.read_text(encoding="utf-8").splitlines():
        cleaned = line.split("#", 1)[0].strip()
        if cleaned:
            urls.append(cleaned)
    return "\n".join(urls)


_refreshed_db_paths: set[str] = set()


def _open_storage() -> ProfileStorage:
    db_path = manager.get_db_path()
    st = ProfileStorage(db_path)
    key = str(db_path.resolve())
    if key not in _refreshed_db_paths:
        st.refresh_bio_contacts()
        st.sync_user_gift_totals()
        st.reassess_all_records()
        _refreshed_db_paths.add(key)
    return st


@app.get("/", response_class=HTMLResponse)
async def index(request: Request) -> HTMLResponse:
    if request.state.user is None:
        if not LOGIN_HTML_FILE.exists():
            raise HTTPException(status_code=500, detail="Không tìm thấy file web/login.html")
        return HTMLResponse(LOGIN_HTML_FILE.read_text(encoding="utf-8"))
    if not HTML_FILE.exists():
        raise HTTPException(status_code=500, detail="Không tìm thấy file web/index.html")
    return HTMLResponse(HTML_FILE.read_text(encoding="utf-8"))


@app.get("/login")
async def login_page(request: Request):
    if request.state.user is not None:
        return RedirectResponse(url="/", status_code=302)
    if not LOGIN_HTML_FILE.exists():
        raise HTTPException(status_code=500, detail="Không tìm thấy file web/login.html")
    return HTMLResponse(LOGIN_HTML_FILE.read_text(encoding="utf-8"))


@app.get("/api/auth/config")
async def api_auth_config() -> dict:
    auth_st = _open_auth_storage()
    try:
        allow_reg = auth_st.is_self_register_allowed()
    finally:
        auth_st.close()
    return {"allow_self_register": allow_reg}


@app.get("/api/auth/me")
async def api_auth_me(request: Request) -> dict:
    user = request.state.user
    if not user:
        return {"authenticated": False, "user": None}
    pending = 0
    if user["role"] == "admin":
        auth_st = _open_auth_storage()
        try:
            pending = auth_st.count_pending()
        finally:
            auth_st.close()
    return {"authenticated": True, "user": user, "pending_accounts": pending}


@app.post("/api/auth/login")
async def api_auth_login(req: LoginRequest, request: Request) -> JSONResponse:
    auth_st = _open_auth_storage()
    try:
        token, user = auth_st.authenticate(
            req.username,
            req.password,
            ip_address=_get_client_ip(request),
            user_agent=request.headers.get("user-agent", ""),
        )
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
    finally:
        auth_st.close()

    resp = JSONResponse({"ok": True, "user": user})
    is_https = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
    resp.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        httponly=True,
        samesite="lax",
        secure=is_https,
        max_age=7 * 24 * 3600,
        path="/",
    )
    return resp


@app.post("/api/auth/register")
async def api_auth_register(req: RegisterRequest, request: Request) -> dict:
    auth_st = _open_auth_storage()
    try:
        account = auth_st.register_user(
            username=req.username,
            display_name=req.display_name,
            password=req.password,
            note=req.note,
            ip_address=_get_client_ip(request),
        )
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
    finally:
        auth_st.close()
    return {
        "ok": True,
        "account": account,
        "message": "Đã gửi yêu cầu đăng ký! Vui lòng chờ Admin phê duyệt để đăng nhập.",
    }


@app.post("/api/auth/logout")
async def api_auth_logout(request: Request) -> JSONResponse:
    token = request.cookies.get(SESSION_COOKIE)
    actor = request.state.user["username"] if request.state.user else ""
    if token:
        auth_st = _open_auth_storage()
        try:
            auth_st.logout(token, actor=actor, ip_address=_get_client_ip(request))
        finally:
            auth_st.close()
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(key=SESSION_COOKIE, path="/")
    return resp


@app.post("/api/auth/change-password")
async def api_change_password(req: ChangePasswordRequest, request: Request) -> dict:
    user = request.state.user
    auth_st = _open_auth_storage()
    try:
        auth_st.change_own_password(
            user["id"],
            req.old_password,
            req.new_password,
            ip_address=_get_client_ip(request),
        )
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
    finally:
        auth_st.close()
    return {"ok": True, "message": "Đã đổi mật khẩu thành công!"}


@app.get("/api/admin/users")
async def api_admin_list_users() -> dict:
    auth_st = _open_auth_storage()
    try:
        accounts = auth_st.list_accounts()
        pending = auth_st.count_pending()
        allow_reg = auth_st.is_self_register_allowed()
    finally:
        auth_st.close()
    return {
        "total": len(accounts),
        "pending": pending,
        "allow_self_register": allow_reg,
        "accounts": accounts,
    }


@app.post("/api/admin/users")
async def api_admin_create_user(req: AdminCreateUserRequest, request: Request) -> dict:
    admin_user = request.state.user
    auth_st = _open_auth_storage()
    try:
        acc = auth_st.admin_create_user(
            username=req.username,
            display_name=req.display_name,
            password=req.password,
            role=req.role,
            status=req.status,
            note=req.note,
            expires_at=req.expires_at,
            max_sessions=req.max_sessions,
            actor=admin_user["username"],
            ip_address=_get_client_ip(request),
        )
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
    finally:
        auth_st.close()
    return {"ok": True, "account": acc}


@app.patch("/api/admin/users/{account_id}")
async def api_admin_update_user(account_id: int, req: AdminUpdateUserRequest, request: Request) -> dict:
    admin_user = request.state.user
    auth_st = _open_auth_storage()
    try:
        acc = auth_st.admin_update_user(
            account_id=account_id,
            acting_admin_id=admin_user["id"],
            acting_admin_username=admin_user["username"],
            role=req.role,
            status=req.status,
            display_name=req.display_name,
            note=req.note,
            expires_at=req.expires_at,
            max_sessions=req.max_sessions,
            new_password=req.new_password,
            ip_address=_get_client_ip(request),
        )
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
    finally:
        auth_st.close()
    return {"ok": True, "account": acc}


@app.post("/api/admin/users/{account_id}/revoke-sessions")
async def api_admin_revoke_sessions(account_id: int, request: Request) -> dict:
    admin_user = request.state.user
    auth_st = _open_auth_storage()
    try:
        kicked = auth_st.revoke_user_sessions(
            account_id=account_id,
            actor=admin_user["username"],
            ip_address=_get_client_ip(request),
        )
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
    finally:
        auth_st.close()
    return {"ok": True, "kicked_sessions": kicked}


@app.delete("/api/admin/users/{account_id}")
async def api_admin_delete_user(account_id: int, request: Request) -> dict:
    admin_user = request.state.user
    auth_st = _open_auth_storage()
    try:
        auth_st.admin_delete_user(
            account_id=account_id,
            acting_admin_id=admin_user["id"],
            acting_admin_username=admin_user["username"],
            ip_address=_get_client_ip(request),
        )
    except AuthError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)
    finally:
        auth_st.close()
    return {"ok": True}


@app.patch("/api/admin/settings")
async def api_admin_update_settings(req: AdminSettingsRequest, request: Request) -> dict:
    admin_user = request.state.user
    auth_st = _open_auth_storage()
    try:
        allowed = auth_st.set_self_register_allowed(
            req.allow_self_register,
            actor=admin_user["username"],
            ip_address=_get_client_ip(request),
        )
    finally:
        auth_st.close()
    return {"ok": True, "allow_self_register": allowed}


@app.get("/api/admin/auth-logs")
async def api_admin_auth_logs(limit: int = Query(default=100, ge=1, le=300)) -> dict:
    auth_st = _open_auth_storage()
    try:
        logs = auth_st.fetch_auth_logs(limit=limit)
    finally:
        auth_st.close()
    return {"total": len(logs), "logs": logs}


@app.get("/api/stream")
async def stream_events(request: Request) -> StreamingResponse:
    """Server-Sent Events (SSE) đẩy sự kiện đập quà, match user và log tức thì xuống giao diện."""
    q = manager.subscribe()

    async def event_generator():
        try:
            yield "event: connected\ndata: {\"ok\": true}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    frame = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield frame
                except asyncio.TimeoutError:
                    yield ": ping\n\n"
        finally:
            manager.unsubscribe(q)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/state")
async def get_state(request: Request, include_logs: bool = Query(default=True)) -> dict:
    today_prefix = datetime.now().strftime("%Y-%m-%d")
    st = _open_storage()
    try:
        counts = st._conn.execute(
            """
            SELECT
                COUNT(*) AS db_total,
                SUM(CASE WHEN COALESCE(contacted, 0) = 1 THEN 1 ELSE 0 END) AS contacted_count,
                SUM(CASE WHEN first_seen_at LIKE ? THEN 1 ELSE 0 END) AS today_count,
                SUM(CASE WHEN COALESCE(contact_in_bio, '') != '' THEN 1 ELSE 0 END) AS has_contact_count
            FROM users
            """,
            (f"{today_prefix}%",),
        ).fetchone()
        gift_summary = st.get_gift_summary()
        crm_contacted_total = st.count_contacted_total()
    finally:
        st.close()

    current_user = request.state.user
    pending_accounts = 0
    if current_user and current_user.get("role") == "admin":
        auth_st = _open_auth_storage()
        try:
            pending_accounts = auth_st.count_pending()
        finally:
            auth_st.close()

    db_total = int(counts["db_total"] or 0)
    contacted_count = int(counts["contacted_count"] or 0)
    today_count = int(counts["today_count"] or 0)
    has_contact_count = int(counts["has_contact_count"] or 0)

    live_stats = {
        "total_events": manager.crawler.stats.total_events if manager.crawler else 0,
        "seen_users": len(manager.crawler.stats.seen_user_ids) if manager.crawler else 0,
        "matched_new": manager.crawler.stats.matched_new_count if manager.crawler else 0,
        "skipped_private": manager.crawler.stats.skipped_private_count if manager.crawler else 0,
        "skipped_vn": manager.crawler.stats.skipped_vietnamese_count if manager.crawler else 0,
        "db_total": db_total,
        "contacted_count": max(contacted_count, crm_contacted_total),
        "crm_contacted_total": crm_contacted_total,
        "uncontacted_count": max(0, db_total - contacted_count),
        "today_count": today_count,
        "has_contact_count": has_contact_count,
        "gift_drops": gift_summary["total_drops"],
        "unique_gifters": gift_summary["unique_gifters"],
        "total_gift_coins": gift_summary["total_coins"],
    }

    return {
        "running": manager.is_running,
        "started_at": manager.started_at,
        "active_idols": manager.crawler.active_idols if manager.crawler and manager.is_running else [],
        "pool_size": manager.crawler.pool_size if manager.crawler and manager.is_running else 0,
        "stats": live_stats,
        "logs": list(manager.logs) if include_logs else [],
        "idols_text": _read_idols_file_text(),
        "has_sign_key": bool(os.getenv("SIGN_API_KEY", "").strip()),
        "db_file": str(manager.get_db_path().name),
        "last_error": manager.last_error,
        "current_user": current_user,
        "pending_accounts": pending_accounts,
    }


@app.post("/api/start")
async def start_crawl(req: CrawlStartRequest, request: Request) -> dict:
    # Chỉ Admin mới được thay đổi SIGN_API_KEY lưu trong .env
    if request.state.user and request.state.user.get("role") != "admin":
        req.sign_api_key = ""
    idols = await manager.start(req)
    return {"ok": True, "idols": idols, "count": len(idols)}


@app.post("/api/add-links")
async def add_links(req: AddLinksRequest) -> dict:
    added = manager.add_links(req.links)
    return {"ok": True, "added": added, "count": len(added)}


@app.post("/api/stop")
async def stop_crawl() -> dict:
    await manager.stop()
    return {"ok": True}


_COUNTRY_GROUPS: dict[str, set[str]] = {
    "WESTERN": {"US", "EU", "EU/US", "US/EU", "GB", "UK", "FR", "DE", "CA", "AU", "IT", "NO", "NL", "ES", "SE", "PL", "LT", "CH", "BE", "AT", "IE", "NZ", "EN/GLOBAL"},
    "EAST_ASIA": {"JP", "KR", "CN", "TW", "CN/TW", "HK"},
    "SEA": {"TH", "ID", "MY", "PH", "SG", "KH", "LA", "MM"},
    "MIDDLE_EAST": {"ME/AR", "SA", "AE", "QA", "KW", "OM", "EG", "TR", "MA", "YE", "IL", "IQ", "JO", "LB", "BH"},
    "LATAM": {"ES/LATAM", "BR", "BR/PT", "MX", "CL", "CO", "AR", "PE", "HN", "SV", "GT", "PR", "VE", "EC", "DO"},
    "RU_CIS": {"RU/UA", "RU", "UA", "KZ", "BY", "UZ"},
}


def _matches_country_filter(detected: str, country_filter: str) -> bool:
    cf = (country_filter or "").strip().upper()
    if not cf or cf == "ALL":
        return True
    val = (detected or "").strip().upper()
    if not val:
        return False
    if cf in _COUNTRY_GROUPS:
        group = _COUNTRY_GROUPS[cf]
        if val in group:
            return True
        return any(part in group for part in val.split("/"))
    if val == cf:
        return True
    return cf in val.split("/")


def _filter_by_country(rows: list[dict], country: str) -> list[dict]:
    if not country or country.strip().lower() == "all":
        return rows
    return [r for r in rows if _matches_country_filter(str(r.get("detected_country") or ""), country)]


def _query_filtered_users(
    search: str = "",
    contacted: str = "all",
    has_contact: bool = False,
    only_today: bool = False,
    period: str = "all",
    date_from: str = "",
    date_to: str = "",
    min_level: Optional[int] = None,
    max_level: Optional[int] = None,
    country: str = "",
    gender: str = "all",
    min_coins: int = 0,
    sort_by: str = "newest",
    limit: Optional[int] = None,
    offset: int = 0,
) -> list[dict]:
    contacted_bool: Optional[bool] = None
    if contacted == "yes":
        contacted_bool = True
    elif contacted == "no":
        contacted_bool = False

    date_prefix = datetime.now().strftime("%Y-%m-%d") if only_today else None
    st = _open_storage()
    try:
        rows = st.fetch_users(
            min_level=min_level,
            max_level=max_level,
            contacted=contacted_bool,
            has_contact=has_contact,
            date_prefix=date_prefix,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
            search=search or None,
            country=country or None,
            gender=gender or None,
            min_coins=min_coins,
            sort_by=sort_by,
            limit=limit,
            offset=offset,
        )
    finally:
        st.close()
    return rows


@app.get("/api/countries")
async def list_detected_countries() -> dict:
    st = _open_storage()
    counts: dict[str, int] = {}
    try:
        for table in ("users", "gifts", "gifter_profiles"):
            for r in st._conn.execute(
                f"SELECT detected_country, COUNT(*) AS c FROM {table} WHERE COALESCE(detected_country, '') != '' GROUP BY detected_country"
            ).fetchall():
                code = str(r["detected_country"]).strip()
                if code:
                    counts[code] = counts.get(code, 0) + int(r["c"])
    finally:
        st.close()
    items = [{"code": k, "count": v} for k, v in sorted(counts.items(), key=lambda x: -x[1])]
    return {"countries": items}


@app.get("/api/users")
async def list_users(
    search: str = Query(default=""),
    contacted: str = Query(default="all"),
    has_contact: bool = Query(default=False),
    only_today: bool = Query(default=False),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
    country: str = Query(default=""),
    gender: str = Query(default="all"),
    min_coins: int = Query(default=0),
    sort_by: str = Query(default="newest"),
    limit: int = Query(default=200),
    offset: int = Query(default=0),
) -> dict:
    rows = _query_filtered_users(
        search=search,
        contacted=contacted,
        has_contact=has_contact,
        only_today=only_today,
        period=period,
        date_from=date_from,
        date_to=date_to,
        min_level=min_level,
        max_level=max_level,
        country=country,
        gender=gender,
        min_coins=min_coins,
        sort_by=sort_by,
        limit=limit if limit > 0 else None,
        offset=offset,
    )
    return {"total": len(rows), "users": rows}


@app.patch("/api/users/{user_id}")
async def update_user_crm(user_id: str, req: UpdateCrmRequest, request: Request) -> dict:
    actor = request.state.user["username"] if request.state.user else "admin"
    st = _open_storage()
    try:
        ok = st.update_crm(
            user_id=user_id,
            contacted=req.contacted,
            note=req.note,
            actor=actor,
            username=req.username,
            nickname=req.nickname,
            profile_url=req.profile_url,
        )
    finally:
        st.close()
    if not ok:
        raise HTTPException(status_code=400, detail="Không có thông tin cần cập nhật.")
    return {"ok": True, "actor": actor}


@app.get("/api/crm/contacted")
async def list_contacted_users(
    search: str = Query(default=""),
    contacted_by: str = Query(default="all"),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    limit: int = Query(default=300),
) -> dict:
    st = _open_storage()
    try:
        rows = st.fetch_contacted_history(
            search=search,
            contacted_by=contacted_by,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
            limit=limit,
        )
        senders = [
            str(r["contacted_by"])
            for r in st._conn.execute(
                "SELECT DISTINCT contacted_by FROM crm_contacts WHERE contacted = 1 AND COALESCE(contacted_by, '') != '' ORDER BY contacted_by"
            ).fetchall()
        ]
    finally:
        st.close()
    return {"total": len(rows), "senders": senders, "items": rows}


@app.get("/api/export/contacted-csv")
async def export_contacted_csv(
    search: str = Query(default=""),
    contacted_by: str = Query(default="all"),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
) -> Response:
    st = _open_storage()
    try:
        rows = st.fetch_contacted_history(
            search=search,
            contacted_by=contacted_by,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
            limit=500,
        )
    finally:
        st.close()
    cols = [
        "contacted_at", "contacted_by", "user_id", "username", "nickname",
        "gifter_level", "detected_country", "total_coins", "est_usd",
        "contact_in_bio", "note", "idols", "profile_url",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    ts = datetime.now().strftime("%Y-%m-%d_%Hh%M")
    return Response(
        content=("\ufeff" + buf.getvalue()).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="contacted_users_{ts}.csv"'},
    )


@app.delete("/api/users/{user_id}")
async def delete_user(user_id: str) -> dict:
    st = _open_storage()
    try:
        st.delete_user(user_id)
    finally:
        st.close()
    if manager.crawler:
        manager.crawler._saved_user_ids.discard(user_id)
    return {"ok": True}


@app.get("/api/gifts/top")
async def get_top_gifters(
    limit: int = Query(default=100),
    idol: str = Query(default=""),
    min_coins: int = Query(default=0),
    region_mode: str = Query(default="all"),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    country: str = Query(default=""),
    gender: str = Query(default="all"),
    only_uncontacted: bool = Query(default=False),
    min_idols: int = Query(default=0),
) -> dict:
    st = _open_storage()
    try:
        rows = st.fetch_top_gifters(
            limit=limit,
            idol_username=idol or None,
            min_coins=min_coins,
            region_mode=region_mode,
            min_level=min_level,
            max_level=max_level,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
            country=country or None,
            gender=gender or None,
            only_uncontacted=only_uncontacted,
            min_idols=min_idols,
        )
    finally:
        st.close()
    return {"total": len(rows), "gifters": rows}


@app.get("/api/gifts/recent")
async def get_recent_gifts(
    limit: int = Query(default=100),
    idol: str = Query(default=""),
    min_coins: int = Query(default=0),
    region_mode: str = Query(default="all"),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    country: str = Query(default=""),
    gender: str = Query(default="all"),
) -> dict:
    st = _open_storage()
    try:
        rows = st.fetch_recent_gifts(
            limit=limit,
            idol_username=idol or None,
            min_coins=min_coins,
            region_mode=region_mode,
            min_level=min_level,
            max_level=max_level,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
            country=country or None,
            gender=gender or None,
        )
    finally:
        st.close()
    return {"total": len(rows), "gifts": rows}


@app.get("/api/export/top-gifters-csv")
async def export_top_gifters_csv(
    idol: str = Query(default=""),
    min_coins: int = Query(default=0),
    region_mode: str = Query(default="all"),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    country: str = Query(default=""),
) -> Response:
    st = _open_storage()
    try:
        rows = st.fetch_top_gifters(
            limit=500,
            idol_username=idol or None,
            min_coins=min_coins,
            region_mode=region_mode,
            min_level=min_level,
            max_level=max_level,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
        )
    finally:
        st.close()
    rows = _filter_by_country(rows, country)
    cols = [
        "user_id", "username", "nickname", "gifter_level", "total_coins", "est_usd",
        "total_gifts", "active_days", "drop_events", "biggest_gift", "gifts_summary",
        "nationality_status", "detected_country", "idols", "profile_url", "last_gift_at",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    ts = datetime.now().strftime("%Y-%m-%d_%Hh%M")
    return Response(
        content=("\ufeff" + buf.getvalue()).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="top_gifters_{ts}.csv"'},
    )


@app.get("/api/export/gifts-csv")
async def export_recent_gifts_csv(
    idol: str = Query(default=""),
    min_coins: int = Query(default=0),
    region_mode: str = Query(default="all"),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    country: str = Query(default=""),
) -> Response:
    st = _open_storage()
    try:
        rows = st.fetch_recent_gifts(
            limit=1000,
            idol_username=idol or None,
            min_coins=min_coins,
            region_mode=region_mode,
            min_level=min_level,
            max_level=max_level,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
        )
    finally:
        st.close()
    rows = _filter_by_country(rows, country)
    cols = [
        "sent_at", "idol_username", "user_id", "username", "nickname", "gifter_level",
        "gift_name", "repeat_count", "unit_coins", "total_coins", "est_usd",
        "nationality_status", "detected_country", "profile_url",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    ts = datetime.now().strftime("%Y-%m-%d_%Hh%M")
    return Response(
        content=("\ufeff" + buf.getvalue()).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="live_gifts_{ts}.csv"'},
    )


class WhaleInsightSaveRequest(BaseModel):
    persona_tag: str = ""
    vibe_summary: str = ""
    best_approach: str = ""
    recommended_pronoun: str = "auto"
    recommended_tone: str = "warm"
    golden_timing: str = ""
    opening_hook: str = ""
    opening_hook_vi: str = ""
    reply_lang: str = "en"
    provider: str = "chattrans-ai"


_COUNTRY_HOOK_TEMPLATES: dict[str, tuple[str, str, str]] = {
    "TH": (
        "th",
        "สวัสดีค่ะ {name} ✨ เห็นเอเนอร์จี้ดีๆ ในไลฟ์ @{idol} แล้วประทับใจมากเลย ยินดีที่ได้รู้จักนะคะ 😊",
        "Chào {name} ✨ Thấy năng lượng tuyệt vời của bạn trong live @{idol} ấn tượng quá, rất vui được làm quen nha 😊",
    ),
    "ID": (
        "id",
        "Halo {name}! ✨ Seru banget lihat energi positif kamu di live @{idol} tadi, salam kenal ya 😊",
        "Chào {name}! ✨ Vui ghê khi thấy năng lượng tích cực của bạn bên live @{idol}, rất vui được làm quen nha 😊",
    ),
    "KR": (
        "ko",
        "안녕하세요 {name}님 ✨ @{idol} 라이브에서 좋은 에너지 남겨주셔서 인상 깊었어요! 반가워요 😊",
        "Chào {name} ✨ Ấn tượng với năng lượng tích cực bạn mang đến live @{idol} lắm! Rất vui được làm quen 😊",
    ),
    "JP": (
        "ja",
        "こんにちは {name}さん ✨ @{idol} の配信での素敵な応援エネルギーが印象的でした！よろしくお願いします 😊",
        "Chào {name} ✨ Năng lượng ủng hộ tuyệt vời của bạn trong live @{idol} ấn tượng lắm! Rất vui được kết nối 😊",
    ),
    "CN": (
        "zh-CN",
        "你好 {name} ✨ 刚刚在 @{idol} 直播间看到你的超棒氛围感，很高兴认识你呀 😊",
        "Chào {name} ✨ Vừa thấy không khí tuyệt vời bạn mang tới phòng live @{idol}, rất vui được làm quen nha 😊",
    ),
    "TW": (
        "zh-CN",
        "嗨 {name} ✨ 在 @{idol} 直播間看到你帶來的超棒氣氛，很開心認識你喔 😊",
        "Chào {name} ✨ Thấy không khí tuyệt vời bạn mang tới phòng live @{idol}, rất vui được làm quen nha 😊",
    ),
    "ES/LATAM": (
        "es",
        "¡Hola {name}! ✨ Qué buena vibra trajiste al live de @{idol}, un gusto saludarte 😊",
        "Chào {name}! ✨ Năng lượng bạn mang vào live @{idol} đỉnh quá, rất vui được chào làm quen 😊",
    ),
    "BR": (
        "pt",
        "Oi {name}! ✨ Que energia incrível você trouxe na live de @{idol}, prazer em te conhecer 😊",
        "Chào {name}! ✨ Năng lượng bạn mang vào live @{idol} tuyệt quá, rất vui được làm quen 😊",
    ),
    "ME/AR": (
        "ar",
        "أهلاً {name} ✨ حضورك وطاقتك الجميلة في بث @{idol} كانت مميزة جداً، تشرفنا بمعرفتك 😊",
        "Chào {name} ✨ Sự hiện diện và năng lượng tuyệt vời của bạn ở live @{idol} rất ấn tượng, hân hạnh làm quen 😊",
    ),
    "RU/UA": (
        "ru",
        "Привет, {name}! ✨ Очень крутая атмосфера от тебя на стриме @{idol}, приятно познакомиться 😊",
        "Chào {name}! ✨ Không khí bạn mang tới live @{idol} tuyệt lắm, rất vui được làm quen 😊",
    ),
}


def _resolve_country_hook_lang(cc: str) -> tuple[str, str, str]:
    up = (cc or "").strip().upper()
    if up in _COUNTRY_HOOK_TEMPLATES:
        return _COUNTRY_HOOK_TEMPLATES[up]
    if up in {"ES", "MX", "CO", "AR", "CL", "PE"}:
        return _COUNTRY_HOOK_TEMPLATES["ES/LATAM"]
    if up in {"BR/PT", "PT"}:
        return _COUNTRY_HOOK_TEMPLATES["BR"]
    if up in {"SA", "AE", "QA", "KW", "EG"}:
        return _COUNTRY_HOOK_TEMPLATES["ME/AR"]
    if up in {"CN/TW", "HK"}:
        return _COUNTRY_HOOK_TEMPLATES["TW"]
    if up in {"RU", "UA", "KZ"}:
        return _COUNTRY_HOOK_TEMPLATES["RU/UA"]
    return (
        "en",
        "Hey {name}! ✨ Loved the awesome energy you brought to @{idol}'s LIVE — great vibes! Nice to meet you 😊",
        "Chào {name}! ✨ Thích năng lượng tuyệt vời bạn mang tới buổi LIVE của @{idol} ghê — rất vui được làm quen nha 😊",
    )


def _build_behavioral_whale_insight(detail: dict) -> dict:
    total_coins = int(detail.get("total_coins") or 0)
    total_drops = max(1, int(detail.get("total_drops") or 1))
    total_gifts = max(1, int(detail.get("total_gifts") or 1))
    avg_drop = total_coins / total_drops
    combo_ratio = total_gifts / total_drops
    lv = int(detail.get("gifter_level") or 0)
    by_idol = detail.get("by_idol") or []
    by_gift = detail.get("by_gift") or []
    peak_hours = detail.get("peak_hours") or []
    active_days = int(detail.get("active_days") or 1)
    followers = detail.get("follower_count")
    gender = (detail.get("gender") or "unknown").lower()
    cc = (detail.get("detected_country") or "").strip().upper()
    bio = (detail.get("bio") or "").strip()
    contact_in_bio = (detail.get("contact_in_bio") or "").strip()

    # 1. Archetype tag
    if total_coins >= 20000 or lv >= 38 or avg_drop >= 1500:
        tier_tag = "🐋 Siêu Cá Voi VIP"
    elif total_coins >= 3500 or lv >= 28 or avg_drop >= 400:
        tier_tag = "🦈 Cá Mập Chịu Chi"
    else:
        tier_tag = "💎 Supporter Tiềm Năng"

    if avg_drop >= 500:
        style_tag = "Đập Quà Lớn Dứt Khoát"
    elif combo_ratio >= 8:
        style_tag = "Spam Combo Nhiệt Huyết"
    elif len(by_idol) >= 3:
        style_tag = "Dạo Nhiều Phòng Nhảy"
    else:
        style_tag = "Trung Thành Đúng Gu"

    first_hh = -1
    if peak_hours:
        m_hh = re.match(r"^(\d{1,2})h", str(peak_hours[0]))
        if m_hh:
            first_hh = int(m_hh.group(1))
    time_tag = ""
    if 0 <= first_hh <= 4 or first_hh >= 22:
        time_tag = " · Cú Đêm"
    elif 5 <= first_hh <= 11:
        time_tag = " · Khung Sáng"
    persona_tag = f"{tier_tag} · {style_tag}{time_tag}"

    # 2. Vibe summary
    top_idols = [f"@{x['idol_username']}" for x in by_idol[:3] if x.get("idol_username")]
    top_gifts = [f"{g['gift_name']} (×{g['total_qty']})" for g in by_gift[:2] if g.get("gift_name")]
    idol_phrase = (
        f"hay ghé {len(by_idol)} phòng (nổi bật: {', '.join(top_idols)})"
        if top_idols
        else "đang theo dõi các phòng LIVE quốc tế"
    )
    gift_phrase = f", chuộng tặng {', '.join(top_gifts)}" if top_gifts else ""
    lowkey_phrase = ""
    if followers is not None and followers < 1500:
        lowkey_phrase = " Tài khoản kín tiếng (follower thấp, không phải idol) nên tỷ lệ đọc và rep tin nhắn làm quen rất cao."
    elif followers is not None and followers >= 10000:
        lowkey_phrase = " Tài khoản có lượng theo dõi lớn, thích giao lưu ngang tầm và ấn tượng với lời chào tinh tế."
    if bio:
        lowkey_phrase += f' Bio thể hiện cá tính: "{bio[:90]}".'
    vibe_summary = (
        f"Khách {cc or 'quốc tế'} (Lv.{lv or '?'}) {idol_phrase}{gift_phrase}, "
        f"trung bình ~{int(round(avg_drop)):,} xu/lượt thả.{lowkey_phrase}"
    ).strip()

    # 3. Best approach & pronoun
    if gender == "male":
        rec_pronoun = "em-anh"
        rec_tone = "warm"
        pronoun_label = "Em – Anh (ngọt ngào, tôn trọng)"
    elif gender == "female":
        rec_pronoun = "minh-ban"
        rec_tone = "friendly"
        pronoun_label = "Mình – Bạn / Em – Chị (thân thiện, gần gũi)"
    else:
        rec_pronoun = "minh-ban"
        rec_tone = "warm"
        pronoun_label = "Mình – Bạn hoặc Em – Anh (ấm áp, tự nhiên)"

    contact_tip = f" Có sẵn liên hệ ngoài ({contact_in_bio}) nếu DM TikTok bị lọc." if contact_in_bio else ""
    best_approach = (
        f"Xưng hô gợi ý: {pronoun_label}. Tuyệt đối không nhắc số xu hay xin quà ngay câu đầu; "
        f"hãy khen năng lượng tích cực họ mang vào phòng {top_idols[0] if top_idols else 'LIVE'} và hỏi một câu ngắn dễ trả lời.{contact_tip}"
    )

    # 4. Golden timing
    if peak_hours:
        top_hrs = ", ".join(str(x).split(" ")[0] for x in peak_hours[:3])
        golden_timing = f"Khung giờ hay online nhất: {top_hrs} (đã hoạt động {active_days} ngày)"
    else:
        golden_timing = f"Nhắn ngay sau khi khách vừa thả quà trên LIVE (đã hoạt động {active_days} ngày)"

    # 5. Native opening hook
    reply_lang, tpl_native, tpl_vi = _resolve_country_hook_lang(cc)
    raw_nick = (detail.get("nickname") or "").strip()
    clean_name = raw_nick if (1 < len(raw_nick) <= 18 and not raw_nick.startswith("user")) else f"@{detail.get('username') or 'friend'}"
    first_idol = by_idol[0]["idol_username"] if by_idol and by_idol[0].get("idol_username") else "LIVE"
    opening_hook = tpl_native.format(name=clean_name, idol=first_idol)
    opening_hook_vi = tpl_vi.format(name=clean_name, idol=first_idol)

    return {
        "persona_tag": persona_tag,
        "vibe_summary": vibe_summary,
        "best_approach": best_approach,
        "recommended_pronoun": rec_pronoun,
        "recommended_tone": rec_tone,
        "golden_timing": golden_timing,
        "opening_hook": opening_hook,
        "opening_hook_vi": opening_hook_vi,
        "reply_lang": reply_lang,
        "provider": "smart-behavioral-v1",
        "updated_at": utc_now_iso(),
    }


async def _try_llm_whale_insight(detail: dict) -> Optional[dict]:
    xkiro_key = os.getenv("XKIRO_API_KEY", "").strip()
    gemini_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not xkiro_key and not gemini_key:
        return None

    top_idols = ", ".join(
        f"@{x['idol_username']} ({x['total_coins']} coins, {x['drops']} drops)"
        for x in (detail.get("by_idol") or [])[:5]
    )
    top_gifts = ", ".join(
        f"{g['gift_name']} x{g['total_qty']} ({g['total_coins']} coins)"
        for g in (detail.get("by_gift") or [])[:5]
    )
    peak_hours = ", ".join(detail.get("peak_hours") or [])
    cc = (detail.get("detected_country") or "").strip()
    reply_lang, _, _ = _resolve_country_hook_lang(cc)

    prompt = (
        "Bạn là chuyên gia phân tích tâm lý Đại Gia (Whale Profiler) trên TikTok LIVE.\n"
        f"- Username: @{detail.get('username')}\n"
        f"- Nickname: {detail.get('nickname')}\n"
        f"- Quốc gia: {cc or 'Quốc tế'} | Giới tính: {detail.get('gender') or 'unknown'}\n"
        f"- Gifter Level: Lv.{detail.get('gifter_level') or '?'} | Followers: {detail.get('follower_count')}\n"
        f"- Tổng xu ghi nhận: {detail.get('total_coins')} xu ({detail.get('total_drops')} lượt, {detail.get('active_days')} ngày)\n"
        f"- Phòng Idol ủng hộ: {top_idols or 'N/A'}\n"
        f"- Quà hay tặng: {top_gifts or 'N/A'}\n"
        f"- Giờ hay online: {peak_hours or 'N/A'}\n"
        f"- Bio: {detail.get('bio') or '(trống)'} | Liên hệ bio: {detail.get('contact_in_bio') or '(không)'}\n\n"
        "Trả về ĐÚNG JSON hợp lệ (không markdown) theo cấu trúc:\n"
        "{\n"
        '  "persona_tag": "Nhãn 1 dòng có emoji mô tả đúng gu & kiểu chơi (tiếng Việt, <= 45 ký tự)",\n'
        '  "vibe_summary": "2 câu tiếng Việt phân tích gu phòng live, thói quen thả quà, độ kín tiếng & tính cách",\n'
        '  "best_approach": "1-2 câu tiếng Việt chỉ rõ cách bắt chuyện, xưng hô, điều nên khen & điều tránh nói",\n'
        '  "recommended_pronoun": "em-anh | em-chi | minh-ban | anh-em",\n'
        '  "recommended_tone": "warm | friendly | professional | casual",\n'
        '  "golden_timing": "1 dòng tiếng Việt gợi ý khung giờ vàng nhắn tin dễ được rep nhất",\n'
        f'  "opening_hook": "1 câu chào mở lời tự nhiên 100% như người bản xứ bằng ngôn ngữ {reply_lang} (KHÔNG nhắc số xu, KHÔNG xin quà)",\n'
        '  "opening_hook_vi": "Bản dịch tiếng Việt tự nhiên của opening_hook",\n'
        f'  "reply_lang": "{reply_lang}"\n'
        "}"
    )

    try:
        async with httpx.AsyncClient(timeout=14.0) as client:
            if xkiro_key:
                base_url = os.getenv("XKIRO_BASE_URL", "https://api.xkiro.com/v1").rstrip("/")
                model = os.getenv("XKIRO_MODEL", "qwen/qwen3.8-omni-flash:free").strip()
                resp = await client.post(
                    f"{base_url}/chat/completions",
                    headers={"Authorization": f"Bearer {xkiro_key}", "Content-Type": "application/json"},
                    json={
                        "model": model,
                        "temperature": 0.65,
                        "messages": [{"role": "user", "content": prompt}],
                    },
                )
                if resp.status_code == 200:
                    raw = resp.json()["choices"][0]["message"]["content"]
                    cleaned = re.sub(r"^```(?:json)?|```$", "", raw.strip(), flags=re.MULTILINE).strip()
                    parsed = json.loads(cleaned)
                    if isinstance(parsed, dict) and parsed.get("vibe_summary"):
                        parsed["provider"] = f"xkiro:{model}"
                        parsed["updated_at"] = utc_now_iso()
                        return parsed
            if gemini_key:
                g_model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{g_model}:generateContent?key={gemini_key}",
                    json={
                        "contents": [{"parts": [{"text": prompt}]}],
                        "generationConfig": {"temperature": 0.65, "responseMimeType": "application/json"},
                    },
                )
                if resp.status_code == 200:
                    raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                    parsed = json.loads(raw.strip())
                    if isinstance(parsed, dict) and parsed.get("vibe_summary"):
                        parsed["provider"] = f"gemini:{g_model}"
                        parsed["updated_at"] = utc_now_iso()
                        return parsed
    except Exception:
        return None
    return None


@app.get("/api/gifters/{user_id}")
async def get_gifter_profile(user_id: str) -> dict:
    st = _open_storage()
    try:
        detail = st.fetch_gifter_detail(user_id)
    finally:
        st.close()
    if detail is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ gifter này.")
    return detail


@app.post("/api/gifters/{user_id}/ai-insight")
async def save_gifter_ai_insight(user_id: str, req: WhaleInsightSaveRequest) -> dict:
    st = _open_storage()
    try:
        saved = st.save_whale_ai_insight(user_id, req.model_dump())
    finally:
        st.close()
    return {"ok": True, "insight": saved}


@app.post("/api/gifters/{user_id}/ai-profile")
async def generate_gifter_ai_profile(user_id: str) -> dict:
    st = _open_storage()
    try:
        detail = st.fetch_gifter_detail(user_id)
        if detail is None:
            raise HTTPException(status_code=404, detail="Không tìm thấy hồ sơ gifter này.")
    finally:
        st.close()

    insight = await _try_llm_whale_insight(detail)
    if insight is None:
        insight = _build_behavioral_whale_insight(detail)

    st2 = _open_storage()
    try:
        saved = st2.save_whale_ai_insight(user_id, insight)
    finally:
        st2.close()
    return {"ok": True, "insight": saved}


@app.get("/api/idols/rankings")
async def get_idol_rankings(
    limit: int = Query(default=100),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
) -> dict:
    st = _open_storage()
    try:
        rows = st.fetch_idol_rankings(
            limit=limit,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
        )
    finally:
        st.close()
    return {"total": len(rows), "idols": rows}


@app.get("/api/room-supporters")
async def get_room_supporters(
    limit: int = Query(default=100),
    idol: str = Query(default=""),
    min_score: int = Query(default=0),
    region_mode: str = Query(default="all"),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    country: str = Query(default=""),
) -> dict:
    st = _open_storage()
    try:
        rows = st.fetch_room_supporters(
            limit=limit,
            idol_username=idol or None,
            min_score=min_score,
            region_mode=region_mode,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
            country=country or None,
        )
    finally:
        st.close()
    return {"total": len(rows), "supporters": rows}


@app.get("/api/export/idols-csv")
async def export_idols_csv(
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
) -> Response:
    st = _open_storage()
    try:
        rows = st.fetch_idol_rankings(
            limit=200,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
        )
    finally:
        st.close()
    cols = [
        "idol_username", "total_coins", "est_usd", "total_gifts",
        "total_drops", "unique_gifters", "top_gifter", "idol_url", "last_gift_at",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    ts = datetime.now().strftime("%Y-%m-%d_%Hh%M")
    return Response(
        content=("\ufeff" + buf.getvalue()).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="idol_rankings_{ts}.csv"'},
    )


@app.get("/api/export/supporters-csv")
async def export_supporters_csv(
    idol: str = Query(default=""),
    min_score: int = Query(default=0),
    region_mode: str = Query(default="all"),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
) -> Response:
    st = _open_storage()
    try:
        rows = st.fetch_room_supporters(
            limit=500,
            idol_username=idol or None,
            min_score=min_score,
            region_mode=region_mode,
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
        )
    finally:
        st.close()
    cols = [
        "idol_username", "rank_pos", "room_score", "est_usd",
        "user_id", "username", "nickname", "gifter_level",
        "nationality_status", "detected_country", "profile_url", "updated_at",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    ts = datetime.now().strftime("%Y-%m-%d_%Hh%M")
    return Response(
        content=("\ufeff" + buf.getvalue()).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="room_supporters_{ts}.csv"'},
    )


@app.get("/api/leads")
async def get_potential_leads(
    period: str = Query(default="month"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    region_mode: str = Query(default="foreign_strict"),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
    min_coins: int = Query(default=0),
    min_idols: int = Query(default=0),
    min_days: int = Query(default=0),
    max_followers: Optional[int] = Query(default=None),
    active_within_hours: int = Query(default=0),
    has_bio: bool = Query(default=False),
    min_reply_score: int = Query(default=0),
    only_public: bool = Query(default=False),
    tier: str = Query(default="all"),
    only_uncontacted: bool = Query(default=False),
    has_contact: bool = Query(default=False),
    country: str = Query(default=""),
    gender: str = Query(default="all"),
    exclude_creators: bool = Query(default=False),
    sort_by: str = Query(default="score"),
    limit: int = Query(default=200),
) -> dict:
    st = _open_storage()
    try:
        rows = st.fetch_potential_leads(
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
            region_mode=region_mode,
            min_level=min_level,
            max_level=max_level,
            min_coins=min_coins,
            min_idols=min_idols,
            min_days=min_days,
            max_followers=max_followers,
            active_within_hours=active_within_hours,
            has_bio=has_bio,
            min_reply_score=min_reply_score,
            only_public=only_public,
            tier=tier,
            only_uncontacted=only_uncontacted,
            has_contact=has_contact,
            country=country or None,
            gender=gender or None,
            exclude_creators=exclude_creators,
            sort_by=sort_by,
            limit=limit,
        )
    finally:
        st.close()
    return {"total": len(rows), "leads": rows}


@app.get("/api/export/leads-csv")
async def export_leads_csv(
    period: str = Query(default="month"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    region_mode: str = Query(default="foreign_strict"),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
    min_coins: int = Query(default=0),
    min_idols: int = Query(default=0),
    min_days: int = Query(default=0),
    max_followers: Optional[int] = Query(default=None),
    active_within_hours: int = Query(default=0),
    has_bio: bool = Query(default=False),
    min_reply_score: int = Query(default=0),
    only_public: bool = Query(default=False),
    tier: str = Query(default="all"),
    only_uncontacted: bool = Query(default=False),
    has_contact: bool = Query(default=False),
    country: str = Query(default=""),
    sort_by: str = Query(default="score"),
) -> Response:
    st = _open_storage()
    try:
        rows = st.fetch_potential_leads(
            period=period,
            date_from=date_from or None,
            date_to=date_to or None,
            region_mode=region_mode,
            min_level=min_level,
            max_level=max_level,
            min_coins=min_coins,
            min_idols=min_idols,
            min_days=min_days,
            max_followers=max_followers,
            active_within_hours=active_within_hours,
            has_bio=has_bio,
            min_reply_score=min_reply_score,
            only_public=only_public,
            tier=tier,
            only_uncontacted=only_uncontacted,
            has_contact=has_contact,
            sort_by=sort_by,
            limit=500,
        )
    finally:
        st.close()
    rows = _filter_by_country(rows, country)
    cols = [
        "reply_score", "reply_reasons", "lead_score", "tier_label", "lead_reasons", "user_id", "username", "nickname",
        "gifter_level", "effective_coins", "est_usd", "period_gifts", "idol_count", "active_days",
        "gifts_summary", "biggest_gift",
        "nationality_status", "detected_country", "privacy_status", "follower_count", "contact_in_bio",
        "bio", "contacted", "note", "idols", "profile_url", "last_active",
    ]
    buf = io.StringIO()
    writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    writer.writeheader()
    writer.writerows(rows)
    ts = datetime.now().strftime("%Y-%m-%d_%Hh%M")
    return Response(
        content=("\ufeff" + buf.getvalue()).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="potential_leads_{period}_{ts}.csv"'},
    )


@app.get("/api/export/{fmt}")
async def export_download(
    fmt: str,
    search: str = Query(default=""),
    contacted: str = Query(default="all"),
    has_contact: bool = Query(default=False),
    only_today: bool = Query(default=False),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
    country: str = Query(default=""),
) -> Response:
    rows = _query_filtered_users(
        search=search,
        contacted=contacted,
        has_contact=has_contact,
        only_today=only_today,
        period=period,
        date_from=date_from,
        date_to=date_to,
        min_level=min_level,
        max_level=max_level,
        country=country,
    )
    ts = datetime.now().strftime("%Y-%m-%d_%Hh%M")
    fmt_low = fmt.lower()

    if fmt_low == "csv":
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=EXPORT_COLUMNS, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)
        data = ("\ufeff" + buf.getvalue()).encode("utf-8")
        return Response(
            content=data,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="tiktok_users_{ts}.csv"'},
        )

    if fmt_low == "json":
        data = json.dumps(rows, ensure_ascii=False, indent=2).encode("utf-8")
        return Response(
            content=data,
            media_type="application/json; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="tiktok_users_{ts}.json"'},
        )

    if fmt_low == "xlsx":
        wb = Workbook()
        ws = wb.active
        ws.title = "TikTok Users"
        header_font = Font(bold=True, color="FFFFFF")
        header_fill = PatternFill(start_color="1F4E78", end_color="1F4E78", fill_type="solid")
        ws.append(EXPORT_COLUMNS)
        for col_idx in range(1, len(EXPORT_COLUMNS) + 1):
            c = ws.cell(row=1, column=col_idx)
            c.font = header_font
            c.fill = header_fill

        url_col = EXPORT_COLUMNS.index("profile_url") + 1
        link_font = Font(color="0563C1", underline="single")
        for r_idx, item in enumerate(rows, start=2):
            ws.append([item.get(col, "") for col in EXPORT_COLUMNS])
            url_val = item.get("profile_url")
            if url_val:
                cell = ws.cell(row=r_idx, column=url_col)
                cell.hyperlink = str(url_val)
                cell.font = link_font
        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions
        for col_cells in ws.columns:
            col_letter = col_cells[0].column_letter
            max_len = max((len(str(c.value or "")) for c in col_cells), default=10)
            ws.column_dimensions[col_letter].width = min(max(max_len + 3, 12), 45)

        out = io.BytesIO()
        wb.save(out)
        out.seek(0)
        return StreamingResponse(
            out,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f'attachment; filename="tiktok_users_{ts}.xlsx"'},
        )

    raise HTTPException(status_code=400, detail="Định dạng không hỗ trợ (chỉ nhận csv, xlsx, json).")


@app.post("/api/idols/optimize")
async def api_optimize_idols(req: OptimizeIdolsRequest) -> dict:
    raw_blob = req.links.strip() or _read_idols_file_text()
    idols = _parse_links_blob(raw_blob)
    if not idols:
        raise HTTPException(status_code=400, detail="Chưa có link idol nào để sắp xếp.")

    st = ProfileStorage(manager.get_db_path())
    try:
        scores = st.get_idol_performance_scores()
    finally:
        st.close()

    ranked = sorted(idols, key=lambda u: scores.get(u.lower(), 0), reverse=True)
    if req.drop_zero:
        non_zero = [u for u in ranked if scores.get(u.lower(), 0) > 0]
        if non_zero:
            ranked = non_zero

    save_discovered_to_idols_file(
        [DiscoveredLiveRoom(username=u) for u in ranked],
        idols_file=IDOLS_FILE,
        replace=True,
    )

    # Nếu crawler đang chạy ở chế độ xoay vòng -> cập nhật thứ tự ưu tiên nóng trong bể ngay!
    if manager.is_running and manager.crawler is not None:
        manager.crawler._idol_scores.update(scores)
        current_pool = list(manager.crawler._idol_pool)
        current_pool.sort(key=lambda u: scores.get(u.lower(), 0), reverse=True)
        manager.crawler._idol_pool.clear()
        manager.crawler._idol_pool.extend(current_pool)

    hot_count = sum(1 for u in ranked if scores.get(u.lower(), 0) > 0)
    links_text = "\n".join(f"https://www.tiktok.com/@{u}/live" for u in ranked)
    return {
        "ok": True,
        "total": len(ranked),
        "hot_count": hot_count,
        "links_text": links_text,
        "top_preview": [
            {"username": u, "score": scores.get(u.lower(), 0)}
            for u in ranked[:10]
        ],
    }


@app.post("/api/enrich-gifters")
async def api_enrich_gifters(
    min_coins: int = Query(default=100, ge=0),
    limit: int = Query(default=80, ge=1, le=300),
) -> dict:
    status = manager.start_gifter_enrichment(min_coins=min_coins, limit=limit)
    return {"ok": True, **status}


@app.get("/api/enrich-gifters/status")
async def api_enrich_gifters_status(
    min_coins: int = Query(default=100, ge=0),
) -> dict:
    st = ProfileStorage(manager.get_db_path())
    try:
        remaining = len(st.fetch_unenriched_top_gifters(min_coins=min_coins, limit=500))
    finally:
        st.close()
    return {**manager.enrich_status, "remaining": remaining}


_GOOGLE_APPS_SCRIPT_CODE = """function doPost(e) {
  try {
    var payload = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheetName = payload.sheet_name || "TikTok_Live";
    var sheet = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
    var headers = payload.headers || [];
    var rows = payload.rows || [];

    if (sheet.getLastRow() === 0 && headers.length > 0) {
      sheet.appendRow(headers);
      sheet.getRange(1, 1, 1, headers.length)
        .setFontWeight("bold")
        .setBackground("#0f172a")
        .setFontColor("#ffffff");
      sheet.setFrozenRows(1);
    }

    var existingMap = {};
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) {
      var ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var i = 0; i < ids.length; i++) {
        var k = String(ids[i][0] || "").trim();
        if (k) existingMap[k] = i + 2;
      }
    }

    var added = 0, updated = 0;
    var toAppend = [];
    for (var r = 0; r < rows.length; r++) {
      var row = rows[r];
      var key = String(row[0] || "").trim();
      if (key && existingMap[key]) {
        sheet.getRange(existingMap[key], 1, 1, row.length).setValues([row]);
        updated++;
      } else {
        toAppend.push(row);
        added++;
      }
    }
    if (toAppend.length > 0) {
      sheet.getRange(sheet.getLastRow() + 1, 1, toAppend.length, headers.length).setValues(toAppend);
    }

    return ContentService
      .createTextOutput(JSON.stringify({ ok: true, sheet_name: sheetName, added: added, updated: updated }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}"""


def _build_sheet_payload(dataset: str, filters: dict) -> tuple[str, list[str], list[list[str]]]:
    ds = (dataset or "leads").strip().lower()
    st = _open_storage()
    try:
        if ds == "users":
            rows = _query_filtered_users(
                search=str(filters.get("search") or ""),
                contacted=str(filters.get("contacted") or "all"),
                has_contact=bool(filters.get("has_contact")),
                only_today=bool(filters.get("only_today")),
                period=str(filters.get("period") or "all"),
                date_from=str(filters.get("date_from") or ""),
                date_to=str(filters.get("date_to") or ""),
                min_level=filters.get("min_level"),
                max_level=filters.get("max_level"),
                country=str(filters.get("country") or ""),
            )
            headers = [
                "User ID", "Username", "Nickname", "Link TikTok", "Cấp", "Tổng Xu",
                "Quà đã tặng", "Quốc gia", "Công khai", "Liên hệ Bio", "Bio",
                "Phòng Idol", "Đã nhắn", "Ghi chú", "Cập nhật gần nhất",
            ]
            data_rows = [
                [
                    str(r.get("user_id") or ""),
                    f"@{r.get('username') or ''}",
                    str(r.get("nickname") or ""),
                    str(r.get("profile_url") or ""),
                    str(r.get("gifter_level") if r.get("gifter_level") is not None else ""),
                    str(r.get("total_coins") or 0),
                    str(r.get("gifts_summary") or ""),
                    str(r.get("detected_country") or r.get("nationality_status") or ""),
                    str(r.get("privacy_status") or ""),
                    str(r.get("contact_in_bio") or ""),
                    str(r.get("bio") or "").replace("\n", " "),
                    str(r.get("idol_username") or ""),
                    "Đã nhắn" if r.get("contacted") else "Chưa nhắn",
                    str(r.get("note") or ""),
                    str(r.get("last_seen_at") or "")[:19].replace("T", " "),
                ]
                for r in rows
            ]
            return "User_Loc", headers, data_rows

        if ds == "top_gifters":
            rows = st.fetch_top_gifters(
                limit=500,
                idol_username=str(filters.get("idol") or "") or None,
                min_coins=int(filters.get("min_coins") or 0),
                region_mode=str(filters.get("region_mode") or "all"),
                min_level=filters.get("min_level"),
                max_level=filters.get("max_level"),
                period=str(filters.get("period") or "all"),
                date_from=str(filters.get("date_from") or "") or None,
                date_to=str(filters.get("date_to") or "") or None,
            )
            rows = _filter_by_country(rows, str(filters.get("country") or ""))
            headers = [
                "User ID", "Username", "Nickname", "Link TikTok", "Cấp", "Tổng Xu",
                "Ước tính USD", "Tổng Quà", "Quà đã tặng", "Quốc gia",
                "Phòng Idol", "Lần đập gần nhất",
            ]
            data_rows = [
                [
                    str(r.get("user_id") or ""),
                    f"@{r.get('username') or ''}",
                    str(r.get("nickname") or ""),
                    str(r.get("profile_url") or ""),
                    str(r.get("gifter_level") if r.get("gifter_level") is not None else ""),
                    str(r.get("total_coins") or 0),
                    str(r.get("est_usd") or 0),
                    str(r.get("total_gifts") or 0),
                    str(r.get("gifts_summary") or r.get("biggest_gift") or ""),
                    str(r.get("detected_country") or r.get("nationality_status") or ""),
                    str(r.get("idols") or ""),
                    str(r.get("last_gift_at") or "")[:19].replace("T", " "),
                ]
                for r in rows
            ]
            return "Top_Dap_Qua", headers, data_rows

        # Default: leads
        rows = st.fetch_potential_leads(
            period=str(filters.get("period") or "month"),
            date_from=str(filters.get("date_from") or "") or None,
            date_to=str(filters.get("date_to") or "") or None,
            region_mode=str(filters.get("region_mode") or "foreign_strict"),
            min_level=filters.get("min_level"),
            max_level=filters.get("max_level"),
            min_coins=int(filters.get("min_coins") or 0),
            min_idols=int(filters.get("min_idols") or 0),
            min_days=int(filters.get("min_days") or 0),
            max_followers=filters.get("max_followers"),
            active_within_hours=int(filters.get("active_within_hours") or 0),
            has_bio=bool(filters.get("has_bio")),
            min_reply_score=int(filters.get("min_reply_score") or 0),
            only_public=bool(filters.get("only_public")),
            tier=str(filters.get("tier") or "all"),
            only_uncontacted=bool(filters.get("only_uncontacted")),
            has_contact=bool(filters.get("has_contact")),
            sort_by=str(filters.get("sort_by") or "score"),
            limit=500,
        )
        rows = _filter_by_country(rows, str(filters.get("country") or ""))
        headers = [
            "User ID", "Username", "Nickname", "Link TikTok", "Điểm", "Hạng",
            "Cấp", "Xu kỳ này", "Ước tính USD", "Quà đã tặng", "Số phòng",
            "Số ngày", "Quốc gia", "Công khai", "Liên hệ Bio", "Phòng Idol",
            "Đã nhắn", "Ghi chú", "Hoạt động gần nhất",
        ]
        data_rows = [
            [
                str(r.get("user_id") or ""),
                f"@{r.get('username') or ''}",
                str(r.get("nickname") or ""),
                str(r.get("profile_url") or ""),
                str(r.get("lead_score") or 0),
                str(r.get("tier_label") or ""),
                str(r.get("gifter_level") if r.get("gifter_level") is not None else ""),
                str(r.get("effective_coins") or 0),
                str(r.get("est_usd") or 0),
                str(r.get("gifts_summary") or r.get("biggest_gift") or ""),
                str(r.get("idol_count") or 1),
                str(r.get("active_days") or 1),
                str(r.get("detected_country") or r.get("nationality_status") or ""),
                str(r.get("privacy_status") or ""),
                str(r.get("contact_in_bio") or ""),
                str(r.get("idols") or ""),
                "Đã nhắn" if r.get("contacted") else "Chưa nhắn",
                str(r.get("note") or ""),
                str(r.get("last_active") or "")[:19].replace("T", " "),
            ]
            for r in rows
        ]
        return "Khach_Tiem_Nang", headers, data_rows
    finally:
        st.close()


@app.get("/api/google-sheet/config")
async def api_google_sheet_config() -> dict:
    url = os.getenv("GOOGLE_SHEET_WEBHOOK_URL", "").strip()
    return {
        "configured": bool(url),
        "webhook_url": url,
        "apps_script_code": _GOOGLE_APPS_SCRIPT_CODE,
    }


@app.post("/api/export/google-sheet")
async def api_export_google_sheet(req: GoogleSheetSyncRequest, request: Request) -> dict:
    default_tab, headers, data_rows = _build_sheet_payload(req.dataset, req.filters or {})
    sheet_name = (req.sheet_name or "").strip() or default_tab

    if req.copy_only:
        lines = ["\t".join(headers)]
        for r in data_rows:
            lines.append("\t".join(cell.replace("\t", " ").replace("\r", " ").replace("\n", " ") for cell in r))
        return {
            "ok": True,
            "sent": len(data_rows),
            "sheet_name": sheet_name,
            "tsv": "\n".join(lines),
        }

    webhook_url = req.webhook_url.strip() or os.getenv("GOOGLE_SHEET_WEBHOOK_URL", "").strip()
    if not webhook_url or not webhook_url.startswith(("http://", "https://")):
        raise HTTPException(
            status_code=400,
            detail="Vui lòng dán link Google Apps Script Webhook (https://script.google.com/macros/s/.../exec) trước khi đẩy dữ liệu.",
        )

    if req.webhook_url.strip() and request.state.user and request.state.user.get("role") in ("admin", "operator"):
        _save_env_var("GOOGLE_SHEET_WEBHOOK_URL", webhook_url)
        os.environ["GOOGLE_SHEET_WEBHOOK_URL"] = webhook_url

    if not data_rows:
        return {"ok": True, "sent": 0, "added": 0, "updated": 0, "sheet_name": sheet_name, "message": "Không có dòng dữ liệu nào khớp bộ lọc hiện tại."}

    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=30.0) as client:
            resp = await client.post(
                webhook_url,
                json={"sheet_name": sheet_name, "headers": headers, "rows": data_rows},
            )
            if resp.status_code >= 400:
                raise HTTPException(
                    status_code=502,
                    detail=f"Google Sheet Webhook trả về lỗi HTTP {resp.status_code}. Hãy kiểm tra lại quyền 'Anyone' khi Deploy Apps Script.",
                )
            try:
                body = resp.json()
            except Exception:
                raise HTTPException(
                    status_code=502,
                    detail="Google Sheet Webhook không trả về JSON hợp lệ (có thể chưa Deploy ở chế độ 'Who has access: Anyone').",
                )
            if not body.get("ok"):
                raise HTTPException(status_code=502, detail=f"Google Apps Script báo lỗi: {body.get('error', 'Unknown')}")
            return {
                "ok": True,
                "sent": len(data_rows),
                "added": int(body.get("added") or 0),
                "updated": int(body.get("updated") or 0),
                "sheet_name": body.get("sheet_name") or sheet_name,
            }
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Không kết nối được tới Google Sheet Webhook: {exc}")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("web_app:app", host="127.0.0.1", port=8000, reload=False)
