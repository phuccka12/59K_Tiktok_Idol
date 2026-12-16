from __future__ import annotations

import re
from typing import Any, Optional
from urllib.parse import urlparse

from src.foreign_filter import classify_user_nationality, estimate_user_gender
from src.models import UserProfile

# Giá trị enum BadgeSceneType trong TikTokLiveProto v3:
# ADMIN = 1, RANK_LIST = 6, USER_GRADE = 8 (cấp tài khoản / gifter level), FANS = 10 (cấp fan club)
SCENE_ADMIN = 1
SCENE_RANK_LIST = 6
SCENE_USER_GRADE = 8
SCENE_FANS = 10

_INT_RE = re.compile(r"\d+")

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
_CONTACT_STOPWORDS = {
    "me", "my", "is", "on", "in", "at", "to", "for", "of", "the", "and", "or",
    "dm", "pm", "link", "bio", "page", "account", "official", "follow", "add",
    "here", "below", "above", "only", "no", "not", "none", "id", "gram",
}
_SEP = r"(?:\s*[:：\-=｜|.]\s*|\s+)@?"
_CONTACT_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("IG", re.compile(r"(?:https?://)?(?:www\.)?instagram\.com/([A-Za-z0-9._]{2,30})", re.IGNORECASE)),
    ("IG", re.compile(rf"(?<![A-Za-z0-9_])(?:ig|insta|instagram){_SEP}([A-Za-z0-9._]{{2,30}})", re.IGNORECASE)),
    ("TG", re.compile(r"(?:https?://)?t\.me/([A-Za-z0-9_]{3,32})", re.IGNORECASE)),
    ("TG", re.compile(rf"(?<![A-Za-z0-9_])(?:tg|tele|telegram|纸飞机){_SEP}([A-Za-z0-9_]{{3,32}})", re.IGNORECASE)),
    ("Line", re.compile(r"(?:https?://)?line\.me/(?:ti/p|R/ti/p)/([~A-Za-z0-9._-]{2,40})", re.IGNORECASE)),
    ("Line", re.compile(rf"(?<![A-Za-z0-9_])line(?:\s*id)?{_SEP}([A-Za-z0-9._-]{{2,32}})", re.IGNORECASE)),
    ("WeChat", re.compile(rf"(?<![A-Za-z0-9_])(?:vx|wechat|wx|微信){_SEP}([A-Za-z0-9._-]{{3,32}})", re.IGNORECASE)),
    ("WhatsApp", re.compile(r"(?:https?://)?wa\.me/(\+?\d{7,16})", re.IGNORECASE)),
    ("WhatsApp", re.compile(rf"(?<![A-Za-z0-9_])(?:wa|whatsapp){_SEP}(\+?\d[\d\s\-]{{6,18}})", re.IGNORECASE)),
    ("FB", re.compile(r"(?:https?://)?(?:www\.)?facebook\.com/([A-Za-z0-9._-]{3,40})", re.IGNORECASE)),
    ("FB", re.compile(rf"(?<![A-Za-z0-9_])(?:fb|facebook){_SEP}([A-Za-z0-9._-]{{3,35}})", re.IGNORECASE)),
    ("Kakao", re.compile(rf"(?<![A-Za-z0-9_])(?:kakao|kakaotalk|ktalk){_SEP}([A-Za-z0-9._-]{{3,30}})", re.IGNORECASE)),
    ("X", re.compile(r"(?:https?://)?(?:www\.)?(?:x|twitter)\.com/([A-Za-z0-9_]{2,25})", re.IGNORECASE)),
    ("Snap", re.compile(rf"(?<![A-Za-z0-9_])(?:sc|snap|snapchat){_SEP}([A-Za-z0-9._-]{{3,30}})", re.IGNORECASE)),
    ("Discord", re.compile(r"(?:https?://)?(?:discord\.gg|discord\.com/invite)/([A-Za-z0-9_-]{3,32})", re.IGNORECASE)),
]


