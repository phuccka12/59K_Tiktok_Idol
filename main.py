from __future__ import annotations

import argparse
import asyncio
from datetime import datetime
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from rich.console import Console
from rich.table import Table

from src.crawler import CrawlConfig, TikTokLiveLevelCrawler, check_live_idols
from src.discoverer import discover_live_rooms, save_discovered_to_idols_file
from src.extractor import normalize_tiktok_username
from src.storage import ProfileStorage

console = Console()


def _load_idols_from_file(path: str | Path) -> list[str]:
    file_path = Path(path)
    if not file_path.exists():
        raise FileNotFoundError(f"Không tìm thấy file danh sách idol: {file_path}")
    idols: list[str] = []
    for line in file_path.read_text(encoding="utf-8").splitlines():
        cleaned = line.split("#", 1)[0].strip()
        if not cleaned:
            continue
        username = normalize_tiktok_username(cleaned)
        if username and username not in idols:
            idols.append(username)
    return idols


def _env_bool(name: str, default: bool = False) -> bool:
    val = os.getenv(name)
    if val is None:
        return default
    return val.strip().lower() in ("1", "true", "yes", "on")


def _env_int(name: str, default: int) -> int:
    val = os.getenv(name)
    if val is None or not val.strip():
        return default
    try:
        return int(val.strip())
    except ValueError:
        return default


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="tiktok-live-crawler",
        description="Tool crawl profile user xem livestream TikTok idol và lọc theo cấp độ (mặc định cấp 21–27).",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    # Subcommand: crawl
    p_crawl = sub.add_parser("crawl", help="Kết nối livestream idol và lọc profile user theo cấp độ.")
    p_crawl.add_argument(
        "-i",
        "--idols",
        nargs="+",
        default=[],
        help="Một hoặc nhiều @username / URL TikTok của idol đang live (VD: @idol1 @idol2).",
    )
    p_crawl.add_argument(
        "-f",
        "--file",
        dest="idols_file",
        default=None,
        help="Đường dẫn file .txt chứa danh sách idol (mỗi dòng 1 username/URL).",
    )
    p_crawl.add_argument(
        "--min-level",
        type=int,
        default=_env_int("MIN_LEVEL", 21),
        help="Cấp độ tối thiểu cần lọc (mặc định: 21).",
    )
    p_crawl.add_argument(
        "--max-level",
        type=int,
        default=_env_int("MAX_LEVEL", 27),
        help="Cấp độ tối đa cần lọc (mặc định: 27).",
    )
    p_crawl.add_argument(
        "-o",
        "--output-dir",
        default=os.getenv("OUTPUT_DIR", "output"),
        help="Thư mục lưu database và các file xuất CSV/JSON/Excel (mặc định: output).",
    )
    p_crawl.add_argument(
        "--duration",
        type=int,
        default=0,
        help="Thời gian chạy tính bằng giây (0 = chạy đến khi nhấn Ctrl+C).",
    )
    p_crawl.add_argument(
        "--retry-offline",
        type=int,
        default=0,
        help="Nếu idol chưa live, tự động kiểm tra lại sau N giây (0 = không thử lại).",
    )
    p_crawl.add_argument(
        "--enrich",
        action="store_true",
        default=_env_bool("ENRICH_PROFILE", True),
        help="Tự động kiểm tra tài khoản công khai/riêng tư và tải thêm bio/stats (mặc định: BẬT).",
    )
    p_crawl.add_argument(
        "--no-enrich",
        action="store_true",
        help="Tắt bước kiểm tra thêm qua API profile.",
    )
    p_crawl.add_argument(
        "--sign-api-key",
        default=os.getenv("SIGN_API_KEY", ""),
        help="EulerStream API key (tùy chọn, hoặc khai báo trong file .env).",
    )
    p_crawl.add_argument(
        "--save-all-levels",
        action="store_true",
        help="Lưu tất cả user có tương tác (không chỉ riêng cấp 21–27) để lọc lại sau bằng lệnh export.",
    )
    p_crawl.add_argument(
        "--debug-levels",
        type=int,
        default=0,
        help="In ra cấu trúc badge/level của N user đầu tiên để kiểm tra thực tế.",
    )
    p_crawl.add_argument(
        "--auto-pk",
        action="store_true",
        help="Tự động kết nối thêm sang phòng live của đối thủ PK khi phát hiện trận PK.",
    )
    p_crawl.add_argument(
        "--max-rooms",
        type=int,
        default=5,
        help="Số phòng live mở tối đa cùng lúc khi bật --auto-pk (mặc định: 5).",
    )
    p_crawl.add_argument(
        "--include-private",
        action="store_true",
        help="Giữ lại cả tài khoản riêng tư (mặc định tự động loại tài khoản riêng tư).",
    )
    p_crawl.add_argument(
        "--watch-clipboard",
        action="store_true",
        help="Tự động bắt mọi link TikTok LIVE bạn bấm Copy (Ctrl+C) trên Chrome bình thường, lưu vào idols.txt và kết nối ngay.",
    )
    p_crawl.add_argument(
        "--no-rotate",
        action="store_true",
        help="Tắt chế độ xoay vòng 24/7 (mặc định BẬT tự xoay vòng qua toàn bộ bể idol trong idols.txt).",
    )
    p_crawl.add_argument(
        "--room-minutes",
        type=int,
        default=30,
        help="Số phút tối đa nghe 1 phòng trước khi tự nhảy sang idol kế tiếp (mặc định: 30).",
    )
    p_crawl.add_argument(
        "--region-mode",
        choices=["foreign_strict", "exclude_vn", "all"],
        default=os.getenv("REGION_MODE", "foreign_strict"),
        help=(
            "Chế độ lọc quốc tịch: "
            "foreign_strict = CHỈ lấy user có dấu hiệu rõ ràng là người nước ngoài (mặc định); "
            "exclude_vn = loại user Việt Nam, giữ nước ngoài + chưa rõ; "
            "all = lấy tất cả."
        ),
    )

    # Subcommand: check-live
    p_check = sub.add_parser(
        "check-live",
        help="Quét danh sách idol xem ai đang live, có thể tự động crawl luôn những idol đang live.",
    )
    p_check.add_argument(
        "-i",
        "--idols",
        nargs="+",
        default=[],
        help="Danh sách @username / URL idol cần kiểm tra.",
    )
    p_check.add_argument(
        "-f",
        "--file",
        dest="idols_file",
        default=None,
        help="File .txt chứa danh sách idol cần kiểm tra (VD: idols.txt).",
    )
    p_check.add_argument(
        "--crawl",
        action="store_true",
        help="Tự động bắt đầu crawl ngay trên các idol đang live tìm được.",
    )
    p_check.add_argument("--min-level", type=int, default=_env_int("MIN_LEVEL", 21))
    p_check.add_argument("--max-level", type=int, default=_env_int("MAX_LEVEL", 27))
    p_check.add_argument("-o", "--output-dir", default=os.getenv("OUTPUT_DIR", "output"))
    p_check.add_argument("--duration", type=int, default=0)
    p_check.add_argument("--enrich", action="store_true", default=_env_bool("ENRICH_PROFILE", True))
    p_check.add_argument("--no-enrich", action="store_true")
    p_check.add_argument("--auto-pk", action="store_true")
    p_check.add_argument("--max-rooms", type=int, default=5)
    p_check.add_argument(
        "--region-mode",
        choices=["foreign_strict", "exclude_vn", "all"],
        default=os.getenv("REGION_MODE", "foreign_strict"),
    )
    p_check.add_argument("--include-private", action="store_true")
    p_check.add_argument("--watch-clipboard", action="store_true")
    p_check.add_argument("--sign-api-key", default=os.getenv("SIGN_API_KEY", ""))

    # Subcommand: discover
    p_disc = sub.add_parser(
        "discover",
        help="Mở Chrome tại tiktok.com/live, tự động gom link các phiên đang live vào idols.txt (có thể crawl ngay).",
    )
    p_disc.add_argument(
        "-n",
        "--count",
        type=int,
        default=15,
        help="Số phiên đang live muốn tự động tìm (mặc định: 15).",
    )
    p_disc.add_argument(
        "--url",
        default="https://www.tiktok.com/live",
        help="Trang LIVE TikTok để quét (mặc định: https://www.tiktok.com/live).",
    )
    p_disc.add_argument(
        "-f",
        "--file",
        dest="idols_file",
        default="idols.txt",
        help="File lưu danh sách link live tìm được (mặc định: idols.txt).",
    )
    p_disc.add_argument(
        "--replace",
        action="store_true",
        help="Thay mới hoàn toàn file idols.txt bằng danh sách vừa tìm được (mặc định: nối thêm).",
    )
    p_disc.add_argument(
        "--foreign-idols",
        action="store_true",
        help="Loại bỏ các phòng live có dấu hiệu idol Việt Nam, ưu tiên giữ idol nước ngoài.",
    )
    p_disc.add_argument(
        "--scrolls",
        type=int,
        default=12,
        help="Số lần tự cuộn/chuyển phiên live trên trang để gom thêm link (mặc định: 12).",
    )
    p_disc.add_argument(
        "--timeout",
        type=int,
        default=180,
        help="Thời gian chờ tối đa cho bước tìm phiên live tính bằng giây (mặc định: 180).",
    )
    p_disc.add_argument(
        "--crawl",
        action="store_true",
        help="Tự động bắt đầu crawl lọc user cấp 21–27 ngay sau khi tìm xong phiên live.",
    )
    p_disc.add_argument("--min-level", type=int, default=_env_int("MIN_LEVEL", 21))
    p_disc.add_argument("--max-level", type=int, default=_env_int("MAX_LEVEL", 27))
    p_disc.add_argument("-o", "--output-dir", default=os.getenv("OUTPUT_DIR", "output"))
    p_disc.add_argument("--duration", type=int, default=0)
    p_disc.add_argument("--enrich", action="store_true", default=_env_bool("ENRICH_PROFILE", True))
    p_disc.add_argument("--no-enrich", action="store_true")
    p_disc.add_argument("--auto-pk", action="store_true")
    p_disc.add_argument("--max-rooms", type=int, default=5)
    p_disc.add_argument(
        "--region-mode",
        choices=["foreign_strict", "exclude_vn", "all"],
        default=os.getenv("REGION_MODE", "foreign_strict"),
    )
    p_disc.add_argument("--include-private", action="store_true")
    p_disc.add_argument("--sign-api-key", default=os.getenv("SIGN_API_KEY", ""))

    # Subcommand: export
    p_export = sub.add_parser("export", help="Xuất lại dữ liệu từ SQLite ra CSV, JSON và Excel (.xlsx).")
    p_export.add_argument(
        "--db",
        default="output/tiktok_users_lv21_27_foreign_strict.db",
        help="Đường dẫn file SQLite database.",
    )
    p_export.add_argument(
        "-o",
        "--output-dir",
        default="output",
        help="Thư mục xuất file.",
    )
    p_export.add_argument(
        "--prefix",
        default="",
        help="Tiền tố tên file xuất (để trống sẽ tự gắn ngày giờ, VD: tiktok_users_2026-12-08_09h08).",
    )
    p_export.add_argument("--min-level", type=int, default=21, help="Lọc cấp tối thiểu (mặc định: 21).")
    p_export.add_argument("--max-level", type=int, default=27, help="Lọc cấp tối đa (mặc định: 27).")
    p_export.add_argument("--idol", default=None, help="Chỉ lọc user đã xem phòng live của idol này.")
    p_export.add_argument(
        "--region-mode",
        choices=["foreign_strict", "exclude_vn", "all"],
        default="all",
        help="Lọc lại theo quốc tịch khi xuất file (mặc định: all).",
    )
    p_export.add_argument(
        "--include-private",
        action="store_true",
        help="Giữ lại cả tài khoản riêng tư khi xuất file (mặc định chỉ xuất công khai).",
    )

    # Subcommand: stats
    p_stats = sub.add_parser("stats", help="Xem thống kê số lượng user theo cấp độ và theo idol.")
    p_stats.add_argument(
        "--db",
        default="output/tiktok_users_lv21_27_foreign_strict.db",
        help="Đường dẫn file SQLite database.",
    )

    # Subcommand: show
    p_show = sub.add_parser("show", help="Hiển thị danh sách user đã lọc theo dạng bảng cột ngay trên terminal.")
    p_show.add_argument(
        "--db",
        default="output/tiktok_users_lv21_27_foreign_strict.db",
        help="Đường dẫn file SQLite database.",
    )
    p_show.add_argument("--min-level", type=int, default=21)
    p_show.add_argument("--max-level", type=int, default=27)
    p_show.add_argument(
        "--region-mode",
        choices=["foreign_strict", "exclude_vn", "all"],
        default="all",
    )
    p_show.add_argument("--limit", type=int, default=50, help="Số dòng tối đa hiển thị (mặc định: 50).")

    return parser


