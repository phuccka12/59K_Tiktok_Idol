from __future__ import annotations

import csv
from datetime import datetime, timedelta
import json
import sqlite3
from pathlib import Path
from typing import Optional

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

from src.extractor import extract_contacts_from_bio
from src.foreign_filter import classify_user_nationality
from src.models import EXPORT_COLUMNS, UserProfile


def _merge_csv_tokens(existing: str, new_val: str) -> str:
    tokens = [t.strip() for t in (existing or "").split(",") if t.strip()]
    for item in (new_val or "").split(","):
        cleaned = item.strip()
        if cleaned and cleaned not in tokens:
            tokens.append(cleaned)
    return ", ".join(tokens)


def _period_to_since_iso(period: str) -> Optional[str]:
    p = (period or "all").strip().lower()
    now = datetime.now()
    if p == "today":
        return now.strftime("%Y-%m-%dT00:00:00")
    if p == "week":
        return (now - timedelta(days=7)).strftime("%Y-%m-%dT00:00:00")
    if p == "month":
        return (now - timedelta(days=30)).strftime("%Y-%m-%dT00:00:00")
    return None


_MIGRATION_COLUMNS: list[tuple[str, str]] = [
    ("nationality_status", "TEXT DEFAULT 'unknown'"),
    ("nationality_reason", "TEXT DEFAULT ''"),
    ("detected_country", "TEXT DEFAULT ''"),
    ("detected_language", "TEXT DEFAULT ''"),
    ("sample_comment", "TEXT DEFAULT ''"),
    ("is_private", "INTEGER DEFAULT 0"),
    ("privacy_status", "TEXT DEFAULT 'unverified'"),
    ("contact_in_bio", "TEXT DEFAULT ''"),
    ("contacted", "INTEGER DEFAULT 0"),
    ("note", "TEXT DEFAULT ''"),
    ("gift_count", "INTEGER DEFAULT 0"),
    ("total_coins", "INTEGER DEFAULT 0"),
]


