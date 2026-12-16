from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

# 1. Ký tự ĐỘC QUYỀN 100% của Tiếng Việt (dấu móc ơ/ư, dấu trăng ă, chữ đ, dấu hỏi, dấu nặng, dấu mũ+thanh)
# Tuyệt đối KHÔNG chứa dấu sắc/huyền/ngã/mũ đơn (á, à, ã, é, è, ê, í, ì, ó, ò, õ, ô, ú, ù) vốn dùng chung ở Tây Ban Nha, Bồ Đào Nha, Pháp, Ý!
_STRICT_VN_DIACRITICS_RE = re.compile(
    r"[ăđơưĂĐƠƯ"
    r"ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủũứừửữựỳỵỷỹ"
    r"ẠẢẤẦẨẪẬẮẰẲẴẶẸẺẼẾỀỂỄỆỈỊỌỎỐỒỔỖỘỚỜỞỠỢỤỦŨỨỪỬỮỰỲỴỶỸ]"
)

# Các âm tiết tiếng Việt dùng dấu đơn (sắc/huyền/mũ) không bao giờ trùng từ Tây Ban Nha/Pháp/Bồ
_VN_SINGLE_ACCENT_WORD_RE = re.compile(
    r"\b(quá|nhé|nè|bé|xíu|gấu|mấy|thế|với|của|nữa|rồi|chứ|đó|nào|vậy|lắm|trời|ngủ|muốn|biết|thích)\b",
    re.IGNORECASE,
)

# Từ đặc trưng Tây Ban Nha / Bồ Đào Nha / Pháp / Ý để bảo vệ đại gia Âu-Mỹ Latinh có dấu á, é, í, ó, ú, ñ, ç
_ROMANCE_HINT_RE = re.compile(
    r"[¿¡ñÑçÇ]|"
    r"\b(josé|maría|sebastián|ángel|angélica|cortés|sánchez|rémy|andrés|raúl|méxico|perú|panamá|"
    r"corazón|más|está|estás|sí|hola|gracias|hermosa|linda|bonita|amor|vida|dios|bendiciones|"
    r"você|não|são|coração|obrigado|obrigada|muito|tudo|bem|segue|"
    r"très|bonjour|merci|avec|pour|côté)\b",
    re.IGNORECASE,
)

# Bảng chuyển tự các ký tự kiểu (Canadian Syllabics / Small Caps) hay dùng trong nickname đại gia (VD: ᗪᑌᗷᗩI -> DUBAI)
_FANCY_TRANSLIT = str.maketrans(
    {
        "ᗪ": "D", "ᑌ": "U", "ᗷ": "B", "ᗩ": "A", "I": "I",
        "ᴀ": "a", "ʙ": "b", "ᴄ": "c", "ᴅ": "d", "ᴇ": "e", "ꜰ": "f", "ɢ": "g",
        "ʜ": "h", "ɪ": "i", "ᴊ": "j", "ᴋ": "k", "ʟ": "l", "ᴍ": "m", "ɴ": "n",
        "ᴏ": "o", "ᴘ": "p", "ꞯ": "q", "ʀ": "r", "ꜱ": "s", "ᴛ": "t", "ᴜ": "u",
        "ᴠ": "v", "ᴡ": "w", "ʏ": "y", "ᴢ": "z",
    }
)

