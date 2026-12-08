from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Optional

# Ký tự đặc trưng chỉ có trong tiếng Việt (dấu mũ/móc/đ + dấu thanh)
_VIETNAMESE_DIACRITICS_RE = re.compile(
    r"[ăâđêôơưĂÂĐÊÔƠƯ"
    r"áàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ"
    r"ÁÀẢÃẠẤẦẨẪẬẮẰẲẴẶÉÈẺẼẸẾỀỂỄỆÍÌỈĨỊÓÒỎÕỌỐỒỔỖỘỚỜỞỠỢÚÙỦŨỤỨỪỬỮỰÝỲỶỸỴ]"
)

# Các hệ chữ viết nước ngoài — CHỈ khớp chữ cái thật (loại chữ số/ký tự trang trí như ۶ৎ hay ๖ۣۜ)
# và yêu cầu tối thiểu 2 chữ cái thật để tránh nhầm ký tự kiểu chữ Gen-Z Việt Nam.
_FOREIGN_SCRIPT_RANGES: list[tuple[str, re.Pattern[str]]] = [
    ("cjk_han", re.compile(r"[\u4e00-\u9fff\u3400-\u4dbf]")),
    ("japanese_kana", re.compile(r"[\u3041-\u3096\u30a1-\u30fa]")),
    ("korean_hangul", re.compile(r"[\uac00-\ud7af]")),
    ("thai", re.compile(r"[\u0e01-\u0e2e]")),  # bỏ chữ số Thái ๐-๙ (tránh ký tự trang trí ๖ۣۜ)
    ("arabic", re.compile(r"[\u0621-\u063a\u0641-\u064a]")),  # bỏ chữ số Ả Rập (tránh nơ trang trí ۶ৎ)
    ("cyrillic", re.compile(r"[\u0410-\u044f\u0401\u0451]")),
    ("devanagari", re.compile(r"[\u0904-\u0939]")),
    ("khmer", re.compile(r"[\u1780-\u17a2]")),
    ("lao", re.compile(r"[\u0e81-\u0eae]")),
    ("myanmar", re.compile(r"[\u1000-\u1021]")),
    ("greek", re.compile(r"[\u0391-\u03c9]")),
    ("hebrew", re.compile(r"[\u05d0-\u05ea]")),
]

# Emoji quốc kỳ (Regional Indicator Symbols U+1F1E6..U+1F1FF ghép đôi)
_FLAG_EMOJI_RE = re.compile(r"[\U0001F1E6-\U0001F1FF]{2}")

# Token tiếng Việt không dấu phổ biến trong username / nickname / bio / comment
_VN_UNACCENTED_WORDS = {
    "nguyen", "tran", "pham", "huynh", "hoang", "vuong", "truong", "duong", "doan",
    "bui", "dinh", "ngoc", "thao", "linh", "huyen", "phuong", "quynh", "trinh",
    "tuan", "minh", "khoa", "dung", "hieu", "thanh", "thuy", "nhung", "khanh",
    "hang", "trang", "vyvy", "tuyet", "ngan", "tien", "thinh", "khang", "phuc",
    "quang", "cuong", "hoai", "thuong", "nhi", "diem", "my", "trung", "dat",
    "vietnam", "viet", "saigon", "hanoi", "danang", "haiphong", "cantho", "tphcm",
    "xinh", "dep", "yeu", "thuong", "khong", "khum", "chao", "camon", "xinchao",
    "troi", "oi", "nhe", "nha", "ne", "qua", "lam", "luon", "roi", "duoc", "nguoi",
    "doimoi", "beo", "giau", "ngheo", "buon", "vui", "cung", "chuc", "ngu", "ngon",
    "tinh", "ban", "anh", "em", "chi", "chu", "bac", "co", "di", "ve", "choi",
}

# Các hậu tố / cụm trong username rất đặc trưng của tài khoản Việt Nam
_VN_SUBSTRING_HINTS = (
    "nguyen", "huynh", "phuong", "quynh", "huyen", "truong", "vietnam",
    "saigon", "hanoi", "danang", "tphcm", "xinh", "khum", "doimoi",
    "dhieu", "thao", "ngoc", "nhung", "khanh", "tuyet", "thuong",
    "nglinh", "linh", "utmi", "chukhi", "buon", "huyentrang", "minhanh",
    "nguyet", "thanh", "thuy", "trinh", "hoang", "vuong", "duong", "cuong",
    "quang", "thinh", "khang", "phuc", "khoa", "tuan", "hieu", "trang",
)

