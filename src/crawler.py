from __future__ import annotations

import asyncio
from collections import OrderedDict, deque
from dataclasses import dataclass, field
from datetime import datetime
from json import JSONDecodeError
from pathlib import Path
import re
import time
from typing import Any, Callable, Optional

import httpx
from rich.console import Console
from rich.table import Table
from TikTokLive import TikTokLiveClient
from TikTokLive.client.errors import (
    AgeRestrictedError,
    SignAPIError,
    SignatureRateLimitError,
    UserNotFoundError,
    UserOfflineError,
)
from TikTokLive.client.web.routes.fetch_room_id_api import FetchRoomIdAPIRoute
from TikTokLive.client.web.web_settings import WebDefaults
from TikTokLive.events import (
    BarrageEvent,
    CommentEvent,
    ConnectEvent,
    DisconnectEvent,
    EnvelopeEvent,
    FollowEvent,
    GiftEvent,
    JoinEvent,
    LikeEvent,
    LinkEvent,
    LinkMicArmiesEvent,
    LinkMicBattleEvent,
    LiveEndEvent,
    RoomUserSeqEvent,
    ShareEvent,
)

from src.clipboard_watcher import (
    extract_tiktok_usernames_from_text,
    read_clipboard_text,
    resolve_short_tiktok_url,
)
from src.discoverer import DiscoveredLiveRoom, save_discovered_to_idols_file
from src.enricher import PublicProfileEnricher
from src.gift_effects import gift_effects_manager
from src.extractor import (
    extract_cohost_opponents,
    extract_gift_icon_url,
    extract_pk_opponents,
    extract_user_profile,
    matches_level_range,
    normalize_tiktok_username,
    summarize_user_badges_for_debug,
)
from src.foreign_filter import (
    NationalityAssessment,
    classify_user_nationality,
    matches_foreign_filter,
)
from src.models import UserProfile, utc_now_iso
from src.storage import ProfileStorage


@dataclass
class CrawlConfig:
    idols: list[str]
    min_level: int = 21
    max_level: int = 27
    output_dir: Path = Path("output")
    db_name: str = ""
    export_prefix: str = ""
    sign_api_key: Optional[str] = None
    enrich_profile: bool = False
    enrich_delay: float = 1.5
    duration_seconds: int = 0
    retry_offline_seconds: int = 0
    export_interval_seconds: int = 30
    save_all_levels: bool = False
    debug_levels: int = 0
    auto_pk: bool = False
    max_rooms: int = 5
    region_mode: str = "foreign_strict"
    public_only: bool = True
    verified_public_only: bool = True
    watch_clipboard: bool = False
    idols_file: Optional[Path] = None
    continuous_rotate: bool = True
    room_max_minutes: int = 45
    idol_cooldown_minutes: int = 10

    def __post_init__(self) -> None:
        self.idols = [u for u in (normalize_tiktok_username(x) for x in self.idols) if u]
        self.output_dir = Path(self.output_dir)
        region_tag = f"_{self.region_mode}" if self.region_mode != "all" else ""
        suffix = f"lv{self.min_level}_{self.max_level}{region_tag}"
        if not self.db_name:
            self.db_name = f"tiktok_users_{suffix}.db"
        if not self.export_prefix:
            ts = datetime.now().strftime("%Y-%m-%d_%Hh%M")
            self.export_prefix = f"tiktok_users_{ts}_{suffix}"


@dataclass
class CrawlStats:
    total_events: int = 0
    seen_user_ids: set[str] = field(default_factory=set)
    seen_with_level: set[str] = field(default_factory=set)
    matched_new_count: int = 0
    matched_updated_count: int = 0
    skipped_vietnamese_count: int = 0
    skipped_unknown_region_count: int = 0
    skipped_private_count: int = 0
    skipped_unverified_privacy_count: int = 0
    enriched_count: int = 0
    debug_printed: int = 0
    total_gift_drops: int = 0
    total_gift_coins: int = 0
    discovered_pk_idols: set[str] = field(default_factory=set)


@dataclass
class PendingGiftStreak:
    profile: UserProfile
    idol_username: str
    gift_id: int
    gift_name: str
    gift_icon_url: str
    unit_coins: int
    max_repeat: int
    dedupe_key: str
    last_ts: float
    effect_id: int = 0
    last_emit_ts: float = 0.0


@dataclass
class RoomSessionMetrics:
    connected_at: float = field(default_factory=time.monotonic)
    viewer_count: int = 0
    coins_seen: int = 0
    target_level_seen: int = 0
    vn_users_seen: int = 0
    foreign_users_seen: int = 0
    last_big_gift_ts: float = 0.0


_LOOP_LOCKS: dict[int, tuple[asyncio.Lock, asyncio.Lock]] = {}
_GLOBAL_SIGN_PAUSE_UNTIL: float = 0.0
_LIVE_ROOM_SNAPSHOTS: dict[str, dict[str, Any]] = {}


def get_live_room_snapshots() -> dict[str, dict[str, Any]]:
    return dict(_LIVE_ROOM_SNAPSHOTS)


def update_live_room_snapshot(username: str, patch: dict[str, Any]) -> dict[str, Any]:
    clean = (normalize_tiktok_username(username) or username).strip().lower()
    if not clean:
        return {}
    cur = dict(_LIVE_ROOM_SNAPSHOTS.get(clean) or {"username": clean})
    for k, v in patch.items():
        if v is not None and v != "":
            cur[k] = v
        elif k in ("is_live", "viewer_count", "enter_count"):
            cur[k] = v
    cur["username"] = clean
    cur["checked_at"] = utc_now_iso()
    _LIVE_ROOM_SNAPSHOTS[clean] = cur
    return cur


def _extract_snapshot_from_room_api(idol_username: str, data: dict[str, Any]) -> dict[str, Any]:
    user = data.get("user") or {}
    stats = data.get("stats") or {}
    live_room = data.get("liveRoom") or {}
    lr_stats = live_room.get("liveRoomStats") or {}
    status = int(live_room.get("status") or 0)
    is_live = status == 2
    vc = int(lr_stats.get("userCount") or 0) if is_live else 0
    enter_cnt = int(lr_stats.get("enterCount") or 0)
    followers = stats.get("followerCount")
    nickname = str(user.get("nickname") or "").strip()
    title = str(live_room.get("title") or "").strip()
    avatar = str(user.get("avatarThumb") or user.get("avatarMedium") or live_room.get("squareCoverImg") or "").strip()
    room_id_raw = user.get("roomId") or live_room.get("roomId")
    assess = classify_user_nationality(
        username=idol_username,
        nickname=nickname,
        bio=f"{user.get('signature') or ''} {title}",
        avatar_url=avatar,
        account_region=str(user.get("region") or ""),
    )
    return update_live_room_snapshot(
        idol_username,
        {
            "nickname": nickname,
            "title": title,
            "avatar_url": avatar,
            "is_live": is_live,
            "viewer_count": vc,
            "enter_count": enter_cnt,
            "follower_count": int(followers) if isinstance(followers, int) else None,
            "room_id": int(room_id_raw) if room_id_raw else None,
            "start_time": int(live_room.get("startTime") or 0),
            "nationality_status": assess.status,
            "detected_country": assess.detected_country,
        },
    )


async def probe_tiktok_live_room(idol_username: str) -> dict[str, Any]:
    """Kiểm tra trực tiếp 1 phòng có đang LIVE không + lấy số người đang xem (viewer_count), tiêu đề, follower."""
    clean = normalize_tiktok_username(idol_username)
    if not clean:
        return {}
    connect_lock, _ = _get_global_locks()
    client = TikTokLiveClient(unique_id=f"@{clean}")
    try:
        async with connect_lock:
            try:
                resp = await FetchRoomIdAPIRoute.fetch_user_room_data(client.web, clean)
                await asyncio.sleep(0.45)
                data = resp.get("data") or {}
                if data:
                    return _extract_snapshot_from_room_api(clean, data)
            except Exception:
                pass
            fb_rid, fb_status = await _fetch_room_id_from_html_fallback(clean)
            await asyncio.sleep(0.45)
            is_live = bool(fb_rid and (fb_status is None or fb_status == 2))
            assess = classify_user_nationality(username=clean)
            return update_live_room_snapshot(
                clean,
                {
                    "is_live": is_live,
                    "room_id": fb_rid,
                    "viewer_count": _LIVE_ROOM_SNAPSHOTS.get(clean.lower(), {}).get("viewer_count", 0) if is_live else 0,
                    "nationality_status": assess.status,
                    "detected_country": assess.detected_country,
                },
            )
    finally:
        try:
            await client.web.close()
        except Exception:
            pass


def _get_global_locks() -> tuple[asyncio.Lock, asyncio.Lock]:
    loop = asyncio.get_running_loop()
    lid = id(loop)
    pair = _LOOP_LOCKS.get(lid)
    if pair is None:
        pair = (asyncio.Lock(), asyncio.Lock())
        _LOOP_LOCKS[lid] = pair
    return pair