# Các hệ chữ viết nước ngoài — CHỈ khớp chữ cái thật (loại chữ số/ký tự trang trí như ۶ৎ hay ๖ۣۜ)
_FOREIGN_SCRIPT_RANGES: list[tuple[str, re.Pattern[str]]] = [
    ("cjk_han", re.compile(r"[\u4e00-\u9fff\u3400-\u4dbf]")),
    ("japanese_kana", re.compile(r"[\u3041-\u3096\u30a1-\u30fa]")),
    ("korean_hangul", re.compile(r"[\uac00-\ud7af]")),
    ("thai", re.compile(r"[\u0e01-\u0e2e]")),
    ("arabic", re.compile(r"[\u0621-\u063a\u0641-\u064a]")),
    ("cyrillic", re.compile(r"[\u0410-\u044f\u0401\u0451]")),
    ("devanagari", re.compile(r"[\u0904-\u0939]")),
    ("khmer", re.compile(r"[\u1780-\u17a2]")),
    ("lao", re.compile(r"[\u0e81-\u0eae]")),
    ("myanmar", re.compile(r"[\u1000-\u1021]")),
    ("greek", re.compile(r"[\u0391-\u03c9]")),
    ("hebrew", re.compile(r"[\u05d0-\u05ea]")),
]

_FLAG_EMOJI_RE = re.compile(r"[\U0001F1E6-\U0001F1FF]{2}")

# Cụm từ/tiền tố Việt Nam độ chính xác cực cao (an toàn khi khớp trong handle không dấu)
_VN_SAFE_SUBSTRINGS = (
    "nguyen", "huynh", "phuong", "quynh", "truong", "vietnam",
    "saigon", "hanoi", "danang", "haiphong", "cantho", "tphcm",
    "doimoi", "dhieu", "nglinh", "utmi", "chukhi", "huyentrang", "minhanh",
    "vietcombank", "techcombank", "mbbank",
)

# Họ/tên tiếng Việt cần kiểm tra theo ranh giới token (tránh 'tuan' khớp Antuan, 'linh' khớp Paulinho, 'trang' khớp Stranger, 'hieu' khớp Mathieu)
_VN_STRONG_BOUNDED_RE = re.compile(
    r"(?:^|[^a-z])("
    r"nguyen|tran|pham|huynh|hoang|vuong|truong|duong|doan|bui|dinh|"
    r"ngoc|thao|huyen|phuong|quynh|trinh|minh|khoa|thuy|nhung|khanh|"
    r"tuyet|thinh|khang|phuc|quang|cuong|thuong|nguyet|"
    r"vietnam|saigon|hanoi|danang|tphcm|zalo|xinchao|camon"
    r")(?:$|[^a-z])",
    re.IGNORECASE,
)

# Tín hiệu liên lạc / số ĐT Việt Nam (+84, zalo.me)
_VN_CONTACT_RE = re.compile(r"(?:\+84\s*\d{8,10}\b|zalo\.me/|(?<![a-z])zalo\s*[:.\-]?\s*0\d{8,10})", re.IGNORECASE)

# Từ tiếng Việt không dấu (ĐÃ LOẠI BỎ các từ trùng tiếng Anh/Tây Ban Nha/Bồ Đào Nha như my, ve, ban, hang, dat, chi, di, em, co, ne, oi)
_VN_UNACCENTED_WORDS = {
    "nguyen", "tran", "pham", "huynh", "hoang", "vuong", "truong", "duong", "doan",
    "bui", "dinh", "ngoc", "thao", "linh", "huyen", "phuong", "quynh", "trinh",
    "tuan", "minh", "khoa", "hieu", "thanh", "thuy", "nhung", "khanh",
    "trang", "vyvy", "tuyet", "ngan", "thinh", "khang", "phuc",
    "quang", "cuong", "hoai", "thuong", "nhi", "diem", "trung",
    "vietnam", "viet", "saigon", "hanoi", "danang", "haiphong", "cantho", "tphcm",
    "xinh", "dep", "yeu", "khong", "khum", "chao", "camon", "xinchao",
    "troi", "nhe", "nha", "qua", "luon", "roi", "duoc", "nguoi",
    "doimoi", "giau", "ngheo", "buon", "vui", "cung", "chuc", "ngon", "choi",
}

_VN_BIGRAMS = (
    "xin chao", "cam on", "xinh qua", "de thuong", "troi oi",
    "khong duoc", "ngu ngon", "chuc mung", "anh em", "viet nam", "gia minh",
)