def extract_contacts_from_bio(bio: str) -> str:
    """Tách thông tin liên hệ công khai mà user tự ghi trong Bio (IG, Telegram, Line, WeChat, WhatsApp, Email...)."""
    text = (bio or "").strip()
    if not text:
        return ""
    found: list[str] = []
    seen: set[str] = set()

    for email in _EMAIL_RE.findall(text):
        token = f"Email: {email}"
        if token.lower() not in seen:
            seen.add(token.lower())
            found.append(token)

    for label, pattern in _CONTACT_PATTERNS:
        for m in pattern.finditer(text):
            val = m.group(1).strip().rstrip(".,;)/")
            if not val or val.lower() in _CONTACT_STOPWORDS:
                continue
            token = f"{label}: {val}"
            if token.lower() not in seen:
                seen.add(token.lower())
                found.append(token)

    return " | ".join(found)


def normalize_tiktok_username(raw: str) -> str:
    """Chuẩn hóa @username hoặc URL TikTok thành username sạch (không có dấu @)."""
    text = (raw or "").strip()
    if not text:
        return ""

    if text.startswith(("http://", "https://")):
        parsed = urlparse(text)
        parts = [p for p in parsed.path.split("/") if p]
        for part in parts:
            if part.startswith("@"):
                return part.lstrip("@").strip()
        if parts:
            return parts[0].lstrip("@").strip()
        return ""

    # Xử lý dạng tiktok.com/@user hoặc @user/live
    if "tiktok.com/" in text:
        return normalize_tiktok_username("https://" + text.lstrip("/"))

    text = text.split("?")[0].split("/")[0]
    return text.lstrip("@").strip()