async def _fetch_room_id_from_html_fallback(idol_username: str) -> tuple[Optional[int], Optional[int]]:
    """
    Fallback lấy (room_id, live_status) trực tiếp từ HTML trang /@idol/live khi API JSON
    /api-live/user/room/ của TikTok trả về chuỗi rỗng (gây JSONDecodeError).
    """
    url = f"https://www.tiktok.com/@{idol_username}/live"
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        ),
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
    }
    try:
        async with httpx.AsyncClient(timeout=8.0, follow_redirects=True, headers=headers) as hc:
            resp = await hc.get(url)
            if resp.status_code != 200 or not resp.text:
                return None, None
            html = resp.text
            m_room = re.search(r'"roomId"\s*:\s*"(\d{10,25})"', html)
            if not m_room:
                return None, None
            rid = int(m_room.group(1))
            # Tìm status gần liveRoomInfo / liveRoom (2 = đang live, 4 = đã tắt live)
            m_status = re.search(r'"liveRoom[^"]*"\s*:\s*\{[^{}]{0,600}?"status"\s*:\s*(\d+)', html)
            if not m_status:
                m_status = re.search(r'"LiveRoomInfo"\s*:\s*\{[^{}]{0,600}?"status"\s*:\s*(\d+)', html)
            status = int(m_status.group(1)) if m_status else 2
            return rid, status
    except Exception:
        return None, None