# Địa danh / quốc gia / thành phố đặc trưng (chỉ cần 1 từ khớp là xác nhận ngay quốc gia!)
_GEO_COUNTRY_TOKENS: dict[str, str] = {
    "dubai": "AE", "uae": "AE", "abudhabi": "AE",
    "riyadh": "SA", "jeddah": "SA", "saudi": "SA",
    "qatar": "QA", "doha": "QA", "kuwait": "KW", "bahrain": "BH", "oman": "OM",
    "usa": "US", "america": "US", "texas": "US", "california": "US", "nyc": "US",
    "miami": "US", "chicago": "US", "florida": "US", "atlanta": "US", "vegas": "US",
    "canada": "CA", "toronto": "CA", "vancouver": "CA", "montreal": "CA",
    "london": "GB", "england": "GB", "manchester": "GB", "scotland": "GB",
    "australia": "AU", "sydney": "AU", "melbourne": "AU",
    "germany": "DE", "berlin": "DE", "munich": "DE", "deutschland": "DE",
    "france": "FR", "paris": "FR", "lyon": "FR",
    "spain": "ES", "madrid": "ES", "barcelona": "ES", "espana": "ES",
    "italy": "IT", "italia": "IT", "roma": "IT", "milano": "IT",
    "mexico": "MX", "cdmx": "MX", "monterrey": "MX", "guadalajara": "MX",
    "colombia": "CO", "bogota": "CO", "medellin": "CO",
    "chile": "CL", "santiago": "CL", "argentina": "AR", "peru": "PE", "ecuador": "EC",
    "brazil": "BR", "brasil": "BR", "saopaulo": "BR",
    "japan": "JP", "tokyo": "JP", "osaka": "JP",
    "korea": "KR", "seoul": "KR", "busan": "KR",
    "taiwan": "TW", "taipei": "TW", "hongkong": "HK",
    "singapore": "SG", "malaysia": "MY", "kualalumpur": "MY",
    "indonesia": "ID", "jakarta": "ID", "bali": "ID",
    "philippines": "PH", "manila": "PH", "cebu": "PH",
    "thailand": "TH", "bangkok": "TH", "phuket": "TH",
    "turkey": "TR", "turkiye": "TR", "istanbul": "TR",
    "russia": "RU", "moscow": "RU", "poland": "PL", "warsaw": "PL",
}

_PHONE_PREFIX_RE: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"(?<!\d)\+971[\s\-]?\d{7,10}"), "AE"),
    (re.compile(r"(?<!\d)\+966[\s\-]?\d{7,10}"), "SA"),
    (re.compile(r"(?<!\d)\+81[\s\-]?\d{8,11}"), "JP"),
    (re.compile(r"(?<!\d)\+82[\s\-]?\d{8,11}"), "KR"),
    (re.compile(r"(?<!\d)\+66[\s\-]?\d{7,10}"), "TH"),
    (re.compile(r"(?<!\d)\+62[\s\-]?\d{8,12}"), "ID"),
    (re.compile(r"(?<!\d)\+60[\s\-]?\d{7,11}"), "MY"),
    (re.compile(r"(?<!\d)\+63[\s\-]?\d{8,11}"), "PH"),
    (re.compile(r"(?<!\d)\+65[\s\-]?\d{7,9}"), "SG"),
    (re.compile(r"(?<!\d)\+44[\s\-]?\d{8,11}"), "GB"),
    (re.compile(r"(?<!\d)\+49[\s\-]?\d{8,12}"), "DE"),
    (re.compile(r"(?<!\d)\+33[\s\-]?\d{8,11}"), "FR"),
    (re.compile(r"(?<!\d)\+34[\s\-]?\d{8,11}"), "ES"),
    (re.compile(r"(?<!\d)\+52[\s\-]?\d{8,11}"), "MX"),
    (re.compile(r"(?<!\d)\+55[\s\-]?\d{8,12}"), "BR"),
    (re.compile(r"(?<!\d)\+61[\s\-]?\d{8,11}"), "AU"),
]

