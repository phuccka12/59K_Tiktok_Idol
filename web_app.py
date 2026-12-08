from __future__ import annotations

import asyncio
import csv
import io
import json
import os
import re
from collections import deque
from datetime import datetime
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, Response, StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from pydantic import BaseModel

from src.crawler import CrawlConfig, TikTokLiveLevelCrawler
from src.discoverer import DiscoveredLiveRoom, save_discovered_to_idols_file
from src.extractor import normalize_tiktok_username
from src.models import EXPORT_COLUMNS
from src.storage import ProfileStorage

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent
OUTPUT_DIR = BASE_DIR / "output"
IDOLS_FILE = BASE_DIR / "idols.txt"
ENV_FILE = BASE_DIR / ".env"
HTML_FILE = BASE_DIR / "web" / "index.html"
DEFAULT_DB = OUTPUT_DIR / "tiktok_users_lv21_27_foreign_strict.db"

app = FastAPI(title="TikTok Live Crawler Manager")


class CrawlStartRequest(BaseModel):
    links: str = ""
    min_level: int = 21
    max_level: int = 27
    region_mode: str = "foreign_strict"
    verified_public_only: bool = True
    auto_pk: bool = True
    watch_clipboard: bool = True
    continuous_rotate: bool = True
    room_max_minutes: int = 30
    max_rooms: int = 5
    sign_api_key: str = ""


class AddLinksRequest(BaseModel):
    links: str


class UpdateCrmRequest(BaseModel):
    contacted: Optional[bool] = None
    note: Optional[str] = None


class CrawlerManager:
    def __init__(self) -> None:
        self.crawler: Optional[TikTokLiveLevelCrawler] = None
        self.task: Optional[asyncio.Task] = None
        self.logs: deque[str] = deque(maxlen=150)
        self.subscribers: set[asyncio.Queue[str]] = set()
        self.current_db_path: Path = DEFAULT_DB
        self.started_at: Optional[str] = None
        self.last_error: str = ""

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


def _save_sign_api_key_to_env(key: str) -> None:
    lines: list[str] = []
    replaced = False
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("SIGN_API_KEY="):
                lines.append(f"SIGN_API_KEY={key}")
                replaced = True
            else:
                lines.append(line)
    if not replaced:
        lines.append(f"SIGN_API_KEY={key}")
    ENV_FILE.write_text("\n".join(lines) + "\n", encoding="utf-8")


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
        _refreshed_db_paths.add(key)
    return st


@app.get("/", response_class=HTMLResponse)
async def index() -> HTMLResponse:
    if not HTML_FILE.exists():
        raise HTTPException(status_code=500, detail="Không tìm thấy file web/index.html")
    return HTMLResponse(HTML_FILE.read_text(encoding="utf-8"))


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
async def get_state() -> dict:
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
    finally:
        st.close()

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
        "contacted_count": contacted_count,
        "uncontacted_count": db_total - contacted_count,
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
        "logs": list(manager.logs),
        "idols_text": _read_idols_file_text(),
        "has_sign_key": bool(os.getenv("SIGN_API_KEY", "").strip()),
        "db_file": str(manager.get_db_path().name),
        "last_error": manager.last_error,
    }


@app.post("/api/start")
async def start_crawl(req: CrawlStartRequest) -> dict:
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


def _query_filtered_users(
    search: str = "",
    contacted: str = "all",
    has_contact: bool = False,
    only_today: bool = False,
    min_level: Optional[int] = None,
    max_level: Optional[int] = None,
) -> list[dict]:
    contacted_bool: Optional[bool] = None
    if contacted == "yes":
        contacted_bool = True
    elif contacted == "no":
        contacted_bool = False

    date_prefix = datetime.now().strftime("%Y-%m-%d") if only_today else None
    st = _open_storage()
    try:
        return st.fetch_users(
            min_level=min_level,
            max_level=max_level,
            contacted=contacted_bool,
            has_contact=has_contact,
            date_prefix=date_prefix,
            search=search or None,
        )
    finally:
        st.close()


@app.get("/api/users")
async def list_users(
    search: str = Query(default=""),
    contacted: str = Query(default="all"),
    has_contact: bool = Query(default=False),
    only_today: bool = Query(default=False),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
) -> dict:
    rows = _query_filtered_users(
        search=search,
        contacted=contacted,
        has_contact=has_contact,
        only_today=only_today,
        min_level=min_level,
        max_level=max_level,
    )
    return {"total": len(rows), "users": rows}