def _parse_positive_int(value: Any) -> Optional[int]:
    """Trích xuất số nguyên dương từ int hoặc chuỗi như '23', 'Lv.23' (bỏ qua placeholder {0}, {1})."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value if value > 0 else None
    text = re.sub(r"\{\d+(?::[^}]*)?\}", " ", str(value)).strip()
    if not text:
        return None
    if text.isdigit():
        num = int(text)
        return num if num > 0 else None
    match = _INT_RE.search(text)
    if match:
        num = int(match.group(0))
        return num if num > 0 else None
    return None


def _get_badge_scene_id(badge: Any) -> tuple[Optional[int], str]:
    """Lấy mã scene và tên scene của badge (hỗ trợ cả proto v2 & v3)."""
    scene = getattr(badge, "scene_type", None)
    if scene is None:
        scene = getattr(badge, "badge_scene", None)
    if scene is None:
        return None, ""

    scene_int: Optional[int] = None
    try:
        scene_int = int(scene)
    except (TypeError, ValueError):
        pass

    scene_name = getattr(scene, "name", None) or str(scene)
    scene_name = scene_name.replace("BADGE_SCENE_TYPE_", "").upper()
    return scene_int, scene_name


def _extract_level_from_badge(badge: Any) -> tuple[Optional[int], str]:
    """Đọc số cấp độ từ 1 đối tượng BadgeStruct (hỗ trợ nhiều biến thể TikTok)."""
    # 1. privilege_log_extra.level (TikTokLiveProto v3 chuẩn)
    priv = getattr(badge, "privilege_log_extra", None)
    if priv is not None:
        lvl = _parse_positive_int(getattr(priv, "level", None))
        if lvl is not None:
            return lvl, "badge.privilege_log_extra"

    # 2. log_extra.level (schema cũ / tương thích ngược)
    log_extra = getattr(badge, "log_extra", None)
    if log_extra is not None:
        lvl = _parse_positive_int(getattr(log_extra, "level", None))
        if lvl is not None:
            return lvl, "badge.log_extra"

    # 3. combine badge (thường chứa str='23' hoặc text.pieces=['23'])
    combine = getattr(badge, "combine", None)
    if combine is not None:
        lvl = _parse_positive_int(getattr(combine, "str", None))
        if lvl is not None:
            return lvl, "badge.combine.str"
        combine_text = getattr(combine, "text", None)
        if combine_text is not None:
            for piece in getattr(combine_text, "pieces", None) or []:
                lvl = _parse_positive_int(piece)
                if lvl is not None:
                    return lvl, "badge.combine.text.pieces"
            lvl = _parse_positive_int(getattr(combine_text, "default_pattern", None))
            if lvl is not None:
                return lvl, "badge.combine.text.pattern"

    # 4. string badge (badge.str.str)
    str_badge = getattr(badge, "str", None)
    if str_badge is not None:
        raw_str = getattr(str_badge, "str", str_badge)
        lvl = _parse_positive_int(raw_str)
        if lvl is not None:
            return lvl, "badge.str"

    # 5. text badge (badge.text.pieces / default_pattern)
    text_badge = getattr(badge, "text", None)
    if text_badge is not None:
        for piece in getattr(text_badge, "pieces", None) or []:
            lvl = _parse_positive_int(piece)
            if lvl is not None:
                return lvl, "badge.text.pieces"
        lvl = _parse_positive_int(getattr(text_badge, "default_pattern", None))
        if lvl is not None:
            return lvl, "badge.text.pattern"

    return None, ""


def _iter_user_badges(user: Any) -> list[Any]:
    badges: list[Any] = []
    for attr in ("badge_list", "badges"):
        val = getattr(user, attr, None)
        if val:
            badges.extend(list(val))
    return badges


def extract_gifter_level(user: Any) -> tuple[Optional[int], str]:
    """
    Trích xuất cấp độ gifter / tài khoản (User Grade) của user xem live.

    Ưu tiên:
      1. Badge thuộc nhóm USER_GRADE (scene_type == 8) trong user.badge_list / user.badges
      2. user.pay_grade.level (UserHonor)
      3. Thuộc tính user.gifter_level (nếu ExtendedUser hỗ trợ)
    """
    if user is None:
        return None, ""

    # 1. Tìm trong badge_list / badges với scene USER_GRADE (8)
    for badge in _iter_user_badges(user):
        scene_id, scene_name = _get_badge_scene_id(badge)
        if scene_id == SCENE_USER_GRADE or "USER_GRADE" in scene_name:
            lvl, src = _extract_level_from_badge(badge)
            if lvl is not None:
                return lvl, f"user_grade:{src}"

    # 2. Kiểm tra pay_grade.level (UserHonor)
    pay_grade = getattr(user, "pay_grade", None)
    if pay_grade is not None:
        lvl = _parse_positive_int(getattr(pay_grade, "level", None))
        if lvl is not None:
            return lvl, "pay_grade.level"

    # 3. Fallback qua property gifter_level (ExtendedUser)
    prop_lvl = _parse_positive_int(getattr(user, "gifter_level", None))
    if prop_lvl is not None:
        return prop_lvl, "extended_user.gifter_level"

    return None, ""


def extract_fan_club_level(user: Any) -> Optional[int]:
    """Trích xuất cấp fan club (nếu user có huy hiệu fan của phòng live)."""
    if user is None:
        return None

    for badge in _iter_user_badges(user):
        scene_id, scene_name = _get_badge_scene_id(badge)
        if scene_id == SCENE_FANS or scene_name == "FANS":
            lvl, _ = _extract_level_from_badge(badge)
            if lvl is not None:
                return lvl

    fans_club = getattr(user, "fans_club", None)
    if fans_club is not None:
        data = getattr(fans_club, "data", fans_club)
        lvl = _parse_positive_int(getattr(data, "level", None))
        if lvl is not None:
            return lvl

    return None


def _has_scene_badge(user: Any, target_scene_id: int, target_scene_name: str) -> bool:
    for badge in _iter_user_badges(user):
        scene_id, scene_name = _get_badge_scene_id(badge)
        if scene_id == target_scene_id or target_scene_name in scene_name:
            return True
    return False


def _extract_avatar_url(user: Any) -> str:
    for attr in ("avatar_large", "avatar_medium", "avatar_thumb"):
        img = getattr(user, attr, None)
        if img is None:
            continue
        urls = getattr(img, "url_list", None) or getattr(img, "m_urls", None) or []
        for url in urls:
            if url:
                return str(url)
    avatar_jpg = getattr(user, "avatar_jpg", None)
    if avatar_jpg:
        urls = getattr(avatar_jpg, "url_list", None) or []
        if urls:
            return str(urls[0])
    return ""


def extract_gift_icon_url(gift: Any) -> str:
    """Lấy URL ảnh icon chính thức của món quà từ TikTokLive Gift/GiftStruct."""
    if gift is None:
        return ""
    for attr in ("icon", "image", "preview_image", "diamond_icon"):
        img = getattr(gift, attr, None)
        if img is None:
            continue
        if isinstance(img, str) and img.startswith(("http://", "https://")):
            return img
        urls = getattr(img, "url_list", None) or getattr(img, "m_urls", None) or []
        for url in urls:
            if isinstance(url, str) and url.startswith(("http://", "https://")):
                return url
    return ""


def matches_level_range(
    level: Optional[int],
    min_level: int = 21,
    max_level: int = 27,
) -> bool:
    """Kiểm tra cấp độ user có nằm trong đoạn [min_level, max_level] hay không."""
    if level is None:
        return False
    return min_level <= level <= max_level


def extract_user_profile(
    user: Any,
    idol_username: str,
    event_type: str,
    comment: str = "",
    comment_language: str = "",
) -> Optional[UserProfile]:
    """Chuyển đổi đối tượng User từ sự kiện TikTokLive thành UserProfile."""
    if user is None:
        return None

    raw_id = getattr(user, "id", None) or getattr(user, "id_str", None) or getattr(user, "user_id", None)
    username = (
        getattr(user, "display_id", None)
        or getattr(user, "unique_id", None)
        or getattr(user, "username", None)
        or ""
    ).strip()

    if not raw_id and not username:
        return None

    user_id = str(raw_id) if raw_id else f"handle:{username}"
    nickname = (getattr(user, "nickname", None) or getattr(user, "nick_name", None) or "").strip()
    sec_uid = (getattr(user, "sec_uid", None) or "").strip()
    bio = (getattr(user, "bio_description", None) or "").strip()
    verified = bool(getattr(user, "verified", False))
    is_private = bool(getattr(user, "secret", 0))
    privacy_status = "private" if is_private else "unverified"

    follow_info = getattr(user, "follow_info", None)
    follower_count: Optional[int] = None
    following_count: Optional[int] = None
    if follow_info is not None:
        fc = getattr(follow_info, "follower_count", None)
        fgc = getattr(follow_info, "following_count", None)
        if isinstance(fc, int) and fc >= 0:
            follower_count = fc
        if isinstance(fgc, int) and fgc >= 0:
            following_count = fgc

    gifter_level, level_source = extract_gifter_level(user)
    fan_club_level = extract_fan_club_level(user)

    is_moderator = _has_scene_badge(user, SCENE_ADMIN, "ADMIN") or bool(
        getattr(user, "is_moderator", False)
    )
    is_top_gifter = _has_scene_badge(user, SCENE_RANK_LIST, "RANK_LIST") or bool(
        getattr(user, "is_top_gifter", False)
    )

    avatar_url = _extract_avatar_url(user)
    sample_comment = (comment or "").strip()[:200]
    assessment = classify_user_nationality(
        username=username,
        nickname=nickname,
        bio=bio,
        comment=sample_comment,
        comment_language=comment_language,
        avatar_url=avatar_url,
    )
    gender = estimate_user_gender(username=username, nickname=nickname, bio=bio)

    # Trích xuất tín hiệu mở/khóa DM & cờ creator/seller từ protobuf User
    disable_ichat = bool(getattr(user, "disable_ichat", False))
    ichat_restrict = int(getattr(user, "ichat_restrict_type", 0) or 0)
    if is_private or disable_ichat or ichat_restrict > 0:
        dm_open = "restricted"
    elif hasattr(user, "disable_ichat"):
        dm_open = "open"
    else:
        dm_open = "unknown"

    own_room = getattr(user, "own_room", None)
    has_own_room = bool(getattr(own_room, "room_ids", None) or getattr(own_room, "room_ids_str", None))
    is_creator = bool(has_own_room or getattr(user, "with_commerce_permission", False))

    return UserProfile(
        user_id=user_id,
        username=username,
        nickname=nickname,
        sec_uid=sec_uid,
        gifter_level=gifter_level,
        fan_club_level=fan_club_level,
        level_source=level_source,
        nationality_status=assessment.status,
        nationality_reason=assessment.reason,
        detected_country=assessment.detected_country,
        detected_language=assessment.detected_language,
        sample_comment=sample_comment,
        bio=bio,
        contact_in_bio=extract_contacts_from_bio(bio),
        avatar_url=avatar_url,
        follower_count=follower_count,
        following_count=following_count,
        verified=verified,
        is_private=is_private,
        privacy_status=privacy_status,
        is_moderator=is_moderator,
        is_top_gifter=is_top_gifter,
        gender=gender,
        dm_open=dm_open,
        is_creator=is_creator,
        idol_username=idol_username,
        event_type=event_type,
    )


def _is_likely_vietnamese_user_obj(u: Any) -> bool:
    if u is None:
        return False
    handle = (
        getattr(u, "display_id", None)
        or getattr(u, "unique_id", None)
        or getattr(u, "username", None)
        or ""
    )
    nick = getattr(u, "nickname", None) or getattr(u, "nick_name", None) or ""
    bio = getattr(u, "bio_description", None) or ""
    res = classify_user_nationality(username=str(handle), nickname=str(nick), bio=str(bio))
    return res.is_vietnamese


def extract_pk_opponents(
    event: Any,
    current_idol: str,
    exclude_vietnamese: bool = False,
) -> list[tuple[str, Optional[int]]]:
    """
    Trích xuất danh sách idol đối thủ PK từ LinkMicBattleEvent.anchors_info.
    Trả về danh sách (username, room_id).
    """
    current_clean = normalize_tiktok_username(current_idol).lower()
    opponents: list[tuple[str, Optional[int]]] = []
    seen: set[str] = set()

    for wrapper in getattr(event, "anchors_info", None) or []:
        battle_info = getattr(wrapper, "value", None)
        user_info = getattr(battle_info, "user", None) if battle_info is not None else None
        if user_info is None:
            continue
        if exclude_vietnamese and _is_likely_vietnamese_user_obj(user_info):
            continue
        raw_handle = getattr(user_info, "display_id", None) or ""
        username = normalize_tiktok_username(raw_handle)
        if not username:
            continue
        key = username.lower()
        if key == current_clean or key in seen:
            continue
        seen.add(key)
        raw_room_id = getattr(user_info, "room_id", None)
        room_id = int(raw_room_id) if isinstance(raw_room_id, int) and raw_room_id > 0 else None
        opponents.append((username, room_id))

    return opponents


def extract_cohost_opponents(
    event: Any,
    current_idol: str,
    exclude_vietnamese: bool = False,
    include_invites: bool = True,
) -> list[tuple[str, Optional[int]]]:
    """
    Trích xuất danh sách idol Co-host / giao lưu thực tế từ LinkEvent.
    """
    current_clean = normalize_tiktok_username(current_idol).lower()
    opponents: list[tuple[str, Optional[int]]] = []
    seen: set[str] = set()

    def _add_user_obj(u: Any, room_id: Any = None) -> None:
        if u is None:
            return
        if exclude_vietnamese and _is_likely_vietnamese_user_obj(u):
            return
        raw_handle = (
            getattr(u, "display_id", None)
            or getattr(u, "unique_id", None)
            or getattr(u, "username", None)
            or ""
        )
        username = normalize_tiktok_username(str(raw_handle))
        if not username:
            return
        key = username.lower()
        if key == current_clean or key in seen:
            return
        seen.add(key)
        rid: Optional[int] = None
        try:
            if room_id and int(room_id) > 0:
                rid = int(room_id)
        except (TypeError, ValueError):
            pass
        opponents.append((username, rid))

    if include_invites:
        invite = getattr(event, "invite_content", None)
        if invite is not None:
            _add_user_obj(getattr(invite, "from_user", None), getattr(invite, "from_room_id", None))

    reply = getattr(event, "reply_content", None)
    if reply is not None:
        reply_status = getattr(reply, "reply_status", 1)
        if reply_status in (1, None):
            _add_user_obj(getattr(reply, "from_user", None), getattr(reply, "from_room_id", None))
            _add_user_obj(getattr(reply, "to_user", None), None)

    cohost = getattr(event, "cohost_list_change_content", None)
    if cohost is not None:
        for item in getattr(cohost, "users", None) or []:
            _add_user_obj(getattr(item, "user", item), getattr(item, "room_id", None))

    linked = getattr(event, "linked_list_change_content", None)
    if linked is not None:
        for item in getattr(linked, "linked_users", None) or []:
            _add_user_obj(getattr(item, "user", item), getattr(item, "room_id", None))

    return opponents


def summarize_user_badges_for_debug(user: Any) -> str:
    """Chuỗi tóm tắt nhanh badge và pay_grade phục vụ chế độ --debug-levels."""
    parts: list[str] = []
    pay_grade = getattr(user, "pay_grade", None)
    if pay_grade is not None:
        parts.append(f"pay_grade.level={getattr(pay_grade, 'level', None)}")
    for idx, badge in enumerate(_iter_user_badges(user)):
        scene_id, scene_name = _get_badge_scene_id(badge)
        lvl, src = _extract_level_from_badge(badge)
        parts.append(f"badge[{idx}](scene={scene_id}/{scene_name}, lvl={lvl}, src={src})")
    return ", ".join(parts) if parts else "no_badges"
