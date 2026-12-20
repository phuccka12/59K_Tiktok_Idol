from __future__ import annotations

import csv
import json
from pathlib import Path
from types import SimpleNamespace

from openpyxl import load_workbook
from TikTokLive.proto import BadgeSceneType, BadgeStruct, CombineBadgeStruct, PrivilegeLogExtra
from TikTokLiveProto.v3.webcast.model import UserHonor
from TikTokLiveProto.v3.webcast.model.base import ImageModel
from TikTokLiveProto.v3.webcast.model.base.user import FollowInfo, User

from src.clipboard_watcher import extract_tiktok_usernames_from_text
from src.discoverer import (
    DiscoveredLiveRoom,
    extract_live_usernames_from_hrefs,
    extract_rooms_from_feed_json,
    save_discovered_to_idols_file,
)
from src.enricher import _merge_public_data, _parse_public_profile_html
from src.extractor import (
    extract_cohost_opponents,
    extract_contacts_from_bio,
    extract_fan_club_level,
    extract_gifter_level,
    extract_pk_opponents,
    extract_user_profile,
    matches_level_range,
    normalize_tiktok_username,
)
from src.foreign_filter import classify_user_nationality, matches_foreign_filter
from src.models import UserProfile
from src.storage import ProfileStorage


def test_normalize_tiktok_username() -> None:
    assert normalize_tiktok_username("@idol_vn") == "idol_vn"
    assert normalize_tiktok_username("idol_vn") == "idol_vn"
    assert normalize_tiktok_username("https://www.tiktok.com/@idol_vn/live") == "idol_vn"
    assert normalize_tiktok_username("https://www.tiktok.com/@idol_vn?lang=vi") == "idol_vn"
    assert normalize_tiktok_username("tiktok.com/@idol_vn/live") == "idol_vn"
    assert normalize_tiktok_username("   ") == ""


def test_matches_level_range_21_to_27() -> None:
    assert matches_level_range(None, 21, 27) is False
    assert matches_level_range(20, 21, 27) is False
    assert matches_level_range(21, 21, 27) is True
    assert matches_level_range(24, 21, 27) is True
    assert matches_level_range(27, 21, 27) is True
    assert matches_level_range(28, 21, 27) is False


def test_extract_profile_from_real_v3_proto_user_grade_badge() -> None:
    user = User(
        id=123456789,
        display_id="vip_viewer_25",
        nickname="VIP Viewer 25",
        bio_description="Thich xem live idol",
        sec_uid="MS4wLjABAAAA_test",
        verified=False,
        follow_info=FollowInfo(follower_count=1500, following_count=120),
        avatar_large=ImageModel(url_list=["https://cdn.example.com/avatar.jpg"]),
        badge_list=[
            BadgeStruct(
                scene_type=BadgeSceneType.USER_GRADE,
                privilege_log_extra=PrivilegeLogExtra(level="25"),
            ),
            BadgeStruct(
                scene_type=BadgeSceneType.FANS,
                privilege_log_extra=PrivilegeLogExtra(level="12"),
            ),
            BadgeStruct(
                scene_type=BadgeSceneType.ADMIN,
            ),
        ],
    )

    level, source = extract_gifter_level(user)
    assert level == 25
    assert "user_grade" in source
    assert extract_fan_club_level(user) == 12

    profile = extract_user_profile(user, idol_username="idol_abc", event_type="join")
    assert profile is not None
    assert profile.user_id == "123456789"
    assert profile.username == "vip_viewer_25"
    assert profile.nickname == "VIP Viewer 25"
    assert profile.profile_url == "https://www.tiktok.com/@vip_viewer_25"
    assert profile.gifter_level == 25
    assert profile.fan_club_level == 12
    assert profile.follower_count == 1500
    assert profile.following_count == 120
    assert profile.avatar_url == "https://cdn.example.com/avatar.jpg"
    assert profile.is_moderator is True
    assert matches_level_range(profile.gifter_level, 21, 27) is True


def test_extract_gifter_level_from_combine_badge_and_pay_grade() -> None:
    user_combine = User(
        id=222,
        display_id="viewer_combine",
        badge_list=[
            BadgeStruct(
                scene_type=BadgeSceneType.USER_GRADE,
                combine=CombineBadgeStruct(str="27"),
            )
        ],
    )
    lvl_c, src_c = extract_gifter_level(user_combine)
    assert lvl_c == 27
    assert "combine.str" in src_c

    user_pay = User(
        id=333,
        display_id="viewer_pay_grade",
        pay_grade=UserHonor(level=21),
    )
    lvl_p, src_p = extract_gifter_level(user_pay)
    assert lvl_p == 21
    assert src_p == "pay_grade.level"

    # Trường hợp tương thích schema cũ (badge_scene + log_extra)
    legacy_user = SimpleNamespace(
        id=444,
        unique_id="legacy_23",
        badges=[
            SimpleNamespace(
                badge_scene="BADGE_SCENE_TYPE_USER_GRADE",
                log_extra=SimpleNamespace(level="23"),
            )
        ],
    )
    lvl_l, _ = extract_gifter_level(legacy_user)
    assert lvl_l == 23


def test_extract_pk_opponents() -> None:
    fake_event = SimpleNamespace(
        anchors_info=[
            SimpleNamespace(
                value=SimpleNamespace(
                    user=SimpleNamespace(display_id="idol_goc", room_id=1001)
                )
            ),
            SimpleNamespace(
                value=SimpleNamespace(
                    user=SimpleNamespace(display_id="idol_pk_doi_thu", room_id=2002)
                )
            ),
            SimpleNamespace(
                value=SimpleNamespace(
                    user=SimpleNamespace(display_id="idol_pk_doi_thu", room_id=2002)
                )
            ),
        ]
    )
    opponents = extract_pk_opponents(fake_event, current_idol="@idol_goc")
    assert opponents == [("idol_pk_doi_thu", 2002)]


def test_public_profile_html_enrichment() -> None:
    payload = {
        "__DEFAULT_SCOPE__": {
            "webapp.user-detail": {
                "userInfo": {
                    "user": {
                        "nickname": "Ten Moi",
                        "signature": "Bio cong khai",
                        "secUid": "SEC_123",
                        "avatarLarger": "https://cdn.example.com/large.jpg",
                        "verified": True,
                    },
                    "stats": {
                        "followerCount": 9876,
                        "followingCount": 54,
                        "heartCount": 123456,
                        "videoCount": 42,
                    },
                }
            }
        }
    }
    html = (
        '<html><head><script id="__UNIVERSAL_DATA_FOR_REHYDRATION__" type="application/json">'
        + json.dumps(payload)
        + "</script></head></html>"
    )
    parsed = _parse_public_profile_html(html)
    assert parsed is not None

    profile = UserProfile(user_id="1", username="demo_user", gifter_level=22)
    _merge_public_data(profile, parsed)
    assert profile.bio == "Bio cong khai"
    assert profile.follower_count == 9876
    assert profile.heart_count == 123456
    assert profile.video_count == 42
    assert profile.verified is True


