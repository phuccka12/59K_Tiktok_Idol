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
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, RedirectResponse, Response, StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from pydantic import BaseModel, Field

from src.auth import AuthError, AuthStorage
from src.crawler import (
    CrawlConfig,
    TikTokLiveLevelCrawler,
    get_live_room_snapshots,
    probe_tiktok_live_room,
    update_live_room_snapshot,
)
from src.discoverer import DiscoveredLiveRoom, discover_live_rooms, save_discovered_to_idols_file
from src.enricher import PublicProfileEnricher
from src.extractor import normalize_tiktok_username
from src.gift_effects import gift_effects_manager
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


class SoloCrawlStartRequest(BaseModel):
    link: str
    min_level: int = 18
    max_level: int = 50
    region_mode: str = "foreign_strict"
    verified_public_only: bool = True
    retry_offline_seconds: int = 20
    save_to_pool: bool = False


class SoloSavePoolRequest(BaseModel):
    idol: str = ""


class SoloRoomManager:
    """Bộ quản lý Crawl Riêng Từng Phòng Lẻ độc lập — không ghi đè idols.txt và không làm gián đoạn bể 24/7."""

    def __init__(self) -> None:
        self.crawler: Optional[TikTokLiveLevelCrawler] = None
        self.task: Optional[asyncio.Task] = None
        self.logs: deque[str] = deque(maxlen=180)
        self.last_error: str = ""
        self.started_at: str = ""
        self.idol_username: str = ""
        self.config_meta: dict = {
            "min_level": 18,
            "max_level": 50,
            "region_mode": "foreign_strict",
            "verified_public_only": True,
        }

    @property
    def is_running(self) -> bool:
        return self.task is not None and not self.task.done()

    def push_log(self, line: str) -> None:
        self.logs.append(line)
        manager.publish_event("solo_log", {"idol": self.idol_username, "line": line})

    def on_event(self, event_type: str, payload: dict) -> None:
        if event_type == "log":
            return
        manager.publish_event(f"solo_{event_type}", payload)
        manager.publish_event(event_type, payload)

    async def stop(self) -> None:
        prev_idol = self.idol_username
        if self.crawler is not None:
            self.crawler.request_stop()
        if self.task is not None and not self.task.done():
            try:
                await asyncio.wait_for(self.task, timeout=10.0)
            except asyncio.TimeoutError:
                self.task.cancel()
        if prev_idol and manager.is_running and manager.crawler is not None:
            manager.crawler.resume_idol_after_solo(prev_idol)

    async def start(self, req: SoloCrawlStartRequest) -> str:
        parsed = _parse_links_blob(req.link)
        if not parsed:
            raise HTTPException(
                status_code=400,
                detail="Vui lòng dán link TikTok LIVE hoặc @username phòng hợp lệ (VD: https://www.tiktok.com/@star.e.101/live).",
            )
        if req.min_level > req.max_level:
            raise HTTPException(status_code=400, detail="Cấp tối thiểu không được lớn hơn cấp tối đa.")

        target_idol = parsed[0]

        # Tự động dừng phòng lẻ cũ nếu đang chạy để chuyển phòng chỉ bằng 1 click!
        if self.is_running:
            await self.stop()

        # Tạm nhường phòng này từ bể 24/7 (nếu đang mở trùng) để tránh 2 kết nối trùng lặp
        if manager.is_running and manager.crawler is not None:
            await manager.crawler.yield_idol_for_solo(target_idol)

        if req.save_to_pool:
            manager.add_links(f"@{target_idol}")

        api_key = os.getenv("SIGN_API_KEY", "").strip()
        cfg = CrawlConfig(
            idols=[target_idol],
            min_level=req.min_level,
            max_level=req.max_level,
            output_dir=OUTPUT_DIR,
            db_name=manager.get_db_path().name,
            sign_api_key=api_key or None,
            enrich_profile=True,
            auto_pk=False,
            max_rooms=1,
            region_mode=req.region_mode,
            public_only=req.verified_public_only,
            verified_public_only=req.verified_public_only,
            watch_clipboard=False,
            idols_file=None,
            continuous_rotate=False,
            retry_offline_seconds=max(0, min(req.retry_offline_seconds, 120)),
        )

        self.idol_username = target_idol
        self.logs.clear()
        self.last_error = ""
        self.started_at = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        self.config_meta = {
            "min_level": req.min_level,
            "max_level": req.max_level,
            "region_mode": req.region_mode,
            "verified_public_only": req.verified_public_only,
        }

        self.crawler = TikTokLiveLevelCrawler(
            config=cfg,
            log_sink=self.push_log,
            event_sink=self.on_event,
        )
        self.push_log(
            f"[{datetime.now().strftime('%H:%M:%S')}] 🎯 Bắt đầu crawl riêng phòng @{target_idol} "
            f"(Lv.{req.min_level}–{req.max_level}, {req.region_mode}, công khai={req.verified_public_only})"
        )

        async def _solo_runner() -> None:
            assert self.crawler is not None
            try:
                await self.crawler.run()
            except Exception as exc:
                self.last_error = f"{type(exc).__name__}: {exc}"
                self.push_log(f"[{datetime.now().strftime('%H:%M:%S')}] [LỖI PHÒNG LẺ] {self.last_error}")
            finally:
                self.push_log(f"[{datetime.now().strftime('%H:%M:%S')}] Phiên crawl riêng @{target_idol} đã dừng.")
                if manager.is_running and manager.crawler is not None:
                    manager.crawler.resume_idol_after_solo(target_idol)

        self.task = asyncio.create_task(_solo_runner())
        return target_idol


solo_manager = SoloRoomManager()
DISCOVERED_IDOLS_FILE = OUTPUT_DIR / "discovered_idols.txt"


class RadarScanRequest(BaseModel):
    scope: str = "smart"  # smart | pool | pk_discovered | all
    limit: int = 45
    extra_links: str = ""


class RadarBrowserDiscoverRequest(BaseModel):
    target_count: int = 20
    keyword: str = ""
    foreign_only: bool = True
    auto_add_to_pool: bool = False


class RadarIngestRequest(BaseModel):
    links: str = ""
    rooms: list[dict] = []
    probe_now: bool = True


class RadarSyncPoolRequest(BaseModel):
    min_viewers: int = 20
    max_add: int = 12
    drop_dead_zero_coins: bool = False


def _append_discovered_usernames(usernames: list[str]) -> int:
    DISCOVERED_IDOLS_FILE.parent.mkdir(parents=True, exist_ok=True)
    existing: set[str] = set()
    if DISCOVERED_IDOLS_FILE.exists():
        for line in DISCOVERED_IDOLS_FILE.read_text(encoding="utf-8", errors="ignore").splitlines():
            u = normalize_tiktok_username(line)
            if u:
                existing.add(u.lower())
    added = 0
    with DISCOVERED_IDOLS_FILE.open("a", encoding="utf-8") as f:
        for raw in usernames:
            u = normalize_tiktok_username(raw)
            if u and u.lower() not in existing:
                existing.add(u.lower())
                f.write(f"@{u}\n")
                added += 1
    return added


