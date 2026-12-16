from __future__ import annotations

import asyncio
from collections import OrderedDict
import json
import re
from typing import Optional

import httpx
from TikTokLive import TikTokLiveClient
from TikTokLive.client.web.routes.fetch_room_id_api import FetchRoomIdAPIRoute

from src.extractor import extract_contacts_from_bio
from src.foreign_filter import classify_user_nationality, estimate_user_gender
from src.models import UserProfile

_REHYDRATION_RE = re.compile(
    r'<script[^>]+id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>(.*?)</script>',
    re.DOTALL,
)

_DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept-Language": "en-US,en;q=0.9",
}


class PublicProfileEnricher:
    """
    Bổ sung thêm thông tin profile công khai (bio, follower, heart, video)
    qua TikTokLive API route (`api-live/user/room/`) và trang công khai `tiktok.com/@{username}`.

    Sau khi lấy được bio, tự động đánh giá lại nhãn quốc tịch (Việt Nam vs nước ngoài).
    """

    def __init__(self, concurrency: int = 1, delay_seconds: float = 2.0, timeout: float = 12.0) -> None:
        self._semaphore = asyncio.Semaphore(max(1, concurrency))
        self._delay_seconds = max(0.0, delay_seconds)
        self._timeout = timeout
        self._client: Optional[httpx.AsyncClient] = None
        self._tiktok_client: Optional[TikTokLiveClient] = None
        self._enriched_usernames: OrderedDict[str, bool] = OrderedDict()

    async def __aenter__(self) -> PublicProfileEnricher:
        self._client = httpx.AsyncClient(
            headers=_DEFAULT_HEADERS,
            follow_redirects=True,
            timeout=self._timeout,
        )
        self._tiktok_client = TikTokLiveClient(unique_id="@tiktok")
        return self

    async def __aexit__(self, exc_type, exc, tb) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None
        if self._tiktok_client is not None:
            try:
                await self._tiktok_client.web.close()
            except Exception:
                pass
            self._tiktok_client = None

    async def enrich(self, profile: UserProfile) -> bool:
        """Cập nhật trực tiếp vào đối tượng profile. Trả về True nếu lấy thêm được dữ liệu."""
        username = (profile.username or "").strip()
        if not username or " " in username or username.lower().startswith("enigma"):
            return False
        if username in self._enriched_usernames:
            return False

        if self._client is None:
            self._client = httpx.AsyncClient(
                headers=_DEFAULT_HEADERS,
                follow_redirects=True,
                timeout=self._timeout,
            )
        if self._tiktok_client is None:
            self._tiktok_client = TikTokLiveClient(unique_id="@tiktok")

        async with self._semaphore:
            updated = False
            try:
                # 1. Thử route API công khai của TikTokLive trước (trả secret, bio/signature & stats)
                for attempt in range(2):
                    try:
                        room_resp = await FetchRoomIdAPIRoute.fetch_user_room_data(
                            self._tiktok_client.web,
                            username,
                        )
                        room_data = room_resp.get("data") or {}
                        if room_data.get("user"):
                            _merge_public_data(
                                profile,
                                {"user": room_data.get("user"), "stats": room_data.get("stats") or {}},
                            )
                            updated = True
                        break
                    except Exception as exc:
                        # Nếu TikTok trả JSON rỗng do session cũ/rate limit, làm mới client và thử lại 1 lần
                        if type(exc).__name__ == "JSONDecodeError" and attempt == 0:
                            try:
                                await self._tiktok_client.web.close()
                            except Exception:
                                pass
                            self._tiktok_client = TikTokLiveClient(unique_id="@tiktok")
                            await asyncio.sleep(2.5)
                            continue
                        break

                # 2. Nếu vẫn thiếu heart_count / bio, thử đọc HTML công khai
                if not updated or profile.heart_count is None:
                    resp = await self._client.get(f"https://www.tiktok.com/@{username}")
                    if resp.status_code == 200:
                        data = _parse_public_profile_html(resp.text)
                        if data:
                            _merge_public_data(profile, data)
                            updated = True

                if updated:
                    self._enriched_usernames[username] = True
                    if len(self._enriched_usernames) > 30000:
                        self._enriched_usernames.popitem(last=False)

                    assessment = classify_user_nationality(
                        username=profile.username,
                        nickname=profile.nickname,
                        bio=profile.bio,
                        comment=profile.sample_comment,
                        comment_language=profile.detected_language,
                        avatar_url=profile.avatar_url,
                        account_region=profile.account_region,
                    )
                    profile.nationality_status = assessment.status
                    profile.nationality_reason = assessment.reason
                    if assessment.detected_country:
                        profile.detected_country = assessment.detected_country
                    if assessment.detected_language:
                        profile.detected_language = assessment.detected_language
                    if profile.gender == "unknown":
                        profile.gender = estimate_user_gender(
                            username=profile.username,
                            nickname=profile.nickname,
                            bio=profile.bio,
                        )

                return updated
            except Exception:
                return False
            finally:
                if self._delay_seconds > 0:
                    await asyncio.sleep(self._delay_seconds)