def test_storage_upsert_dedupe_and_exports(tmp_path: Path) -> None:
    db_path = tmp_path / "users.db"
    storage = ProfileStorage(db_path)
    try:
        p1 = UserProfile(
            user_id="1001",
            username="viewer_a",
            nickname="Viewer A",
            gifter_level=22,
            follower_count=500,
            idol_username="idol_1",
            event_type="join",
        )
        is_new, _ = storage.upsert(p1)
        assert is_new is True

        # Cùng user xuất hiện ở phòng idol_2 với level tăng lên 23 -> merge không tạo dòng trùng
        p1_again = UserProfile(
            user_id="1001",
            username="viewer_a",
            nickname="Viewer A",
            gifter_level=23,
            bio="Hello world",
            idol_username="idol_2",
            event_type="comment",
        )
        is_new2, merged = storage.upsert(p1_again)
        assert is_new2 is False
        assert merged.gifter_level == 23
        assert merged.seen_count == 2
        assert merged.bio == "Hello world"
        assert "idol_1" in merged.idol_username and "idol_2" in merged.idol_username

        # Thêm user cấp 26
        p2 = UserProfile(
            user_id="1002",
            username="viewer_b",
            nickname="Viewer B",
            gifter_level=26,
            follower_count=2000,
            idol_username="idol_1",
            event_type="gift",
        )
        storage.upsert(p2)

        stats = storage.get_stats()
        assert stats["total_users"] == 2
        assert stats["by_level"] == {23: 1, 26: 1}
        assert stats["by_idol"]["idol_1"] == 2
        assert stats["by_idol"]["idol_2"] == 1

        exported = storage.export_all(tmp_path, "test_out", min_level=21, max_level=27)
        assert exported["csv"].exists()
        assert exported["json"].exists()
        assert exported["xlsx"].exists()

        # Kiểm tra CSV
        with exported["csv"].open("r", encoding="utf-8-sig") as f:
            csv_rows = list(csv.DictReader(f))
        assert len(csv_rows) == 2
        assert csv_rows[0]["username"] == "viewer_b"  # sort gifter_level DESC

        # Kiểm tra JSON
        json_rows = json.loads(exported["json"].read_text(encoding="utf-8"))
        assert len(json_rows) == 2

        # Kiểm tra Excel + hyperlink
        wb = load_workbook(exported["xlsx"])
        ws = wb.active
        assert ws.max_row == 3  # 1 header + 2 rows
        headers = [cell.value for cell in ws[1]]
        url_col = headers.index("profile_url") + 1
        assert ws.cell(row=2, column=url_col).hyperlink is not None
    finally:
        storage.close()


def test_foreign_nationality_classifier() -> None:
    # Người Việt Nam thực tế bắt được trước đó -> phải bị nhận diện là vietnamese
    vn1 = classify_user_nationality(username="iee.1910", nickname="💄doimoixinh💋")
    assert vn1.status == "vietnamese"
    assert matches_foreign_filter(vn1, "foreign_strict") is False
    assert matches_foreign_filter(vn1, "exclude_vn") is False

    vn2 = classify_user_nationality(username="dhieu5928_", nickname="🦅🍽️🐛")
    assert vn2.status == "vietnamese"

    vn3 = classify_user_nationality(username="abc999", nickname="Alex", comment="xinh quá trời", comment_language="vi")
    assert vn3.status == "vietnamese"

    # Ký tự trang trí kiểu Gen-Z Việt Nam (nơ ۶ৎ, chữ kiểu ๖ۣۜ) KHÔNG được nhận nhầm là Ả Rập / Thái
    vn_bow = classify_user_nationality(username="nglinh.zzz", nickname="nglinh ۶ৎ")
    assert vn_bow.status == "vietnamese"
    assert matches_foreign_filter(vn_bow, "foreign_strict") is False

    vn_fancy_thai = classify_user_nationality(username="utmii_9.6", nickname="๖ۣۜMii࿐")
    assert vn_fancy_thai.status == "vietnamese"
    assert matches_foreign_filter(vn_fancy_thai, "foreign_strict") is False

    # Ký tự trang trí đơn lẻ trên tên trung tính cũng không được xác nhận là nước ngoài
    fancy_unknown = classify_user_nationality(username="abc_001", nickname="๖ۣۜStar ۶ৎ")
    assert fancy_unknown.status == "unknown"
    assert matches_foreign_filter(fancy_unknown, "foreign_strict") is False

    # Người nước ngoài -> phải nhận diện là foreign_confirmed
    jp = classify_user_nationality(username="kenji_99", nickname="健二🇯🇵")
    assert jp.status == "foreign_confirmed"
    assert jp.detected_country == "JP"
    assert matches_foreign_filter(jp, "foreign_strict") is True

    kr = classify_user_nationality(username="minsoo_kr", nickname="민수")
    assert kr.status == "foreign_confirmed"
    assert "korean" in kr.reason

    ar = classify_user_nationality(username="omar77", nickname="عمر", comment="hello", comment_language="en")
    assert ar.status == "foreign_confirmed"

    en_cmt = classify_user_nationality(username="john_doe", nickname="John", comment="Hello from London", comment_language="en")
    assert en_cmt.status == "foreign_confirmed"
    assert matches_foreign_filter(en_cmt, "foreign_strict") is True

    us_cdn = classify_user_nationality(
        username="user8811",
        nickname="Mike",
        avatar_url="https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/abc.webp",
    )
    assert us_cdn.status == "foreign_confirmed"

    # User trung tính chưa đủ tín hiệu -> unknown (bị loại ở foreign_strict, giữ ở exclude_vn)
    amb = classify_user_nationality(username="user123456", nickname="✨🌙")
    assert amb.status == "unknown"
    assert matches_foreign_filter(amb, "foreign_strict") is False
    assert matches_foreign_filter(amb, "exclude_vn") is True


def test_storage_region_filtering_and_reassessment(tmp_path: Path) -> None:
    db_path = tmp_path / "region_test.db"
    storage = ProfileStorage(db_path)
    try:
        storage.upsert(
            UserProfile(
                user_id="1",
                username="kenji",
                nickname="健二🇯🇵",
                gifter_level=25,
                nationality_status="foreign_confirmed",
                detected_country="JP",
            )
        )
        storage.upsert(
            UserProfile(
                user_id="2",
                username="nguyen_vn",
                nickname="Nguyễn A",
                gifter_level=24,
                nationality_status="vietnamese",
                detected_country="VN",
            )
        )
        storage.upsert(
            UserProfile(
                user_id="3",
                username="user999",
                nickname="⭐",
                gifter_level=22,
                nationality_status="unknown",
            )
        )

        strict_rows = storage.fetch_users(min_level=21, max_level=27, region_mode="foreign_strict")
        assert [r["username"] for r in strict_rows] == ["kenji"]

        exclude_vn_rows = storage.fetch_users(min_level=21, max_level=27, region_mode="exclude_vn")
        assert [r["username"] for r in exclude_vn_rows] == ["kenji", "user999"]

        # Kiểm tra lọc tài khoản riêng tư (public_only & verified_public_only)
        storage.upsert(
            UserProfile(
                user_id="4",
                username="private_vip",
                nickname="Secret VIP 🇺🇸",
                gifter_level=26,
                nationality_status="foreign_confirmed",
                detected_country="US",
                is_private=True,
                privacy_status="private",
            )
        )
        storage.upsert(
            UserProfile(
                user_id="5",
                username="verified_pub_vip",
                nickname="Open VIP 🇯🇵",
                gifter_level=25,
                nationality_status="foreign_confirmed",
                detected_country="JP",
                is_private=False,
                privacy_status="public_confirmed",
            )
        )
        pub_rows = storage.fetch_users(min_level=21, max_level=27, region_mode="foreign_strict", public_only=True)
        assert {r["username"] for r in pub_rows} == {"kenji", "verified_pub_vip"}

        verified_rows = storage.fetch_users(
            min_level=21, max_level=27, region_mode="foreign_strict", verified_public_only=True
        )
        assert [r["username"] for r in verified_rows] == ["verified_pub_vip"]
    finally:
        storage.close()


