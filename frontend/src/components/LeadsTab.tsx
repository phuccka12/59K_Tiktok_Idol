"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Download,
  Search,
  Copy,
  ExternalLink,
  MessageSquare,
  ClipboardList,
  Settings2,
  SlidersHorizontal,
  FileSpreadsheet,
  Zap,
  CheckCircle2,
} from "lucide-react";
import { apiFetch, ApiError, COUNTRY_FILTER_OPTIONS, GENDER_FILTER_OPTIONS, formatNumber } from "@/lib/api";
import { launchVipOutreach } from "@/lib/chattransBridge";
import { loadDmTemplate, renderDmMessage, saveDmTemplate } from "@/lib/dmTemplate";
import type { EnrichStatus, PotentialLead } from "@/lib/types";
import { CountryBadge, CountryQuickChips, GenderBadge, IdolPills, LevelBadge, UserAvatar } from "./Badges";
import { GoogleSheetModal } from "./GoogleSheetModal";
import { DateRangeBar } from "./DateRangeBar";
import { RoomFilterSelect } from "./RoomFilterSelect";

interface LeadsTabProps {
  canOperate: boolean;
  roomFilter?: string;
  onRoomFilterChange?: (room: string) => void;
  onSelectGifter: (userId: string) => void;
  onCopy: (txt: string) => void;
  onNotify: (msg: string) => void;
  onCountChange?: (count: number) => void;
}