def cmd_crawl(args: argparse.Namespace) -> int:
    if args.min_level > args.max_level:
        console.print("[red]Lỗi: --min-level không được lớn hơn --max-level.[/red]")
        return 1

    idols: list[str] = []
    for raw in args.idols:
        u = normalize_tiktok_username(raw)
        if u and u not in idols:
            idols.append(u)

    if args.idols_file:
        for u in _load_idols_from_file(args.idols_file):
            if u not in idols:
                idols.append(u)

    if not idols and not args.watch_clipboard:
        console.print(
            "[red]Bạn cần truyền ít nhất 1 idol bằng --idols @ten_idol, --file idols.txt, hoặc bật --watch-clipboard[/red]"
        )
        return 1

    config = CrawlConfig(
        idols=idols,
        min_level=args.min_level,
        max_level=args.max_level,
        output_dir=Path(args.output_dir),
        sign_api_key=args.sign_api_key or None,
        enrich_profile=bool(args.enrich and not args.no_enrich),
        duration_seconds=args.duration,
        retry_offline_seconds=args.retry_offline,
        save_all_levels=args.save_all_levels,
        debug_levels=args.debug_levels,
        auto_pk=args.auto_pk,
        max_rooms=max(1, args.max_rooms),
        region_mode=args.region_mode,
        public_only=not args.include_private,
        verified_public_only=not args.include_private,
        watch_clipboard=args.watch_clipboard,
        idols_file=Path(args.idols_file) if args.idols_file else Path("idols.txt"),
        continuous_rotate=not args.no_rotate,
        room_max_minutes=max(5, args.room_minutes),
    )
    crawler = TikTokLiveLevelCrawler(config=config, console=console)
    try:
        asyncio.run(crawler.run())
    except KeyboardInterrupt:
        pass
    return 0