def test_discoverer_href_and_feed_json_parsing(tmp_path: Path) -> None:
    hrefs = [
        "/@idol_alpha/live",
        "https://www.tiktok.com/@idol_beta/live?enter_from=live_feed",
        "/@idol_alpha/live",
        "/explore",
    ]
    assert extract_live_usernames_from_hrefs(hrefs) == ["idol_alpha", "idol_beta"]

    feed_payload = {
        "data": [
            {
                "data": {
                    "id": 999888,
                    "title": "Hello from Tokyo!",
                    "user_count": 1250,
                    "owner": {"display_id": "tokyo_idol", "nickname": "東京アイドル"},
                }
            },
            {
                "data": {
                    "id": 777666,
                    "title": "Hát nhạc Việt nhé",
                    "user_count": 300,
                    "owner": {"display_id": "ngoc_vn", "nickname": "Ngọc Xinh"},
                }
            },
        ]
    }
    rooms = extract_rooms_from_feed_json(feed_payload)
    by_user = {r.username: r for r in rooms}
    assert "tokyo_idol" in by_user
    assert by_user["tokyo_idol"].viewer_count == 1250
    assert by_user["tokyo_idol"].nationality_status == "foreign_confirmed"
    assert by_user["ngoc_vn"].nationality_status == "vietnamese"

    idols_file = tmp_path / "idols.txt"
    added, total = save_discovered_to_idols_file(
        [DiscoveredLiveRoom(username="tokyo_idol"), DiscoveredLiveRoom(username="seoul_star")],
        idols_file=idols_file,
        replace=False,
    )
    assert added == 2 and total == 2
    added2, total2 = save_discovered_to_idols_file(
        [DiscoveredLiveRoom(username="tokyo_idol"), DiscoveredLiveRoom(username="london_live")],
        idols_file=idols_file,
        replace=False,
    )
    assert added2 == 1 and total2 == 3


def test_extract_cohost_opponents() -> None:
    fake_link_event = SimpleNamespace(
        invite_content=SimpleNamespace(
            from_user=SimpleNamespace(display_id="cohost_one"),
            from_room_id=555001,
        ),
        reply_content=None,
        cohost_list_change_content=SimpleNamespace(
            users=[
                SimpleNamespace(user=SimpleNamespace(display_id="current_host"), room_id=1),
                SimpleNamespace(user=SimpleNamespace(display_id="cohost_two"), room_id=555002),
            ]
        ),
        linked_list_change_content=None,
    )
    res = extract_cohost_opponents(fake_link_event, current_idol="@current_host")
    assert res == [("cohost_one", 555001), ("cohost_two", 555002)]


def test_clipboard_tiktok_url_extraction() -> None:
    text = (
        "Check out https://www.tiktok.com/@global_star/live?enter_from=live "
        "and https://vt.tiktok.com/ZSNabc123/ and https://m.tiktok.com/@idol_jp/live"
    )
    users, shorts = extract_tiktok_usernames_from_text(text)
    assert users == ["global_star", "idol_jp"]
    assert shorts == ["https://vt.tiktok.com/ZSNabc123/"]


def test_extract_contacts_from_bio_and_crm_update(tmp_path: Path) -> None:
    bio = (
        "BANGKOK PROPERTY\n"
        "Line: bestiesbaby  Vx: Dinghongfdc\n"
        "纸飞机：@Dinghongkefu | IG: @bkk_vip | sales@bkk.io"
    )
    contacts = extract_contacts_from_bio(bio)
    assert "Email: sales@bkk.io" in contacts
    assert "IG: bkk_vip" in contacts
    assert "Line: bestiesbaby" in contacts
    assert "WeChat: Dinghongfdc" in contacts
    assert "TG: Dinghongkefu" in contacts

    db_path = tmp_path / "crm.db"
    st = ProfileStorage(db_path)
    try:
        st.upsert(
            UserProfile(
                user_id="9001",
                username="lizhuuuu",
                gifter_level=22,
                bio=bio,
                nationality_status="foreign_confirmed",
                privacy_status="public_confirmed",
            )
        )
        assert st.update_crm("9001", contacted=True, note="Da nhan TG") is True
        rows = st.fetch_users(contacted=True, has_contact=True)
        assert len(rows) == 1
        assert rows[0]["note"] == "Da nhan TG"
        assert "Line: bestiesbaby" in rows[0]["contact_in_bio"]
    finally:
        st.close()


def _login_as_test_admin(tmp_path: Path, monkeypatch):
    from fastapi.testclient import TestClient
    import web_app
    from src.auth import AuthStorage

    auth_db = tmp_path / "auth_test.db"
    monkeypatch.setattr(web_app, "AUTH_DB", auth_db)
    ast = AuthStorage(auth_db)
    try:
        ast.ensure_default_admin("admin", "AdminPass123!")
    finally:
        ast.close()

    client = TestClient(web_app.app)
    r = client.post("/api/auth/login", json={"username": "admin", "password": "AdminPass123!"})
    assert r.status_code == 200
    return client, web_app


def test_web_app_routes_smoke(tmp_path: Path, monkeypatch) -> None:
    client, _ = _login_as_test_admin(tmp_path, monkeypatch)

    r_home = client.get("/")
    assert r_home.status_code == 200
    assert "TikTok Live" in r_home.text

    r_state = client.get("/api/state")
    assert r_state.status_code == 200
    assert "stats" in r_state.json()
    assert r_state.json()["current_user"]["username"] == "admin"

    r_csv = client.get("/api/export/csv")
    assert r_csv.status_code == 200
    assert "user_id,username" in r_csv.text

    r_top = client.get("/api/gifts/top")
    assert r_top.status_code == 200
    assert "gifters" in r_top.json()

    r_rec = client.get("/api/gifts/recent")
    assert r_rec.status_code == 200
    assert "gifts" in r_rec.json()

    r_top_csv = client.get("/api/export/top-gifters-csv")
    assert r_top_csv.status_code == 200
    assert "total_coins" in r_top_csv.text

    r_leads = client.get("/api/leads?period=month")
    assert r_leads.status_code == 200
    assert "leads" in r_leads.json()

    r_leads_csv = client.get("/api/export/leads-csv?period=week")
    assert r_leads_csv.status_code == 200
    assert "lead_score" in r_leads_csv.text


def test_gift_recording_and_top_gifters_ranking(tmp_path: Path) -> None:
    st = ProfileStorage(tmp_path / "gifts.db")
    try:
        st.upsert(
            UserProfile(
                user_id="501",
                username="whale_jp",
                nickname="鯨🇯🇵",
                gifter_level=27,
                nationality_status="foreign_confirmed",
                detected_country="JP",
                privacy_status="public_confirmed",
            )
        )
        st.record_gift(
            user_id="501",
            username="whale_jp",
            nickname="鯨🇯🇵",
            profile_url="https://www.tiktok.com/@whale_jp",
            gifter_level=27,
            nationality_status="foreign_confirmed",
            detected_country="JP",
            idol_username="idol_a",
            gift_id=1,
            gift_name="Galaxy",
            repeat_count=2,
            unit_coins=1000,
            total_coins=2000,
            sent_at="2026-12-08T12:58:00+07:00",
        )
        st.record_gift(
            user_id="502",
            username="small_gifter",
            nickname="Rose Fan",
            profile_url="https://www.tiktok.com/@small_gifter",
            gifter_level=15,
            nationality_status="unknown",
            detected_country="",
            idol_username="idol_a",
            gift_id=2,
            gift_name="Rose",
            repeat_count=5,
            unit_coins=1,
            total_coins=5,
            sent_at="2026-12-08T12:59:00+07:00",
        )

        top = st.fetch_top_gifters(min_coins=100)
        assert len(top) == 1
        assert top[0]["username"] == "whale_jp"
        assert top[0]["total_coins"] == 2000
        assert "Galaxy x2" in top[0]["biggest_gift"]
        assert "Galaxy x2" in top[0]["gifts_summary"]
        assert len(top[0]["gifts_breakdown"]) == 1

        users = st.fetch_users()
        assert users[0]["total_coins"] == 2000
        assert users[0]["gift_count"] == 2
        assert "Galaxy x2" in users[0]["gifts_summary"]
        assert "501" in st.get_all_user_ids()

        summary = st.get_gift_summary()
        assert summary["total_drops"] == 2
        assert summary["unique_gifters"] == 2
        assert summary["total_coins"] == 2005

        # Kiểm tra hồ sơ chi tiết đại gia (Whale Profile)
        detail = st.fetch_gifter_detail("501")
        assert detail is not None
        assert detail["total_coins"] == 2000
        assert len(detail["by_idol"]) == 1
        assert detail["by_idol"][0]["idol_username"] == "idol_a"
        assert len(detail["history"]) == 1
        assert len(detail["by_gift"]) == 1
        assert detail["by_gift"][0]["gift_name"] == "Galaxy"
        assert detail["by_gift"][0]["total_qty"] == 2
        assert detail["by_gift"][0]["share_pct"] == 100.0

        # Kiểm tra bảng xếp hạng Idol
        idol_ranks = st.fetch_idol_rankings()
        assert len(idol_ranks) == 1
        assert idol_ranks[0]["idol_username"] == "idol_a"
        assert idol_ranks[0]["total_coins"] == 2005
        assert "@whale_jp" in idol_ranks[0]["top_gifter"]

        # Kiểm tra Top đóng góp phòng từ RoomUserSeqEvent
        st.upsert_room_supporter(
            idol_username="idol_a",
            user_id="601",
            username="pre_join_whale",
            nickname="Boss 🇺🇸",
            profile_url="https://www.tiktok.com/@pre_join_whale",
            gifter_level=26,
            nationality_status="foreign_confirmed",
            detected_country="US",
            rank_pos=1,
            room_score=8500,
            updated_at="2026-12-08T13:00:00+07:00",
        )
        supporters = st.fetch_room_supporters(min_score=1000, region_mode="foreign_strict")
        assert len(supporters) == 1
        assert supporters[0]["username"] == "pre_join_whale"
        assert supporters[0]["room_score"] == 8500

        # Kiểm tra thống kê tuần/tháng trong Whale Profile & chấm điểm khách hàng tiềm năng
        assert len(detail["weekly_stats"]) >= 1
        assert len(detail["monthly_stats"]) >= 1
        leads = st.fetch_potential_leads(period="all", region_mode="foreign_strict", tier="hot")
        assert any(l["username"] == "whale_jp" and l["lead_score"] >= 65 for l in leads)
    finally:
        st.close()