# Từ vựng đa ngôn ngữ (Bio & Comment) ánh xạ sang nhóm quốc gia
_MULTILANG_LEXICONS: list[tuple[str, str, set[str]]] = [
    ("ES/LatAm", "es", {
        "hola", "gracias", "hermosa", "bonita", "linda", "guapa", "mucho", "siempre",
        "bendiciones", "corazon", "amigo", "amiga", "feliz", "buenos", "noches", "dias",
        "quiero", "amo", "vida", "familia", "musica", "latino", "latina",
    }),
    ("BR/PT", "pt", {
        "obrigado", "obrigada", "muito", "lindo", "tudo", "bem", "amor", "deus",
        "familia", "brasil", "saudades", "feliz", "sempre", "voce",
    }),
    ("ID", "id", {
        "selamat", "terima", "kasih", "cantik", "banget", "kamu", "aku", "jangan",
        "semangat", "salam", "kenal", "sayang", "mantap", "keren",
    }),
    ("PH", "tl", {
        "maganda", "salamat", "mahal", "kamusta", "kumusta", "ganda", "idol", "pinoy", "pinay",
    }),
    ("FR", "fr", {
        "bonjour", "merci", "beaucoup", "belle", "amour", "toujours", "bisous", "salut", "famille",
    }),
    ("DE", "de", {
        "hallo", "danke", "schon", "liebe", "guten", "morgen", "immer", "freunde",
    }),
    ("TR", "tr", {
        "merhaba", "tesekkur", "guzel", "selam", "harika", "cok", "seviyorum",
    }),
    ("ME/AR", "ar", {
        "salam", "habibi", "habibti", "mashallah", "inshallah", "shukran", "alhamdulillah",
    }),
    ("EN/Global", "en", {
        "hello", "hey", "from", "welcome", "beautiful", "pretty", "cute", "nice",
        "love", "thanks", "thank", "please", "good", "morning", "night", "awesome",
        "amazing", "great", "world", "official", "follow", "support", "friend",
        "music", "gaming", "travel", "fitness", "business", "married", "single",
        "living", "blessed", "vibes", "lover", "owner", "founder", "artist",
    }),
]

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

# CDN region chắc chắn thuộc cụm Mỹ / Châu Âu (đã loại tos-maliva trần khi đi kèm idc= ĐNÁ)
_STRICT_WESTERN_CDN_HINTS: list[tuple[str, str]] = [
    ("tiktokcdn-us.com", "US"),
    ("tos-useast5", "US"),
    ("idc=useast5", "US"),
    ("idc=useast8", "US"),
    ("tos-useast8", "US"),
    ("tiktokcdn-eu.com", "EU"),
    ("euttp", "EU"),
    ("idc=eu-", "EU"),
    ("idc=no1a", "EU"),
    ("tos-no1a", "EU"),
    ("tos-useast2a", "EU/US"),
    ("sign-va.tiktokcdn.com", "US/EU"),
]

_SEA_IDC_HINTS = ("idc=my", "idc=sg", "idc=alisg", "idc=th", "idc=id", "idc=vn", "tos-alisg")


def _normalize_text(text: str) -> str:
    if not text:
        return ""
    norm = unicodedata.normalize("NFKC", text)
    return norm.translate(_FANCY_TRANSLIT)


def _flag_to_country_code(flag: str) -> str:
    if len(flag) != 2:
        return ""
    return "".join(chr(ord(ch) - 0x1F1E6 + ord("A")) for ch in flag)


def _extract_flags(text: str) -> list[str]:
    return [_flag_to_country_code(m.group(0)) for m in _FLAG_EMOJI_RE.finditer(text)]


def _tokenize_latin(text: str) -> list[str]:
    return re.findall(r"[a-zA-Z]{2,}", _normalize_text(text).lower())