def cmd_check_live(args: argparse.Namespace) -> int:
    idols: list[str] = []
    for raw in args.idols:
        u = normalize_tiktok_username(raw)
        if u and u not in idols:
            idols.append(u)
    if args.idols_file:
        for u in _load_idols_from_file(args.idols_file):
            if u not in idols:
                idols.append(u)
    if not idols:
        console.print("[red]Bạn cần truyền ít nhất 1 idol bằng --idols hoặc --file idols.txt[/red]")
        return 1

    console.print(f"[bold]Đang kiểm tra trạng thái live của {len(idols)} idol...[/bold]")
    results = asyncio.run(check_live_idols(idols, sign_api_key=args.sign_api_key or None))

    table = Table(title="KẾT QUẢ KIỂM TRA TRẠNG THÁI LIVE")
    table.add_column("Idol", style="cyan")
    table.add_column("Trạng thái", style="bold")

    live_idols: list[str] = []
    for username, is_live, note in results:
        if is_live:
            live_idols.append(username)
            table.add_row(f"@{username}", "[bold green]ĐANG LIVE[/bold green]")
        else:
            table.add_row(f"@{username}", f"[dim]{note}[/dim]")

    console.print(table)
    console.print(f"Tổng đang live: [bold green]{len(live_idols)}[/bold green] / {len(results)}")

    if args.crawl:
        if not live_idols:
            console.print("[yellow]Không có idol nào đang live để bắt đầu crawl.[/yellow]")
            return 0
        selected = live_idols[: max(1, args.max_rooms)]
        config = CrawlConfig(
            idols=selected,
            min_level=args.min_level,
            max_level=args.max_level,
            output_dir=Path(args.output_dir),
            sign_api_key=args.sign_api_key or None,
            enrich_profile=bool(args.enrich and not args.no_enrich),
            duration_seconds=args.duration,
            auto_pk=args.auto_pk,
            max_rooms=max(1, args.max_rooms),
            region_mode=args.region_mode,
            public_only=not args.include_private,
            verified_public_only=not args.include_private,
            watch_clipboard=args.watch_clipboard,
            idols_file=Path(args.idols_file) if args.idols_file else Path("idols.txt"),
        )
        crawler = TikTokLiveLevelCrawler(config=config, console=console)
        try:
            asyncio.run(crawler.run())
        except KeyboardInterrupt:
            pass
    return 0


