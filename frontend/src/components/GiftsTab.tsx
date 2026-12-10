"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Copy, ExternalLink, RotateCcw, ClipboardList, SlidersHorizontal, FileSpreadsheet, CheckCircle2 } from "lucide-react";
import { apiFetch, COUNTRY_FILTER_OPTIONS, formatNumber } from "@/lib/api";
import type { RecentGift, TopGifter } from "@/lib/types";
import {
  CountryBadge,
  CountryQuickChips,
  GiftChips,
  IdolPills,
  LevelBadge,
  UserAvatar,
} from "./Badges";
import { GoogleSheetModal } from "./GoogleSheetModal";

interface GiftsTabProps {
  liveGiftSignal: RecentGift | null;
  onSelectGifter: (userId: string) => void;
  onCopy: (txt: string) => void;
  onNotify?: (msg: string) => void;
  onCountChange?: (count: number) => void;
}

export function GiftsTab({
  liveGiftSignal,
  onSelectGifter,
  onCopy,
  onNotify,
  onCountChange,
}: GiftsTabProps) {
  const [period, setPeriod] = useState("all");
  const [idol, setIdol] = useState("");
  const [minCoins, setMinCoins] = useState("0");
  const [regionMode, setRegionMode] = useState("all");
  const [country, setCountry] = useState("");
  const [onlyLv2127, setOnlyLv2127] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [topGifters, setTopGifters] = useState<TopGifter[]>([]);
  const [recentGifts, setRecentGifts] = useState<RecentGift[]>([]);
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);

  const activeExtraCount =
    (period !== "all" ? 1 : 0) +
    (Number(minCoins) > 0 ? 1 : 0) +
    (regionMode !== "all" ? 1 : 0) +
    (onlyLv2127 ? 1 : 0);

  const buildQuery = useCallback(() => {
    const p = new URLSearchParams();
    if (period !== "all") p.set("period", period);
    if (idol.trim()) p.set("idol", idol.trim());
    if (Number(minCoins) > 0) p.set("min_coins", minCoins);
    if (regionMode !== "all") p.set("region_mode", regionMode);
    if (country) p.set("country", country);
    if (onlyLv2127) {
      p.set("min_level", "21");
      p.set("max_level", "27");
    }
    return p.toString();
  }, [period, idol, minCoins, regionMode, country, onlyLv2127]);

  const loadData = useCallback(async () => {
    try {
      const qs = buildQuery();
      const suffix = qs ? `?${qs}` : "";
      const [dTop, dRec] = await Promise.all([
        apiFetch<{ total: number; gifters: TopGifter[] }>(`/api/gifts/top${suffix}`),
        apiFetch<{ total: number; gifts: RecentGift[] }>(`/api/gifts/recent${suffix}`),
      ]);
      setTopGifters(dTop.gifters || []);
      setRecentGifts(dRec.gifts || []);
      onCountChange?.(dTop.total || 0);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [buildQuery, onCountChange]);

  useEffect(() => {
    const t = setTimeout(loadData, 160);
    return () => clearTimeout(t);
  }, [loadData]);

  useEffect(() => {
    const timer = setInterval(loadData, 7000);
    return () => clearInterval(timer);
  }, [loadData]);

  useEffect(() => {
    if (!liveGiftSignal) return;
    if (idol.trim() && !liveGiftSignal.idol_username.toLowerCase().includes(idol.trim().toLowerCase())) return;
    if (Number(minCoins) > 0 && liveGiftSignal.total_coins < Number(minCoins)) return;
    setRecentGifts((prev) => [liveGiftSignal, ...prev].slice(0, 100));
  }, [liveGiftSignal, idol, minCoins]);

  function resetFilters() {
    setPeriod("all");
    setIdol("");
    setMinCoins("0");
    setRegionMode("all");
    setCountry("");
    setOnlyLv2127(false);
  }

  function downloadCsv(endpoint: string) {
    const qs = buildQuery();
    window.location.href = `/api/export/${endpoint}${qs ? `?${qs}` : ""}`;
  }

  async function toggleGifterContacted(g: TopGifter) {
    const next = !Boolean(g.contacted);
    try {
      await apiFetch(`/api/users/${encodeURIComponent(g.user_id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          contacted: next,
          username: g.username,
          nickname: g.nickname,
          profile_url: g.profile_url,
        }),
      });
      setTopGifters((prev) =>
        prev.map((item) =>
          item.user_id === g.user_id ? { ...item, contacted: next } : item
        )
      );
    } catch {
      // ignore
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3.5">
      {/* Clean Primary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={idol}
            onChange={(e) => setIdol(e.target.value)}
            placeholder="🔍 Lọc phòng Idol..."
            className="rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-sky-500 outline-none w-44"
          />
          <CountryQuickChips value={country} onChange={setCountry} />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setShowMoreFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
              showMoreFilters || activeExtraCount > 0
                ? "bg-sky-50 border-sky-300 text-sky-800"
                : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Bộ lọc{activeExtraCount > 0 ? ` (${activeExtraCount})` : ""}
          </button>
          {topGifters.length > 0 && (
            <button
              onClick={() => onCopy(topGifters.slice(0, 10).map((g) => `@${g.username}`).join("\n"))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-sky-600" /> Copy Top 10
            </button>
          )}
          <button
            onClick={() => setSheetOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Google Sheet
          </button>
          <button
            onClick={() => downloadCsv("top-gifters-csv")}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV Top
          </button>
        </div>
      </div>

      {/* Collapsible Advanced Filters */}
      {showMoreFilters && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-medium"
            >
              <option value="all">Kỳ: Toàn thời gian</option>
              <option value="today">Kỳ: Hôm nay</option>
              <option value="week">Kỳ: 7 ngày</option>
              <option value="month">Kỳ: 30 ngày</option>
            </select>
            <select
              value={minCoins}
              onChange={(e) => setMinCoins(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-medium"
            >
              <option value="0">Tất cả mức xu</option>
              <option value="10">≥ 10 xu</option>
              <option value="50">≥ 50 xu</option>
              <option value="100">≥ 100 xu</option>
              <option value="500">≥ 500 xu</option>
              <option value="1000">≥ 1,000 xu</option>
              <option value="5000">≥ 5,000 xu</option>
            </select>
            <select
              value={regionMode}
              onChange={(e) => setRegionMode(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-medium"
            >
              <option value="all">Quốc tịch: Tất cả</option>
              <option value="foreign_strict">Chỉ nước ngoài</option>
              <option value="exclude_vn">Loại Việt Nam</option>
            </select>
            <select
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="rounded-xl border border-indigo-200 bg-white px-2.5 py-1.5 text-xs text-indigo-800 font-semibold"
            >
              {COUNTRY_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 font-medium cursor-pointer">
              <input
                type="checkbox"
                checked={onlyLv2127}
                onChange={(e) => setOnlyLv2127(e.target.checked)}
                className="accent-sky-600"
              />
              Chỉ Lv.21–27
            </label>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => downloadCsv("gifts-csv")}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <Download className="w-3 h-3" /> CSV Lịch sử
            </button>
            <button
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Đặt lại
            </button>
          </div>
        </div>
      )}

      {/* 2-Column Data Area */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-7 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs">
            <span className="font-extrabold text-slate-900">🏆 Top Người Đập Quà</span>
            <span className="text-slate-500 font-mono">
              <b className="text-slate-900">{topGifters.length}</b> người · bấm dòng mở hồ sơ
            </span>
          </div>
          <div className="max-h-[620px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200 z-10">
                <tr>
                  <th className="px-3 py-2.5 w-10">#</th>
                  <th className="px-3 py-2.5">Người tặng</th>
                  <th className="px-3 py-2.5 w-32">Tổng Xu</th>
                  <th className="px-3 py-2.5">Quà đã tặng</th>
                  <th className="px-3 py-2.5">Phòng Idol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading && topGifters.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400">
                      Đang tải dữ liệu đập quà...
                    </td>
                  </tr>
                ) : topGifters.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-slate-400">
                      🎁 Chưa có ai đập quà khớp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  topGifters.map((g, idx) => (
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
                              <span className="font-bold text-slate-900 hover:text-sky-600 truncate max-w-[140px]">
                                @{g.username}
                              </span>
                              <LevelBadge level={g.gifter_level} />
                              <CountryBadge country={g.detected_country} />
                              {Boolean(g.contacted) && (
                                <span
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700"
                                  title={g.contacted_by ? `Đã nhắn bởi @${g.contacted_by}` : "Đã nhắn"}
                                >
                                  ✓ Đã nhắn{g.contacted_by ? ` (${g.contacted_by})` : ""}
                                </span>
                              )}
                              <span
                                className="inline-flex items-center gap-0.5"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  onClick={() => toggleGifterContacted(g)}
                                  title={Boolean(g.contacted) ? "Bỏ đánh dấu Đã nhắn" : "Đánh dấu Đã nhắn"}
                                  className={`p-1 rounded cursor-pointer ${
                                    Boolean(g.contacted)
                                      ? "text-emerald-600 hover:bg-emerald-100"
                                      : "text-slate-400 hover:bg-slate-200 hover:text-emerald-600"
                                  }`}
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => onCopy(`@${g.username}`)}
                                  title="Copy @username"
                                  className="p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                </button>
                                <a
                                  href={g.profile_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  title="Mở TikTok"
                                  className="p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-sky-600"
                                >
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                              {g.nickname || g.username}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="font-mono font-extrabold text-amber-600">
                          {formatNumber(g.total_coins)} xu
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          ~${Number(g.est_usd || 0).toFixed(2)} · {formatNumber(g.total_gifts)} quà
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <GiftChips summary={g.gifts_summary} breakdown={g.gifts_breakdown} />
                      </td>
                      <td className="px-3 py-2.5">
                        <IdolPills idols={g.idols} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-5 rounded-2xl border border-slate-200 bg-white overflow-hidden flex flex-col">
          <div className="flex items-center justify-between px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs">
            <span className="font-extrabold text-slate-900">⚡ Luồng Tặng Quà Trực Tiếp</span>
            <span className="text-slate-500 font-mono">
              <b className="text-slate-900">{recentGifts.length}</b> lượt gần nhất
            </span>
          </div>
          <div className="max-h-[620px] overflow-y-auto divide-y divide-slate-100">
            {recentGifts.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                ⚡ Đang chờ tín hiệu đập quà realtime...
              </div>
            ) : (
              recentGifts.map((g, i) => {
                const isBig = g.total_coins >= 500;
                return (
                  <div
                    key={`${g.user_id}-${g.sent_at}-${i}`}
                    onClick={() => onSelectGifter(g.user_id)}
                    className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 hover:bg-sky-50/60 cursor-pointer transition ${
                      isBig ? "bg-amber-50/60" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserAvatar username={g.username} avatarUrl={g.avatar_url} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900 truncate max-w-[130px]">
                            @{g.username}
                          </span>
                          <LevelBadge level={g.gifter_level} />
                          <CountryBadge country={g.detected_country} />
                        </div>
                        <div className="flex items-center gap-1.5 mt-1 text-[11px] flex-wrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border ${
                              isBig
                                ? "bg-amber-100 border-amber-300 text-amber-800 font-semibold"
                                : "bg-slate-100 border-slate-200 text-slate-700"
                            }`}
                          >
                            {g.gift_icon_url ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={g.gift_icon_url} alt="" className="w-3.5 h-3.5 object-contain" />
                            ) : (
                              "🎁"
                            )}
                            {g.gift_name} <span className="text-sky-600 font-mono font-bold">×{g.repeat_count}</span>
                          </span>
                          <span className="text-slate-400">→</span>
                          <span className="text-slate-600 font-medium">@{g.idol_username}</span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono font-extrabold text-xs text-amber-600">
                        {formatNumber(g.total_coins)} xu
                      </div>
                      <div className="text-[10.5px] text-slate-500 font-mono">
                        ~${Number(g.est_usd || 0).toFixed(2)} · {String(g.sent_at || "").slice(11, 19)}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
      <GoogleSheetModal
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        dataset="top_gifters"
        filters={{
          period,
          idol,
          min_coins: Number(minCoins) || 0,
          region_mode: regionMode,
          country,
          min_level: onlyLv2127 ? 21 : null,
          max_level: onlyLv2127 ? 27 : null,
        }}
        onNotify={(msg) => onNotify?.(msg)}
      />
    </div>
  );
}
