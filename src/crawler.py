from __future__ import annotations

import asyncio
from collections import deque
from dataclasses import dataclass, field
from datetime import datetime
from json import JSONDecodeError
from pathlib import Path
import re
import time
from typing import Any, Callable, Optional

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
    CommentEvent,
    ConnectEvent,
    DisconnectEvent,
    FollowEvent,
    GiftEvent,
    JoinEvent,
    LikeEvent,
    LinkEvent,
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
from src.extractor import (
    extract_cohost_opponents,
    extract_gift_icon_url,
    extract_pk_opponents,
    extract_user_profile,
    matches_level_range,
    normalize_tiktok_username,
    summarize_user_badges_for_debug,
)
from src.foreign_filter import NationalityAssessment, matches_foreign_filter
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
        self._seen_gift_order_ids: deque[str] = deque(maxlen=1000)
        self._seen_gift_order_set: set[str] = set()
        self._stop_event = asyncio.Event()
        self._clients: list[TikTokLiveClient] = []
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
        self._enrich_queue: asyncio.Queue[UserProfile] = asyncio.Queue()
        self._queued_verify_ids: set[str] = set()
        self._gifter_enrich_queue: asyncio.Queue[UserProfile] = asyncio.Queue()
        self._queued_gifter_enrich_ids: set[str] = set()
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
        opponents = extract_pk_opponents(event, current_idol=idol_username)
        await self._register_discovered_opponents(opponents, idol_username=idol_username, label="PK")

    async def _handle_cohost_link(self, event: LinkEvent, idol_username: str) -> None:
        opponents = extract_cohost_opponents(event, current_idol=idol_username)
        await self._register_discovered_opponents(opponents, idol_username=idol_username, label="CO-HOST")

    async def _handle_gift_event(self, event: GiftEvent, idol_username: str) -> None:
        """Ghi nhận chính xác lượt đập quà (chống đếm trùng combo) + đẩy sự kiện realtime."""
        profile = await self._handle_raw_user(event.user, idol_username, "gift")

        # Bỏ qua các gói tin giữa chừng của 1 combo (chỉ chốt khi kết thúc streak hoặc quà đơn)
        if getattr(event, "streaking", False):
            return

        # Chống ghi trùng gói tin WebSocket phát lại bằng order_id / log_id của TikTok
        order_id = str(getattr(event, "order_id", "") or "").strip()
        if order_id:
            if order_id in self._seen_gift_order_set:
                return
            if len(self._seen_gift_order_ids) >= self._seen_gift_order_ids.maxlen:
                oldest = self._seen_gift_order_ids.popleft()
                self._seen_gift_order_set.discard(oldest)
            self._seen_gift_order_ids.append(order_id)
            self._seen_gift_order_set.add(order_id)

        gift = getattr(event, "gift", None)
        if gift is None or profile is None:
            return

        repeat_count = max(
            1,
            int(getattr(event, "repeat_count", None) or getattr(event, "combo_count", None) or 1),
        )
        unit_coins = max(0, int(getattr(gift, "diamond_count", 0) or 0))
        total_coins = repeat_count * unit_coins
        gift_name = (getattr(gift, "name", None) or f"Gift#{getattr(gift, 'id', 0)}").strip()
        gift_id = int(getattr(gift, "id", 0) or 0)
        gift_icon_url = extract_gift_icon_url(gift)
        sent_at = utc_now_iso()

        self.storage.record_gift(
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
        )
        self.stats.total_gift_drops += 1
        self.stats.total_gift_coins += total_coins
        idol_key = idol_username.lower()
        self._idol_scores[idol_key] = self._idol_scores.get(idol_key, 0) + total_coins

        # Tự động làm giàu profile (Bio, Contact, Công khai/Riêng tư, Follower) cho đại gia đập >= 100 xu
        if (
            total_coins >= 100
            and profile.username
            and profile.user_id not in self._saved_user_ids
            and profile.user_id not in self._queued_gifter_enrich_ids
        ):
            self._queued_gifter_enrich_ids.add(profile.user_id)
            self._gifter_enrich_queue.put_nowait(profile)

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
                "idol_username": idol_username,
                "gift_id": gift_id,
                "gift_name": gift_name,
                "gift_icon_url": gift_icon_url,
                "repeat_count": repeat_count,
                "unit_coins": unit_coins,
                "total_coins": total_coins,
                "est_usd": round(total_coins * 0.005, 3),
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

        self.stats.seen_user_ids.add(profile.user_id)
        if profile.gifter_level is not None:
            self.stats.seen_with_level.add(profile.user_id)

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
            if profile.username and profile.user_id not in self._queued_verify_ids:
                self._queued_verify_ids.add(profile.user_id)
                await self._enrich_queue.put(profile)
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
            self._log(f"[yellow][NGẮT KẾT NỐI][/yellow] Phòng live @{idol_username} đã ngắt kết nối.")

        @client.on(LiveEndEvent)
        async def on_live_end(event: LiveEndEvent) -> None:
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
            for idx, contributor in enumerate(getattr(event, "ranks", None) or [], start=1):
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

        @client.on(LinkMicBattleEvent)
        async def on_pk_battle(event: LinkMicBattleEvent) -> None:
            await self._handle_pk_battle(event, idol_username)

        @client.on(LinkEvent)
        async def on_cohost_link(event: LinkEvent) -> None:
            await self._handle_cohost_link(event, idol_username)

        return client

    async def _resolve_room_id_safely(self, client: TikTokLiveClient, idol_username: str) -> int:
        """
        Lấy room_id trực tiếp từ API (bỏ qua bước cào HTML vốn hay dính cookie chặn gây JSONDecodeError).
        Giãn cách nhẹ giữa các phòng để tránh TikTok giới hạn tốc độ khi mở nhiều phòng cùng lúc.
        """
        last_exc: Optional[Exception] = None
        for attempt in range(3):
            async with self._connect_lock:
                if self._stop_event.is_set():
                    raise asyncio.CancelledError()
                try:
                    room_id = int(await client.web.fetch_room_id_from_api(idol_username))
                    await asyncio.sleep(1.2)
                    return room_id
                except JSONDecodeError as exc:
                    last_exc = exc
                    await asyncio.sleep(2.0 * (attempt + 1))
                except Exception:
                    await asyncio.sleep(0.8)
                    raise
        assert last_exc is not None
        raise last_exc

    async def _check_idol_live_and_room_id(self, idol_username: str) -> Optional[int]:
        """
        Kiểm tra nhanh 1 idol có đang live không qua API trước khi mở WebSocket
        (tránh lãng phí lượt ký EulerStream cho các phòng đang offline).
        Trả về room_id nếu đang live (status == 2), ngược lại trả về None.
        """
        client = TikTokLiveClient(unique_id=f"@{idol_username}")
        try:
            async with self._connect_lock:
                if self._stop_event.is_set():
                    return None
                resp = await FetchRoomIdAPIRoute.fetch_user_room_data(client.web, idol_username)
                await asyncio.sleep(1.0)
            data = resp.get("data") or {}
            live_room = data.get("liveRoom") or {}
            user = data.get("user") or {}
            if live_room.get("status") == 2 and user.get("roomId"):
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
                picked: Optional[str] = None
                checked = 0
                pool_len = len(self._idol_pool)
                while checked < pool_len and self._idol_pool:
                    candidate = self._idol_pool.popleft()
                    checked += 1
                    key = candidate.lower()
                    if key in self._active_idols:
                        continue
                    cd_until = self._idol_cooldown_until.get(key, 0.0)
                    if now < cd_until:
                        self._idol_pool.append(candidate)
                        continue
                    picked = candidate
                    break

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

    async def _watch_idol(self, idol_username: str, initial_room_id: Optional[int] = None) -> None:
        idol_key = idol_username.lower()
        self._active_idols.add(idol_key)
        pending_room_id = initial_room_id
        try:
            while not self._stop_event.is_set():
                client = self._build_client(idol_username)
                self._clients.append(client)
                try:
                    resolved_room_id = pending_room_id or await self._resolve_room_id_safely(
                        client, idol_username
                    )
                    pending_room_id = None
                    task = await client.start(
                        room_id=resolved_room_id,
                        fetch_room_info=False,
                        fetch_gift_info=False,
                    )
                    stop_waiter = asyncio.create_task(self._stop_event.wait())
                    wait_tasks = {task, stop_waiter}
                    rotate_timer: Optional[asyncio.Task] = None
                    if self.config.continuous_rotate and self.config.room_max_minutes > 0:
                        rotate_timer = asyncio.create_task(
                            asyncio.sleep(self.config.room_max_minutes * 60)
                        )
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
                        self._log(
                            f"[cyan][XOAY PHÒNG][/cyan] @{idol_username} đã nghe đủ {self.config.room_max_minutes} phút "
                            f"→ nhường slot nhảy sang idol tiếp theo!"
                        )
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
                    self._log(
                        f"[yellow][GIỚI HẠN EULERSTREAM ({limit_kind})][/yellow] @{idol_username} → "
                        f"tự chờ {wait_sec}s rồi thử lại [dim](đăng ký key miễn phí tại eulerstream.com/pricing dán vào ô EulerStream Key trên web)[/dim]"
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
                    self._log(f"[red][LỖI][/red] @{idol_username}: {type(exc).__name__}: {exc}")
                    if self.config.continuous_rotate or self.config.retry_offline_seconds <= 0:
                        return
                finally:
                    await self._safe_disconnect(client)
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
            self._active_idols.discard(idol_key)
            # Khi rời phòng ở chế độ xoay vòng 24/7: đưa lại vào cuối bể sau cooldown để lát sau quay lại kiểm tra
            if self.config.continuous_rotate and not self._stop_event.is_set():
                # Phòng từng nổ nhiều xu (>= 1000 điểm) được ưu tiên quay lại sớm hơn (5 phút)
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
                    self._export_snapshot()
                    self._dirty_for_export = False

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
                asyncio.create_task(self._pool_manager_worker()),
            ]
        else:
            for idol in self.config.idols:
                self._spawn_idol_watcher(idol)
            bg_tasks = [asyncio.create_task(self._periodic_exporter())]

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
