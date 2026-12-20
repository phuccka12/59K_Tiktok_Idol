from __future__ import annotations

import hashlib
import hmac
import re
import secrets
import sqlite3
import threading
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Optional

_AUTH_SCHEMA_LOCK = threading.Lock()
_INITIALIZED_AUTH_DBS: set[str] = set()

VALID_ROLES = ("admin", "operator", "viewer")
VALID_STATUSES = ("active", "pending", "disabled")
_USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9._-]{2,31}$")
_PBKDF2_ITERS = 260_000
_SESSION_DAYS = 7

# Chống dò mật khẩu (brute-force): tối đa 5 lần sai / 10 phút cho mỗi (username, ip)
_MAX_LOGIN_FAILS = 5
_LOCK_WINDOW_SEC = 600
_FAILED_LOGINS: dict[tuple[str, str], list[float]] = {}


def clear_login_rate_limits() -> None:
    """Dùng trong unit test để reset bộ đếm chống brute-force."""
    _FAILED_LOGINS.clear()


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _utc_iso(dt: Optional[datetime] = None) -> str:
    return (dt or _utc_now()).replace(microsecond=0).isoformat()


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, _PBKDF2_ITERS)
    return f"pbkdf2_sha256${_PBKDF2_ITERS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iter_s, salt_hex, hash_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iters = int(iter_s)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iters)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def normalize_username(raw: str) -> str:
    return (raw or "").strip().lower()


def validate_username(raw: str) -> str:
    u = normalize_username(raw)
    if not _USERNAME_RE.match(u):
        raise ValueError(
            "Tên đăng nhập phải dài 3–32 ký tự, chỉ gồm chữ thường a-z, số 0-9, dấu chấm (.), gạch dưới (_) hoặc gạch ngang (-)."
        )
    return u


def validate_password(password: str) -> str:
    if not password or len(password) < 6:
        raise ValueError("Mật khẩu phải có ít nhất 6 ký tự.")
    if len(password) > 128:
        raise ValueError("Mật khẩu tối đa 128 ký tự.")
    return password


def _is_expired(expires_at: str) -> bool:
    if not expires_at:
        return False
    try:
        txt = expires_at.strip()
        if len(txt) == 10:
            dt = datetime.fromisoformat(txt + "T23:59:59+00:00")
        else:
            dt = datetime.fromisoformat(txt)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
        return _utc_now() > dt
    except Exception:
        return False


def _row_to_public_account(row: sqlite3.Row, active_sessions: int = 0) -> dict:
    keys = row.keys()
    max_sess = int(row["max_sessions"]) if "max_sessions" in keys and row["max_sessions"] else 1
    return {
        "id": row["id"],
        "username": row["username"],
        "display_name": row["display_name"],
        "role": row["role"],
        "status": row["status"],
        "note": row["note"] or "",
        "created_at": row["created_at"] or "",
        "last_login_at": row["last_login_at"] or "",
        "expires_at": row["expires_at"] or "",
        "is_expired": _is_expired(row["expires_at"] or ""),
        "max_sessions": max_sess,
        "active_sessions": active_sessions,
    }


