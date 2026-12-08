from __future__ import annotations

import asyncio
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Optional

from rich.console import Console
from rich.table import Table

from src.extractor import normalize_tiktok_username
from src.foreign_filter import classify_user_nationality

_LIVE_HREF_RE = re.compile(r"/@([A-Za-z0-9._]{2,32})/live(?:\b|[/?#]|$)")


@dataclass
class DiscoveredLiveRoom:
    username: str
    nickname: str = ""
    title: str = ""
    viewer_count: Optional[int] = None
    room_id: Optional[int] = None
    source: str = "dom"
    nationality_status: str = "unknown"

    @property
    def url(self) -> str:
        return f"https://www.tiktok.com/@{self.username}/live"


def extract_live_usernames_from_hrefs(hrefs: list[str]) -> list[str]:
    """Tách danh sách username từ các đường dẫn /@username/live trên DOM."""
    found: list[str] = []
    seen: set[str] = set()
    for href in hrefs:
        if not href:
            continue
        for match in _LIVE_HREF_RE.finditer(href):
            username = normalize_tiktok_username(match.group(1))
            if not username:
                continue
            key = username.lower()
            if key not in seen:
                seen.add(key)
                found.append(username)
    return found


def extract_rooms_from_feed_json(payload: Any) -> list[DiscoveredLiveRoom]:
    """
    Đọc đệ quy các phòng đang live từ JSON phản hồi tự nhiên của trang tiktok.com/live
    (webcast/feed, live/detail, recommend...).
    """
    rooms: dict[str, DiscoveredLiveRoom] = {}

    def _walk(node: Any) -> None:
        if isinstance(node, list):
            for item in node:
                _walk(item)
            return
        if not isinstance(node, dict):
            return

        # Dạng 1: webcast feed room object có 'owner' (chứa display_id / unique_id)
        owner = node.get("owner")
        if isinstance(owner, dict):
            raw_u = owner.get("display_id") or owner.get("unique_id") or owner.get("uniqueId") or ""
            username = normalize_tiktok_username(str(raw_u))
            if username:
                nickname = str(owner.get("nickname") or "").strip()
                title = str(node.get("title") or "").strip()
                vc_raw = node.get("user_count")
                viewer_count = int(vc_raw) if isinstance(vc_raw, int) and vc_raw >= 0 else None
                rid_raw = node.get("id") or node.get("id_str") or node.get("room_id")
                room_id: Optional[int] = None
                try:
                    if rid_raw and int(rid_raw) > 0:
                        room_id = int(rid_raw)
                except (TypeError, ValueError):
                    pass

                assessment = classify_user_nationality(
                    username=username,
                    nickname=nickname,
                    bio=title,
                )
                key = username.lower()
                existing = rooms.get(key)
                if existing is None or (viewer_count or 0) > (existing.viewer_count or 0):
                    rooms[key] = DiscoveredLiveRoom(
                        username=username,
                        nickname=nickname,
                        title=title,
                        viewer_count=viewer_count,
                        room_id=room_id,
                        source="feed_json",
                        nationality_status=assessment.status,
                    )

        # Dạng 2: object có 'author' + 'roomId' / 'liveRoom'
        author = node.get("author")
        if isinstance(author, dict) and (node.get("roomId") or node.get("liveRoom")):
            raw_u = author.get("uniqueId") or author.get("display_id") or ""
            username = normalize_tiktok_username(str(raw_u))
            if username and username.lower() not in rooms:
                nickname = str(author.get("nickname") or "").strip()
                title = str(node.get("title") or "").strip()
                assessment = classify_user_nationality(
                    username=username,
                    nickname=nickname,
                    bio=title,
                )
                rooms[username.lower()] = DiscoveredLiveRoom(
                    username=username,
                    nickname=nickname,
                    title=title,
                    source="feed_json",
                    nationality_status=assessment.status,
                )

        for val in node.values():
            if isinstance(val, (dict, list)):
                _walk(val)

    _walk(payload)
    return list(rooms.values())


