from __future__ import annotations

from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any, Optional


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")


@dataclass
class UserProfile:
    """Thông tin profile công khai của user xem livestream TikTok."""

    user_id: str
    username: str
    nickname: str = ""
    sec_uid: str = ""
    profile_url: str = ""
    gifter_level: Optional[int] = None
    fan_club_level: Optional[int] = None
    level_source: str = ""
    nationality_status: str = "unknown"
    nationality_reason: str = ""
    detected_country: str = ""
    detected_language: str = ""
    sample_comment: str = ""
    bio: str = ""
    contact_in_bio: str = ""
    contacted: bool = False
    note: str = ""
    gift_count: int = 0
    total_coins: int = 0
    avatar_url: str = ""
    follower_count: Optional[int] = None
    following_count: Optional[int] = None
    heart_count: Optional[int] = None
    video_count: Optional[int] = None
    verified: bool = False
    is_private: bool = False
    privacy_status: str = "unverified"  # 'public_confirmed' | 'private' | 'unverified'
    is_moderator: bool = False
    is_top_gifter: bool = False
    gender: str = "unknown"          # 'male' | 'female' | 'unknown'
    dm_open: str = "unknown"         # 'open' | 'restricted' | 'unknown'
    is_creator: bool = False         # True nếu user là streamer/seller có phòng live riêng
    account_region: str = ""         # Mã quốc gia gốc từ TikTok user.region (nếu có)
    bio_link: str = ""               # Link ngoài gắn ở trường bioLink chuyên dụng
    idol_username: str = ""
    event_type: str = ""
    first_seen_at: str = field(default_factory=utc_now_iso)
    last_seen_at: str = field(default_factory=utc_now_iso)
    seen_count: int = 1

    def __post_init__(self) -> None:
        self.username = self.username.lstrip("@").strip()
        self.idol_username = self.idol_username.lstrip("@").strip()
        is_enigma = " " in self.username or self.username.lower().startswith("enigma")
        if not self.profile_url and self.username and not is_enigma:
            self.profile_url = f"https://www.tiktok.com/@{self.username}"

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


EXPORT_COLUMNS: list[str] = [
    "user_id",
    "username",
    "nickname",
    "gifter_level",
    "fan_club_level",
    "total_coins",
    "gift_count",
    "nationality_status",
    "detected_country",
    "detected_language",
    "nationality_reason",
    "gender",
    "dm_open",
    "is_creator",
    "profile_url",
    "contact_in_bio",
    "bio_link",
    "contacted",
    "note",
    "bio",
    "sample_comment",
    "follower_count",
    "following_count",
    "heart_count",
    "video_count",
    "verified",
    "privacy_status",
    "is_private",
    "is_moderator",
    "is_top_gifter",
    "avatar_url",
    "sec_uid",
    "idol_username",
    "event_type",
    "level_source",
    "seen_count",
    "first_seen_at",
    "last_seen_at",
]
