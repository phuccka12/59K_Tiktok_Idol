from __future__ import annotations

import csv
from datetime import datetime, timedelta
import json
import sqlite3
import threading
from pathlib import Path
from typing import Optional

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

from src.extractor import extract_contacts_from_bio
from src.foreign_filter import classify_user_nationality, estimate_user_gender
from src.models import EXPORT_COLUMNS, UserProfile

_STORAGE_SCHEMA_LOCK = threading.Lock()
_PROFILE_WRITE_LOCK = threading.RLock()
_INITIALIZED_PROFILE_DBS: set[str] = set()

COUNTRY_GROUPS: dict[str, set[str]] = {
    "WESTERN": {"US", "EU", "EU/US", "US/EU", "GB", "UK", "FR", "DE", "CA", "AU", "IT", "NO", "NL", "ES", "SE", "PL", "LT", "CH", "BE", "AT", "IE", "NZ", "EN/GLOBAL"},
    "EAST_ASIA": {"JP", "KR", "CN", "TW", "CN/TW", "HK"},
    "SEA": {"TH", "ID", "MY", "PH", "SG", "KH", "LA", "MM"},
    "MIDDLE_EAST": {"ME/AR", "SA", "AE", "QA", "KW", "OM", "EG", "TR", "MA", "YE", "IL", "IQ", "JO", "LB", "BH"},
    "LATAM": {"ES/LATAM", "BR", "BR/PT", "MX", "CL", "CO", "AR", "PE", "HN", "SV", "GT", "PR", "VE", "EC", "DO"},
    "RU_CIS": {"RU/UA", "RU", "UA", "KZ", "BY", "UZ"},
}


def matches_country_code(detected: str, country_filter: Optional[str]) -> bool:
    cf = (country_filter or "").strip().upper()
    if not cf or cf == "ALL":
        return True
    val = (detected or "").strip().upper()
    if not val:
        return False
    if cf in COUNTRY_GROUPS:
        group = COUNTRY_GROUPS[cf]
        if val in group:
            return True
        return any(part in group for part in val.split("/"))
    if val == cf:
        return True
    return cf in val.split("/")


def _build_country_sql_clause(col_expr: str, country_filter: Optional[str]) -> tuple[str, list[str]]:
    cf = (country_filter or "").strip().upper()
    if not cf or cf == "ALL":
        return "", []
    codes = sorted(COUNTRY_GROUPS[cf]) if cf in COUNTRY_GROUPS else [cf]
    placeholders = ", ".join("?" for _ in codes)
    sub_clauses = [f"UPPER({col_expr}) IN ({placeholders})"]
    params: list[str] = list(codes)
    # Hỗ trợ các mã ghép bằng dấu '/' như CN/TW, ES/LATAM, EU/US
    for code in codes:
        if "/" not in code:
            sub_clauses.append(f"('/' || UPPER({col_expr}) || '/') LIKE ?")
            params.append(f"%/{code}/%")
    return f"({' OR '.join(sub_clauses)})", params


def _merge_csv_tokens(existing: str, new_val: str) -> str:
    tokens = [t.strip() for t in (existing or "").split(",") if t.strip()]
    for item in (new_val or "").split(","):
        cleaned = item.strip()
        if cleaned and cleaned not in tokens:
            tokens.append(cleaned)
    return ", ".join(tokens)


def _normalize_bound(raw: Optional[str], *, is_end: bool) -> Optional[str]:
    val = (raw or "").strip()
    if not val:
        return None
    val = val.replace(" ", "T")
    if len(val) == 10:
        return f"{val}T23:59:59~" if is_end else f"{val}T00:00:00"
    if len(val) == 16:
        return f"{val}:59~" if is_end else f"{val}:00"
    if len(val) == 19:
        return f"{val}~" if is_end else val
    return val


def _resolve_time_bounds(
    period: str = "all",
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
) -> tuple[Optional[str], Optional[str]]:
    raw_from = (date_from or "").strip()
    raw_to = (date_to or "").strip()
    if raw_from and raw_to and raw_from > raw_to:
        raw_from, raw_to = raw_to, raw_from
    since = _normalize_bound(raw_from or None, is_end=False)
    until = _normalize_bound(raw_to or None, is_end=True)
    if since or until:
        return since, until

    p = (period or "all").strip().lower()
    now = datetime.now()
    if p == "15m":
        return (now - timedelta(minutes=15)).strftime("%Y-%m-%dT%H:%M:%S"), None
    if p == "30m":
        return (now - timedelta(minutes=30)).strftime("%Y-%m-%dT%H:%M:%S"), None
    if p == "1h":
        return (now - timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M:%S"), None
    if p == "6h":
        return (now - timedelta(hours=6)).strftime("%Y-%m-%dT%H:%M:%S"), None
    if p == "24h":
        return (now - timedelta(hours=24)).strftime("%Y-%m-%dT%H:%M:%S"), None
    if p == "today":
        day = now.strftime("%Y-%m-%d")
        return f"{day}T00:00:00", f"{day}T23:59:59~"
    if p == "yesterday":
        day = (now - timedelta(days=1)).strftime("%Y-%m-%d")
        return f"{day}T00:00:00", f"{day}T23:59:59~"
    if p == "3d":
        return (now - timedelta(days=3)).strftime("%Y-%m-%dT00:00:00"), None
    if p == "week":
        return (now - timedelta(days=7)).strftime("%Y-%m-%dT00:00:00"), None
    if p == "month":
        return (now - timedelta(days=30)).strftime("%Y-%m-%dT00:00:00"), None
    return None, None


def _in_time_bounds(ts: str, since_iso: Optional[str], until_iso: Optional[str]) -> bool:
    if not since_iso and not until_iso:
        return True
    val = (ts or "").strip()
    if not val:
        return False
    if since_iso and val < since_iso:
        return False
    if until_iso and val > until_iso:
        return False
    return True


def _period_to_since_iso(period: str) -> Optional[str]:
    since, _ = _resolve_time_bounds(period=period)
    return since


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
    ("gender", "TEXT DEFAULT 'unknown'"),
    ("dm_open", "TEXT DEFAULT 'unknown'"),
    ("is_creator", "INTEGER DEFAULT 0"),
    ("account_region", "TEXT DEFAULT ''"),
    ("bio_link", "TEXT DEFAULT ''"),
]