def cmd_discover(args: argparse.Namespace) -> int:
    try:
        rooms = asyncio.run(
            discover_live_rooms(
                target_count=max(1, args.count),
                start_url=args.url,
                scroll_rounds=max(1, args.scrolls),
                timeout_seconds=max(20, args.timeout),
                foreign_idols_only=args.foreign_idols,
                console=console,
            )
        )
    except KeyboardInterrupt:
        console.print("\n[yellow]Đã dừng bước tìm phiên live.[/yellow]")
        return 0

    if not rooms:
        console.print(
            "[yellow]Chưa gom được phiên live nào (có thể TikTok cần đăng nhập/xác minh trên Chrome). "
            "Hãy thử chạy lại với --timeout 120 và xác minh trên cửa sổ Chrome nhé.[/yellow]"
        )
        return 0

    added, total = save_discovered_to_idols_file(
        rooms,
        idols_file=args.idols_file,
        replace=args.replace,
    )
    console.print(
        f"[bold green]Đã lưu {added} link live mới vào {args.idols_file} (tổng {total} idol trong file).[/bold green]"
    )

    if args.crawl:
        selected = [r.username for r in rooms[: max(1, args.max_rooms)]]
        console.print(
            f"\n[bold cyan]Chuyển sang crawl tự động {len(selected)} phiên live vừa tìm được...[/bold cyan]\n"
        )
        config = CrawlConfig(
            idols=selected,
            min_level=args.min_level,
            max_level=args.max_level,
            output_dir=Path(args.output_dir),
            sign_api_key=args.sign_api_key or None,
            enrich_profile=bool(args.enrich and not args.no_enrich),
            duration_seconds=args.duration,
            auto_pk=args.auto_pk,
            max_rooms=max(1, args.max_rooms),
            region_mode=args.region_mode,
            public_only=not args.include_private,
            verified_public_only=not args.include_private,
        )
        crawler = TikTokLiveLevelCrawler(config=config, console=console)
        try:
            asyncio.run(crawler.run())
        except KeyboardInterrupt:
            pass
    return 0


