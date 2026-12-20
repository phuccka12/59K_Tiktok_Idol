from __future__ import annotations

import asyncio
import io
import json
import time
import zipfile
from pathlib import Path
from typing import Any, Optional

import httpx
from TikTokLive import TikTokLiveClient

CACHE_DIR = Path(__file__).resolve().parent.parent / "output" / "gift_effects_cache"
CATALOG_FILE = CACHE_DIR / "catalog_index.json"
CATALOG_TTL_SECONDS = 24 * 3600

# Các quà biểu tượng được seed sẵn (phòng trường hợp mạng chậm lần đầu vẫn map tức thì)
SEED_GIFTS: list[dict[str, Any]] = [
    {
        "gift_id": 9072,
        "name": "TikTok Universe",
        "coins": 44999,
        "effect_id": 7306,
        "icon_url": "https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/8f471afbcebfda3841a6cc515e381f58~tplv-obj.webp",
    },
    {
        "gift_id": 1514428,
        "name": "TikTok Wonderland",
        "coins": 44999,
        "effect_id": 251035,
        "icon_url": "",
    },
    {
        "gift_id": 9427,
        "name": "Pegasus",
        "coins": 42999,
        "effect_id": 8883,
        "icon_url": "",
    },
    {
        "gift_id": 1470920,
        "name": "Scion of the Sea",
        "coins": 42999,
        "effect_id": 249874,
        "icon_url": "",
    },
    {
        "gift_id": 9092,
        "name": "Fire Phoenix",
        "coins": 41999,
        "effect_id": 6669,
        "icon_url": "",
    },
    {
        "gift_id": 8651,
        "name": "Thunder Falcon",
        "coins": 39999,
        "effect_id": 23503,
        "icon_url": "",
    },
    {
        "gift_id": 8582,
        "name": "TikTok Stars",
        "coins": 39999,
        "effect_id": 7383,
        "icon_url": "",
    },
    {
        "gift_id": 16284,
        "name": "Zeus",
        "coins": 34000,
        "effect_id": 6401,
        "icon_url": "",
    },
    {
        "gift_id": 7823,
        "name": "Leon and Lion",
        "coins": 34000,
        "effect_id": 7575,
        "icon_url": "",
    },
    {
        "gift_id": 8391,
        "name": "Sam the Whale",
        "coins": 30000,
        "effect_id": 6423,
        "icon_url": "",
    },
    {
        "gift_id": 6369,
        "name": "Lion",
        "coins": 29999,
        "effect_id": 6585,
        "icon_url": "https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/4fb89af2082a290b37d704e20f4fe729~tplv-obj.webp",
    },
    {
        "gift_id": 7610,
        "name": "Dragon Flame",
        "coins": 26999,
        "effect_id": 23504,
        "icon_url": "",
    },
    {
        "gift_id": 7319,
        "name": "Phoenix",
        "coins": 25999,
        "effect_id": 23513,
        "icon_url": "",
    },
    {
        "gift_id": 12853,
        "name": "Level Ship",
        "coins": 21000,
        "effect_id": 12230,
        "icon_url": "",
    },
    {
        "gift_id": 6833,
        "name": "Castle Fantasy",
        "coins": 20000,
        "effect_id": 9667,
        "icon_url": "",
    },
    {
        "gift_id": 6089,
        "name": "Sports Car",
        "coins": 7000,
        "effect_id": 365,
        "icon_url": "https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/e7ce188f898714bf1724fca93266d092~tplv-obj.webp",
    },
    {
        "gift_id": 11046,
        "name": "Galaxy",
        "coins": 1000,
        "effect_id": 9468,
        "icon_url": "https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/79a02148079527079f7599150da9fd28.png~tplv-obj.webp",
    },
    {
        "gift_id": 7168,
        "name": "Money Gun",
        "coins": 500,
        "effect_id": 7839,
        "icon_url": "https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/e0589e95a2b41970f0f30f6202f5fce6~tplv-obj.webp",
    },
]