@app.patch("/api/users/{user_id}")
async def update_user_crm(user_id: str, req: UpdateCrmRequest) -> dict:
    st = _open_storage()
    try:
        ok = st.update_crm(user_id=user_id, contacted=req.contacted, note=req.note)
    finally:
        st.close()
    if not ok:
        raise HTTPException(status_code=404, detail="Không tìm thấy user.")
    return {"ok": True}


@app.delete("/api/users/{user_id}")
async def delete_user(user_id: str) -> dict:
    st = _open_storage()
    try:
        st.delete_user(user_id)
    finally:
        st.close()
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
        )
    finally:
        st.close()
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
        )
    finally:
        st.close()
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


@app.get("/api/idols/rankings")
async def get_idol_rankings(limit: int = Query(default=100)) -> dict:
    st = _open_storage()
    try:
        rows = st.fetch_idol_rankings(limit=limit)
    finally:
        st.close()
    return {"total": len(rows), "idols": rows}


@app.get("/api/room-supporters")
async def get_room_supporters(
    limit: int = Query(default=100),
    idol: str = Query(default=""),
    min_score: int = Query(default=0),
    region_mode: str = Query(default="all"),
) -> dict:
    st = _open_storage()
    try:
        rows = st.fetch_room_supporters(
            limit=limit,
            idol_username=idol or None,
            min_score=min_score,
            region_mode=region_mode,
        )
    finally:
        st.close()
    return {"total": len(rows), "supporters": rows}


@app.get("/api/export/idols-csv")
async def export_idols_csv() -> Response:
    st = _open_storage()
    try:
        rows = st.fetch_idol_rankings(limit=200)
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
) -> Response:
    st = _open_storage()
    try:
        rows = st.fetch_room_supporters(
            limit=500,
            idol_username=idol or None,
            min_score=min_score,
            region_mode=region_mode,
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
    region_mode: str = Query(default="foreign_strict"),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
    min_coins: int = Query(default=0),
    min_idols: int = Query(default=0),
    min_days: int = Query(default=0),
    only_public: bool = Query(default=False),
    tier: str = Query(default="all"),
    only_uncontacted: bool = Query(default=False),
    has_contact: bool = Query(default=False),
    limit: int = Query(default=200),
) -> dict:
    st = _open_storage()
    try:
        rows = st.fetch_potential_leads(
            period=period,
            region_mode=region_mode,
            min_level=min_level,
            max_level=max_level,
            min_coins=min_coins,
            min_idols=min_idols,
            min_days=min_days,
            only_public=only_public,
            tier=tier,
            only_uncontacted=only_uncontacted,
            has_contact=has_contact,
            limit=limit,
        )
    finally:
        st.close()
    return {"total": len(rows), "leads": rows}


@app.get("/api/export/leads-csv")
async def export_leads_csv(
    period: str = Query(default="month"),
    region_mode: str = Query(default="foreign_strict"),
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
    min_coins: int = Query(default=0),
    min_idols: int = Query(default=0),
    min_days: int = Query(default=0),
    only_public: bool = Query(default=False),
    tier: str = Query(default="all"),
    only_uncontacted: bool = Query(default=False),
    has_contact: bool = Query(default=False),
) -> Response:
    st = _open_storage()
    try:
        rows = st.fetch_potential_leads(
            period=period,
            region_mode=region_mode,
            min_level=min_level,
            max_level=max_level,
            min_coins=min_coins,
            min_idols=min_idols,
            min_days=min_days,
            only_public=only_public,
            tier=tier,
            only_uncontacted=only_uncontacted,
            has_contact=has_contact,
            limit=500,
        )
    finally:
        st.close()
    cols = [
        "lead_score", "tier_label", "lead_reasons", "user_id", "username", "nickname",
        "gifter_level", "effective_coins", "est_usd", "period_gifts", "idol_count", "active_days",
        "gifts_summary", "biggest_gift",
        "nationality_status", "detected_country", "privacy_status", "contact_in_bio",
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
    min_level: Optional[int] = Query(default=None),
    max_level: Optional[int] = Query(default=None),
) -> Response:
    rows = _query_filtered_users(
        search=search,
        contacted=contacted,
        has_contact=has_contact,
        only_today=only_today,
        min_level=min_level,
        max_level=max_level,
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


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("web_app:app", host="127.0.0.1", port=8000, reload=False)