def test_gifter_profiles_cache_and_idol_performance_scores(tmp_path: Path) -> None:
    st = ProfileStorage(tmp_path / "gifter_cache.db")
    try:
        # Đại gia cấp 35 (ngoài Lv.21-27 nên KHÔNG nằm trong bảng users) đập 1500 xu vào idol_gold
        st.record_gift(
            user_id="901",
            username="big_whale_us",
            nickname="Whale 🇺🇸",
            profile_url="https://www.tiktok.com/@big_whale_us",
            gifter_level=35,
            nationality_status="foreign_confirmed",
            detected_country="US",
            idol_username="idol_gold",
            gift_id=10,
            gift_name="Galaxy",
            repeat_count=1,
            unit_coins=1500,
            total_coins=1500,
            sent_at="2026-12-09T09:00:00+07:00",
        )
        # Đại gia nhỏ (50 xu) - dưới ngưỡng min_coins=100
        st.record_gift(
            user_id="902",
            username="tiny_gifter",
            nickname="Tiny",
            profile_url="https://www.tiktok.com/@tiny_gifter",
            gifter_level=12,
            nationality_status="unknown",
            detected_country="",
            idol_username="idol_low",
            gift_id=2,
            gift_name="Rose",
            repeat_count=50,
            unit_coins=1,
            total_coins=50,
            sent_at="2026-12-09T09:01:00+07:00",
        )

        # Trước khi quét Bio: 901 nằm trong danh sách chưa enrich
        pending = st.fetch_unenriched_top_gifters(min_coins=100, limit=50)
        assert [p["user_id"] for p in pending] == ["901"]

        # Sau khi quét Bio -> lưu vào bảng gifter_profiles (KHÔNG làm bẩn bảng users Lv.21-27)
        enriched_profile = UserProfile(
            user_id="901",
            username="big_whale_us",
            nickname="Whale 🇺🇸",
            bio="DM me on IG: @whale_vip_us",
            contact_in_bio="IG: @whale_vip_us",
            follower_count=4200,
            following_count=180,
            is_private=False,
            privacy_status="public_confirmed",
            nationality_status="foreign_confirmed",
            detected_country="US",
            avatar_url="https://example.com/whale.jpg",
        )
        st.upsert_gifter_profile(enriched_profile, updated_at="2026-12-09T09:05:00+07:00")

        # Kiểm tra bảng users vẫn sạch (0 user) và pending giờ đã rỗng
        assert st.fetch_users() == []
        assert st.fetch_unenriched_top_gifters(min_coins=100, limit=50) == []

        # Kiểm tra Leads tự động kế thừa Bio, Contact, Công khai từ gifter_profiles
        leads_ready = st.fetch_potential_leads(
            period="all",
            region_mode="foreign_strict",
            only_public=True,
            has_contact=True,
        )
        assert len(leads_ready) == 1
        assert leads_ready[0]["username"] == "big_whale_us"
        assert leads_ready[0]["privacy_status"] == "public_confirmed"
        assert "IG: @whale_vip_us" in leads_ready[0]["contact_in_bio"]
        assert "DM me on IG" in leads_ready[0]["bio"]

        # Kiểm tra Whale Profile modal cũng nhận Bio + Follower từ gifter_profiles
        detail = st.fetch_gifter_detail("901")
        assert detail is not None
        assert detail["follower_count"] == 4200
        assert detail["privacy_status"] == "public_confirmed"
        assert "IG: @whale_vip_us" in detail["contact_in_bio"]

        # Kiểm tra xếp hạng điểm hiệu suất Idol để tự ưu tiên phòng nổ xu
        scores = st.get_idol_performance_scores()
        assert scores["idol_gold"] >= 1500
        assert scores["idol_low"] >= 50
        assert scores["idol_gold"] > scores["idol_low"]
    finally:
        st.close()


def test_web_app_optimize_and_enrich_status_smoke(tmp_path: Path, monkeypatch) -> None:
    client, web_app = _login_as_test_admin(tmp_path, monkeypatch)

    monkeypatch.setattr(web_app, "IDOLS_FILE", tmp_path / "idols_test.txt")
    r_status = client.get("/api/enrich-gifters/status?min_coins=100")
    assert r_status.status_code == 200
    data_st = r_status.json()
    assert "running" in data_st and "remaining" in data_st

    r_opt = client.post("/api/idols/optimize", json={"links": "@alpha\n@beta", "drop_zero": False})
    assert r_opt.status_code == 200
    data_opt = r_opt.json()
    assert data_opt["ok"] is True
    assert data_opt["total"] == 2
    assert (tmp_path / "idols_test.txt").exists()


