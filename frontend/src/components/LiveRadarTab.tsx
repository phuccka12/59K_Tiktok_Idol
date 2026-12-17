"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Globe,
  Plus,
  Radar,
  Radio,
  RefreshCw,
  Search,
  Sparkles,
  Users,
} from "lucide-react";
import { apiFetch, ApiError, formatNumber } from "@/lib/api";
import { CountryBadge, UserAvatar } from "./Badges";

export interface RadarRoomItem {
  username: string;
  nickname: string;
  title: string;
  avatar_url: string;
  url: string;
  is_live: boolean;
  is_crawling: boolean;
  in_pool: boolean;
  source: string;
  viewer_count: number;
  enter_count: number;
  follower_count: number | null;
  total_coins: number;
  unique_gifters: number;
  user_count: number;
  nationality_status: string;
  detected_country: string;
  checked_at: string;
}

interface RadarStateResponse {
  status: {
    scanning: boolean;
    scan_mode: string;
    done: number;
    total: number;
    live_found: number;
    last_message: string;
  };
  summary: {
    total_known: number;
    pool_count: number;
    pk_discovered_count: number;
    live_now_count: number;
  };
  rooms: RadarRoomItem[];
}

const SOURCE_LABELS: Record<string, { label: string; cls: string }> = {
  pool: {
    label: "🏊 Bể 24/7",
    cls: "bg-sky-50 text-sky-700 border-sky-200",
  },
  pk_discovered: {
    label: "⚔️ Tự bắt từ PK",
    cls: "bg-purple-50 text-purple-800 border-purple-200",
  },
  browser_feed: {
    label: "🌐 Săn từ Feed",
    cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
  },
  extension: {
    label: "🧩 Từ Extension",
    cls: "bg-amber-50 text-amber-800 border-amber-200",
  },
  manual: {
    label: "📋 Mới dán",
    cls: "bg-rose-50 text-rose-700 border-rose-200",
  },
  history: {
    label: "📚 Lịch sử DB",
    cls: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

export function LiveRadarTab({
  canOperate,
  onCrawlSoloRoom,
  onCopy,
  onNotify,
  onPoolUpdated,
}: {
  canOperate: boolean;
  onCrawlSoloRoom: (username: string) => void;
  onCopy: (txt: string) => void;
  onNotify: (msg: string) => void;
  onPoolUpdated?: (newLinksText?: string) => void;
}) {
  const [data, setData] = useState<RadarStateResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [scanScope, setScanScope] = useState("smart");
  const [browserKeyword, setBrowserKeyword] = useState("");
  const [showPasteBox, setShowPasteBox] = useState(false);
  const [pasteLinks, setPasteLinks] = useState("");

  const [onlyLive, setOnlyLive] = useState(true);
  const [hideVn, setHideVn] = useState(true);
  const [minViewers, setMinViewers] = useState("0");
  const [sortBy, setSortBy] = useState<"viewers" | "enters" | "coins">("viewers");
  const [searchQuery, setSearchQuery] = useState("");
  const [dropDeadOnSync, setDropDeadOnSync] = useState(false);

  const loadRadar = useCallback(async () => {
    try {
      const res = await apiFetch<RadarStateResponse>("/api/radar/state");
      setData(res);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRadar();
  }, [loadRadar]);

  useEffect(() => {
    const ms = data?.status.scanning ? 2000 : 10000;
    const t = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      loadRadar();
    }, ms);
    return () => clearInterval(t);
  }, [data?.status.scanning, loadRadar]);

  useEffect(() => {
    const onIngested = () => loadRadar();
    window.addEventListener("tt-studio-radar-updated", onIngested);
    return () => window.removeEventListener("tt-studio-radar-updated", onIngested);
  }, [loadRadar]);

  async function triggerApiScan(extra = "") {
    try {
      const limitMap: Record<string, number> = {
        smart: 55,
        pool: 45,
        pk_discovered: 75,
        all: 130,
      };
      await apiFetch("/api/radar/scan", {
        method: "POST",
        body: JSON.stringify({
          scope: scanScope,
          limit: limitMap[scanScope] || 55,
          extra_links: extra,
        }),
      });
      if (extra) {
        setPasteLinks("");
        setShowPasteBox(false);
      }
      onNotify("📡 Đang dò trực tiếp trạng thái LIVE & số người xem của các phòng...");
      await loadRadar();
    } catch (err) {
      onNotify("❌ " + (err instanceof ApiError ? err.message : "Không quét được Radar"));
    }
  }

  async function triggerBrowserDiscover() {
    try {
      await apiFetch("/api/radar/discover-browser", {
        method: "POST",
        body: JSON.stringify({
          target_count: 25,
          keyword: browserKeyword.trim(),
          foreign_only: hideVn,
          auto_add_to_pool: false,
        }),
      });
      onNotify(
        "🌐 Đang mở trình duyệt Chrome trên máy chủ để tự cuộn săn phòng LIVE đông người xem!"
      );
      await loadRadar();
    } catch (err) {
      onNotify("❌ " + (err instanceof ApiError ? err.message : "Không mở được trình duyệt"));
    }
  }

  async function handleAddOneToPool(username: string) {
    try {
      await apiFetch("/api/solo/save-to-pool", {
        method: "POST",
        body: JSON.stringify({ idol: username }),
      });
      onNotify(`✅ Đã thêm @${username} vào bể quét 24/7!`);
      onPoolUpdated?.();
      loadRadar();
    } catch (err) {
      onNotify("❌ " + (err instanceof ApiError ? err.message : "Không thêm được"));
    }
  }

  async function handleSyncTopToPool() {
    try {
      const res = await apiFetch<{
        added_count: number;
        removed_dead: number;
        links_text: string;
      }>("/api/radar/sync-top-to-pool", {
        method: "POST",
        body: JSON.stringify({
          min_viewers: Math.max(0, Number(minViewers) || 20),
          max_add: 15,
          drop_dead_zero_coins: dropDeadOnSync,
        }),
      });
      const deadMsg = res.removed_dead > 0 ? ` · đã dọn ${res.removed_dead} phòng tắt 0 xu` : "";
      onNotify(`⚡ Đã bơm ${res.added_count} phòng LIVE đông xem mới vào bể 24/7${deadMsg}!`);
      onPoolUpdated?.(res.links_text);
      loadRadar();
    } catch (err) {
      onNotify("❌ " + (err instanceof ApiError ? err.message : "Không đồng bộ được"));
    }
  }

  const filteredRooms = useMemo(() => {
    const list = (data?.rooms || []).filter((r) => {
      if (onlyLive && !r.is_live) return false;
      if (hideVn && r.nationality_status === "vietnamese") return false;
      if (Number(minViewers) > 0 && r.viewer_count < Number(minViewers)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.replace(/^@+/, "").trim().toLowerCase();
        const hay = `${r.username} ${r.nickname} ${r.title} ${r.detected_country}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (a.is_live !== b.is_live) return a.is_live ? -1 : 1;
      if (sortBy === "enters") {
        return b.enter_count - a.enter_count || b.viewer_count - a.viewer_count;
      }
      if (sortBy === "coins") {
        return b.total_coins - a.total_coins || b.viewer_count - a.viewer_count;
      }
      return b.viewer_count - a.viewer_count || b.enter_count - a.enter_count || b.total_coins - a.total_coins;
    });
    return list;
  }, [data?.rooms, onlyLive, hideVn, minViewers, sortBy, searchQuery]);

  const st = data?.status;
  const sum = data?.summary || {
    total_known: 0,
    pool_count: 0,
    pk_discovered_count: 0,
    live_now_count: 0,
  };

  return (
    <div className="space-y-4">
      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Phòng đang LIVE phát hiện</div>
          <div className="text-xl font-extrabold font-mono text-emerald-600 mt-0.5 flex items-center gap-1.5">
            <Radio className="w-4 h-4 text-emerald-500 animate-pulse" />
            {formatNumber(sum.live_now_count)}
          </div>
          <div className="text-[11px] text-slate-400">Có số người xem trực tiếp</div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Kho Đối Thủ PK tự bắt</div>
          <div className="text-xl font-extrabold font-mono text-purple-600 mt-0.5">
            {formatNumber(sum.pk_discovered_count)}
          </div>
          <div className="text-[11px] text-slate-400">Tự gom khi Idol nối PK / Co-host</div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Đang trong Bể 24/7</div>
          <div className="text-xl font-extrabold font-mono text-sky-600 mt-0.5">
            {formatNumber(sum.pool_count)}
          </div>
          <div className="text-[11px] text-slate-400">Danh sách xoay vòng chính</div>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 shadow-sm">
          <div className="text-[11px] font-semibold text-slate-500">Tổng kho kênh đã biết</div>
          <div className="text-xl font-extrabold font-mono text-amber-600 mt-0.5">
            {formatNumber(sum.total_known)}
          </div>
          <div className="text-[11px] text-slate-400">Bể + PK + Lịch sử + Extension</div>
        </div>
      </div>

      {/* Main Radar Control & Hunter Panel */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Radar className="w-4 h-4 text-[#fe2c55]" />
              Radar Săn Link LIVE Đông Người Xem &amp; Kho Đối Thủ PK Tự Động
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tự động đo <b>số người đang xem (👥 Viewers)</b> trên hơn {formatNumber(sum.total_known)} kênh (Bể 24/7 + {formatNumber(sum.pk_discovered_count)} kênh đối thủ PK mới + trình duyệt/Extension) để chọn đúng phòng đông khách nhất.
            </p>
          </div>

          {canOperate && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={scanScope}
                onChange={(e) => setScanScope(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
              >
                <option value="smart">⚡ Quét thông minh (Bể + PK mới + Top xu)</option>
                <option value="pk_discovered">⚔️ Quét kho Đối thủ PK mới ({sum.pk_discovered_count})</option>
                <option value="pool">🏊 Chỉ quét Bể 24/7 ({sum.pool_count})</option>
                <option value="all">🌐 Quét sâu toàn bộ (~130 kênh)</option>
              </select>

              <button
                type="button"
                disabled={st?.scanning}
                onClick={() => triggerApiScan()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#fe2c55] to-purple-600 hover:brightness-105 disabled:opacity-60 text-white text-xs font-extrabold shadow-sm cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${st?.scanning ? "animate-spin" : ""}`} />
                {st?.scanning ? `Đang dò ${st.done}/${st.total}...` : "📡 Quét Số Người Xem Ngay"}
              </button>

              <button
                type="button"
                onClick={() => setShowPasteBox((v) => !v)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                📋 Dán link để đo người xem
              </button>
            </div>
          )}
        </div>

        {/* Browser Auto-Feed Hunter & 1-Click Sync to 24/7 Pool */}
        {canOperate && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2.5 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                value={browserKeyword}
                onChange={(e) => setBrowserKeyword(e.target.value)}
                placeholder="Từ khóa săn LIVE mới (VD: dance, girl group, pk - để trống = trang chủ LIVE)..."
                className="w-64 sm:w-80 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 outline-none focus:bg-white focus:border-sky-500"
              />
              <button
                type="button"
                disabled={st?.scanning}
                onClick={triggerBrowserDiscover}
                title="Mở Chrome trên máy chủ tự lướt TikTok LIVE gom 25 phòng đông người xem nhất"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-xs font-bold shadow-sm cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" /> Mở Chrome Săn Link Mới
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={dropDeadOnSync}
                  onChange={(e) => setDropDeadOnSync(e.target.checked)}
                  className="accent-rose-600 w-3.5 h-3.5"
                />
                Kèm dọn phòng tắt 0 xu
              </label>
              <button
                type="button"
                onClick={handleSyncTopToPool}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> Bơm Top Phòng Đông Xem → Bể 24/7
              </button>
            </div>
          </div>
        )}

        {/* Paste Bulk Links to Measure Live Viewer Count */}
        {showPasteBox && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
            <textarea
              value={pasteLinks}
              onChange={(e) => setPasteLinks(e.target.value)}
              rows={3}
              placeholder="Dán 1 hoặc nhiều link TikTok / @username vào đây để đo ngay phòng nào đang bật LIVE & bao nhiêu người xem..."
              className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-xs font-mono text-slate-800 outline-none focus:border-sky-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPasteBox(false)}
                className="px-3 py-1 rounded-lg bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={!pasteLinks.trim() || st?.scanning}
                onClick={() => triggerApiScan(pasteLinks)}
                className="px-3.5 py-1 rounded-lg bg-[#fe2c55] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
              >
                📡 Kiểm tra số người xem ngay
              </button>
            </div>
          </div>
        )}

        {/* Live Scan Progress Bar */}
        {st && (st.scanning || st.last_message) && (
          <div className="rounded-xl bg-indigo-50/70 border border-indigo-200 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-indigo-900">{st.last_message}</span>
            {st.scanning && st.total > 0 && (
              <span className="font-mono font-extrabold text-indigo-700">
                {Math.round((st.done / Math.max(1, st.total)) * 100)}% ({st.live_found} LIVE)
              </span>
            )}
          </div>
        )}

        {/* Filter & Sort Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên phòng, tiêu đề, quốc gia..."
                className="rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-800 outline-none focus:bg-white focus:border-sky-500 w-52"
              />
            </div>

            <button
              type="button"
              onClick={() => setOnlyLive((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                onlyLive
                  ? "bg-emerald-100 border-emerald-300 text-emerald-800"
                  : "bg-slate-50 border-slate-200 text-slate-600"
              }`}
            >
              🟢 Chỉ phòng Đang LIVE
            </button>

            <button
              type="button"
              onClick={() => setHideVn((v) => !v)}
              className={`px-3 py-1.5 rounded-xl border font-bold cursor-pointer ${
                hideVn
                  ? "bg-sky-100 border-sky-300 text-sky-800"
                  : "bg-slate-50 border-slate-200 text-slate-600"
              }`}
            >
              <Globe className="w-3.5 h-3.5 inline mr-1" />
              Loại phòng Việt Nam
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={minViewers}
              onChange={(e) => setMinViewers(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 cursor-pointer"
            >
              <option value="0">👥 Mọi lượng người xem</option>
              <option value="30">👥 ≥ 30 đang xem</option>
              <option value="100">🔥 ≥ 100 đang xem</option>
              <option value="300">🚀 ≥ 300 đang xem</option>
              <option value="1000">👑 ≥ 1,000 đang xem</option>
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "viewers" | "enters" | "coins")}
              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 font-bold text-slate-700 cursor-pointer"
            >
              <option value="viewers">📊 Sắp xếp: Đông người đang xem nhất</option>
              <option value="enters">🔥 Sắp xếp: Tổng lượt vào phòng cao nhất</option>
              <option value="coins">🪙 Sắp xếp: Lịch sử nổ xu cao nhất</option>
            </select>
          </div>
        </div>

        {/* Ranked Rooms Table */}
        <div className="rounded-2xl border border-slate-200 overflow-hidden">
          <div className="max-h-[600px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200 z-10">
                <tr>
                  <th className="px-3 py-2.5 w-10">#</th>
                  <th className="px-3 py-2.5">Phòng LIVE / Tiêu đề</th>
                  <th className="px-3 py-2.5">Số người đang xem</th>
                  <th className="px-3 py-2.5">Nguồn / Follower</th>
                  <th className="px-3 py-2.5">Lịch sử Xu DB</th>
                  <th className="px-3 py-2.5 text-right">Thao tác nhanh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && filteredRooms.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      Đang tải dữ liệu Radar...
                    </td>
                  </tr>
                ) : filteredRooms.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-500 space-y-2">
                      <div className="font-bold">
                        Chưa có phòng nào khớp bộ lọc hiện tại.
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Bấm <b>📡 Quét Số Người Xem Ngay</b> ở góc trên để dò trực tiếp những phòng đang bật LIVE &amp; đông người xem nhất!
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRooms.map((r, idx) => {
                    const srcMeta = SOURCE_LABELS[r.source] || SOURCE_LABELS.history;
                    return (
                      <tr key={r.username} className="hover:bg-sky-50/50 transition">
                        <td className="px-3 py-2.5 font-mono font-bold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <UserAvatar username={r.username} avatarUrl={r.avatar_url} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="font-extrabold text-slate-900">
                                  @{r.username}
                                </span>
                                {r.is_live ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    LIVE
                                  </span>
                                ) : (
                                  <span className="px-1.5 py-0.5 rounded-full bg-slate-100 text-slate-500 text-[10px] font-semibold">
                                    Tắt
                                  </span>
                                )}
                                {r.is_crawling && (
                                  <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold">
                                    🎯 Đang bắt
                                  </span>
                                )}
                                <CountryBadge country={r.detected_country} />
                              </div>
                              <div className="text-[11px] text-slate-500 truncate max-w-[290px]">
                                {[r.nickname, r.title].filter(Boolean).join(" · ") || r.url}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {r.is_live ? (
                            <div>
                              <div className="inline-flex items-center gap-1 font-mono font-extrabold text-sm text-emerald-700">
                                <Users className="w-3.5 h-3.5 text-emerald-600" />
                                {formatNumber(r.viewer_count)} xem
                              </div>
                              {r.enter_count > 0 && (
                                <div className="text-[10.5px] font-mono text-slate-400">
                                  {formatNumber(r.enter_count)} lượt vào
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold border ${srcMeta.cls}`}
                          >
                            {srcMeta.label}
                          </span>
                          {r.follower_count != null && (
                            <div className="text-[10.5px] font-mono text-slate-500 mt-0.5">
                              {formatNumber(r.follower_count)} Flw
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {r.total_coins > 0 ? (
                            <div>
                              <div className="font-mono font-extrabold text-amber-600">
                                {formatNumber(r.total_coins)} xu
                              </div>
                              <div className="text-[10.5px] text-slate-400">
                                {r.unique_gifters} đại gia
                              </div>
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400">Chưa cào xu</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {canOperate && (
                              <button
                                type="button"
                                onClick={() => onCrawlSoloRoom(r.username)}
                                title={`Nhảy sang Tab Phòng Lẻ bắt trực tiếp @${r.username} ngay`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-gradient-to-r from-[#fe2c55] to-purple-600 hover:brightness-105 text-white text-[11px] font-extrabold cursor-pointer"
                              >
                                <Crosshair className="w-3 h-3" /> Soi riêng
                              </button>
                            )}
                            {r.in_pool ? (
                              <span className="inline-flex items-center gap-0.5 px-2 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-bold">
                                <CheckCircle2 className="w-3 h-3" /> Bể 24/7
                              </span>
                            ) : (
                              canOperate && (
                                <button
                                  type="button"
                                  onClick={() => handleAddOneToPool(r.username)}
                                  className="inline-flex items-center gap-0.5 px-2 py-1 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-[10.5px] font-bold cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" /> +24/7
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              onClick={() => onCopy(r.url)}
                              title="Copy link LIVE"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <a
                              href={r.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Mở xem LIVE trên TikTok"
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-sky-600"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