# Từ tiếng Anh / quốc tế phổ biến trong bio hoặc comment
_FOREIGN_LATIN_WORDS = {
    "hello", "hi", "hey", "from", "welcome", "beautiful", "pretty", "cute", "nice",
    "love", "thanks", "thank", "please", "good", "morning", "night", "awesome",
    "amazing", "great", "world", "official", "follow", "support", "friend",
    "music", "gaming", "travel", "fitness", "business", "dubai", "london", "tokyo",
    "seoul", "singapore", "malaysia", "indonesia", "philippines", "thailand",
    "taiwan", "america", "canada", "australia", "germany", "france", "spain",
    "bonjour", "merci", "hola", "gracias", "hallo", "danke", "ciao", "obrigado",
    "salam", "habibi", "kawaii", "oppa", "saranghae", "sawadee", "selamat", "terima",
}

_SCRIPT_DEFAULT_COUNTRY: dict[str, tuple[str, str]] = {
    "cjk_han": ("CN/TW", "zh"),
    "japanese_kana": ("JP", "ja"),
    "korean_hangul": ("KR", "ko"),
    "thai": ("TH", "th"),
    "arabic": ("ME/AR", "ar"),
    "cyrillic": ("RU/UA", "ru"),
    "devanagari": ("IN", "hi"),
    "khmer": ("KH", "km"),
    "lao": ("LA", "lo"),
    "myanmar": ("MM", "my"),
    "greek": ("GR", "el"),
    "hebrew": ("IL", "he"),
}

_LANG_DEFAULT_COUNTRY: dict[str, str] = {
    "ja": "JP",
    "ko": "KR",
    "th": "TH",
    "zh": "CN/TW",
    "zh-hans": "CN",
    "zh-hant": "TW",
    "id": "ID",
    "ms": "MY",
    "tl": "PH",
    "fil": "PH",
    "ar": "ME/AR",
    "ru": "RU/UA",
    "uk": "UA",
    "tr": "TR",
    "es": "ES/LatAm",
    "pt": "BR/PT",
    "fr": "FR",
    "de": "DE",
    "it": "IT",
    "pl": "PL",
    "en": "EN/Global",
}

# CDN region chắc chắn thuộc cụm Mỹ / Châu Âu (không phải cụm Đông Nam Á alisg)
_NON_SEA_CDN_HINTS: list[tuple[str, str]] = [
    ("tiktokcdn-us.com", "US"),
    ("tos-useast5", "US"),
    ("idc=useast5", "US"),
    ("idc=useast8", "US"),
    ("tiktokcdn-eu.com", "EU"),
    ("euttp", "EU"),
    ("idc=eu-", "EU"),
    ("idc=no1a", "EU"),
    ("tos-no1a", "EU"),
    ("tos-useast", "US/EU"),
    ("tos-maliva", "EU/US"),
    ("idc=useast", "US/EU"),
]


def _flag_to_country_code(flag: str) -> str:
    if len(flag) != 2:
        return ""
    return "".join(chr(ord(ch) - 0x1F1E6 + ord("A")) for ch in flag)


def _extract_flags(text: str) -> list[str]:
    return [_flag_to_country_code(m.group(0)) for m in _FLAG_EMOJI_RE.finditer(text)]


def _tokenize_latin(text: str) -> list[str]:
    return re.findall(r"[a-zA-Z]{2,}", text.lower())


@dataclass
class NationalityAssessment:
    """
    Kết quả phân loại user Việt Nam vs nước ngoài.

    status:
      - 'foreign_confirmed': Có bằng chứng rõ ràng là người nước ngoài
      - 'vietnamese': Có dấu hiệu rõ ràng là người Việt Nam
      - 'unknown': Chưa đủ dữ liệu để khẳng định (ví dụ chỉ có username số/emoji)
    """

    status: str
    reason: str
    detected_country: str = ""
    detected_language: str = ""

    @property
    def is_vietnamese(self) -> bool:
        return self.status == "vietnamese"

    @property
    def is_foreign_confirmed(self) -> bool:
        return self.status == "foreign_confirmed"