def _parse_public_profile_html(html: str) -> Optional[dict]:
    """Trích xuất khối webapp.user-detail -> userInfo từ HTML công khai."""
    match = _REHYDRATION_RE.search(html)
    if not match:
        return None
    try:
        payload = json.loads(match.group(1))
    except json.JSONDecodeError:
        return None

    default_scope = payload.get("__DEFAULT_SCOPE__", {})
    user_detail = default_scope.get("webapp.user-detail", {})
    user_info = user_detail.get("userInfo")
    if isinstance(user_info, dict) and user_info.get("user"):
        return user_info
    return None


def _merge_public_data(profile: UserProfile, user_info: dict) -> None:
    user = user_info.get("user") or {}
    stats = user_info.get("stats") or user_info.get("statsV2") or {}

    if not profile.nickname and user.get("nickname"):
        profile.nickname = str(user["nickname"]).strip()
    if user.get("region") and isinstance(user.get("region"), str):
        reg = user["region"].strip().upper()
        if len(reg) == 2 and reg.isalpha():
            profile.account_region = reg
    if not profile.detected_language and user.get("language") and isinstance(user.get("language"), str):
        lang_val = user["language"].strip().lower()
        if lang_val not in ("un", "und", "unknown"):
            profile.detected_language = lang_val
    bio_link_obj = user.get("bioLink")
    if isinstance(bio_link_obj, dict) and bio_link_obj.get("link"):
        profile.bio_link = str(bio_link_obj["link"]).strip()
    if user.get("signature"):
        profile.bio = str(user["signature"]).strip()
    combined_bio_for_contact = " ".join(p for p in (profile.bio, profile.bio_link) if p).strip()
    if combined_bio_for_contact:
        extracted_contacts = extract_contacts_from_bio(combined_bio_for_contact)
        if profile.bio_link and profile.bio_link not in extracted_contacts:
            extracted_contacts = (
                f"{extracted_contacts} | Link: {profile.bio_link}"
                if extracted_contacts
                else f"Link: {profile.bio_link}"
            )
        profile.contact_in_bio = extracted_contacts
    if user.get("ttSeller"):
        profile.is_creator = True
    if "commentSetting" in user and user["commentSetting"] == 3 and profile.dm_open == "unknown":
        profile.dm_open = "restricted"
    if not profile.sec_uid and user.get("secUid"):
        profile.sec_uid = str(user["secUid"]).strip()
    if user.get("avatarLarger"):
        profile.avatar_url = str(user["avatarLarger"])
    elif not profile.avatar_url and user.get("avatarMedium"):
        profile.avatar_url = str(user["avatarMedium"])
    if "verified" in user:
        profile.verified = bool(user["verified"])
    if "secret" in user:
        profile.is_private = bool(user["secret"])
        profile.privacy_status = "private" if profile.is_private else "public_confirmed"
    elif "privateAccount" in user:
        profile.is_private = bool(user["privateAccount"])
        profile.privacy_status = "private" if profile.is_private else "public_confirmed"

    def _to_int(val) -> Optional[int]:
        if val is None or val == "":
            return None
        try:
            return int(val)
        except (TypeError, ValueError):
            return None

    follower = _to_int(stats.get("followerCount"))
    following = _to_int(stats.get("followingCount"))
    heart = _to_int(stats.get("heartCount") if stats.get("heartCount") is not None else stats.get("heart"))
    videos = _to_int(stats.get("videoCount"))

    if follower is not None and follower > 0:
        profile.follower_count = follower
    if following is not None and following > 0:
        profile.following_count = following
    if heart is not None:
        profile.heart_count = heart
    if videos is not None:
        profile.video_count = videos