def cmd_export(args: argparse.Namespace) -> int:
    db_path = Path(args.db)
    if not db_path.exists():
        console.print(f"[red]Không tìm thấy database: {db_path}[/red]")
        return 1
    storage = ProfileStorage(db_path)
    try:
        prefix = args.prefix.strip() or f"tiktok_users_{datetime.now().strftime('%Y-%m-%d_%Hh%M')}"
        exported = storage.export_all(
            output_dir=args.output_dir,
            prefix=prefix,
            min_level=args.min_level,
            max_level=args.max_level,
            idol_username=args.idol,
            region_mode=args.region_mode,
            public_only=not args.include_private,
            verified_public_only=not args.include_private,
        )
        rows = storage.fetch_users(
            min_level=args.min_level,
            max_level=args.max_level,
            idol_username=args.idol,
            region_mode=args.region_mode,
            public_only=not args.include_private,
            verified_public_only=not args.include_private,
        )
        console.print(
            f"[bold green]Đã xuất {len(rows):,} user (cấp {args.min_level}–{args.max_level}):[/bold green]"
        )
        for fmt, path in exported.items():
            console.print(f"  - {fmt.upper()}: {path}")
    finally:
        storage.close()
    return 0


def cmd_stats(args: argparse.Namespace) -> int:
    db_path = Path(args.db)
    if not db_path.exists():
        console.print(f"[red]Không tìm thấy database: {db_path}[/red]")
        return 1
    storage = ProfileStorage(db_path)
    try:
        stats = storage.get_stats()
    finally:
        storage.close()

    console.print(f"\n[bold]Tổng số user trong DB ({db_path}):[/bold] [green]{stats['total_users']:,}[/green]\n")

    lvl_table = Table(title="Phân bố theo cấp độ (Gifter Level)")
    lvl_table.add_column("Cấp độ", style="cyan")
    lvl_table.add_column("Số user", style="bold green", justify="right")
    for lvl, cnt in stats["by_level"].items():
        lvl_table.add_row(f"Lv.{lvl}" if lvl is not None else "Không rõ", f"{cnt:,}")
    console.print(lvl_table)

    if stats.get("by_nationality"):
        nat_table = Table(title="Phân bố theo nhóm quốc tịch")
        nat_table.add_column("Nhóm", style="yellow")
        nat_table.add_column("Số user", style="bold green", justify="right")
        for nat, cnt in stats["by_nationality"].items():
            nat_table.add_row(str(nat), f"{cnt:,}")
        console.print(nat_table)

    if stats["by_idol"]:
        idol_table = Table(title="Phân bố theo phòng Live Idol")
        idol_table.add_column("Idol", style="magenta")
        idol_table.add_column("Số user", style="bold green", justify="right")
        for idol, cnt in stats["by_idol"].items():
            idol_table.add_row(f"@{idol}", f"{cnt:,}")
        console.print(idol_table)
    return 0