def save_discovered_to_idols_file(
    rooms: list[DiscoveredLiveRoom],
    idols_file: str | Path = "idols.txt",
    replace: bool = False,
) -> tuple[int, int]:
    """
    Ghi danh sách link live vào file idols.txt (chống trùng lặp).
    Trả về (added_count, total_count).
    """
    path = Path(idols_file)
    path.parent.mkdir(parents=True, exist_ok=True)

    header = [
        "# Danh sách idol TikTok cần theo dõi live (mỗi dòng 1 username hoặc link TikTok)",
        "# Dòng bắt đầu bằng dấu # sẽ được bỏ qua.",
    ]

    existing_urls: list[str] = []
    seen: set[str] = set()

    if not replace and path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            cleaned = line.split("#", 1)[0].strip()
            if not cleaned:
                continue
            username = normalize_tiktok_username(cleaned)
            if username and username.lower() not in seen:
                seen.add(username.lower())
                existing_urls.append(f"https://www.tiktok.com/@{username}/live")

    added = 0
    for room in rooms:
        key = room.username.lower()
        if key not in seen:
            seen.add(key)
            existing_urls.append(room.url)
            added += 1

    content = "\n".join(header + existing_urls) + "\n"
    path.write_text(content, encoding="utf-8")
    return added, len(existing_urls)