class GiftEffectsManager:
    """
    Quản lý kho 2.132+ hiệu ứng video 3D Alpha gốc của TikTok LIVE:
      - Đồng bộ danh mục gift_id -> primary_effect_id -> zip URL trên CDN TikTok.
      - Giải nén output.mp4 + config.json (chuẩn ByteDance AlphaPlayer RGB + Alpha mask) vào ổ đĩa 1 lần duy nhất.
      - Phục vụ tức thì (<1ms từ cache đĩa) để WebGL Alpha Shader dựng hình 3D trong suốt 60fps không giật lag.
    """

    def __init__(self) -> None:
        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        self._catalog_lock = asyncio.Lock()
        self._download_locks: dict[int, asyncio.Lock] = {}
        self._loaded = False
        self._updated_at: float = 0.0
        self._effect_urls: dict[int, list[str]] = {}
        self._gifts_by_id: dict[int, dict[str, Any]] = {}
        self._gift_id_by_name: dict[str, int] = {}
        self._seed_defaults()
        self._load_disk_catalog()

    def _seed_defaults(self) -> None:
        for item in SEED_GIFTS:
            gid = int(item["gift_id"])
            self._gifts_by_id[gid] = dict(item)
            self._gift_id_by_name[item["name"].strip().lower()] = gid

    def _load_disk_catalog(self) -> None:
        if not CATALOG_FILE.exists():
            return
        try:
            raw = json.loads(CATALOG_FILE.read_text(encoding="utf-8"))
            self._updated_at = float(raw.get("updated_at") or 0.0)
            for k, urls in (raw.get("effects") or {}).items():
                if urls:
                    self._effect_urls[int(k)] = list(urls)
            for g in raw.get("gifts") or []:
                gid = int(g.get("gift_id") or 0)
                if gid <= 0:
                    continue
                prev = self._gifts_by_id.get(gid) or {}
                merged = {
                    "gift_id": gid,
                    "name": g.get("name") or prev.get("name") or f"Gift #{gid}",
                    "coins": int(g.get("coins") or prev.get("coins") or 0),
                    "effect_id": int(g.get("effect_id") or prev.get("effect_id") or 0),
                    "icon_url": g.get("icon_url") or prev.get("icon_url") or "",
                }
                self._gifts_by_id[gid] = merged
                nm_key = str(merged["name"]).strip().lower()
                if nm_key and (nm_key not in self._gift_id_by_name or merged["effect_id"] > 0):
                    self._gift_id_by_name[nm_key] = gid
            self._loaded = bool(self._effect_urls)
        except Exception:
            pass

    def _save_disk_catalog(self) -> None:
        try:
            CACHE_DIR.mkdir(parents=True, exist_ok=True)
            payload = {
                "updated_at": self._updated_at,
                "effects": {str(k): v for k, v in self._effect_urls.items()},
                "gifts": list(self._gifts_by_id.values()),
            }
            tmp = CATALOG_FILE.with_suffix(".tmp")
            tmp.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
            tmp.replace(CATALOG_FILE)
        except Exception:
            pass

    def register_live_gift(
        self,
        *,
        gift_id: int,
        gift_name: str,
        unit_coins: int,
        effect_id: int,
        icon_url: str = "",
    ) -> int:
        """Cập nhật nóng mã hiệu ứng 3D từ gói WebSocket GiftEvent thực tế (kể cả quà sự kiện mới ra)."""
        resolved_eid = int(effect_id or 0)
        nm_clean = (gift_name or "").strip()
        nm_key = nm_clean.lower()

        if gift_id > 0:
            existing = self._gifts_by_id.get(gift_id)
            if not resolved_eid and existing:
                resolved_eid = int(existing.get("effect_id") or 0)
            if not resolved_eid and nm_key in self._gift_id_by_name:
                ref = self._gifts_by_id.get(self._gift_id_by_name[nm_key])
                if ref:
                    resolved_eid = int(ref.get("effect_id") or 0)

            if resolved_eid > 0 or gift_id not in self._gifts_by_id:
                self._gifts_by_id[gift_id] = {
                    "gift_id": gift_id,
                    "name": nm_clean or (existing.get("name") if existing else f"Gift #{gift_id}"),
                    "coins": int(unit_coins or (existing.get("coins") if existing else 0)),
                    "effect_id": resolved_eid or int(existing.get("effect_id") or 0) if existing else resolved_eid,
                    "icon_url": icon_url or (existing.get("icon_url") if existing else ""),
                }
                if nm_key and resolved_eid > 0:
                    self._gift_id_by_name[nm_key] = gift_id
        elif not resolved_eid and nm_key in self._gift_id_by_name:
            ref = self._gifts_by_id.get(self._gift_id_by_name[nm_key])
            if ref:
                resolved_eid = int(ref.get("effect_id") or 0)

        return resolved_eid

    def resolve_effect_id(
        self,
        *,
        effect_id: int = 0,
        gift_id: int = 0,
        gift_name: str = "",
    ) -> int:
        if effect_id and effect_id > 0:
            return int(effect_id)
        if gift_id and gift_id in self._gifts_by_id:
            eid = int(self._gifts_by_id[gift_id].get("effect_id") or 0)
            if eid > 0:
                return eid
        nm_key = (gift_name or "").strip().lower()
        if nm_key and nm_key in self._gift_id_by_name:
            ref = self._gifts_by_id.get(self._gift_id_by_name[nm_key])
            if ref and int(ref.get("effect_id") or 0) > 0:
                return int(ref["effect_id"])
        return 0

    async def ensure_catalog_synced(self, force: bool = False) -> None:
        now = time.time()
        if not force and self._loaded and (now - self._updated_at < CATALOG_TTL_SECONDS):
            return
        async with self._catalog_lock:
            now = time.time()
            if not force and self._loaded and (now - self._updated_at < CATALOG_TTL_SECONDS):
                return
            client = TikTokLiveClient(unique_id="@star.e.101")
            try:
                # 1. Tải danh mục 850+ quà tặng kèm icon + số xu + primary_effect_id
                try:
                    gift_data = await client.web.fetch_gift_list()
                    gifts = (gift_data.get("data") or {}).get("gifts") or gift_data.get("gifts") or []
                    for g in gifts:
                        gid = int(g.get("id") or 0)
                        if gid <= 0:
                            continue
                        eid = int(g.get("primary_effect_id") or 0)
                        img_urls = ((g.get("image") or {}).get("url_list")) or (
                            (g.get("icon") or {}).get("url_list")
                        ) or []
                        icon_url = str(img_urls[0]) if img_urls else ""
                        nm = str(g.get("name") or "").strip()
                        coins = int(g.get("diamond_count") or 0)
                        prev = self._gifts_by_id.get(gid) or {}
                        self._gifts_by_id[gid] = {
                            "gift_id": gid,
                            "name": nm or prev.get("name") or f"Gift #{gid}",
                            "coins": coins or int(prev.get("coins") or 0),
                            "effect_id": eid or int(prev.get("effect_id") or 0),
                            "icon_url": icon_url or prev.get("icon_url") or "",
                        }
                        if nm and (eid > 0 or nm.lower() not in self._gift_id_by_name):
                            self._gift_id_by_name[nm.lower()] = gid
                except Exception:
                    pass

                # 2. Tải toàn bộ 2.132+ gói hiệu ứng 3D AlphaPlayer từ TikTok Webcast
                eff_resp = await client.web._httpx.get(
                    "https://webcast.tiktok.com/webcast/assets/effects/",
                    params={
                        "aid": "1233",
                        "version_code": "320000",
                        "device_platform": "android",
                    },
                    timeout=20.0,
                )
                if eff_resp.status_code == 200:
                    assets = (eff_resp.json().get("data") or {}).get("assets") or []
                    for a in assets:
                        aid = int(a.get("id") or 0)
                        urls = list(((a.get("resource_url") or {}).get("url_list")) or [])
                        if not urls and a.get("resource_uri"):
                            urls = [str(a["resource_uri"])]
                        if aid > 0 and urls:
                            self._effect_urls[aid] = urls

                if self._effect_urls:
                    self._loaded = True
                    self._updated_at = time.time()
                    self._save_disk_catalog()
            finally:
                try:
                    await client.web.close()
                except Exception:
                    pass

    def get_cached_mp4_path(self, effect_id: int) -> Optional[Path]:
        p = CACHE_DIR / f"{int(effect_id)}.mp4"
        return p if p.exists() and p.stat().st_size > 0 else None

    @staticmethod
    def _normalize_alpha_config(effect_id: int, raw_cfg: dict[str, Any]) -> dict[str, Any]:
        layer = raw_cfg.get("portrait") or raw_cfg.get("landscape") or raw_cfg
        vw = int(layer.get("videoW") or 1440)
        vh = int(layer.get("videoH") or 1280)
        w = int(layer.get("w") or (vw // 2))
        h = int(layer.get("h") or vh)
        rgb = list(layer.get("rgbFrame") or [0, 0, w, h])
        alpha = list(layer.get("aFrame") or [w, 0, w, h])
        return {
            "effect_id": int(effect_id),
            "video_url": f"/api/gift-effects/video/{int(effect_id)}.mp4",
            "videoW": vw,
            "videoH": vh,
            "w": w,
            "h": h,
            "rgbFrame": [int(x) for x in rgb[:4]],
            "aFrame": [int(x) for x in alpha[:4]],
            "frames": int(layer.get("f") or 0),
            "has_audio": bool(layer.get("has_audio")),
        }

    async def ensure_effect_cached(self, effect_id: int) -> Optional[dict[str, Any]]:
        eid = int(effect_id or 0)
        if eid <= 0:
            return None

        CACHE_DIR.mkdir(parents=True, exist_ok=True)
        mp4_path = CACHE_DIR / f"{eid}.mp4"
        cfg_path = CACHE_DIR / f"{eid}.json"

        if mp4_path.exists() and cfg_path.exists() and mp4_path.stat().st_size > 0:
            try:
                raw_cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
                return self._normalize_alpha_config(eid, raw_cfg)
            except Exception:
                pass

        lock = self._download_locks.setdefault(eid, asyncio.Lock())
        async with lock:
            if mp4_path.exists() and cfg_path.exists() and mp4_path.stat().st_size > 0:
                try:
                    raw_cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
                    return self._normalize_alpha_config(eid, raw_cfg)
                except Exception:
                    pass

            await self.ensure_catalog_synced()
            urls = self._effect_urls.get(eid)
            if not urls:
                await self.ensure_catalog_synced(force=True)
                urls = self._effect_urls.get(eid)
            if not urls:
                return None

            zip_bytes: Optional[bytes] = None
            async with httpx.AsyncClient(
                timeout=28.0,
                follow_redirects=True,
                headers={"User-Agent": "Mozilla/5.0"},
            ) as cl:
                for u in urls:
                    try:
                        resp = await cl.get(u)
                        if resp.status_code == 200 and len(resp.content) > 200:
                            zip_bytes = resp.content
                            break
                    except Exception:
                        continue

            if not zip_bytes:
                return None

            def _extract_sync(data: bytes) -> Optional[dict[str, Any]]:
                with zipfile.ZipFile(io.BytesIO(data)) as zf:
                    names = [i.filename for i in zf.infolist() if not i.is_dir()]
                    cfg_Files = [n for n in names if n.lower().endswith("config.json")]
                    mp4_files = [n for n in names if n.lower().endswith(".mp4")]
                    if not mp4_files:
                        return None
                    raw_cfg: dict[str, Any] = {}
                    if cfg_Files:
                        raw_cfg = json.loads(zf.read(cfg_Files[0]).decode("utf-8", errors="ignore"))
                    layer = raw_cfg.get("portrait") or raw_cfg.get("landscape") or {}
                    preferred_mp4 = str(layer.get("path") or "").strip()
                    chosen_mp4 = mp4_files[0]
                    if preferred_mp4:
                        for cand in mp4_files:
                            if cand.endswith(preferred_mp4):
                                chosen_mp4 = cand
                                break

                    tmp_mp4 = mp4_path.with_suffix(".mp4.tmp")
                    tmp_mp4.write_bytes(zf.read(chosen_mp4))
                    tmp_mp4.replace(mp4_path)

                    tmp_cfg = cfg_path.with_suffix(".json.tmp")
                    tmp_cfg.write_text(json.dumps(raw_cfg, ensure_ascii=False), encoding="utf-8")
                    tmp_cfg.replace(cfg_path)
                    return raw_cfg

            extracted_cfg = await asyncio.to_thread(_extract_sync, zip_bytes)
            if extracted_cfg is None:
                return None
            return self._normalize_alpha_config(eid, extracted_cfg)

    async def list_animated_gifts(self) -> list[dict[str, Any]]:
        await self.ensure_catalog_synced()
        seen_effects: set[int] = set()
        items: list[dict[str, Any]] = []
        all_gifts = sorted(
            self._gifts_by_id.values(),
            key=lambda g: (int(g.get("coins") or 0), 1 if g.get("icon_url") else 0),
            reverse=True,
        )
        for g in all_gifts:
            eid = int(g.get("effect_id") or 0)
            if eid <= 0:
                continue
            if self._effect_urls and eid not in self._effect_urls:
                continue
            # Gom các quà trùng cùng 1 mã hiệu ứng + cùng tên để danh sách Kho Test gọn đẹp
            dedupe = (eid, str(g.get("name") or "").strip().lower())
            if eid in seen_effects and not g.get("icon_url"):
                continue
            seen_effects.add(eid)
            items.append(
                {
                    "gift_id": int(g["gift_id"]),
                    "name": str(g["name"]),
                    "coins": int(g.get("coins") or 0),
                    "effect_id": eid,
                    "icon_url": str(g.get("icon_url") or ""),
                    "cached": (CACHE_DIR / f"{eid}.mp4").exists(),
                }
            )
        # Bỏ các bản trùng tên giữ bản có icon_url
        unique_by_name: dict[str, dict[str, Any]] = {}
        for it in items:
            key = f"{it['name'].strip().lower()}:{it['coins']}"
            prev = unique_by_name.get(key)
            if prev is None or (not prev["icon_url"] and it["icon_url"]):
                unique_by_name[key] = it
        result = sorted(unique_by_name.values(), key=lambda x: (-x["coins"], x["name"]))
        return result


gift_effects_manager = GiftEffectsManager()
