"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BarChart3,
  Clock,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Heart,
  RefreshCw,
  Search,
  Sparkles,
  Upload,
} from "lucide-react";
import { apiFetch, ApiError, formatNumber } from "@/lib/api";
import { CountryBadge, LevelBadge, UserAvatar } from "./Badges";

interface InboxReportItem {
  user_key: string;
  platform: string;
  user_id: string;
  username: string;
  nickname: string;
  profile_url: string;
  avatar_url: string;
  gifter_level: number | null;
  detected_country: string;
  stage: string;
  stage_manual: number;
  my_msg_count: number;
  their_msg_count: number;
  turn_count: number;
  last_sender: string;
  last_message: string;
  first_message_time: string;
  last_message_time: string;
  user_first_seen_at: string;
  last_live_at: string;
  contact_speed_label: string;
  contacted_at: string;
  need_reply: boolean;
  entered_live: boolean;
  entered_own_live: boolean;
  manual_entered_live?: number;
  manual_coins?: number;
  total_coins: number;
  est_usd: number;
  coins_after_contact: number;
  biggest_gift: string;
  gifts_summary: string;
  idols: string;
  bond_score: number;
  bond_tier: string;
  bond_label: string;
  care_progress: number;
  next_action: string;
  total_msgs?: number;
  chat_days_count?: number;
  message_dates?: string[];
  hardness_score?: number;
  customer_tier?: string;
  customer_tier_label?: string;
  ai_bond_score: number | null;
  ai_reason: string;
  note: string;
  contacted_by: string;
  scanned_at: string;
}

interface InboxReportResponse {
  ok: boolean;
  total: number;
  filtered_total: number;
  summary: {
    total_scanned: number;
    total_messaged: number;
    replied_count: number;
    active_chat_count: number;
    close_count: number;
    need_reply_total: number;
    entered_live_count: number;
    entered_own_live_count: number;
    gifted_count: number;
    total_coins: number;
    total_est_usd: number;
    total_coins_after_contact: number;
    avg_bond_score: number;
    avg_care_progress: number;
    reply_rate_pct: number;
    active_rate_pct: number;
    close_rate_pct: number;
    live_rate_pct: number;
    gift_rate_pct: number;
    stage_counts: Record<string, number>;
    stage_coins: Record<string, number>;
    tier_counts?: Record<string, number>;
    tier_coins?: Record<string, number>;
    bond_distribution: Record<string, number>;
    funnel: Array<{ key: string; label: string; count: number; pct: number }>;
    daily_stats: Array<{
      date: string;
      caught_count: number;
      messaged_count: number;
      gifted_coins: number;
    }>;
  };
  items: InboxReportItem[];
}

const STAGE_OPTIONS = [
  { id: "all", label: "Tất cả", cls: "bg-slate-900 text-white border-slate-900" },
  { id: "sent_no_reply", label: "Đã nhắn - Chưa rep", cls: "bg-amber-50 text-amber-800 border-amber-200" },
  { id: "replied_waiting", label: "Đã rep - Chờ phản hồi", cls: "bg-sky-50 text-sky-800 border-sky-200" },
  { id: "need_reply", label: "Khách nhắn - Cần rep", cls: "bg-rose-50 text-rose-800 border-rose-200" },
  { id: "chatting", label: "Đang nói chuyện", cls: "bg-violet-50 text-violet-800 border-violet-200" },
  { id: "close_bond", label: "Đang thân thiết", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  { id: "dm_locked", label: "Khóa DM", cls: "bg-slate-100 text-slate-600 border-slate-300" },
  { id: "new_unclassified", label: "Chưa rõ", cls: "bg-slate-50 text-slate-500 border-slate-200" },
];

const BOND_META = [
  { key: "vip_soulmate", label: "👑 Tri kỷ / VIP (85–100)", color: "bg-emerald-500" },
  { key: "close", label: "💖 Thân thiết (70–84)", color: "bg-pink-500" },
  { key: "warm", label: "🔥 Ấm / Hợp gu (50–69)", color: "bg-amber-500" },
  { key: "warming", label: "🌱 Mới quen (25–49)", color: "bg-sky-500" },
  { key: "cold", label: "❄️ Lạnh (0–24)", color: "bg-slate-400" },
];

const TIER_OPTIONS = [
  { id: "all", label: "🎯 Mọi hạng khách" },
  { id: "khach_cung", label: "💎 User Cứng / Ruột" },
  { id: "than_thiet", label: "💖 Thân thiết" },
  { id: "heavy_chat", label: "💬 Nhắn nhiều (≥10 tin)" },
  { id: "tiem_nang", label: "🌱 Đang lên / Ấm" },
  { id: "lanh_im", label: "❄️ Lạnh / Ít rep" },
];

function fmtDateTime(raw: string): string {
  const s = String(raw || "").trim();
  if (!s) return "—";
  const mLoc = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2})?$/);
  if (mLoc) return `${mLoc[3]}/${mLoc[2]}/${mLoc[1]} ${mLoc[4]}:${mLoc[5]}`;
  const mDay = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (mDay) return `${mDay[3]}/${mDay[2]}/${mDay[1]}`;
  if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return s;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return s.replace("T", " ").slice(0, 16);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function bondColorCls(score: number): string {
  if (score >= 85) return "bg-emerald-500";
  if (score >= 70) return "bg-pink-500";
  if (score >= 50) return "bg-amber-500";
  if (score >= 25) return "bg-sky-500";
  return "bg-slate-400";
}

