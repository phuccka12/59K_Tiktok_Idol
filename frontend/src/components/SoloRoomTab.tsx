"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Crosshair,
  ExternalLink,
  MessageSquare,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Square,
  Terminal,
  Zap,
} from "lucide-react";
import { apiFetch, ApiError, formatNumber } from "@/lib/api";
import { launchVipOutreach } from "@/lib/chattransBridge";
import { loadDmTemplate, renderDmMessage } from "@/lib/dmTemplate";
import type { CrawledUser, RecentGift, RoomSupporter, TopGifter } from "@/lib/types";
import {
  CountryBadge,
  GenderBadge,
  GiftChips,
  LevelBadge,
  UserAvatar,
} from "./Badges";

interface SoloStateResponse {
  running: boolean;
  idol_username: string;
  viewing_idol: string;
  is_connected: boolean;
  in_pool: boolean;
  started_at: string;
  config: {
    min_level: number;
    max_level: number;
    region_mode: string;
    verified_public_only: boolean;
  };
  last_error: string;
  session_stats: {
    total_events: number;
    seen_users: number;
    matched_new: number;
    gift_drops: number;
    total_gift_coins: number;
  };
  logs: string[];
  room_data: {
    total_room_coins: number;
    top_gifters: TopGifter[];
    recent_gifts: RecentGift[];
    room_supporters: RoomSupporter[];
    caught_users: CrawledUser[];
  };
}