class ProfileStorage:
    """Lưu trữ SQLite chống trùng lặp và xuất CSV / JSON / Excel (.xlsx)."""

    def __init__(self, db_path: str | Path) -> None:
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(
            self.db_path,
            timeout=5.0,
            check_same_thread=False,
            isolation_level=None,
        )
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA synchronous=NORMAL")
        self._conn.execute("PRAGMA busy_timeout=3000")
        self._conn.execute("PRAGMA wal_autocheckpoint=1000")
        self._conn.execute("PRAGMA temp_store=MEMORY")
        resolved_key = str(self.db_path.resolve())
        if resolved_key not in _INITIALIZED_PROFILE_DBS:
            with _STORAGE_SCHEMA_LOCK:
                if resolved_key not in _INITIALIZED_PROFILE_DBS:
                    self._init_schema()
                    _INITIALIZED_PROFILE_DBS.add(resolved_key)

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
            "CREATE INDEX IF NOT EXISTS idx_users_first_seen ON users(first_seen_at DESC)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_users_last_seen ON users(last_seen_at DESC)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_users_filter_cover ON users(privacy_status, nationality_status, gifter_level DESC)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_users_coins ON users(total_coins DESC)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_users_gender ON users(gender)"
        )
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS gifts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                username TEXT NOT NULL,
                nickname TEXT DEFAULT '',
                profile_url TEXT DEFAULT '',
                avatar_url TEXT DEFAULT '',
                gifter_level INTEGER,
                nationality_status TEXT DEFAULT 'unknown',
                detected_country TEXT DEFAULT '',
                idol_username TEXT NOT NULL,
                gift_id INTEGER DEFAULT 0,
                gift_name TEXT DEFAULT '',
                gift_icon_url TEXT DEFAULT '',
                repeat_count INTEGER DEFAULT 1,
                unit_coins INTEGER DEFAULT 0,
                total_coins INTEGER DEFAULT 0,
                est_usd REAL DEFAULT 0.0,
                sent_at TEXT NOT NULL
            )
            """
        )
        gift_cols = {
            row["name"] for row in self._conn.execute("PRAGMA table_info(gifts)").fetchall()
        }
        if "gift_icon_url" not in gift_cols:
            self._conn.execute("ALTER TABLE gifts ADD COLUMN gift_icon_url TEXT DEFAULT ''")
        if "avatar_url" not in gift_cols:
            self._conn.execute("ALTER TABLE gifts ADD COLUMN avatar_url TEXT DEFAULT ''")
        if "dedupe_key" not in gift_cols:
            self._conn.execute("ALTER TABLE gifts ADD COLUMN dedupe_key TEXT DEFAULT ''")
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gifts_sent_at ON gifts(sent_at DESC)"
        )
        self._conn.execute(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_gifts_dedupe ON gifts(dedupe_key) WHERE dedupe_key != ''"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gifts_nat_sent ON gifts(nationality_status, sent_at DESC)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gifts_country_sent ON gifts(detected_country, sent_at DESC)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gifts_user_id ON gifts(user_id)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gifts_idol ON gifts(idol_username)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gifts_user_coins ON gifts(user_id, total_coins DESC)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_gifts_idol_user ON gifts(idol_username, user_id)"
        )
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS room_supporters (
                idol_username TEXT NOT NULL,
                user_id TEXT NOT NULL,
                username TEXT NOT NULL,
                nickname TEXT DEFAULT '',
                profile_url TEXT DEFAULT '',
                avatar_url TEXT DEFAULT '',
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
        sup_cols = {
            row["name"] for row in self._conn.execute("PRAGMA table_info(room_supporters)").fetchall()
        }
        if "avatar_url" not in sup_cols:
            self._conn.execute("ALTER TABLE room_supporters ADD COLUMN avatar_url TEXT DEFAULT ''")
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_supporters_score ON room_supporters(room_score DESC)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_supporters_user_id ON room_supporters(user_id)"
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_supporters_updated_score ON room_supporters(updated_at DESC, room_score DESC)"
        )
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS gifter_profiles (
                user_id TEXT PRIMARY KEY,
                username TEXT NOT NULL,
                nickname TEXT DEFAULT '',
                bio TEXT DEFAULT '',
                contact_in_bio TEXT DEFAULT '',
                follower_count INTEGER,
                following_count INTEGER,
                is_private INTEGER DEFAULT 0,
                privacy_status TEXT DEFAULT 'unverified',
                nationality_status TEXT DEFAULT 'unknown',
                detected_country TEXT DEFAULT '',
                avatar_url TEXT DEFAULT '',
                gender TEXT DEFAULT 'unknown',
                dm_open TEXT DEFAULT 'unknown',
                is_creator INTEGER DEFAULT 0,
                account_region TEXT DEFAULT '',
                bio_link TEXT DEFAULT '',
                gifter_level INTEGER,
                updated_at TEXT NOT NULL
            )
            """
        )
        gp_cols = {
            row["name"] for row in self._conn.execute("PRAGMA table_info(gifter_profiles)").fetchall()
        }
        for col_name, col_def in [
            ("gender", "TEXT DEFAULT 'unknown'"),
            ("dm_open", "TEXT DEFAULT 'unknown'"),
            ("is_creator", "INTEGER DEFAULT 0"),
            ("account_region", "TEXT DEFAULT ''"),
            ("bio_link", "TEXT DEFAULT ''"),
            ("gifter_level", "INTEGER"),
        ]:
            if col_name not in gp_cols:
                self._conn.execute(f"ALTER TABLE gifter_profiles ADD COLUMN {col_name} {col_def}")
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS crm_contacts (
                user_id TEXT PRIMARY KEY,
                username TEXT DEFAULT '',
                nickname TEXT DEFAULT '',
                profile_url TEXT DEFAULT '',
                contacted INTEGER NOT NULL DEFAULT 0,
                contacted_by TEXT DEFAULT '',
                contacted_at TEXT DEFAULT '',
                note TEXT DEFAULT '',
                updated_at TEXT NOT NULL
            )
            """
        )
        self._conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_crm_contacted ON crm_contacts(contacted, contacted_at DESC)"
        )
        self._conn.execute(
            """
            INSERT OR IGNORE INTO crm_contacts (
                user_id, username, nickname, profile_url, contacted, contacted_by, contacted_at, note, updated_at
            )
            SELECT
                user_id, username, nickname, profile_url,
                COALESCE(contacted, 0),
                CASE WHEN COALESCE(contacted, 0) = 1 THEN 'admin' ELSE '' END,
                CASE WHEN COALESCE(contacted, 0) = 1 THEN COALESCE(last_seen_at, '') ELSE '' END,
                COALESCE(note, ''),
                COALESCE(last_seen_at, '')
            FROM users
            WHERE COALESCE(contacted, 0) = 1 OR COALESCE(note, '') != ''
            """
        )
        self._ensure_whale_insights_table()
        self._conn.commit()

    def _ensure_whale_insights_table(self) -> None:
        self._conn.execute(
            """
            CREATE TABLE IF NOT EXISTS whale_insights (
                user_id TEXT PRIMARY KEY,
                insight_json TEXT NOT NULL,
                provider TEXT DEFAULT '',
                updated_at TEXT NOT NULL
            )
            """
        )

    def save_whale_ai_insight(self, user_id: str, insight: dict) -> dict:
        uid = str(user_id or "").strip()
        if not uid:
            raise ValueError("Missing user_id")
        self._ensure_whale_insights_table()
        now_iso = datetime.utcnow().replace(microsecond=0).isoformat() + "Z"
        normalized = {
            "persona_tag": str(insight.get("persona_tag") or "").strip(),
            "vibe_summary": str(insight.get("vibe_summary") or "").strip(),
            "best_approach": str(insight.get("best_approach") or "").strip(),
            "recommended_pronoun": str(insight.get("recommended_pronoun") or "auto").strip(),
            "recommended_tone": str(insight.get("recommended_tone") or "warm").strip(),
            "golden_timing": str(insight.get("golden_timing") or "").strip(),
            "opening_hook": str(insight.get("opening_hook") or "").strip(),
            "opening_hook_vi": str(insight.get("opening_hook_vi") or "").strip(),
            "reply_lang": str(insight.get("reply_lang") or "en").strip(),
            "provider": str(insight.get("provider") or "ai").strip(),
            "updated_at": str(insight.get("updated_at") or now_iso).strip(),
        }
        payload = json.dumps(normalized, ensure_ascii=False)
        self._conn.execute(
            """
            INSERT INTO whale_insights (user_id, insight_json, provider, updated_at)
            VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                insight_json = excluded.insight_json,
                provider = excluded.provider,
                updated_at = excluded.updated_at
            """,
            (uid, payload, normalized["provider"], normalized["updated_at"]),
        )
        self._conn.commit()
        return normalized

    def get_whale_ai_insight(self, user_id: str) -> Optional[dict]:
        uid = str(user_id or "").strip()
        if not uid:
            return None
        self._ensure_whale_insights_table()
        row = self._conn.execute(
            "SELECT insight_json, provider, updated_at FROM whale_insights WHERE user_id = ?",
            (uid,),
        ).fetchone()
        if row is None:
            return None
        try:
            parsed = json.loads(row["insight_json"])
            if isinstance(parsed, dict):
                if not parsed.get("updated_at") and row["updated_at"]:
                    parsed["updated_at"] = row["updated_at"]
                if not parsed.get("provider") and row["provider"]:
                    parsed["provider"] = row["provider"]
                return parsed
        except Exception:
            return None
        return None

    def close(self) -> None:
        self._conn.close()

    def get_all_user_ids(self) -> set[str]:
        rows = self._conn.execute("SELECT user_id FROM users").fetchall()
        return {str(r["user_id"]) for r in rows}

    def _backpropagate_user_meta(
        self,
        user_id: str,
        nationality_status: str,
        detected_country: str,
        gifter_level: Optional[int],
        avatar_url: str = "",
    ) -> None:
        """Đồng bộ ngược quốc tịch, quốc gia, cấp độ từ enrich/upsert về bảng gifts & room_supporters."""
        if not user_id:
            return
        if nationality_status == "unknown" and not detected_country and gifter_level is None and not avatar_url:
            return
        self._conn.execute(
            """
            UPDATE gifts
            SET nationality_status = CASE WHEN ? != 'unknown' THEN ? ELSE nationality_status END,
                detected_country = CASE WHEN ? != '' THEN ? ELSE detected_country END,
                gifter_level = COALESCE(MAX(COALESCE(gifter_level, 0), COALESCE(?, 0)), gifter_level, ?),
                avatar_url = CASE WHEN avatar_url = '' AND ? != '' THEN ? ELSE avatar_url END
            WHERE user_id = ?
            """,
            (
                nationality_status,
                nationality_status,
                detected_country,
                detected_country,
                gifter_level,
                gifter_level,
                avatar_url,
                avatar_url,
                user_id,
            ),
        )
        self._conn.execute(
            """
            UPDATE room_supporters
            SET nationality_status = CASE WHEN ? != 'unknown' THEN ? ELSE nationality_status END,
                detected_country = CASE WHEN ? != '' THEN ? ELSE detected_country END,
                gifter_level = COALESCE(MAX(COALESCE(gifter_level, 0), COALESCE(?, 0)), gifter_level, ?),
                avatar_url = CASE WHEN avatar_url = '' AND ? != '' THEN ? ELSE avatar_url END
            WHERE user_id = ?
            """,
            (
                nationality_status,
                nationality_status,
                detected_country,
                detected_country,
                gifter_level,
                gifter_level,
                avatar_url,
                avatar_url,
                user_id,
            ),
        )

    def upsert_gifter_profile(self, profile: UserProfile, updated_at: str) -> None:
        """Lưu cache kết quả enrich (bio, contact_in_bio, follower, công khai/riêng tư, giới tính) cho mọi đại gia."""
        contact = profile.contact_in_bio or extract_contacts_from_bio(profile.bio)
        gender = profile.gender if profile.gender != "unknown" else estimate_user_gender(profile.username, profile.nickname, profile.bio)
        self._conn.execute(
            """
            INSERT INTO gifter_profiles (
                user_id, username, nickname, bio, contact_in_bio,
                follower_count, following_count, is_private, privacy_status,
                nationality_status, detected_country, avatar_url,
                gender, dm_open, is_creator, account_region, bio_link, gifter_level, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                username = CASE WHEN excluded.username != '' THEN excluded.username ELSE gifter_profiles.username END,
                nickname = CASE WHEN excluded.nickname != '' THEN excluded.nickname ELSE gifter_profiles.nickname END,
                bio = CASE WHEN excluded.bio != '' THEN excluded.bio ELSE gifter_profiles.bio END,
                contact_in_bio = CASE WHEN excluded.contact_in_bio != '' THEN excluded.contact_in_bio ELSE gifter_profiles.contact_in_bio END,
                follower_count = COALESCE(excluded.follower_count, gifter_profiles.follower_count),
                following_count = COALESCE(excluded.following_count, gifter_profiles.following_count),
                is_private = excluded.is_private,
                privacy_status = CASE
                    WHEN excluded.privacy_status != 'unverified' THEN excluded.privacy_status
                    ELSE gifter_profiles.privacy_status
                END,
                nationality_status = CASE
                    WHEN excluded.nationality_status != 'unknown' THEN excluded.nationality_status
                    ELSE gifter_profiles.nationality_status
                END,
                detected_country = CASE
                    WHEN excluded.detected_country != '' THEN excluded.detected_country
                    ELSE gifter_profiles.detected_country
                END,
                avatar_url = CASE WHEN excluded.avatar_url != '' THEN excluded.avatar_url ELSE gifter_profiles.avatar_url END,
                gender = CASE WHEN excluded.gender != 'unknown' THEN excluded.gender ELSE gifter_profiles.gender END,
                dm_open = CASE WHEN excluded.dm_open != 'unknown' THEN excluded.dm_open ELSE gifter_profiles.dm_open END,
                is_creator = MAX(COALESCE(gifter_profiles.is_creator, 0), COALESCE(excluded.is_creator, 0)),
                account_region = CASE WHEN excluded.account_region != '' THEN excluded.account_region ELSE gifter_profiles.account_region END,
                bio_link = CASE WHEN excluded.bio_link != '' THEN excluded.bio_link ELSE gifter_profiles.bio_link END,
                gifter_level = COALESCE(excluded.gifter_level, gifter_profiles.gifter_level),
                updated_at = excluded.updated_at
            """,
            (
                profile.user_id,
                profile.username,
                profile.nickname,
                profile.bio,
                contact,
                profile.follower_count,
                profile.following_count,
                int(profile.is_private),
                profile.privacy_status,
                profile.nationality_status,
                profile.detected_country,
                profile.avatar_url,
                gender,
                profile.dm_open,
                int(profile.is_creator),
                profile.account_region,
                profile.bio_link,
                profile.gifter_level,
                updated_at,
            ),
        )
        self._backpropagate_user_meta(
            profile.user_id,
            profile.nationality_status,
            profile.detected_country,
            profile.gifter_level,
            profile.avatar_url,
        )
        self._conn.commit()

    def fetch_unenriched_top_gifters(self, min_coins: int = 100, limit: int = 100) -> list[dict]:
        """Lấy các đại gia đã đập >= min_coins nhưng chưa được quét Bio / Công khai."""
        rows = self._conn.execute(
            """
            SELECT
                g.user_id,
                MAX(g.username) AS username,
                MAX(g.nickname) AS nickname,
                MAX(g.gifter_level) AS gifter_level,
                MAX(g.avatar_url) AS avatar_url,
                SUM(g.total_coins) AS total_coins
            FROM gifts g
            LEFT JOIN users u ON u.user_id = g.user_id AND u.privacy_status != 'unverified'
            LEFT JOIN gifter_profiles gp ON gp.user_id = g.user_id
            WHERE u.user_id IS NULL AND gp.user_id IS NULL AND g.username != ''
            GROUP BY g.user_id
            HAVING SUM(g.total_coins) >= ?
            ORDER BY total_coins DESC
            LIMIT ?
            """,
            (int(min_coins), max(1, min(limit, 300))),
        ).fetchall()
        return [dict(r) for r in rows]

    def get_idol_performance_scores(self) -> dict[str, int]:
        """Điểm hiệu suất lịch sử của từng idol (xu đập quà + số user đạt chuẩn) để xếp ưu tiên bể 24/7."""
        scores: dict[str, int] = {}
        for r in self._conn.execute(
            "SELECT LOWER(idol_username) AS idol, COALESCE(SUM(total_coins), 0) AS coins, COUNT(DISTINCT user_id) AS gifters FROM gifts GROUP BY LOWER(idol_username)"
        ).fetchall():
            if r["idol"]:
                scores[r["idol"]] = int(r["coins"] or 0) + int(r["gifters"] or 0) * 50
        for r in self._conn.execute("SELECT idol_username FROM users").fetchall():
            for tok in (r["idol_username"] or "").split(","):
                k = tok.strip().lower()
                if k:
                    scores[k] = scores.get(k, 0) + 150
        return scores

    def list_all_rooms(
        self,
        *,
        active_idols: Optional[list[str]] = None,
        pool_idols: Optional[list[str]] = None,
    ) -> list[dict]:
        """Tổng hợp toàn bộ danh sách Room/Idol (đang live + đã thu thập quà/user + trong danh sách bể quét)."""
        active_set = {x.lstrip("@").strip().lower() for x in (active_idols or []) if x and x.strip()}
        pool_set = {x.lstrip("@").strip().lower() for x in (pool_idols or []) if x and x.strip()}
        rooms: dict[str, dict] = {}

        def _ensure(raw_name: str) -> Optional[dict]:
            clean = (raw_name or "").lstrip("@").strip().lower()
            if not clean:
                return None
            rec = rooms.get(clean)
            if rec is None:
                rec = {
                    "idol_username": clean,
                    "is_live": clean in active_set,
                    "in_pool": clean in pool_set or clean in active_set,
                    "total_coins": 0,
                    "unique_gifters": 0,
                    "total_drops": 0,
                    "user_count": 0,
                    "last_gift_at": "",
                }
                rooms[clean] = rec
            return rec

        for name in active_set | pool_set:
            _ensure(name)

        for r in self._conn.execute(
            """
            SELECT
                LOWER(TRIM(idol_username)) AS idol,
                COALESCE(SUM(total_coins), 0) AS total_coins,
                COUNT(DISTINCT user_id) AS unique_gifters,
                COUNT(*) AS total_drops,
                MAX(sent_at) AS last_gift_at
            FROM gifts
            WHERE COALESCE(TRIM(idol_username), '') != ''
            GROUP BY LOWER(TRIM(idol_username))
            """
        ).fetchall():
            rec = _ensure(r["idol"])
            if rec is not None:
                rec["total_coins"] = int(r["total_coins"] or 0)
                rec["unique_gifters"] = int(r["unique_gifters"] or 0)
                rec["total_drops"] = int(r["total_drops"] or 0)
                rec["last_gift_at"] = str(r["last_gift_at"] or "")

        for r in self._conn.execute(
            """
            SELECT LOWER(TRIM(idol_username)) AS idol, COUNT(DISTINCT user_id) AS sup_cnt, COALESCE(SUM(room_score), 0) AS sup_coins
            FROM room_supporters
            WHERE COALESCE(TRIM(idol_username), '') != ''
            GROUP BY LOWER(TRIM(idol_username))
            """
        ).fetchall():
            rec = _ensure(r["idol"])
            if rec is not None:
                rec["unique_gifters"] = max(rec["unique_gifters"], int(r["sup_cnt"] or 0))
                if rec["total_coins"] == 0:
                    rec["total_coins"] = int(r["sup_coins"] or 0)

        for r in self._conn.execute(
            "SELECT idol_username FROM users WHERE COALESCE(idol_username, '') != ''"
        ).fetchall():
            for tok in str(r["idol_username"]).split(","):
                rec = _ensure(tok)
                if rec is not None:
                    rec["user_count"] += 1

        out = list(rooms.values())
        out.sort(
            key=lambda x: (
                1 if x["is_live"] else 0,
                1 if x["in_pool"] else 0,
                x["total_coins"],
                x["unique_gifters"],
                x["user_count"],
            ),
            reverse=True,
        )
        return out

    def _fetch_gift_breakdowns(
        self,
        user_ids: list[str],
        since_iso: Optional[str] = None,
        until_iso: Optional[str] = None,
        idol_username: Optional[str] = None,
    ) -> dict[str, dict]:
        """Gom nhóm các món quà từng user đã tặng trong 1 truy vấn batch (tránh N+1 query)."""
        clean_ids = list(dict.fromkeys(uid for uid in user_ids if uid))
        if not clean_ids:
            return {}

        grouped: dict[str, list[dict]] = {}
        chunk_size = 450
        for i in range(0, len(clean_ids), chunk_size):
            chunk = clean_ids[i : i + chunk_size]
            placeholders = ",".join("?" for _ in chunk)
            params: list = list(chunk)
            time_clauses: list[str] = []
            if since_iso:
                time_clauses.append("sent_at >= ?")
                params.append(since_iso)
            if until_iso:
                time_clauses.append("sent_at <= ?")
                params.append(until_iso)
            if idol_username:
                clean_idol = idol_username.lstrip("@").strip().lower()
                if clean_idol:
                    time_clauses.append("LOWER(idol_username) LIKE ?")
                    params.append(f"%{clean_idol}%")
            time_clause = (" AND " + " AND ".join(time_clauses)) if time_clauses else ""

            rows = self._conn.execute(
                f"""
                SELECT
                    user_id,
                    gift_name,
                    MAX(COALESCE(gift_icon_url, '')) AS gift_icon_url,
                    SUM(repeat_count) AS total_qty,
                    SUM(total_coins) AS total_coins,
                    MAX(unit_coins) AS unit_coins
                FROM gifts
                WHERE user_id IN ({placeholders}){time_clause}
                GROUP BY user_id, gift_name
                ORDER BY user_id, total_coins DESC, total_qty DESC
                """,
                params,
            ).fetchall()
            for r in rows:
                grouped.setdefault(r["user_id"], []).append(
                    {
                        "gift_name": r["gift_name"] or "Gift",
                        "gift_icon_url": r["gift_icon_url"] or "",
                        "total_qty": int(r["total_qty"] or 0),
                        "total_coins": int(r["total_coins"] or 0),
                        "unit_coins": int(r["unit_coins"] or 0),
                    }
                )

        out: dict[str, dict] = {}
        for uid, items in grouped.items():
            top = items[0]
            biggest_gift = f"{top['gift_name']} x{top['total_qty']} ({top['total_coins']:,} xu)"
            summary_parts = [f"{it['gift_name']} x{it['total_qty']}" for it in items[:4]]
            if len(items) > 4:
                summary_parts.append(f"+{len(items) - 4} loại")
            out[uid] = {
                "biggest_gift": biggest_gift,
                "gifts_summary": " · ".join(summary_parts),
                "gift_types_count": len(items),
                "gifts_breakdown": items[:10],
            }
        return out

    def delete_user(self, user_id: str) -> None:
        self._conn.execute("DELETE FROM users WHERE user_id = ?", (user_id,))
        self._conn.commit()

    def update_crm(
        self,
        user_id: str,
        contacted: Optional[bool] = None,
        note: Optional[str] = None,
        actor: str = "",
        username: str = "",
        nickname: str = "",
        profile_url: str = "",
    ) -> bool:
        """
        Cập nhật trạng thái đã nhắn tin, người nhắn, thời gian nhắn & ghi chú cho BẤT KỲ user_id nào
        (dù user ở bảng users, gifts, gifter_profiles hay room_supporters).
        """
        if contacted is None and note is None:
            return False

        now_iso = datetime.now().astimezone().replace(microsecond=0).isoformat()
        existing = self._conn.execute(
            "SELECT * FROM crm_contacts WHERE user_id = ?",
            (user_id,),
        ).fetchone()

        u_name = username.lstrip("@").strip() if username else (existing["username"] if existing else "")
        n_name = nickname.strip() if nickname else (existing["nickname"] if existing else "")
        p_url = profile_url.strip() if profile_url else (existing["profile_url"] if existing else "")

        if not u_name:
            for tbl in ("users", "gifter_profiles", "gifts", "room_supporters"):
                row = self._conn.execute(
                    f"SELECT username, nickname FROM {tbl} WHERE user_id = ? LIMIT 1",
                    (user_id,),
                ).fetchone()
                if row and row["username"]:
                    u_name = str(row["username"]).lstrip("@").strip()
                    n_name = n_name or str(row["nickname"] or "")
                    break
        if not p_url and u_name:
            p_url = f"https://www.tiktok.com/@{u_name}"

        cur_contacted = int(existing["contacted"]) if existing else 0
        cur_by = (existing["contacted_by"] or "") if existing else ""
        cur_at = (existing["contacted_at"] or "") if existing else ""
        cur_note = (existing["note"] or "") if existing else ""

        new_contacted = cur_contacted if contacted is None else int(bool(contacted))
        if contacted is True:
            new_by = (actor or cur_by or "admin").strip()
            new_at = now_iso
        elif contacted is False:
            new_by = ""
            new_at = ""
        else:
            new_by = cur_by
            new_at = cur_at

        new_note = cur_note if note is None else note.strip()

        self._conn.execute(
            """
            INSERT INTO crm_contacts (
                user_id, username, nickname, profile_url,
                contacted, contacted_by, contacted_at, note, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                username = COALESCE(NULLIF(excluded.username, ''), crm_contacts.username),
                nickname = COALESCE(NULLIF(excluded.nickname, ''), crm_contacts.nickname),
                profile_url = COALESCE(NULLIF(excluded.profile_url, ''), crm_contacts.profile_url),
                contacted = excluded.contacted,
                contacted_by = excluded.contacted_by,
                contacted_at = excluded.contacted_at,
                note = excluded.note,
                updated_at = excluded.updated_at
            """,
            (user_id, u_name, n_name, p_url, new_contacted, new_by, new_at, new_note, now_iso),
        )
        self._conn.execute(
            "UPDATE users SET contacted = ?, note = ? WHERE user_id = ?",
            (new_contacted, new_note, user_id),
        )
        self._conn.commit()
        return True

    def count_contacted_total(self) -> int:
        row = self._conn.execute(
            "SELECT COUNT(*) AS c FROM crm_contacts WHERE contacted = 1"
        ).fetchone()
        return int(row["c"]) if row else 0

    def fetch_contacted_history(
        self,
        search: str = "",
        contacted_by: str = "",
        idol_username: Optional[str] = None,
        period: str = "all",
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        limit: int = 300,
    ) -> list[dict]:
        """Danh sách toàn bộ user/đại gia đã được đánh dấu Đã nhắn tin (ai nhắn, nhắn lúc nào, ghi chú)."""
        clauses = ["c.contacted = 1"]
        params: list = []
        since_iso, until_iso = _resolve_time_bounds(period=period, date_from=date_from, date_to=date_to)
        if since_iso:
            clauses.append("c.contacted_at >= ?")
            params.append(since_iso)
        if until_iso:
            clauses.append("c.contacted_at <= ?")
            params.append(until_iso)
        if contacted_by and contacted_by.lower() != "all":
            clauses.append("LOWER(c.contacted_by) = ?")
            params.append(contacted_by.strip().lower())
        if idol_username:
            clean_idol = idol_username.lstrip("@").strip().lower()
            if clean_idol:
                clauses.append("LOWER(COALESCE(g.idols, '') || ',' || COALESCE(u.idol_username, '')) LIKE ?")
                params.append(f"%{clean_idol}%")
        if search:
            q = f"%{search.strip().lower()}%"
            clauses.append(
                "(LOWER(c.username) LIKE ? OR LOWER(c.nickname) LIKE ? OR LOWER(c.note) LIKE ? "
                "OR LOWER(c.contacted_by) LIKE ? OR LOWER(COALESCE(u.contact_in_bio, gp.contact_in_bio, '')) LIKE ?)"
            )
            params.extend([q, q, q, q, q])
        params.append(max(1, min(limit, 500)))
        rows = self._conn.execute(
            f"""
            SELECT
                c.user_id,
                COALESCE(NULLIF(c.username, ''), NULLIF(u.username, ''), NULLIF(gp.username, ''), NULLIF(g.username, ''), c.user_id) AS username,
                COALESCE(NULLIF(c.nickname, ''), NULLIF(u.nickname, ''), NULLIF(gp.nickname, ''), NULLIF(g.nickname, ''), '') AS nickname,
                COALESCE(NULLIF(c.profile_url, ''), NULLIF(u.profile_url, ''), 'https://www.tiktok.com/@' || COALESCE(NULLIF(c.username, ''), c.user_id)) AS profile_url,
                COALESCE(NULLIF(u.avatar_url, ''), NULLIF(gp.avatar_url, ''), NULLIF(g.avatar_url, ''), '') AS avatar_url,
                COALESCE(u.gifter_level, g.max_lv) AS gifter_level,
                COALESCE(NULLIF(u.detected_country, ''), NULLIF(gp.detected_country, ''), NULLIF(g.country, ''), '') AS detected_country,
                COALESCE(NULLIF(u.contact_in_bio, ''), NULLIF(gp.contact_in_bio, ''), '') AS contact_in_bio,
                COALESCE(NULLIF(u.bio, ''), NULLIF(gp.bio, ''), '') AS bio,
                COALESCE(g.total_coins, u.total_coins, 0) AS total_coins,
                ROUND(COALESCE(g.total_coins, u.total_coins, 0) * 0.005, 2) AS est_usd,
                COALESCE(g.idols, u.idol_username, '') AS idols,
                c.contacted,
                c.contacted_by,
                c.contacted_at,
                c.note
            FROM crm_contacts c
            LEFT JOIN users u ON u.user_id = c.user_id
            LEFT JOIN gifter_profiles gp ON gp.user_id = c.user_id
            LEFT JOIN (
                SELECT
                    user_id,
                    MAX(username) AS username,
                    MAX(nickname) AS nickname,
                    MAX(COALESCE(avatar_url, '')) AS avatar_url,
                    MAX(gifter_level) AS max_lv,
                    MAX(detected_country) AS country,
                    SUM(total_coins) AS total_coins,
                    GROUP_CONCAT(DISTINCT idol_username) AS idols
                FROM gifts
                GROUP BY user_id
            ) g ON g.user_id = c.user_id
            WHERE {' AND '.join(clauses)}
            ORDER BY c.contacted_at DESC, c.updated_at DESC
            LIMIT ?
            """,
            params,
        ).fetchall()
        return [dict(r) for r in rows]

    def refresh_bio_contacts(self) -> int:
        """Cập nhật lại cột contact_in_bio cho toàn bộ bảng users & gifter_profiles (xóa cả kết quả bắt nhầm cũ)."""
        updated = 0
        for table in ("users", "gifter_profiles"):
            rows = self._conn.execute(
                f"SELECT user_id, bio, contact_in_bio FROM {table} WHERE COALESCE(bio, '') != '' OR COALESCE(contact_in_bio, '') != ''"
            ).fetchall()
            for r in rows:
                extracted = extract_contacts_from_bio(r["bio"] or "")
                if extracted != (r["contact_in_bio"] or ""):
                    self._conn.execute(
                        f"UPDATE {table} SET contact_in_bio = ? WHERE user_id = ?",
                        (extracted, r["user_id"]),
                    )
                    updated += 1
        if updated:
            self._conn.commit()
        return updated

    def sync_user_gift_totals(self) -> int:
        """Đồng bộ chuẩn gift_count & total_coins trong bảng users từ bảng gifts (tránh lệch khi user đập quà trước lúc verify)."""
        cur = self._conn.execute(
            """
            UPDATE users
            SET
                gift_count = COALESCE((SELECT SUM(repeat_count) FROM gifts WHERE gifts.user_id = users.user_id), 0),
                total_coins = COALESCE((SELECT SUM(total_coins) FROM gifts WHERE gifts.user_id = users.user_id), 0)
            WHERE
                COALESCE(gift_count, 0) != COALESCE((SELECT SUM(repeat_count) FROM gifts WHERE gifts.user_id = users.user_id), 0)
                OR COALESCE(total_coins, 0) != COALESCE((SELECT SUM(total_coins) FROM gifts WHERE gifts.user_id = users.user_id), 0)
            """
        )
        if cur.rowcount:
            self._conn.commit()
        return int(cur.rowcount or 0)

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

    def reassess_all_records(self) -> dict[str, int]:
        """
        Đánh giá lại quốc tịch + giới tính + đồng bộ ngược từ users/gifter_profiles sang gifts & room_supporters.
        Khôi phục tức thì các đại gia Tây Ban Nha/Mỹ Latinh/Dubai bị gắn sai trước đây và gỡ nhãn EU/US sai của maliva.
        """
        stats = {"users": 0, "gifter_profiles": 0, "gifts": 0, "supporters": 0}

        for r in self._conn.execute(
            "SELECT user_id, username, nickname, bio, sample_comment, detected_language, avatar_url, "
            "account_region, nationality_status, nationality_reason, detected_country, gender, gifter_level FROM users"
        ).fetchall():
            a = classify_user_nationality(
                username=r["username"] or "",
                nickname=r["nickname"] or "",
                bio=r["bio"] or "",
                comment=r["sample_comment"] or "",
                comment_language=r["detected_language"] or "",
                avatar_url=r["avatar_url"] or "",
                account_region=r["account_region"] or "",
            )
            g = r["gender"] if (r["gender"] and r["gender"] != "unknown") else estimate_user_gender(
                username=r["username"] or "", nickname=r["nickname"] or "", bio=r["bio"] or ""
            )
            new_country = a.detected_country or ("" if a.status == "unknown" and r["nationality_reason"] == "cdn:tos-maliva" else (r["detected_country"] or ""))
            if a.status != r["nationality_status"] or new_country != (r["detected_country"] or "") or g != (r["gender"] or "unknown"):
                self._conn.execute(
                    "UPDATE users SET nationality_status = ?, nationality_reason = ?, detected_country = ?, gender = ? WHERE user_id = ?",
                    (a.status, a.reason, new_country, g, r["user_id"]),
                )
                stats["users"] += 1
            if a.status != "unknown" or new_country or r["gifter_level"] is not None:
                self._backpropagate_user_meta(r["user_id"], a.status, new_country, r["gifter_level"], r["avatar_url"] or "")

        for r in self._conn.execute(
            "SELECT user_id, username, nickname, bio, avatar_url, account_region, nationality_status, detected_country, gender, gifter_level FROM gifter_profiles"
        ).fetchall():
            a = classify_user_nationality(
                username=r["username"] or "",
                nickname=r["nickname"] or "",
                bio=r["bio"] or "",
                avatar_url=r["avatar_url"] or "",
                account_region=r["account_region"] or "",
            )
            g = r["gender"] if (r["gender"] and r["gender"] != "unknown") else estimate_user_gender(
                username=r["username"] or "", nickname=r["nickname"] or "", bio=r["bio"] or ""
            )
            new_country = a.detected_country or (r["detected_country"] or "")
            if a.status != r["nationality_status"] or new_country != (r["detected_country"] or "") or g != (r["gender"] or "unknown"):
                self._conn.execute(
                    "UPDATE gifter_profiles SET nationality_status = ?, detected_country = ?, gender = ? WHERE user_id = ?",
                    (a.status, new_country, g, r["user_id"]),
                )
                stats["gifter_profiles"] += 1
            if a.status != "unknown" or new_country or r["gifter_level"] is not None:
                self._backpropagate_user_meta(r["user_id"], a.status, new_country, r["gifter_level"], r["avatar_url"] or "")

        # Đánh giá lại các user trong gifts chưa có trong users/gifter_profiles (hoặc bị gắn nhầm vietnamese/unknown)
        for r in self._conn.execute(
            """
            SELECT user_id, MAX(username) AS username, MAX(nickname) AS nickname,
                   MAX(COALESCE(avatar_url, '')) AS avatar_url, MAX(nationality_status) AS nat, MAX(detected_country) AS cc
            FROM gifts
            GROUP BY user_id
            """
        ).fetchall():
            a = classify_user_nationality(
                username=r["username"] or "",
                nickname=r["nickname"] or "",
                avatar_url=r["avatar_url"] or "",
            )
            if a.status != "unknown" and (a.status != r["nat"] or (a.detected_country and a.detected_country != r["cc"])):
                self._conn.execute(
                    "UPDATE gifts SET nationality_status = ?, detected_country = COALESCE(NULLIF(?, ''), detected_country) WHERE user_id = ?",
                    (a.status, a.detected_country, r["user_id"]),
                )
                stats["gifts"] += 1

        for r in self._conn.execute(
            """
            SELECT user_id, MAX(username) AS username, MAX(nickname) AS nickname,
                   MAX(COALESCE(avatar_url, '')) AS avatar_url, MAX(nationality_status) AS nat, MAX(detected_country) AS cc
            FROM room_supporters
            GROUP BY user_id
            """
        ).fetchall():
            a = classify_user_nationality(
                username=r["username"] or "",
                nickname=r["nickname"] or "",
                avatar_url=r["avatar_url"] or "",
            )
            if a.status != "unknown" and (a.status != r["nat"] or (a.detected_country and a.detected_country != r["cc"])):
                self._conn.execute(
                    "UPDATE room_supporters SET nationality_status = ?, detected_country = COALESCE(NULLIF(?, ''), detected_country) WHERE user_id = ?",
                    (a.status, a.detected_country, r["user_id"]),
                )
                stats["supporters"] += 1

        self._conn.commit()
        return stats

    def record_gift(
        self,
        *,
        user_id: str,
        username: str,
        nickname: str,
        profile_url: str,
        avatar_url: str = "",
        gifter_level: Optional[int],
        nationality_status: str,
        detected_country: str,
        idol_username: str,
        gift_id: int,
        gift_name: str,
        gift_icon_url: str = "",
        repeat_count: int,
        unit_coins: int,
        total_coins: int,
        sent_at: str,
        dedupe_key: str = "",
    ) -> bool:
        """Ghi nhận 1 lượt đập quà vào bảng gifts (chống trùng bằng dedupe_key) và cộng dồn vào bảng users."""
        est_usd = round(total_coins * 0.005, 3)
        clean_dedupe = (dedupe_key or "").strip()
        cur = self._conn.execute(
            """
            INSERT OR IGNORE INTO gifts (
                user_id, username, nickname, profile_url, avatar_url, gifter_level,
                nationality_status, detected_country, idol_username,
                gift_id, gift_name, gift_icon_url, repeat_count, unit_coins, total_coins, est_usd, sent_at, dedupe_key
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                username.lstrip("@").strip(),
                nickname,
                profile_url,
                avatar_url or "",
                gifter_level,
                nationality_status,
                detected_country,
                idol_username.lstrip("@").strip(),
                int(gift_id or 0),
                gift_name,
                gift_icon_url or "",
                int(repeat_count),
                int(unit_coins),
                int(total_coins),
                est_usd,
                sent_at,
                clean_dedupe,
            ),
        )
        if cur.rowcount == 0:
            self._conn.commit()
            return False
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
        return True

    def fetch_recent_gifts(
        self,
        limit: int = 100,
        idol_username: Optional[str] = None,
        min_coins: int = 0,
        region_mode: str = "all",
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
        period: str = "all",
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        country: Optional[str] = None,
        gender: Optional[str] = None,
    ) -> list[dict]:
        clauses: list[str] = []
        params: list = []

        eff_nat = "COALESCE(NULLIF(u.nationality_status, 'unknown'), NULLIF(gp.nationality_status, 'unknown'), g.nationality_status)"
        eff_cc = "COALESCE(NULLIF(u.detected_country, ''), NULLIF(gp.detected_country, ''), g.detected_country)"
        eff_lv = "COALESCE(g.gifter_level, u.gifter_level, gp.gifter_level)"
        eff_gender = "COALESCE(NULLIF(u.gender, 'unknown'), NULLIF(gp.gender, 'unknown'), 'unknown')"

        since_iso, until_iso = _resolve_time_bounds(period=period, date_from=date_from, date_to=date_to)
        if since_iso:
            clauses.append("g.sent_at >= ?")
            params.append(since_iso)
        if until_iso:
            clauses.append("g.sent_at <= ?")
            params.append(until_iso)
        if idol_username:
            clauses.append("LOWER(g.idol_username) LIKE ?")
            params.append(f"%{idol_username.lstrip('@').strip().lower()}%")
        if min_coins > 0:
            clauses.append("g.total_coins >= ?")
            params.append(int(min_coins))
        if min_level is not None:
            clauses.append(f"{eff_lv} >= ?")
            params.append(min_level)
        if max_level is not None:
            clauses.append(f"{eff_lv} <= ?")
            params.append(max_level)

        mode = (region_mode or "all").strip().lower()
        if mode == "exclude_vn":
            clauses.append(f"{eff_nat} != 'vietnamese'")
        elif mode == "foreign_strict":
            clauses.append(f"{eff_nat} = 'foreign_confirmed'")

        cc_sql, cc_params = _build_country_sql_clause(eff_cc, country)
        if cc_sql:
            clauses.append(cc_sql)
            params.extend(cc_params)

        g_filter = (gender or "all").strip().lower()
        if g_filter in ("male", "female"):
            clauses.append(f"{eff_gender} = ?")
            params.append(g_filter)
        elif g_filter == "not_female":
            clauses.append(f"{eff_gender} != 'female'")

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(max(1, min(limit, 1000)))
        rows = self._conn.execute(
            f"""
            SELECT
                g.*,
                COALESCE(NULLIF(g.avatar_url, ''), NULLIF(u.avatar_url, ''), NULLIF(gp.avatar_url, ''), '') AS avatar_url,
                {eff_lv} AS gifter_level,
                {eff_nat} AS nationality_status,
                {eff_cc} AS detected_country,
                {eff_gender} AS gender,
                ROUND(g.total_coins * 0.0106, 2) AS whale_spend_usd
            FROM gifts g
            LEFT JOIN users u ON u.user_id = g.user_id
            LEFT JOIN gifter_profiles gp ON gp.user_id = g.user_id
            {where_sql}
            ORDER BY g.id DESC
            LIMIT ?
            """,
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
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        country: Optional[str] = None,
        gender: Optional[str] = None,
        only_uncontacted: bool = False,
        min_idols: int = 0,
    ) -> list[dict]:
        """Xếp hạng tổng xu & số quà của từng người đập trực tiếp (lọc chuẩn trước LIMIT)."""
        clauses: list[str] = []
        params: list = []

        eff_nat = "COALESCE(NULLIF(u.nationality_status, 'unknown'), NULLIF(gp.nationality_status, 'unknown'), g.nationality_status)"
        eff_cc = "COALESCE(NULLIF(u.detected_country, ''), NULLIF(gp.detected_country, ''), g.detected_country)"
        eff_lv = "COALESCE(g.gifter_level, u.gifter_level, gp.gifter_level)"
        eff_gender = "COALESCE(NULLIF(u.gender, 'unknown'), NULLIF(gp.gender, 'unknown'), 'unknown')"

        since_iso, until_iso = _resolve_time_bounds(period=period, date_from=date_from, date_to=date_to)
        if since_iso:
            clauses.append("g.sent_at >= ?")
            params.append(since_iso)
        if until_iso:
            clauses.append("g.sent_at <= ?")
            params.append(until_iso)
        if idol_username:
            clauses.append("LOWER(g.idol_username) LIKE ?")
            params.append(f"%{idol_username.lstrip('@').strip().lower()}%")
        if min_level is not None:
            clauses.append(f"{eff_lv} >= ?")
            params.append(min_level)
        if max_level is not None:
            clauses.append(f"{eff_lv} <= ?")
            params.append(max_level)

        mode = (region_mode or "all").strip().lower()
        if mode == "exclude_vn":
            clauses.append(f"{eff_nat} != 'vietnamese'")
        elif mode == "foreign_strict":
            clauses.append(f"{eff_nat} = 'foreign_confirmed'")

        cc_sql, cc_params = _build_country_sql_clause(eff_cc, country)
        if cc_sql:
            clauses.append(cc_sql)
            params.extend(cc_params)

        g_filter = (gender or "all").strip().lower()
        if g_filter in ("male", "female"):
            clauses.append(f"{eff_gender} = ?")
            params.append(g_filter)
        elif g_filter == "not_female":
            clauses.append(f"{eff_gender} != 'female'")

        if only_uncontacted:
            clauses.append("COALESCE(c.contacted, u.contacted, 0) = 0")

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        having_parts: list[str] = []
        if min_coins > 0:
            having_parts.append("SUM(g.total_coins) >= ?")
            params.append(int(min_coins))
        if min_idols > 0:
            having_parts.append("COUNT(DISTINCT g.idol_username) >= ?")
            params.append(int(min_idols))
        having_sql = f"HAVING {' AND '.join(having_parts)}" if having_parts else ""
        params.append(max(1, min(limit, 500)))

        query = f"""
            SELECT
                g.user_id,
                MAX(g.username) AS username,
                MAX(COALESCE(NULLIF(u.nickname, ''), NULLIF(gp.nickname, ''), g.nickname)) AS nickname,
                MAX(g.profile_url) AS profile_url,
                COALESCE(NULLIF(MAX(g.avatar_url), ''), NULLIF(MAX(u.avatar_url), ''), NULLIF(MAX(gp.avatar_url), ''), '') AS avatar_url,
                MAX({eff_lv}) AS gifter_level,
                MAX({eff_nat}) AS nationality_status,
                MAX({eff_cc}) AS detected_country,
                MAX({eff_gender}) AS gender,
                MAX(COALESCE(NULLIF(u.contact_in_bio, ''), NULLIF(gp.contact_in_bio, ''), '')) AS contact_in_bio,
                MAX(COALESCE(NULLIF(u.bio, ''), NULLIF(gp.bio, ''), '')) AS bio,
                GROUP_CONCAT(DISTINCT g.idol_username) AS idols,
                COUNT(DISTINCT g.idol_username) AS idol_count,
                COUNT(DISTINCT SUBSTR(g.sent_at, 1, 10)) AS active_days,
                COUNT(*) AS drop_events,
                SUM(g.repeat_count) AS total_gifts,
                SUM(g.total_coins) AS total_coins,
                ROUND(SUM(g.total_coins) * 0.005, 2) AS est_usd,
                ROUND(SUM(g.total_coins) * 0.0106, 2) AS whale_spend_usd,
                MAX(g.total_coins) AS biggest_drop_coins,
                MAX(g.sent_at) AS last_gift_at,
                MAX(COALESCE(c.contacted, u.contacted, 0)) AS contacted,
                MAX(COALESCE(c.contacted_by, '')) AS contacted_by,
                MAX(COALESCE(c.contacted_at, '')) AS contacted_at,
                MAX(COALESCE(c.note, u.note, '')) AS note
            FROM gifts g
            LEFT JOIN users u ON u.user_id = g.user_id
            LEFT JOIN gifter_profiles gp ON gp.user_id = g.user_id
            LEFT JOIN crm_contacts c ON c.user_id = g.user_id
            {where_sql}
            GROUP BY g.user_id
            {having_sql}
            ORDER BY total_coins DESC, total_gifts DESC, last_gift_at DESC
            LIMIT ?
        """
        rows = self._conn.execute(query, params).fetchall()
        result: list[dict] = [dict(r) for r in rows]
        breakdowns = self._fetch_gift_breakdowns(
            [item["user_id"] for item in result],
            since_iso=since_iso,
            until_iso=until_iso,
        )
        for item in result:
            item["contacted"] = bool(item.get("contacted", 0))
            bd = breakdowns.get(item["user_id"])
            item["biggest_gift"] = bd["biggest_gift"] if bd else ""
            item["gifts_summary"] = bd["gifts_summary"] if bd else ""
            item["gifts_breakdown"] = bd["gifts_breakdown"] if bd else []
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
        avatar_url: str = "",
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
                idol_username, user_id, username, nickname, profile_url, avatar_url,
                gifter_level, nationality_status, detected_country,
                rank_pos, room_score, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(idol_username, user_id) DO UPDATE SET
                username = CASE WHEN excluded.username != '' THEN excluded.username ELSE room_supporters.username END,
                nickname = CASE WHEN excluded.nickname != '' THEN excluded.nickname ELSE room_supporters.nickname END,
                profile_url = CASE WHEN excluded.profile_url != '' THEN excluded.profile_url ELSE room_supporters.profile_url END,
                avatar_url = CASE WHEN excluded.avatar_url != '' THEN excluded.avatar_url ELSE room_supporters.avatar_url END,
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
                avatar_url or "",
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
        period: str = "all",
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        country: Optional[str] = None,
    ) -> list[dict]:
        clauses: list[str] = []
        params: list = []
        eff_nat = (
            "CASE "
            "WHEN rs.nationality_status != 'unknown' THEN rs.nationality_status "
            "WHEN u.nationality_status IS NOT NULL AND u.nationality_status != 'unknown' THEN u.nationality_status "
            "WHEN gp.nationality_status IS NOT NULL AND gp.nationality_status != 'unknown' THEN gp.nationality_status "
            "ELSE rs.nationality_status END"
        )
        eff_cc = "COALESCE(NULLIF(rs.detected_country, ''), NULLIF(u.detected_country, ''), NULLIF(gp.detected_country, ''), '')"

        since_iso, until_iso = _resolve_time_bounds(period=period, date_from=date_from, date_to=date_to)
        if since_iso:
            clauses.append("rs.updated_at >= ?")
            params.append(since_iso)
        if until_iso:
            clauses.append("rs.updated_at <= ?")
            params.append(until_iso)
        if idol_username:
            clauses.append("LOWER(rs.idol_username) LIKE ?")
            params.append(f"%{idol_username.lstrip('@').strip().lower()}%")
        if min_score > 0:
            clauses.append("rs.room_score >= ?")
            params.append(int(min_score))
        mode = (region_mode or "all").strip().lower()
        if mode == "exclude_vn":
            clauses.append(f"({eff_nat}) != 'vietnamese'")
        elif mode == "foreign_strict":
            clauses.append(f"({eff_nat}) = 'foreign_confirmed'")

        cc_sql, cc_params = _build_country_sql_clause(eff_cc, country)
        if cc_sql:
            clauses.append(cc_sql)
            params.extend(cc_params)

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        params.append(max(1, min(limit, 500)))
        rows = self._conn.execute(
            f"""
            SELECT
                rs.idol_username,
                rs.user_id,
                rs.username,
                COALESCE(NULLIF(rs.nickname, ''), NULLIF(u.nickname, ''), NULLIF(gp.nickname, ''), '') AS nickname,
                rs.profile_url,
                COALESCE(NULLIF(rs.avatar_url, ''), NULLIF(u.avatar_url, ''), NULLIF(gp.avatar_url, ''), NULLIF(g.avatar_url, ''), '') AS avatar_url,
                COALESCE(rs.gifter_level, u.gifter_level, gp.gifter_level, g.max_lv) AS gifter_level,
                {eff_nat} AS nationality_status,
                COALESCE(NULLIF(rs.detected_country, ''), NULLIF(u.detected_country, ''), NULLIF(gp.detected_country, ''), NULLIF(g.country, ''), '') AS detected_country,
                COALESCE(NULLIF(u.gender, 'unknown'), NULLIF(gp.gender, 'unknown'), 'unknown') AS gender,
                COALESCE(c.contacted, u.contacted, 0) AS contacted,
                COALESCE(c.contacted_by, '') AS contacted_by,
                COALESCE(c.note, u.note, '') AS note,
                rs.rank_pos,
                rs.room_score,
                ROUND(rs.room_score * 0.005, 2) AS est_usd,
                ROUND(rs.room_score * 0.0106, 2) AS whale_spend_usd,
                rs.updated_at
            FROM room_supporters rs
            LEFT JOIN users u ON u.user_id = rs.user_id
            LEFT JOIN gifter_profiles gp ON gp.user_id = rs.user_id
            LEFT JOIN crm_contacts c ON c.user_id = rs.user_id
            LEFT JOIN (
                SELECT user_id, MAX(gifter_level) AS max_lv,
                       MAX(detected_country) AS country, MAX(COALESCE(avatar_url, '')) AS avatar_url
                FROM gifts GROUP BY user_id
            ) g ON g.user_id = rs.user_id
            {where_sql}
            ORDER BY rs.room_score DESC, rs.rank_pos ASC
            LIMIT ?
            """,
            params,
        ).fetchall()
        return [dict(r) for r in rows]

    def fetch_idol_rankings(
        self,
        limit: int = 100,
        period: str = "all",
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> list[dict]:
        """Bảng xếp hạng các phòng Idol thu nhiều xu/quà nhất (kiểu TikLeap / TikRadar)."""
        since_iso, until_iso = _resolve_time_bounds(period=period, date_from=date_from, date_to=date_to)
        time_clauses: list[str] = []
        time_params: list = []
        if since_iso:
            time_clauses.append("sent_at >= ?")
            time_params.append(since_iso)
        if until_iso:
            time_clauses.append("sent_at <= ?")
            time_params.append(until_iso)
        where_sql = f"WHERE {' AND '.join(time_clauses)}" if time_clauses else ""

        rows = self._conn.execute(
            f"""
            SELECT
                idol_username,
                COUNT(*) AS total_drops,
                COUNT(DISTINCT user_id) AS unique_gifters,
                COALESCE(SUM(repeat_count), 0) AS total_gifts,
                COALESCE(SUM(total_coins), 0) AS total_coins,
                ROUND(COALESCE(SUM(total_coins), 0) * 0.005, 2) AS est_usd,
                MAX(sent_at) AS last_gift_at
            FROM gifts
            {where_sql}
            GROUP BY idol_username
            ORDER BY total_coins DESC, unique_gifters DESC
            LIMIT ?
            """,
            (*time_params, max(1, min(limit, 200))),
        ).fetchall()

        result: list[dict] = [dict(r) for r in rows]
        if not result:
            return result

        idol_names = [item["idol_username"] for item in result]
        placeholders = ",".join("?" for _ in idol_names)
        top_where = f"WHERE idol_username IN ({placeholders})"
        top_params: list = list(idol_names)
        if time_clauses:
            top_where += " AND " + " AND ".join(time_clauses)
            top_params.extend(time_params)

        top_rows = self._conn.execute(
            f"""
            SELECT idol_username, username, coins
            FROM (
                SELECT
                    idol_username,
                    MAX(username) AS username,
                    SUM(total_coins) AS coins,
                    ROW_NUMBER() OVER (PARTITION BY idol_username ORDER BY SUM(total_coins) DESC) AS rn
                FROM gifts
                {top_where}
                GROUP BY idol_username, user_id
            )
            WHERE rn = 1
            """,
            top_params,
        ).fetchall()
        top_map = {r["idol_username"]: r for r in top_rows}

        for item in result:
            top_supporter = top_map.get(item["idol_username"])
            item["top_gifter"] = (
                f"@{top_supporter['username']} ({int(top_supporter['coins']):,} xu)"
                if top_supporter
                else "-"
            )
            item["idol_url"] = f"https://www.tiktok.com/@{item['idol_username']}/live"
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
                MAX(COALESCE(avatar_url, '')) AS avatar_url,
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
        gp_row = self._conn.execute(
            "SELECT * FROM gifter_profiles WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        crm_row = self._conn.execute(
            "SELECT * FROM crm_contacts WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        sup_row = self._conn.execute(
            "SELECT * FROM room_supporters WHERE user_id = ? ORDER BY room_score DESC LIMIT 1",
            (user_id,),
        ).fetchone()

        if summary_row is None and user_row is None and gp_row is None and sup_row is None:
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
                SELECT sent_at, idol_username, gift_name, COALESCE(gift_icon_url, '') AS gift_icon_url,
                       repeat_count, unit_coins, total_coins, est_usd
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

        if summary_row is not None:
            base = dict(summary_row)
        elif user_row is not None:
            base = {
                "user_id": user_id,
                "username": user_row["username"],
                "nickname": user_row["nickname"],
                "profile_url": user_row["profile_url"],
                "avatar_url": user_row["avatar_url"] or "",
                "gifter_level": user_row["gifter_level"],
                "nationality_status": user_row["nationality_status"],
                "detected_country": user_row["detected_country"],
                "total_drops": 0,
                "total_gifts": 0,
                "total_coins": int(user_row["total_coins"] or 0),
                "est_usd": round(int(user_row["total_coins"] or 0) * 0.005, 2),
                "first_gift_at": user_row["first_seen_at"],
                "last_gift_at": user_row["last_seen_at"],
            }
        elif gp_row is not None:
            base = {
                "user_id": user_id,
                "username": gp_row["username"],
                "nickname": gp_row["nickname"] or "",
                "profile_url": f"https://www.tiktok.com/@{gp_row['username']}",
                "avatar_url": gp_row["avatar_url"] or "",
                "gifter_level": gp_row["gifter_level"],
                "nationality_status": gp_row["nationality_status"] or "unknown",
                "detected_country": gp_row["detected_country"] or "",
                "total_drops": 0,
                "total_gifts": 0,
                "total_coins": 0,
                "est_usd": 0.0,
                "first_gift_at": gp_row["updated_at"],
                "last_gift_at": gp_row["updated_at"],
            }
        else:
            sup_coins = int(sup_row["room_score"] or 0) if sup_row else 0
            base = {
                "user_id": user_id,
                "username": sup_row["username"] if sup_row else user_id,
                "nickname": (sup_row["nickname"] if sup_row else "") or "",
                "profile_url": (sup_row["profile_url"] if sup_row else "") or "",
                "avatar_url": (sup_row["avatar_url"] if sup_row else "") or "",
                "gifter_level": sup_row["gifter_level"] if sup_row else None,
                "nationality_status": (sup_row["nationality_status"] if sup_row else "unknown") or "unknown",
                "detected_country": (sup_row["detected_country"] if sup_row else "") or "",
                "total_drops": 0,
                "total_gifts": 0,
                "total_coins": sup_coins,
                "est_usd": round(sup_coins * 0.005, 2),
                "first_gift_at": (sup_row["updated_at"] if sup_row else "") or "",
                "last_gift_at": (sup_row["updated_at"] if sup_row else "") or "",
            }
        if user_row is not None:
            if not base.get("avatar_url") and user_row["avatar_url"]:
                base["avatar_url"] = user_row["avatar_url"]
            elif not base.get("avatar_url") and gp_row and gp_row["avatar_url"]:
                base["avatar_url"] = gp_row["avatar_url"]
            base["bio"] = user_row["bio"] or (gp_row["bio"] if gp_row else "") or ""
            base["contact_in_bio"] = user_row["contact_in_bio"] or (gp_row["contact_in_bio"] if gp_row else "") or ""
            base["follower_count"] = user_row["follower_count"] if user_row["follower_count"] is not None else (gp_row["follower_count"] if gp_row else None)
            base["following_count"] = user_row["following_count"] if user_row["following_count"] is not None else (gp_row["following_count"] if gp_row else None)
            base["privacy_status"] = user_row["privacy_status"] or (gp_row["privacy_status"] if gp_row else "unverified")
            base["gender"] = (user_row["gender"] if "gender" in user_row.keys() and user_row["gender"] and user_row["gender"] != "unknown" else (gp_row["gender"] if gp_row and "gender" in gp_row.keys() else "unknown")) or "unknown"
            base["dm_open"] = (user_row["dm_open"] if "dm_open" in user_row.keys() and user_row["dm_open"] and user_row["dm_open"] != "unknown" else (gp_row["dm_open"] if gp_row and "dm_open" in gp_row.keys() else "unknown")) or "unknown"
            base["is_creator"] = bool(user_row["is_creator"] if "is_creator" in user_row.keys() else (gp_row["is_creator"] if gp_row and "is_creator" in gp_row.keys() else 0))
            base["contacted"] = bool(user_row["contacted"])
            base["note"] = user_row["note"] or ""
        elif gp_row is not None:
            if not base.get("avatar_url") and gp_row["avatar_url"]:
                base["avatar_url"] = gp_row["avatar_url"]
            base["bio"] = gp_row["bio"] or ""
            base["contact_in_bio"] = gp_row["contact_in_bio"] or ""
            base["follower_count"] = gp_row["follower_count"]
            base["following_count"] = gp_row["following_count"]
            base["privacy_status"] = gp_row["privacy_status"] or "unverified"
            base["gender"] = (gp_row["gender"] if "gender" in gp_row.keys() else "unknown") or "unknown"
            base["dm_open"] = (gp_row["dm_open"] if "dm_open" in gp_row.keys() else "unknown") or "unknown"
            base["is_creator"] = bool(gp_row["is_creator"] if "is_creator" in gp_row.keys() else 0)
            base["contacted"] = False
            base["note"] = ""
        else:
            base["bio"] = ""
            base["contact_in_bio"] = ""
            base["follower_count"] = None
            base["following_count"] = None
            base["privacy_status"] = "unverified"
            base["gender"] = "unknown"
            base["dm_open"] = "unknown"
            base["is_creator"] = False
            base["contacted"] = False
            base["note"] = ""

        if crm_row is not None:
            base["contacted"] = bool(crm_row["contacted"])
            base["contacted_by"] = crm_row["contacted_by"] or ""
            base["contacted_at"] = crm_row["contacted_at"] or ""
            if crm_row["note"]:
                base["note"] = crm_row["note"]
        else:
            base["contacted_by"] = ""
            base["contacted_at"] = ""

        base["by_idol"] = by_idol
        base["history"] = history
        base["peak_hours"] = peak_hours

        # Tổng hợp từng loại quà user đã tặng (giúp xem rõ user tặng cái gì nhiều nhất)
        total_user_coins = max(1, int(base.get("total_coins") or 0))
        by_gift_rows = self._conn.execute(
            """
            SELECT
                gift_name,
                MAX(COALESCE(gift_icon_url, '')) AS gift_icon_url,
                COUNT(*) AS drops,
                SUM(repeat_count) AS total_qty,
                MAX(unit_coins) AS unit_coins,
                SUM(total_coins) AS total_coins,
                ROUND(SUM(total_coins) * 0.005, 2) AS est_usd,
                MAX(sent_at) AS last_gift_at
            FROM gifts
            WHERE user_id = ?
            GROUP BY gift_name
            ORDER BY total_coins DESC, total_qty DESC
            LIMIT 30
            """,
            (user_id,),
        ).fetchall()
        base["by_gift"] = [
            {
                **dict(r),
                "share_pct": round((int(r["total_coins"] or 0) / total_user_coins) * 100, 1)
                if int(base.get("total_coins") or 0) > 0
                else 0.0,
            }
            for r in by_gift_rows
        ]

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

        # Thống kê trung bình trong vòng 30 ngày gần nhất (1 tháng)
        since_30d = _period_to_since_iso("month")
        daily_30d_rows = self._conn.execute(
            """
            SELECT
                SUBSTR(sent_at, 1, 10) AS day_label,
                COUNT(*) AS drops,
                COALESCE(SUM(repeat_count), 0) AS total_gifts,
                COALESCE(SUM(total_coins), 0) AS total_coins,
                ROUND(COALESCE(SUM(total_coins), 0) * 0.005, 2) AS est_usd
            FROM gifts
            WHERE user_id = ? AND sent_at >= ?
            GROUP BY day_label
            ORDER BY day_label ASC
            """,
            (user_id, since_30d),
        ).fetchall()
        daily_30d = [dict(r) for r in daily_30d_rows]
        coins_30d = sum(int(d["total_coins"] or 0) for d in daily_30d)
        gifts_30d = sum(int(d["total_gifts"] or 0) for d in daily_30d)
        drops_30d = sum(int(d["drops"] or 0) for d in daily_30d)
        active_days_30d = len(daily_30d)
        avg_per_active_day = round(coins_30d / active_days_30d, 1) if active_days_30d > 0 else 0.0
        avg_per_calendar_day = round(coins_30d / 30.0, 1) if coins_30d > 0 else 0.0
        avg_per_week = round(coins_30d / (30.0 / 7.0), 1) if coins_30d > 0 else 0.0
        avg_per_drop = round(coins_30d / drops_30d, 1) if drops_30d > 0 else 0.0
        peak_day = max(daily_30d, key=lambda x: int(x["total_coins"] or 0), default=None)

        base["month_avg"] = {
            "coins_30d": coins_30d,
            "est_usd_30d": round(coins_30d * 0.005, 2),
            "gifts_30d": gifts_30d,
            "drops_30d": drops_30d,
            "active_days_30d": active_days_30d,
            "avg_coins_per_active_day": avg_per_active_day,
            "avg_usd_per_active_day": round(avg_per_active_day * 0.005, 2),
            "avg_coins_per_day_30d": avg_per_calendar_day,
            "avg_usd_per_day_30d": round(avg_per_calendar_day * 0.005, 2),
            "avg_coins_per_week": avg_per_week,
            "avg_usd_per_week": round(avg_per_week * 0.005, 2),
            "avg_coins_per_drop": avg_per_drop,
            "peak_day_coins": int(peak_day["total_coins"] or 0) if peak_day else 0,
            "peak_day_usd": round(int(peak_day["total_coins"] or 0) * 0.005, 2) if peak_day else 0.0,
            "peak_day_date": peak_day["day_label"] if peak_day else "",
            "daily_series": daily_30d,
        }
        distinct_days_row = self._conn.execute(
            "SELECT COUNT(DISTINCT SUBSTR(sent_at, 1, 10)) AS d FROM gifts WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        base["active_days"] = max(
            int(distinct_days_row["d"] or 0) if distinct_days_row else 0,
            active_days_30d,
            1 if int(base.get("total_coins") or 0) > 0 else 0,
        )
        base["ai_insight"] = self.get_whale_ai_insight(user_id)
        return base

    def fetch_potential_leads(
        self,
        *,
        period: str = "month",
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        region_mode: str = "foreign_strict",
        min_level: Optional[int] = None,
        max_level: Optional[int] = None,
        min_coins: int = 0,
        min_idols: int = 0,
        min_days: int = 0,
        max_followers: Optional[int] = None,
        active_within_hours: int = 0,
        has_bio: bool = False,
        min_reply_score: int = 0,
        only_public: bool = False,
        tier: str = "all",
        only_uncontacted: bool = False,
        has_contact: bool = False,
        country: Optional[str] = None,
        gender: Optional[str] = None,
        idol_username: Optional[str] = None,
        exclude_creators: bool = False,
        sort_by: str = "score",
        limit: int = 200,
    ) -> list[dict]:
        """
        Tổng hợp và chấm điểm 'Khách hàng tiềm năng' (0-100 điểm) từ bảng users + gifts + room_supporters
        theo khoảng thời gian tuần / tháng / tùy chọn từ ngày đến ngày.
        """
        clean_idol_filter = (idol_username or "").lstrip("@").strip().lower()
        since_iso, until_iso = _resolve_time_bounds(period=period, date_from=date_from, date_to=date_to)
        gift_clauses: list[str] = []
        gift_params: list = []
        if since_iso:
            gift_clauses.append("sent_at >= ?")
            gift_params.append(since_iso)
        if until_iso:
            gift_clauses.append("sent_at <= ?")
            gift_params.append(until_iso)
        if clean_idol_filter:
            gift_clauses.append("LOWER(idol_username) LIKE ?")
            gift_params.append(f"%{clean_idol_filter}%")
        gift_where = f"WHERE {' AND '.join(gift_clauses)}" if gift_clauses else ""

        # 1. Gom tổng donate theo user_id trong kỳ (tuần / tháng / tùy chọn / all)
        gift_map: dict[str, dict] = {}
        for r in self._conn.execute(
            f"""
            SELECT
                user_id,
                MAX(username) AS username,
                MAX(nickname) AS nickname,
                MAX(profile_url) AS profile_url,
                MAX(COALESCE(avatar_url, '')) AS avatar_url,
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
        sup_clauses: list[str] = []
        sup_params: list = []
        if since_iso:
            sup_clauses.append("updated_at >= ?")
            sup_params.append(since_iso)
        if until_iso:
            sup_clauses.append("updated_at <= ?")
            sup_params.append(until_iso)
        if clean_idol_filter:
            sup_clauses.append("LOWER(idol_username) LIKE ?")
            sup_params.append(f"%{clean_idol_filter}%")
        sup_where = f"WHERE {' AND '.join(sup_clauses)}" if sup_clauses else ""

        sup_map: dict[str, dict] = {}
        for r in self._conn.execute(
            f"""
            SELECT
                user_id,
                MAX(username) AS username,
                MAX(nickname) AS nickname,
                MAX(profile_url) AS profile_url,
                MAX(COALESCE(avatar_url, '')) AS avatar_url,
                MAX(gifter_level) AS gifter_level,
                MAX(nationality_status) AS nationality_status,
                MAX(detected_country) AS detected_country,
                GROUP_CONCAT(DISTINCT idol_username) AS sup_idols,
                MAX(room_score) AS max_room_score,
                MAX(updated_at) AS updated_at
            FROM room_supporters
            {sup_where}
            GROUP BY user_id
            """,
            sup_params,
        ).fetchall():
            sup_map[r["user_id"]] = dict(r)

        # 3. Gom profile từ bảng users + gifter_profiles (không quét thừa gift_breakdowns ở đây!)
        user_map: dict[str, dict] = {}
        for u in self.fetch_users(include_breakdowns=False):
            user_map[u["user_id"]] = u

        gp_map: dict[str, dict] = {}
        for r in self._conn.execute("SELECT * FROM gifter_profiles").fetchall():
            gp_map[r["user_id"]] = dict(r)

        crm_map: dict[str, dict] = {}
        for r in self._conn.execute("SELECT * FROM crm_contacts").fetchall():
            crm_map[r["user_id"]] = dict(r)

        if since_iso or until_iso:
            user_ids_in_range = {
                uid
                for uid, u in user_map.items()
                if _in_time_bounds(u.get("last_seen_at") or "", since_iso, until_iso)
                or _in_time_bounds(u.get("first_seen_at") or "", since_iso, until_iso)
            }
            all_ids = user_ids_in_range | set(gift_map.keys()) | set(sup_map.keys())
        else:
            all_ids = set(user_map.keys()) | set(gift_map.keys()) | set(sup_map.keys())
        leads: list[dict] = []

        for uid in all_ids:
            u = user_map.get(uid)
            gp = gp_map.get(uid)
            g = gift_map.get(uid)
            s = sup_map.get(uid)

            username = (
                (u["username"] if u else "")
                or (gp["username"] if gp else "")
                or (g["username"] if g else "")
                or (s["username"] if s else "")
            )
            if not username:
                continue
            nickname = (
                (u["nickname"] if u else "")
                or (gp["nickname"] if gp else "")
                or (g["nickname"] if g else "")
                or (s["nickname"] if s else "")
            )
            profile_url = (
                (u["profile_url"] if u else "")
                or (g["profile_url"] if g else "")
                or (s["profile_url"] if s else f"https://www.tiktok.com/@{username}")
            )
            avatar_url = (
                (u["avatar_url"] if u else "")
                or (gp["avatar_url"] if gp else "")
                or (g["avatar_url"] if g else "")
                or (s["avatar_url"] if s else "")
            )

            levels = [x for x in (
                u["gifter_level"] if u else None,
                gp.get("gifter_level") if gp else None,
                g["gifter_level"] if g else None,
                s["gifter_level"] if s else None,
            ) if x is not None]
            gifter_level = max(levels) if levels else None

            nat = (
                (u["nationality_status"] if u and u["nationality_status"] != "unknown" else "")
                or (gp["nationality_status"] if gp and gp["nationality_status"] != "unknown" else "")
                or (g["nationality_status"] if g and g["nationality_status"] != "unknown" else "")
                or (s["nationality_status"] if s and s["nationality_status"] != "unknown" else "")
                or "unknown"
            )
            country_val = (
                (u["detected_country"] if u else "")
                or (gp["detected_country"] if gp else "")
                or (g["detected_country"] if g else "")
                or (s["detected_country"] if s else "")
            )
            user_gender = (
                (u.get("gender") if u and u.get("gender") not in (None, "", "unknown") else "")
                or (gp.get("gender") if gp and gp.get("gender") not in (None, "", "unknown") else "")
                or estimate_user_gender(username, nickname, ((u["bio"] if u else "") or (gp["bio"] if gp else "")))
            )
            dm_open = (
                (u.get("dm_open") if u and u.get("dm_open") not in (None, "", "unknown") else "")
                or (gp.get("dm_open") if gp and gp.get("dm_open") not in (None, "", "unknown") else "")
                or "unknown"
            )
            is_creator = bool((u and u.get("is_creator")) or (gp and gp.get("is_creator")))

            mode = (region_mode or "all").strip().lower()
            if mode == "foreign_strict" and nat != "foreign_confirmed":
                continue
            if mode == "exclude_vn" and nat == "vietnamese":
                continue
            if not matches_country_code(country_val, country):
                continue
            g_filter = (gender or "all").strip().lower()
            if g_filter in ("male", "female") and user_gender != g_filter:
                continue
            if g_filter == "not_female" and user_gender == "female":
                continue
            if exclude_creators and is_creator:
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

            crm = crm_map.get(uid)
            contacted = bool(crm["contacted"]) if crm is not None else (bool(u["contacted"]) if u else False)
            contacted_by = (crm["contacted_by"] or "") if crm is not None else ""
            contacted_at = (crm["contacted_at"] or "") if crm is not None else ""
            if only_uncontacted and contacted:
                continue

            contact_in_bio = (
                (u["contact_in_bio"] if u else "")
                or (gp["contact_in_bio"] if gp else "")
                or ""
            )
            if has_contact and not contact_in_bio:
                continue

            privacy_status = (
                (u["privacy_status"] if u and u["privacy_status"] != "unverified" else "")
                or (gp["privacy_status"] if gp and gp["privacy_status"] != "unverified" else "")
                or "unverified"
            )
            if only_public and privacy_status != "public_confirmed":
                continue
            bio = (u["bio"] if u else "") or (gp["bio"] if gp else "") or ""
            if has_bio and not bio.strip():
                continue
            sample_comment = (u["sample_comment"] if u else "") or ""
            note = ((crm["note"] or "") if crm is not None else "") or ((u["note"] if u else "") or "")
            follower_count = (
                u["follower_count"] if u and u["follower_count"] is not None
                else (gp["follower_count"] if gp else None)
            )
            following_count = (
                u["following_count"] if u and u["following_count"] is not None
                else (gp["following_count"] if gp else None)
            )
            if max_followers is not None and max_followers > 0:
                if follower_count is not None and follower_count > max_followers:
                    continue
            seen_count = int(u["seen_count"] or 1) if u else (int(g["drop_events"] or 1) if g else 1)
            active_days = int(g["active_days"] or 0) if g else 0
            if active_days == 0 and u:
                days_set = {
                    str(d)[:10]
                    for d in (u.get("first_seen_at"), u.get("last_seen_at"))
                    if d
                }
                active_days = len(days_set)
            period_gifts = int(g["period_gifts"] or 0) if g else 0

            idols_merged = _merge_csv_tokens(
                _merge_csv_tokens(u["idol_username"] if u else "", g["gift_idols"] if g else ""),
                s["sup_idols"] if s else "",
            )
            if clean_idol_filter:
                idol_tokens_low = [t.strip().lower() for t in idols_merged.split(",") if t.strip()]
                if not any(clean_idol_filter in tok for tok in idol_tokens_low):
                    continue
            idol_count = len([t for t in idols_merged.split(",") if t.strip()])
            if min_idols > 0 and idol_count < min_idols:
                continue
            if min_days > 0 and active_days < min_days:
                continue

            last_active = max(
                [x for x in (
                    u["last_seen_at"] if u else "",
                    g["last_gift_at"] if g else "",
                    s["updated_at"] if s else "",
                ) if x],
                default="",
            )

            hours_since_active: Optional[float] = None
            if last_active:
                try:
                    dt_last = datetime.fromisoformat(last_active)
                    now_dt = datetime.now(dt_last.tzinfo) if dt_last.tzinfo else datetime.now()
                    hours_since_active = max(0.0, (now_dt - dt_last).total_seconds() / 3600.0)
                except Exception:
                    hours_since_active = None

            if active_within_hours > 0:
                if hours_since_active is None or hours_since_active > active_within_hours:
                    continue

            # Chấm điểm Khả năng Nhắn Lại / Dễ Rep (0 - 100%)
            reply_score = 0
            reply_reasons: list[str] = []
            if contact_in_bio:
                reply_score += 30
                reply_reasons.append("Có IG/TG/Email")
            if privacy_status == "public_confirmed":
                reply_score += 15
                reply_reasons.append("TK công khai")
            if follower_count is not None:
                if follower_count <= 2000:
                    reply_score += 22
                    reply_reasons.append("Inbox vắng (<2K flw)")
                elif follower_count <= 5000:
                    reply_score += 18
                    reply_reasons.append("Khách thật (<5K flw)")
                elif follower_count <= 15000:
                    reply_score += 10
                elif follower_count > 50000:
                    reply_score -= 12
            if hours_since_active is not None:
                if hours_since_active <= 1.0:
                    reply_score += 20
                    reply_reasons.append("Vừa online (<1h)")
                elif hours_since_active <= 6.0:
                    reply_score += 15
                    reply_reasons.append("Online gần đây")
                elif hours_since_active <= 24.0:
                    reply_score += 10
                    reply_reasons.append("Online hôm nay")
                elif hours_since_active <= 72.0:
                    reply_score += 5
            if sample_comment or len(bio.strip()) >= 10:
                reply_score += 10
                reply_reasons.append("Có Bio/Chat")
            if (
                following_count is not None
                and following_count >= 50
                and (follower_count is None or following_count >= follower_count * 0.6)
            ):
                reply_score += 8
                reply_reasons.append("Hay follow lại")
            if dm_open == "open":
                reply_score += 10
                reply_reasons.append("Mở chat lạ")
            elif dm_open == "restricted":
                reply_score -= 25
                reply_reasons.append("Hạn chế DM")
            if is_creator:
                reply_score -= 10
                reply_reasons.append("Streamer/Shop")
            reply_score = max(0, min(100, reply_score))

            if min_reply_score > 0 and reply_score < min_reply_score:
                continue

            # Chấm điểm Khách hàng tiềm năng (0 - 100 điểm) — ưu tiên khách xuất hiện & chi tiền qua nhiều phiên live
            score = 0
            reasons: list[str] = []

            if gifter_level is not None:
                if 25 <= gifter_level <= 27:
                    score += 28
                    reasons.append(f"Lv.{gifter_level} cao")
                elif 21 <= gifter_level <= 24:
                    score += 22
                    reasons.append(f"Lv.{gifter_level}")
                elif gifter_level > 27:
                    score += 30
                    reasons.append(f"VIP Lv.{gifter_level}")
                elif gifter_level >= 15:
                    score += 10

            if effective_coins >= 2000:
                score += 32
                reasons.append(f"Đập mạnh {effective_coins:,} xu")
            elif effective_coins >= 500:
                score += 24
                reasons.append(f"Đập {effective_coins:,} xu")
            elif effective_coins >= 100:
                score += 15
                reasons.append(f"Đập {effective_coins:,} xu")
            elif effective_coins > 0:
                score += 7

            if idol_count >= 3:
                score += 14
                reasons.append(f"Đi {idol_count} phòng live")
            elif idol_count == 2:
                score += 8
                reasons.append("Đi 2 phòng live")

            if active_days >= 3:
                score += 12
                reasons.append(f"Đều {active_days} ngày")
            elif active_days == 2:
                score += 7
                reasons.append("Hoạt động 2 ngày")

            if privacy_status == "public_confirmed":
                score += 10
                reasons.append("TK công khai")
            if contact_in_bio:
                score += 14
                reasons.append("Có liên hệ Bio")
            if seen_count >= 3:
                score += 5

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
                    "avatar_url": avatar_url,
                    "gifter_level": gifter_level,
                    "lead_score": score,
                    "lead_tier": lead_tier,
                    "tier_label": tier_label,
                    "lead_reasons": " · ".join(reasons),
                    "reply_score": reply_score,
                    "reply_reasons": " · ".join(reply_reasons),
                    "period_coins": period_coins,
                    "room_score": room_score,
                    "effective_coins": effective_coins,
                    "est_usd": round(effective_coins * 0.005, 2),
                    "whale_spend_usd": round(effective_coins * 0.0106, 2),
                    "period_gifts": period_gifts,
                    "active_days": active_days,
                    "nationality_status": nat,
                    "detected_country": country_val,
                    "gender": user_gender,
                    "dm_open": dm_open,
                    "is_creator": is_creator,
                    "privacy_status": privacy_status,
                    "follower_count": follower_count,
                    "contact_in_bio": contact_in_bio,
                    "bio": bio,
                    "contacted": contacted,
                    "contacted_by": contacted_by,
                    "contacted_at": contacted_at,
                    "note": note,
                    "idols": idols_merged,
                    "idol_count": idol_count,
                    "seen_count": seen_count,
                    "last_active": last_active,
                }
            )

        sb = (sort_by or "score").strip().lower()
        if sb == "reply":
            leads.sort(
                key=lambda x: (x["reply_score"], x["lead_score"], x["last_active"]),
                reverse=True,
            )
        elif sb == "newest":
            leads.sort(
                key=lambda x: (x["last_active"], x["lead_score"], x["effective_coins"]),
                reverse=True,
            )
        elif sb == "coins":
            leads.sort(
                key=lambda x: (x["effective_coins"], x["lead_score"], x["last_active"]),
                reverse=True,
            )
        else:
            leads.sort(
                key=lambda x: (x["lead_score"], x["effective_coins"], x["gifter_level"] or 0, x["last_active"]),
                reverse=True,
            )
        top_leads = leads[: max(1, min(limit, 500))]
        breakdowns = self._fetch_gift_breakdowns(
            [item["user_id"] for item in top_leads if item["period_coins"] > 0 or item["period_gifts"] > 0],
            since_iso=since_iso,
            until_iso=until_iso,
            idol_username=clean_idol_filter or None,
        )
        for item in top_leads:
            bd = breakdowns.get(item["user_id"])
            item["biggest_gift"] = bd["biggest_gift"] if bd else ""
            item["gifts_summary"] = bd["gifts_summary"] if bd else ""
            item["gifts_breakdown"] = bd["gifts_breakdown"] if bd else []
        return top_leads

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
            gift_agg = self._conn.execute(
                "SELECT COALESCE(SUM(repeat_count), 0) AS gc, COALESCE(SUM(total_coins), 0) AS tc FROM gifts WHERE user_id = ?",
                (profile.user_id,),
            ).fetchone()
            init_gifts = max(int(profile.gift_count or 0), int(gift_agg["gc"] or 0))
            init_coins = max(int(profile.total_coins or 0), int(gift_agg["tc"] or 0))
            profile.gift_count = init_gifts
            profile.total_coins = init_coins
            if profile.gender == "unknown":
                profile.gender = estimate_user_gender(profile.username, profile.nickname, profile.bio)
            self._conn.execute(
                """
                INSERT INTO users (
                    user_id, username, nickname, sec_uid, profile_url,
                    gifter_level, fan_club_level, level_source,
                    nationality_status, nationality_reason, detected_country,
                    detected_language, sample_comment,
                    bio, contact_in_bio, contacted, note, gift_count, total_coins, avatar_url,
                    follower_count, following_count, heart_count, video_count,
                    verified, is_private, privacy_status, is_moderator, is_top_gifter,
                    gender, dm_open, is_creator, account_region, bio_link,
                    idol_username, event_type, first_seen_at, last_seen_at, seen_count
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                    init_gifts,
                    init_coins,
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
                    profile.gender,
                    profile.dm_open,
                    int(profile.is_creator),
                    profile.account_region,
                    profile.bio_link,
                    profile.idol_username,
                    profile.event_type,
                    profile.first_seen_at,
                    profile.last_seen_at,
                    profile.seen_count,
                ),
            )
            self._backpropagate_user_meta(
                profile.user_id,
                profile.nationality_status,
                profile.detected_country,
                profile.gifter_level,
                profile.avatar_url,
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
        merged_acc_region = profile.account_region or (row["account_region"] if "account_region" in row.keys() else "")
        merged_bio_link = profile.bio_link or (row["bio_link"] if "bio_link" in row.keys() else "")

        # Đánh giá lại quốc tịch trên dữ liệu đã gộp đầy đủ nhất
        reassessed = classify_user_nationality(
            username=merged_username,
            nickname=merged_nickname,
            bio=merged_bio,
            comment=merged_comment,
            comment_language=merged_lang,
            avatar_url=merged_avatar,
            account_region=merged_acc_region,
        )
        existing_gender = row["gender"] if "gender" in row.keys() else "unknown"
        merged_gender = (
            profile.gender
            if profile.gender != "unknown"
            else (existing_gender if existing_gender and existing_gender != "unknown" else estimate_user_gender(merged_username, merged_nickname, merged_bio))
        )
        existing_dm = row["dm_open"] if "dm_open" in row.keys() else "unknown"
        merged_dm = profile.dm_open if profile.dm_open != "unknown" else (existing_dm or "unknown")
        merged_creator = bool(profile.is_creator or (row["is_creator"] if "is_creator" in row.keys() else 0))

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
            gender=merged_gender,
            dm_open=merged_dm,
            is_creator=merged_creator,
            account_region=merged_acc_region,
            bio_link=merged_bio_link,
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
                gender = ?, dm_open = ?, is_creator = ?, account_region = ?, bio_link = ?,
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
                merged.gender,
                merged.dm_open,
                int(merged.is_creator),
                merged.account_region,
                merged.bio_link,
                merged.idol_username,
                merged.event_type,
                merged.last_seen_at,
                merged.seen_count,
                merged.user_id,
            ),
        )
        self._backpropagate_user_meta(
            merged.user_id,
            merged.nationality_status,
            merged.detected_country,
            merged.gifter_level,
            merged.avatar_url,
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
        period: str = "all",
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
        search: Optional[str] = None,
        country: Optional[str] = None,
        gender: Optional[str] = None,
        min_coins: int = 0,
        sort_by: str = "level",
        limit: Optional[int] = None,
        offset: int = 0,
        include_breakdowns: bool = True,
    ) -> list[dict]:
        clauses: list[str] = []
        params: list = []

        if min_level is not None:
            clauses.append("u.gifter_level >= ?")
            params.append(min_level)
        if max_level is not None:
            clauses.append("u.gifter_level <= ?")
            params.append(max_level)
        if min_coins > 0:
            clauses.append("COALESCE(u.total_coins, 0) >= ?")
            params.append(int(min_coins))
        if idol_username:
            cleaned = idol_username.lstrip("@").strip().lower()
            if cleaned:
                clauses.append(
                    "(LOWER(u.idol_username) LIKE ? OR EXISTS ("
                    "SELECT 1 FROM gifts gf WHERE gf.user_id = u.user_id AND LOWER(gf.idol_username) LIKE ?"
                    ") OR EXISTS ("
                    "SELECT 1 FROM room_supporters rs WHERE rs.user_id = u.user_id AND LOWER(rs.idol_username) LIKE ?"
                    "))"
                )
                params.extend([f"%{cleaned}%", f"%{cleaned}%", f"%{cleaned}%"])
        if verified_public_only:
            clauses.append("u.privacy_status = 'public_confirmed'")
            clauses.append("COALESCE(u.is_private, 0) = 0")
        elif public_only:
            clauses.append("COALESCE(u.is_private, 0) = 0")
        if contacted is not None:
            clauses.append("COALESCE(c.contacted, u.contacted, 0) = ?")
            params.append(int(bool(contacted)))
        if has_contact:
            clauses.append("COALESCE(u.contact_in_bio, '') != ''")
        since_iso, until_iso = _resolve_time_bounds(period=period, date_from=date_from, date_to=date_to)
        if since_iso and until_iso:
            clauses.append("((u.first_seen_at >= ? AND u.first_seen_at <= ?) OR (u.last_seen_at >= ? AND u.last_seen_at <= ?))")
            params.extend([since_iso, until_iso, since_iso, until_iso])
        elif since_iso:
            clauses.append("(u.last_seen_at >= ? OR u.first_seen_at >= ?)")
            params.extend([since_iso, since_iso])
        elif until_iso:
            clauses.append("(u.first_seen_at <= ? OR u.last_seen_at <= ?)")
            params.extend([until_iso, until_iso])
        if date_prefix and not since_iso and not until_iso:
            clauses.append("(u.first_seen_at LIKE ? OR u.last_seen_at LIKE ?)")
            params.extend([f"{date_prefix.strip()}%", f"{date_prefix.strip()}%"])
        if search:
            q = f"%{search.strip().lower()}%"
            clauses.append(
                "(LOWER(u.username) LIKE ? OR LOWER(u.nickname) LIKE ? OR LOWER(u.bio) LIKE ? "
                "OR LOWER(u.contact_in_bio) LIKE ? OR LOWER(u.idol_username) LIKE ? "
                "OR LOWER(COALESCE(c.note, u.note, '')) LIKE ?)"
            )
            params.extend([q, q, q, q, q, q])

        mode = (region_mode or "all").strip().lower()
        if mode == "exclude_vn":
            clauses.append("u.nationality_status != 'vietnamese'")
        elif mode == "foreign_strict":
            clauses.append("u.nationality_status = 'foreign_confirmed'")

        cc_sql, cc_params = _build_country_sql_clause("u.detected_country", country)
        if cc_sql:
            clauses.append(cc_sql)
            params.extend(cc_params)

        g_filter = (gender or "all").strip().lower()
        if g_filter in ("male", "female"):
            clauses.append("COALESCE(u.gender, 'unknown') = ?")
            params.append(g_filter)
        elif g_filter == "not_female":
            clauses.append("COALESCE(u.gender, 'unknown') != 'female'")

        where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        sb = (sort_by or "level").strip().lower()
        if sb == "newest":
            order_sql = "u.last_seen_at DESC, u.first_seen_at DESC, u.gifter_level DESC"
        elif sb == "coins":
            order_sql = "COALESCE(u.total_coins, 0) DESC, u.gifter_level DESC, u.last_seen_at DESC"
        elif sb == "followers":
            order_sql = "COALESCE(u.follower_count, 0) DESC, u.gifter_level DESC"
        else:
            order_sql = "u.gifter_level DESC, u.last_seen_at DESC, u.follower_count DESC"

        limit_sql = ""
        if limit is not None and limit > 0:
            limit_sql = "LIMIT ? OFFSET ?"
            params.extend([int(limit), max(0, int(offset))])

        query = f"""
            SELECT
                u.*,
                COALESCE(c.contacted, u.contacted, 0) AS crm_contacted,
                COALESCE(c.contacted_by, '') AS contacted_by,
                COALESCE(c.contacted_at, '') AS contacted_at,
                COALESCE(NULLIF(c.note, ''), u.note, '') AS crm_note
            FROM users u
            LEFT JOIN crm_contacts c ON c.user_id = u.user_id
            {where_sql}
            ORDER BY {order_sql}
            {limit_sql}
        """
        rows = self._conn.execute(query, params).fetchall()
        result: list[dict] = []
        for row in rows:
            item = dict(row)
            item["verified"] = bool(item["verified"])
            item["is_private"] = bool(item.get("is_private", 0))
            item["privacy_status"] = item.get("privacy_status") or "unverified"
            item["contact_in_bio"] = item.get("contact_in_bio") or ""
            item["contacted"] = bool(item.pop("crm_contacted", item.get("contacted", 0)))
            item["contacted_by"] = item.get("contacted_by") or ""
            item["contacted_at"] = item.get("contacted_at") or ""
            item["note"] = item.pop("crm_note", item.get("note") or "") or ""
            item["gift_count"] = int(item.get("gift_count") or 0)
            item["total_coins"] = int(item.get("total_coins") or 0)
            item["est_usd"] = round(item["total_coins"] * 0.005, 2)
            item["whale_spend_usd"] = round(item["total_coins"] * 0.0106, 2)
            item["is_moderator"] = bool(item["is_moderator"])
            item["is_top_gifter"] = bool(item["is_top_gifter"])
            item["is_creator"] = bool(item.get("is_creator", 0))
            item["gender"] = item.get("gender") or "unknown"
            item["dm_open"] = item.get("dm_open") or "unknown"
            item["gifts_summary"] = ""
            item["biggest_gift"] = ""
            item["gifts_breakdown"] = []
            result.append(item)
        if include_breakdowns:
            gifted_ids = [item["user_id"] for item in result if item["total_coins"] > 0 or item["gift_count"] > 0]
            if gifted_ids:
                breakdowns = self._fetch_gift_breakdowns(gifted_ids)
                for item in result:
                    bd = breakdowns.get(item["user_id"])
                    if bd:
                        item["gifts_summary"] = bd["gifts_summary"]
                        item["biggest_gift"] = bd["biggest_gift"]
                        item["gifts_breakdown"] = bd["gifts_breakdown"]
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
        rows: Optional[list[dict]] = None,
    ) -> int:
        if rows is None:
            rows = self.fetch_users(
                min_level=min_level,
                max_level=max_level,
                idol_username=idol_username,
                region_mode=region_mode,
                public_only=public_only,
                verified_public_only=verified_public_only,
                include_breakdowns=False,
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
        rows: Optional[list[dict]] = None,
    ) -> int:
        if rows is None:
            rows = self.fetch_users(
                min_level=min_level,
                max_level=max_level,
                idol_username=idol_username,
                region_mode=region_mode,
                public_only=public_only,
                verified_public_only=verified_public_only,
                include_breakdowns=False,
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
        rows: Optional[list[dict]] = None,
    ) -> int:
        if rows is None:
            rows = self.fetch_users(
                min_level=min_level,
                max_level=max_level,
                idol_username=idol_username,
                region_mode=region_mode,
                public_only=public_only,
                verified_public_only=verified_public_only,
                include_breakdowns=False,
            )
        out_path = Path(path)
        out_path.parent.mkdir(parents=True, exist_ok=True)

        wb = Workbook()
        ws = wb.active
        ws.title = "TikTok Users"

        header_font = Font(bold=True, color="FFFFFF")
        header_fill = PatternFill(start_color="1F4E78", end_color="1F4E78", fill_type="solid")

        ws.append(EXPORT_COLUMNS)
        max_lens = [len(col) for col in EXPORT_COLUMNS]
        for col_idx in range(1, len(EXPORT_COLUMNS) + 1):
            cell = ws.cell(row=1, column=col_idx)
            cell.font = header_font
            cell.fill = header_fill

        url_col_idx = EXPORT_COLUMNS.index("profile_url") + 1
        link_font = Font(color="0563C1", underline="single")

        for row_idx, item in enumerate(rows, start=2):
            vals = [item.get(col, "") for col in EXPORT_COLUMNS]
            ws.append(vals)
            for c_i, v in enumerate(vals):
                v_len = len(str(v or ""))
                if v_len > max_lens[c_i]:
                    max_lens[c_i] = v_len
            url_val = item.get("profile_url")
            if url_val:
                link_cell = ws.cell(row=row_idx, column=url_col_idx)
                link_cell.hyperlink = str(url_val)
                link_cell.font = link_font

        ws.freeze_panes = "A2"
        ws.auto_filter.ref = ws.dimensions

        for col_idx, m_len in enumerate(max_lens, start=1):
            col_letter = ws.cell(row=1, column=col_idx).column_letter
            ws.column_dimensions[col_letter].width = min(max(m_len + 3, 12), 45)

        try:
            wb.save(out_path)
        except PermissionError:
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
        rows: Optional[list[dict]] = None,
    ) -> int:
        if rows is None:
            rows = self.fetch_users(
                min_level=min_level,
                max_level=max_level,
                idol_username=idol_username,
                region_mode=region_mode,
                public_only=public_only,
                verified_public_only=verified_public_only,
                include_breakdowns=False,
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

        # Chỉ quét SQLite ĐÚNG 1 LẦN duy nhất cho cả 4 định dạng xuất!
        shared_rows = self.fetch_users(
            min_level=min_level,
            max_level=max_level,
            idol_username=idol_username,
            region_mode=region_mode,
            public_only=public_only,
            verified_public_only=verified_public_only,
            include_breakdowns=False,
        )
        self.export_csv(csv_path, rows=shared_rows)
        self.export_json(json_path, rows=shared_rows)
        self.export_excel(xlsx_path, rows=shared_rows)
        self.export_markdown(md_path, rows=shared_rows)

        return {"csv": csv_path, "json": json_path, "xlsx": xlsx_path, "md": md_path}