def test_auth_login_register_admin_approval_and_rbac(tmp_path: Path, monkeypatch) -> None:
    from fastapi.testclient import TestClient
    import web_app
    from src.auth import AuthStorage, clear_login_rate_limits

    clear_login_rate_limits()
    auth_db = tmp_path / "auth_rbac.db"
    monkeypatch.setattr(web_app, "AUTH_DB", auth_db)
    ast = AuthStorage(auth_db)
    try:
        ast.ensure_default_admin("admin", "SecretAdmin99!")
    finally:
        ast.close()

    # 1. Khách chưa đăng nhập -> GET / hiện trang Login, API trả 401
    anon = TestClient(web_app.app)
    r_root = anon.get("/")
    assert r_root.status_code == 200
    assert "Đăng nhập" in r_root.text
    assert anon.get("/api/state").status_code == 401
    assert anon.get("/api/export/csv").status_code == 401
    assert anon.get("/api/admin/users").status_code == 401

    # 2. MẶC ĐỊNH TẮT tự đăng ký (chỉ Admin cấp tài khoản) -> /api/auth/register bị chặn 403!
    assert anon.get("/api/auth/config").json()["allow_self_register"] is False
    r_blocked_reg = anon.post(
        "/api/auth/register",
        json={"username": "sale_member", "display_name": "Sale A", "password": "UserPass123", "note": "Team 1"},
    )
    assert r_blocked_reg.status_code == 403

    # 3. Admin đăng nhập -> bật tạm cho phép gửi yêu cầu đăng ký -> khách đăng ký vào trạng thái pending
    admin_client = TestClient(web_app.app)
    assert admin_client.post("/api/auth/login", json={"username": "admin", "password": "SecretAdmin99!"}).status_code == 200
    assert admin_client.patch("/api/admin/settings", json={"allow_self_register": True}).status_code == 200

    r_reg = anon.post(
        "/api/auth/register",
        json={"username": "sale_member", "display_name": "Sale A", "password": "UserPass123", "note": "Team 1"},
    )
    assert r_reg.status_code == 200
    pending_id = r_reg.json()["account"]["id"]
    assert r_reg.json()["account"]["status"] == "pending"

    r_pending_login = anon.post("/api/auth/login", json={"username": "sale_member", "password": "UserPass123"})
    assert r_pending_login.status_code == 403

    # Admin thấy 1 tài khoản chờ duyệt -> bấm Duyệt, rồi TẮT lại tự đăng ký
    r_list = admin_client.get("/api/admin/users")
    assert r_list.status_code == 200
    assert r_list.json()["pending"] == 1

    r_approve = admin_client.patch(f"/api/admin/users/{pending_id}", json={"status": "active"})
    assert r_approve.status_code == 200
    assert r_approve.json()["account"]["status"] == "active"
    assert admin_client.patch("/api/admin/settings", json={"allow_self_register": False}).status_code == 200

    # 4. Admin cấp thẳng tài khoản Operator (giới hạn 1 máy)
    r_create = admin_client.post(
        "/api/admin/users",
        json={"username": "op_user", "display_name": "Operator", "password": "OpPass123", "role": "operator", "max_sessions": 1},
    )
    assert r_create.status_code == 200
    op_id = r_create.json()["account"]["id"]

    # 5. Chống share nick (max_sessions=1): thiết bị 2 đăng nhập sẽ tự đá thiết bị 1
    dev1 = TestClient(web_app.app)
    dev2 = TestClient(web_app.app)
    assert dev1.post("/api/auth/login", json={"username": "op_user", "password": "OpPass123"}).status_code == 200
    assert dev1.get("/api/state").status_code == 200
    assert dev2.post("/api/auth/login", json={"username": "op_user", "password": "OpPass123"}).status_code == 200
    assert dev2.get("/api/state").status_code == 200
    assert dev1.get("/api/state").status_code == 401

    # Admin bấm Đá phiên (Kick) -> thiết bị 2 bị văng ra ngay lập tức
    r_kick = admin_client.post(f"/api/admin/users/{op_id}/revoke-sessions")
    assert r_kick.status_code == 200
    assert dev2.get("/api/state").status_code == 401

    # 6. Viewer xem được data nhưng KHÔNG vào được Admin hoặc Start Crawl (403)
    viewer = TestClient(web_app.app)
    assert viewer.post("/api/auth/login", json={"username": "sale_member", "password": "UserPass123"}).status_code == 200
    assert viewer.get("/api/state").status_code == 200
    assert viewer.get("/api/leads").status_code == 200
    assert viewer.get("/api/admin/users").status_code == 403
    assert viewer.post("/api/start", json={"links": "@abc"}).status_code == 403
    assert viewer.delete("/api/users/999999").status_code == 403

    # Admin khóa tài khoản Viewer -> session đang mở bị thu hồi NGAY LẬP TỨC (401)
    assert admin_client.patch(f"/api/admin/users/{pending_id}", json={"status": "disabled"}).status_code == 200
    assert viewer.get("/api/state").status_code == 401

    # 7. Chống dò mật khẩu (Brute-force): sai 5 lần -> lần 6 bị khóa tạm 429
    attacker = TestClient(web_app.app)
    for _ in range(5):
        assert attacker.post("/api/auth/login", json={"username": "op_user", "password": "wrong_password"}).status_code == 401
    assert attacker.post("/api/auth/login", json={"username": "op_user", "password": "wrong_password"}).status_code == 429

    # 8. Nhật ký bảo mật ghi nhận đầy đủ
    logs_res = admin_client.get("/api/admin/auth-logs")
    assert logs_res.status_code == 200
    assert logs_res.json()["total"] >= 5
    clear_login_rate_limits()


def test_date_and_time_range_filtering(tmp_path: Path) -> None:
    db_path = tmp_path / "date_range_test.db"
    st = ProfileStorage(db_path)
    try:
        # 2 user ở 2 ngày và khung giờ khác nhau
        st.upsert(
            UserProfile(
                user_id="d1",
                username="dec09_user",
                nickname="Dec09 🇺🇸",
                gifter_level=24,
                nationality_status="foreign_confirmed",
                detected_country="US",
                idol_username="idol_a",
                first_seen_at="2026-12-09T10:30:00+07:00",
                last_seen_at="2026-12-09T10:30:00+07:00",
            )
        )
        st.upsert(
            UserProfile(
                user_id="d2",
                username="dec10_pm_user",
                nickname="Dec10 PM 🇯🇵",
                gifter_level=26,
                nationality_status="foreign_confirmed",
                detected_country="JP",
                idol_username="idol_b",
                first_seen_at="2026-12-10T15:45:00+07:00",
                last_seen_at="2026-12-10T15:45:00+07:00",
            )
        )
        # 3 lượt đập quà ở 3 mốc giờ khác nhau
        st.record_gift(
            user_id="d1",
            username="dec09_user",
            nickname="Dec09 🇺🇸",
            profile_url="https://www.tiktok.com/@dec09_user",
            gifter_level=24,
            nationality_status="foreign_confirmed",
            detected_country="US",
            idol_username="idol_a",
            gift_id=1,
            gift_name="Galaxy",
            repeat_count=1,
            unit_coins=1000,
            total_coins=1000,
            sent_at="2026-12-09T10:30:00+07:00",
        )
        st.record_gift(
            user_id="d2",
            username="dec10_pm_user",
            nickname="Dec10 PM 🇯🇵",
            profile_url="https://www.tiktok.com/@dec10_pm_user",
            gifter_level=26,
            nationality_status="foreign_confirmed",
            detected_country="JP",
            idol_username="idol_b",
            gift_id=2,
            gift_name="Rose",
            repeat_count=10,
            unit_coins=1,
            total_coins=10,
            sent_at="2026-12-10T09:15:00+07:00",
        )
        st.record_gift(
            user_id="d2",
            username="dec10_pm_user",
            nickname="Dec10 PM 🇯🇵",
            profile_url="https://www.tiktok.com/@dec10_pm_user",
            gifter_level=26,
            nationality_status="foreign_confirmed",
            detected_country="JP",
            idol_username="idol_b",
            gift_id=3,
            gift_name="Lion",
            repeat_count=1,
            unit_coins=500,
            total_coins=500,
            sent_at="2026-12-10T15:45:00+07:00",
        )

        # 1. Lọc users theo 1 ngày cụ thể
        u_dec09 = st.fetch_users(date_from="2026-12-09", date_to="2026-12-09")
        assert [u["username"] for u in u_dec09] == ["dec09_user"]

        # 2. Lọc top gifters + recent gifts theo khung giờ chính xác (10/12 từ 12:00 đến 18:00)
        top_pm = st.fetch_top_gifters(date_from="2026-12-10T12:00", date_to="2026-12-10T18:00")
        assert len(top_pm) == 1
        assert top_pm[0]["username"] == "dec10_pm_user"
        assert top_pm[0]["total_coins"] == 500

        rec_am = st.fetch_recent_gifts(date_from="2026-12-10T08:00", date_to="2026-12-10T11:00")
        assert len(rec_am) == 1
        assert rec_am[0]["gift_name"] == "Rose"

        # 3. Lọc xếp hạng phòng idol theo ngày
        idols_09 = st.fetch_idol_rankings(date_from="2026-12-09", date_to="2026-12-09")
        assert [r["idol_username"] for r in idols_09] == ["idol_a"]
        assert idols_09[0]["total_coins"] == 1000

        # 4. Lọc leads theo ngày chính xác (không bị trộn user ngày khác)
        leads_09 = st.fetch_potential_leads(
            period="all",
            date_from="2026-12-09",
            date_to="2026-12-09",
            region_mode="foreign_strict",
        )
        assert [l["username"] for l in leads_09] == ["dec09_user"]
    finally:
        st.close()


