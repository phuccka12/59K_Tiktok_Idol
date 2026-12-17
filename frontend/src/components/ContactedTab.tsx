"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Copy, ExternalLink, Undo2, CheckCircle2, RefreshCw } from "lucide-react";
import { apiFetch, ApiError, formatNumber } from "@/lib/api";
import type { ContactedItem } from "@/lib/types";
import { CountryBadge, IdolPills, LevelBadge, UserAvatar } from "./Badges";
import { DateRangeBar } from "./DateRangeBar";
import { RoomFilterSelect } from "./RoomFilterSelect";

interface ContactedTabProps {
  roomFilter?: string;
  onRoomFilterChange?: (room: string) => void;
  onSelectGifter: (userId: string) => void;
  onCopy: (txt: string) => void;
  onNotify: (msg: string) => void;
  onChanged?: () => void;
}

export function ContactedTab({
  roomFilter,
  onRoomFilterChange,
  onSelectGifter,
  onCopy,
  onNotify,
  onChanged,
}: ContactedTabProps) {
  const [search, setSearch] = useState("");
  const [localIdol, setLocalIdol] = useState("");
  const idol = roomFilter !== undefined ? roomFilter : localIdol;
  const setIdol = onRoomFilterChange || setLocalIdol;
  const [sender, setSender] = useState("all");
  const [period, setPeriod] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [senders, setSenders] = useState<string[]>([]);
  const [items, setItems] = useState<ContactedItem[]>([]);
  const [loading, setLoading] = useState(true);

  const buildQuery = useCallback(() => {
    const p = new URLSearchParams();
    if (search.trim()) p.set("search", search.trim());
    if (idol.trim()) p.set("idol", idol.replace(/^@+/, "").trim());
    if (sender !== "all") p.set("contacted_by", sender);
    if (dateFrom) p.set("date_from", dateFrom);
    if (dateTo) p.set("date_to", dateTo);
    if (!dateFrom && !dateTo && period !== "all") p.set("period", period);
    return p.toString();
  }, [search, idol, sender, period, dateFrom, dateTo]);

  const loadData = useCallback(async () => {
    try {
      const qs = buildQuery();
      const data = await apiFetch<{
        total: number;
        senders: string[];
        items: ContactedItem[];
      }>(`/api/crm/contacted${qs ? `?${qs}` : ""}`);
      setItems(data.items || []);
      setSenders(data.senders || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    const t = setTimeout(loadData, 160);
    return () => clearTimeout(t);
  }, [loadData]);

  async function saveNote(userId: string, note: string) {
    try {
      await apiFetch(`/api/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        body: JSON.stringify({ note }),
      });
      onNotify("💾 Đã lưu ghi chú chăm sóc");
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không lưu được ghi chú"));
    }
  }

  async function unmarkContacted(item: ContactedItem) {
    try {
      await apiFetch(`/api/users/${encodeURIComponent(item.user_id)}`, {
        method: "PATCH",
        body: JSON.stringify({ contacted: false }),
      });
      onNotify(`↩️ Đã bỏ đánh dấu Đã nhắn cho @${item.username}`);
      loadData();
      onChanged?.();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Thao tác thất bại"));
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <RoomFilterSelect value={idol} onChange={setIdol} placeholder="Tất cả Room Phòng" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 Tìm @username, ghi chú, IG/TG..."
            className="rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-sky-500 outline-none w-56"
          />
          <select
            value={sender}
            onChange={(e) => setSender(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-semibold"
          >
            <option value="all">👤 Tất cả người nhắn ({items.length})</option>
            {senders.map((s) => (
              <option key={s} value={s}>
                Người nhắn: @{s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={loadData}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Làm mới
          </button>
          <button
            onClick={() => {
              const qs = buildQuery();
              window.location.href = `/api/export/contacted-csv${qs ? `?${qs}` : ""}`;
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV Đã nhắn
          </button>
        </div>
      </div>

      {/* Date / Time Range Bar */}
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

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 max-h-[650px]">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200 z-10">
            <tr>
              <th className="px-3 py-2.5">#</th>
              <th className="px-3 py-2.5">Khách hàng đã nhắn</th>
              <th className="px-3 py-2.5">Người nhắn &amp; Thời gian</th>
              <th className="px-3 py-2.5">Tổng Xu</th>
              <th className="px-3 py-2.5">Liên hệ Bio</th>
              <th className="px-3 py-2.5">Phòng Idol</th>
              <th className="px-3 py-2.5">Ghi chú chăm sóc</th>
              <th className="px-3 py-2.5 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && items.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-400">
                  Đang tải danh sách khách đã nhắn...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-14 text-center text-slate-400 space-y-1">
                  <div className="text-base">📭 Chưa đánh dấu đã nhắn cho user nào.</div>
                  <div className="text-xs">
                    Hãy tích ô <b>Đã nhắn</b> ở tab <b>Đập quà</b>, <b>Khách tiềm năng</b>, <b>User lọc</b> hoặc trong ngăn kéo Hồ sơ để team tránh nhắn trùng nhé!
                  </div>
                </td>
              </tr>
            ) : (
              items.map((item, idx) => (
                <tr
                  key={item.user_id}
                  onClick={() => onSelectGifter(item.user_id)}
                  className="hover:bg-sky-50/60 cursor-pointer transition"
                >
                  <td className="px-3 py-2.5 font-mono text-slate-400">{idx + 1}</td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <UserAvatar username={item.username} avatarUrl={item.avatar_url} />
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900">@{item.username}</span>
                          <LevelBadge level={item.gifter_level} />
                          <CountryBadge country={item.detected_country} />
                          <span
                            className="inline-flex items-center gap-0.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              onClick={() => onCopy(`@${item.username}`)}
                              className="p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700 cursor-pointer"
                              title="Copy @username"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <a
                              href={item.profile_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-sky-600"
                              title="Mở TikTok"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                          {item.nickname || item.username}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[11px]">
                      <CheckCircle2 className="w-3 h-3" />@{item.contacted_by || "admin"}
                    </span>
                    <div className="text-[10.5px] font-mono text-slate-500 mt-1">
                      {item.contacted_at ? item.contacted_at.replace("T", " ").slice(0, 16) : "-"}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {item.total_coins > 0 ? (
                      <div>
                        <div className="font-mono font-extrabold text-amber-600">
                          {formatNumber(item.total_coins)} xu
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          ~${Number(item.est_usd || 0).toFixed(2)}
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 max-w-[180px]">
                    {item.contact_in_bio ? (
                      <div className="text-emerald-700 font-bold truncate">{item.contact_in_bio}</div>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <IdolPills idols={item.idols} activeIdol={idol} onSelectIdol={setIdol} />
                  </td>
                  <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                    <input
                      defaultValue={item.note || ""}
                      onBlur={(e) => {
                        if (e.target.value !== (item.note || "")) {
                          saveNote(item.user_id, e.target.value);
                        }
                      }}
                      placeholder="VD: Đã rep / Chưa seen / Hẹn nạp..."
                      className="w-44 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-800 outline-none focus:bg-white focus:border-sky-500"
                    />
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => unmarkContacted(item)}
                      title="Bỏ đánh dấu Đã nhắn"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 text-[11px] font-semibold cursor-pointer"
                    >
                      <Undo2 className="w-3 h-3" /> Bỏ đánh dấu
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