class LiveRadarManager:
    """Bộ quét Radar phát hiện link đang LIVE + đo số người xem trực tiếp (viewer_count) & tự săn link mới."""

    def __init__(self) -> None:
        self.task: Optional[asyncio.Task] = None
        self.scan_mode: str = ""
        self.done: int = 0
        self.total: int = 0
        self.live_found: int = 0
        self.last_message: str = ""
        self.room_sources: dict[str, str] = {}

    @property
    def is_scanning(self) -> bool:
        return self.task is not None and not self.task.done()

    def build_candidates(self, scope: str = "smart", limit: int = 45, extra_links: str = "") -> list[str]:
        pool_list = _parse_links_blob(_read_idols_file_text())
        for u in pool_list:
            self.room_sources.setdefault(u.lower(), "pool")

        pk_list: list[str] = []
        if DISCOVERED_IDOLS_FILE.exists():
            lines = DISCOVERED_IDOLS_FILE.read_text(encoding="utf-8", errors="ignore").splitlines()
            # Ưu tiên các idol PK mới phát hiện gần nhất (cuối file) lên trước!
            for line in reversed(lines):
                u = normalize_tiktok_username(line)
                if u:
                    pk_list.append(u)
                    self.room_sources.setdefault(u.lower(), "pk_discovered")

        extra_list = _parse_links_blob(extra_links)
        if extra_list:
            _append_discovered_usernames(extra_list)
            for u in extra_list:
                self.room_sources[u.lower()] = "manual"

        st = _open_storage()
        try:
            hist_rooms = [r["idol_username"] for r in st.list_all_rooms()[:80]]
        finally:
            st.close()
        for u in hist_rooms:
            self.room_sources.setdefault(u.lower(), "history")

        ordered: list[str] = []
        seen: set[str] = set()

        def _push_many(items: list[str]) -> None:
            for item in items:
                k = item.lower()
                if k not in seen:
                    seen.add(k)
                    ordered.append(item)

        sc = (scope or "smart").lower()
        if sc == "pool":
            _push_many(extra_list)
            _push_many(pool_list)
        elif sc == "pk_discovered":
            _push_many(extra_list)
            _push_many(pk_list)
        elif sc == "all":
            _push_many(extra_list)
            _push_many(pool_list)
            _push_many(pk_list)
            _push_many(hist_rooms)
        else:
            # Smart: link vừa dán + toàn bộ bể 24/7 + 35 đối thủ PK mới nhất + top phòng nổ xu lịch sử
            _push_many(extra_list)
            _push_many(pool_list)
            _push_many(pk_list[:35])
            _push_many(hist_rooms[:25])

        cap = max(1, min(limit, 160))
        return ordered[:cap]

    def start_api_scan(self, req: RadarScanRequest) -> dict:
        if self.is_scanning:
            return self.status_dict()
        targets = self.build_candidates(scope=req.scope, limit=req.limit, extra_links=req.extra_links)
        self.scan_mode = "api_probe"
        self.done = 0
        self.total = len(targets)
        self.live_found = 0
        self.last_message = f"Đang dò trực tiếp {len(targets)} kênh để lấy số người xem..."

        async def _runner() -> None:
            try:
                for u in targets:
                    snap = await probe_tiktok_live_room(u)
                    self.done += 1
                    if snap.get("is_live"):
                        self.live_found += 1
                    vc = int(snap.get("viewer_count") or 0)
                    if snap.get("is_live"):
                        self.last_message = f"🟢 @{u} đang LIVE ({vc:,} người xem) — đã quét {self.done}/{self.total}"
                    else:
                        self.last_message = f"Đã kiểm tra {self.done}/{self.total} kênh (phát hiện {self.live_found} phòng đang LIVE)"
                self.last_message = f"✅ Quét xong {self.done} kênh → tìm thấy {self.live_found} phòng đang LIVE!"
            except Exception as exc:
                self.last_message = f"⚠ Quét Radar dừng: {type(exc).__name__}: {exc}"

        self.task = asyncio.create_task(_runner())
        return self.status_dict()

    def start_browser_discovery(self, req: RadarBrowserDiscoverRequest) -> dict:
        if self.is_scanning:
            return self.status_dict()
        kw = req.keyword.strip()
        start_url = (
            f"https://www.tiktok.com/search/live?q={kw}"
            if kw
            else "https://www.tiktok.com/live"
        )
        self.scan_mode = "browser_feed"
        self.done = 0
        self.total = max(5, min(req.target_count, 50))
        self.live_found = 0
        self.last_message = f"🌐 Đang mở Chrome trên máy chủ tại {start_url} để săn phòng đông người xem..."

        async def _browser_runner() -> None:
            try:
                found_rooms = await discover_live_rooms(
                    target_count=self.total,
                    start_url=start_url,
                    scroll_rounds=10,
                    timeout_seconds=75,
                    foreign_idols_only=req.foreign_only,
                    profile_dir=BASE_DIR / ".browser_profile",
                )
                usernames = [r.username for r in found_rooms if r.username]
                if usernames:
                    _append_discovered_usernames(usernames)
                for r in found_rooms:
                    k = r.username.lower()
                    self.room_sources[k] = "browser_feed"
                    update_live_room_snapshot(
                        r.username,
                        {
                            "nickname": r.nickname,
                            "title": r.title,
                            "is_live": True,
                            "viewer_count": r.viewer_count if r.viewer_count is not None else 0,
                            "room_id": r.room_id,
                            "nationality_status": r.nationality_status,
                        },
                    )
                # Quét bổ sung viewer_count qua API cho các phòng từ DOM chưa có số người xem
                missing_vc = [r.username for r in found_rooms if not r.viewer_count]
                for u in missing_vc[:20]:
                    await probe_tiktok_live_room(u)

                if req.auto_add_to_pool and usernames:
                    manager.add_links("\n".join(f"https://www.tiktok.com/@{u}/live" for u in usernames))

                self.done = len(found_rooms)
                self.live_found = len(found_rooms)
                self.last_message = (
                    f"✅ Săn trình duyệt hoàn tất: gom được {len(found_rooms)} phòng đang LIVE mới!"
                    if found_rooms
                    else "⚠ Chưa bắt được phòng từ Feed — nếu cửa sổ Chrome hiện đăng nhập TikTok, hãy đăng nhập 1 lần để lần sau tự chạy mượt!"
                )
            except Exception as exc:
                self.last_message = f"❌ Lỗi mở trình duyệt săn LIVE: {type(exc).__name__}: {exc}"

        self.task = asyncio.create_task(_browser_runner())
        return self.status_dict()

    def status_dict(self) -> dict:
        return {
            "scanning": self.is_scanning,
            "scan_mode": self.scan_mode,
            "done": self.done,
            "total": self.total,
            "live_found": self.live_found,
            "last_message": self.last_message,
        }


radar_manager = LiveRadarManager()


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
    "/api/solo/start",
    "/api/solo/stop",
    "/api/solo/save-to-pool",
    "/api/radar/scan",
    "/api/radar/discover-browser",
    "/api/radar/ingest",
    "/api/radar/sync-top-to-pool",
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
    if path in _PUBLIC_PATHS or path.startswith("/api/gift-effects/video/") or not path.startswith("/api/"):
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
def get_state(request: Request, include_logs: bool = Query(default=True)) -> dict:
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
        "active_room_viewers": manager.crawler.active_room_viewers if manager.crawler and manager.is_running else {},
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


@app.get("/api/solo/state")
def get_solo_state(
    idol: str = Query(default=""),
    region_mode: str = Query(default=""),
    include_logs: bool = Query(default=True),
) -> dict:
    target = (normalize_tiktok_username(idol) if idol.strip() else "") or solo_manager.idol_username
    pool_set: set[str] = set()
    if IDOLS_FILE.exists():
        for line in IDOLS_FILE.read_text(encoding="utf-8", errors="ignore").splitlines():
            u = normalize_tiktok_username(line)
            if u:
                pool_set.add(u.lower())

    is_running = solo_manager.is_running
    active_idol = solo_manager.idol_username
    is_same_active = bool(target and active_idol and target.lower() == active_idol.lower())
    is_connected = bool(
        is_running
        and is_same_active
        and solo_manager.crawler is not None
        and solo_manager.crawler.is_idol_connected(active_idol)
    )
    if not is_connected and target and manager.is_running and manager.crawler is not None:
        is_connected = manager.crawler.is_idol_connected(target)

    c_obj = solo_manager.crawler
    session_stats = {
        "total_events": c_obj.stats.total_events if c_obj else 0,
        "seen_users": len(c_obj.stats.seen_user_ids) if c_obj else 0,
        "matched_new": c_obj.stats.matched_new_count if c_obj else 0,
        "gift_drops": c_obj.stats.total_gift_drops if c_obj else 0,
        "total_gift_coins": c_obj.stats.total_gift_coins if c_obj else 0,
    }

    room_data: dict = {
        "total_room_coins": 0,
        "top_gifters": [],
        "recent_gifts": [],
        "room_supporters": [],
        "caught_users": [],
    }
    if target:
        st = _open_storage()
        try:
            reg_mode = (region_mode.strip() or str(solo_manager.config_meta.get("region_mode") or "all"))
            top_g = st.fetch_top_gifters(limit=60, idol_username=target, region_mode=reg_mode)
            rec_g = st.fetch_recent_gifts(limit=80, idol_username=target, region_mode=reg_mode)
            sup_g = st.fetch_room_supporters(limit=60, idol_username=target, region_mode=reg_mode)
            usr_g = st.fetch_users(idol_username=target, region_mode=reg_mode, sort_by="newest", limit=80)
            coin_row = st._conn.execute(
                "SELECT COALESCE(SUM(total_coins), 0) AS c FROM gifts WHERE LOWER(idol_username) = ?",
                (target.lower(),),
            ).fetchone()
            room_data = {
                "total_room_coins": int(coin_row["c"] or 0) if coin_row else 0,
                "top_gifters": top_g,
                "recent_gifts": rec_g,
                "room_supporters": sup_g,
                "caught_users": usr_g,
            }
        finally:
            st.close()

    return {
        "running": is_running,
        "idol_username": active_idol,
        "viewing_idol": target,
        "is_connected": is_connected,
        "in_pool": bool(target and target.lower() in pool_set),
        "started_at": solo_manager.started_at,
        "config": solo_manager.config_meta,
        "last_error": solo_manager.last_error,
        "session_stats": session_stats,
        "logs": list(solo_manager.logs) if include_logs else [],
        "room_data": room_data,
    }


@app.post("/api/solo/start")
async def start_solo_crawl(req: SoloCrawlStartRequest) -> dict:
    idol = await solo_manager.start(req)
    return {"ok": True, "idol_username": idol}


@app.post("/api/solo/stop")
async def stop_solo_crawl() -> dict:
    await solo_manager.stop()
    return {"ok": True}


@app.post("/api/solo/save-to-pool")
async def save_solo_room_to_pool(req: SoloSavePoolRequest) -> dict:
    target = normalize_tiktok_username(req.idol) or solo_manager.idol_username
    if not target:
        raise HTTPException(status_code=400, detail="Chưa có tên phòng để lưu vào danh sách 24/7.")
    added = manager.add_links(f"https://www.tiktok.com/@{target}/live")
    return {"ok": True, "idol_username": target, "added": added}