class TikTokLiveLevelCrawler:
    """Theo dõi 1 hoặc nhiều phòng live idol và lọc profile user theo khoảng cấp độ."""

    def __init__(
        self,
        config: CrawlConfig,
        console: Optional[Console] = None,
        log_sink: Optional[Callable[[str], None]] = None,
        event_sink: Optional[Callable[[str, dict[str, Any]], None]] = None,
    ) -> None:
        self.config = config
        self.console = console or Console()
        self._log_sink = log_sink
        self._event_sink = event_sink
        self.stats = CrawlStats()
        self.storage = ProfileStorage(config.output_dir / config.db_name)
        self._saved_user_ids: set[str] = self.storage.get_all_user_ids()
        self._last_supporter_scores: dict[tuple[str, str], tuple[int, int]] = {}
        self._seen_gift_order_ids: deque[str] = deque(maxlen=15000)
        self._seen_gift_order_set: set[str] = set()
        self._active_streaks: dict[tuple[str, str, int, int], PendingGiftStreak] = {}
        self._room_metrics: dict[str, RoomSessionMetrics] = {}
        self._stop_event = asyncio.Event()
        self._clients: list[TikTokLiveClient] = []
        self._clients_by_idol: dict[str, TikTokLiveClient] = {}
        self._watcher_tasks: set[asyncio.Task] = set()
        self._known_idols: set[str] = {u.lower() for u in config.idols}
        self._active_idols: set[str] = set()
        self._idol_scores: dict[str, int] = self.storage.get_idol_performance_scores()
        prioritized_idols = sorted(
            config.idols,
            key=lambda u: self._idol_scores.get(u.lower(), 0),
            reverse=True,
        )
        self._idol_pool: deque[str] = deque(prioritized_idols)
        self._idol_cooldown_until: dict[str, float] = {}
        self._idol_offline_strikes: dict[str, int] = {}
        self._room_id_hints: dict[str, int] = {}
        self._connect_lock = asyncio.Lock()
        self._sign_lock = asyncio.Lock()
        self._sign_pause_until: float = 0.0
        self._enrich_queue: asyncio.Queue[UserProfile] = asyncio.Queue(maxsize=2500)
        self._queued_verify_ids: OrderedDict[str, bool] = OrderedDict()
        self._gifter_enrich_queue: asyncio.Queue[UserProfile] = asyncio.Queue(maxsize=2500)
        self._queued_gifter_enrich_ids: OrderedDict[str, bool] = OrderedDict()
        self._enrich_enabled = bool(config.enrich_profile or config.verified_public_only)
        self._dirty_for_export = False
        self._discovered_idols_path = config.output_dir / "discovered_idols.txt"

        if config.sign_api_key:
            WebDefaults.tiktok_sign_api_key = config.sign_api_key.strip()

    def _emit_event(self, event_type: str, payload: dict[str, Any]) -> None:
        if self._event_sink is not None:
            try:
                self._event_sink(event_type, payload)
            except Exception:
                pass

    def _delete_if_saved(self, user_id: str) -> None:
        if user_id in self._saved_user_ids:
            self.storage.delete_user(user_id)
            self._saved_user_ids.discard(user_id)

    def _log(self, msg: str) -> None:
        self.console.print(msg)
        if self._log_sink is not None or self._event_sink is not None:
            plain = re.sub(r"\[/?[a-zA-Z0-9 _#]+\]", "", msg)
            line = f"[{datetime.now().strftime('%H:%M:%S')}] {plain}"
            if self._log_sink is not None:
                self._log_sink(line)
            self._emit_event("log", {"line": line})

    def request_stop(self) -> None:
        self._stop_event.set()

    @property
    def active_idols(self) -> list[str]:
        return sorted(self._active_idols)

    @property
    def active_room_viewers(self) -> dict[str, int]:
        out: dict[str, int] = {}
        for k in self._active_idols:
            rm = self._room_metrics.get(k)
            vc = (rm.viewer_count if rm and rm.viewer_count > 0 else 0) or int(
                _LIVE_ROOM_SNAPSHOTS.get(k, {}).get("viewer_count") or 0
            )
            out[k] = vc
        return out

    def is_idol_connected(self, raw_idol: str) -> bool:
        key = (normalize_tiktok_username(raw_idol) or raw_idol).strip().lower()
        client = self._clients_by_idol.get(key)
        return bool(client is not None and getattr(client, "connected", False))

    async def yield_idol_for_solo(self, raw_idol: str) -> None:
        """Tạm nhường kết nối 1 phòng từ bể 24/7 sang Tab Crawl Phòng Lẻ để không trùng 2 WebSocket."""
        key = (normalize_tiktok_username(raw_idol) or raw_idol).strip().lower()
        if not key:
            return
        self._idol_cooldown_until[key] = time.monotonic() + 14400
        client = self._clients_by_idol.get(key)
        if client is not None:
            await self._safe_disconnect(client)

    def resume_idol_after_solo(self, raw_idol: str) -> None:
        key = (normalize_tiktok_username(raw_idol) or raw_idol).strip().lower()
        if key:
            self._idol_cooldown_until.pop(key, None)

    @property
    def pool_size(self) -> int:
        return len(self._idol_pool)

    def add_idol_live(self, raw_idol: str, priority: bool = True) -> Optional[str]:
        """Thêm nóng 1 idol mới vào phiên đang chạy (ưu tiên vào hàng đợi xoay vòng)."""
        username = normalize_tiktok_username(raw_idol)
        if not username:
            return None
        key = username.lower()
        if key in self._known_idols:
            return None
        self._known_idols.add(key)
        if self.config.continuous_rotate:
            if priority:
                self._idol_pool.appendleft(username)
            else:
                self._idol_pool.append(username)
            self._log(
                f"[bold cyan][+HÀNG ĐỢI LIVE][/bold cyan] Đã thêm @{username} vào bể xoay vòng "
                f"(tổng bể: {len(self._idol_pool)} idol)"
            )
        else:
            self._log(f"[bold cyan][+PHÒNG MỚI][/bold cyan] Thêm @{username} vào phiên đang chạy!")
            self._spawn_idol_watcher(username)
        return username

    def _record_discovered_idol(self, username: str) -> None:
        self._discovered_idols_path.parent.mkdir(parents=True, exist_ok=True)
        existing: set[str] = set()
        if self._discovered_idols_path.exists():
            for line in self._discovered_idols_path.read_text(encoding="utf-8").splitlines():
                cleaned = normalize_tiktok_username(line)
                if cleaned:
                    existing.add(cleaned.lower())
        if username.lower() not in existing:
            with self._discovered_idols_path.open("a", encoding="utf-8") as f:
                f.write(f"@{username}\n")

    def _spawn_idol_watcher(self, idol_username: str, room_id: Optional[int] = None) -> None:
        task = asyncio.create_task(self._watch_idol(idol_username, initial_room_id=room_id))
        self._watcher_tasks.add(task)
        task.add_done_callback(self._watcher_tasks.discard)

    async def _register_discovered_opponents(
        self,
        opponents: list[tuple[str, Optional[int]]],
        idol_username: str,
        label: str,
    ) -> None:
        for opp_username, opp_room_id in opponents:
            key = opp_username.lower()
            if key in self._known_idols:
                continue
            self._known_idols.add(key)
            self.stats.discovered_pk_idols.add(opp_username)
            self._record_discovered_idol(opp_username)
            if opp_room_id:
                self._room_id_hints[key] = opp_room_id

            if self.config.auto_pk:
                if len(self._active_idols) < self.config.max_rooms:
                    self._log(
                        f"[bold magenta][{label} TỰ MỞ RỘNG][/bold magenta] Phát hiện [bold]@{opp_username}[/bold] "
                        f"nối phòng với @{idol_username} → tự động kết nối thêm phòng live!"
                    )
                    self._spawn_idol_watcher(opp_username, room_id=opp_room_id)
                elif self.config.continuous_rotate:
                    self._idol_pool.appendleft(opp_username)
                    self._log(
                        f"[magenta][{label} +HÀNG ĐỢI][/magenta] Phát hiện [bold]@{opp_username}[/bold] "
                        f"(đã đưa lên đầu hàng đợi xoay vòng, tự nhảy vào ngay khi có slot!)"
                    )
            else:
                self._log(
                    f"[magenta][{label} PHÁT HIỆN][/magenta] Idol mới cùng @{idol_username}: "
                    f"[bold]@{opp_username}[/bold] (đã lưu vào {self._discovered_idols_path})"
                )

    async def _handle_pk_battle(self, event: LinkMicBattleEvent, idol_username: str) -> None:
        opponents = extract_pk_opponents(
            event,
            current_idol=idol_username,
            exclude_vietnamese=(self.config.region_mode != "all"),
        )
        await self._register_discovered_opponents(opponents, idol_username=idol_username, label="PK")

    async def _handle_cohost_link(self, event: LinkEvent, idol_username: str) -> None:
        opponents = extract_cohost_opponents(
            event,
            current_idol=idol_username,
            exclude_vietnamese=(self.config.region_mode != "all"),
            include_invites=False,
        )
        await self._register_discovered_opponents(opponents, idol_username=idol_username, label="CO-HOST")

    def _queue_gifter_enrichment(self, profile: UserProfile) -> None:
        if not self._enrich_enabled or not profile.username:
            return
        if " " in profile.username or profile.username.lower().startswith("enigma"):
            return
        if profile.user_id in self._saved_user_ids or profile.user_id in self._queued_gifter_enrich_ids:
            return
        if self._gifter_enrich_queue.full():
            return
        self._queued_gifter_enrich_ids[profile.user_id] = True
        if len(self._queued_gifter_enrich_ids) > 40000:
            self._queued_gifter_enrich_ids.popitem(last=False)
        try:
            self._gifter_enrich_queue.put_nowait(profile)
        except asyncio.QueueFull:
            pass

    def _mark_seen_dedupe_key(self, dedupe_key: str) -> bool:
        """Trả về True nếu dedupe_key này ĐÃ xử lý rồi."""
        if not dedupe_key:
            return False
        if dedupe_key in self._seen_gift_order_set:
            return True
        if len(self._seen_gift_order_ids) >= (self._seen_gift_order_ids.maxlen or 15000):
            oldest = self._seen_gift_order_ids.popleft()
            self._seen_gift_order_set.discard(oldest)
        self._seen_gift_order_ids.append(dedupe_key)
        self._seen_gift_order_set.add(dedupe_key)
        return False

    def _commit_gift_record(
        self,
        *,
        profile: UserProfile,
        idol_username: str,
        gift_id: int,
        gift_name: str,
        gift_icon_url: str,
        repeat_count: int,
        unit_coins: int,
        dedupe_key: str = "",
        effect_id: int = 0,
    ) -> None:
        if self._mark_seen_dedupe_key(dedupe_key):
            return
        total_coins = max(0, repeat_count * unit_coins)
        sent_at = utc_now_iso()
        inserted = self.storage.record_gift(
            user_id=profile.user_id,
            username=profile.username or profile.user_id,
            nickname=profile.nickname,
            profile_url=profile.profile_url,
            avatar_url=profile.avatar_url,
            gifter_level=profile.gifter_level,
            nationality_status=profile.nationality_status,
            detected_country=profile.detected_country,
            idol_username=idol_username,
            gift_id=gift_id,
            gift_name=gift_name,
            gift_icon_url=gift_icon_url,
            repeat_count=repeat_count,
            unit_coins=unit_coins,
            total_coins=total_coins,
            sent_at=sent_at,
            dedupe_key=dedupe_key,
        )
        if not inserted:
            return

        self.stats.total_gift_drops += 1
        self.stats.total_gift_coins += total_coins
        idol_key = idol_username.lower()
        if profile.nationality_status != "vietnamese" or self.config.region_mode == "all":
            self._idol_scores[idol_key] = self._idol_scores.get(idol_key, 0) + total_coins
        rm = self._room_metrics.get(idol_key)
        if rm is not None:
            rm.coins_seen += total_coins
            if total_coins >= 200:
                rm.last_big_gift_ts = time.monotonic()

        if total_coins >= 100:
            self._queue_gifter_enrichment(profile)

        self._emit_event(
            "gift",
            {
                "user_id": profile.user_id,
                "username": profile.username or profile.user_id,
                "nickname": profile.nickname,
                "profile_url": profile.profile_url,
                "avatar_url": profile.avatar_url,
                "gifter_level": profile.gifter_level,
                "nationality_status": profile.nationality_status,
                "detected_country": profile.detected_country,
                "gender": profile.gender,
                "idol_username": idol_username,
                "gift_id": gift_id,
                "gift_name": gift_name,
                "gift_icon_url": gift_icon_url,
                "effect_id": int(effect_id or 0),
                "repeat_count": repeat_count,
                "unit_coins": unit_coins,
                "total_coins": total_coins,
                "est_usd": round(total_coins * 0.005, 3),
                "whale_spend_usd": round(total_coins * 0.0106, 2),
                "sent_at": sent_at,
            },
        )

        if total_coins >= 50:
            lvl_txt = f"Lv.{profile.gifter_level}" if profile.gifter_level is not None else "Lv.?"
            self._log(
                f"[bold yellow][🎁 ĐẬP QUÀ][/bold yellow] [cyan]{lvl_txt}[/cyan] "
                f"@{profile.username or profile.user_id} ({profile.nickname}) "
                f"đập [bold]{repeat_count}x {gift_name}[/bold] = [bold green]{total_coins:,} xu[/bold green] "
                f"vào @{idol_username}"
            )

    def _flush_room_streaks(self, idol_key: str) -> None:
        keys = [k for k in self._active_streaks if k[0] == idol_key]
        for k in keys:
            st = self._active_streaks.pop(k, None)
            if st is not None:
                self._commit_gift_record(
                    profile=st.profile,
                    idol_username=st.idol_username,
                    gift_id=st.gift_id,
                    gift_name=st.gift_name,
                    gift_icon_url=st.gift_icon_url,
                    repeat_count=st.max_repeat,
                    unit_coins=st.unit_coins,
                    dedupe_key=st.dedupe_key,
                    effect_id=st.effect_id,
                )

    async def _streak_sweeper_worker(self) -> None:
        """Tự động chốt các combo quà đã ngừng bấm > 8s (kể cả khi mất gói repeat_end=1)."""
        while not self._stop_event.is_set():
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=3.0)
                break
            except asyncio.TimeoutError:
                now = time.monotonic()
                expired = [k for k, v in self._active_streaks.items() if now - v.last_ts >= 8.0]
                for k in expired:
                    st = self._active_streaks.pop(k, None)
                    if st is not None:
                        self._commit_gift_record(
                            profile=st.profile,
                            idol_username=st.idol_username,
                            gift_id=st.gift_id,
                            gift_name=st.gift_name,
                            gift_icon_url=st.gift_icon_url,
                            repeat_count=st.max_repeat,
                            unit_coins=st.unit_coins,
                            dedupe_key=st.dedupe_key,
                        )

    async def _handle_gift_event(self, event: GiftEvent, idol_username: str) -> None:
        """Ghi nhận chính xác lượt đập quà (có bộ đệm giữ combo khi xoay phòng/rớt mạng) + đẩy sự kiện realtime."""
        profile = await self._handle_raw_user(event.user, idol_username, "gift")
        gift = getattr(event, "gift", None)
        if gift is None or profile is None:
            return

        repeat_count = max(
            1,
            int(getattr(event, "repeat_count", None) or getattr(event, "combo_count", None) or 1),
        )
        unit_coins = max(0, int(getattr(gift, "diamond_count", 0) or 0))
        gift_name = (getattr(gift, "name", None) or f"Gift#{getattr(gift, 'id', 0)}").strip()
        gift_id = int(getattr(gift, "id", 0) or 0)
        group_id = int(getattr(event, "group_id", 0) or 0)
        gift_icon_url = extract_gift_icon_url(gift)
        raw_effect_id = int(getattr(gift, "primary_effect_id", 0) or 0)
        effect_id = gift_effects_manager.register_live_gift(
            gift_id=gift_id,
            gift_name=gift_name,
            unit_coins=unit_coins,
            effect_id=raw_effect_id,
            icon_url=gift_icon_url,
        )

        order_id = str(getattr(event, "order_id", "") or getattr(event, "log_id", "") or "").strip()
        common = getattr(event, "common", None) or getattr(event, "base_message", None)
        msg_id = str(getattr(common, "msg_id", "") or getattr(common, "message_id", "") or "").strip()
        idol_key = idol_username.lower()
        streak_key = (idol_key, profile.user_id, gift_id, group_id)

        if group_id > 0:
            dedupe_key = f"grp:{idol_key}:{profile.user_id}:{gift_id}:{group_id}"
        elif order_id:
            dedupe_key = f"ord:{order_id}"
        elif msg_id:
            dedupe_key = f"msg:{idol_key}:{msg_id}"
        else:
            dedupe_key = ""

        if getattr(event, "streaking", False):
            prev = self._active_streaks.get(streak_key)
            if prev is not None and group_id == 0 and repeat_count < prev.max_repeat:
                # Bắt đầu 1 combo mới trên group_id=0 -> chốt combo trước đó
                self._active_streaks.pop(streak_key, None)
                self._commit_gift_record(
                    profile=prev.profile,
                    idol_username=prev.idol_username,
                    gift_id=prev.gift_id,
                    gift_name=prev.gift_name,
                    gift_icon_url=prev.gift_icon_url,
                    repeat_count=prev.max_repeat,
                    unit_coins=prev.unit_coins,
                    dedupe_key=prev.dedupe_key,
                    effect_id=prev.effect_id,
                )
                prev = None

            now_mono = time.monotonic()
            new_repeat = max(repeat_count, prev.max_repeat if prev else 0)
            last_emit = prev.last_emit_ts if prev else 0.0
            if now_mono - last_emit >= 0.30 and (profile.nationality_status != "vietnamese" or self.config.region_mode == "all"):
                last_emit = now_mono
                self._emit_event(
                    "gift_streak",
                    {
                        "streak_id": f"{idol_key}:{profile.user_id}:{gift_id}:{group_id}",
                        "user_id": profile.user_id,
                        "username": profile.username or profile.user_id,
                        "nickname": profile.nickname,
                        "profile_url": profile.profile_url,
                        "avatar_url": profile.avatar_url,
                        "gifter_level": profile.gifter_level,
                        "nationality_status": profile.nationality_status,
                        "detected_country": profile.detected_country,
                        "idol_username": idol_username,
                        "gift_id": gift_id,
                        "gift_name": gift_name,
                        "gift_icon_url": gift_icon_url,
                        "effect_id": effect_id,
                        "repeat_count": new_repeat,
                        "unit_coins": unit_coins,
                        "total_coins": new_repeat * unit_coins,
                    },
                )

            self._active_streaks[streak_key] = PendingGiftStreak(
                profile=profile,
                idol_username=idol_username,
                gift_id=gift_id,
                gift_name=gift_name,
                gift_icon_url=gift_icon_url,
                unit_coins=unit_coins,
                max_repeat=new_repeat,
                dedupe_key=dedupe_key,
                last_ts=now_mono,
                effect_id=effect_id,
                last_emit_ts=last_emit,
            )
            return

        pending = self._active_streaks.pop(streak_key, None)
        final_repeat = max(repeat_count, pending.max_repeat if pending else 0)
        final_dedupe = dedupe_key or (pending.dedupe_key if pending else "")
        final_effect = effect_id or (pending.effect_id if pending else 0)
        self._commit_gift_record(
            profile=profile,
            idol_username=idol_username,
            gift_id=gift_id,
            gift_name=gift_name,
            gift_icon_url=gift_icon_url,
            repeat_count=final_repeat,
            unit_coins=unit_coins,
            dedupe_key=final_dedupe,
            effect_id=final_effect,
        )

    async def _handle_raw_user(
        self,
        raw_user: Any,
        idol_username: str,
        event_type: str,
        comment: str = "",
        comment_language: str = "",
    ) -> Optional[UserProfile]:
        self.stats.total_events += 1
        profile = extract_user_profile(
            raw_user,
            idol_username=idol_username,
            event_type=event_type,
            comment=comment,
            comment_language=comment_language,
        )
        if profile is None:
            return None

        if len(self.stats.seen_user_ids) < 100000:
            self.stats.seen_user_ids.add(profile.user_id)
        if profile.gifter_level is not None and len(self.stats.seen_with_level) < 100000:
            self.stats.seen_with_level.add(profile.user_id)

        rm = self._room_metrics.get(idol_username.lower())
        if rm is not None:
            if profile.nationality_status == "vietnamese":
                rm.vn_users_seen += 1
            elif profile.nationality_status == "foreign_confirmed":
                rm.foreign_users_seen += 1

        if self.config.debug_levels > 0 and self.stats.debug_printed < self.config.debug_levels:
            self.stats.debug_printed += 1
            badge_summary = summarize_user_badges_for_debug(raw_user)
            self.console.print(
                f"[dim][DEBUG {self.stats.debug_printed}/{self.config.debug_levels}] "
                f"@{profile.username or profile.user_id} | level={profile.gifter_level} "
                f"| region={profile.nationality_status}({profile.nationality_reason}) "
                f"| {badge_summary}[/dim]"
            )

        is_level_match = matches_level_range(
            profile.gifter_level,
            min_level=self.config.min_level,
            max_level=self.config.max_level,
        )
        if is_level_match and rm is not None and profile.nationality_status != "vietnamese":
            rm.target_level_seen += 1
        if not is_level_match and not self.config.save_all_levels:
            return profile

        if self.config.public_only and profile.is_private:
            self.stats.skipped_private_count += 1
            self._delete_if_saved(profile.user_id)
            return profile

        assessment = NationalityAssessment(
            status=profile.nationality_status,
            reason=profile.nationality_reason,
            detected_country=profile.detected_country,
            detected_language=profile.detected_language,
        )
        if not matches_foreign_filter(assessment, mode=self.config.region_mode):
            if assessment.status == "vietnamese":
                self.stats.skipped_vietnamese_count += 1
                # Nếu trước đó đã lỡ lưu ở trạng thái unknown (mode exclude_vn) mà nay phát hiện là VN thì xóa khỏi DB
                if self.config.region_mode in ("exclude_vn", "foreign_strict"):
                    self._delete_if_saved(profile.user_id)
            else:
                self.stats.skipped_unknown_region_count += 1
            return profile

        # Ở chế độ verified_public_only: kiểm tra xác minh secret=False trước rồi mới lưu & báo MATCH
        if self.config.verified_public_only and profile.privacy_status != "public_confirmed":
            if (
                self._enrich_enabled
                and profile.username
                and " " not in profile.username
                and profile.user_id not in self._queued_verify_ids
                and not self._enrich_queue.full()
            ):
                self._queued_verify_ids[profile.user_id] = True
                if len(self._queued_verify_ids) > 40000:
                    self._queued_verify_ids.popitem(last=False)
                try:
                    self._enrich_queue.put_nowait(profile)
                except asyncio.QueueFull:
                    pass
            return profile

        is_new, merged = self.storage.upsert(profile)
        self._saved_user_ids.add(merged.user_id)
        self._dirty_for_export = True

        # Kiểm tra lại sau khi gộp (ví dụ bình luận mới chứng minh là VN)
        merged_assessment = NationalityAssessment(
            status=merged.nationality_status,
            reason=merged.nationality_reason,
            detected_country=merged.detected_country,
            detected_language=merged.detected_language,
        )
        if not matches_foreign_filter(merged_assessment, mode=self.config.region_mode):
            self._delete_if_saved(merged.user_id)
            return profile

        if is_new:
            self.stats.matched_new_count += 1
            lvl_text = f"Lv.{merged.gifter_level}" if merged.gifter_level is not None else "Lv.?"
            flw_text = (
                f"{merged.follower_count:,}" if merged.follower_count is not None else "N/A"
            )
            region_badge = merged.detected_country or merged.detected_language or merged.nationality_status
            self._log(
                f"[bold green][MATCH #{self.stats.matched_new_count}][/bold green] "
                f"[cyan]{lvl_text}[/cyan] [magenta][{region_badge}][/magenta] "
                f"@{merged.username or merged.user_id} ({merged.nickname}) | "
                f"Follower: {flw_text} | Idol: @{idol_username} | "
                f"Lý do: {merged.nationality_reason} | {merged.profile_url}"
            )
            self._emit_event("match", merged.to_dict())
            if self.config.enrich_profile and merged.username:
                await self._enrich_queue.put(merged)
        else:
            self.stats.matched_updated_count += 1
        return profile

    def _build_client(self, idol_username: str) -> TikTokLiveClient:
        client = TikTokLiveClient(unique_id=f"@{idol_username}")
        # Bỏ qua log lỗi parse schema nội bộ của thư viện TikTokLiveProto (VD: WebcastLinkLayerMessage)
        client.ignore_broken_payload = True

        @client.on(ConnectEvent)
        async def on_connect(event: ConnectEvent) -> None:
            self._log(
                f"[bold blue][LIVE][/bold blue] Đã kết nối phòng live [bold]@{idol_username}[/bold] "
                f"(Room ID: {client.room_id}) — đang lọc user cấp {self.config.min_level}..{self.config.max_level}"
            )

        @client.on(DisconnectEvent)
        async def on_disconnect(event: DisconnectEvent) -> None:
            self._flush_room_streaks(idol_username.lower())
            self._log(f"[yellow][NGẮT KẾT NỐI][/yellow] Phòng live @{idol_username} đã ngắt kết nối.")

        @client.on(LiveEndEvent)
        async def on_live_end(event: LiveEndEvent) -> None:
            self._flush_room_streaks(idol_username.lower())
            self._log(f"[yellow][KẾT THÚC LIVE][/yellow] Idol @{idol_username} đã tắt livestream.")

        @client.on(JoinEvent)
        async def on_join(event: JoinEvent) -> None:
            await self._handle_raw_user(event.user, idol_username, "join")

        @client.on(CommentEvent)
        async def on_comment(event: CommentEvent) -> None:
            await self._handle_raw_user(
                event.user,
                idol_username,
                "comment",
                comment=getattr(event, "comment", "") or getattr(event, "content", "") or "",
                comment_language=getattr(event, "content_language", "") or "",
            )

        @client.on(GiftEvent)
        async def on_gift(event: GiftEvent) -> None:
            await self._handle_gift_event(event, idol_username)

        @client.on(LikeEvent)
        async def on_like(event: LikeEvent) -> None:
            await self._handle_raw_user(event.user, idol_username, "like")

        @client.on(ShareEvent)
        async def on_share(event: ShareEvent) -> None:
            await self._handle_raw_user(event.user, idol_username, "share")

        @client.on(FollowEvent)
        async def on_follow(event: FollowEvent) -> None:
            await self._handle_raw_user(event.user, idol_username, "follow")

        @client.on(RoomUserSeqEvent)
        async def on_room_ranks(event: RoomUserSeqEvent) -> None:
            rm = self._room_metrics.get(idol_username.lower())
            total_viewers = int(getattr(event, "total", 0) or 0)
            if total_viewers > 0:
                if rm is not None:
                    rm.viewer_count = total_viewers
                update_live_room_snapshot(idol_username, {"is_live": True, "viewer_count": total_viewers})

            contributors = list(getattr(event, "ranks", None) or []) + list(getattr(event, "seats", None) or [])
            for idx, contributor in enumerate(contributors, start=1):
                user = getattr(contributor, "user", None)
                if user is None:
                    continue
                prof = await self._handle_raw_user(user, idol_username, "rank")
                score = int(getattr(contributor, "score", 0) or 0)
                rank_pos = int(getattr(contributor, "rank", idx) or idx)
                if score > 0 and prof is not None:
                    cache_key = (idol_username.lower(), prof.user_id)
                    prev = self._last_supporter_scores.get(cache_key)
                    if prev != (rank_pos, score):
                        self._last_supporter_scores[cache_key] = (rank_pos, score)
                        self.storage.upsert_room_supporter(
                            idol_username=idol_username,
                            user_id=prof.user_id,
                            username=prof.username or prof.user_id,
                            nickname=prof.nickname,
                            profile_url=prof.profile_url,
                            avatar_url=prof.avatar_url,
                            gifter_level=prof.gifter_level,
                            nationality_status=prof.nationality_status,
                            detected_country=prof.detected_country,
                            rank_pos=rank_pos,
                            room_score=score,
                            updated_at=utc_now_iso(),
                        )
                        # Quét Bio/Quốc tịch ngay cho Đại Gia có sẵn trên BXH trước khi tool vào!
                        if score >= 100:
                            self._queue_gifter_enrichment(prof)

        @client.on(EnvelopeEvent)
        async def on_envelope(event: EnvelopeEvent) -> None:
            info = getattr(event, "envelope_info", None)
            if info is None:
                return
            uid = str(getattr(info, "send_user_id", "") or "").strip()
            uname = str(getattr(info, "send_user_name", "") or "").strip()
            coins = int(getattr(info, "diamond_count", 0) or 0)
            env_id = str(getattr(info, "envelope_id", "") or "").strip()
            env_idc = str(getattr(info, "envelope_idc", "") or "").strip().lower()
            if not uid or coins <= 0:
                return
            idc_country = "US" if "useast" in env_idc else ("EU" if ("eu" in env_idc or "no1a" in env_idc) else "")
            assess = classify_user_nationality(username=uname, nickname=uname, account_region=idc_country if len(idc_country) == 2 else "")
            prof = UserProfile(
                user_id=uid,
                username=uname if " " not in uname else uid,
                nickname=uname,
                nationality_status=assess.status,
                nationality_reason=f"envelope_idc:{env_idc}" if idc_country else assess.reason,
                detected_country=assess.detected_country or idc_country,
                idol_username=idol_username,
                event_type="envelope",
            )
            self._commit_gift_record(
                profile=prof,
                idol_username=idol_username,
                gift_id=999999,
                gift_name="Treasure Box",
                gift_icon_url="",
                repeat_count=1,
                unit_coins=coins,
                dedupe_key=f"env:{env_id}" if env_id else "",
            )

        @client.on(LinkMicArmiesEvent)
        async def on_pk_armies(event: LinkMicArmiesEvent) -> None:
            armies_map = getattr(event, "armies", None)
            if not isinstance(armies_map, dict):
                return
            for army_group in armies_map.values():
                for idx, u_army in enumerate(getattr(army_group, "user_armies", None) or [], start=1):
                    score = int(getattr(u_army, "diamond_score", 0) or 0)
                    uid = str(getattr(u_army, "user_id_str", "") or getattr(u_army, "user_id", "") or "").strip()
                    nick = str(getattr(u_army, "nickname", "") or "").strip()
                    if score < 100 or not uid or getattr(u_army, "is_enigma", False):
                        continue
                    cache_key = (idol_username.lower(), uid)
                    prev = self._last_supporter_scores.get(cache_key)
                    if prev and prev[1] >= score:
                        continue
                    self._last_supporter_scores[cache_key] = (idx, score)
                    assess = classify_user_nationality(nickname=nick)
                    self.storage.upsert_room_supporter(
                        idol_username=idol_username,
                        user_id=uid,
                        username=uid,
                        nickname=nick,
                        profile_url="",
                        avatar_url="",
                        gifter_level=None,
                        nationality_status=assess.status,
                        detected_country=assess.detected_country,
                        rank_pos=idx,
                        room_score=score,
                        updated_at=utc_now_iso(),
                    )

        @client.on(BarrageEvent)
        async def on_barrage(event: BarrageEvent) -> None:
            user = getattr(event, "user", None)
            if user is not None:
                await self._handle_raw_user(user, idol_username, "vip_barrage")

        @client.on(LinkMicBattleEvent)
        async def on_pk_battle(event: LinkMicBattleEvent) -> None:
            await self._handle_pk_battle(event, idol_username)

        @client.on(LinkEvent)
        async def on_cohost_link(event: LinkEvent) -> None:
            await self._handle_cohost_link(event, idol_username)

        return client

    async def _resolve_room_id_safely(self, client: TikTokLiveClient, idol_username: str) -> int:
        """
        Lấy room_id + xác minh trạng thái đang LIVE (status == 2) qua khoá điều phối toàn cục.
        Nếu API /api-live/user/room/ của TikTok nghẽn trả rỗng (JSONDecodeError), tự động chuyển sang
        fallback đọc HTML /@idol/live ngay lập tức mà không bao giờ văng lỗi đỏ JSONDecodeError.
        """
        connect_lock, _ = _get_global_locks()
        for attempt in range(3):
            async with connect_lock:
                if self._stop_event.is_set():
                    raise asyncio.CancelledError()
                try:
                    resp = await FetchRoomIdAPIRoute.fetch_user_room_data(client.web, idol_username)
                    await asyncio.sleep(1.1)
                    data = resp.get("data") or {}
                    if not data and not resp.get("statusCode", 0) == 0:
                        raise JSONDecodeError("Empty data", "", 0)
                    user = data.get("user") or {}
                    live_room = data.get("liveRoom") or {}
                    if not user and not live_room:
                        raise UserNotFoundError(idol_username)
                    _extract_snapshot_from_room_api(idol_username, data)
                    status = int(live_room.get("status") or 0)
                    room_id_raw = user.get("roomId") or live_room.get("roomId")
                    if status != 2 or not room_id_raw:
                        raise UserOfflineError(f"@{idol_username} is offline (status={status})")
                    return int(room_id_raw)
                except (UserOfflineError, UserNotFoundError):
                    raise
                except Exception:
                    # Fallback ngay sang HTML /@idol/live khi JSON API trả rỗng hoặc bị chặn tạm thời
                    fb_rid, fb_status = await _fetch_room_id_from_html_fallback(idol_username)
                    await asyncio.sleep(1.2)
                    if fb_rid:
                        if fb_status is not None and fb_status != 2:
                            raise UserOfflineError(f"@{idol_username} is offline (html status={fb_status})")
                        return fb_rid
            await asyncio.sleep(1.8 * (attempt + 1))

        raise UserOfflineError(f"Chưa lấy được phiên LIVE của @{idol_username} (TikTok tạm giới hạn tốc độ hoặc phòng đã tắt).")

    async def _check_idol_live_and_room_id(self, idol_username: str) -> Optional[int]:
        """
        Kiểm tra nhanh 1 idol có đang live không qua API trước khi mở WebSocket
        (tránh lãng phí lượt ký EulerStream cho các phòng đang offline).
        Trả về room_id nếu đang live (status == 2), ngược lại trả về None.
        """
        connect_lock, _ = _get_global_locks()
        client = TikTokLiveClient(unique_id=f"@{idol_username}")
        try:
            async with connect_lock:
                if self._stop_event.is_set():
                    return None
                try:
                    resp = await FetchRoomIdAPIRoute.fetch_user_room_data(client.web, idol_username)
                    await asyncio.sleep(1.0)
                except JSONDecodeError:
                    fb_rid, fb_status = await _fetch_room_id_from_html_fallback(idol_username)
                    await asyncio.sleep(1.0)
                    if fb_rid and (fb_status is None or fb_status == 2):
                        return fb_rid
                    return None
            data = resp.get("data") or {}
            if data:
                _extract_snapshot_from_room_api(idol_username, data)
            live_room = data.get("liveRoom") or {}
            user = data.get("user") or {}
            if live_room.get("status") == 2 and user.get("roomId"):
                if self.config.region_mode != "all":
                    room_assess = classify_user_nationality(
                        username=idol_username,
                        nickname=str(user.get("nickname") or ""),
                        bio=f"{user.get('signature') or ''} {live_room.get('title') or ''}",
                        account_region=str(user.get("region") or ""),
                    )
                    if room_assess.is_vietnamese:
                        self._log(
                            f"[dim][LỌC PHÒNG VN][/dim] Bỏ qua phòng @{idol_username} vì phát hiện Idol Việt Nam ({room_assess.reason})."
                        )
                        self._idol_cooldown_until[idol_username.lower()] = time.monotonic() + 6 * 3600
                        return None
                return int(user["roomId"])
            return None
        except Exception:
            await asyncio.sleep(0.8)
            return None
        finally:
            try:
                await client.web.close()
            except Exception:
                pass

    async def _pool_manager_worker(self) -> None:
        """
        Bộ điều phối 24/7: luôn duy trì đúng max_rooms phòng ĐANG LIVE song song.
        Hễ phòng nào tắt live hoặc hết thời lượng xoay vòng -> tự lấy idol đang live kế tiếp trong bể!
        """
        self._log(
            f"[bold green][CHẾ ĐỘ 24/7 XOAY VÒNG][/bold green] Đang quản lý bể {len(self._idol_pool)} idol "
            f"(duy trì tối đa {self.config.max_rooms} phòng đang live song song, tự nhảy phòng liên tục)."
        )
        while not self._stop_event.is_set():
            try:
                if len(self._active_idols) >= self.config.max_rooms or not self._idol_pool:
                    await asyncio.wait_for(self._stop_event.wait(), timeout=2.0)
                    continue

                now = time.monotonic()
                ready_candidates: list[str] = []
                deferred: list[str] = []
                while self._idol_pool:
                    candidate = self._idol_pool.popleft()
                    key = candidate.lower()
                    if key in self._active_idols:
                        continue
                    cd_until = self._idol_cooldown_until.get(key, 0.0)
                    if now < cd_until:
                        deferred.append(candidate)
                    else:
                        ready_candidates.append(candidate)

                if ready_candidates:
                    # Ưu tiên phòng đông người đang xem + lịch sử nhiều xu ngoại nhất
                    ready_candidates.sort(
                        key=lambda u: self._idol_scores.get(u.lower(), 250)
                        + int(_LIVE_ROOM_SNAPSHOTS.get(u.lower(), {}).get("viewer_count") or 0) * 6,
                        reverse=True,
                    )
                    picked = ready_candidates[0]
                    for rest in ready_candidates[1:]:
                        self._idol_pool.append(rest)
                else:
                    picked = None
                for d in deferred:
                    self._idol_pool.append(d)

                if picked is None:
                    # Toàn bộ idol trong bể đang cooldown chờ quay lại -> nghỉ 15s
                    await asyncio.wait_for(self._stop_event.wait(), timeout=15.0)
                    continue

                key = picked.lower()
                hint_room_id = self._room_id_hints.pop(key, None)
                room_id = hint_room_id or await self._check_idol_live_and_room_id(picked)

                if room_id:
                    self._idol_offline_strikes.pop(key, None)
                    self._spawn_idol_watcher(picked, room_id=room_id)
                    # Giãn nhẹ để tôn trọng giới hạn kết nối/phút nếu chưa có SIGN_API_KEY
                    pace = 2.0 if self.config.sign_api_key else 12.5
                    await asyncio.wait_for(self._stop_event.wait(), timeout=pace)
                else:
                    # Đang offline -> lùi thời gian kiểm tra thích ứng (10p -> 25p -> 60p) để dồn slot cho phòng đang live
                    strikes = self._idol_offline_strikes.get(key, 0) + 1
                    self._idol_offline_strikes[key] = strikes
                    if strikes == 1:
                        cd_sec = max(300, self.config.idol_cooldown_minutes * 60)
                    elif strikes == 2:
                        cd_sec = 1500
                    else:
                        cd_sec = 3600
                    self._idol_cooldown_until[key] = time.monotonic() + cd_sec
                    self._idol_pool.append(picked)
            except asyncio.TimeoutError:
                continue
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self._log(f"[yellow][XOAY VÒNG][/yellow] Lỗi tạm thời: {type(exc).__name__}: {exc}")
                await asyncio.sleep(3.0)

    async def _adaptive_room_lease(self, idol_username: str) -> str:
        """
        Giám sát thông minh phòng đang nghe:
          - Tự thoát sớm sau 90s nếu phòng toàn người Việt (>=70% VN) ở chế độ lọc ngoại.
          - Tự thoát sớm sau 4 phút nếu phòng vắng & 0 xu & 0 user mục tiêu.
          - Tự gia hạn +15 phút (tối đa 90 phút) nếu phòng đang nổ quà lớn!
        """
        idol_key = idol_username.lower()
        base_limit = max(60.0, float(self.config.room_max_minutes * 60))
        hard_cap = max(base_limit, 90.0 * 60.0)
        lease_limit = base_limit

        while not self._stop_event.is_set():
            await asyncio.sleep(15.0)
            rm = self._room_metrics.get(idol_key)
            if rm is None:
                break
            now = time.monotonic()
            elapsed = now - rm.connected_at

            if self.config.region_mode != "all" and elapsed >= 90.0 and rm.coins_seen < 500:
                total_classified = rm.vn_users_seen + rm.foreign_users_seen
                if rm.vn_users_seen >= 6 and total_classified > 0 and (rm.vn_users_seen / total_classified) >= 0.70:
                    self._idol_cooldown_until[idol_key] = now + 6 * 3600
                    return f"phát hiện phòng đa số user Việt ({rm.vn_users_seen}/{total_classified}) → nhường slot sớm"

            if elapsed >= 240.0 and rm.coins_seen == 0 and rm.target_level_seen == 0 and 0 < rm.viewer_count < 15:
                self._idol_cooldown_until[idol_key] = now + 1500
                return f"phòng vắng ({rm.viewer_count} xem, 0 xu sau 4 phút) → đổi phòng giàu hơn"

            if elapsed >= lease_limit:
                recently_hot = (rm.last_big_gift_ts > 0 and (now - rm.last_big_gift_ts) < 180.0) or rm.coins_seen >= 1500
                if recently_hot and lease_limit < hard_cap:
                    lease_limit = min(hard_cap, lease_limit + 15.0 * 60.0)
                    self._log(
                        f"[bold green][🔥 GIA HẠN PHÒNG HOT][/bold green] @{idol_username} đang nổ {rm.coins_seen:,} xu "
                        f"→ giữ phòng thêm 15 phút để bắt trọn đại gia!"
                    )
                    continue
                return f"đã nghe đủ {int(elapsed // 60)} phút → xoay sang idol tiếp theo"
        return "dừng phiên"

    async def _watch_idol(self, idol_username: str, initial_room_id: Optional[int] = None) -> None:
        global _GLOBAL_SIGN_PAUSE_UNTIL
        idol_key = idol_username.lower()
        self._active_idols.add(idol_key)
        self._room_metrics[idol_key] = RoomSessionMetrics()
        pending_room_id = initial_room_id
        device_block_retries = 0
        try:
            while not self._stop_event.is_set():
                client = self._build_client(idol_username)
                self._clients.append(client)
                self._clients_by_idol[idol_key] = client
                try:
                    resolved_room_id = pending_room_id or await self._resolve_room_id_safely(
                        client, idol_username
                    )
                    pending_room_id = None

                    # Cổng điều phối ký WebSocket toàn cục (chia sẻ giữa bể 24/7 và Tab Phòng Lẻ)
                    _, sign_lock = _get_global_locks()
                    async with sign_lock:
                        pause_until = max(self._sign_pause_until, _GLOBAL_SIGN_PAUSE_UNTIL)
                        wait_pause = pause_until - time.monotonic()
                        if wait_pause > 0:
                            await asyncio.wait_for(self._stop_event.wait(), timeout=wait_pause)
                        if self._stop_event.is_set():
                            return
                        task = await client.start(
                            room_id=resolved_room_id,
                            fetch_room_info=False,
                            fetch_gift_info=False,
                            fetch_live_check=False,
                        )
                        await asyncio.sleep(0.8)

                    stop_waiter = asyncio.create_task(self._stop_event.wait())
                    wait_tasks: set[asyncio.Task] = {task, stop_waiter}
                    rotate_timer: Optional[asyncio.Task] = None
                    if self.config.continuous_rotate and self.config.room_max_minutes > 0:
                        rotate_timer = asyncio.create_task(self._adaptive_room_lease(idol_username))
                        wait_tasks.add(rotate_timer)

                    done, pending = await asyncio.wait(
                        wait_tasks,
                        return_when=asyncio.FIRST_COMPLETED,
                    )
                    for p in pending:
                        p.cancel()
                    if self._stop_event.is_set():
                        await self._safe_disconnect(client)
                        return
                    if rotate_timer is not None and rotate_timer in done:
                        reason = rotate_timer.result() if not rotate_timer.cancelled() else "xoay phòng"
                        self._log(f"[cyan][XOAY PHÒNG][/cyan] @{idol_username}: {reason}!")
                        await self._safe_disconnect(client)
                        return
                    if task in done and not task.cancelled():
                        exc = task.exception()
                        if exc is not None:
                            raise exc
                    if self.config.continuous_rotate:
                        return
                    if self.config.retry_offline_seconds <= 0:
                        return
                    self._log(
                        f"[yellow]@{idol_username} đã dừng live. Thử kết nối lại sau {self.config.retry_offline_seconds}s...[/yellow]"
                    )
                except UserOfflineError:
                    if self.config.continuous_rotate:
                        return
                    if self.config.retry_offline_seconds > 0:
                        self._log(
                            f"[yellow][OFFLINE][/yellow] @{idol_username} hiện không live. "
                            f"Kiểm tra lại sau {self.config.retry_offline_seconds}s..."
                        )
                    else:
                        self._log(
                            f"[yellow][OFFLINE][/yellow] @{idol_username} hiện không livestream."
                        )
                        return
                except UserNotFoundError:
                    self._log(
                        f"[red][KHÔNG TÌM THẤY][/red] Không tìm thấy tài khoản TikTok @{idol_username}."
                    )
                    return
                except AgeRestrictedError:
                    self._log(
                        f"[red][GIỚI HẠN TUỔI][/red] Phòng live @{idol_username} yêu cầu giới hạn độ tuổi."
                    )
                    return
                except SignatureRateLimitError as exc:
                    exc_text = str(exc)
                    m_sec = re.search(r"try again in\s+(\d+)\s+second", exc_text, re.IGNORECASE)
                    suggested = int(m_sec.group(1)) if m_sec else 0
                    if "day" in exc_text.lower():
                        wait_sec = max(suggested, 300)
                        limit_kind = "NGÀY (đã hết hạn mức miễn phí ẩn danh hôm nay — cần dán SIGN_API_KEY miễn phí!)"
                    elif "hour" in exc_text.lower():
                        wait_sec = max(suggested, 180)
                        limit_kind = "GIỜ (hết hạn mức ẩn danh theo giờ — nên dán SIGN_API_KEY miễn phí!)"
                    else:
                        wait_sec = max(suggested, 65)
                        limit_kind = "PHÚT"
                    self._sign_pause_until = max(self._sign_pause_until, time.monotonic() + wait_sec)
                    _GLOBAL_SIGN_PAUSE_UNTIL = max(_GLOBAL_SIGN_PAUSE_UNTIL, self._sign_pause_until)
                    self._log(
                        f"[yellow][GIỚI HẠN EULERSTREAM ({limit_kind})][/yellow] @{idol_username} → "
                        f"tạm dừng ký mới toàn cục {wait_sec}s rồi tự chạy tiếp [dim](đăng ký key miễn phí tại eulerstream.com/pricing dán vào ô EulerStream Key trên web)[/dim]"
                    )
                    try:
                        await asyncio.wait_for(self._stop_event.wait(), timeout=wait_sec)
                        return
                    except asyncio.TimeoutError:
                        continue
                except SignAPIError as exc:
                    self._log(
                        f"[red][SIGN API][/red] Lỗi kết nối cho @{idol_username}: {exc}\n"
                        f"[dim]Gợi ý: Đăng ký key miễn phí tại https://www.eulerstream.com/ và thêm vào SIGN_API_KEY trong file .env[/dim]"
                    )
                    if self.config.continuous_rotate or self.config.retry_offline_seconds <= 0:
                        return
                except asyncio.CancelledError:
                    await self._safe_disconnect(client)
                    raise
                except Exception as exc:
                    err_str = f"{type(exc).__name__}: {exc}"
                    if "DEVICE_BLOCKED" in err_str or "WebcastBlockedError" in err_str:
                        device_block_retries += 1
                        if device_block_retries <= 2 and not self._stop_event.is_set():
                            self._log(
                                f"[yellow][ĐỔI PHIÊN KẾT NỐI][/yellow] TikTok tạm chặn phiên ẩn danh vào @{idol_username} "
                                f"→ tự tạo phiên mới thử lại sau {4 * device_block_retries}s..."
                            )
                            await asyncio.sleep(4.0 * device_block_retries)
                            continue
                        self._log(
                            f"[yellow][TẠM BỎ QUA][/yellow] @{idol_username} đang giới hạn truy cập khách ẩn danh (DEVICE_BLOCKED)."
                        )
                        return
                    self._log(f"[red][LỖI][/red] @{idol_username}: {err_str}")
                    if self.config.continuous_rotate or self.config.retry_offline_seconds <= 0:
                        return
                finally:
                    await self._safe_disconnect(client)
                    if self._clients_by_idol.get(idol_key) is client:
                        self._clients_by_idol.pop(idol_key, None)
                    if client in self._clients:
                        self._clients.remove(client)

                try:
                    await asyncio.wait_for(
                        self._stop_event.wait(),
                        timeout=max(5, self.config.retry_offline_seconds),
                    )
                except asyncio.TimeoutError:
                    continue
        finally:
            self._flush_room_streaks(idol_key)
            self._room_metrics.pop(idol_key, None)
            stale_sup_keys = [k for k in self._last_supporter_scores if k[0] == idol_key]
            for sk in stale_sup_keys:
                self._last_supporter_scores.pop(sk, None)
            self._active_idols.discard(idol_key)
            # Khi rời phòng ở chế độ xoay vòng 24/7: đưa lại vào cuối bể sau cooldown để lát sau quay lại kiểm tra
            if self.config.continuous_rotate and not self._stop_event.is_set():
                existing_cd = self._idol_cooldown_until.get(idol_key, 0.0)
                if existing_cd <= time.monotonic():
                    idol_score = self._idol_scores.get(idol_key, 0)
                    cd_sec = 300 if idol_score >= 1000 else max(120, self.config.idol_cooldown_minutes * 60)
                    self._idol_cooldown_until[idol_key] = time.monotonic() + cd_sec
                self._idol_pool.append(idol_username)

    async def _safe_disconnect(self, client: TikTokLiveClient) -> None:
        try:
            if client.connected:
                await client.disconnect(close_client=False)
        except Exception:
            pass
        try:
            await client.web.close()
        except Exception:
            pass

    async def _enrich_worker(self) -> None:
        async with PublicProfileEnricher(
            concurrency=2,
            delay_seconds=min(self.config.enrich_delay, 1.2),
        ) as enricher:
            while not self._stop_event.is_set() or not self._enrich_queue.empty():
                try:
                    profile = await asyncio.wait_for(self._enrich_queue.get(), timeout=1.0)
                except asyncio.TimeoutError:
                    continue
                try:
                    updated = await enricher.enrich(profile)
                    assessment = NationalityAssessment(
                        status=profile.nationality_status,
                        reason=profile.nationality_reason,
                        detected_country=profile.detected_country,
                        detected_language=profile.detected_language,
                    )
                    if self.config.public_only and profile.is_private:
                        self.stats.skipped_private_count += 1
                        self._delete_if_saved(profile.user_id)
                        self._dirty_for_export = True
                    elif self.config.verified_public_only and profile.privacy_status != "public_confirmed":
                        self.stats.skipped_unverified_privacy_count += 1
                        self._delete_if_saved(profile.user_id)
                    elif not matches_foreign_filter(assessment, mode=self.config.region_mode):
                        self.stats.skipped_vietnamese_count += 1
                        self._delete_if_saved(profile.user_id)
                        self._dirty_for_export = True
                    elif updated:
                        is_new, merged = self.storage.upsert(profile)
                        self._saved_user_ids.add(merged.user_id)
                        self.stats.enriched_count += 1
                        self._dirty_for_export = True
                        if is_new and self.config.verified_public_only:
                            self.stats.matched_new_count += 1
                            lvl_text = f"Lv.{merged.gifter_level}" if merged.gifter_level is not None else "Lv.?"
                            flw_text = f"{merged.follower_count:,}" if merged.follower_count is not None else "N/A"
                            region_badge = merged.detected_country or merged.detected_language or merged.nationality_status
                            self._log(
                                f"[bold green][MATCH CÔNG KHAI #{self.stats.matched_new_count}][/bold green] "
                                f"[cyan]{lvl_text}[/cyan] [magenta][{region_badge}][/magenta] "
                                f"@{merged.username or merged.user_id} ({merged.nickname}) | "
                                f"Follower: {flw_text} | Idol: @{merged.idol_username} | "
                                f"{merged.profile_url}"
                            )
                            self._emit_event("match", merged.to_dict())
                finally:
                    self._enrich_queue.task_done()

    async def _gifter_enrich_worker(self) -> None:
        """Tự động quét Bio/Contact/Công khai/Follower cho các đại gia đập quà (>= 100 xu) vào bảng gifter_profiles."""
        async with PublicProfileEnricher(
            concurrency=2,
            delay_seconds=min(self.config.enrich_delay, 1.2),
        ) as enricher:
            while not self._stop_event.is_set() or not self._gifter_enrich_queue.empty():
                try:
                    profile = await asyncio.wait_for(self._gifter_enrich_queue.get(), timeout=1.5)
                except asyncio.TimeoutError:
                    continue
                try:
                    updated = await enricher.enrich(profile)
                    if updated:
                        self.storage.upsert_gifter_profile(profile, updated_at=utc_now_iso())
                except Exception:
                    pass
                finally:
                    self._gifter_enrich_queue.task_done()

    async def _clipboard_worker(self) -> None:
        """Theo dõi Clipboard Windows mỗi 1s: hễ bạn copy link live TikTok là tự thêm vào idols.txt & kết nối ngay."""
        last_text = read_clipboard_text()
        self.console.print(
            "[bold cyan][CLIPBOARD ĐANG BẬT][/bold cyan] Cứ mở Chrome bình thường lướt TikTok LIVE — "
            "thấy phòng nào hay chỉ cần bấm [bold]Copy Link (Ctrl+C)[/bold], tool sẽ tự lưu & nhảy vào phòng đó ngay!\n"
        )
        while not self._stop_event.is_set():
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=1.0)
                break
            except asyncio.TimeoutError:
                pass

            cur_text = read_clipboard_text()
            if not cur_text or cur_text == last_text:
                continue
            last_text = cur_text

            usernames, short_urls = extract_tiktok_usernames_from_text(cur_text)
            for s_url in short_urls:
                resolved = await resolve_short_tiktok_url(s_url)
                if resolved and resolved.lower() not in {u.lower() for u in usernames}:
                    usernames.append(resolved)

            for username in usernames:
                if self.config.idols_file:
                    save_discovered_to_idols_file(
                        [DiscoveredLiveRoom(username=username)],
                        idols_file=self.config.idols_file,
                        replace=False,
                    )
                self.add_idol_live(username, priority=True)

    async def _periodic_exporter(self) -> None:
        interval = max(5, self.config.export_interval_seconds)
        while not self._stop_event.is_set():
            try:
                await asyncio.wait_for(self._stop_event.wait(), timeout=interval)
            except asyncio.TimeoutError:
                if self._dirty_for_export:
                    self._dirty_for_export = False
                    await asyncio.to_thread(self._export_snapshot_threadsafe)

    def _export_snapshot_threadsafe(self) -> dict[str, Path]:
        min_lv = None if self.config.save_all_levels else self.config.min_level
        max_lv = None if self.config.save_all_levels else self.config.max_level
        st = ProfileStorage(self.config.output_dir / self.config.db_name)
        try:
            return st.export_all(
                output_dir=self.config.output_dir,
                prefix=self.config.export_prefix,
                min_level=min_lv,
                max_level=max_lv,
                region_mode=self.config.region_mode,
                public_only=self.config.public_only,
                verified_public_only=self.config.verified_public_only,
            )
        finally:
            st.close()

    def _export_snapshot(self) -> dict[str, Path]:
        min_lv = None if self.config.save_all_levels else self.config.min_level
        max_lv = None if self.config.save_all_levels else self.config.max_level
        return self.storage.export_all(
            output_dir=self.config.output_dir,
            prefix=self.config.export_prefix,
            min_level=min_lv,
            max_level=max_lv,
            region_mode=self.config.region_mode,
            public_only=self.config.public_only,
            verified_public_only=self.config.verified_public_only,
        )

    async def run(self) -> dict[str, Path]:
        if not self.config.idols and not self.config.watch_clipboard:
            raise ValueError("Chưa có username idol nào để theo dõi.")

        if self.config.idols:
            self.console.print(
                f"[bold]Bắt đầu theo dõi {len(self.config.idols)} idol:[/bold] "
                + ", ".join(f"@{u}" for u in self.config.idols)
            )
        else:
            self.console.print("[bold]Đang chờ link TikTok LIVE từ Clipboard...[/bold]")
        self.console.print(
            f"[bold]Bộ lọc cấp độ:[/bold] {self.config.min_level} → {self.config.max_level} "
            f"| Lọc quốc tịch: [bold cyan]{self.config.region_mode}[/bold cyan] "
            f"| Chỉ TK công khai: {'BẬT' if self.config.public_only else 'TẮT'} "
            f"| Auto-PK: {'BẬT (tối đa ' + str(self.config.max_rooms) + ' phòng)' if self.config.auto_pk else 'TẮT'} "
            f"| Clipboard: {'BẬT' if self.config.watch_clipboard else 'TẮT'} "
            f"| Nhấn [bold yellow]Ctrl+C[/bold yellow] để dừng và xuất file.\n"
        )

        if self.config.continuous_rotate:
            bg_tasks: list[asyncio.Task] = [
                asyncio.create_task(self._periodic_exporter()),
                asyncio.create_task(self._streak_sweeper_worker()),
                asyncio.create_task(self._pool_manager_worker()),
            ]
        else:
            for idol in self.config.idols:
                self._spawn_idol_watcher(idol)
            bg_tasks = [
                asyncio.create_task(self._periodic_exporter()),
                asyncio.create_task(self._streak_sweeper_worker()),
            ]

        if self.config.enrich_profile or self.config.verified_public_only:
            bg_tasks.append(asyncio.create_task(self._enrich_worker()))
            bg_tasks.append(asyncio.create_task(self._gifter_enrich_worker()))
        if self.config.watch_clipboard:
            bg_tasks.append(asyncio.create_task(self._clipboard_worker()))

        timer_task: Optional[asyncio.Task] = None
        if self.config.duration_seconds > 0:
            async def _auto_stop() -> None:
                await asyncio.sleep(self.config.duration_seconds)
                self.console.print(
                    f"\n[cyan]Đã hết thời gian chạy ({self.config.duration_seconds}s). Đang dừng...[/cyan]"
                )
                self._stop_event.set()

            timer_task = asyncio.create_task(_auto_stop())

        try:
            while not self._stop_event.is_set():
                if self._watcher_tasks:
                    await asyncio.wait(
                        list(self._watcher_tasks),
                        timeout=2.0,
                        return_when=asyncio.FIRST_COMPLETED,
                    )
                elif self.config.watch_clipboard or self.config.continuous_rotate:
                    await asyncio.sleep(1.5)
                else:
                    break
        except (KeyboardInterrupt, asyncio.CancelledError):
            self.console.print("\n[yellow]Nhận tín hiệu dừng (Ctrl+C). Đang lưu dữ liệu...[/yellow]")
        finally:
            self._stop_event.set()
            if timer_task is not None:
                timer_task.cancel()
            for t in list(self._watcher_tasks):
                if not t.done():
                    t.cancel()
            if self._watcher_tasks:
                await asyncio.gather(*list(self._watcher_tasks), return_exceptions=True)
            for client in list(self._clients):
                await self._safe_disconnect(client)
            for t in bg_tasks:
                t.cancel()
            await asyncio.gather(*bg_tasks, return_exceptions=True)

            exported = self._export_snapshot()
            self._print_summary(exported)
            self.storage.close()

        return exported

    def _print_summary(self, exported: dict[str, Path]) -> None:
        db_stats = self.storage.get_stats()
        table = Table(title="TỔNG KẾT PHIÊN CRAWL TIKTOK LIVE", show_lines=True)
        table.add_column("Chỉ số", style="bold cyan")
        table.add_column("Giá trị", style="white")

        table.add_row("Tổng sự kiện đã xử lý", f"{self.stats.total_events:,}")
        table.add_row("Tổng user đã quét (unique)", f"{len(self.stats.seen_user_ids):,}")
        table.add_row("User có hiển thị cấp độ", f"{len(self.stats.seen_with_level):,}")
        table.add_row(
            f"User MỚI đạt chuẩn ({self.config.min_level}–{self.config.max_level}, {self.config.region_mode})",
            f"[bold green]{self.stats.matched_new_count:,}[/bold green]",
        )
        if self.config.public_only:
            table.add_row("Bị loại vì là TK riêng tư", f"{self.stats.skipped_private_count:,}")
        if self.config.verified_public_only:
            table.add_row("Bị loại vì chưa xác minh công khai", f"{self.stats.skipped_unverified_privacy_count:,}")
        if self.config.region_mode != "all":
            table.add_row("Bị loại vì là user Việt Nam", f"{self.stats.skipped_vietnamese_count:,}")
            if self.config.region_mode == "foreign_strict":
                table.add_row("Bị loại vì chưa rõ quốc tịch", f"{self.stats.skipped_unknown_region_count:,}")
        table.add_row("Tổng user đang lưu trong DB", f"{db_stats['total_users']:,}")
        if self.stats.discovered_pk_idols:
            table.add_row(
                "Idol PK mới phát hiện",
                f"{len(self.stats.discovered_pk_idols)} ({', '.join('@' + u for u in sorted(self.stats.discovered_pk_idols)[:5])})",
            )
        if self.config.enrich_profile:
            table.add_row("Đã enrich profile công khai", f"{self.stats.enriched_count:,}")
        table.add_row("File SQLite", str(self.storage.db_path))
        table.add_row("File CSV", str(exported["csv"]))
        table.add_row("File JSON", str(exported["json"]))
        table.add_row("File Excel (.xlsx)", str(exported["xlsx"]))
        if "md" in exported:
            table.add_row("File Bảng cột (.md)", str(exported["md"]))

        self.console.print()
        self.console.print(table)