def classify_user_nationality(
    username: str = "",
    nickname: str = "",
    bio: str = "",
    comment: str = "",
    comment_language: str = "",
    avatar_url: str = "",
) -> NationalityAssessment:
    """Phân loại user là người nước ngoài hay Việt Nam dựa trên các tín hiệu công khai."""
    text_fields = " ".join(part for part in (nickname, bio, comment) if part).strip()
    all_text = " ".join(part for part in (username, nickname, bio, comment) if part).strip()
    lang = (comment_language or "").strip().lower()

    # 1. Kiểm tra các dấu hiệu CHẮC CHẮN LÀ VIỆT NAM trước để tránh lọt nhầm
    flags = _extract_flags(all_text)
    if "VN" in flags:
        return NationalityAssessment(
            status="vietnamese",
            reason="flag:VN",
            detected_country="VN",
            detected_language=lang or "vi",
        )

    if lang in ("vi", "vn", "vi-vn"):
        return NationalityAssessment(
            status="vietnamese",
            reason=f"comment_lang:{lang}",
            detected_country="VN",
            detected_language="vi",
        )

    if _VIETNAMESE_DIACRITICS_RE.search(text_fields):
        return NationalityAssessment(
            status="vietnamese",
            reason="vietnamese_diacritics",
            detected_country="VN",
            detected_language="vi",
        )

    # Kiểm tra từ tiếng Việt không dấu (cần >=2 từ khớp hoặc 1 cụm đặc trưng mạnh trong username/nickname)
    lower_handle = f"{username} {nickname}".lower()
    for hint in _VN_SUBSTRING_HINTS:
        if hint in lower_handle:
            return NationalityAssessment(
                status="vietnamese",
                reason=f"vn_handle_hint:{hint}",
                detected_country="VN",
                detected_language="vi",
            )

    tokens = _tokenize_latin(all_text)
    vn_hits = [t for t in tokens if t in _VN_UNACCENTED_WORDS]
    if len(set(vn_hits)) >= 2:
        return NationalityAssessment(
            status="vietnamese",
            reason=f"vn_words:{','.join(sorted(set(vn_hits))[:3])}",
            detected_country="VN",
            detected_language="vi",
        )

    # 2. Kiểm tra các dấu hiệu CHẮC CHẮN LÀ NGƯỜI NƯỚC NGOÀI
    foreign_flags = [code for code in flags if code and code != "VN"]
    if foreign_flags:
        return NationalityAssessment(
            status="foreign_confirmed",
            reason=f"flag:{foreign_flags[0]}",
            detected_country=foreign_flags[0],
            detected_language=lang,
        )

    for script_name, pattern in _FOREIGN_SCRIPT_RANGES:
        if len(pattern.findall(text_fields)) >= 2:
            default_country, default_lang = _SCRIPT_DEFAULT_COUNTRY.get(script_name, ("", ""))
            return NationalityAssessment(
                status="foreign_confirmed",
                reason=f"script:{script_name}",
                detected_country=default_country,
                detected_language=lang or default_lang,
            )

    # Ngôn ngữ bình luận từ TikTok khác tiếng Việt (loại 'un'/'und'/'unknown'/'')
    if lang and lang not in ("vi", "vn", "vi-vn", "un", "und", "unknown", "none"):
        return NationalityAssessment(
            status="foreign_confirmed",
            reason=f"comment_lang:{lang}",
            detected_country=_LANG_DEFAULT_COUNTRY.get(lang, lang.upper()),
            detected_language=lang,
        )

    # Cụm từ tiếng Anh / quốc tế rõ ràng trong bio hoặc comment
    foreign_word_hits = [t for t in _tokenize_latin(f"{bio} {comment}") if t in _FOREIGN_LATIN_WORDS]
    if len(set(foreign_word_hits)) >= 2:
        return NationalityAssessment(
            status="foreign_confirmed",
            reason=f"foreign_words:{','.join(sorted(set(foreign_word_hits))[:3])}",
            detected_country=_LANG_DEFAULT_COUNTRY.get(lang, "EN/Global"),
            detected_language=lang or "en",
        )

    # Cụm CDN US / EU trên avatar
    lower_avatar = (avatar_url or "").lower()
    for cdn_hint, cdn_country in _NON_SEA_CDN_HINTS:
        if cdn_hint in lower_avatar:
            return NationalityAssessment(
                status="foreign_confirmed",
                reason=f"cdn:{cdn_hint}",
                detected_country=cdn_country,
                detected_language=lang,
            )

    # Nếu chỉ có 1 từ tiếng Việt đơn lẻ trong tên/comment -> đánh dấu nghi ngờ VN
    if len(vn_hits) == 1:
        return NationalityAssessment(
            status="vietnamese",
            reason=f"vn_word:{vn_hits[0]}",
            detected_country="VN",
            detected_language="vi",
        )

    return NationalityAssessment(
        status="unknown",
        reason="insufficient_signals",
        detected_language=lang,
    )


def matches_foreign_filter(
    assessment: NationalityAssessment,
    mode: str = "exclude_vn",
) -> bool:
    """
    Chế độ lọc quốc tịch:
      - 'all': không lọc
      - 'exclude_vn': loại user Việt Nam, giữ 'foreign_confirmed' và 'unknown'
      - 'foreign_strict': CHỈ giữ user có bằng chứng rõ ràng là nước ngoài ('foreign_confirmed')
    """
    normalized = (mode or "all").strip().lower()
    if normalized == "all":
        return True
    if normalized == "exclude_vn":
        return assessment.status != "vietnamese"
    if normalized == "foreign_strict":
        return assessment.status == "foreign_confirmed"
    raise ValueError(f"Chế độ lọc quốc tịch không hợp lệ: {mode}")