class ProfileStorage:
    """Lưu trữ SQLite chống trùng lặp và xuất CSV / JSON / Excel (.xlsx)."""

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(self.db_path)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                user_id TEXT PRIMARY KEY,
                username TEXT NOT NULL,
                nickname TEXT DEFAULT '',
                sec_uid TEXT DEFAULT '',
                profile_url TEXT DEFAULT '',
                gifter_level INTEGER,
                fan_club_level INTEGER,
                level_source TEXT DEFAULT '',
                nationality_status TEXT DEFAULT 'unknown',
                nationality_reason TEXT DEFAULT '',
                detected_country TEXT DEFAULT '',
                detected_language TEXT DEFAULT '',
                sample_comment TEXT DEFAULT '',
                bio TEXT DEFAULT '',
                contact_in_bio TEXT DEFAULT '',
                contacted INTEGER DEFAULT 0,
                note TEXT DEFAULT '',
                gift_count INTEGER DEFAULT 0,
                total_coins INTEGER DEFAULT 0,
                avatar_url TEXT DEFAULT '',
                follower_count INTEGER,
                following_count INTEGER,
                heart_count INTEGER,
                video_count INTEGER,
                verified INTEGER DEFAULT 0,
                is_private INTEGER DEFAULT 0,
                privacy_status TEXT DEFAULT 'unverified',
                is_moderator INTEGER DEFAULT 0,
                is_top_gifter INTEGER DEFAULT 0,
                idol_username TEXT DEFAULT '',
                event_type TEXT DEFAULT '',
                first_seen_at TEXT NOT NULL,
                last_seen_at TEXT NOT NULL,
                seen_count INTEGER DEFAULT 1
            )
            """
        )
        # Tự động nâng cấp schema nếu DB được tạo từ phiên bản trước
        existing_cols = {
            row["name"] for row in self._conn.execute("PRAGMA table_info(users)").fetchall()
        }
        for col_name, col_def in _MIGRATION_COLUMNS:
            if col_name not in existing_cols:
                self._conn.execute(f"ALTER TABLE users ADD COLUMN {col_name} {col_def}")

        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_users_gifter_level ON users(gifter_level)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_users_username ON users(username)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_users_nationality ON users(nationality_status)"
        )
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS gifts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                username TEXT NOT NULL,
                nickname TEXT DEFAULT '',
                profile_url TEXT DEFAULT '',
                gifter_level INTEGER,
                nationality_status TEXT DEFAULT 'unknown',
                detected_country TEXT DEFAULT '',
                idol_username TEXT NOT NULL,
                gift_id INTEGER DEFAULT 0,
                gift_name TEXT DEFAULT '',
                repeat_count INTEGER DEFAULT 1,
                unit_coins INTEGER DEFAULT 0,
                total_coins INTEGER DEFAULT 0,
                est_usd REAL DEFAULT 0.0,
                sent_at TEXT NOT NULL
            )
            """
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gifts_sent_at ON gifts(sent_at DESC)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gifts_user_id ON gifts(user_id)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gifts_idol ON gifts(idol_username)"
        )
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS room_supporters (
                idol_username TEXT NOT NULL,
                user_id TEXT NOT NULL,
                username TEXT NOT NULL,
                nickname TEXT DEFAULT '',
                profile_url TEXT DEFAULT '',
                gifter_level INTEGER,
                nationality_status TEXT DEFAULT 'unknown',
                detected_country TEXT DEFAULT '',
                rank_pos INTEGER DEFAULT 0,
                room_score INTEGER DEFAULT 0,
                updated_at TEXT NOT NULL,
                PRIMARY KEY (idol_username, user_id)
            )
            """
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_supporters_score ON room_supporters(room_score DESC)"
        )
        self._conn.commit()

    def close(self) -> None:
        self._conn.close()

    def delete_user(self, user_id: str) -> None:
        self._conn.execute("DELETE FROM users WHERE user_id = ?", (user_id,))
        self._conn.commit()

    def update_crm(
        self,
        user_id: str,
        contacted: Optional[bool] = None,
        note: Optional[str] = None,
    ) -> bool:
        """Cập nhật trạng thái đã nhắn tin & ghi chú cho 1 user."""
        sets: list[str] = []
        params: list = []
        if contacted is not None:
            sets.append("contacted = ?")
            params.append(int(bool(contacted)))
        if note is not None:
            sets.append("note = ?")
            params.append(note.strip())
        if not sets:
            return False
        params.append(user_id)
        cur = self._conn.execute(f"UPDATE users SET {', '.join(sets)} WHERE user_id = ?", params)
        self._conn.commit()
        return cur.rowcount > 0

    def refresh_bio_contacts(self) -> int:
        """Cập nhật lại cột contact_in_bio cho các bản ghi đã có bio trong DB."""
        rows = self._conn.execute("SELECT user_id, bio, contact_in_bio FROM users WHERE bio != ''").fetchall()
        updated = 0
        for r in rows:
            extracted = extract_contacts_from_bio(r["bio"] or "")
            if extracted and extracted != (r["contact_in_bio"] or ""):
                self._conn.execute(
                    "UPDATE users SET contact_in_bio = ? WHERE user_id = ?",
                    (extracted, r["user_id"]),
                )
                updated += 1
        if updated:
            self._conn.commit()
        return updated

    def backfill_countries(self) -> int:
        """Điền bổ sung mã quốc gia/khu vực (JP, KR, TH, US, EU...) cho các bản ghi đã lưu."""
        updated = 0
        for r in self._conn.execute(
            "SELECT user_id, username, nickname, bio, sample_comment, detected_language, avatar_url, detected_country FROM users WHERE COALESCE(detected_country, '') = ''"
        ).fetchall():
            a = classify_user_nationality(
                username=r["username"] or "",
                nickname=r["nickname"] or "",
                bio=r["bio"] or "",
                comment=r["sample_comment"] or "",
                comment_language=r["detected_language"] or "",
                avatar_url=r["avatar_url"] or "",
            )
            if a.detected_country:
                self._conn.execute(
                    "UPDATE users SET detected_country = ?, detected_language = COALESCE(NULLIF(detected_language, ''), ?) WHERE user_id = ?",
                    (a.detected_country, a.detected_language, r["user_id"]),
                )
                updated += 1
        for r in self._conn.execute(
            "SELECT id, username, nickname, detected_country FROM gifts WHERE COALESCE(detected_country, '') = ''"
        ).fetchall():
            a = classify_user_nationality(
                username=r["username"] or "",
                nickname=r["nickname"] or "",
            )
            if a.detected_country:
                self._conn.execute(
                    "UPDATE gifts SET detected_country = ? WHERE id = ?",
                    (a.detected_country, r["id"]),
                )
                updated += 1
        if updated:
            self._conn.commit()
        return updated

    def record_gift(
        self,
        *,
        user_id: str,
        username: str,
        nickname: str,
        profile_url: str,
        gifter_level: Optional[int],
        nationality_status: str,
        detected_country: str,
        idol_username: str,
        gift_id: int,
        gift_name: str,
        repeat_count: int,
        unit_coins: int,
        total_coins: int,
        sent_at: str,
    ) -> None:
        """Ghi nhận 1 lượt đập quà vào bảng gifts và cộng dồn vào bảng users (nếu đã có)."""
        est_usd = round(total_coins * 0.005, 3)
        self._conn.execute(
            """
            INSERT INTO gifts (
                user_id, username, nickname, profile_url, gifter_level,
                nationality_status, detected_country, idol_username,
                gift_id, gift_name, repeat_count, unit_coins, total_coins, est_usd, sent_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                username.lstrip("@").strip(),
                nickname,
                profile_url,
                gifter_level,
                nationality_status,
                detected_country,
                idol_username.lstrip("@").strip(),
                int(gift_id or 0),
                gift_name,
                int(repeat_count),
                int(unit_coins),
                int(total_coins),
                est_usd,
                sent_at,
            ),
        )
        self._conn.execute(
            """
            UPDATE users
            SET gift_count = COALESCE(gift_count, 0) + ?,
                total_coins = COALESCE(total_coins, 0) + ?
            WHERE user_id = ?
            """,
            (int(repeat_count), int(total_coins), user_id),
        )
        self._conn.commit()

    def fetch_recent_gifts(
        self,
        limit: int = 100,
        idol_username: Optional[str] = None,
        min_coins: int = 0,
        region_mode: str = "all",
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
    ) -> list[dict]:
        clauses: list[str] = []
        params: list = []

        if idol_username:
            clauses.append("LOWER(idol_username) LIKE ?")
            params.append(f"%{idol_username.lstrip('@').strip().lower()}%")
        if min_coins > 0:
            clauses.append("total_coins >= ?")
            params.append(int(min_coins))
        if min_level is not None:
            clauses.append("gifter_level >= ?")
            params.append(min_level)
        if max_level is not None:
            clauses.append("gifter_level <= ?")
            params.append(max_level)

        mode = (region_mode or "all").strip().lower()
        if mode == "exclude_vn":
            clauses.append("nationality_status != 'vietnamese'")
        elif mode == "foreign_strict":
            clauses.append("nationality_status = 'foreign_confirmed'")

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(max(1, min(limit, 1000)))
        rows = self._conn.execute(
            f"SELECT * FROM gifts {where_sql} ORDER BY id DESC LIMIT ?",
            params,
        ).fetchall()
        return [dict(r) for r in rows]

    def fetch_top_gifters(
        self,
        limit: int = 100,
        idol_username: Optional[str] = None,
        min_coins: int = 0,
        region_mode: str = "all",
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
        period: str = "all",
    ) -> list[dict]:
        """
        Xếp hạng tổng xu & số quà của từng người đập trực tiếp.
        period: 'all' | 'today' | 'week' (7 ngày) | 'month' (30 ngày)
        """
        clauses: list[str] = []
        params: list = []

        since_iso = _period_to_since_iso(period)
        if since_iso:
            clauses.append("sent_at >= ?")
            params.append(since_iso)
        if idol_username:
            clauses.append("LOWER(idol_username) LIKE ?")
            params.append(f"%{idol_username.lstrip('@').strip().lower()}%")
        if min_level is not None:
            clauses.append("gifter_level >= ?")
            params.append(min_level)
        if max_level is not None:
            clauses.append("gifter_level <= ?")
            params.append(max_level)

        mode = (region_mode or "all").strip().lower()
        if mode == "exclude_vn":
            clauses.append("nationality_status != 'vietnamese'")
        elif mode == "foreign_strict":
            clauses.append("nationality_status = 'foreign_confirmed'")

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        having_sql = "HAVING SUM(total_coins) >= ?" if min_coins > 0 else ""
        if min_coins > 0:
            params.append(int(min_coins))
        params.append(max(1, min(limit, 500)))

        query = f"""
            SELECT
                user_id,
                MAX(username) AS username,
                MAX(nickname) AS nickname,
                MAX(profile_url) AS profile_url,
                MAX(gifter_level) AS gifter_level,
                MAX(nationality_status) AS nationality_status,
                MAX(detected_country) AS detected_country,
                GROUP_CONCAT(DISTINCT idol_username) AS idols,
                COUNT(DISTINCT SUBSTR(sent_at, 1, 10)) AS active_days,
                COUNT(*) AS drop_events,
                SUM(repeat_count) AS total_gifts,
                SUM(total_coins) AS total_coins,
                ROUND(SUM(total_coins) * 0.005, 2) AS est_usd,
                MAX(total_coins) AS biggest_drop_coins,
                MAX(sent_at) AS last_gift_at
            FROM gifts
            {where_sql}
            GROUP BY user_id
            {having_sql}
            ORDER BY total_coins DESC, total_gifts DESC, last_gift_at DESC
            LIMIT ?
        """
        rows = self._conn.execute(query, params).fetchall()
        result: list[dict] = []
        for r in rows:
            item = dict(r)
            top_g = self._conn.execute(
                """
                SELECT gift_name, repeat_count, total_coins
                FROM gifts WHERE user_id = ?
                ORDER BY total_coins DESC, id DESC LIMIT 1
                """,
                (item["user_id"],),
            ).fetchone()
            item["biggest_gift"] = (
                f"{top_g['gift_name']} x{top_g['repeat_count']} ({top_g['total_coins']:,} xu)"
                if top_g
                else ""
            )
            result.append(item)
        return result

    def get_gift_summary(self) -> dict:
        row = self._conn.execute(
            """
            SELECT
                COUNT(*) AS total_drops,
                COUNT(DISTINCT user_id) AS unique_gifters,
                COALESCE(SUM(repeat_count), 0) AS total_gifts,
                COALESCE(SUM(total_coins), 0) AS total_coins
            FROM gifts
            """
        ).fetchone()
        return {
            "total_drops": int(row["total_drops"] or 0),
            "unique_gifters": int(row["unique_gifters"] or 0),
            "total_gifts": int(row["total_gifts"] or 0),
            "total_coins": int(row["total_coins"] or 0),
        }

    def upsert_room_supporter(
        self,
        *,
        idol_username: str,
        user_id: str,
        username: str,
        nickname: str,
        profile_url: str,
        gifter_level: Optional[int],
        nationality_status: str,
        detected_country: str,
        rank_pos: int,
        room_score: int,
        updated_at: str,
    ) -> None:
        """Lưu Top người đóng góp trong phòng từ RoomUserSeqEvent (kể cả đã đập quà trước khi tool vào)."""
        if room_score <= 0:
            return
        self._conn.execute(
            """
            INSERT INTO room_supporters (
                idol_username, user_id, username, nickname, profile_url,
                gifter_level, nationality_status, detected_country,
                rank_pos, room_score, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(idol_username, user_id) DO UPDATE SET
                username = CASE WHEN excluded.username != '' THEN excluded.username ELSE room_supporters.username END,
                nickname = CASE WHEN excluded.nickname != '' THEN excluded.nickname ELSE room_supporters.nickname END,
                profile_url = CASE WHEN excluded.profile_url != '' THEN excluded.profile_url ELSE room_supporters.profile_url END,
                gifter_level = COALESCE(MAX(room_supporters.gifter_level, excluded.gifter_level), excluded.gifter_level, room_supporters.gifter_level),
                nationality_status = CASE WHEN excluded.nationality_status != 'unknown' THEN excluded.nationality_status ELSE room_supporters.nationality_status END,
                detected_country = CASE WHEN excluded.detected_country != '' THEN excluded.detected_country ELSE room_supporters.detected_country END,
                rank_pos = excluded.rank_pos,
                room_score = MAX(room_supporters.room_score, excluded.room_score),
                updated_at = excluded.updated_at
            """,
            (
                idol_username.lstrip("@").strip(),
                user_id,
                username.lstrip("@").strip(),
                nickname,
                profile_url,
                gifter_level,
                nationality_status,
                detected_country,
                int(rank_pos),
                int(room_score),
                updated_at,
            ),
        )
        self._conn.commit()

    def fetch_room_supporters(
        self,
        limit: int = 100,
        idol_username: Optional[str] = None,
        min_score: int = 0,
        region_mode: str = "all",
    ) -> list[dict]:
        clauses: list[str] = []
        params: list = []
        if idol_username:
            clauses.append("LOWER(idol_username) LIKE ?")
            params.append(f"%{idol_username.lstrip('@').strip().lower()}%")
        if min_score > 0:
            clauses.append("room_score >= ?")
            params.append(int(min_score))
        mode = (region_mode or "all").strip().lower()
        if mode == "exclude_vn":
            clauses.append("nationality_status != 'vietnamese'")
        elif mode == "foreign_strict":
            clauses.append("nationality_status = 'foreign_confirmed'")

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(max(1, min(limit, 500)))
        rows = self._conn.execute(
            f"""
            SELECT
                rs.idol_username,
                rs.user_id,
                rs.username,
                rs.nickname,
                rs.profile_url,
                COALESCE(rs.gifter_level, u.gifter_level, g.max_lv) AS gifter_level,
                CASE
                    WHEN rs.nationality_status != 'unknown' THEN rs.nationality_status
                    WHEN u.nationality_status IS NOT NULL AND u.nationality_status != 'unknown' THEN u.nationality_status
                    WHEN g.nat IS NOT NULL AND g.nat != 'unknown' THEN g.nat
                    ELSE rs.nationality_status
                END AS nationality_status,
                COALESCE(NULLIF(rs.detected_country, ''), NULLIF(u.detected_country, ''), NULLIF(g.country, ''), '') AS detected_country,
                rs.rank_pos,
                rs.room_score,
                ROUND(rs.room_score * 0.005, 2) AS est_usd,
                rs.updated_at
            FROM room_supporters rs
            LEFT JOIN users u ON u.user_id = rs.user_id
            LEFT JOIN (
                SELECT user_id, MAX(gifter_level) AS max_lv, MAX(nationality_status) AS nat, MAX(detected_country) AS country
                FROM gifts GROUP BY user_id
            ) g ON g.user_id = rs.user_id
            {where_sql.replace('idol_username', 'rs.idol_username').replace('room_score', 'rs.room_score').replace('nationality_status', 'rs.nationality_status')}
            ORDER BY rs.room_score DESC, rs.rank_pos ASC
            LIMIT ?
            """,
            params,
        ).fetchall()
        return [dict(r) for r in rows]

    def fetch_idol_rankings(self, limit: int = 100) -> list[dict]:
        """Bảng xếp hạng các phòng Idol thu nhiều xu/quà nhất (kiểu TikLeap / TikRadar)."""
        rows = self._conn.execute(
            """
            SELECT
                idol_username,
                COUNT(*) AS total_drops,
                COUNT(DISTINCT user_id) AS unique_gifters,
                COALESCE(SUM(repeat_count), 0) AS total_gifts,
                COALESCE(SUM(total_coins), 0) AS total_coins,
                ROUND(COALESCE(SUM(total_coins), 0) * 0.005, 2) AS est_usd,
                MAX(sent_at) AS last_gift_at
            FROM gifts
            GROUP BY idol_username
            ORDER BY total_coins DESC, unique_gifters DESC
            LIMIT ?
            """,
            (max(1, min(limit, 200)),),
        ).fetchall()

        result: list[dict] = []
        for r in rows:
            item = dict(r)
            top_supporter = self._conn.execute(
                """
                SELECT username, nickname, SUM(total_coins) AS coins
                FROM gifts
                WHERE idol_username = ?
                GROUP BY user_id
                ORDER BY coins DESC
                LIMIT 1
                """,
                (item["idol_username"],),
            ).fetchone()
            item["top_gifter"] = (
                f"@{top_supporter['username']} ({int(top_supporter['coins']):,} xu)"
                if top_supporter
                else "-"
            )
            item["idol_url"] = f"https://www.tiktok.com/@{item['idol_username']}/live"
            result.append(item)
        return result

    def fetch_gifter_detail(self, user_id: str) -> Optional[dict]:
        """Hồ sơ chi tiết kiểu TikMonitor/TikRadar cho 1 đại gia (user_id)."""
        summary_row = self._conn.execute(
            """
            SELECT
                user_id,
                MAX(username) AS username,
                MAX(nickname) AS nickname,
                MAX(profile_url) AS profile_url,
                MAX(gifter_level) AS gifter_level,
                MAX(nationality_status) AS nationality_status,
                MAX(detected_country) AS detected_country,
                COUNT(*) AS total_drops,
                COALESCE(SUM(repeat_count), 0) AS total_gifts,
                COALESCE(SUM(total_coins), 0) AS total_coins,
                ROUND(COALESCE(SUM(total_coins), 0) * 0.005, 2) AS est_usd,
                MIN(sent_at) AS first_gift_at,
                MAX(sent_at) AS last_gift_at
            FROM gifts
            WHERE user_id = ?
            GROUP BY user_id
            """,
            (user_id,),
        ).fetchone()

        user_row = self._conn.execute(
            "SELECT * FROM users WHERE user_id = ?",
            (user_id,),
        ).fetchone()

        if summary_row is None and user_row is None:
            return None

        by_idol = [
            dict(r)
            for r in self._conn.execute(
                """
                SELECT
                    idol_username,
                    COUNT(*) AS drops,
                    SUM(repeat_count) AS total_gifts,
                    SUM(total_coins) AS total_coins,
                    ROUND(SUM(total_coins) * 0.005, 2) AS est_usd,
                    MAX(sent_at) AS last_gift_at
                FROM gifts
                WHERE user_id = ?
                GROUP BY idol_username
                ORDER BY total_coins DESC
                """,
                (user_id,),
            ).fetchall()
        ]

        history = [
            dict(r)
            for r in self._conn.execute(
                """
                SELECT sent_at, idol_username, gift_name, repeat_count, unit_coins, total_coins, est_usd
                FROM gifts
                WHERE user_id = ?
                ORDER BY id DESC
                LIMIT 100
                """,
                (user_id,),
            ).fetchall()
        ]

        hour_rows = self._conn.execute(
            """
            SELECT SUBSTR(sent_at, 12, 2) AS hh, COUNT(*) AS cnt, SUM(total_coins) AS coins
            FROM gifts
            WHERE user_id = ?
            GROUP BY hh
            ORDER BY coins DESC
            LIMIT 5
            """,
            (user_id,),
        ).fetchall()
        peak_hours = [f"{r['hh']}h ({int(r['coins'] or 0):,} xu)" for r in hour_rows if r["hh"]]

        base = dict(summary_row) if summary_row else {
            "user_id": user_id,
            "username": user_row["username"],
            "nickname": user_row["nickname"],
            "profile_url": user_row["profile_url"],
            "gifter_level": user_row["gifter_level"],
            "nationality_status": user_row["nationality_status"],
            "detected_country": user_row["detected_country"],
            "total_drops": 0,
            "total_gifts": 0,
            "total_coins": 0,
            "est_usd": 0.0,
            "first_gift_at": user_row["first_seen_at"],
            "last_gift_at": user_row["last_seen_at"],
        }
        if user_row is not None:
            base["bio"] = user_row["bio"] or ""
            base["contact_in_bio"] = user_row["contact_in_bio"] or ""
            base["follower_count"] = user_row["follower_count"]
            base["following_count"] = user_row["following_count"]
            base["contacted"] = bool(user_row["contacted"])
            base["note"] = user_row["note"] or ""
        else:
            base["bio"] = ""
            base["contact_in_bio"] = ""
            base["follower_count"] = None
            base["following_count"] = None
            base["contacted"] = False
            base["note"] = ""

        base["by_idol"] = by_idol
        base["history"] = history
        base["peak_hours"] = peak_hours

        # Tổng hợp lịch sử donate theo tuần (ISO week) & theo tháng (YYYY-MM)
        weekly_rows = self._conn.execute(
            """
            SELECT
                STRFTIME('%Y-W%W', SUBSTR(sent_at, 1, 10)) AS week_label,
                COUNT(*) AS drops,
                SUM(repeat_count) AS total_gifts,
                SUM(total_coins) AS total_coins,
                ROUND(SUM(total_coins) * 0.005, 2) AS est_usd
            FROM gifts
            WHERE user_id = ?
            GROUP BY week_label
            ORDER BY week_label DESC
            LIMIT 12
            """,
            (user_id,),
        ).fetchall()
        monthly_rows = self._conn.execute(
            """
            SELECT
                SUBSTR(sent_at, 1, 7) AS month_label,
                COUNT(*) AS drops,
                SUM(repeat_count) AS total_gifts,
                SUM(total_coins) AS total_coins,
                ROUND(SUM(total_coins) * 0.005, 2) AS est_usd
            FROM gifts
            WHERE user_id = ?
            GROUP BY month_label
            ORDER BY month_label DESC
            LIMIT 12
            """,
            (user_id,),
        ).fetchall()
        base["weekly_stats"] = [dict(r) for r in weekly_rows]
        base["monthly_stats"] = [dict(r) for r in monthly_rows]
        return base

    def fetch_potential_leads(
        self,
        *,
        period: str = "month",
        region_mode: str = "foreign_strict",
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
        min_coins: int = 0,
        tier: str = "all",
        only_uncontacted: bool = False,
        has_contact: bool = False,
        limit: int = 200,
    ) -> list[dict]:
        """
        Tổng hợp và chấm điểm 'Khách hàng tiềm năng' (0-100 điểm) từ bảng users + gifts + room_supporters
        theo khoảng thời gian tuần / tháng / toàn thời gian.
        """
        since_iso = _period_to_since_iso(period)
        gift_where = "WHERE sent_at >= ?" if since_iso else ""
        gift_params = [since_iso] if since_iso else []

        # 1. Gom tổng donate theo user_id trong kỳ (tuần / tháng / all)
        gift_map: dict[str, dict] = {}
        for r in self._conn.execute(
            f"""
            SELECT
                user_id,
                MAX(username) AS username,
                MAX(nickname) AS nickname,
                MAX(profile_url) AS profile_url,
                MAX(gifter_level) AS gifter_level,
                MAX(nationality_status) AS nationality_status,
                MAX(detected_country) AS detected_country,
                GROUP_CONCAT(DISTINCT idol_username) AS gift_idols,
                COUNT(DISTINCT idol_username) AS idol_count,
                COUNT(DISTINCT SUBSTR(sent_at, 1, 10)) AS active_days,
                COUNT(*) AS drop_events,
                SUM(repeat_count) AS period_gifts,
                SUM(total_coins) AS period_coins,
                MAX(sent_at) AS last_gift_at
            FROM gifts
            {gift_where}
            GROUP BY user_id
            """,
            gift_params,
        ).fetchall():
            gift_map[r["user_id"]] = dict(r)

        # 2. Gom điểm phòng cao nhất từ room_supporters (đại gia đập trước khi tool vào)
        sup_map: dict[str, dict] = {}
        for r in self._conn.execute(
            """
            SELECT
                user_id,
                MAX(username) AS username,
                MAX(nickname) AS nickname,
                MAX(profile_url) AS profile_url,
                MAX(gifter_level) AS gifter_level,
                MAX(nationality_status) AS nationality_status,
                MAX(detected_country) AS detected_country,
                GROUP_CONCAT(DISTINCT idol_username) AS sup_idols,
                MAX(room_score) AS max_room_score,
                MAX(updated_at) AS updated_at
            FROM room_supporters
            GROUP BY user_id
            """
        ).fetchall():
            sup_map[r["user_id"]] = dict(r)

        # 3. Gom profile từ bảng users
        user_map: dict[str, dict] = {}
        for u in self.fetch_users():
            user_map[u["user_id"]] = u

        all_ids = set(user_map.keys()) | set(gift_map.keys()) | set(sup_map.keys())
        leads: list[dict] = []

        for uid in all_ids:
            u = user_map.get(uid)
            g = gift_map.get(uid)
            s = sup_map.get(uid)

            username = (u["username"] if u else "") or (g["username"] if g else "") or (s["username"] if s else "")
            if not username:
                continue
            nickname = (u["nickname"] if u else "") or (g["nickname"] if g else "") or (s["nickname"] if s else "")
            profile_url = (u["profile_url"] if u else "") or (g["profile_url"] if g else "") or (s["profile_url"] if s else f"https://www.tiktok.com/@{username}")

            levels = [x for x in (
                u["gifter_level"] if u else None,
                g["gifter_level"] if g else None,
                s["gifter_level"] if s else None,
            ) if x is not None]
            gifter_level = max(levels) if levels else None

            nat = (
                (u["nationality_status"] if u and u["nationality_status"] != "unknown" else "")
                or (g["nationality_status"] if g and g["nationality_status"] != "unknown" else "")
                or (s["nationality_status"] if s and s["nationality_status"] != "unknown" else "")
                or "unknown"
            )
            country = (
                (u["detected_country"] if u else "")
                or (g["detected_country"] if g else "")
                or (s["detected_country"] if s else "")
            )

            mode = (region_mode or "all").strip().lower()
            if mode == "foreign_strict" and nat != "foreign_confirmed":
                continue
            if mode == "exclude_vn" and nat == "vietnamese":
                continue
            if min_level is not None and (gifter_level is None or gifter_level < min_level):
                continue
            if max_level is not None and (gifter_level is None or gifter_level > max_level):
                continue

            period_coins = int(g["period_coins"] or 0) if g else 0
            room_score = int(s["max_room_score"] or 0) if s else 0
            effective_coins = max(period_coins, room_score)
            if min_coins > 0 and effective_coins < min_coins:
                continue

            contacted = bool(u["contacted"]) if u else False
            if only_uncontacted and contacted:
                continue

            contact_in_bio = (u["contact_in_bio"] if u else "") or ""
            if has_contact and not contact_in_bio:
                continue

            privacy_status = (u["privacy_status"] if u else "unverified") or "unverified"
            bio = (u["bio"] if u else "") or ""
            note = (u["note"] if u else "") or ""
            follower_count = u["follower_count"] if u else None
            seen_count = int(u["seen_count"] or 1) if u else (int(g["drop_events"] or 1) if g else 1)
            active_days = int(g["active_days"] or 0) if g else 0
            period_gifts = int(g["period_gifts"] or 0) if g else 0

            idols_merged = _merge_csv_tokens(
                _merge_csv_tokens(u["idol_username"] if u else "", g["gift_idols"] if g else ""),
                s["sup_idols"] if s else "",
            )
            last_active = max(
                [x for x in (
                    u["last_seen_at"] if u else "",
                    g["last_gift_at"] if g else "",
                    s["updated_at"] if s else "",
                ) if x],
                default="",
            )

            # Chấm điểm Khách hàng tiềm năng (0 - 100 điểm)
            score = 0
            reasons: list[str] = []

            if gifter_level is not None:
                if 25 <= gifter_level <= 27:
                    score += 30
                    reasons.append(f"Lv.{gifter_level} cao")
                elif 21 <= gifter_level <= 24:
                    score += 24
                    reasons.append(f"Lv.{gifter_level}")
                elif gifter_level > 27:
                    score += 32
                    reasons.append(f"VIP Lv.{gifter_level}")
                elif gifter_level >= 15:
                    score += 12

            if effective_coins >= 2000:
                score += 35
                reasons.append(f"Đập mạnh {effective_coins:,} xu")
            elif effective_coins >= 500:
                score += 25
                reasons.append(f"Đập {effective_coins:,} xu")
            elif effective_coins >= 100:
                score += 15
                reasons.append(f"Đập {effective_coins:,} xu")
            elif effective_coins > 0:
                score += 8

            if active_days >= 3:
                score += 12
                reasons.append(f"Đều {active_days} ngày")
            elif active_days == 2:
                score += 7
                reasons.append("Đập 2 ngày")

            if privacy_status == "public_confirmed":
                score += 12
                reasons.append("TK công khai")
            if contact_in_bio:
                score += 15
                reasons.append("Có liên hệ Bio")
            if seen_count >= 3:
                score += 6

            score = min(100, score)
            if score >= 65:
                lead_tier = "hot"
                tier_label = "🔥 HOT VIP"
            elif score >= 42:
                lead_tier = "warm"
                tier_label = "⭐ TIỀM NĂNG CAO"
            else:
                lead_tier = "normal"
                tier_label = "✅ TIỀM NĂNG"

            if tier != "all" and lead_tier != tier:
                continue

            leads.append(
                {
                    "user_id": uid,
                    "username": username,
                    "nickname": nickname,
                    "profile_url": profile_url,
                    "gifter_level": gifter_level,
                    "lead_score": score,
                    "lead_tier": lead_tier,
                    "tier_label": tier_label,
                    "lead_reasons": " · ".join(reasons),
                    "period_coins": period_coins,
                    "room_score": room_score,
                    "effective_coins": effective_coins,
                    "est_usd": round(effective_coins * 0.005, 2),
                    "period_gifts": period_gifts,
                    "active_days": active_days,
                    "nationality_status": nat,
                    "detected_country": country,
                    "privacy_status": privacy_status,
                    "follower_count": follower_count,
                    "contact_in_bio": contact_in_bio,
                    "bio": bio,
                    "contacted": contacted,
                    "note": note,
                    "idols": idols_merged,
                    "last_active": last_active,
                }
            )

        leads.sort(
            key=lambda x: (x["lead_score"], x["effective_coins"], x["gifter_level"] or 0, x["last_active"]),
            reverse=True,
        )
        return leads[: max(1, min(limit, 500))]

    def upsert(self, profile: UserProfile) -> tuple[bool, UserProfile]:
        """
        Thêm mới hoặc gộp bản ghi user theo user_id.
        Trả về (is_new, merged_profile).
        """
        cur = self._conn.execute(
            "SELECT * FROM users WHERE user_id = ?",
            (profile.user_id,),
        )
        row = cur.fetchone()

        if row is None:
            self._conn.execute(
                """
                INSERT INTO users (
                    user_id, username, nickname, sec_uid, profile_url,
                    gifter_level, fan_club_level, level_source,
                    nationality_status, nationality_reason, detected_country,
                    detected_language, sample_comment,
                    bio, contact_in_bio, contacted, note, avatar_url,
                    follower_count, following_count, heart_count, video_count,
                    verified, is_private, privacy_status, is_moderator, is_top_gifter,
                    idol_username, event_type, first_seen_at, last_seen_at, seen_count
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    profile.user_id,
                    profile.username,
                    profile.nickname,
                    profile.sec_uid,
                    profile.profile_url,
                    profile.gifter_level,
                    profile.fan_club_level,
                    profile.level_source,
                    profile.nationality_status,
                    profile.nationality_reason,
                    profile.detected_country,
                    profile.detected_language,
                    profile.sample_comment,
                    profile.bio,
                    profile.contact_in_bio or extract_contacts_from_bio(profile.bio),
                    int(profile.contacted),
                    profile.note,
                    profile.avatar_url,
                    profile.follower_count,
                    profile.following_count,
                    profile.heart_count,
                    profile.video_count,
                    int(profile.verified),
                    int(profile.is_private),
                    profile.privacy_status,
                    int(profile.is_moderator),
                    int(profile.is_top_gifter),
                    profile.idol_username,
                    profile.event_type,
                    profile.first_seen_at,
                    profile.last_seen_at,
                    profile.seen_count,
                ),
            )
            self._conn.commit()
            return True, profile

        existing_level = row["gifter_level"]
        new_level = profile.gifter_level
        merged_level = (
            max(existing_level, new_level)
            if existing_level is not None and new_level is not None
            else (new_level if new_level is not None else existing_level)
        )

        existing_fan = row["fan_club_level"]
        new_fan = profile.fan_club_level
        merged_fan = (
            max(existing_fan, new_fan)
            if existing_fan is not None and new_fan is not None
            else (new_fan if new_fan is not None else existing_fan)
        )

        merged_username = profile.username or row["username"]
        merged_nickname = profile.nickname or row["nickname"]
        merged_bio = profile.bio or row["bio"]
        merged_comment = profile.sample_comment or row["sample_comment"]
        merged_lang = profile.detected_language or row["detected_language"]
        merged_avatar = profile.avatar_url or row["avatar_url"]

        # Đánh giá lại quốc tịch trên dữ liệu đã gộp đầy đủ nhất
        reassessed = classify_user_nationality(
            username=merged_username,
            nickname=merged_nickname,
            bio=merged_bio,
            comment=merged_comment,
            comment_language=merged_lang,
            avatar_url=merged_avatar,
        )

        merged_private = bool(profile.is_private or row["is_private"])
        existing_priv = row["privacy_status"] or "unverified"
        if merged_private:
            merged_privacy_status = "private"
        elif profile.privacy_status == "public_confirmed" or existing_priv == "public_confirmed":
            merged_privacy_status = "public_confirmed"
        else:
            merged_privacy_status = "unverified"

        merged = UserProfile(
            user_id=profile.user_id,
            username=merged_username,
            nickname=merged_nickname,
            sec_uid=profile.sec_uid or row["sec_uid"],
            profile_url=profile.profile_url or row["profile_url"],
            gifter_level=merged_level,
            fan_club_level=merged_fan,
            level_source=profile.level_source or row["level_source"],
            nationality_status=reassessed.status,
            nationality_reason=reassessed.reason,
            detected_country=reassessed.detected_country or profile.detected_country or row["detected_country"],
            detected_language=reassessed.detected_language or merged_lang,
            sample_comment=merged_comment,
            bio=merged_bio,
            contact_in_bio=profile.contact_in_bio or row["contact_in_bio"] or extract_contacts_from_bio(merged_bio),
            contacted=bool(profile.contacted or row["contacted"]),
            note=profile.note or row["note"] or "",
            avatar_url=merged_avatar,
            follower_count=profile.follower_count
            if profile.follower_count is not None
            else row["follower_count"],
            following_count=profile.following_count
            if profile.following_count is not None
            else row["following_count"],
            heart_count=profile.heart_count
            if profile.heart_count is not None
            else row["heart_count"],
            video_count=profile.video_count
            if profile.video_count is not None
            else row["video_count"],
            verified=bool(profile.verified or row["verified"]),
            is_private=merged_private,
            privacy_status=merged_privacy_status,
            is_moderator=bool(profile.is_moderator or row["is_moderator"]),
            is_top_gifter=bool(profile.is_top_gifter or row["is_top_gifter"]),
            idol_username=_merge_csv_tokens(row["idol_username"], profile.idol_username),
            event_type=_merge_csv_tokens(row["event_type"], profile.event_type),
            first_seen_at=row["first_seen_at"],
            last_seen_at=profile.last_seen_at,
            seen_count=int(row["seen_count"] or 1) + 1,
        )

        self._conn.execute(
            """
            UPDATE users SET
                username = ?, nickname = ?, sec_uid = ?, profile_url = ?,
                gifter_level = ?, fan_club_level = ?, level_source = ?,
                nationality_status = ?, nationality_reason = ?,
                detected_country = ?, detected_language = ?, sample_comment = ?,
                bio = ?, contact_in_bio = ?, contacted = ?, note = ?, avatar_url = ?,
                follower_count = ?, following_count = ?, heart_count = ?, video_count = ?,
                verified = ?, is_private = ?, privacy_status = ?, is_moderator = ?, is_top_gifter = ?,
                idol_username = ?, event_type = ?, last_seen_at = ?, seen_count = ?
            WHERE user_id = ?
            """,
            (
                merged.username,
                merged.nickname,
                merged.sec_uid,
                merged.profile_url,
                merged.gifter_level,
                merged.fan_club_level,
                merged.level_source,
                merged.nationality_status,
                merged.nationality_reason,
                merged.detected_country,
                merged.detected_language,
                merged.sample_comment,
                merged.bio,
                merged.contact_in_bio,
                int(merged.contacted),
                merged.note,
                merged.avatar_url,
                merged.follower_count,
                merged.following_count,
                merged.heart_count,
                merged.video_count,
                int(merged.verified),
                int(merged.is_private),
                merged.privacy_status,
                int(merged.is_moderator),
                int(merged.is_top_gifter),
                merged.idol_username,
                merged.event_type,
                merged.last_seen_at,
                merged.seen_count,
                merged.user_id,
            ),
        )
        self._conn.commit()
        return False, merged

    def fetch_users(
        self,
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
        idol_username: Optional[str] = None,
        region_mode: str = "all",
        public_only: bool = False,
        verified_public_only: bool = False,
        contacted: Optional[bool] = None,
        has_contact: bool = False,
        date_prefix: Optional[str] = None,
        search: Optional[str] = None,
    ) -> list[dict]:
        clauses: list[str] = []
        params: list = []

        if min_level is not None:
            clauses.append("gifter_level >= ?")
            params.append(min_level)
        if max_level is not None:
            clauses.append("gifter_level <= ?")
            params.append(max_level)
        if idol_username:
            cleaned = idol_username.lstrip("@").strip().lower()
            clauses.append("LOWER(idol_username) LIKE ?")
            params.append(f"%{cleaned}%")
        if verified_public_only:
            clauses.append("privacy_status = 'public_confirmed'")
            clauses.append("COALESCE(is_private, 0) = 0")
        elif public_only:
            clauses.append("COALESCE(is_private, 0) = 0")
        if contacted is not None:
            clauses.append("COALESCE(contacted, 0) = ?")
            params.append(int(bool(contacted)))
        if has_contact:
            clauses.append("COALESCE(contact_in_bio, '') != ''")
        if date_prefix:
            clauses.append("first_seen_at LIKE ?")
            params.append(f"{date_prefix.strip()}%")
        if search:
            q = f"%{search.strip().lower()}%"
            clauses.append(
                "(LOWER(username) LIKE ? OR LOWER(nickname) LIKE ? OR LOWER(bio) LIKE ? "
                "OR LOWER(contact_in_bio) LIKE ? OR LOWER(idol_username) LIKE ? OR LOWER(note) LIKE ?)"
            )
            params.extend([q, q, q, q, q, q])

        mode = (region_mode or "all").strip().lower()
        if mode == "exclude_vn":
            clauses.append("nationality_status != 'vietnamese'")
        elif mode == "foreign_strict":
            clauses.append("nationality_status = 'foreign_confirmed'")

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        query = f"""
            SELECT * FROM users
            {where_sql}
            ORDER BY gifter_level DESC, last_seen_at DESC, follower_count DESC
        """
        rows = self._conn.execute(query, params).fetchall()
        result: list[dict] = []
        for row in rows:
            item = dict(row)
            item["verified"] = bool(item["verified"])
            item["is_private"] = bool(item.get("is_private", 0))
            item["privacy_status"] = item.get("privacy_status") or "unverified"
            item["contact_in_bio"] = item.get("contact_in_bio") or ""
            item["contacted"] = bool(item.get("contacted", 0))
            item["note"] = item.get("note") or ""
            item["gift_count"] = int(item.get("gift_count") or 0)
            item["total_coins"] = int(item.get("total_coins") or 0)
            item["is_moderator"] = bool(item["is_moderator"])
            item["is_top_gifter"] = bool(item["is_top_gifter"])
            result.append(item)
        return result

    def get_stats(self) -> dict:
        total = self._conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
        level_rows = self._conn.execute(
            """
            SELECT gifter_level, COUNT(*) AS cnt
            FROM users
            GROUP BY gifter_level
            ORDER BY gifter_level ASC
            """
        ).fetchall()
        nat_rows = self._conn.execute(
            """
            SELECT nationality_status, COUNT(*) AS cnt
            FROM users
            GROUP BY nationality_status
            ORDER BY cnt DESC
            """
        ).fetchall()
        idol_rows = self._conn.execute("SELECT idol_username FROM users").fetchall()

        idol_counts: dict[str, int] = {}
        for r in idol_rows:
            for idol in (r["idol_username"] or "").split(","):
                name = idol.strip()
                if name:
                    idol_counts[name] = idol_counts.get(name, 0) + 1

        return {
            "total_users": total,
            "by_level": {r["gifter_level"]: r["cnt"] for r in level_rows},
            "by_nationality": {r["nationality_status"]: r["cnt"] for r in nat_rows},
            "by_idol": dict(sorted(idol_counts.items(), key=lambda kv: kv[1], reverse=True)),
        }

    def export_csv(
        self,
        path: str | Path,
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
        idol_username: Optional[str] = None,
        region_mode: str = "all",
        public_only: bool = False,
        verified_public_only: bool = False,
    ) -> int:
        rows = self.fetch_users(
            min_level=min_level,
            max_level=max_level,
            idol_username=idol_username,
            region_mode=region_mode,
            public_only=public_only,
            verified_public_only=verified_public_only,
        )
        out_path = Path(path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with out_path.open("w", encoding="utf-8-sig", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=EXPORT_COLUMNS, extrasaction="ignore")
            writer.writeheader()
            writer.writerows(rows)
        return len(rows)

    def export_json(
        self,
        path: str | Path,
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
        idol_username: Optional[str] = None,
        region_mode: str = "all",
        public_only: bool = False,
        verified_public_only: bool = False,
    ) -> int:
        rows = self.fetch_users(
            min_level=min_level,
            max_level=max_level,
            idol_username=idol_username,
            region_mode=region_mode,
            public_only=public_only,
            verified_public_only=verified_public_only,
        )
        out_path = Path(path)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        with out_path.open("w", encoding="utf-8") as f:
            json.dump(rows, f, ensure_ascii=False, indent=2)
        return len(rows)

    def export_excel(
        self,
        path: str | Path,
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
        idol_username: Optional[str] = None,
        region_mode: str = "all",
        public_only: bool = False,
        verified_public_only: bool = False,
    ) -> int:
        rows = self.fetch_users(
            min_level=min_level,
            max_level=max_level,
            idol_username=idol_username,
            region_mode=region_mode,
            public_only=public_only,
            verified_public_only=verified_public_only,
        )
        out_path = Path(path)
        out_path.parent.mkdir(parents=True, exist_ok=True)

        wb = Workbook()
        ws = wb.active
        ws.title = "TikTok Users"

        header_font = Font(bold=True, color="FFFFFF")
        header_fill = PatternFill(start_color="1F4E78", end_color="1F4E78", fill_type="solid")

        ws.append(EXPORT_COLUMNS)
        for col_idx in range(1, len(EXPORT_COLUMNS) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.font = header_font
            cell.fill = header_fill

        url_col_idx = EXPORT_COLUMNS.index("profile_url") + 1
        link_font = Font(color="0563C1", underline="single")

        for row_idx, item in enumerate(rows, start=2):
            ws.append([item.get(col, "") for col in EXPORT_COLUMNS])
            url_val = item.get("profile_url")
            if url_val:
                link_cell = ws.cell(row=row_idx, column=url_col_idx)
                link_cell.hyperlink = str(url_val)
                link_cell.font = link_font

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions

        for col_cells in ws.columns:
            col_letter = col_cells[0].column_letter
            max_len = max((len(str(c.value or "")) for c in col_cells), default=10)
            ws.column_dimensions[col_letter].width = min(max(max_len + 3, 12), 45)

        try:
            wb.save(out_path)
        except PermissionError:
            # Nếu file .xlsx đang mở trong Excel trên Windows, thử file dự phòng; nếu vẫn bị khóa thì bỏ qua để không gián đoạn crawl
            fallback = out_path.with_name(f"{out_path.stem}_latest{out_path.suffix}")
            try:
                wb.save(fallback)
            except PermissionError:
                pass
        return len(rows)

    def export_markdown(
        self,
        path: str | Path,
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
        idol_username: Optional[str] = None,
        region_mode: str = "all",
        public_only: bool = False,
        verified_public_only: bool = False,
    ) -> int:
        rows = self.fetch_users(
            min_level=min_level,
            max_level=max_level,
            idol_username=idol_username,
            region_mode=region_mode,
            public_only=public_only,
            verified_public_only=verified_public_only,
        )
        out_path = Path(path)
        out_path.parent.mkdir(parents=True, exist_ok=True)

        lines = [
            f"# Danh sách User TikTok Live ({len(rows)} user)",
            "",
            "| # | Cấp | Username | Nickname | Follower | Following | Quốc tịch / Lý do | Idol | Thời gian | Profile |",
            "|---:|:---:|---|---|---:|---:|---|---|---|---|",
        ]
        for idx, item in enumerate(rows, start=1):
            lvl = f"Lv.{item['gifter_level']}" if item.get("gifter_level") is not None else "-"
            username = str(item.get("username") or "").replace("|", "\\|")
            nickname = str(item.get("nickname") or "").replace("|", "\\|").replace("\n", " ")
            flw = f"{item['follower_count']:,}" if item.get("follower_count") is not None else "-"
            flg = f"{item['following_count']:,}" if item.get("following_count") is not None else "-"
            reason = item.get("detected_country") or item.get("detected_language") or item.get("nationality_reason") or "-"
            idol = str(item.get("idol_username") or "").replace("|", "\\|")
            seen_at = str(item.get("last_seen_at") or "")[:16].replace("T", " ") or "-"
            url = item.get("profile_url") or ""
            link = f"[@{username}]({url})" if url else "-"
            lines.append(
                f"| {idx} | {lvl} | `@{username}` | {nickname} | {flw} | {flg} | {reason} | @{idol} | {seen_at} | {link} |"
            )

        out_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
        return len(rows)

    def export_all(
        self,
        output_dir: str | Path,
        prefix: str,
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
        idol_username: Optional[str] = None,
        region_mode: str = "all",
        public_only: bool = False,
        verified_public_only: bool = False,
    ) -> dict[str, Path]:
        out_dir = Path(output_dir)
        csv_path = out_dir / f"{prefix}.csv"
        json_path = out_dir / f"{prefix}.json"
        xlsx_path = out_dir / f"{prefix}.xlsx"
        md_path = out_dir / f"{prefix}.md"

        self.export_csv(
            csv_path,
            min_level=min_level,
            max_level=max_level,
            idol_username=idol_username,
            region_mode=region_mode,
            public_only=public_only,
            verified_public_only=verified_public_only,
        )
        self.export_json(
            json_path,
            min_level=min_level,
            max_level=max_level,
            idol_username=idol_username,
            region_mode=region_mode,
            public_only=public_only,
            verified_public_only=verified_public_only,
        )
        self.export_excel(
            xlsx_path,
            min_level=min_level,
            max_level=max_level,
            idol_username=idol_username,
            region_mode=region_mode,
            public_only=public_only,
            verified_public_only=verified_public_only,
        )
        self.export_markdown(
            md_path,
            min_level=min_level,
            max_level=max_level,
            idol_username=idol_username,
            region_mode=region_mode,
            public_only=public_only,
            verified_public_only=verified_public_only,
        )

        return {"csv": csv_path, "json": json_path, "xlsx": xlsx_path, "md": md_path}