class AuthError(Exception):
    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class AuthStorage:
    """
    Quản lý tài khoản do Admin kiểm soát chặt chẽ:
      - Mặc định TẮT tự đăng ký (chỉ Admin mới tạo & cấp tài khoản)
      - Tùy chọn bật chế độ gửi yêu cầu đăng ký chờ Admin duyệt
      - Giới hạn số thiết bị đăng nhập đồng thời (mặc định 1 máy/tài khoản, chống share nick)
      - Chống brute-force mật khẩu & lưu Nhật ký Đăng nhập / Bảo mật (auth_logs)
    """

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._conn = sqlite3.connect(
            str(db_path),
            check_same_thread=False,
            timeout=5.0,
            isolation_level=None,
        )
        self._conn.row_factory = sqlite3.Row
        self._conn.execute("PRAGMA journal_mode=WAL")
        self._conn.execute("PRAGMA synchronous=NORMAL")
        self._conn.execute("PRAGMA busy_timeout=3000")
        self._conn.execute("PRAGMA foreign_keys=ON")
        resolved_key = str(self.db_path.resolve())
        if resolved_key not in _INITIALIZED_AUTH_DBS:
            with _AUTH_SCHEMA_LOCK:
                if resolved_key not in _INITIALIZED_AUTH_DBS:
                    self._init_schema()
                    _INITIALIZED_AUTH_DBS.add(resolved_key)

    def _init_schema(self) -> None:
        self._conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS accounts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT UNIQUE NOT NULL,
                display_name TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                role TEXT NOT NULL DEFAULT 'viewer',
                status TEXT NOT NULL DEFAULT 'pending',
                note TEXT DEFAULT '',
                created_at TEXT NOT NULL,
                last_login_at TEXT DEFAULT '',
                expires_at TEXT DEFAULT '',
                max_sessions INTEGER NOT NULL DEFAULT 1
            );

            CREATE TABLE IF NOT EXISTS sessions (
                token_hash TEXT PRIMARY KEY,
                account_id INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                ip_address TEXT DEFAULT '',
                user_agent TEXT DEFAULT '',
                FOREIGN KEY (account_id) REFERENCES accounts(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS auth_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS auth_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                created_at TEXT NOT NULL,
                event_type TEXT NOT NULL,
                actor TEXT DEFAULT '',
                target TEXT DEFAULT '',
                ip_address TEXT DEFAULT '',
                detail TEXT DEFAULT ''
            );

            CREATE INDEX IF NOT EXISTS idx_accounts_status ON accounts(status);
            CREATE INDEX IF NOT EXISTS idx_sessions_account ON sessions(account_id);
            CREATE INDEX IF NOT EXISTS idx_auth_logs_created ON auth_logs(created_at DESC);
            """
        )

        # Tự nâng cấp cột cho auth.db cũ nếu có
        acc_cols = {r["name"] for r in self._conn.execute("PRAGMA table_info(accounts)").fetchall()}
        if "max_sessions" not in acc_cols:
            self._conn.execute("ALTER TABLE accounts ADD COLUMN max_sessions INTEGER NOT NULL DEFAULT 1")

        sess_cols = {r["name"] for r in self._conn.execute("PRAGMA table_info(sessions)").fetchall()}
        if "ip_address" not in sess_cols:
            self._conn.execute("ALTER TABLE sessions ADD COLUMN ip_address TEXT DEFAULT ''")
        if "user_agent" not in sess_cols:
            self._conn.execute("ALTER TABLE sessions ADD COLUMN user_agent TEXT DEFAULT ''")

        # Mặc định TẮT tự đăng ký: chỉ Admin mới cấp tài khoản
        self._conn.execute(
            "INSERT OR IGNORE INTO auth_settings (key, value) VALUES ('allow_self_register', '0')"
        )
        self._conn.commit()

    def close(self) -> None:
        self._conn.close()

    # ---- Settings & Audit Logs ----
    def get_setting(self, key: str, default: str = "") -> str:
        row = self._conn.execute("SELECT value FROM auth_settings WHERE key = ?", (key,)).fetchone()
        return str(row["value"]) if row else default

    def set_setting(self, key: str, value: str) -> None:
        self._conn.execute(
            "INSERT INTO auth_settings (key, value) VALUES (?, ?) "
            "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            (key, value),
        )
        self._conn.commit()

    def is_self_register_allowed(self) -> bool:
        return self.get_setting("allow_self_register", "0") == "1"

    def set_self_register_allowed(self, allowed: bool, actor: str = "admin", ip_address: str = "") -> bool:
        self.set_setting("allow_self_register", "1" if allowed else "0")
        self.log_event(
            event_type="setting_change",
            actor=actor,
            target="allow_self_register",
            ip_address=ip_address,
            detail="Bật cho phép gửi yêu cầu đăng ký (chờ duyệt)" if allowed else "Tắt tự đăng ký (chỉ Admin cấp trực tiếp)",
        )
        return allowed

    def log_event(
        self,
        event_type: str,
        actor: str = "",
        target: str = "",
        ip_address: str = "",
        detail: str = "",
    ) -> None:
        self._conn.execute(
            """
            INSERT INTO auth_logs (created_at, event_type, actor, target, ip_address, detail)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (_utc_iso(), event_type, actor[:64], target[:64], ip_address[:64], detail[:300]),
        )
        self._conn.commit()

    def fetch_auth_logs(self, limit: int = 100) -> list[dict]:
        rows = self._conn.execute(
            "SELECT * FROM auth_logs ORDER BY id DESC LIMIT ?",
            (max(1, min(limit, 300)),),
        ).fetchall()
        return [dict(r) for r in rows]

    # ---- Admin Bootstrap ----
    def has_any_admin(self) -> bool:
        row = self._conn.execute(
            "SELECT 1 FROM accounts WHERE role = 'admin' AND status = 'active' LIMIT 1"
        ).fetchone()
        return row is not None

    def ensure_default_admin(self, username: str, password: str, display_name: str = "Quản trị viên (Admin)") -> bool:
        if self.has_any_admin():
            return False
        u = validate_username(username)
        validate_password(password)
        existing = self._conn.execute("SELECT id FROM accounts WHERE username = ?", (u,)).fetchone()
        pw_hash = hash_password(password)
        now = _utc_iso()
        if existing:
            self._conn.execute(
                "UPDATE accounts SET password_hash = ?, role = 'admin', status = 'active', display_name = ?, max_sessions = 5 WHERE id = ?",
                (pw_hash, display_name, existing["id"]),
            )
        else:
            self._conn.execute(
                """
                INSERT INTO accounts (username, display_name, password_hash, role, status, note, created_at, max_sessions)
                VALUES (?, ?, ?, 'admin', 'active', 'Tài khoản quản trị mặc định', ?, 5)
                """,
                (u, display_name, pw_hash, now),
            )
        self._conn.commit()
        return True

    # ---- Registration (Only when Admin enables it) ----
    def register_user(
        self,
        username: str,
        display_name: str,
        password: str,
        note: str = "",
        ip_address: str = "",
    ) -> dict:
        if not self.is_self_register_allowed():
            self.log_event(
                "register_blocked",
                actor=normalize_username(username),
                ip_address=ip_address,
                detail="Chặn tự đăng ký vì đang bật chế độ chỉ Admin cấp tài khoản",
            )
            raise AuthError(
                "Hệ thống hiện CHỈ cấp tài khoản trực tiếp từ Admin. Vui lòng liên hệ Admin để được cấp tài khoản!",
                403,
            )

        try:
            u = validate_username(username)
            validate_password(password)
        except ValueError as exc:
            raise AuthError(str(exc), 400)

        disp = (display_name or u).strip()[:60] or u
        clean_note = (note or "").strip()[:240]
        exists = self._conn.execute("SELECT id FROM accounts WHERE username = ?", (u,)).fetchone()
        if exists:
            raise AuthError(f"Tên đăng nhập '{u}' đã tồn tại. Vui lòng chọn tên khác.", 409)

        now = _utc_iso()
        cur = self._conn.execute(
            """
            INSERT INTO accounts (username, display_name, password_hash, role, status, note, created_at, max_sessions)
            VALUES (?, ?, ?, 'viewer', 'pending', ?, ?, 1)
            """,
            (u, disp, hash_password(password), clean_note, now),
        )
        self._conn.commit()
        self.log_event(
            "register_pending",
            actor=u,
            target=u,
            ip_address=ip_address,
            detail=f"Gửi yêu cầu đăng ký chờ Admin duyệt ({clean_note or 'không ghi chú'})",
        )
        row = self._conn.execute("SELECT * FROM accounts WHERE id = ?", (cur.lastrowid,)).fetchone()
        return _row_to_public_account(row, 0)

    # ---- Admin Direct Account Provisioning ----
    def admin_create_user(
        self,
        username: str,
        display_name: str,
        password: str,
        role: str = "viewer",
        status: str = "active",
        note: str = "",
        expires_at: str = "",
        max_sessions: int = 1,
        actor: str = "admin",
        ip_address: str = "",
    ) -> dict:
        try:
            u = validate_username(username)
            validate_password(password)
        except ValueError as exc:
            raise AuthError(str(exc), 400)

        if role not in VALID_ROLES:
            raise AuthError(f"Quyền không hợp lệ (chỉ nhận {', '.join(VALID_ROLES)}).", 400)
        if status not in VALID_STATUSES:
            raise AuthError(f"Trạng thái không hợp lệ (chỉ nhận {', '.join(VALID_STATUSES)}).", 400)

        exists = self._conn.execute("SELECT id FROM accounts WHERE username = ?", (u,)).fetchone()
        if exists:
            raise AuthError(f"Tên đăng nhập '{u}' đã tồn tại.", 409)

        disp = (display_name or u).strip()[:60] or u
        ms = max(1, min(int(max_sessions or 1), 10))
        now = _utc_iso()
        cur = self._conn.execute(
            """
            INSERT INTO accounts (username, display_name, password_hash, role, status, note, created_at, expires_at, max_sessions)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (u, disp, hash_password(password), role, status, (note or "").strip()[:240], now, (expires_at or "").strip(), ms),
        )
        self._conn.commit()
        self.log_event(
            "admin_create",
            actor=actor,
            target=u,
            ip_address=ip_address,
            detail=f"Cấp tài khoản mới (quyền={role}, tối đa {ms} thiết bị, hạn={expires_at or 'không giới hạn'})",
        )
        row = self._conn.execute("SELECT * FROM accounts WHERE id = ?", (cur.lastrowid,)).fetchone()
        return _row_to_public_account(row, 0)

    # ---- Login & Brute-Force Guard ----
    def _check_rate_limit(self, username: str, ip_address: str) -> None:
        key = (username, ip_address or "local")
        now_ts = time.monotonic()
        recent = [ts for ts in _FAILED_LOGINS.get(key, []) if now_ts - ts < _LOCK_WINDOW_SEC]
        if recent:
            _FAILED_LOGINS[key] = recent
        else:
            _FAILED_LOGINS.pop(key, None)
        if len(recent) >= _MAX_LOGIN_FAILS:
            remain_min = max(1, int((_LOCK_WINDOW_SEC - (now_ts - recent[0])) / 60) + 1)
            raise AuthError(
                f"Tài khoản tạm khóa đăng nhập do sai mật khẩu quá {_MAX_LOGIN_FAILS} lần. Thử lại sau ~{remain_min} phút.",
                429,
            )

    def _record_login_fail(self, username: str, ip_address: str) -> None:
        key = (username, ip_address or "local")
        now_ts = time.monotonic()
        recent = [ts for ts in _FAILED_LOGINS.get(key, []) if now_ts - ts < _LOCK_WINDOW_SEC]
        recent.append(now_ts)
        _FAILED_LOGINS[key] = recent

    def _clear_login_fail(self, username: str, ip_address: str) -> None:
        _FAILED_LOGINS.pop((username, ip_address or "local"), None)

    def authenticate(
        self,
        username: str,
        password: str,
        ip_address: str = "",
        user_agent: str = "",
    ) -> tuple[str, dict]:
        u = normalize_username(username)
        self._check_rate_limit(u, ip_address)

        row = self._conn.execute("SELECT * FROM accounts WHERE username = ?", (u,)).fetchone()
        if row is None or not verify_password(password or "", row["password_hash"]):
            self._record_login_fail(u, ip_address)
            self.log_event("login_fail", actor=u, target=u, ip_address=ip_address, detail="Sai tên đăng nhập hoặc mật khẩu")
            raise AuthError("Sai tên đăng nhập hoặc mật khẩu.", 401)

        if row["status"] == "pending":
            self.log_event("login_blocked", actor=u, target=u, ip_address=ip_address, detail="Đang chờ Admin duyệt")
            raise AuthError("Tài khoản của bạn đang chờ Admin phê duyệt. Vui lòng liên hệ Admin!", 403)
        if row["status"] != "active":
            self.log_event("login_blocked", actor=u, target=u, ip_address=ip_address, detail="Tài khoản đã bị khóa")
            raise AuthError("Tài khoản đã bị Admin tạm khóa.", 403)
        if _is_expired(row["expires_at"] or ""):
            self.log_event("login_blocked", actor=u, target=u, ip_address=ip_address, detail="Tài khoản hết hạn")
            raise AuthError("Tài khoản đã hết hạn sử dụng. Vui lòng liên hệ Admin để gia hạn.", 403)

        self._clear_login_fail(u, ip_address)

        # Dọn phiên hết hạn & áp dụng giới hạn thiết bị (max_sessions) -> đá phiên cũ nhất nếu vượt quá
        now = _utc_now()
        now_iso = _utc_iso(now)
        self._conn.execute(
            "DELETE FROM sessions WHERE account_id = ? AND expires_at < ?",
            (row["id"], now_iso),
        )
        max_sess = max(1, int(row["max_sessions"] or 1))
        existing_sessions = self._conn.execute(
            "SELECT token_hash FROM sessions WHERE account_id = ? ORDER BY created_at ASC",
            (row["id"],),
        ).fetchall()
        overflow = len(existing_sessions) - (max_sess - 1)
        if overflow > 0:
            for old_s in existing_sessions[:overflow]:
                self._conn.execute("DELETE FROM sessions WHERE token_hash = ?", (old_s["token_hash"],))

        raw_token = secrets.token_urlsafe(32)
        exp = now + timedelta(days=_SESSION_DAYS)
        self._conn.execute(
            """
            INSERT INTO sessions (token_hash, account_id, created_at, expires_at, ip_address, user_agent)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (_hash_token(raw_token), row["id"], now_iso, _utc_iso(exp), ip_address[:64], user_agent[:200]),
        )
        self._conn.execute("UPDATE accounts SET last_login_at = ? WHERE id = ?", (now_iso, row["id"]))
        self._conn.commit()
        self.log_event("login_ok", actor=u, target=u, ip_address=ip_address, detail=f"Đăng nhập thành công (giới hạn {max_sess} thiết bị)")

        fresh = self._conn.execute("SELECT * FROM accounts WHERE id = ?", (row["id"],)).fetchone()
        cnt = self._conn.execute("SELECT COUNT(*) AS c FROM sessions WHERE account_id = ?", (row["id"],)).fetchone()["c"]
        return raw_token, _row_to_public_account(fresh, int(cnt))

    def get_session_user(self, raw_token: Optional[str]) -> Optional[dict]:
        if not raw_token:
            return None
        th = _hash_token(raw_token)
        row = self._conn.execute(
            """
            SELECT a.*, s.expires_at AS session_expires_at
            FROM sessions s
            JOIN accounts a ON a.id = s.account_id
            WHERE s.token_hash = ?
            """,
            (th,),
        ).fetchone()
        if row is None:
            return None
        if _is_expired(row["session_expires_at"] or ""):
            self._conn.execute("DELETE FROM sessions WHERE token_hash = ?", (th,))
            self._conn.commit()
            return None
        if row["status"] != "active" or _is_expired(row["expires_at"] or ""):
            return None
        return _row_to_public_account(row)

    def logout(self, raw_token: Optional[str], actor: str = "", ip_address: str = "") -> None:
        if not raw_token:
            return
        self._conn.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash_token(raw_token),))
        self._conn.commit()
        if actor:
            self.log_event("logout", actor=actor, target=actor, ip_address=ip_address, detail="Đăng xuất")

    def revoke_user_sessions(self, account_id: int, actor: str = "admin", ip_address: str = "") -> int:
        row = self._conn.execute("SELECT username FROM accounts WHERE id = ?", (account_id,)).fetchone()
        if row is None:
            raise AuthError("Không tìm thấy tài khoản.", 404)
        cur = self._conn.execute("DELETE FROM sessions WHERE account_id = ?", (account_id,))
        self._conn.commit()
        self.log_event(
            "admin_kick",
            actor=actor,
            target=row["username"],
            ip_address=ip_address,
            detail=f"Đăng xuất cưỡng bức ({cur.rowcount} phiên đang mở)",
        )
        return int(cur.rowcount)

    def change_own_password(self, account_id: int, old_password: str, new_password: str, ip_address: str = "") -> None:
        row = self._conn.execute("SELECT * FROM accounts WHERE id = ?", (account_id,)).fetchone()
        if row is None:
            raise AuthError("Không tìm thấy tài khoản.", 404)
        if not verify_password(old_password or "", row["password_hash"]):
            raise AuthError("Mật khẩu hiện tại không đúng.", 400)
        try:
            validate_password(new_password)
        except ValueError as exc:
            raise AuthError(str(exc), 400)
        self._conn.execute(
            "UPDATE accounts SET password_hash = ? WHERE id = ?",
            (hash_password(new_password), account_id),
        )
        self._conn.commit()
        self.log_event("password_changed", actor=row["username"], target=row["username"], ip_address=ip_address, detail="Tự đổi mật khẩu")

    def list_accounts(self) -> list[dict]:
        now_iso = _utc_iso()
        self._conn.execute("DELETE FROM sessions WHERE expires_at < ?", (now_iso,))
        self._conn.commit()

        sess_counts: dict[int, int] = {}
        for r in self._conn.execute("SELECT account_id, COUNT(*) AS c FROM sessions GROUP BY account_id").fetchall():
            sess_counts[int(r["account_id"])] = int(r["c"])

        rows = self._conn.execute(
            """
            SELECT * FROM accounts
            ORDER BY
                CASE status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END ASC,
                CASE role WHEN 'admin' THEN 0 WHEN 'operator' THEN 1 ELSE 2 END ASC,
                id DESC
            """
        ).fetchall()
        return [_row_to_public_account(r, sess_counts.get(int(r["id"]), 0)) for r in rows]

    def count_pending(self) -> int:
        row = self._conn.execute("SELECT COUNT(*) AS c FROM accounts WHERE status = 'pending'").fetchone()
        return int(row["c"]) if row else 0

    def admin_update_user(
        self,
        account_id: int,
        acting_admin_id: int,
        acting_admin_username: str = "admin",
        role: Optional[str] = None,
        status: Optional[str] = None,
        display_name: Optional[str] = None,
        note: Optional[str] = None,
        expires_at: Optional[str] = None,
        max_sessions: Optional[int] = None,
        new_password: Optional[str] = None,
        ip_address: str = "",
    ) -> dict:
        row = self._conn.execute("SELECT * FROM accounts WHERE id = ?", (account_id,)).fetchone()
        if row is None:
            raise AuthError("Không tìm thấy tài khoản.", 404)

        new_role = row["role"] if role is None else role
        new_status = row["status"] if status is None else status
        if new_role not in VALID_ROLES:
            raise AuthError("Quyền không hợp lệ.", 400)
        if new_status not in VALID_STATUSES:
            raise AuthError("Trạng thái không hợp lệ.", 400)

        if row["role"] == "admin" and row["status"] == "active" and (new_role != "admin" or new_status != "active"):
            other_admins = self._conn.execute(
                "SELECT COUNT(*) AS c FROM accounts WHERE role = 'admin' AND status = 'active' AND id != ?",
                (account_id,),
            ).fetchone()["c"]
            if other_admins == 0:
                raise AuthError("Không thể khóa hoặc hạ quyền Admin duy nhất đang hoạt động.", 400)
            if account_id == acting_admin_id and new_status != "active":
                raise AuthError("Không thể tự khóa chính tài khoản Admin đang đăng nhập.", 400)

        new_disp = row["display_name"] if display_name is None else (display_name.strip()[:60] or row["username"])
        new_note = row["note"] if note is None else note.strip()[:240]
        new_exp = row["expires_at"] if expires_at is None else expires_at.strip()
        new_ms = int(row["max_sessions"] or 1) if max_sessions is None else max(1, min(int(max_sessions), 10))

        changes: list[str] = []
        revoke = False
        if new_password is not None and new_password != "":
            try:
                validate_password(new_password)
            except ValueError as exc:
                raise AuthError(str(exc), 400)
            pw_hash = hash_password(new_password)
            revoke = True
            changes.append("đặt lại mật khẩu")
        else:
            pw_hash = row["password_hash"]

        if new_status != row["status"]:
            changes.append(f"trạng thái {row['status']} → {new_status}")
            if new_status != "active":
                revoke = True
        if new_role != row["role"]:
            changes.append(f"quyền {row['role']} → {new_role}")
        if new_ms != int(row["max_sessions"] or 1):
            changes.append(f"giới hạn {new_ms} thiết bị")
        if new_exp != (row["expires_at"] or ""):
            changes.append(f"hạn {new_exp or 'không giới hạn'}")

        self._conn.execute(
            """
            UPDATE accounts
            SET display_name = ?, role = ?, status = ?, note = ?, expires_at = ?, max_sessions = ?, password_hash = ?
            WHERE id = ?
            """,
            (new_disp, new_role, new_status, new_note, new_exp, new_ms, pw_hash, account_id),
        )
        if revoke:
            self._conn.execute("DELETE FROM sessions WHERE account_id = ?", (account_id,))
        self._conn.commit()

        self.log_event(
            "admin_update",
            actor=acting_admin_username,
            target=row["username"],
            ip_address=ip_address,
            detail=", ".join(changes) if changes else "Cập nhật thông tin",
        )
        updated = self._conn.execute("SELECT * FROM accounts WHERE id = ?", (account_id,)).fetchone()
        cnt = self._conn.execute("SELECT COUNT(*) AS c FROM sessions WHERE account_id = ?", (account_id,)).fetchone()["c"]
        return _row_to_public_account(updated, int(cnt))

    def admin_delete_user(
        self,
        account_id: int,
        acting_admin_id: int,
        acting_admin_username: str = "admin",
        ip_address: str = "",
    ) -> bool:
        if account_id == acting_admin_id:
            raise AuthError("Không thể tự xóa tài khoản Admin đang đăng nhập.", 400)
        row = self._conn.execute("SELECT * FROM accounts WHERE id = ?", (account_id,)).fetchone()
        if row is None:
            raise AuthError("Không tìm thấy tài khoản.", 404)
        if row["role"] == "admin" and row["status"] == "active":
            other_admins = self._conn.execute(
                "SELECT COUNT(*) AS c FROM accounts WHERE role = 'admin' AND status = 'active' AND id != ?",
                (account_id,),
            ).fetchone()["c"]
            if other_admins == 0:
                raise AuthError("Không thể xóa Admin duy nhất còn lại.", 400)
        self._conn.execute("DELETE FROM accounts WHERE id = ?", (account_id,))
        self._conn.commit()
        self.log_event(
            "admin_delete",
            actor=acting_admin_username,
            target=row["username"],
            ip_address=ip_address,
            detail="Xóa vĩnh viễn tài khoản",
        )
        return True