async def discover_live_rooms(
    target_count: int = 15,
    start_url: str = "https://www.tiktok.com/live",
    scroll_rounds: int = 10,
    timeout_seconds: int = 90,
    foreign_idols_only: bool = False,
    profile_dir: str | Path = ".browser_profile",
    console: Optional[Console] = None,
) -> list[DiscoveredLiveRoom]:
    """
    Mở trình duyệt Chrome/Edge thật (hiển thị) tại https://www.tiktok.com/live,
    tự động thu thập danh sách các phòng đang livestream từ trang công khai.

    Không vượt CAPTCHA/anti-bot: nếu TikTok hiển thị cửa sổ xác minh hoặc đăng nhập,
    người dùng thao tác trực tiếp trên cửa sổ trình duyệt và tool tự động tiếp tục.
    """
    from playwright.async_api import async_playwright

    out = console or Console()
    found: dict[str, DiscoveredLiveRoom] = {}
    profile_path = Path(profile_dir).resolve()
    profile_path.mkdir(parents=True, exist_ok=True)

    def _merge_room(room: DiscoveredLiveRoom) -> None:
        key = room.username.lower()
        if foreign_idols_only and room.nationality_status == "vietnamese":
            return
        existing = found.get(key)
        if existing is None:
            found[key] = room
            vc_txt = f" ({room.viewer_count:,} xem)" if room.viewer_count is not None else ""
            out.print(
                f"[green][LIVE #{len(found)}/{target_count}][/green] "
                f"@{room.username}{vc_txt} — {room.url}"
            )
        else:
            if not existing.nickname and room.nickname:
                existing.nickname = room.nickname
            if not existing.title and room.title:
                existing.title = room.title
            if (room.viewer_count or 0) > (existing.viewer_count or 0):
                existing.viewer_count = room.viewer_count
            if room.room_id and not existing.room_id:
                existing.room_id = room.room_id
            if existing.nationality_status == "unknown" and room.nationality_status != "unknown":
                existing.nationality_status = room.nationality_status

    async def _on_response(response) -> None:
        try:
            url = response.url.lower()
            if response.status != 200:
                return
            if not any(
                token in url
                for token in ("webcast", "api/live", "live/detail", "recommend", "room/enter", "feed")
            ):
                return
            ctype = (response.headers.get("content-type") or "").lower()
            if "json" not in ctype:
                return
            data = await response.json()
            for room in extract_rooms_from_feed_json(data):
                _merge_room(room)
        except Exception:
            pass

    out.print(
        f"[bold cyan]Đang mở trình duyệt tại {start_url} để tự động tìm {target_count} phiên đang LIVE...[/bold cyan]"
    )
    out.print(
        "[dim]Mẹo: Nếu TikTok hiện bảng đăng nhập hoặc xác minh trên cửa sổ trình duyệt, "
        "bạn chỉ cần thao tác tay trực tiếp trên cửa sổ đó — tool sẽ tự gom link ngay khi thấy danh sách LIVE.[/dim]\n"
    )

    async with async_playwright() as pw:
        context = None
        for channel in ("chrome", "msedge", None):
            try:
                launch_kwargs: dict[str, Any] = {
                    "user_data_dir": str(profile_path),
                    "headless": False,
                    "viewport": {"width": 1280, "height": 860},
                }
                if channel is not None:
                    launch_kwargs["channel"] = channel
                context = await pw.chromium.launch_persistent_context(**launch_kwargs)
                break
            except Exception:
                continue

        if context is None:
            raise RuntimeError(
                "Không khởi chạy được Chrome/Edge qua Playwright. Hãy đảm bảo máy có Chrome/Edge hoặc chạy `playwright install chromium`."
            )

        try:
            page = context.pages[0] if context.pages else await context.new_page()
            page.on("response", lambda resp: asyncio.create_task(_on_response(resp)))

            try:
                await page.goto(start_url, wait_until="domcontentloaded", timeout=35000)
            except Exception:
                pass

            loop = asyncio.get_running_loop()
            deadline = loop.time() + max(30, timeout_seconds)
            scroll_done = 0
            login_notice_printed = False

            while loop.time() < deadline and len(found) < target_count:
                # 1. Lấy link trực tiếp từ URL hiện tại & các thẻ <a> trên trang
                try:
                    cur_url = page.url
                    for u in extract_live_usernames_from_hrefs([cur_url]):
                        _merge_room(DiscoveredLiveRoom(username=u, source="page_url"))

                    hrefs: list[str] = await page.eval_on_selector_all(
                        "a[href*='/live']",
                        "els => els.map(e => e.getAttribute('href') || '')",
                    )
                    for u in extract_live_usernames_from_hrefs(hrefs):
                        assessment = classify_user_nationality(username=u)
                        _merge_room(
                            DiscoveredLiveRoom(
                                username=u,
                                source="dom_link",
                                nationality_status=assessment.status,
                            )
                        )
                except Exception:
                    pass

                if len(found) >= target_count:
                    break

                # Kiểm tra nếu TikTok đang hiện 'No LIVE streams for you yet' (chưa đăng nhập) -> dừng cuộn để người dùng đăng nhập
                needs_login = False
                if not found:
                    try:
                        body_text = await page.evaluate(
                            "() => (document.body && document.body.innerText || '').slice(0, 800)"
                        )
                        lower_body = (body_text or "").lower()
                        if "no live streams for you yet" in lower_body or (
                            "log in" in lower_body and "discover live" in lower_body
                        ):
                            needs_login = True
                    except Exception:
                        pass

                if needs_login:
                    if not login_notice_printed:
                        login_notice_printed = True
                        out.print(
                            "\n[bold yellow]⚠ TikTok yêu cầu ĐĂNG NHẬP 1 LẦN để mở danh sách LIVE đề xuất![/bold yellow]\n"
                            "→ Hãy bấm nút [bold]Log in[/bold] trên cửa sổ Chrome đang mở (quét QR bằng app TikTok trên điện thoại mất ~5 giây).\n"
                            "→ Đăng nhập xong tool sẽ [bold green]tự nhớ tài khoản[/bold green] cho mọi lần chạy sau và tự gom link LIVE ngay!\n"
                        )
                    await asyncio.sleep(2.5)
                    continue

                # 2. Cuộn nhẹ / chuyển live tiếp theo để TikTok nạp thêm danh sách phòng đang live
                if scroll_done < scroll_rounds:
                    scroll_done += 1
                    try:
                        await page.mouse.wheel(0, 900)
                        await asyncio.sleep(1.2)
                        await page.keyboard.press("ArrowDown")
                    except Exception:
                        pass
                await asyncio.sleep(2.0)

        finally:
            await context.close()

    # Sắp xếp ưu tiên: nước ngoài xác nhận -> đông người xem nhất
    def _sort_key(r: DiscoveredLiveRoom) -> tuple[int, int]:
        nat_score = 2 if r.nationality_status == "foreign_confirmed" else (1 if r.nationality_status == "unknown" else 0)
        return (nat_score, r.viewer_count or 0)

    ranked = sorted(found.values(), key=_sort_key, reverse=True)[:target_count]

    table = Table(title=f"ĐÃ TÌM THẤY {len(ranked)} PHIÊN ĐANG LIVE", show_lines=True)
    table.add_column("#", justify="right", style="dim")
    table.add_column("Idol", style="bold cyan")
    table.add_column("Nickname / Tiêu đề")
    table.add_column("Người xem", justify="right", style="green")
    table.add_column("Nhóm", style="yellow")
    table.add_column("Link Live", style="blue")

    for idx, r in enumerate(ranked, start=1):
        label = " / ".join(x for x in (r.nickname, r.title[:35]) if x) or "-"
        vc = f"{r.viewer_count:,}" if r.viewer_count is not None else "-"
        table.add_row(str(idx), f"@{r.username}", label, vc, r.nationality_status, r.url)

    out.print()
    out.print(table)
    return ranked