@dataclass
class NationalityAssessment:
    """
    Kết quả phân loại user Việt Nam vs nước ngoài.

    status:
      - 'foreign_confirmed': Có bằng chứng rõ ràng là người nước ngoài
      - 'vietnamese': Có dấu hiệu rõ ràng là người Việt Nam
      - 'unknown': Chưa đủ dữ liệu để khẳng định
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
    account_region: str = "",
) -> NationalityAssessment:
    """Phân loại user là người nước ngoài hay Việt Nam với độ chính xác cao."""
    raw_text_fields = " ".join(part for part in (nickname, bio, comment) if part).strip()
    raw_all_text = " ".join(part for part in (username, nickname, bio, comment) if part).strip()
    norm_all = _normalize_text(raw_all_text)
    norm_handle = _normalize_text(f"{username} {nickname}").lower()
    lang = (comment_language or "").strip().lower()
    acc_reg = (account_region or "").strip().upper()

    # 0. Nếu TikTok profile trả trực tiếp user.region chuẩn ISO 2 ký tự
    if len(acc_reg) == 2 and acc_reg.isalpha():
        if acc_reg == "VN":
            return NationalityAssessment(
                status="vietnamese",
                reason="tiktok_region:VN",
                detected_country="VN",
                detected_language=lang or "vi",
            )
        return NationalityAssessment(
            status="foreign_confirmed",
            reason=f"tiktok_region:{acc_reg}",
            detected_country=acc_reg,
            detected_language=lang,
        )

    # 1. Cờ quốc gia rõ ràng
    flags = _extract_flags(raw_all_text)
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

    # 2. Ký tự ĐỘC QUYỀN Tiếng Việt (ă, đ, ơ, ư, dấu hỏi, dấu nặng, mũ+thanh)
    if _STRICT_VN_DIACRITICS_RE.search(raw_text_fields):
        return NationalityAssessment(
            status="vietnamese",
            reason="vietnamese_diacritics",
            detected_country="VN",
            detected_language="vi",
        )

    if _VN_CONTACT_RE.search(norm_all):
        return NationalityAssessment(
            status="vietnamese",
            reason="vn_contact:+84/zalo",
            detected_country="VN",
            detected_language="vi",
        )

    # 3. Tiền tố / họ tên Việt Nam chắc chắn (ưu tiên chạy TRƯỚC CDN/comment_lang để chặn nick Việt dùng CDN maliva hoặc chat 'hi')
    for safe_sub in _VN_SAFE_SUBSTRINGS:
        if safe_sub in norm_handle:
            return NationalityAssessment(
                status="vietnamese",
                reason=f"vn_handle_hint:{safe_sub}",
                detected_country="VN",
                detected_language="vi",
            )

    bounded_m = _VN_STRONG_BOUNDED_RE.search(norm_handle)
    if bounded_m and not flags:
        return NationalityAssessment(
            status="vietnamese",
            reason=f"vn_name:{bounded_m.group(1).lower()}",
            detected_country="VN",
            detected_language="vi",
        )

    low_norm_all = norm_all.lower()
    for bg in _VN_BIGRAMS:
        if bg in low_norm_all:
            return NationalityAssessment(
                status="vietnamese",
                reason=f"vn_phrase:{bg}",
                detected_country="VN",
                detected_language="vi",
            )

    if not _ROMANCE_HINT_RE.search(raw_text_fields) and _VN_SINGLE_ACCENT_WORD_RE.search(raw_text_fields):
        return NationalityAssessment(
            status="vietnamese",
            reason="vn_accented_word",
            detected_country="VN",
            detected_language="vi",
        )

    tokens = _tokenize_latin(norm_all)
    vn_hits = [t for t in tokens if t in _VN_UNACCENTED_WORDS]
    if len(set(vn_hits)) >= 2 and not flags:
        return NationalityAssessment(
            status="vietnamese",
            reason=f"vn_words:{','.join(sorted(set(vn_hits))[:3])}",
            detected_country="VN",
            detected_language="vi",
        )

    # 4. Kiểm tra các dấu hiệu CHẮC CHẮN LÀ NGƯỜI NƯỚC NGOÀI
    foreign_flags = [code for code in flags if code and code != "VN"]
    if foreign_flags:
        return NationalityAssessment(
            status="foreign_confirmed",
            reason=f"flag:{foreign_flags[0]}",
            detected_country=foreign_flags[0],
            detected_language=lang,
        )

    for script_name, pattern in _FOREIGN_SCRIPT_RANGES:
        if len(pattern.findall(raw_text_fields)) >= 2:
            default_country, default_lang = _SCRIPT_DEFAULT_COUNTRY.get(script_name, ("", ""))
            return NationalityAssessment(
                status="foreign_confirmed",
                reason=f"script:{script_name}",
                detected_country=default_country,
                detected_language=lang or default_lang,
            )

    # Từ khóa Tây Ban Nha / Bồ Đào Nha / Pháp có dấu (José, Sebastián, Angélica, Rémy, corazón, São...)
    romance_m = _ROMANCE_HINT_RE.search(raw_text_fields)
    if romance_m:
        tok = romance_m.group(0).lower()
        rc = "BR/PT" if tok in ("você", "não", "são", "coração", "obrigado", "obrigada", "muito", "segue") or "ç" in tok else (
            "FR" if tok in ("très", "bonjour", "merci", "avec", "pour", "côté", "rémy") else "ES/LatAm"
        )
        rl = "pt" if rc == "BR/PT" else ("fr" if rc == "FR" else "es")
        return NationalityAssessment(
            status="foreign_confirmed",
            reason=f"romance_hint:{tok}",
            detected_country=rc,
            detected_language=lang or rl,
        )

    # Địa danh / thành phố / mã điện thoại quốc tế trong username, nickname, bio hoặc comment (VD: @dubai_ninja)
    for rx, p_country in _PHONE_PREFIX_RE:
        if rx.search(norm_all):
            return NationalityAssessment(
                status="foreign_confirmed",
                reason=f"phone_prefix:{p_country}",
                detected_country=p_country,
                detected_language=lang,
            )

    for tok in tokens:
        if tok in _GEO_COUNTRY_TOKENS:
            return NationalityAssessment(
                status="foreign_confirmed",
                reason=f"geo:{tok}",
                detected_country=_GEO_COUNTRY_TOKENS[tok],
                detected_language=lang,
            )

    # Ngôn ngữ bình luận từ TikTok khác tiếng Việt
    if lang and lang not in ("vi", "vn", "vi-vn", "un", "und", "unknown", "none"):
        return NationalityAssessment(
            status="foreign_confirmed",
            reason=f"comment_lang:{lang}",
            detected_country=_LANG_DEFAULT_COUNTRY.get(lang, lang.upper()),
            detected_language=lang,
        )

    # Từ vựng đa ngôn ngữ trong bio + comment + nickname
    bio_cmt_tokens = set(_tokenize_latin(f"{nickname} {bio} {comment}"))
    for lex_country, lex_lang, lex_words in _MULTILANG_LEXICONS:
        hits = sorted(bio_cmt_tokens.intersection(lex_words))
        if len(hits) >= 2:
            return NationalityAssessment(
                status="foreign_confirmed",
                reason=f"foreign_words:{','.join(hits[:3])}",
                detected_country=_LANG_DEFAULT_COUNTRY.get(lang, lex_country),
                detected_language=lang or lex_lang,
            )

    # Cụm CDN US / EU nghiêm ngặt (chặn trường hợp có tham số idc= Đông Nam Á)
    lower_avatar = (avatar_url or "").lower()
    if lower_avatar and not any(sea in lower_avatar for sea in _SEA_IDC_HINTS):
        for cdn_hint, cdn_country in _STRICT_WESTERN_CDN_HINTS:
            if cdn_hint in lower_avatar and not vn_hits:
                return NationalityAssessment(
                    status="foreign_confirmed",
                    reason=f"cdn:{cdn_hint}",
                    detected_country=cdn_country,
                    detected_language=lang,
                )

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


# ==================== Phân loại Giới tính đa tín hiệu (Nam / Nữ / Chưa rõ) ====================

_MALE_EMOJI_RE = re.compile(r"[\u2642🧔‍♂🤴🤵‍♂👨‍🦱👨‍🦰👨‍🦳👨‍🦲]")
_FEMALE_EMOJI_RE = re.compile(r"[\u2640👸🤰🤱💃💅💄👰‍♀👩‍🦱👩‍🦰]")

_MALE_BIO_RE = re.compile(
    r"\b(he/him|father|dad|daddy|husband|boyfriend|king|prince|brother|bro|gentleman|mr|sir|papa|padre|esposo|marido|남자|오빠|형|男性|男|ชาย|หนุ่ม)\b",
    re.IGNORECASE,
)
_FEMALE_BIO_RE = re.compile(
    r"\b(she/her|mother|mom|mommy|wife|girlfriend|queen|princess|sister|lady|mrs|miss|mama|madre|esposa|여자|언니|누나|女性|女|หญิง|สาว)\b",
    re.IGNORECASE,
)

_MALE_GIVEN_NAMES = {
    "john", "michael", "mike", "david", "james", "robert", "william", "richard", "thomas", "charles",
    "daniel", "matthew", "matt", "anthony", "mark", "donald", "steven", "steve", "paul", "andrew",
    "joshua", "josh", "kenneth", "kevin", "brian", "george", "timothy", "ronald", "edward", "jason",
    "jeffrey", "ryan", "jacob", "gary", "nicholas", "nick", "eric", "jonathan", "stephen", "larry",
    "justin", "scott", "brandon", "benjamin", "samuel", "gregory", "alexander", "frank", "patrick",
    "jack", "dennis", "jerry", "tyler", "aaron", "henry", "adam", "douglas", "nathan", "peter",
    "zachary", "kyle", "walter", "harold", "jeremy", "ethan", "carl", "keith", "roger", "gerald",
    "christian", "terry", "sean", "arthur", "austin", "noah", "lawrence", "jesse", "joe", "bryan",
    "billy", "jordan", "albert", "dylan", "bruce", "willie", "gabriel", "logan", "alan", "juan",
    "wayne", "elijah", "randy", "roy", "vincent", "ralph", "eugene", "russell", "bobby", "mason",
    "philip", "louis", "jose", "carlos", "luis", "miguel", "jorge", "pedro", "alejandro", "diego",
    "fernando", "sergio", "pablo", "andres", "raul", "ricardo", "eduardo", "javier", "roberto",
    "manuel", "francisco", "antonio", "rafael", "hector", "oscar", "arturo", "enrique", "alberto",
    "mario", "victor", "cesar", "ruben", "ivan", "sebastian", "mateo", "santiago", "nicolas",
    "lucas", "thiago", "joao", "paulo", "gustavo", "felipe", "bruno", "rodrigo", "marcelo", "leandro",
    "pierre", "jean", "luc", "marc", "antoine", "julien", "laurent", "remy", "mathieu", "olivier",
    "hans", "klaus", "stefan", "markus", "andreas", "lukas", "maximilian", "felix", "florian",
    "marco", "luca", "matteo", "lorenzo", "alessandro", "giuseppe", "giovanni", "stefano", "fabio",
    "ahmed", "mohammed", "muhammad", "mohamed", "ali", "omar", "hassan", "hussein", "khalid",
    "abdullah", "tariq", "youssef", "ibrahim", "faisal", "salman", "saeed", "majid", "rashid",
    "mehmet", "mustafa", "ahmet", "emre", "burak", "murat", "serkan", "hakan",
    "ivan", "dmitry", "sergey", "alexei", "alexey", "andrey", "vladimir", "nikolai", "pavel", "maxim",
    "kenji", "takashi", "hiroshi", "taro", "yuki", "daiki", "kenta", "ryo", "sho", "ren", "haruto",
    "minsoo", "junho", "jihoon", "hyun", "sung", "dong", "tae",
    "somchai", "nattawut", "natthawut", "kittisak", "budi", "agus", "rizky", "andi", "wahyu",
}

_FEMALE_GIVEN_NAMES = {
    "mary", "patricia", "jennifer", "linda", "elizabeth", "barbara", "susan", "jessica", "sarah",
    "karen", "lisa", "nancy", "betty", "margaret", "sandra", "ashley", "kimberly", "emily", "donna",
    "michelle", "carol", "amanda", "melissa", "deborah", "stephanie", "rebecca", "sharon", "laura",
    "cynthia", "kathleen", "amy", "angela", "shirley", "anna", "brenda", "pamela", "emma", "nicole",
    "helen", "samantha", "katherine", "christine", "debra", "rachel", "carolyn", "janet", "catherine",
    "maria", "heather", "diane", "ruth", "julie", "olivia", "joyce", "virginia", "victoria", "kelly",
    "lauren", "christina", "joan", "evelyn", "judith", "megan", "andrea", "cheryl", "hannah",
    "jacqueline", "martha", "gloria", "teresa", "ann", "sara", "madison", "frances", "kathryn",
    "janice", "jean", "abigail", "alice", "judy", "sophia", "grace", "denise", "amber", "doris",
    "marilyn", "danielle", "beverly", "isabella", "theresa", "diana", "natalie", "brittany",
    "charlotte", "marie", "kayla", "alexis", "lori", "claudia", "sofia", "camila", "valentina",
    "lucia", "paula", "elena", "carmen", "rosa", "ana", "isabel", "daniela", "gabriela", "alejandra",
    "adriana", "angelica", "fernanda", "natalia", "mariana", "carolina", "juliana", "beatriz",
    "larissa", "amanda", "bruna", "leticia", "ellen", "chloe", "sophie", "camille", "lea", "manon",
    "julie", "celine", "amelie", "claire", "giulia", "chiara", "francesca", "martina", "alessia",
    "fatima", "aisha", "layla", "noor", "mariam", "zainab", "salma", "yasmin", "amira",
    "elena", "olga", "natalia", "irina", "svetlana", "tatiana", "ekaterina", "anna", "arina",
    "sakura", "yui", "hina", "aoi", "rin", "mio", "nanami", "ayaka", "haruka", "misaki",
    "jiyeon", "soojin", "minji", "yuna", "siti", "putri", "dewi", "ayu", "nana", "ploy", "pim",
}


def estimate_user_gender(username: str = "", nickname: str = "", bio: str = "") -> str:
    """Dự đoán giới tính ('male' | 'female' | 'unknown') từ biểu tượng, bio và tên riêng quốc tế."""
    combined = f"{nickname} {bio}"
    has_m_emoji = bool(_MALE_EMOJI_RE.search(combined))
    has_f_emoji = bool(_FEMALE_EMOJI_RE.search(combined))
    if has_m_emoji and not has_f_emoji:
        return "male"
    if has_f_emoji and not has_m_emoji:
        return "female"

    norm_bio = _normalize_text(combined)
    has_m_bio = bool(_MALE_BIO_RE.search(norm_bio))
    has_f_bio = bool(_FEMALE_BIO_RE.search(norm_bio))
    if has_m_bio and not has_f_bio:
        return "male"
    if has_f_bio and not has_m_bio:
        return "female"

    # Kiểm tra token tên đầu trong nickname và username
    tokens = _tokenize_latin(f"{nickname} {username}")
    for tok in tokens[:4]:
        if tok in _MALE_GIVEN_NAMES and tok not in _FEMALE_GIVEN_NAMES:
            return "male"
        if tok in _FEMALE_GIVEN_NAMES and tok not in _MALE_GIVEN_NAMES:
            return "female"

    return "unknown"