def test_v3_nationality_gender_dedupe_and_backpropagation(tmp_path: Path) -> None:
    from src.foreign_filter import estimate_user_gender

    # 1. Spanish / LatAm / French / Brazilian / Dubai whales must NOT be misclassified as Vietnamese!
    es1 = classify_user_nationality(username="jos.pineda920", nickname="José Pineda")
    assert es1.status == "foreign_confirmed"
    assert es1.detected_country == "ES/LatAm"

    ec1 = classify_user_nationality(username="sebastianrivas469", nickname="Sebastián 🇪🇨")
    assert ec1.status == "foreign_confirmed"
    assert ec1.detected_country == "EC"

    br1 = classify_user_nationality(username="paulinho_99", nickname="Paulinho", bio="Obrigado")
    assert br1.status != "vietnamese"

    dubai = classify_user_nationality(username="dubai_ninja", nickname="ᗪᑌᗷᗩI")
    assert dubai.status == "foreign_confirmed"
    assert dubai.detected_country == "AE"

    # 2. Vietnamese account on global maliva CDN must STILL be blocked as Vietnamese!
    vn_maliva = classify_user_nationality(
        username="long.pham8369",
        nickname="Long",
        avatar_url="https://p16-sign-va.tiktokcdn.com/tos-maliva-avt-0068/abc.webp",
    )
    assert vn_maliva.status == "vietnamese"

    # 3. Gender estimation
    assert estimate_user_gender(username="carlos_88", nickname="Carlos") == "male"
    assert estimate_user_gender(username="sofia_99", nickname="Sofia") == "female"

    # 4. Gift dedupe_key & enrichment back-propagation
    st = ProfileStorage(tmp_path / "v3_test.db")
    try:
        ok1 = st.record_gift(
            user_id="w1",
            username="silent_whale",
            nickname="Silent",
            profile_url="https://www.tiktok.com/@silent_whale",
            gifter_level=None,
            nationality_status="unknown",
            detected_country="",
            idol_username="idol_x",
            gift_id=10,
            gift_name="Universe",
            repeat_count=1,
            unit_coins=44999,
            total_coins=44999,
            sent_at="2026-12-16T10:00:00+07:00",
            dedupe_key="grp:idol_x:w1:10:999",
        )
        assert ok1 is True
        # Duplicate replay with same dedupe_key must be ignored
        ok2 = st.record_gift(
            user_id="w1",
            username="silent_whale",
            nickname="Silent",
            profile_url="https://www.tiktok.com/@silent_whale",
            gifter_level=None,
            nationality_status="unknown",
            detected_country="",
            idol_username="idol_x",
            gift_id=10,
            gift_name="Universe",
            repeat_count=1,
            unit_coins=44999,
            total_coins=44999,
            sent_at="2026-12-16T10:00:01+07:00",
            dedupe_key="grp:idol_x:w1:10:999",
        )
        assert ok2 is False
        assert st.get_gift_summary()["total_coins"] == 44999

        # Initially excluded under foreign_strict because nationality_status == 'unknown'
        assert st.fetch_top_gifters(region_mode="foreign_strict") == []

        # Enriching gifter_profiles back-propagates nationality, country, level & gender!
        st.upsert_gifter_profile(
            UserProfile(
                user_id="w1",
                username="silent_whale",
                nickname="Carlos",
                gifter_level=38,
                nationality_status="foreign_confirmed",
                detected_country="MX",
                gender="male",
            ),
            updated_at="2026-12-16T10:05:00+07:00",
        )
        top = st.fetch_top_gifters(region_mode="foreign_strict", country="LATAM", gender="male")
        assert len(top) == 1
        assert top[0]["user_id"] == "w1"
        assert top[0]["gifter_level"] == 38
        assert top[0]["detected_country"] == "MX"
    finally:
        st.close()


def test_whale_ai_insight_storage_and_behavioral_profiler(tmp_path: Path) -> None:
    from web_app import _build_behavioral_whale_insight

    db_path = tmp_path / "whale_insight_test.db"
    st = ProfileStorage(db_path)
    try:
        st.record_gift(
            user_id="whale_th_1",
            username="somchai_vip",
            nickname="Somchai",
            profile_url="https://www.tiktok.com/@somchai_vip",
            gifter_level=36,
            nationality_status="foreign_confirmed",
            detected_country="TH",
            idol_username="xd_elixa",
            gift_id=99,
            gift_name="Leon the Kitten",
            repeat_count=2,
            unit_coins=4888,
            total_coins=9776,
            sent_at="2026-12-16T22:30:00+07:00",
        )
        st.upsert_gifter_profile(
            UserProfile(
                user_id="whale_th_1",
                username="somchai_vip",
                nickname="Somchai",
                gifter_level=36,
                nationality_status="foreign_confirmed",
                detected_country="TH",
                gender="male",
                follower_count=240,
                bio="Bangkok nightlife & music",
            ),
            updated_at="2026-12-16T22:35:00+07:00",
        )

        detail = st.fetch_gifter_detail("whale_th_1")
        assert detail is not None
        assert detail["gender"] == "male"
        assert detail["ai_insight"] is None

        generated = _build_behavioral_whale_insight(detail)
        assert generated["reply_lang"] == "th"
        assert "@xd_elixa" in generated["opening_hook"]
        assert generated["recommended_pronoun"] == "em-anh"

        st.save_whale_ai_insight("whale_th_1", generated)
        reloaded = st.fetch_gifter_detail("whale_th_1")
        assert reloaded is not None
        assert reloaded["ai_insight"] is not None
        assert reloaded["ai_insight"]["persona_tag"] == generated["persona_tag"]
        assert reloaded["ai_insight"]["opening_hook"] == generated["opening_hook"]
    finally:
        st.close()


def test_room_filtering_across_leads_users_and_rooms_list(tmp_path: Path) -> None:
    db_path = tmp_path / "room_filter_test.db"
    st = ProfileStorage(db_path)
    try:
        st.upsert(
            UserProfile(
                user_id="u_alpha",
                username="alpha_whale",
                nickname="Alpha",
                gifter_level=30,
                nationality_status="foreign_confirmed",
                detected_country="US",
                idol_username="star.e.101",
            )
        )
        st.upsert(
            UserProfile(
                user_id="u_beta",
                username="beta_whale",
                nickname="Beta",
                gifter_level=32,
                nationality_status="foreign_confirmed",
                detected_country="JP",
                idol_username="crystalgirlslive",
            )
        )
        st.record_gift(
            user_id="u_alpha",
            username="alpha_whale",
            nickname="Alpha",
            profile_url="https://www.tiktok.com/@alpha_whale",
            gifter_level=30,
            nationality_status="foreign_confirmed",
            detected_country="US",
            idol_username="star.e.101",
            gift_id=1,
            gift_name="Galaxy",
            repeat_count=1,
            unit_coins=1000,
            total_coins=1000,
            sent_at="2026-12-17T09:00:00+07:00",
        )
        st.record_gift(
            user_id="u_beta",
            username="beta_whale",
            nickname="Beta",
            profile_url="https://www.tiktok.com/@beta_whale",
            gifter_level=32,
            nationality_status="foreign_confirmed",
            detected_country="JP",
            idol_username="crystalgirlslive",
            gift_id=2,
            gift_name="Galaxy",
            repeat_count=2,
            unit_coins=1000,
            total_coins=2000,
            sent_at="2026-12-17T09:05:00+07:00",
        )
        st.update_crm("u_alpha", contacted=True, note="VIP room star", actor="admin", username="alpha_whale")
        st.update_crm("u_beta", contacted=True, note="VIP room crystal", actor="admin", username="beta_whale")

        rooms = st.list_all_rooms(active_idols=["star.e.101"], pool_idols=["star.e.101", "crystalgirlslive"])
        assert rooms[0]["idol_username"] == "star.e.101"
        assert rooms[0]["is_live"] is True
        assert rooms[0]["total_coins"] == 1000

        leads_star = st.fetch_potential_leads(period="all", region_mode="foreign_strict", idol_username="@star.e.101")
        assert [x["username"] for x in leads_star] == ["alpha_whale"]

        users_crystal = st.fetch_users(idol_username="crystalgirlslive")
        assert [x["username"] for x in users_crystal] == ["beta_whale"]

        crm_star = st.fetch_contacted_history(idol_username="star.e.101")
        assert [x["username"] for x in crm_star] == ["alpha_whale"]
    finally:
        st.close()


