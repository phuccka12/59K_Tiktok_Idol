from __future__ import annotations

import ctypes
import re
from typing import Optional

import httpx

from src.extractor import normalize_tiktok_username

_TIKTOK_HANDLE_URL_RE = re.compile(
    r"https?://(?:www\.|m\.)?tiktok\.com/@([A-Za-z0-9._]{2,32})(?:/live)?(?:\b|[/?#]|$)",
    re.IGNORECASE,
)
_TIKTOK_SHORT_URL_RE = re.compile(
    r"https?://(?:vt|vm)\.tiktok\.com/[A-Za-z0-9_-]+/?",
    re.IGNORECASE,
)


def read_clipboard_text() -> str:
    """Đọc nội dung text hiện tại trong Clipboard Windows (an toàn, không cần gói ngoài)."""
    if not hasattr(ctypes, "windll"):
        return ""
    user32 = ctypes.windll.user32
    kernel32 = ctypes.windll.kernel32
    cf_unicodetext = 13

    user32.GetClipboardData.restype = ctypes.c_void_p
    kernel32.GlobalLock.restype = ctypes.c_void_p
    kernel32.GlobalLock.argtypes = [ctypes.c_void_p]
    kernel32.GlobalUnlock.argtypes = [ctypes.c_void_p]

    try:
        if not user32.OpenClipboard(0):
            return ""
        try:
            handle = user32.GetClipboardData(cf_unicodetext)
            if not handle:
                return ""
            ptr = kernel32.GlobalLock(handle)
            if not ptr:
                return ""
            try:
                return ctypes.wstring_at(ptr)
            finally:
                kernel32.GlobalUnlock(handle)
        finally:
            user32.CloseClipboard()
    except Exception:
        return ""


def extract_tiktok_usernames_from_text(text: str) -> tuple[list[str], list[str]]:
    """
    Trích xuất (usernames, short_urls) từ đoạn text bất kỳ trong clipboard.
    Hỗ trợ cả link đầy đủ tiktok.com/@user/live và link rút gọn vt.tiktok.com/...
    """
    if not text:
        return [], []

    usernames: list[str] = []
    seen_u: set[str] = set()
    for m in _TIKTOK_HANDLE_URL_RE.finditer(text):
        u = normalize_tiktok_username(m.group(1))
        if u and u.lower() not in seen_u:
            seen_u.add(u.lower())
            usernames.append(u)

    short_urls: list[str] = []
    seen_s: set[str] = set()
    for m in _TIKTOK_SHORT_URL_RE.finditer(text):
        url = m.group(0)
        if url not in seen_s:
            seen_s.add(url)
            short_urls.append(url)

    return usernames, short_urls


async def resolve_short_tiktok_url(short_url: str, timeout: float = 10.0) -> Optional[str]:
    """Giải link rút gọn vt.tiktok.com / vm.tiktok.com thành @username."""
    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=timeout) as client:
            resp = await client.get(
                short_url,
                headers={"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0.0.0"},
            )
            final_url = str(resp.url)
            usernames, _ = extract_tiktok_usernames_from_text(final_url)
            return usernames[0] if usernames else None
    except Exception:
        return None