function stageBadgeCls(stage: string): string {
  return STAGE_OPTIONS.find((x) => x.id === stage)?.cls || "bg-slate-50 text-slate-600 border-slate-200";
}

export function InboxDashboardTab({
  onSelectGifter,
  onNotify,
}: {
  onSelectGifter?: (userId: string) => void;
  onNotify: (msg: string) => void;
}) {
  const [data, setData] = useState<InboxReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [importing, setImporting] = useState(false);

  const [stage, setStage] = useState("all");
  const [customerTier, setCustomerTier] = useState("all");
  const [search, setSearch] = useState("");
  const [ownIdols, setOwnIdols] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortBy, setSortBy] = useState("coins");
  const [onlyGifted, setOnlyGifted] = useState(false);
  const [onlyNeedReply, setOnlyNeedReply] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("tt_studio_own_idols");
      if (saved) setOwnIdols(saved);
    } catch {
      // ignore
    }
  }, []);

  const buildQs = useCallback(() => {
    const p = new URLSearchParams();
    if (stage !== "all") p.set("stage", stage);
    if (customerTier !== "all") p.set("customer_tier", customerTier);
    if (search.trim()) p.set("search", search.trim());
    if (ownIdols.trim()) p.set("own_idols", ownIdols.trim());
    if (dateFrom) p.set("date_from", dateFrom);
    if (dateTo) p.set("date_to", dateTo);
    if (sortBy) p.set("sort_by", sortBy);
    if (onlyGifted) p.set("only_gifted", "true");
    if (onlyNeedReply) p.set("only_need_reply", "true");
    return p.toString();
  }, [stage, customerTier, search, ownIdols, dateFrom, dateTo, sortBy, onlyGifted, onlyNeedReply]);

  const loadData = useCallback(async () => {
    try {
      const qs = buildQs();
      const res = await apiFetch<InboxReportResponse>(`/api/inbox-report${qs ? `?${qs}` : ""}`);
      setData(res);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [buildQs]);

  useEffect(() => {
    const t = setTimeout(loadData, 150);
    return () => clearTimeout(t);
  }, [loadData]);

  useEffect(() => {
    const onUpdated = () => loadData();
    window.addEventListener("tt-studio-inbox-report-updated", onUpdated);
    return () => window.removeEventListener("tt-studio-inbox-report-updated", onUpdated);
  }, [loadData]);

  async function updateRow(
    userKey: string,
    patch: {
      stage?: string;
      note?: string;
      manual_entered_live?: number;
      manual_coins?: number;
    }
  ) {
    try {
      await apiFetch(`/api/inbox-report/${encodeURIComponent(userKey)}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      onNotify("💾 Đã cập nhật báo cáo chăm sóc khách!");
      loadData();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không cập nhật được"));
    }
  }

  async function handleClearAllReport() {
    if (!window.confirm("Xóa toàn bộ dữ liệu báo cáo tin nhắn trên Dashboard để quét lại từ đầu?")) return;
    try {
      await apiFetch("/api/inbox-report", { method: "DELETE" });
      onNotify("🗑 Đã xóa toàn bộ dữ liệu báo cáo — sẵn sàng quét lại!");
      loadData();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không xóa được"));
    }
  }

  async function handleFileImport(file: File | null) {
    if (!file) return;
    setImporting(true);
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Không đọc được file"));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch<{ imported?: number; total?: number }>(
        "/api/inbox-report/import",
        {
          method: "POST",
          body: JSON.stringify({
            filename: file.name,
            content_base64: b64,
            own_idols: ownIdols.trim(),
            sync_crm: true,
          }),
        }
      );
      onNotify(`✅ Đã nhập ${res.imported || 0} hội thoại từ ${file.name} & tự động ghép Xu!`);
      loadData();
    } catch (err) {
      onNotify("Lỗi nhập file: " + (err instanceof ApiError ? err.message : "File chưa đúng định dạng"));
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  const sum = data?.summary;
  const items = data?.items || [];
  const daily = sum?.daily_stats || [];
  const maxDaily = Math.max(1, ...daily.map((d) => Math.max(d.caught_count, d.messaged_count)));
  const qsExport = buildQs();

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={ownIdols}
              onChange={(e) => {
                setOwnIdols(e.target.value);
                try {
                  window.localStorage.setItem("tt_studio_own_idols", e.target.value);
                } catch {
                  // ignore
                }
              }}
              placeholder="🏠 @idol_nha_minh (cách dấu phẩy)"
              className="rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 outline-none focus:bg-white focus:border-sky-500 w-60"
            />
            <div className="flex items-center gap-1.5 text-xs text-slate-500">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              />
              <span>→</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.csv"
              className="hidden"
              onChange={(e) => handleFileImport(e.target.files?.[0] || null)}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={importing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-xs font-bold text-indigo-700 cursor-pointer disabled:opacity-60"
            >
              <Upload className="w-3.5 h-3.5" />
              {importing ? "Đang nhập..." : "Nhập Excel/CSV"}
            </button>
            <a
              href={`/api/export/inbox-report-xlsx${qsExport ? `?${qsExport}` : ""}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-bold text-white"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" /> Xuất Excel (.xlsx)
            </a>
            <a
              href={`/api/export/inbox-report-csv${qsExport ? `?${qsExport}` : ""}`}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </a>
            <button
              onClick={loadData}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Làm mới
            </button>
            <button
              onClick={handleClearAllReport}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-xs font-bold text-rose-700 cursor-pointer"
              title="Xóa hết dữ liệu báo cáo hiện tại để bắt đầu quét lại"
            >
              🗑 Xóa hết &amp; quét lại
            </button>
          </div>
        </div>

        {/* 6 KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
            <div className="text-[10.5px] font-bold text-slate-500 uppercase">Tin nhắn / Đã nhắn</div>
            <div className="text-xl font-extrabold font-mono text-slate-900 mt-0.5">
              {formatNumber(sum?.total_messaged || 0)}
              <span className="text-xs font-semibold text-slate-400"> / {formatNumber(sum?.total_scanned || 0)}</span>
            </div>
            <div className="text-[10.5px] text-slate-500 mt-0.5">Khóa DM: {sum?.stage_counts?.dm_locked || 0}</div>
          </div>

          <div className="rounded-xl bg-sky-50/70 border border-sky-200 p-3">
            <div className="text-[10.5px] font-bold text-sky-700 uppercase">Tỷ lệ khách rep</div>
            <div className="text-xl font-extrabold font-mono text-sky-700 mt-0.5">
              {sum?.reply_rate_pct || 0}%
            </div>
            <div className="text-[10.5px] text-sky-600 mt-0.5">
              {formatNumber(sum?.replied_count || 0)} người phản hồi
            </div>
          </div>

          <div className="rounded-xl bg-pink-50/70 border border-pink-200 p-3">
            <div className="text-[10.5px] font-bold text-pink-700 uppercase">User Cứng / Thân thiết</div>
            <div className="text-xl font-extrabold font-mono text-pink-700 mt-0.5">
              {formatNumber(sum?.tier_counts?.khach_cung || 0)}
              <span className="text-xs font-semibold text-pink-400"> / {formatNumber(sum?.tier_counts?.than_thiet || 0)}</span>
            </div>
            <div className="text-[10.5px] text-pink-600 mt-0.5">
              Thân thiết TB: <b>{sum?.avg_bond_score || 0}/100</b>
            </div>
          </div>

          <div className="rounded-xl bg-violet-50/70 border border-violet-200 p-3">
            <div className="text-[10.5px] font-bold text-violet-700 uppercase">Tiến độ chăm TB</div>
            <div className="text-xl font-extrabold font-mono text-violet-700 mt-0.5">
              {sum?.avg_care_progress || 0}%
            </div>
            <div className="text-[10.5px] text-violet-600 mt-0.5">
              Chờ mình rep: <b className="text-rose-600">{sum?.need_reply_total || 0}</b>
            </div>
          </div>

          <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3">
            <div className="text-[10.5px] font-bold text-emerald-700 uppercase">Đã vào Live</div>
            <div className="text-xl font-extrabold font-mono text-emerald-700 mt-0.5">
              {formatNumber(sum?.entered_live_count || 0)}
            </div>
            <div className="text-[10.5px] text-emerald-600 mt-0.5">
              Tặng xu: <b>{sum?.gifted_count || 0}</b> người ({sum?.live_rate_pct || 0}%)
            </div>
          </div>

          <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-3">
            <div className="text-[10.5px] font-bold text-amber-700 uppercase">Tổng Xu vào Live</div>
            <div className="text-xl font-extrabold font-mono text-amber-700 mt-0.5">
              {formatNumber(sum?.total_coins || 0)}
            </div>
            <div className="text-[10.5px] text-amber-600 mt-0.5">
              ~${Number(sum?.total_est_usd || 0).toFixed(2)} · tự nhập theo user
            </div>
          </div>
        </div>
      </div>

      {/* Visual Analytics Row: Funnel + Intimacy Distribution + Daily Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Funnel Card */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
            <BarChart3 className="w-4 h-4 text-sky-600" />
            Tiến độ chăm sóc (Phễu chuyển đổi)
          </div>
          <div className="space-y-2.5">
            {(sum?.funnel || []).map((step, i) => {
              const barColors = [
                "bg-slate-700",
                "bg-sky-500",
                "bg-violet-500",
                "bg-pink-500",
                "bg-emerald-500",
                "bg-amber-500",
              ];
              return (
                <div key={step.key} className="space-y-1">
                  <div className="flex items-center justify-between text-[11.5px]">
                    <span className="font-semibold text-slate-700">{step.label}</span>
                    <span className="font-mono font-bold text-slate-900">
                      {formatNumber(step.count)}{" "}
                      <span className="text-slate-400 font-semibold">({step.pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${barColors[i % barColors.length]}`}
                      style={{ width: `${Math.min(100, Math.max(step.count > 0 ? 4 : 0, step.pct))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Bond Distribution */}
        <div className="lg:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
            <Heart className="w-4 h-4 text-pink-500" />
            Phân bổ độ thân thiết
          </div>
          <div className="space-y-2.5">
            {BOND_META.map((bm) => {
              const cnt = sum?.bond_distribution?.[bm.key] || 0;
              const pct = sum?.total_scanned ? Math.round((cnt * 100) / sum.total_scanned) : 0;
              return (
                <div key={bm.key} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-700">{bm.label}</span>
                    <span className="font-mono font-bold text-slate-900">
                      {cnt} <span className="text-slate-400">({pct}%)</span>
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className={`h-full rounded-full ${bm.color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Daily Caught vs Messaged Chart */}
        <div className="lg:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-900">
              <Clock className="w-4 h-4 text-emerald-600" />
              Nhịp bắt user &amp; nhắn tin theo ngày
            </div>
            <div className="flex items-center gap-2 text-[10px] font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1">
                <i className="w-2 h-2 rounded-sm bg-sky-400 inline-block" /> Bắt user
              </span>
              <span className="inline-flex items-center gap-1">
                <i className="w-2 h-2 rounded-sm bg-emerald-500 inline-block" /> Đã nhắn
              </span>
            </div>
          </div>

          {daily.length === 0 ? (
            <div className="flex-1 flex items-center justify-center text-xs text-slate-400 py-8">
              Chưa có dữ liệu theo ngày
            </div>
          ) : (
            <div className="flex items-end gap-1.5 h-36 pt-2">
              {daily.map((d) => {
                const hCaught = Math.round((d.caught_count / maxDaily) * 100);
                const hMsg = Math.round((d.messaged_count / maxDaily) * 100);
                return (
                  <div
                    key={d.date}
                    className="flex-1 flex flex-col items-center gap-1 min-w-0"
                    title={`${d.date}: Bắt ${d.caught_count} · Đã nhắn ${d.messaged_count} · Xu ${formatNumber(d.gifted_coins)}`}
                  >
                    <div className="w-full h-28 flex items-end justify-center gap-0.5">
                      <div
                        className="w-1/2 rounded-t bg-sky-400/90 min-h-[2px]"
                        style={{ height: `${Math.max(d.caught_count > 0 ? 6 : 0, hCaught)}%` }}
                      />
                      <div
                        className="w-1/2 rounded-t bg-emerald-500 min-h-[2px]"
                        style={{ height: `${Math.max(d.messaged_count > 0 ? 6 : 0, hMsg)}%` }}
                      />
                    </div>
                    <span className="text-[9.5px] font-mono text-slate-500 truncate">
                      {d.date.slice(8, 10)}/{d.date.slice(5, 7)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Filter Pills + Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        {/* Stage Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          {STAGE_OPTIONS.map((opt) => {
            const cnt = opt.id === "all" ? sum?.total_scanned || 0 : sum?.stage_counts?.[opt.id] || 0;
            const coinVal = opt.id === "all" ? sum?.total_coins || 0 : sum?.stage_coins?.[opt.id] || 0;
            const active = stage === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setStage(opt.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                  active
                    ? "bg-sky-600 text-white border-sky-600 shadow-sm"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {opt.label} ({cnt}
                {coinVal > 0 ? ` · ${formatNumber(coinVal)} xu` : ""})
              </button>
            );
          })}
        </div>

        {/* Customer Tier Pills (User Cứng / Thân thiết / Nhắn nhiều) */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
          {TIER_OPTIONS.map((tOpt) => {
            const active = customerTier === tOpt.id;
            const tCnt =
              tOpt.id === "all"
                ? sum?.total_scanned || 0
                : tOpt.id === "heavy_chat"
                  ? undefined
                  : sum?.tier_counts?.[tOpt.id] ?? 0;
            const tCoin = tOpt.id !== "all" && tOpt.id !== "heavy_chat" ? sum?.tier_coins?.[tOpt.id] || 0 : 0;
            return (
              <button
                key={tOpt.id}
                type="button"
                onClick={() => setCustomerTier(tOpt.id)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                  active
                    ? "bg-pink-600 text-white border-pink-600 shadow-sm"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {tOpt.label}
                {tCnt !== undefined ? ` (${tCnt}` : ""}
                {tCnt !== undefined && tCoin > 0 ? ` · ${formatNumber(tCoin)} xu)` : tCnt !== undefined ? ")" : ""}
              </button>
            );
          })}
        </div>

        {/* Search & Sort Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm @username, quà, ghi chú..."
                className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 bg-slate-50/70 text-xs outline-none focus:bg-white focus:border-sky-500 w-56"
              />
            </div>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyGifted}
                onChange={(e) => setOnlyGifted(e.target.checked)}
              />
              💎 Có tặng xu vào live
            </label>
            <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={onlyNeedReply}
                onChange={(e) => setOnlyNeedReply(e.target.checked)}
              />
              🔥 Chờ mình rep
            </label>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800"
            >
              <option value="coins">Sắp xếp: Xu cao nhất</option>
              <option value="hardness">Sắp xếp: User Cứng nhất</option>
              <option value="messages">Sắp xếp: Nhắn nhiều tin nhất</option>
              <option value="days">Sắp xếp: Nhắn nhiều ngày nhất</option>
              <option value="bond">Sắp xếp: Thân thiết nhất</option>
              <option value="care">Sắp xếp: Tiến độ chăm cao nhất</option>
              <option value="recent">Sắp xếp: Tin nhắn mới nhất</option>
              <option value="caught">Sắp xếp: Mới bắt user nhất</option>
            </select>
            <span className="text-[11px] font-bold text-slate-400">
              {items.length} / {sum?.total_scanned || 0}
            </span>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          {loading ? (
            <div className="py-12 text-center text-xs text-slate-400">Đang tải báo cáo...</div>
          ) : items.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 space-y-2">
              <div className="text-sm font-bold text-slate-700">Chưa có dữ liệu báo cáo trò chuyện</div>
              <div>
                Hãy mở Extension <b>ChatTrans AI</b> trên <b>tiktok.com/messages</b> để quét &amp; đồng bộ trực tiếp,
                hoặc bấm nút <b>📤 Nhập Excel/CSV</b> ở trên để tải file bạn vừa xuất vào Dashboard!
              </div>
            </div>
          ) : (
            <table className="w-full text-xs border-collapse min-w-[1060px]">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200 text-left text-[10.5px] uppercase font-bold text-slate-500">
                  <th className="py-2.5 px-2.5">Khách hàng</th>
                  <th className="py-2.5 px-2">Trạng thái</th>
                  <th className="py-2.5 px-2">Độ thân thiết</th>
                  <th className="py-2.5 px-2">Tiến độ chăm</th>
                  <th className="py-2.5 px-2">Mốc ngày giờ (Bắt user / Nhắn)</th>
                  <th className="py-2.5 px-2">Vào Live &amp; Xu</th>
                  <th className="py-2.5 px-2">Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => (
                  <tr key={it.user_key} className="border-b border-slate-100 hover:bg-sky-50/40 align-top">
                    {/* Customer */}
                    <td className="py-2.5 px-2.5">
                      <div className="flex items-start gap-2.5">
                        <UserAvatar
                          username={it.username || it.nickname || "?"}
                          avatarUrl={it.avatar_url}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1 flex-wrap">
                            <button
                              type="button"
                              onClick={() => it.user_id && onSelectGifter?.(it.user_id)}
                              className="font-extrabold text-slate-900 hover:text-sky-600 cursor-pointer"
                            >
                              {it.username ? `@${it.username}` : it.nickname || "(ẩn)"}
                            </button>
                            <LevelBadge level={it.gifter_level} />
                            <CountryBadge country={it.detected_country} />
                          </div>
                          {it.nickname && it.username && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[170px]">{it.nickname}</div>
                          )}
                          <div className="text-[10.5px] text-slate-400 mt-0.5 flex items-center gap-2">
                            <span>
                              Mình {it.my_msg_count} · Khách {it.their_msg_count} · {it.turn_count} lượt
                            </span>
                            {it.profile_url && (
                              <a
                                href={it.profile_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-sky-600 hover:underline inline-flex items-center gap-0.5"
                              >
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Stage */}
                    <td className="py-2.5 px-2">
                      <select
                        value={it.stage}
                        onChange={(e) => updateRow(it.user_key, { stage: e.target.value })}
                        className={`rounded-lg border px-2 py-1 text-[11px] font-bold outline-none ${stageBadgeCls(it.stage)}`}
                      >
                        {STAGE_OPTIONS.filter((o) => o.id !== "all").map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      {it.need_reply && (
                        <div className="mt-1 inline-block px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 text-[10px] font-bold">
                          🔥 Chờ mình rep
                        </div>
                      )}
                      {it.last_message && (
                        <div className="mt-1 text-[10.5px] text-slate-500 max-w-[190px] truncate" title={it.last_message}>
                          <b>{it.last_sender === "me" ? "Mình" : "Khách"}:</b> {it.last_message}
                        </div>
                      )}
                    </td>

                    {/* Intimacy / Bond */}
                    <td className="py-2.5 px-2 min-w-[130px]">
                      {it.customer_tier_label && (
                        <div className="mb-1">
                          <span
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                              it.customer_tier === "khach_cung"
                                ? "bg-pink-50 text-pink-700 border-pink-200"
                                : it.customer_tier === "than_thiet"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : it.customer_tier === "tiem_nang"
                                    ? "bg-sky-50 text-sky-700 border-sky-200"
                                    : "bg-slate-100 text-slate-600 border-slate-200"
                            }`}
                          >
                            {it.customer_tier_label} · {it.hardness_score ?? 0}đ
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-slate-800">{it.bond_label}</span>
                        <span className="font-mono text-slate-700">{it.bond_score}</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden mt-1">
                        <div
                          className={`h-full rounded-full ${bondColorCls(it.bond_score)}`}
                          style={{ width: `${it.bond_score}%` }}
                        />
                      </div>
                      {it.ai_reason && (
                        <div className="mt-1 text-[10px] text-purple-700 flex items-start gap-1">
                          <Sparkles className="w-2.5 h-2.5 shrink-0 mt-0.5" />
                          <span>{it.ai_reason}</span>
                        </div>
                      )}
                    </td>

                    {/* Care progress */}
                    <td className="py-2.5 px-2 min-w-[135px]">
                      <div className="flex items-center justify-between text-[11px] font-bold">
                        <span className="text-slate-600">Tiến độ</span>
                        <span className="font-mono text-sky-700">{it.care_progress}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden mt-1">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-500"
                          style={{ width: `${it.care_progress}%` }}
                        />
                      </div>
                      <div className="mt-1 text-[10.5px] font-semibold text-slate-600">
                        → {it.next_action}
                      </div>
                    </td>

                    {/* Timestamps */}
                    <td className="py-2.5 px-2 text-[10.5px] text-slate-600 space-y-0.5 whitespace-nowrap">
                      {(it.chat_days_count || (it.message_dates && it.message_dates.length > 0)) ? (
                        <div className="text-[10.5px] font-bold text-indigo-700">
                          🗓 {it.chat_days_count || it.message_dates?.length} ngày nhắn
                          {it.message_dates && it.message_dates.length > 0
                            ? ` (${it.message_dates.slice(-3).map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`).join(", ")})`
                            : ""}
                        </div>
                      ) : null}
                      <div>
                        <span className="text-slate-400">🎯 Bắt user:</span>{" "}
                        <b className="font-mono text-slate-800">{fmtDateTime(it.user_first_seen_at)}</b>
                      </div>
                      <div>
                        <span className="text-slate-400">📅 Nhắn đầu:</span>{" "}
                        <b className="font-mono text-slate-800">
                          {fmtDateTime(it.first_message_time || it.contacted_at)}
                        </b>
                      </div>
                      <div>
                        <span className="text-slate-400">🕒 Tin cuối:</span>{" "}
                        <span className="font-mono">{fmtDateTime(it.last_message_time)}</span>
                      </div>
                      {it.contact_speed_label && (
                        <div className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                          ⚡ Tốc độ: {it.contact_speed_label}
                        </div>
                      )}
                    </td>

                    {/* Live & Xu vào live (Tự nhập tay) */}
                    <td className="py-2.5 px-2 min-w-[175px] space-y-1.5">
                      <select
                        value={it.manual_entered_live ?? (it.entered_own_live ? 2 : it.entered_live ? 1 : 0)}
                        onChange={(e) =>
                          updateRow(it.user_key, { manual_entered_live: Number(e.target.value) || 0 })
                        }
                        className={`w-full rounded-lg border px-2 py-1 text-[11px] font-bold outline-none ${
                          it.entered_own_live
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : it.entered_live
                              ? "bg-sky-50 text-sky-700 border-sky-200"
                              : "bg-slate-50 text-slate-600 border-slate-200"
                        }`}
                      >
                        <option value={0}>— Chưa vào live</option>
                        <option value={1}>👀 Đã vào live</option>
                        <option value={2}>🏠 Vào live nhà mình</option>
                      </select>
                      <div className="flex items-center gap-1">
                        <span className="text-[10.5px] font-bold text-amber-700 whitespace-nowrap">🪙 Xu:</span>
                        <input
                          key={`${it.user_key}_${it.manual_coins ?? it.total_coins ?? 0}`}
                          type="number"
                          min={0}
                          step={1}
                          defaultValue={it.manual_coins ?? it.total_coins ?? 0}
                          onBlur={(e) => {
                            const v = Math.max(0, Math.round(Number(e.target.value) || 0));
                            const prev = Math.max(0, Number(it.manual_coins ?? it.total_coins ?? 0));
                            if (v !== prev) updateRow(it.user_key, { manual_coins: v });
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                          }}
                          className="w-24 rounded-lg border border-amber-200 bg-amber-50/50 px-2 py-0.5 text-[11px] font-mono font-extrabold text-amber-700 outline-none focus:border-amber-500"
                          title="Nhập số xu khách tặng khi vào live (Enter để lưu)"
                        />
                        {it.total_coins > 0 && (
                          <span className="text-[10px] font-semibold text-slate-400">
                            ~${it.est_usd.toFixed(2)}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Inline Note */}
                    <td className="py-2.5 px-2 min-w-[155px]">
                      <input
                        defaultValue={it.note || ""}
                        onBlur={(e) => {
                          const v = e.target.value.trim();
                          if (v !== String(it.note || "").trim()) {
                            updateRow(it.user_key, { note: v });
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                        }}
                        placeholder="Ghi chú chăm sóc..."
                        className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 outline-none focus:border-sky-500"
                      />
                      {it.contacted_by && (
                        <div className="text-[10px] text-slate-400 mt-1">NV: @{it.contacted_by}</div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