def test_crawler_solo_yield_and_resume(tmp_path: Path) -> None:
    import asyncio
    from src.crawler import CrawlConfig, TikTokLiveLevelCrawler

    cfg = CrawlConfig(
        idols=["star.e.101"],
        output_dir=tmp_path,
        db_name="solo_yield.db",
    )
    crawler = TikTokLiveLevelCrawler(config=cfg)
    try:
        assert crawler.is_idol_connected("@star.e.101") is False
        asyncio.run(crawler.yield_idol_for_solo("@star.e.101"))
        assert "star.e.101" in crawler._idol_cooldown_until
        crawler.resume_idol_after_solo("https://www.tiktok.com/@star.e.101/live")
        assert "star.e.101" not in crawler._idol_cooldown_until
    finally:
        crawler.storage.close()


def test_live_radar_snapshots_and_api_extraction() -> None:
    from src.crawler import (
        _extract_snapshot_from_room_api,
        get_live_room_snapshots,
        update_live_room_snapshot,
    )

    sample_api_payload = {
        "user": {
            "uniqueId": "XD_Elixa",
            "nickname": "XD Elixa Official 🇹🇭",
            "signature": "Thai girl group dance live",
            "avatarThumb": "https://p16-sign-sg.tiktokcdn.com/avt.webp",
            "roomId": "772000111222333",
        },
        "stats": {
            "followerCount": 48200,
        },
        "liveRoom": {
            "status": 2,
            "title": "DANCE MENU LIVE 🔥",
            "startTime": 1765950000,
            "liveRoomStats": {
                "userCount": 725,
                "enterCount": 19400,
            },
        },
    }
    snap = _extract_snapshot_from_room_api("XD_Elixa", sample_api_payload)
    assert snap["username"] == "xd_elixa"
    assert snap["is_live"] is True
    assert snap["viewer_count"] == 725
    assert snap["enter_count"] == 19400
    assert snap["follower_count"] == 48200
    assert snap["room_id"] == 772000111222333
    assert snap["detected_country"] == "TH"

    stored = update_live_room_snapshot("XD_Elixa", {"viewer_count": 810})
    assert stored["viewer_count"] == 810
    all_snaps = get_live_room_snapshots()
    assert all_snaps["xd_elixa"]["viewer_count"] == 810


def test_gift_effects_seed_and_alpha_normalization() -> None:
    from src.gift_effects import GiftEffectsManager

    mgr = GiftEffectsManager()
    assert mgr.resolve_effect_id(gift_id=6369) == 6585
    assert mgr.resolve_effect_id(gift_name="Lion") == 6585
    assert mgr.resolve_effect_id(gift_name="TikTok Universe") == 7306
    assert mgr.register_live_gift(
        gift_id=9999991,
        gift_name="Custom Event Dragon",
        unit_coins=15000,
        effect_id=88888,
        icon_url="https://example.com/dragon.webp",
    ) == 88888
    assert mgr.resolve_effect_id(gift_id=9999991) == 88888

    norm = mgr._normalize_alpha_config(
        6585,
        {
            "portrait": {
                "videoW": 1440,
                "videoH": 1280,
                "w": 720,
                "h": 1280,
                "rgbFrame": [0, 0, 720, 1280],
                "aFrame": [720, 0, 720, 1280],
                "f": 272,
                "has_audio": 1,
            }
        },
    )
    assert norm["video_url"] == "/api/gift-effects/video/6585.mp4"
    assert norm["rgbFrame"] == [0, 0, 720, 1280]
    assert norm["aFrame"] == [720, 0, 720, 1280]
    assert norm["has_audio"] is True