@app.get("/api/radar/state")
def get_radar_state() -> dict:
    pool_list = _parse_links_blob(_read_idols_file_text())
    pool_set = {u.lower() for u in pool_list}

    pk_set: set[str] = set()
    if DISCOVERED_IDOLS_FILE.exists():
        for line in DISCOVERED_IDOLS_FILE.read_text(encoding="utf-8", errors="ignore").splitlines():
            u = normalize_tiktok_username(line)
            if u:
                pk_set.add(u.lower())

    active_247 = {u.lower() for u in (manager.crawler.active_idols if manager.is_running and manager.crawler else [])}
    active_viewers = manager.crawler.active_room_viewers if manager.is_running and manager.crawler else {}
    solo_active = solo_manager.idol_username.lower() if solo_manager.is_running and solo_manager.idol_username else ""

    st = _open_storage()
    try:
        db_rooms = {r["idol_username"].lower(): r for r in st.list_all_rooms(active_idols=list(active_247), pool_idols=pool_list)}
    finally:
        st.close()

    snapshots = get_live_room_snapshots()
    all_keys = set(pool_set) | set(pk_set) | set(db_rooms.keys()) | set(snapshots.keys())

    merged_rooms: list[dict] = []
    for k in all_keys:
        if not k:
            continue
        db_r = db_rooms.get(k) or {}
        snap = snapshots.get(k) or {}
        is_crawling = (k in active_247) or (k == solo_active)
        is_live = bool(snap.get("is_live")) or is_crawling
        vc = int(active_viewers.get(k) or snap.get("viewer_count") or 0)
        if not is_live:
            vc = 0

        src = radar_manager.room_sources.get(k) or (
            "pool" if k in pool_set else ("pk_discovered" if k in pk_set else "history")
        )
        merged_rooms.append(
            {
                "username": k,
                "nickname": str(snap.get("nickname") or ""),
                "title": str(snap.get("title") or ""),
                "avatar_url": str(snap.get("avatar_url") or ""),
                "url": f"https://www.tiktok.com/@{k}/live",
                "is_live": is_live,
                "is_crawling": is_crawling,
                "in_pool": k in pool_set,
                "source": src,
                "viewer_count": vc,
                "enter_count": int(snap.get("enter_count") or 0),
                "follower_count": snap.get("follower_count"),
                "total_coins": int(db_r.get("total_coins") or 0),
                "unique_gifters": int(db_r.get("unique_gifters") or 0),
                "user_count": int(db_r.get("user_count") or 0),
                "nationality_status": str(snap.get("nationality_status") or "unknown"),
                "detected_country": str(snap.get("detected_country") or ""),
                "checked_at": str(snap.get("checked_at") or ""),
            }
        )

    merged_rooms.sort(
        key=lambda x: (
            1 if x["is_live"] else 0,
            x["viewer_count"],
            x["enter_count"],
            x["total_coins"],
        ),
        reverse=True,
    )

    live_count = sum(1 for r in merged_rooms if r["is_live"])
    return {
        "status": radar_manager.status_dict(),
        "summary": {
            "total_known": len(merged_rooms),
            "pool_count": len(pool_set),
            "pk_discovered_count": len(pk_set - pool_set),
            "live_now_count": live_count,
        },
        "rooms": merged_rooms[:250],
    }


@app.post("/api/radar/scan")
async def start_radar_scan(req: RadarScanRequest) -> dict:
    st = radar_manager.start_api_scan(req)
    return {"ok": True, "status": st}


@app.post("/api/radar/discover-browser")
async def start_radar_browser_discover(req: RadarBrowserDiscoverRequest) -> dict:
    st = radar_manager.start_browser_discovery(req)
    return {"ok": True, "status": st}


@app.post("/api/radar/ingest")
async def ingest_radar_rooms(req: RadarIngestRequest) -> dict:
    usernames: list[str] = _parse_links_blob(req.links)
    for item in req.rooms:
        if not isinstance(item, dict):
            continue
        u = normalize_tiktok_username(str(item.get("username") or item.get("url") or ""))
        if not u:
            continue
        usernames.append(u)
        radar_manager.room_sources[u.lower()] = "extension"
        vc_raw = item.get("viewer_count")
        vc = int(vc_raw) if isinstance(vc_raw, (int, float)) and vc_raw >= 0 else None
        update_live_room_snapshot(
            u,
            {
                "nickname": str(item.get("nickname") or ""),
                "title": str(item.get("title") or ""),
                "is_live": True,
                "viewer_count": vc if vc is not None else 0,
            },
        )
    added_disc = _append_discovered_usernames(usernames)
    if req.probe_now and usernames and not radar_manager.is_scanning:
        radar_manager.start_api_scan(
            RadarScanRequest(scope="pool", limit=min(40, len(usernames) + 5), extra_links="\n".join(usernames))
        )
    return {"ok": True, "received": len(set(u.lower() for u in usernames)), "new_discovered": added_disc}


@app.post("/api/radar/sync-top-to-pool")
async def sync_top_live_rooms_to_pool(req: RadarSyncPoolRequest) -> dict:
    snapshots = get_live_room_snapshots()
    pool_list = _parse_links_blob(_read_idols_file_text())
    pool_set = {u.lower() for u in pool_list}

    st = _open_storage()
    try:
        scores = st.get_idol_performance_scores()
    finally:
        st.close()

    candidates: list[tuple[int, str]] = []
    for k, snap in snapshots.items():
        if not snap.get("is_live"):
            continue
        if snap.get("nationality_status") == "vietnamese":
            continue
        vc = int(snap.get("viewer_count") or 0)
        if vc < req.min_viewers:
            continue
        if k not in pool_set:
            candidates.append((vc, k))

    candidates.sort(reverse=True)
    picked = [k for _, k in candidates[: max(1, min(req.max_add, 40))]]

    kept_pool = list(pool_list)
    removed_dead = 0
    if req.drop_dead_zero_coins:
        filtered_pool: list[str] = []
        for u in kept_pool:
            low = u.lower()
            snap = snapshots.get(low) or {}
            if snap.get("is_live") or scores.get(low, 0) > 0:
                filtered_pool.append(u)
            else:
                removed_dead += 1
        kept_pool = filtered_pool

    if req.drop_dead_zero_coins:
        final_list = kept_pool + [u for u in picked if u.lower() not in {x.lower() for x in kept_pool}]
        if final_list:
            save_discovered_to_idols_file(
                [DiscoveredLiveRoom(username=u) for u in final_list],
                idols_file=IDOLS_FILE,
                replace=True,
            )
    if picked:
        manager.add_links("\n".join(f"https://www.tiktok.com/@{u}/live" for u in picked))

    return {
        "ok": True,
        "added": picked,
        "added_count": len(picked),
        "removed_dead": removed_dead,
        "links_text": _read_idols_file_text(),
    }


@app.get("/api/gift-effects/catalog")
async def list_gift_effects_catalog() -> dict:
    gifts = await gift_effects_manager.list_animated_gifts()
    return {"total": len(gifts), "gifts": gifts}


@app.get("/api/gift-effects/resolve")
async def resolve_gift_effect(
    effect_id: int = Query(default=0),
    gift_id: int = Query(default=0),
    gift_name: str = Query(default=""),
) -> dict:
    eid = gift_effects_manager.resolve_effect_id(
        effect_id=effect_id,
        gift_id=gift_id,
        gift_name=gift_name,
    )
    if eid <= 0:
        await gift_effects_manager.ensure_catalog_synced()
        eid = gift_effects_manager.resolve_effect_id(
            effect_id=effect_id,
            gift_id=gift_id,
            gift_name=gift_name,
        )
    if eid <= 0:
        return {"ok": False, "effect": None}
    meta = await gift_effects_manager.ensure_effect_cached(eid)
    if not meta:
        return {"ok": False, "effect": None}
    return {"ok": True, "effect": meta}


@app.get("/api/gift-effects/video/{effect_id}.mp4")
async def stream_gift_effect_mp4(effect_id: int) -> FileResponse:
    mp4_path = gift_effects_manager.get_cached_mp4_path(effect_id)
    if mp4_path is None:
        await gift_effects_manager.ensure_effect_cached(effect_id)
        mp4_path = gift_effects_manager.get_cached_mp4_path(effect_id)
    if mp4_path is None:
        raise HTTPException(status_code=404, detail="Không tìm thấy video hiệu ứng 3D của món quà này.")
    return FileResponse(
        mp4_path,
        media_type="video/mp4",
        headers={"Cache-Control": "public, max-age=604800, immutable"},
    )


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
    idol: str = "",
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
            idol_username=idol or None,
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


@app.get("/api/rooms")
def list_rooms() -> dict:
    active_idols: list[str] = []
    if manager.is_running and manager.crawler:
        active_idols = sorted(manager.crawler.active_idols)
    pool_idols: list[str] = []
    if IDOLS_FILE.exists():
        for line in IDOLS_FILE.read_text(encoding="utf-8", errors="ignore").splitlines():
            norm = normalize_tiktok_username(line)
            if norm:
                pool_idols.append(norm)
    st = _open_storage()
    try:
        rooms = st.list_all_rooms(active_idols=active_idols, pool_idols=pool_idols)
    finally:
        st.close()
    snapshots = get_live_room_snapshots()
    active_viewers = manager.crawler.active_room_viewers if manager.is_running and manager.crawler else {}
    for r in rooms:
        k = r["idol_username"].lower()
        snap = snapshots.get(k) or {}
        if snap.get("is_live"):
            r["is_live"] = True
        r["viewer_count"] = int(active_viewers.get(k) or snap.get("viewer_count") or 0) if r["is_live"] else 0
    rooms.sort(
        key=lambda x: (
            1 if x["is_live"] else 0,
            int(x.get("viewer_count") or 0),
            1 if x["in_pool"] else 0,
            x["total_coins"],
        ),
        reverse=True,
    )
    return {"total": len(rooms), "active_count": len(active_idols), "rooms": rooms}