def cmd_show(args: argparse.Namespace) -> int:
    db_path = Path(args.db)
    if not db_path.exists():
        console.print(f"[red]Không tìm thấy database: {db_path}[/red]")
        return 1
    storage = ProfileStorage(db_path)
    try:
        rows = storage.fetch_users(
            min_level=args.min_level,
            max_level=args.max_level,
            region_mode=args.region_mode,
        )
    finally:
        storage.close()

    shown = rows[: max(1, args.limit)]
    table = Table(
        title=f"DANH SÁCH USER TIKTOK LIVE ({len(shown)}/{len(rows)} user)",
        show_lines=True,
    )
    table.add_column("#", justify="right", style="dim")
    table.add_column("Cấp", justify="center", style="bold cyan")
    table.add_column("Username", style="bold green")
    table.add_column("Nickname", style="white")
    table.add_column("Follower", justify="right")
    table.add_column("Following", justify="right")
    table.add_column("Tín hiệu", style="yellow")
    table.add_column("Idol", style="magenta")
    table.add_column("Thời gian", style="dim")
    table.add_column("Profile URL", style="blue")

    for idx, item in enumerate(shown, start=1):
        lvl = f"Lv.{item['gifter_level']}" if item.get("gifter_level") is not None else "-"
        flw = f"{item['follower_count']:,}" if item.get("follower_count") is not None else "-"
        flg = f"{item['following_count']:,}" if item.get("following_count") is not None else "-"
        sig = item.get("detected_country") or item.get("detected_language") or item.get("nationality_reason") or "-"
        seen_at = str(item.get("last_seen_at") or "")[:16].replace("T", " ") or "-"
        table.add_row(
            str(idx),
            lvl,
            f"@{item.get('username', '')}",
            str(item.get("nickname") or ""),
            flw,
            flg,
            str(sig),
            f"@{item.get('idol_username', '')}",
            seen_at,
            str(item.get("profile_url") or ""),
        )

    console.print(table)
    return 0


def main(argv: list[str] | None = None) -> int:
    load_dotenv()
    parser = build_parser()
    args = parser.parse_args(argv)

    if args.command == "crawl":
        return cmd_crawl(args)
    if args.command == "check-live":
        return cmd_check_live(args)
    if args.command == "discover":
        return cmd_discover(args)
    if args.command == "export":
        return cmd_export(args)
    if args.command == "stats":
        return cmd_stats(args)
    if args.command == "show":
        return cmd_show(args)
    return 1


if __name__ == "__main__":
    sys.exit(main())