export function LeadsTab({
  canOperate,
  roomFilter,
  onRoomFilterChange,
  onSelectGifter,
  onCopy,
  onNotify,
  onCountChange,
}: LeadsTabProps) {
  const [localIdol, setLocalIdol] = useState("");
  const idol = roomFilter !== undefined ? roomFilter : localIdol;
  const setIdol = onRoomFilterChange || setLocalIdol;
  const [preset, setPreset] = useState("all");
  const [period, setPeriod] = useState("month");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [tier, setTier] = useState("all");
  const [minIdols, setMinIdols] = useState("0");
  const [minDays, setMinDays] = useState("0");
  const [regionMode, setRegionMode] = useState("foreign_strict");
  const [country, setCountry] = useState("");
  const [gender, setGender] = useState("all");
  const [excludeCreators, setExcludeCreators] = useState(false);
  const [minCoins, setMinCoins] = useState("0");
  const [maxFollowers, setMaxFollowers] = useState("0");
  const [activeWithinHours, setActiveWithinHours] = useState("0");
  const [minReplyScore, setMinReplyScore] = useState("0");
  const [hasBio, setHasBio] = useState(false);
  const [sortBy, setSortBy] = useState("score");
  const [onlyLv2127, setOnlyLv2127] = useState(false);
  const [onlyPublic, setOnlyPublic] = useState(false);
  const [onlyUncontacted, setOnlyUncontacted] = useState(true);
  const [hasContact, setHasContact] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(false);

  const [leads, setLeads] = useState<PotentialLead[]>([]);
  const [loading, setLoading] = useState(true);
  const [enrichStatus, setEnrichStatus] = useState<EnrichStatus | null>(null);

  const [showTplEditor, setShowTplEditor] = useState(false);
  const [dmTemplate, setDmTemplate] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setDmTemplate(loadDmTemplate());
  }, []);

  const activeExtraCount =
    (tier !== "all" ? 1 : 0) +
    (Number(minIdols) > 0 ? 1 : 0) +
    (Number(minDays) > 0 ? 1 : 0) +
    (Number(minCoins) > 0 ? 1 : 0) +
    (Number(maxFollowers) > 0 ? 1 : 0) +
    (Number(activeWithinHours) > 0 ? 1 : 0) +
    (Number(minReplyScore) > 0 ? 1 : 0) +
    (hasBio ? 1 : 0) +
    (onlyLv2127 ? 1 : 0) +
    (onlyPublic ? 1 : 0) +
    (gender !== "all" ? 1 : 0) +
    (excludeCreators ? 1 : 0) +
    (hasContact ? 1 : 0);

  const buildQuery = useCallback(() => {
    const p = new URLSearchParams();
    if (dateFrom) p.set("date_from", dateFrom);
    if (dateTo) p.set("date_to", dateTo);
    p.set("period", dateFrom || dateTo ? "all" : period);
    p.set("tier", tier);
    p.set("region_mode", regionMode);
    p.set("sort_by", sortBy);
    if (country) p.set("country", country);
    if (idol.trim()) p.set("idol", idol.replace(/^@+/, "").trim());
    if (gender !== "all") p.set("gender", gender);
    if (excludeCreators) p.set("exclude_creators", "true");
    if (Number(minCoins) > 0) p.set("min_coins", minCoins);
    if (Number(minIdols) > 0) p.set("min_idols", minIdols);
    if (Number(minDays) > 0) p.set("min_days", minDays);
    if (Number(maxFollowers) > 0) p.set("max_followers", maxFollowers);
    if (Number(activeWithinHours) > 0) p.set("active_within_hours", activeWithinHours);
    if (Number(minReplyScore) > 0) p.set("min_reply_score", minReplyScore);
    if (hasBio) p.set("has_bio", "true");
    if (onlyLv2127) {
      p.set("min_level", "18");
      p.set("max_level", "50");
    }
    if (onlyPublic) p.set("only_public", "true");
    if (onlyUncontacted) p.set("only_uncontacted", "true");
    if (hasContact) p.set("has_contact", "true");
    return p.toString();
  }, [
    period,
    dateFrom,
    dateTo,
    tier,
    regionMode,
    sortBy,
    country,
    idol,
    minCoins,
    minIdols,
    minDays,
    maxFollowers,
    activeWithinHours,
    minReplyScore,
    hasBio,
    onlyLv2127,
    onlyPublic,
    onlyUncontacted,
    hasContact,
    gender,
    excludeCreators,
  ]);

  const loadLeads = useCallback(async () => {
    try {
      const qs = buildQuery();
      const data = await apiFetch<{ total: number; leads: PotentialLead[] }>(`/api/leads?${qs}`);
      setLeads(data.leads || []);
      onCountChange?.(data.total || 0);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [buildQuery, onCountChange]);

  const pollEnrichStatus = useCallback(async () => {
    try {
      const st = await apiFetch<EnrichStatus>("/api/enrich-gifters/status?min_coins=100");
      setEnrichStatus(st);
      return st;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  useEffect(() => {
    pollEnrichStatus();
  }, [pollEnrichStatus]);

  useEffect(() => {
    if (!enrichStatus?.running) return;
    const timer = setInterval(async () => {
      const st = await pollEnrichStatus();
      if (st?.running || st?.done) loadLeads();
    }, 3500);
    return () => clearInterval(timer);
  }, [enrichStatus?.running, pollEnrichStatus, loadLeads]);

  useEffect(() => {
    const onCrmSync = () => loadLeads();
    window.addEventListener("tt-studio-crm-updated", onCrmSync);
    return () => window.removeEventListener("tt-studio-crm-updated", onCrmSync);
  }, [loadLeads]);

  function applyPreset(name: string) {
    setPreset(name);
    setPeriod("month");
    setDateFrom("");
    setDateTo("");
    setTier("all");
    setMinIdols("0");
    setMinDays("0");
    setRegionMode("foreign_strict");
    setMinCoins("0");
    setMaxFollowers("0");
    setActiveWithinHours("0");
    setMinReplyScore("0");
    setHasBio(false);
    setSortBy("score");
    setOnlyLv2127(false);
    setOnlyPublic(false);
    setOnlyUncontacted(true);
    setHasContact(false);

    if (name === "high_reply") {
      setSortBy("reply");
      setOnlyPublic(true);
      setMaxFollowers("5000");
      setMinReplyScore("45");
      setOnlyUncontacted(true);
    } else if (name === "multi_quality") {
      setMinIdols("2");
      setMinCoins("100");
    } else if (name === "vip_whale") {
      setTier("hot");
      setMinCoins("500");
    } else if (name === "ready_dm") {
      setSortBy("reply");
      setOnlyPublic(true);
      setHasContact(true);
      setOnlyUncontacted(true);
    }
  }

  async function startEnrichGifters() {
    try {
      const res = await apiFetch<EnrichStatus>("/api/enrich-gifters?min_coins=100&limit=80", {
        method: "POST",
      });
      setEnrichStatus(res);
      if (!res.total) {
        onNotify("Tất cả đại gia (≥ 100 xu) đã có sẵn Bio & trạng thái công khai rồi!");
      } else {
        onNotify(`🔍 Đang quét Bio & Công khai cho ${res.total} đại gia (≥ 100 xu)...`);
      }
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không quét được Bio"));
    }
  }

  async function toggleContacted(userId: string, checked: boolean) {
    try {
      await apiFetch(`/api/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        body: JSON.stringify({ contacted: checked }),
      });
      loadLeads();
    } catch {
      // ignore
    }
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3.5">
      {/* Row 1: Smart Presets + Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "all", label: "⭐ Tất cả" },
            { id: "high_reply", label: "💬 Dễ rep nhất" },
            { id: "multi_quality", label: "🔥 Nhiều phiên" },
            { id: "vip_whale", label: "👑 VIP ≥500 xu" },
            { id: "ready_dm", label: "📩 Sẵn sàng nhắn" },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => applyPreset(p.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${preset === p.id
                ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {canOperate && (
            <button
              disabled={enrichStatus?.running}
              onClick={startEnrichGifters}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-sm disabled:opacity-60 cursor-pointer"
            >
              <Search className="w-3.5 h-3.5" />
              {enrichStatus?.running
                ? `Quét Bio ${enrichStatus.done}/${enrichStatus.total}...`
                : `Quét Bio Đại Gia${enrichStatus?.remaining ? ` (${enrichStatus.remaining})` : ""}`}
            </button>
          )}
          <button
            onClick={() => setShowTplEditor((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-xs font-bold text-emerald-800 cursor-pointer"
          >
            <Settings2 className="w-3.5 h-3.5" /> Mẫu tin
          </button>
          <button
            onClick={() => setSheetOpen(true)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Google Sheet
          </button>
          <button
            onClick={() => {
              window.location.href = `/api/export/leads-csv?${buildQuery()}`;
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#fe2c55] hover:brightness-105 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
        </div>
      </div>

      {/* Date / Time Range Bar */}
      <DateRangeBar
        period={period}
        dateFrom={dateFrom}
        dateTo={dateTo}
        defaultPeriod="month"
        onChange={({ period: nextP, dateFrom: nextF, dateTo: nextT }) => {
          setPreset("");
          setPeriod(nextP);
          setDateFrom(nextF);
          setDateTo(nextT);
        }}
      />

      {/* Row 2: Room Selector + Country Quick Chips + Collapsible Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
        <div className="flex flex-wrap items-center gap-2">
          <RoomFilterSelect value={idol} onChange={setIdol} placeholder="Tất cả Room Phòng" />
          <CountryQuickChips value={country} onChange={setCountry} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setOnlyUncontacted((v) => !v)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${
              onlyUncontacted
                ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> Chưa nhắn
          </button>
          <select
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 font-bold outline-none cursor-pointer"
          >
            {GENDER_FILTER_OPTIONS.map((g) => (
              <option key={g.value} value={g.value}>
                {g.label}
              </option>
            ))}
          </select>
          <button
            onClick={() => setShowMoreFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${showMoreFilters || activeExtraCount > 0
              ? "bg-sky-50 border-sky-300 text-sky-800"
              : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Bộ lọc nâng cao{activeExtraCount > 0 ? ` (${activeExtraCount})` : ""}
          </button>
          {leads.length > 0 && (
            <button
              onClick={() => onCopy(leads.slice(0, 10).map((l) => `@${l.username}`).join("\n"))}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              <ClipboardList className="w-3.5 h-3.5 text-sky-600" /> Copy Top 10
            </button>
          )}
        </div>
      </div>

      {/* Editable DM Template Drawer */}
      {showTplEditor && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5 flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
          <div className="flex-1">
            <div className="text-[11px] font-bold text-emerald-800 mb-1">
              💬 Mẫu tin nhắn chào khách (dùng <code className="bg-white px-1 rounded">{"{name}"}</code> hoặc{" "}
              <code className="bg-white px-1 rounded">{"{username}"}</code>)
            </div>
            <input
              value={dmTemplate}
              onChange={(e) => setDmTemplate(e.target.value)}
              className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500"
            />
          </div>
          <button
            onClick={() => {
              saveDmTemplate(dmTemplate);
              onNotify("✅ Đã lưu mẫu tin nhắn chào khách!");
              setShowTplEditor(false);
            }}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer shrink-0"
          >
            Lưu mẫu
          </button>
        </div>
      )}

      {/* Collapsible Advanced Filters */}
      {showMoreFilters && (
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
          <select
            value={tier}
            onChange={(e) => {
              setPreset("");
              setTier(e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-medium"
          >
            <option value="all">Hạng: Tất cả</option>
            <option value="hot">🔥 HOT VIP (≥65đ)</option>
            <option value="warm">⭐ Tiềm năng cao (42–64đ)</option>
            <option value="normal">✅ Tiềm năng (&lt;42đ)</option>
          </select>

          <select
            value={minIdols}
            onChange={(e) => {
              setPreset("");
              setMinIdols(e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-medium"
          >
            <option value="0">Mọi số phòng</option>
            <option value="2">≥ 2 phòng</option>
            <option value="3">≥ 3 phòng</option>
            <option value="5">≥ 5 phòng</option>
          </select>

          <select
            value={minDays}
            onChange={(e) => {
              setPreset("");
              setMinDays(e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-medium"
          >
            <option value="0">Mọi số ngày</option>
            <option value="2">≥ 2 ngày</option>
            <option value="3">≥ 3 ngày</option>
          </select>

          <select
            value={regionMode}
            onChange={(e) => {
              setPreset("");
              setRegionMode(e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-medium"
          >
            <option value="foreign_strict">Chỉ nước ngoài</option>
            <option value="exclude_vn">Loại Việt Nam</option>
            <option value="all">Tất cả quốc tịch</option>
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

          <select
            value={minCoins}
            onChange={(e) => {
              setPreset("");
              setMinCoins(e.target.value);
            }}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-medium"
          >
            <option value="0">Mọi mức xu</option>
            <option value="100">≥ 100 xu</option>
            <option value="500">≥ 500 xu</option>
            <option value="1000">≥ 1,000 xu</option>
            <option value="5000">≥ 5,000 xu</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-xl border border-emerald-300 bg-emerald-50/80 px-2.5 py-1.5 text-xs text-emerald-900 font-bold"
            title="Sắp xếp khách hàng"
          >
            <option value="score">⭐ Xếp: Điểm tiềm năng</option>
            <option value="reply">💬 Xếp: Dễ nhắn lại nhất</option>
            <option value="newest">⚡ Xếp: Mới online nhất</option>
            <option value="coins">🪙 Xếp: Đập xu nhiều nhất</option>
          </select>

          <select
            value={maxFollowers}
            onChange={(e) => {
              setPreset("");
              setMaxFollowers(e.target.value);
            }}
            className="rounded-xl border border-emerald-200 bg-white px-2.5 py-1.5 text-xs text-emerald-900 font-semibold"
            title="Loại KOL/Celeb quá đông follower ít khi đọc tin nhắn"
          >
            <option value="0">👥 Follower: Mọi mức</option>
            <option value="1000">≤ 1K flw (inbox vắng)</option>
            <option value="5000">≤ 5K flw (khách thật)</option>
            <option value="10000">≤ 10K flw (loại KOL)</option>
            <option value="50000">≤ 50K flw</option>
          </select>

          <select
            value={activeWithinHours}
            onChange={(e) => {
              setPreset("");
              setActiveWithinHours(e.target.value);
            }}
            className="rounded-xl border border-sky-200 bg-white px-2.5 py-1.5 text-xs text-sky-900 font-semibold"
            title="Nhắn ngay lúc khách vừa online tỷ lệ rep cực cao"
          >
            <option value="0">🕒 Online: Mọi lúc</option>
            <option value="1">⚡ Online trong 1h qua</option>
            <option value="6">🔥 Online trong 6h qua</option>
            <option value="24">📅 Online 24h qua</option>
            <option value="72">Online 3 ngày qua</option>
          </select>

          <select
            value={minReplyScore}
            onChange={(e) => {
              setPreset("");
              setMinReplyScore(e.target.value);
            }}
            className="rounded-xl border border-emerald-200 bg-white px-2.5 py-1.5 text-xs text-emerald-900 font-semibold"
          >
            <option value="0">💬 Độ dễ rep: Mọi mức</option>
            <option value="45">💬 Dễ rep ≥ 45%</option>
            <option value="65">💬 Rất dễ rep ≥ 65%</option>
          </select>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={hasBio}
              onChange={(e) => setHasBio(e.target.checked)}
              className="accent-emerald-600"
            />
            Có viết Bio
          </label>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={onlyLv2127}
              onChange={(e) => setOnlyLv2127(e.target.checked)}
              className="accent-sky-600"
            />
            Lv.18–50
          </label>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={onlyPublic}
              onChange={(e) => setOnlyPublic(e.target.checked)}
              className="accent-sky-600"
            />
            Công khai
          </label>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={onlyUncontacted}
              onChange={(e) => setOnlyUncontacted(e.target.checked)}
              className="accent-sky-600"
            />
            Chưa nhắn
          </label>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={excludeCreators}
              onChange={(e) => setExcludeCreators(e.target.checked)}
              className="accent-rose-600"
            />
            Loại Streamer/Shop
          </label>
          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-700 font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={hasContact}
              onChange={(e) => setHasContact(e.target.checked)}
              className="accent-sky-600"
            />
            Có Bio liên hệ
          </label>
        </div>
      )}

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 max-h-[650px]">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200 z-10">
            <tr>
              <th className="px-3 py-2.5">#</th>
              <th className="px-3 py-2.5">Điểm / Hạng</th>
              <th className="px-3 py-2.5">Cấp</th>
              <th className="px-3 py-2.5">Khách hàng &amp; Nhắn nhanh</th>
              <th className="px-3 py-2.5">Donate &amp; Quà</th>
              <th className="px-3 py-2.5">Độ phủ live</th>
              <th className="px-3 py-2.5">Lý do tiềm năng</th>
              <th className="px-3 py-2.5">Liên hệ Bio</th>
              <th className="px-3 py-2.5 text-center">Đã nhắn</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && leads.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-slate-400">
                  Đang tính điểm khách hàng tiềm năng...
                </td>
              </tr>
            ) : leads.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-slate-400">
                  💎 Chưa có khách hàng tiềm năng khớp bộ lọc.
                </td>
              </tr>
            ) : (
              leads.map((l, idx) => (
                <tr
                  key={l.user_id}
                  onClick={() => onSelectGifter(l.user_id)}
                  className="hover:bg-sky-50/60 cursor-pointer transition"
                >
                  <td className="px-3 py-2.5 font-mono text-slate-400">{idx + 1}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap space-y-1">
                    <div>
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-extrabold font-mono ${l.lead_score >= 65
                          ? "bg-rose-100 text-rose-700 border border-rose-200"
                          : l.lead_score >= 42
                            ? "bg-amber-100 text-amber-800 border border-amber-200"
                            : "bg-emerald-100 text-emerald-700 border border-emerald-200"
                          }`}
                      >
                        {l.lead_score}đ · {l.tier_label}
                      </span>
                    </div>
                    {typeof l.reply_score === "number" && (
                      <div
                        title={l.reply_reasons || "Điểm ước tính khả năng nhắn lại"}
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10.5px] font-bold font-mono ${l.reply_score >= 65
                          ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                          : l.reply_score >= 45
                            ? "bg-sky-100 text-sky-800 border border-sky-200"
                            : "bg-slate-100 text-slate-600"
                          }`}
                      >
                        💬 {l.reply_score}% dễ rep
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <LevelBadge level={l.gifter_level} />
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <UserAvatar username={l.username} avatarUrl={l.avatar_url} />
                      <div>
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="font-bold text-slate-900">@{l.username}</span>
                          <CountryBadge country={l.detected_country} />
                          <GenderBadge gender={l.gender} />
                          {l.privacy_status === "public_confirmed" && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold">
                              🔓
                            </span>
                          )}
                          <span
                            className="inline-flex items-center gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                launchVipOutreach(
                                  {
                                    uid: l.user_id,
                                    u: l.username,
                                    n: l.nickname,
                                    lv: l.gifter_level,
                                    coins: l.effective_coins,
                                    gift: l.biggest_gift,
                                    idols: l.idols,
                                    cc: l.detected_country,
                                    gender: l.gender,
                                    bio: l.bio,
                                    note: l.note,
                                  },
                                  {
                                    greetingText: renderDmMessage(dmTemplate, l.username, l.nickname),
                                    onNotify,
                                    onMarked: loadLeads,
                                  }
                                )
                              }
                              title="1-Click mở TikTok + đẩy hồ sơ Đại Gia sang ChatTrans AI (soạn 3 lời chào VIP) + đánh dấu Đã nhắn"
                              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#fe2c55] to-purple-600 text-white text-[10.5px] font-extrabold hover:brightness-110 cursor-pointer"
                            >
                              <Zap className="w-2.5 h-2.5" /> Nhắn ngay
                            </button>
                            <button
                              onClick={() =>
                                onCopy(renderDmMessage(dmTemplate, l.username, l.nickname))
                              }
                              title="Copy mẫu tin nhắn chào khách"
                              className="p-1 rounded hover:bg-emerald-100 text-emerald-600 cursor-pointer"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onCopy(`@${l.username}`)}
                              title="Copy @username"
                              className="p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <a
                              href={l.profile_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Mở TikTok"
                              className="p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-sky-600"
                            >
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                          {l.nickname}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <div className="font-mono font-extrabold text-amber-600">
                      {formatNumber(l.effective_coins)} xu
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      ~${Number(l.est_usd || 0).toFixed(2)} · {l.biggest_gift || `${l.period_gifts} quà`}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="text-[11px] text-slate-700 font-bold mb-1">
                      {l.idol_count} phòng · {l.active_days} ngày
                    </div>
                    <IdolPills idols={l.idols} activeIdol={idol} onSelectIdol={setIdol} />
                  </td>
                  <td className="px-3 py-2.5 text-[11px] text-slate-600 max-w-[200px]">
                    {l.lead_reasons}
                  </td>
                  <td className="px-3 py-2.5 max-w-[190px]">
                    {l.contact_in_bio && (
                      <div className="text-emerald-700 font-bold truncate">{l.contact_in_bio}</div>
                    )}
                    {l.bio && <div className="text-[11px] text-slate-500 truncate">{l.bio}</div>}
                    {!l.contact_in_bio && !l.bio && <span className="text-slate-400">-</span>}
                  </td>
                  <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={Boolean(l.contacted)}
                      onChange={(e) => toggleContacted(l.user_id, e.target.checked)}
                      className="accent-emerald-600 w-4 h-4 cursor-pointer"
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <GoogleSheetModal
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        dataset="leads"
        filters={{
          period: dateFrom || dateTo ? "all" : period,
          date_from: dateFrom,
          date_to: dateTo,
          tier,
          region_mode: regionMode,
          country,
          idol: idol.replace(/^@+/, "").trim(),
          min_coins: Number(minCoins) || 0,
          min_idols: Number(minIdols) || 0,
          min_days: Number(minDays) || 0,
          max_followers: Number(maxFollowers) > 0 ? Number(maxFollowers) : null,
          active_within_hours: Number(activeWithinHours) || 0,
          min_reply_score: Number(minReplyScore) || 0,
          has_bio: hasBio,
          sort_by: sortBy,
          min_level: onlyLv2127 ? 18 : null,
          max_level: onlyLv2127 ? 50 : null,
          only_public: onlyPublic,
          only_uncontacted: onlyUncontacted,
          has_contact: hasContact,
        }}
        onNotify={onNotify}
      />
    </div>
  );
}