export function SoloRoomTab({
  canOperate,
  initialRoom,
  onClearInitialRoom,
  activePoolRooms,
  liveGiftSignal,
  onSelectGifter,
  onCopy,
  onNotify,
  onSoloBadgeChange,
  onRefreshMainState,
}: {
  canOperate: boolean;
  initialRoom?: string;
  onClearInitialRoom?: () => void;
  activePoolRooms: string[];
  liveGiftSignal: RecentGift | null;
  onSelectGifter: (userId: string) => void;
  onCopy: (txt: string) => void;
  onNotify: (msg: string) => void;
  onSoloBadgeChange?: (badge: string | null) => void;
  onRefreshMainState?: () => void;
}) {
  const [linkInput, setLinkInput] = useState("");
  const [minLevel, setMinLevel] = useState("18");
  const [maxLevel, setMaxLevel] = useState("50");
  const [regionMode, setRegionMode] = useState("foreign_strict");
  const [verifiedPublicOnly, setVerifiedPublicOnly] = useState(true);
  const [busy, setBusy] = useState(false);
  const [subTab, setSubTab] = useState<"gifters" | "users" | "supporters">("gifters");
  const [soloState, setSoloState] = useState<SoloStateResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadSoloState = useCallback(
    async (explicitIdol?: string) => {
      try {
        const p = new URLSearchParams();
        if (explicitIdol) p.set("idol", explicitIdol);
        p.set("region_mode", regionMode);
        const data = await apiFetch<SoloStateResponse>(`/api/solo/state?${p.toString()}`);
        setSoloState(data);
        onSoloBadgeChange?.(
          data.running && data.idol_username ? `@${data.idol_username}` : null
        );
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    },
    [onSoloBadgeChange, regionMode]
  );

  useEffect(() => {
    loadSoloState();
  }, [loadSoloState]);

  useEffect(() => {
    if (!initialRoom) return;
    const clean = initialRoom.replace(/^@+/, "").trim();
    if (!clean) return;
    onClearInitialRoom?.();
    const url = `https://www.tiktok.com/@${clean}/live`;
    setLinkInput(url);
    if (canOperate) {
      handleStartSolo(url);
    } else {
      loadSoloState(clean);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRoom]);

  useEffect(() => {
    const intervalMs = soloState?.running ? 3500 : 10000;
    const timer = setInterval(() => {
      if (document.visibilityState === "hidden") return;
      loadSoloState();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [soloState?.running, loadSoloState]);

  useEffect(() => {
    if (!liveGiftSignal || !soloState?.viewing_idol) return;
    if (
      liveGiftSignal.idol_username.toLowerCase() !==
      soloState.viewing_idol.toLowerCase()
    ) {
      return;
    }
    if (
      regionMode === "foreign_strict" &&
      liveGiftSignal.nationality_status !== "foreign_confirmed"
    ) {
      return;
    }
    if (
      regionMode === "exclude_vn" &&
      liveGiftSignal.nationality_status === "vietnamese"
    ) {
      return;
    }
    setSoloState((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        room_data: {
          ...prev.room_data,
          total_room_coins: prev.room_data.total_room_coins + liveGiftSignal.total_coins,
          recent_gifts: [liveGiftSignal, ...prev.room_data.recent_gifts].slice(0, 80),
        },
      };
    });
  }, [liveGiftSignal, soloState?.viewing_idol]);

  async function handleStartSolo(overrideLink?: string) {
    const raw = (overrideLink ?? linkInput).trim();
    if (!raw) {
      onNotify("⚠️ Hãy dán link phòng TikTok LIVE hoặc @username trước nhé!");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; idol_username: string }>("/api/solo/start", {
        method: "POST",
        body: JSON.stringify({
          link: raw,
          min_level: Math.max(1, Number(minLevel) || 18),
          max_level: Math.min(60, Number(maxLevel) || 50),
          region_mode: regionMode,
          verified_public_only: verifiedPublicOnly,
          retry_offline_seconds: 20,
          save_to_pool: false,
        }),
      });
      setLinkInput(`https://www.tiktok.com/@${res.idol_username}/live`);
      onNotify(`🎯 Đang bắt trực tiếp riêng phòng @${res.idol_username}!`);
      await loadSoloState(res.idol_username);
    } catch (err) {
      onNotify(
        "❌ " + (err instanceof ApiError ? err.message : "Không thể bắt đầu crawl phòng này")
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleStopSolo() {
    setBusy(true);
    try {
      await apiFetch("/api/solo/stop", { method: "POST" });
      onNotify("⏹ Đã dừng phiên crawl phòng lẻ (dữ liệu đã lưu đầy đủ).");
      await loadSoloState();
    } catch (err) {
      onNotify("❌ " + (err instanceof ApiError ? err.message : "Không dừng được"));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveToPool() {
    const target = soloState?.viewing_idol;
    if (!target) return;
    try {
      await apiFetch("/api/solo/save-to-pool", {
        method: "POST",
        body: JSON.stringify({ idol: target }),
      });
      onNotify(`✅ Đã thêm @${target} vào danh sách quét 24/7!`);
      onRefreshMainState?.();
      await loadSoloState(target);
    } catch (err) {
      onNotify("❌ " + (err instanceof ApiError ? err.message : "Không lưu được vào bể 24/7"));
    }
  }

  const viewing = soloState?.viewing_idol || "";
  const rd = soloState?.room_data || {
    total_room_coins: 0,
    top_gifters: [],
    recent_gifts: [],
    room_supporters: [],
    caught_users: [],
  };
  const ss = soloState?.session_stats || {
    total_events: 0,
    seen_users: 0,
    matched_new: 0,
    gift_drops: 0,
    total_gift_coins: 0,
  };

  return (
    <div className="space-y-4">
      {/* Control Card: Paste 1 Room Link & Crawl Immediately */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-2">
              <Crosshair className="w-4 h-4 text-[#fe2c55]" />
              Soi &amp; Crawl Riêng Từng Phòng LIVE (Độc lập với bể 24/7)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Dán bất kỳ link TikTok LIVE hoặc <code className="font-mono">@username</code> để bắt trực tiếp riêng phòng đó ngay lập tức — không làm mất danh sách 24/7 của bạn.
            </p>
          </div>

          {viewing && (
            <div className="flex flex-wrap items-center gap-1.5">
              {soloState?.in_pool ? (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Đã nằm trong bể 24/7
                </span>
              ) : (
                canOperate && (
                  <button
                    type="button"
                    onClick={handleSaveToPool}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-xs font-bold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Lưu phòng @{viewing} vào bể 24/7
                  </button>
                )
              )}
              <a
                href={`https://www.tiktok.com/@${viewing}/live`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold"
              >
                Mở LIVE @{viewing} <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          )}
        </div>

        {/* Link Input + Start/Stop Buttons */}
        {canOperate && (
          <div className="flex flex-col lg:flex-row gap-2.5">
            <input
              value={linkInput}
              onChange={(e) => setLinkInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleStartSolo();
                }
              }}
              placeholder="🔗 Dán link phòng TikTok LIVE (VD: https://www.tiktok.com/@star.e.101/live hoặc @star.e.101)..."
              className="flex-1 rounded-xl border border-slate-300 bg-slate-50/70 px-3.5 py-2 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:border-[#fe2c55] outline-none font-medium"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleStartSolo()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#fe2c55] to-purple-600 hover:brightness-105 disabled:opacity-60 text-white text-xs font-extrabold shadow-sm cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {soloState?.running ? "Đổi sang Quét Phòng Này" : "🎯 Quét Riêng Phòng Này"}
              </button>
              {soloState?.running && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleStopSolo}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-extrabold cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" /> Dừng Phòng Lẻ
                </button>
              )}
              <button
                type="button"
                onClick={() => loadSoloState()}
                title="Làm mới dữ liệu phòng"
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Filter Options Row + Quick Active Room Chips */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-slate-100 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-slate-600">Lọc cấp:</span>
            <input
              type="number"
              min={1}
              max={60}
              value={minLevel}
              onChange={(e) => setMinLevel(e.target.value)}
              className="w-14 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center font-mono font-bold text-slate-800"
            />
            <span className="text-slate-400">→</span>
            <input
              type="number"
              min={1}
              max={60}
              value={maxLevel}
              onChange={(e) => setMaxLevel(e.target.value)}
              className="w-14 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-center font-mono font-bold text-slate-800"
            />

            <select
              value={regionMode}
              onChange={(e) => setRegionMode(e.target.value)}
              className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-bold text-slate-700 cursor-pointer"
            >
              <option value="foreign_strict">🌍 Chỉ Quốc tế (Strict)</option>
              <option value="exclude_vn">🚫 Loại trừ Việt Nam</option>
              <option value="all">🌐 Lấy tất cả quốc tịch</option>
            </select>

            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedPublicOnly}
                onChange={(e) => setVerifiedPublicOnly(e.target.checked)}
                className="accent-sky-600 w-3.5 h-3.5"
              />
              🔓 Chỉ lưu TK công khai
            </label>
          </div>

          {activePoolRooms.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-bold text-slate-400">Đang LIVE sẵn:</span>
              {activePoolRooms.slice(0, 5).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setLinkInput(`https://www.tiktok.com/@${r}/live`);
                    if (canOperate) {
                      handleStartSolo(`https://www.tiktok.com/@${r}/live`);
                    } else {
                      loadSoloState(r);
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-[11px] font-bold cursor-pointer"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />@{r}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Empty State when no room has been pasted yet */}
      {!viewing && !loading && (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white/80 p-10 text-center space-y-2">
          <div className="text-3xl">🎯</div>
          <div className="text-sm font-extrabold text-slate-800">
            Chưa chọn phòng lẻ nào để soi riêng
          </div>
          <div className="text-xs text-slate-500 max-w-md mx-auto">
            Hãy dán link phòng TikTok LIVE vào ô phía trên (hoặc bấm vào 1 phòng đang LIVE màu xanh) rồi bấm <b>Quét Riêng Phòng Này</b> để theo dõi toàn bộ Đại Gia &amp; quà nổ của riêng phòng đó.
          </div>
        </div>
      )}

      {/* Active / Selected Solo Room Dashboard */}
      {viewing && (
        <>
          {/* Status Banner + 4 Dedicated Room Counters */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500">Trạng thái phòng</span>
                <Radio
                  className={`w-4 h-4 ${
                    soloState?.is_connected
                      ? "text-emerald-500 animate-pulse"
                      : soloState?.running
                        ? "text-amber-500 animate-pulse"
                        : "text-slate-400"
                  }`}
                />
              </div>
              <div className="text-sm font-extrabold text-slate-900 truncate mt-1">
                @{viewing}
              </div>
              <div className="text-[11px] mt-0.5 font-bold">
                {soloState?.is_connected ? (
                  <span className="text-emerald-600">🟢 Đang kết nối LIVE trực tiếp</span>
                ) : soloState?.running ? (
                  <span className="text-amber-600">⏳ Đang vào phòng / canh mở LIVE...</span>
                ) : (
                  <span className="text-slate-400">⚪ Đang dừng (xem dữ liệu đã lưu)</span>
                )}
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500">Tổng Xu phòng @{viewing}</div>
              <div className="text-xl font-extrabold font-mono text-amber-600 mt-0.5">
                {formatNumber(rd.total_room_coins)}
              </div>
              <div className="text-[11px] text-slate-400">
                Phiên này: <b className="text-amber-700">+{formatNumber(ss.total_gift_coins)} xu</b> ({ss.gift_drops} lượt)
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500">Đại Gia đã đập quà</div>
              <div className="text-xl font-extrabold font-mono text-sky-600 mt-0.5">
                {formatNumber(rd.top_gifters.length)}
              </div>
              <div className="text-[11px] text-slate-400">
                BXH Điểm phòng: <b className="text-slate-700">{rd.room_supporters.length}</b> người
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-slate-200 px-4 py-3 shadow-sm">
              <div className="text-[11px] font-semibold text-slate-500">User công khai bắt được</div>
              <div className="text-xl font-extrabold font-mono text-emerald-600 mt-0.5">
                {formatNumber(rd.caught_users.length)}
              </div>
              <div className="text-[11px] text-slate-400">
                Phiên này: <b className="text-emerald-700">+{ss.matched_new} mới</b> · {formatNumber(ss.total_events)} sự kiện
              </div>
            </div>
          </div>

          {/* 2-Column Room Workspace */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
            {/* Left 7/12: Top Gifters / Caught Users / Room Leaderboard */}
            <div className="xl:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm flex flex-col">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSubTab("gifters")}
                    className={`px-3 py-1 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      subTab === "gifters"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    🏆 Top Đập Quà ({rd.top_gifters.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab("users")}
                    className={`px-3 py-1 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      subTab === "users"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    👤 User Bắt Được ({rd.caught_users.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab("supporters")}
                    className={`px-3 py-1 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                      subTab === "supporters"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    💎 BXH Điểm Phòng ({rd.room_supporters.length})
                  </button>
                </div>
                <span className="text-[11px] font-bold text-rose-600">@{viewing}</span>
              </div>

              <div className="max-h-[580px] overflow-auto">
                {subTab === "gifters" && (
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200 z-10">
                      <tr>
                        <th className="px-3 py-2 w-10">#</th>
                        <th className="px-3 py-2">Đại Gia</th>
                        <th className="px-3 py-2 w-28">Xu tại phòng</th>
                        <th className="px-3 py-2">Quà đã thả</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rd.top_gifters.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-12 text-center text-slate-400">
                            Chưa ghi nhận lượt đập quà nào tại @{viewing}.
                          </td>
                        </tr>
                      ) : (
                        rd.top_gifters.map((g, idx) => (
                          <tr
                            key={g.user_id}
                            onClick={() => onSelectGifter(g.user_id)}
                            className="hover:bg-sky-50/60 cursor-pointer transition"
                          >
                            <td className="px-3 py-2.5 font-mono font-bold text-slate-500">
                              {idx === 0 ? "🥇" : idx === 1 ? "🥈" : idx === 2 ? "🥉" : idx + 1}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <UserAvatar username={g.username} avatarUrl={g.avatar_url} />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-slate-900">@{g.username}</span>
                                    <LevelBadge level={g.gifter_level} />
                                    <CountryBadge country={g.detected_country} />
                                    <GenderBadge gender={g.gender} />
                                    <span
                                      className="inline-flex items-center gap-1"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          launchVipOutreach(
                                            {
                                              uid: g.user_id,
                                              u: g.username,
                                              n: g.nickname,
                                              lv: g.gifter_level,
                                              coins: g.total_coins,
                                              gift: g.biggest_gift || g.gifts_summary,
                                              idols: viewing,
                                              cc: g.detected_country,
                                              gender: g.gender,
                                              bio: "",
                                              note: g.note || "",
                                            },
                                            {
                                              greetingText: renderDmMessage(
                                                loadDmTemplate(),
                                                g.username,
                                                g.nickname
                                              ),
                                              onNotify,
                                              onMarked: () => loadSoloState(viewing),
                                            }
                                          )
                                        }
                                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#fe2c55] to-purple-600 text-white text-[10.5px] font-extrabold hover:brightness-110 cursor-pointer"
                                      >
                                        <Zap className="w-2.5 h-2.5" /> Nhắn
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => onCopy(`@${g.username}`)}
                                        className="p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700 cursor-pointer"
                                      >
                                        <Copy className="w-3 h-3" />
                                      </button>
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                    {g.nickname}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <div className="font-mono font-extrabold text-amber-600">
                                {formatNumber(g.total_coins)} xu
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono">
                                ~${Number(g.est_usd || 0).toFixed(2)}
                              </div>
                            </td>
                            <td className="px-3 py-2.5">
                              <GiftChips summary={g.gifts_summary} breakdown={g.gifts_breakdown} />
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}

                {subTab === "users" && (
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200 z-10">
                      <tr>
                        <th className="px-3 py-2">User bắt được</th>
                        <th className="px-3 py-2">Tổng Xu</th>
                        <th className="px-3 py-2">Follower</th>
                        <th className="px-3 py-2">Bio / Liên hệ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rd.caught_users.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-12 text-center text-slate-400">
                            Chưa có user đạt ngưỡng lọc tại @{viewing} (đang canh sự kiện vào phòng / chat / thả quà...).
                          </td>
                        </tr>
                      ) : (
                        rd.caught_users.map((u) => (
                          <tr
                            key={u.user_id}
                            onClick={() => onSelectGifter(u.user_id)}
                            className="hover:bg-sky-50/60 cursor-pointer transition"
                          >
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <UserAvatar username={u.username} avatarUrl={u.avatar_url} />
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-slate-900">@{u.username}</span>
                                    <LevelBadge level={u.gifter_level} />
                                    <CountryBadge country={u.detected_country} />
                                    <GenderBadge gender={u.gender} />
                                    <span
                                      className="inline-flex items-center gap-1"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          launchVipOutreach(
                                            {
                                              uid: u.user_id,
                                              u: u.username,
                                              n: u.nickname,
                                              lv: u.gifter_level,
                                              coins: u.total_coins,
                                              gift: u.gifts_summary,
                                              idols: viewing,
                                              cc: u.detected_country,
                                              gender: u.gender,
                                              bio: u.bio,
                                              note: u.note,
                                            },
                                            {
                                              greetingText: renderDmMessage(
                                                loadDmTemplate(),
                                                u.username,
                                                u.nickname
                                              ),
                                              onNotify,
                                              onMarked: () => loadSoloState(viewing),
                                            }
                                          )
                                        }
                                        className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#fe2c55] to-purple-600 text-white text-[10.5px] font-extrabold hover:brightness-110 cursor-pointer"
                                      >
                                        <Zap className="w-2.5 h-2.5" /> Nhắn
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          onCopy(
                                            renderDmMessage(loadDmTemplate(), u.username, u.nickname)
                                          )
                                        }
                                        className="p-1 rounded hover:bg-emerald-100 text-emerald-600 cursor-pointer"
                                      >
                                        <MessageSquare className="w-3.5 h-3.5" />
                                      </button>
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                                    {u.nickname}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 font-mono font-bold text-amber-600 whitespace-nowrap">
                              {u.total_coins > 0 ? `${formatNumber(u.total_coins)} xu` : "-"}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-slate-600 whitespace-nowrap">
                              {formatNumber(u.follower_count)}
                            </td>
                            <td className="px-3 py-2.5 max-w-[200px]">
                              {u.contact_in_bio && (
                                <div className="text-emerald-700 font-bold truncate">
                                  {u.contact_in_bio}
                                </div>
                              )}
                              {u.bio && (
                                <div className="text-[11px] text-slate-500 truncate">{u.bio}</div>
                              )}
                              {!u.contact_in_bio && !u.bio && (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}

                {subTab === "supporters" && (
                  <table className="w-full text-left text-xs">
                    <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200 z-10">
                      <tr>
                        <th className="px-3 py-2 w-14">Hạng</th>
                        <th className="px-3 py-2">Đại Gia trên BXH Phòng</th>
                        <th className="px-3 py-2">Điểm Xu Phòng</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rd.room_supporters.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="py-12 text-center text-slate-400">
                            Chưa có dữ liệu BXH góc phòng cho @{viewing}.
                          </td>
                        </tr>
                      ) : (
                        rd.room_supporters.map((s, i) => (
                          <tr
                            key={`${s.user_id}-${i}`}
                            onClick={() => onSelectGifter(s.user_id)}
                            className="hover:bg-sky-50/60 cursor-pointer transition"
                          >
                            <td className="px-3 py-2.5 font-mono font-bold text-slate-500">
                              #{s.rank_pos}
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="flex items-center gap-2.5">
                                <UserAvatar username={s.username} avatarUrl={s.avatar_url} size="sm" />
                                <div>
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-slate-900">@{s.username}</span>
                                    <LevelBadge level={s.gifter_level} />
                                    <CountryBadge country={s.detected_country} />
                                  </div>
                                  <div className="text-[11px] text-slate-500">{s.nickname}</div>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 font-mono font-extrabold text-amber-600">
                              {formatNumber(s.room_score)} xu
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                )}
              </div>
            </div>

            {/* Right 5/12: Live Gift Feed + Isolated Room Logs */}
            <div className="xl:col-span-5 space-y-4">
              {/* Live Gift Stream of THIS Room Only */}
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-extrabold text-slate-900">
                    ⚡ Quà Nổ Trực Tiếp Tại @{viewing}
                  </span>
                  <span className="font-mono text-slate-500">{rd.recent_gifts.length} lượt</span>
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                  {rd.recent_gifts.length === 0 ? (
                    <div className="py-10 text-center text-xs text-slate-400">
                      ⚡ Đang canh quà nổ trực tiếp tại @{viewing}...
                    </div>
                  ) : (
                    rd.recent_gifts.map((g, i) => (
                      <div
                        key={`${g.user_id}-${g.sent_at}-${i}`}
                        onClick={() => onSelectGifter(g.user_id)}
                        className={`flex items-center justify-between gap-2 px-3.5 py-2 hover:bg-sky-50/60 cursor-pointer ${
                          g.total_coins >= 500 ? "bg-amber-50/60" : ""
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap text-xs">
                            <span className="font-bold text-slate-900">@{g.username}</span>
                            <LevelBadge level={g.gifter_level} />
                            <CountryBadge country={g.detected_country} />
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5">
                            🎁 <b>{g.gift_name}</b>{" "}
                            <span className="text-sky-600 font-mono font-bold">
                              ×{g.repeat_count}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-mono font-extrabold text-xs text-amber-600">
                            {formatNumber(g.total_coins)} xu
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {String(g.sent_at || "").slice(11, 19)}
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Dedicated Terminal Logs for THIS Room Only */}
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden shadow-sm">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs">
                  <span className="font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Terminal className="w-3.5 h-3.5 text-sky-600" />
                    Nhật Ký Riêng Phòng @{viewing}
                  </span>
                  <span className="text-[10.5px] font-mono text-slate-400">
                    {(soloState?.logs || []).length} dòng
                  </span>
                </div>
                <div className="max-h-60 overflow-y-auto bg-slate-950 text-slate-200 p-3 font-mono text-[11px] space-y-1">
                  {!soloState?.logs || soloState.logs.length === 0 ? (
                    <div className="text-slate-500">Chưa có nhật ký phiên crawl lẻ...</div>
                  ) : (
                    soloState.logs
                      .slice()
                      .reverse()
                      .map((line, i) => (
                        <div
                          key={i}
                          className={
                            line.includes("[🎁 ĐẬP QUÀ]")
                              ? "text-amber-300"
                              : line.includes("[MATCH")
                                ? "text-emerald-400 font-bold"
                                : line.includes("[LỖI") || line.includes("[OFFLINE]")
                                  ? "text-rose-400"
                                  : "text-slate-300"
                          }
                        >
                          {line}
                        </div>
                      ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