@app.get("/api/countries")
def list_detected_countries() -> dict:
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
def list_users(
    search: str = Query(default=""),
    idol: str = Query(default=""),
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
        idol=idol,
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
def update_user_crm(user_id: str, req: UpdateCrmRequest, request: Request) -> dict:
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
def list_contacted_users(
    search: str = Query(default=""),
    contacted_by: str = Query(default="all"),
    idol: str = Query(default=""),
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
            idol_username=idol or None,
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
    idol: str = Query(default=""),
    period: str = Query(default="all"),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
) -> Response:
    st = _open_storage()
    try:
        rows = st.fetch_contacted_history(
            search=search,
            contacted_by=contacted_by,
            idol_username=idol or None,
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


class InboxReportSyncRequest(BaseModel):
    items: list[dict] = Field(default_factory=list)
    own_idols: str = ""
    sync_crm: bool = True


class InboxReportUpdateRequest(BaseModel):
    stage: Optional[str] = None
    note: Optional[str] = None
    first_message_time: Optional[str] = None
    last_message_time: Optional[str] = None
    manual_entered_live: Optional[int] = None
    manual_coins: Optional[int] = None


@app.post("/api/inbox-report/sync")
def sync_inbox_report(req: InboxReportSyncRequest, request: Request) -> dict:
    user = getattr(request.state, "user", None)
    actor = str(user["username"]) if user else "extension"
    st = _open_storage()
    try:
        res = st.save_inbox_reports_batch(
            items=req.items,
            actor=actor,
            own_idols=req.own_idols or None,
            sync_crm=req.sync_crm,
        )
    finally:
        st.close()
    return {"ok": True, **res}


@app.get("/api/inbox-report")
def get_inbox_report(
    stage: str = Query(default="all"),
    customer_tier: str = Query(default="all"),
    search: str = Query(default=""),
    own_idols: str = Query(default=""),
    only_gifted: bool = Query(default=False),
    only_need_reply: bool = Query(default=False),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    sort_by: str = Query(default="coins"),
    limit: int = Query(default=500),
) -> dict:
    st = _open_storage()
    try:
        res = st.fetch_inbox_report(
            stage=stage,
            customer_tier=customer_tier,
            search=search,
            own_idols=own_idols or None,
            only_gifted=only_gifted,
            only_need_reply=only_need_reply,
            date_from=date_from or None,
            date_to=date_to or None,
            sort_by=sort_by,
            limit=limit,
        )
    finally:
        st.close()
    return {"ok": True, **res}


class InboxReportImportRequest(BaseModel):
    filename: str = ""
    content_base64: str = ""
    own_idols: str = ""
    sync_crm: bool = True


@app.post("/api/inbox-report/import")
def import_inbox_report_file(req: InboxReportImportRequest, request: Request) -> dict:
    import base64
    from openpyxl import load_workbook

    user = getattr(request.state, "user", None)
    actor = str(user["username"]) if user else "import"
    raw_b64 = str(req.content_base64 or "").strip()
    if "," in raw_b64 and raw_b64.startswith("data:"):
        raw_b64 = raw_b64.split(",", 1)[1]
    try:
        data_bytes = base64.b64decode(raw_b64)
    except Exception:
        raise HTTPException(status_code=400, detail="File không hợp lệ (lỗi base64).")

    reverse_stage = {
        "đã nhắn - chưa rep": "sent_no_reply",
        "đã rep - chờ phản hồi": "replied_waiting",
        "khách nhắn - cần rep": "need_reply",
        "đang nói chuyện": "chatting",
        "đang thân thiết": "close_bond",
        "khóa dm": "dm_locked",
        "chưa rõ": "new_unclassified",
    }

    def _pick(row_map: dict, *names: str) -> str:
        for nm in names:
            v = row_map.get(nm.lower())
            if v is not None and str(v).strip() != "":
                return str(v).strip()
        return ""

    def _parse_int(val: str) -> int:
        digits = "".join(ch for ch in str(val or "") if ch.isdigit())
        return int(digits) if digits else 0

    rows_dicts: list[dict] = []
    fname = str(req.filename or "").lower()
    if fname.endswith(".xlsx"):
        try:
            wb = load_workbook(io.BytesIO(data_bytes), read_only=True, data_only=True)
            ws = wb["Chi tiết"] if "Chi tiết" in wb.sheetnames else wb.active
            all_rows = list(ws.iter_rows(values_only=True))
            if all_rows:
                headers = [str(h or "").strip().lower() for h in all_rows[0]]
                for r in all_rows[1:]:
                    if not r:
                        continue
                    rows_dicts.append({headers[i]: (r[i] if i < len(r) else "") for i in range(len(headers))})
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Không đọc được file Excel: {exc}")
    else:
        try:
            text = data_bytes.decode("utf-8-sig", errors="replace")
            reader = csv.DictReader(io.StringIO(text))
            for r in reader:
                rows_dicts.append({str(k or "").strip().lower(): v for k, v in r.items()})
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Không đọc được file CSV: {exc}")

    items_to_save: list[dict] = []
    for rm in rows_dicts:
        uname = _pick(rm, "username").lstrip("@").lower()
        nick = _pick(rm, "tên hiển thị", "nickname")
        if not uname and not nick:
            continue
        raw_st = _pick(rm, "trạng thái", "phan_loai").lower()
        stage_code = "new_unclassified"
        for k_lbl, k_code in reverse_stage.items():
            if k_lbl in raw_st:
                stage_code = k_code
                break
        last_who_raw = _pick(rm, "người cuối", "người nhắn cuối", "nguoi_nhan_cuoi").lower()
        last_sender = "me" if ("mình" in last_who_raw or last_who_raw == "me") else ("them" if ("khách" in last_who_raw or last_who_raw == "them") else "")
        ai_raw = _pick(rm, "điểm ai", "điểm ai thân thiết", "diem_ai_than_thiet")
        items_to_save.append({
            "platform": "tiktok",
            "username": uname,
            "nickname": nick,
            "profile_url": _pick(rm, "link tiktok", "link_profile") or (f"https://www.tiktok.com/@{uname}" if uname else ""),
            "stage": stage_code,
            "stage_manual": stage_code != "new_unclassified",
            "my_msg_count": _parse_int(_pick(rm, "tin mình", "so_tin_minh")),
            "their_msg_count": _parse_int(_pick(rm, "tin khách", "so_tin_khach")),
            "turn_count": _parse_int(_pick(rm, "số lượt", "số lượt chat", "so_luot_chat")),
            "last_sender": last_sender,
            "last_message": _pick(rm, "tin nhắn cuối", "tin_nhan_cuoi"),
            "first_message_time": _pick(rm, "bắt đầu nhắn", "ngày giờ bắt đầu nhắn", "ngay_gio_bat_dau_nhan"),
            "last_message_time": _pick(rm, "tin cuối lúc", "ngày giờ tin cuối", "ngay_gio_tin_cuoi"),
            "chat_days_count": _parse_int(_pick(rm, "số ngày nhắn", "so_ngay_nhan")),
            "message_dates": _pick(rm, "các ngày nhắn", "cac_ngay_nhan"),
            "manual_entered_live": (
                2 if "nhà mình" in _pick(rm, "đã vào live nhà mình", "đã vào live").lower()
                else (1 if "có" in _pick(rm, "đã vào live").lower() else 0)
            ),
            "manual_coins": _parse_int(_pick(rm, "xu vào live", "tổng xu", "tong_xu")),
            "manual_live_override": True,
            "dm_locked": stage_code == "dm_locked",
            "ai_bond_score": _parse_int(ai_raw) if ai_raw else None,
            "ai_reason": _pick(rm, "lý do ai", "ly_do_ai"),
            "note": _pick(rm, "ghi chú", "ghi_chu"),
        })

    if not items_to_save:
        raise HTTPException(status_code=400, detail="Không tìm thấy dòng dữ liệu hợp lệ trong file.")

    st = _open_storage()
    try:
        res = st.save_inbox_reports_batch(
            items=items_to_save,
            actor=actor,
            own_idols=req.own_idols or None,
            sync_crm=req.sync_crm,
        )
    finally:
        st.close()
    return {"ok": True, "imported": len(items_to_save), **res}


@app.delete("/api/inbox-report")
def clear_inbox_report() -> dict:
    st = _open_storage()
    try:
        deleted = st.clear_inbox_reports()
    finally:
        st.close()
    return {"ok": True, "deleted": deleted}


@app.patch("/api/inbox-report/{user_key:path}")
def update_inbox_report(user_key: str, req: InboxReportUpdateRequest, request: Request) -> dict:
    user = getattr(request.state, "user", None)
    actor = str(user["username"]) if user else "admin"
    st = _open_storage()
    try:
        ok = st.update_inbox_report_item(
            user_key=user_key,
            stage=req.stage,
            note=req.note,
            first_message_time=req.first_message_time,
            last_message_time=req.last_message_time,
            manual_entered_live=req.manual_entered_live,
            manual_coins=req.manual_coins,
            actor=actor,
        )
    finally:
        st.close()
    if not ok:
        raise HTTPException(status_code=404, detail="Không tìm thấy hội thoại trong báo cáo.")
    return {"ok": True, "actor": actor}


@app.get("/api/export/inbox-report-csv")
async def export_inbox_report_csv(
    stage: str = Query(default="all"),
    customer_tier: str = Query(default="all"),
    search: str = Query(default=""),
    own_idols: str = Query(default=""),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    sort_by: str = Query(default="coins"),
    only_gifted: bool = Query(default=False),
    only_need_reply: bool = Query(default=False),
) -> Response:
    st = _open_storage()
    try:
        res = st.fetch_inbox_report(
            stage=stage,
            customer_tier=customer_tier,
            search=search,
            own_idols=own_idols or None,
            only_gifted=only_gifted,
            only_need_reply=only_need_reply,
            date_from=date_from or None,
            date_to=date_to or None,
            sort_by=sort_by,
            limit=2000,
        )
    finally:
        st.close()

    stage_labels = {
        "sent_no_reply": "Đã nhắn - Chưa rep",
        "replied_waiting": "Đã rep - Chờ phản hồi",
        "need_reply": "Khách nhắn - Cần rep",
        "chatting": "Đang nói chuyện",
        "close_bond": "Đang thân thiết",
        "dm_locked": "Khóa DM",
        "new_unclassified": "Chưa rõ",
    }
    headers = [
        "STT", "Hạng khách", "Điểm cứng", "Trạng thái", "Username", "Tên hiển thị", "Cấp độ", "Quốc gia",
        "Tổng tin", "Tin mình", "Tin khách", "Số lượt chat", "Số ngày nhắn", "Các ngày nhắn",
        "Người nhắn cuối", "Tin nhắn cuối",
        "Ngày giờ bắt đầu nhắn", "Ngày giờ tin cuối", "Cần rep",
        "Đã vào live", "Đã vào live nhà mình", "Xu vào live", "Ước tính ($)",
        "Xu sau khi nhắn", "Quà lớn nhất", "Chi tiết quà", "Các phòng Idol",
        "Điểm AI thân thiết", "Lý do AI", "Ghi chú", "Người phụ trách",
        "Ngày giờ ghi nhận", "Link TikTok",
    ]
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(headers)
    for idx, it in enumerate(res.get("items") or [], start=1):
        st_lbl = stage_labels.get(str(it.get("stage") or ""), str(it.get("stage") or ""))
        last_who = "Mình" if it.get("last_sender") == "me" else ("Khách" if it.get("last_sender") == "them" else "")
        uname = f"@{it['username']}" if it.get("username") else ""
        dates_disp = ", ".join(f"{d[8:10]}/{d[5:7]}/{d[0:4]}" for d in (it.get("message_dates") or []) if len(d) >= 10)
        writer.writerow([
            idx, it.get("customer_tier_label") or "", int(it.get("hardness_score") or 0),
            st_lbl, uname, it.get("nickname") or "",
            it.get("gifter_level") if it.get("gifter_level") is not None else "",
            it.get("detected_country") or "",
            int(it.get("total_msgs") or 0),
            int(it.get("my_msg_count") or 0),
            int(it.get("their_msg_count") or 0),
            int(it.get("turn_count") or 0),
            int(it.get("chat_days_count") or 0),
            dates_disp,
            last_who,
            it.get("last_message") or "",
            it.get("first_message_time") or it.get("contacted_at") or "",
            it.get("last_message_time") or "",
            "Có" if it.get("need_reply") else "Không",
            "Có" if it.get("entered_live") else "Không",
            "Có" if it.get("entered_own_live") else "Không",
            int(it.get("total_coins") or 0),
            float(it.get("est_usd") or 0),
            int(it.get("coins_after_contact") or 0),
            it.get("biggest_gift") or "",
            it.get("gifts_summary") or "",
            it.get("idols") or "",
            it.get("ai_bond_score") if it.get("ai_bond_score") is not None else "",
            it.get("ai_reason") or "",
            it.get("note") or "",
            it.get("contacted_by") or "",
            it.get("scanned_at") or "",
            it.get("profile_url") or "",
        ])
    ts = datetime.now().strftime("%Y-%m-%d_%Hh%M")
    return Response(
        content=("\ufeff" + buf.getvalue()).encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="Bao_cao_inbox_{ts}.csv"'},
    )


@app.get("/api/export/inbox-report-xlsx")
async def export_inbox_report_xlsx(
    stage: str = Query(default="all"),
    customer_tier: str = Query(default="all"),
    search: str = Query(default=""),
    own_idols: str = Query(default=""),
    date_from: str = Query(default=""),
    date_to: str = Query(default=""),
    sort_by: str = Query(default="coins"),
    only_gifted: bool = Query(default=False),
    only_need_reply: bool = Query(default=False),
) -> Response:
    st = _open_storage()
    try:
        res = st.fetch_inbox_report(
            stage=stage,
            customer_tier=customer_tier,
            search=search,
            own_idols=own_idols or None,
            only_gifted=only_gifted,
            only_need_reply=only_need_reply,
            date_from=date_from or None,
            date_to=date_to or None,
            sort_by=sort_by,
            limit=2000,
        )
    finally:
        st.close()

    from openpyxl.chart import BarChart, Reference
    from openpyxl.styles import Alignment, Border, Side

    stage_labels = {
        "sent_no_reply": "Đã nhắn - Chưa rep",
        "replied_waiting": "Đã rep - Chờ phản hồi",
        "need_reply": "Khách nhắn - Cần rep",
        "chatting": "Đang nói chuyện",
        "close_bond": "Đang thân thiết",
        "dm_locked": "Khóa DM",
        "new_unclassified": "Chưa rõ",
    }
    stage_fills = {
        "sent_no_reply": "FEF3C7",
        "replied_waiting": "E0F2FE",
        "need_reply": "FFE4E6",
        "chatting": "EDE9FE",
        "close_bond": "DCFCE7",
        "dm_locked": "F1F5F9",
        "new_unclassified": "F8FAFC",
    }
    stage_text_colors = {
        "sent_no_reply": "92400E",
        "replied_waiting": "075985",
        "need_reply": "9F1239",
        "chatting": "5B21B6",
        "close_bond": "166534",
        "dm_locked": "475569",
        "new_unclassified": "64748B",
    }
    bond_fills = {
        "vip_soulmate": ("DCFCE7", "166534"),
        "close": ("FCE7F3", "9D174D"),
        "warm": ("FEF3C7", "92400E"),
        "warming": ("E0F2FE", "075985"),
        "cold": ("F1F5F9", "475569"),
    }

    thin_side = Side(style="thin", color="E2E8F0")
    med_indigo = Side(style="medium", color="0EA5E9")
    cell_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)
    hdr_fill = PatternFill(start_color="1E293B", end_color="1E293B", fill_type="solid")
    banner_fill = PatternFill(start_color="0F172A", end_color="0F172A", fill_type="solid")
    sub_fill = PatternFill(start_color="F1F5F9", end_color="F1F5F9", fill_type="solid")
    zebra_fill = PatternFill(start_color="F8FAFC", end_color="F8FAFC", fill_type="solid")
    white_fill = PatternFill(start_color="FFFFFF", end_color="FFFFFF", fill_type="solid")
    total_fill = PatternFill(start_color="E2E8F0", end_color="E2E8F0", fill_type="solid")

    hdr_font = Font(name="Segoe UI", size=10, bold=True, color="FFFFFF")
    body_font = Font(name="Segoe UI", size=10, color="1E293B")
    bold_font = Font(name="Segoe UI", size=10, bold=True, color="0F172A")
    muted_font = Font(name="Segoe UI", size=9, color="64748B")

    def _bar_str(pct: float, width: int = 10) -> str:
        filled = max(0, min(width, round((pct / 100.0) * width)))
        return "█" * filled + "░" * (width - filled)

    def _fmt_dt(raw: str) -> str:
        s = str(raw or "").strip()
        if not s:
            return ""
        if "T" in s and len(s) >= 16 and s[4:5] == "-":
            return f"{s[8:10]}/{s[5:7]}/{s[0:4]} {s[11:16]}"
        return s

    wb = Workbook()
    summary = res.get("summary") or {}
    items = list(res.get("items") or [])
    total_scanned = max(0, int(summary.get("total_scanned") or len(items)))
    total_messaged = max(0, int(summary.get("total_messaged") or 0))
    sc = summary.get("stage_counts") or {}
    s_coins = summary.get("stage_coins") or {}
    b_dist = summary.get("bond_distribution") or {}

    # ===== SHEET 1: TỔNG QUAN (Executive Dashboard) =====
    ws_sum = wb.active
    ws_sum.title = "Tổng quan"
    ws_sum.views.sheetView[0].showGridLines = False
    ws_sum.sheet_properties.tabColor = "0EA5E9"

    # Banner
    ws_sum.merge_cells("A1:H1")
    ws_sum["A1"] = "BÁO CÁO TỔNG QUAN CHĂM SÓC KHÁCH & DOANH THU XU"
    ws_sum["A1"].font = Font(name="Segoe UI", size=16, bold=True, color="FFFFFF")
    ws_sum["A1"].fill = banner_fill
    ws_sum["A1"].alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws_sum.row_dimensions[1].height = 38

    ws_sum.merge_cells("A2:H2")
    sub_parts = [f"Xuất lúc: {datetime.now().strftime('%d/%m/%Y %H:%M')}"]
    if own_idols.strip():
        sub_parts.append(f"Phòng nhà mình: {own_idols.strip()}")
    if date_from or date_to:
        sub_parts.append(f"Khoảng ngày: {date_from or '...'} → {date_to or '...'}")
    ws_sum["A2"] = "   |   ".join(sub_parts)
    ws_sum["A2"].font = Font(name="Segoe UI", size=9.5, color="475569")
    ws_sum["A2"].fill = sub_fill
    ws_sum["A2"].alignment = Alignment(horizontal="left", vertical="center", indent=1)
    ws_sum.row_dimensions[2].height = 20

    # KPI Cards (2 rows x 4 cards across A..H)
    kpi_cards = [
        ("A4:B4", "A5:B5", "A6:B6", "TIN NHẮN / ĐÃ NHẮN", f"{total_messaged:,} / {total_scanned:,}", f"Khóa DM: {int(sc.get('dm_locked') or 0):,} người", "F8FAFC", "0F172A", "64748B"),
        ("C4:D4", "C5:D5", "C6:D6", "TỶ LỆ KHÁCH PHẢN HỒI", f"{summary.get('reply_rate_pct') or 0}%", f"{int(summary.get('replied_count') or 0):,} khách đã rep", "E0F2FE", "0369A1", "0284C7"),
        ("E4:F4", "E5:F5", "E6:F6", "ĐIỂM THÂN THIẾT TB", f"{summary.get('avg_bond_score') or 0} / 100", f"Thân thiết: {int(summary.get('close_count') or 0):,} ({summary.get('close_rate_pct') or 0}%)", "FCE7F3", "BE185D", "DB2777"),
        ("G4:H4", "G5:H5", "G6:H6", "TIẾN ĐỘ CHĂM SÓC TB", f"{summary.get('avg_care_progress') or 0}%", f"Cần rep ngay: {int(summary.get('need_reply_total') or 0):,} khách", "EDE9FE", "6D28D9", "7C3AED"),
        ("A8:B8", "A9:B9", "A10:B10", "KHÁCH ĐÃ VÀO LIVE", f"{int(summary.get('entered_live_count') or 0):,}", f"Nhà mình: {int(summary.get('entered_own_live_count') or 0):,} ({summary.get('live_rate_pct') or 0}%)", "DCFCE7", "15803D", "16A34A"),
        ("C8:D8", "C9:D9", "C10:D10", "USER TẶNG XU VÀO LIVE", f"{int(summary.get('gifted_count') or 0):,}", f"Tỷ lệ chuyển đổi: {summary.get('gift_rate_pct') or 0}%", "FEF3C7", "B45309", "D97706"),
        ("E8:F8", "E9:F9", "E10:F10", "TỔNG XU VÀO LIVE", f"{int(summary.get('total_coins') or 0):,} xu", f"Ước tính ~${float(summary.get('total_est_usd') or 0):,.2f}", "FEF9C3", "A16207", "CA8A04"),
        ("G8:H8", "G9:H9", "G10:H10", "XU TỰ NHẬP", f"+{int(summary.get('total_coins_after_contact') or 0):,} xu", "Tổng hợp từ số user tự nhập", "D1FAE5", "047857", "059669"),
    ]
    ws_sum.row_dimensions[3].height = 10
    ws_sum.row_dimensions[4].height = 18
    ws_sum.row_dimensions[5].height = 28
    ws_sum.row_dimensions[6].height = 16
    ws_sum.row_dimensions[7].height = 8
    ws_sum.row_dimensions[8].height = 18
    ws_sum.row_dimensions[9].height = 28
    ws_sum.row_dimensions[10].height = 16
    ws_sum.row_dimensions[11].height = 12

    for r_lbl, r_val, r_sub, lbl, val, sub, bg_hex, val_col, accent_col in kpi_cards:
        fill = PatternFill(start_color=bg_hex, end_color=bg_hex, fill_type="solid")
        top_b = Side(style="medium", color=accent_col)
        ws_sum.merge_cells(r_lbl)
        ws_sum.merge_cells(r_val)
        ws_sum.merge_cells(r_sub)
        tl = ws_sum[r_lbl.split(":")[0]]
        vl = ws_sum[r_val.split(":")[0]]
        sl = ws_sum[r_sub.split(":")[0]]
        tl.value, vl.value, sl.value = lbl, val, sub
        tl.font = Font(name="Segoe UI", size=8.5, bold=True, color="475569")
        vl.font = Font(name="Segoe UI", size=16, bold=True, color=val_col)
        sl.font = Font(name="Segoe UI", size=8.5, color="64748B")
        tl.alignment = Alignment(horizontal="center", vertical="bottom")
        vl.alignment = Alignment(horizontal="center", vertical="center")
        sl.alignment = Alignment(horizontal="center", vertical="top")
        for rng_str, b_top, b_bot in [(r_lbl, top_b, None), (r_val, None, None), (r_sub, None, thin_side)]:
            c_start, c_end = rng_str.split(":")
            for row_cells in ws_sum[f"{c_start}:{c_end}"]:
                for cc in row_cells:
                    cc.fill = fill
                    cc.border = Border(
                        left=thin_side,
                        right=thin_side,
                        top=b_top,
                        bottom=b_bot,
                    )

    # Table 1: Phân bổ theo trạng thái (A12:F21)
    ws_sum.merge_cells("A12:F12")
    ws_sum["A12"] = "PHÂN BỔ THEO TRẠNG THÁI CHĂM SÓC"
    ws_sum["A12"].font = Font(name="Segoe UI", size=11, bold=True, color="0F172A")
    ws_sum.row_dimensions[12].height = 24

    st_headers = ["Trạng thái", "Số khách", "Tỷ trọng", "Tiến độ", "Tổng xu", "Ước tính ($)"]
    ws_sum.row_dimensions[13].height = 24
    for c_idx, h in enumerate(st_headers, start=1):
        cell = ws_sum.cell(row=13, column=c_idx, value=h)
        cell.fill = hdr_fill
        cell.font = hdr_font
        cell.border = cell_border
        cell.alignment = Alignment(horizontal="center" if c_idx > 1 else "left", vertical="center")

    denom_total = max(1, total_scanned)
    for offset, (skey, slbl) in enumerate(stage_labels.items(), start=14):
        cnt = int(sc.get(skey) or 0)
        coins = int(s_coins.get(skey) or 0)
        pct = round(cnt * 100.0 / denom_total, 1)
        ws_sum.row_dimensions[offset].height = 21
        vals = [slbl, cnt, pct / 100.0, _bar_str(pct), coins, round(coins * 0.005, 2)]
        for ci, v in enumerate(vals, start=1):
            c = ws_sum.cell(row=offset, column=ci, value=v)
            c.border = cell_border
            if ci == 1:
                c.fill = PatternFill(start_color=stage_fills.get(skey, "FFFFFF"), end_color=stage_fills.get(skey, "FFFFFF"), fill_type="solid")
                c.font = Font(name="Segoe UI", size=9.5, bold=True, color=stage_text_colors.get(skey, "0F172A"))
                c.alignment = Alignment(horizontal="left", vertical="center", indent=1)
            elif ci == 2:
                c.number_format = "#,##0"
                c.font = bold_font
                c.alignment = Alignment(horizontal="center", vertical="center")
            elif ci == 3:
                c.number_format = "0.0%"
                c.font = body_font
                c.alignment = Alignment(horizontal="center", vertical="center")
            elif ci == 4:
                c.font = Font(name="Consolas", size=9, color=stage_text_colors.get(skey, "0EA5E9"))
                c.alignment = Alignment(horizontal="center", vertical="center")
            elif ci == 5:
                c.number_format = "#,##0"
                c.font = bold_font
                c.alignment = Alignment(horizontal="right", vertical="center")
            else:
                c.number_format = "$#,##0.00"
                c.font = body_font
                c.alignment = Alignment(horizontal="right", vertical="center")

    # Total row
    tot_row = 14 + len(stage_labels)
    ws_sum.row_dimensions[tot_row].height = 22
    ws_sum.cell(row=tot_row, column=1, value="TỔNG CỘNG").font = bold_font
    ws_sum.cell(row=tot_row, column=2, value=f"=SUM(B14:B{tot_row - 1})").number_format = "#,##0"
    ws_sum.cell(row=tot_row, column=3, value=f"=SUM(C14:C{tot_row - 1})").number_format = "0.0%"
    ws_sum.cell(row=tot_row, column=4, value="")
    ws_sum.cell(row=tot_row, column=5, value=f"=SUM(E14:E{tot_row - 1})").number_format = "#,##0"
    ws_sum.cell(row=tot_row, column=6, value=f"=SUM(F14:F{tot_row - 1})").number_format = "$#,##0.00"
    for ci in range(1, 7):
        cc = ws_sum.cell(row=tot_row, column=ci)
        cc.fill = total_fill
        cc.border = cell_border
        cc.font = bold_font
        cc.alignment = Alignment(horizontal="right" if ci >= 5 else ("center" if ci > 1 else "left"), vertical="center", indent=1 if ci == 1 else 0)

    # BarChart beside/below Table 1 (placed at G12:H21? Better: cleanly below at A23:H36!)
    # Table 2: Phân bổ độ thân thiết (A23:D29)
    ws_sum.row_dimensions[22].height = 10
    ws_sum.merge_cells("A23:D23")
    ws_sum["A23"] = "PHÂN BỔ ĐỘ THÂN THIẾT (0–100)"
    ws_sum["A23"].font = Font(name="Segoe UI", size=11, bold=True, color="0F172A")
    ws_sum.row_dimensions[23].height = 24
    for ci, h in enumerate(["Mức thân thiết", "Số khách", "Tỷ trọng", "Biểu đồ"], start=1):
        cell = ws_sum.cell(row=24, column=ci, value=h)
        cell.fill = hdr_fill
        cell.font = hdr_font
        cell.border = cell_border
        cell.alignment = Alignment(horizontal="center" if ci > 1 else "left", vertical="center")
    bond_rows_meta = [
        ("vip_soulmate", "Tri kỷ / VIP (85–100)"),
        ("close", "Thân thiết (70–84)"),
        ("warm", "Ấm / Hợp gu (50–69)"),
        ("warming", "Mới quen (25–49)"),
        ("cold", "Lạnh (0–24)"),
    ]
    for idx_b, (bkey, blbl) in enumerate(bond_rows_meta, start=25):
        cnt_b = int(b_dist.get(bkey) or 0)
        pct_b = round(cnt_b * 100.0 / denom_total, 1)
        bg_b, fg_b = bond_fills[bkey]
        ws_sum.row_dimensions[idx_b].height = 21
        c1 = ws_sum.cell(row=idx_b, column=1, value=blbl)
        c1.fill = PatternFill(start_color=bg_b, end_color=bg_b, fill_type="solid")
        c1.font = Font(name="Segoe UI", size=9.5, bold=True, color=fg_b)
        c1.border = cell_border
        c1.alignment = Alignment(horizontal="left", vertical="center", indent=1)
        c2 = ws_sum.cell(row=idx_b, column=2, value=cnt_b)
        c2.number_format = "#,##0"
        c2.font = bold_font
        c2.border = cell_border
        c2.alignment = Alignment(horizontal="center", vertical="center")
        c3 = ws_sum.cell(row=idx_b, column=3, value=pct_b / 100.0)
        c3.number_format = "0.0%"
        c3.font = body_font
        c3.border = cell_border
        c3.alignment = Alignment(horizontal="center", vertical="center")
        c4 = ws_sum.cell(row=idx_b, column=4, value=_bar_str(pct_b))
        c4.font = Font(name="Consolas", size=9, color=fg_b)
        c4.border = cell_border
        c4.alignment = Alignment(horizontal="center", vertical="center")

    # Embedded native Excel BarChart
    chart = BarChart()
    chart.type = "bar"
    chart.style = 10
    chart.title = "Số khách theo trạng thái"
    chart.y_axis.title = None
    chart.x_axis.title = None
    chart.legend = None
    data_ref = Reference(ws_sum, min_col=2, min_row=13, max_row=tot_row - 1)
    cats_ref = Reference(ws_sum, min_col=1, min_row=14, max_row=tot_row - 1)
    chart.add_data(data_ref, titles_from_data=True)
    chart.set_categories(cats_ref)
    chart.width = 16.5
    chart.height = 8.2
    ws_sum.add_chart(chart, "E23")

    # Table 2B: Phân loại User Cứng & Thân thiết (A31:D36)
    tier_fills = {
        "khach_cung": ("FCE7F3", "BE185D"),
        "than_thiet": ("DCFCE7", "15803D"),
        "tiem_nang": ("E0F2FE", "0369A1"),
        "lanh_im": ("F1F5F9", "475569"),
    }
    tier_counts_sum = summary.get("tier_counts") or {}
    ws_sum.row_dimensions[30].height = 10
    ws_sum.merge_cells("A31:D31")
    ws_sum["A31"] = "PHÂN LOẠI USER CỨNG & NHẮN NHIỀU"
    ws_sum["A31"].font = Font(name="Segoe UI", size=11, bold=True, color="0F172A")
    ws_sum.row_dimensions[31].height = 24
    for ci, h in enumerate(["Hạng khách", "Số khách", "Tỷ trọng", "Biểu đồ"], start=1):
        cell = ws_sum.cell(row=32, column=ci, value=h)
        cell.fill = hdr_fill
        cell.font = hdr_font
        cell.border = cell_border
        cell.alignment = Alignment(horizontal="center" if ci > 1 else "left", vertical="center")
    tier_rows_meta = [
        ("khach_cung", "User Cứng / Ruột"),
        ("than_thiet", "Thân thiết / Nhắn nhiều"),
        ("tiem_nang", "Đang lên / Ấm"),
        ("lanh_im", "Lạnh / Ít rep"),
    ]
    for idx_t, (tkey, tlbl) in enumerate(tier_rows_meta, start=33):
        cnt_t = int(tier_counts_sum.get(tkey) or 0)
        pct_t = round(cnt_t * 100.0 / denom_total, 1)
        bg_t, fg_t = tier_fills[tkey]
        ws_sum.row_dimensions[idx_t].height = 21
        c1 = ws_sum.cell(row=idx_t, column=1, value=tlbl)
        c1.fill = PatternFill(start_color=bg_t, end_color=bg_t, fill_type="solid")
        c1.font = Font(name="Segoe UI", size=9.5, bold=True, color=fg_t)
        c1.border = cell_border
        c1.alignment = Alignment(horizontal="left", vertical="center", indent=1)
        c2 = ws_sum.cell(row=idx_t, column=2, value=cnt_t)
        c2.number_format = "#,##0"
        c2.font = bold_font
        c2.border = cell_border
        c2.alignment = Alignment(horizontal="center", vertical="center")
        c3 = ws_sum.cell(row=idx_t, column=3, value=pct_t / 100.0)
        c3.number_format = "0.0%"
        c3.font = body_font
        c3.border = cell_border
        c3.alignment = Alignment(horizontal="center", vertical="center")
        c4 = ws_sum.cell(row=idx_t, column=4, value=_bar_str(pct_t))
        c4.font = Font(name="Consolas", size=9, color=fg_t)
        c4.border = cell_border
        c4.alignment = Alignment(horizontal="center", vertical="center")

    # Table 3: Top 10 khách nổi bật (ưu tiên xu -> thân thiết)
    top_row_start = 38
    ws_sum.merge_cells(f"A{top_row_start}:H{top_row_start}")
    ws_sum[f"A{top_row_start}"] = "TOP 10 KHÁCH TIỀM NĂNG / ĐẬP XU & THÂN THIẾT NHẤT"
    ws_sum[f"A{top_row_start}"].font = Font(name="Segoe UI", size=11, bold=True, color="0F172A")
    ws_sum.row_dimensions[top_row_start].height = 24
    top_hdrs = ["#", "Username", "Trạng thái", "Thân thiết", "Tiến độ", "Tin nhắn", "Tổng xu", "Gợi ý tiếp theo"]
    for ci, h in enumerate(top_hdrs, start=1):
        cell = ws_sum.cell(row=top_row_start + 1, column=ci, value=h)
        cell.fill = hdr_fill
        cell.font = hdr_font
        cell.border = cell_border
        cell.alignment = Alignment(horizontal="center", vertical="center")
    top10 = sorted(
        items,
        key=lambda x: (int(x.get("total_coins") or 0), int(x.get("bond_score") or 0)),
        reverse=True,
    )[:10]
    for i10, it in enumerate(top10, start=1):
        rr = top_row_start + 1 + i10
        ws_sum.row_dimensions[rr].height = 20
        skey = str(it.get("stage") or "new_unclassified")
        fill_r = zebra_fill if i10 % 2 == 0 else white_fill
        u_txt = f"@{it['username']}" if it.get("username") else (it.get("nickname") or "—")
        row_v = [
            i10,
            u_txt,
            stage_labels.get(skey, skey),
            f"{int(it.get('bond_score') or 0)} ({it.get('bond_label') or ''})",
            int(it.get("care_progress") or 0) / 100.0,
            f"{int(it.get('my_msg_count') or 0)} / {int(it.get('their_msg_count') or 0)}",
            int(it.get("total_coins") or 0),
            it.get("next_action") or "",
        ]
        for ci, v in enumerate(row_v, start=1):
            c = ws_sum.cell(row=rr, column=ci, value=v)
            c.border = cell_border
            c.fill = PatternFill(start_color=stage_fills.get(skey, "FFFFFF"), end_color=stage_fills.get(skey, "FFFFFF"), fill_type="solid") if ci == 3 else fill_r
            c.font = Font(name="Segoe UI", size=9.5, bold=(ci in (2, 3, 7)), color=stage_text_colors.get(skey, "0F172A") if ci == 3 else "1E293B")
            if ci == 5:
                c.number_format = "0%"
            elif ci == 7:
                c.number_format = "#,##0"
            c.alignment = Alignment(horizontal="right" if ci == 7 else ("center" if ci in (1, 4, 5, 6) else "left"), vertical="center")
            if ci == 2 and it.get("profile_url"):
                c.hyperlink = it["profile_url"]
                c.font = Font(name="Segoe UI", size=9.5, bold=True, color="2563EB", underline="single")

    for col_ltr, width in [("A", 24), ("B", 18), ("C", 18), ("D", 16), ("E", 16), ("F", 15), ("G", 15), ("H", 22)]:
        ws_sum.column_dimensions[col_ltr].width = width
    ws_sum.page_setup.orientation = ws_sum.ORIENTATION_LANDSCAPE
    ws_sum.page_setup.fitToWidth = 1
    ws_sum.page_setup.fitToHeight = 0
    ws_sum.sheet_properties.pageSetUpPr.fitToPage = True

    def _populate_detail_sheet(ws_target, rows_list: list[dict], tab_color: str) -> None:
        ws_target.sheet_properties.tabColor = tab_color
        detail_headers = [
            ("#", 5.5), ("Hạng khách", 21), ("Điểm cứng", 10), ("Trạng thái", 21),
            ("Username", 20), ("Tên hiển thị", 19), ("Cấp", 7), ("Nước", 8),
            ("Thân thiết", 11), ("Mức độ", 14), ("Tiến độ", 10), ("Gợi ý tiếp theo", 21),
            ("Tổng tin", 9), ("Mình", 7), ("Khách", 7), ("Lượt", 7),
            ("Số ngày nhắn", 12), ("Các ngày nhắn", 22), ("Cuối", 8), ("Tin nhắn cuối", 36),
            ("Bắt user lúc", 18), ("Bắt đầu nhắn", 18), ("Tốc độ", 11), ("Tin cuối lúc", 17),
            ("Cần rep", 9), ("Vào live", 9), ("Nhà mình", 10), ("Xu vào live", 12),
            ("Ước tính ($)", 12), ("Xu sau nhắn", 12), ("Quà chính", 19),
            ("Chi tiết quà", 26), ("Phòng Idol", 20), ("AI", 7),
            ("Lý do AI", 22), ("Ghi chú", 26), ("Phụ trách", 12), ("Link TikTok", 28),
        ]
        ws_target.row_dimensions[1].height = 28
        for col_i, (h, w) in enumerate(detail_headers, start=1):
            cell = ws_target.cell(row=1, column=col_i, value=h)
            cell.fill = hdr_fill
            cell.font = hdr_font
            cell.border = Border(left=thin_side, right=thin_side, top=med_indigo, bottom=med_indigo)
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            ws_target.column_dimensions[cell.column_letter].width = w

        for r_i, it in enumerate(rows_list, start=2):
            ws_target.row_dimensions[r_i].height = 22
            skey = str(it.get("stage") or "new_unclassified")
            st_lbl = stage_labels.get(skey, skey)
            ctier = str(it.get("customer_tier") or "lanh_im")
            t_bg, t_fg = tier_fills.get(ctier, ("F1F5F9", "475569"))
            btier = str(it.get("bond_tier") or "cold")
            b_bg, b_fg = bond_fills.get(btier, ("F1F5F9", "475569"))
            last_who = "Mình" if it.get("last_sender") == "me" else ("Khách" if it.get("last_sender") == "them" else "")
            uname = f"@{it['username']}" if it.get("username") else ""
            base_fill = zebra_fill if r_i % 2 == 1 else white_fill
            dates_disp = ", ".join(f"{d[8:10]}/{d[5:7]}/{d[0:4]}" for d in (it.get("message_dates") or []) if len(d) >= 10)
            row_vals = [
                r_i - 1,
                it.get("customer_tier_label") or "",
                int(it.get("hardness_score") or 0),
                st_lbl, uname, it.get("nickname") or "",
                it.get("gifter_level") if it.get("gifter_level") is not None else "",
                it.get("detected_country") or "",
                int(it.get("bond_score") or 0),
                it.get("bond_label") or "",
                int(it.get("care_progress") or 0) / 100.0,
                it.get("next_action") or "",
                int(it.get("total_msgs") or 0),
                int(it.get("my_msg_count") or 0),
                int(it.get("their_msg_count") or 0),
                int(it.get("turn_count") or 0),
                int(it.get("chat_days_count") or 0),
                dates_disp,
                last_who,
                it.get("last_message") or "",
                _fmt_dt(it.get("user_first_seen_at") or ""),
                _fmt_dt(it.get("first_message_time") or it.get("contacted_at") or ""),
                it.get("contact_speed_label") or "",
                _fmt_dt(it.get("last_message_time") or ""),
                "Có" if it.get("need_reply") else "Không",
                "Có" if it.get("entered_live") else "Không",
                "Có" if it.get("entered_own_live") else "Không",
                int(it.get("total_coins") or 0),
                float(it.get("est_usd") or 0),
                int(it.get("coins_after_contact") or 0),
                it.get("biggest_gift") or "",
                it.get("gifts_summary") or "",
                it.get("idols") or "",
                it.get("ai_bond_score") if it.get("ai_bond_score") is not None else "",
                it.get("ai_reason") or "",
                it.get("note") or "",
                it.get("contacted_by") or "",
                it.get("profile_url") or "",
            ]
            for c_i, val in enumerate(row_vals, start=1):
                cell = ws_target.cell(row=r_i, column=c_i, value=val)
                cell.border = cell_border
                cell.fill = base_fill
                cell.font = body_font
                if c_i in (1, 3, 7, 8, 9, 11, 13, 14, 15, 16, 17, 19, 23, 25, 26, 27, 34):
                    cell.alignment = Alignment(horizontal="center", vertical="center")
                elif c_i in (28, 29, 30):
                    cell.alignment = Alignment(horizontal="right", vertical="center")
                elif c_i in (18, 20, 36):
                    cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)
                else:
                    cell.alignment = Alignment(horizontal="left", vertical="center")

                if c_i == 2:
                    cell.fill = PatternFill(start_color=t_bg, end_color=t_bg, fill_type="solid")
                    cell.font = Font(name="Segoe UI", size=9.5, bold=True, color=t_fg)
                elif c_i == 4:
                    cell.fill = PatternFill(start_color=stage_fills.get(skey, "FFFFFF"), end_color=stage_fills.get(skey, "FFFFFF"), fill_type="solid")
                    cell.font = Font(name="Segoe UI", size=9.5, bold=True, color=stage_text_colors.get(skey, "0F172A"))
                elif c_i == 10:
                    cell.fill = PatternFill(start_color=b_bg, end_color=b_bg, fill_type="solid")
                    cell.font = Font(name="Segoe UI", size=9.5, bold=True, color=b_fg)
                elif c_i == 11:
                    cell.number_format = "0%"
                    cell.font = bold_font
                elif c_i == 25 and val == "Có":
                    cell.fill = PatternFill(start_color="FFE4E6", end_color="FFE4E6", fill_type="solid")
                    cell.font = Font(name="Segoe UI", size=9.5, bold=True, color="BE123C")
                elif c_i in (28, 30):
                    cell.number_format = "#,##0"
                    if val:
                        cell.font = bold_font
                elif c_i == 29:
                    cell.number_format = "$#,##0.00"
                elif c_i == 38 and isinstance(val, str) and val.startswith("http"):
                    cell.hyperlink = val
                    cell.font = Font(name="Segoe UI", size=9.5, color="2563EB", underline="single")

        ws_target.freeze_panes = "F2"
        ws_target.auto_filter.ref = f"A1:AL{max(1, len(rows_list) + 1)}"
        ws_target.page_setup.orientation = ws_target.ORIENTATION_LANDSCAPE
        ws_target.page_setup.fitToWidth = 1
        ws_target.page_setup.fitToHeight = 0
        ws_target.sheet_properties.pageSetUpPr.fitToPage = True

    # ===== SHEET 2: CẦN CHĂM NGAY (Action Queue) =====
    priority_items = [
        it for it in items
        if it.get("need_reply") or it.get("stage") in ("need_reply", "close_bond") or int(it.get("total_coins") or 0) > 0
    ]
    priority_items.sort(
        key=lambda x: (1 if x.get("need_reply") else 0, int(x.get("total_coins") or 0), int(x.get("bond_score") or 0)),
        reverse=True,
    )
    ws_action = wb.create_sheet(title="Cần chăm ngay")
    _populate_detail_sheet(ws_action, priority_items, "F43F5E")

    # ===== SHEET 3: CHI TIẾT (All conversations) =====
    ws_all = wb.create_sheet(title="Chi tiết")
    _populate_detail_sheet(ws_all, items, "10B981")

    out = io.BytesIO()
    wb.save(out)
    ts = datetime.now().strftime("%Y-%m-%d_%Hh%M")
    return Response(
        content=out.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="Bao_cao_inbox_{ts}.xlsx"'},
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
def get_top_gifters(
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
def get_recent_gifts(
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
def get_gifter_profile(user_id: str) -> dict:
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
def get_idol_rankings(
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
def get_room_supporters(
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
def get_potential_leads(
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
    idol: str = Query(default=""),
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
            idol_username=idol or None,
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
    gender: str = Query(default="all"),
    idol: str = Query(default=""),
    exclude_creators: bool = Query(default=False),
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
            country=country or None,
            gender=gender or None,
            idol_username=idol or None,
            exclude_creators=exclude_creators,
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
    idol: str = Query(default=""),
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
) -> Response:
    rows = _query_filtered_users(
        search=search,
        idol=idol,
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
                idol=str(filters.get("idol") or ""),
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
            idol_username=str(filters.get("idol") or "") or None,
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