async def check_live_idols(
    idols: list[str],
    concurrency: int = 2,
    sign_api_key: Optional[str] = None,
) -> list[tuple[str, bool, str]]:
    """
    Kiểm tra hàng loạt xem danh sách idol nào hiện đang livestream.
    Giãn cách nhẹ để tránh TikTok trả JSON rỗng khi quét nhiều tài khoản.
    """
    if sign_api_key:
        WebDefaults.tiktok_sign_api_key = sign_api_key.strip()

    cleaned = [u for u in (normalize_tiktok_username(x) for x in idols) if u]
    sem = asyncio.Semaphore(max(1, concurrency))

    async def _check_one(username: str) -> tuple[str, bool, str]:
        async with sem:
            client = TikTokLiveClient(unique_id=f"@{username}")
            try:
                for attempt in range(2):
                    try:
                        room_resp = await FetchRoomIdAPIRoute.fetch_user_room_data(
                            client.web, username
                        )
                        live_room = (room_resp.get("data") or {}).get("liveRoom") or {}
                        status = live_room.get("status")
                        is_live = status == 2
                        return username, is_live, "LIVE" if is_live else "OFFLINE"
                    except JSONDecodeError:
                        if attempt == 0:
                            await asyncio.sleep(2.0)
                            continue
                        return username, False, "RATE_LIMIT_EMPTY_JSON"
                return username, False, "OFFLINE"
            except UserNotFoundError:
                return username, False, "NOT_FOUND"
            except Exception as exc:
                return username, False, f"ERROR: {type(exc).__name__}"
            finally:
                try:
                    await client.web.close()
                except Exception:
                    pass
                await asyncio.sleep(0.8)

    return list(await asyncio.gather(*(_check_one(u) for u in cleaned)))