def test_inbox_report_classification_matching_and_routes(tmp_path: Path, monkeypatch) -> None:
    db_path = tmp_path / "inbox_report_test.db"
    st = ProfileStorage(db_path)
    try:
        # Prepare a whale who gifted BEFORE and AFTER being contacted in our own room
        st.upsert(
            UserProfile(
                user_id="rep_w1",
                username="boss_whale",
                nickname="Boss Whale",
                gifter_level=35,
                nationality_status="foreign_confirmed",
                detected_country="US",
                idol_username="my_team_idol",
                last_seen_at="2026-12-20T18:00:00+07:00",
            )
        )
        st.record_gift(
            user_id="rep_w1",
            username="boss_whale",
            nickname="Boss Whale",
            profile_url="https://www.tiktok.com/@boss_whale",
            gifter_level=35,
            nationality_status="foreign_confirmed",
            detected_country="US",
            idol_username="other_idol",
            gift_id=1,
            gift_name="Galaxy",
            repeat_count=1,
            unit_coins=1000,
            total_coins=1000,
            sent_at="2026-12-18T10:00:00+07:00",
        )
        st.update_crm(
            "rep_w1",
            contacted=True,
            note="Initial hi",
            actor="admin",
            username="boss_whale",
            nickname="Boss Whale",
        )
        # Force contacted_at to 2026-12-19 so the second gift counts as AFTER contact
        st._conn.execute(
            "UPDATE crm_contacts SET contacted_at = ? WHERE user_id = ?",
            ("2026-12-19T09:00:00+07:00", "rep_w1"),
        )
        st.record_gift(
            user_id="rep_w1",
            username="boss_whale",
            nickname="Boss Whale",
            profile_url="https://www.tiktok.com/@boss_whale",
            gifter_level=35,
            nationality_status="foreign_confirmed",
            detected_country="US",
            idol_username="my_team_idol",
            gift_id=2,
            gift_name="Lion",
            repeat_count=1,
            unit_coins=5000,
            total_coins=5000,
            sent_at="2026-12-20T15:00:00+07:00",
        )

        # Classification checks
        assert st.classify_inbox_stage(my_msg_count=1, their_msg_count=0, last_sender="me") == "sent_no_reply"
        assert st.classify_inbox_stage(my_msg_count=2, their_msg_count=1, turn_count=2, last_sender="me") == "replied_waiting"
        assert st.classify_inbox_stage(my_msg_count=1, their_msg_count=1, turn_count=1, last_sender="them") == "need_reply"
        assert st.classify_inbox_stage(my_msg_count=2, their_msg_count=2, turn_count=3, last_sender="them") == "chatting"
        assert st.classify_inbox_stage(my_msg_count=5, their_msg_count=4, turn_count=7, last_sender="me") == "close_bond"
        assert st.classify_inbox_stage(my_msg_count=1, their_msg_count=0, dm_locked=True) == "dm_locked"

        saved = st.save_inbox_reports_batch(
            [
                {
                    "platform": "tiktok",
                    "username": "boss_whale",
                    "nickname": "Boss Whale",
                    "my_msg_count": 5,
                    "their_msg_count": 4,
                    "turn_count": 7,
                    "last_sender": "me",
                    "last_message": "See you on LIVE tonight!",
                    "first_message_time": "2026-12-18T11:00:00",
                    "last_message_time": "2026-12-20T20:15:00",
                    "message_dates": ["2026-12-18", "2026-12-19", "2026-12-20"],
                    "chat_days_count": 3,
                },
                {
                    "platform": "tiktok",
                    "username": "chatty_friend",
                    "nickname": "Chatty",
                    "my_msg_count": 8,
                    "their_msg_count": 8,
                    "turn_count": 8,
                    "last_sender": "them",
                    "last_message": "What time is your live?",
                    "first_message_time": "2026-12-19T14:00:00",
                    "last_message_time": "2026-12-20T19:00:00",
                    "message_dates": ["2026-12-19", "2026-12-20"],
                    "chat_days_count": 2,
                },
                {
                    "platform": "tiktok",
                    "username": "silent_user",
                    "nickname": "Silent",
                    "my_msg_count": 1,
                    "their_msg_count": 0,
                    "turn_count": 0,
                    "last_sender": "me",
                    "last_message": "Hi!",
                },
                {
                    "platform": "tiktok",
                    "username": "locked_user",
                    "nickname": "Locked",
                    "my_msg_count": 0,
                    "their_msg_count": 0,
                    "turn_count": 0,
                    "dm_locked": True,
                },
            ],
            actor="tester",
            own_idols="@my_team_idol",
        )
        assert saved["saved"] == 4
        assert saved["summary"]["total_scanned"] == 4
        assert saved["summary"]["total_messaged"] == 3
        # Live attendance & live coins start at 0 until manually entered (not auto-filled from external DB)
        assert saved["summary"]["entered_live_count"] == 0
        assert saved["summary"]["total_coins"] == 0

        # Manually mark live attendance & live coins on boss_whale via update_inbox_report_item
        assert st.update_inbox_report_item(
            "tiktok:@boss_whale",
            manual_entered_live=2,
            manual_coins=6000,
        ) is True
        after_manual = st.fetch_inbox_report(own_idols="@my_team_idol")
        assert after_manual["summary"]["entered_live_count"] == 1
        assert after_manual["summary"]["entered_own_live_count"] == 1
        assert after_manual["summary"]["gifted_count"] == 1
        assert after_manual["summary"]["total_coins"] == 6000
        assert after_manual["summary"]["total_coins_after_contact"] == 6000
        assert after_manual["summary"]["stage_counts"]["close_bond"] == 2
        assert after_manual["summary"]["stage_counts"]["sent_no_reply"] == 1
        assert after_manual["summary"]["stage_counts"]["dm_locked"] == 1
        assert after_manual["summary"]["tier_counts"]["khach_cung"] == 1
        assert after_manual["summary"]["tier_counts"]["than_thiet"] == 1

        # Manual stage override must persist across re-scans
        assert st.update_inbox_report_item("tiktok:@silent_user", stage="chatting", note="Follow up IG") is True
        rescan = st.save_inbox_reports_batch(
            [
                {
                    "platform": "tiktok",
                    "username": "silent_user",
                    "my_msg_count": 1,
                    "their_msg_count": 0,
                    "last_sender": "me",
                }
            ],
            actor="tester",
        )
        by_key = {it["user_key"]: it for it in rescan["items"]}
        assert by_key["tiktok:@silent_user"]["stage"] == "chatting"
        assert by_key["tiktok:@silent_user"]["note"] == "Follow up IG"

        # Passive No-Seen sidebar scan with nickname-only should merge into existing user_key and preserve deep counts
        noseen_res = st.save_inbox_reports_batch(
            [
                {
                    "platform": "tiktok",
                    "username": "",
                    "nickname": "Chatty",
                    "my_msg_count": 0,
                    "their_msg_count": 1,
                    "last_sender": "them",
                    "last_message": "Ping from sidebar without seen",
                    "last_message_time": "2026-12-20T23:30:00",
                }
            ],
            actor="noseen",
        )
        assert noseen_res["summary"]["total_scanned"] == 4
        chatty_merged = next(x for x in noseen_res["items"] if x["user_key"] == "tiktok:@chatty_friend")
        assert chatty_merged["my_msg_count"] == 8
        assert chatty_merged["their_msg_count"] == 8
        assert chatty_merged["last_message"] == "Ping from sidebar without seen"
    finally:
        st.close()

    # Smoke test FastAPI routes
    client, web_app = _login_as_test_admin(tmp_path, monkeypatch)
    monkeypatch.setattr(web_app, "_open_storage", lambda: ProfileStorage(db_path))

    r_get = client.get("/api/inbox-report?own_idols=my_team_idol")
    assert r_get.status_code == 200
    assert r_get.json()["summary"]["total_coins"] == 6000

    r_sync = client.post(
        "/api/inbox-report/sync",
        json={
            "own_idols": "my_team_idol",
            "items": [
                {
                    "platform": "tiktok",
                    "username": "waiting_guy",
                    "my_msg_count": 2,
                    "their_msg_count": 1,
                    "turn_count": 2,
                    "last_sender": "me",
                    "last_message": "Are you free tonight?",
                }
            ],
        },
    )
    assert r_sync.status_code == 200
    assert r_sync.json()["summary"]["stage_counts"]["replied_waiting"] == 1

    r_patch = client.patch(
        "/api/inbox-report/tiktok:@waiting_guy",
        json={"stage": "close_bond", "note": "Very warm", "manual_entered_live": 1, "manual_coins": 250},
    )
    assert r_patch.status_code == 200
    r_after_patch = client.get("/api/inbox-report?own_idols=my_team_idol")
    assert r_after_patch.status_code == 200
    assert r_after_patch.json()["summary"]["entered_live_count"] == 2
    assert r_after_patch.json()["summary"]["total_coins"] == 6250

    r_csv = client.get("/api/export/inbox-report-csv?own_idols=my_team_idol")
    assert r_csv.status_code == 200
    assert "boss_whale" in r_csv.text
    assert "6000" in r_csv.text

    # Verify new dashboard metrics, customer tiers, Excel .xlsx export, and import endpoint
    r_dash = client.get("/api/inbox-report?own_idols=my_team_idol&sort_by=hardness")
    assert r_dash.status_code == 200
    dash = r_dash.json()
    assert "funnel" in dash["summary"]
    assert "bond_distribution" in dash["summary"]
    assert "tier_counts" in dash["summary"]
    assert "avg_bond_score" in dash["summary"]
    assert "daily_stats" in dash["summary"]
    whale_row = next(it for it in dash["items"] if it["username"] == "boss_whale")
    assert whale_row["bond_score"] >= 70
    assert whale_row["care_progress"] >= 85
    assert whale_row["user_first_seen_at"] != ""
    assert whale_row["next_action"] != ""
    assert whale_row["customer_tier"] == "khach_cung"
    assert whale_row["chat_days_count"] == 3
    assert whale_row["message_dates"] == ["2026-12-18", "2026-12-19", "2026-12-20"]

    r_cung = client.get("/api/inbox-report?own_idols=my_team_idol&customer_tier=khach_cung")
    assert r_cung.status_code == 200
    assert [x["username"] for x in r_cung.json()["items"]] == ["boss_whale"]

    r_heavy = client.get("/api/inbox-report?own_idols=my_team_idol&customer_tier=heavy_chat")
    assert r_heavy.status_code == 200
    assert any(x["username"] == "chatty_friend" for x in r_heavy.json()["items"])

    r_xlsx = client.get("/api/export/inbox-report-xlsx?own_idols=my_team_idol")
    assert r_xlsx.status_code == 200
    assert r_xlsx.headers["content-type"].startswith("application/vnd.openxmlformats-officedocument")

    import base64
    b64_xlsx = base64.b64encode(r_xlsx.content).decode("ascii")
    r_imp = client.post(
        "/api/inbox-report/import",
        json={"filename": "report.xlsx", "content_base64": b64_xlsx, "own_idols": "my_team_idol"},
    )
    assert r_imp.status_code == 200
    assert r_imp.json()["imported"] >= 1

    r_del = client.delete("/api/inbox-report")
    assert r_del.status_code == 200
    assert r_del.json()["deleted"] >= 4
    assert client.get("/api/inbox-report").json()["summary"]["total_scanned"] == 0

