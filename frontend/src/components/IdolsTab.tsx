"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, ExternalLink, Filter } from "lucide-react";
import { apiFetch, formatNumber } from "@/lib/api";
import type { IdolRanking, RoomSupporter } from "@/lib/types";
import { CountryBadge, LevelBadge, UserAvatar } from "./Badges";
import { DateRangeBar } from "./DateRangeBar";
import { RoomFilterSelect } from "./RoomFilterSelect";

export function IdolsTab({
  roomFilter,
  onRoomFilterChange,
  onJumpToRoomLeads,
  onSelectGifter,
}: {
  roomFilter?: string;
  onRoomFilterChange?: (room: string) => void;
  onJumpToRoomLeads?: (room: string) => void;
  onSelectGifter: (userId: string) => void;
}) {
  const [idols, setIdols] = useState<IdolRanking[]>([]);
  const [supporters, setSupporters] = useState<RoomSupporter[]>([]);
  const [localIdol, setLocalIdol] = useState("");
  const idolFilter = roomFilter !== undefined ? roomFilter : localIdol;
  const setIdolFilter = onRoomFilterChange || setLocalIdol;
  const [minScore, setMinScore] = useState("100");
  const [regionMode, setRegionMode] = useState("all");
  const [period, setPeriod] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const buildDateQuery = useCallback(() => {
    const p = new URLSearchParams();
    if (dateFrom) p.set("date_from", dateFrom);
    if (dateTo) p.set("date_to", dateTo);
    if (!dateFrom && !dateTo && period !== "all") p.set("period", period);
    return p;
  }, [period, dateFrom, dateTo]);

  const loadData = useCallback(async () => {
    try {
      const pIdols = buildDateQuery();
      const pSup = buildDateQuery();
      if (idolFilter.trim()) pSup.set("idol", idolFilter.trim());
      if (Number(minScore) > 0) pSup.set("min_score", minScore);
      if (regionMode !== "all") pSup.set("region_mode", regionMode);
      const qsIdols = pIdols.toString();
      const qsSup = pSup.toString();
      const [dIdols, dSup] = await Promise.all([
        apiFetch<{ idols: IdolRanking[] }>(`/api/idols/rankings${qsIdols ? `?${qsIdols}` : ""}`),
        apiFetch<{ supporters: RoomSupporter[] }>(`/api/room-supporters${qsSup ? `?${qsSup}` : ""}`),
      ]);
      setIdols(dIdols.idols || []);
      setSupporters(dSup.supporters || []);
    } catch {
      // ignore
    }
  }, [buildDateQuery, idolFilter, minScore, regionMode]);

  useEffect(() => {
    const t = setTimeout(loadData, 160);
    return () => clearTimeout(t);
  }, [loadData]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2.5 mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <RoomFilterSelect value={idolFilter} onChange={setIdolFilter} placeholder="Tất cả Room Phòng" />
          <select
            value={minScore}
            onChange={(e) => setMinScore(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-medium"
          >
            <option value="0">Tất cả điểm phòng</option>
            <option value="100">≥ 100 điểm xu</option>
            <option value="500">≥ 500 điểm xu</option>
            <option value="1000">≥ 1,000 điểm xu</option>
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
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              const qs = buildDateQuery().toString();
              window.location.href = `/api/export/idols-csv${qs ? `?${qs}` : ""}`;
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-bold text-amber-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV Xếp Hạng Idol
          </button>
          <button
            onClick={() => {
              const p = buildDateQuery();
              if (Number(minScore) > 0) p.set("min_score", minScore);
              if (idolFilter.trim()) p.set("idol", idolFilter.trim());
              if (regionMode !== "all") p.set("region_mode", regionMode);
              window.location.href = `/api/export/supporters-csv?${p.toString()}`;
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-xs font-bold text-sky-800 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV Top Phòng
          </button>
        </div>
      </div>

      <div className="mb-4">
        <DateRangeBar
          period={period}
          dateFrom={dateFrom}
          dateTo={dateTo}
          defaultPeriod="all"
          onChange={({ period: nextP, dateFrom: nextF, dateTo: nextT }) => {
            setPeriod(nextP);
            setDateFrom(nextF);
            setDateTo(nextT);
          }}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-6 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-extrabold text-slate-900 flex justify-between">
            <span>🏆 Bảng Xếp Hạng Doanh Thu Phòng Idol</span>
            <span className="font-mono text-slate-500">{idols.length} phòng</span>
          </div>
          <div className="max-h-[580px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Idol</th>
                  <th className="px-3 py-2">Tổng Xu</th>
                  <th className="px-3 py-2">Đại gia</th>
                  <th className="px-3 py-2">Top 1 Phòng</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {idols.map((r, i) => (
                  <tr key={r.idol_username} className="hover:bg-sky-50/50">
                    <td className="px-3 py-2.5 font-mono text-slate-500 font-bold">{i + 1}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            setIdolFilter(
                              idolFilter.toLowerCase() === r.idol_username.toLowerCase()
                                ? ""
                                : r.idol_username
                            )
                          }
                          title="Bấm để lọc Top Đóng Góp của phòng này ở bảng bên phải"
                          className={`font-bold hover:text-sky-600 cursor-pointer ${
                            idolFilter.toLowerCase() === r.idol_username.toLowerCase()
                              ? "text-rose-600 underline"
                              : "text-slate-900"
                          }`}
                        >
                          @{r.idol_username}
                        </button>
                        <a
                          href={r.idol_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Mở phòng LIVE TikTok"
                          className="text-slate-400 hover:text-sky-600"
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                        {onJumpToRoomLeads && (
                          <button
                            type="button"
                            onClick={() => onJumpToRoomLeads(r.idol_username)}
                            title={`Xem toàn bộ Đại Gia tiềm năng của phòng @${r.idol_username}`}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[10px] font-bold cursor-pointer"
                          >
                            <Filter className="w-2.5 h-2.5" /> Lọc khách
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="font-mono font-extrabold text-amber-600">{formatNumber(r.total_coins)} xu</div>
                      <div className="text-[11px] text-slate-500 font-mono">~${Number(r.est_usd || 0).toFixed(2)}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono font-bold text-sky-700">{r.unique_gifters} người</td>
                    <td className="px-3 py-2.5 text-slate-600 text-[11px]">{r.top_gifter}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="xl:col-span-6 rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 text-xs font-extrabold text-slate-900 flex justify-between">
            <span>💎 Top Đóng Góp Trong Phòng</span>
            <span className="font-mono text-slate-500">{supporters.length} người</span>
          </div>
          <div className="max-h-[580px] overflow-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2">Hạng</th>
                  <th className="px-3 py-2">Cấp</th>
                  <th className="px-3 py-2">Người đóng góp</th>
                  <th className="px-3 py-2">Điểm Xu</th>
                  <th className="px-3 py-2">Idol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {supporters.map((s, i) => (
                  <tr
                    key={`${s.idol_username}-${s.user_id}-${i}`}
                    onClick={() => onSelectGifter(s.user_id)}
                    className="hover:bg-sky-50/50 cursor-pointer"
                  >
                    <td className="px-3 py-2.5 font-mono text-slate-500 font-bold">#{s.rank_pos}</td>
                    <td className="px-3 py-2.5">
                      <LevelBadge level={s.gifter_level} />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-2">
                        <UserAvatar username={s.username} avatarUrl={s.avatar_url} size="sm" />
                        <div>
                          <div className="font-bold text-slate-900 flex items-center gap-1.5">
                            @{s.username}
                            <CountryBadge country={s.detected_country} />
                          </div>
                          <div className="text-[11px] text-slate-500">{s.nickname}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5 font-mono font-extrabold text-amber-600">
                      {formatNumber(s.room_score)}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600 font-medium">@{s.idol_username}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
