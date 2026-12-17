"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Download,
  Copy,
  ExternalLink,
  Trash2,
  MessageSquare,
  ClipboardList,
  RotateCcw,
  SlidersHorizontal,
  FileSpreadsheet,
  Zap,
} from "lucide-react";
import { apiFetch, ApiError, COUNTRY_FILTER_OPTIONS, GENDER_FILTER_OPTIONS, formatNumber } from "@/lib/api";
import { launchVipOutreach } from "@/lib/chattransBridge";
import { loadDmTemplate, renderDmMessage } from "@/lib/dmTemplate";
import type { CrawledUser } from "@/lib/types";
import { CountryBadge, CountryQuickChips, GenderBadge, IdolPills, LevelBadge, UserAvatar } from "./Badges";
import { GoogleSheetModal } from "./GoogleSheetModal";
import { DateRangeBar } from "./DateRangeBar";
import { RoomFilterSelect } from "./RoomFilterSelect";

interface UsersTabProps {
  isAdmin: boolean;
  roomFilter?: string;
  onRoomFilterChange?: (room: string) => void;
  onSelectGifter: (userId: string) => void;
  onCopy: (txt: string) => void;
  onNotify: (msg: string) => void;
  onCountChange?: (count: number) => void;
}

export function UsersTab({
  isAdmin,
  roomFilter,
  onRoomFilterChange,
  onSelectGifter,
  onCopy,
  onNotify,
  onCountChange,
}: UsersTabProps) {
  const [search, setSearch] = useState("");
  const [localIdol, setLocalIdol] = useState("");
  const idol = roomFilter !== undefined ? roomFilter : localIdol;
  const setIdol = onRoomFilterChange || setLocalIdol;
  const [contacted, setContacted] = useState("all");
  const [period, setPeriod] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [hasContact, setHasContact] = useState(false);
  const [country, setCountry] = useState("");
  const [gender, setGender] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [limit, setLimit] = useState(150);
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [users, setUsers] = useState<CrawledUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);

  const activeExtraCount =
    (contacted !== "all" ? 1 : 0) + (hasContact ? 1 : 0) + (gender !== "all" ? 1 : 0);

  const buildQuery = useCallback(() => {
    const p = new URLSearchParams();
    if (search.trim()) p.set("search", search.trim());
    if (idol.trim()) p.set("idol", idol.replace(/^@+/, "").trim());
    if (contacted !== "all") p.set("contacted", contacted);
    if (dateFrom) p.set("date_from", dateFrom);
    if (dateTo) p.set("date_to", dateTo);
    if (!dateFrom && !dateTo && period !== "all") p.set("period", period);
    if (hasContact) p.set("has_contact", "true");
    if (country) p.set("country", country);
    if (gender !== "all") p.set("gender", gender);
    p.set("sort_by", sortBy);
    p.set("limit", String(limit));
    return p.toString();
  }, [search, idol, contacted, period, dateFrom, dateTo, hasContact, country, gender, sortBy, limit]);

  const loadUsers = useCallback(async () => {
    try {
      const qs = buildQuery();
      const data = await apiFetch<{ total: number; users: CrawledUser[] }>(
        `/api/users${qs ? `?${qs}` : ""}`
      );
      setUsers(data.users || []);
      onCountChange?.(data.total || 0);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [buildQuery, onCountChange]);

  useEffect(() => {
    const t = setTimeout(loadUsers, 180);
    return () => clearTimeout(t);
  }, [loadUsers]);

  useEffect(() => {
    const onCrmSync = () => loadUsers();
    window.addEventListener("tt-studio-crm-updated", onCrmSync);
    return () => window.removeEventListener("tt-studio-crm-updated", onCrmSync);
  }, [loadUsers]);

  async function updateCrm(userId: string, c: boolean | null, note: string | null) {
    try {
      const body: Record<string, unknown> = {};
      if (c !== null) body.contacted = c;
      if (note !== null) body.note = note;
      await apiFetch(`/api/users/${encodeURIComponent(userId)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      if (c !== null) loadUsers();
    } catch (err) {
      onNotify("Lỗi CRM: " + (err instanceof ApiError ? err.message : "Không lưu được"));
    }
  }

  async function deleteRow(userId: string, username: string) {
    if (!window.confirm(`Xóa @${username} khỏi danh sách?`)) return;
    try {
      await apiFetch(`/api/users/${encodeURIComponent(userId)}`, { method: "DELETE" });
      onNotify(`Đã xóa @${username}`);
      loadUsers();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không xóa được"));
    }
  }

  function downloadExport(fmt: "csv" | "xlsx" | "json") {
    const qs = buildQuery();
    window.location.href = `/api/export/${fmt}${qs ? `?${qs}` : ""}`;
  }

  function resetFilters() {
    setSearch("");
    setIdol("");
    setContacted("all");
    setPeriod("all");
    setDateFrom("");
    setDateTo("");
    setHasContact(false);
    setCountry("");
    setGender("all");
    setSortBy("newest");
    setLimit(150);
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm space-y-3.5">
      {/* Clean 1-Row Main Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <RoomFilterSelect value={idol} onChange={setIdol} placeholder="Tất cả Room Phòng" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="🔍 Tìm user, bio..."
            className="rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:bg-white focus:border-sky-500 outline-none w-44"
          />
          <CountryQuickChips value={country} onChange={setCountry} />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 font-bold outline-none cursor-pointer"
          >
            <option value="newest">⚡ Mới thấy nhất</option>
            <option value="coins">🪙 Nhiều xu nhất</option>
            <option value="level">👑 Cấp cao nhất</option>
            <option value="followers">👥 Nhiều follower</option>
          </select>
          <button
            onClick={() => setShowMoreFilters((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${showMoreFilters || activeExtraCount > 0
              ? "bg-sky-50 border-sky-300 text-sky-800"
              : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
              }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Bộ lọc{activeExtraCount > 0 ? ` (${activeExtraCount})` : ""}
          </button>
          {users.length > 0 && (
            <button
              onClick={() => onCopy(users.slice(0, 10).map((u) => `@${u.username}`).join("\n"))}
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
            onClick={() => downloadExport("xlsx")}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Excel
          </button>
          <button
            onClick={() => downloadExport("csv")}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
          >
            CSV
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

      {/* Collapsible Advanced Filters */}
      {showMoreFilters && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={contacted}
              onChange={(e) => setContacted(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-800 font-medium"
            >
              <option value="all">Trạng thái: Tất cả</option>
              <option value="no">Chưa nhắn tin</option>
              <option value="yes">Đã nhắn tin</option>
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
                checked={hasContact}
                onChange={(e) => setHasContact(e.target.checked)}
                className="accent-sky-600"
              />
              Có IG/TG/Line
            </label>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-500 font-mono">
              Khớp: <b className="text-slate-900">{users.length}</b>
            </span>
            <button
              onClick={resetFilters}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Đặt lại
            </button>
          </div>
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-slate-200 max-h-[650px]">
        <table className="w-full text-left text-xs">
          <thead className="sticky top-0 bg-slate-50 text-slate-500 uppercase text-[10.5px] border-b border-slate-200 z-10">
            <tr>
              <th className="px-3 py-2.5">#</th>
              <th className="px-3 py-2.5">Cấp</th>
              <th className="px-3 py-2.5">User &amp; Thao tác nhanh</th>
              <th className="px-3 py-2.5">Quà &amp; Xu</th>
              <th className="px-3 py-2.5">Follower</th>
              <th className="px-3 py-2.5">Liên hệ Bio</th>
              <th className="px-3 py-2.5">Quốc gia</th>
              <th className="px-3 py-2.5">Idol</th>
              <th className="px-3 py-2.5 text-center">Đã nhắn</th>
              <th className="px-3 py-2.5">Ghi chú</th>
              {isAdmin && <th className="px-2 py-2.5"></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && users.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 11 : 10} className="py-12 text-center text-slate-400">
                  Đang tải danh sách user...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={isAdmin ? 11 : 10} className="py-12 text-center text-slate-400">
                  👤 Không có user nào khớp bộ lọc hiện tại.
                </td>
              </tr>
            ) : (
              users.map((u, idx) => (
                <tr
                  key={u.user_id}
                  onClick={() => onSelectGifter(u.user_id)}
                  className={`hover:bg-sky-50/60 cursor-pointer transition ${u.contacted ? "bg-slate-50/70 opacity-70" : ""
                    }`}
                >
                  <td className="px-3 py-2.5 font-mono text-slate-400">{idx + 1}</td>
                  <td className="px-3 py-2.5">
                    <LevelBadge level={u.gifter_level} />
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <UserAvatar username={u.username} avatarUrl={u.avatar_url} />
                      <div>
                        <div className="flex items-center gap-1 flex-wrap">
                          <span className="font-bold text-slate-900 hover:text-sky-600">
                            @{u.username}
                          </span>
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
                                    idols: u.idol_username,
                                    cc: u.detected_country,
                                    gender: u.gender,
                                    bio: u.bio,
                                    note: u.note,
                                  },
                                  {
                                    greetingText: renderDmMessage(loadDmTemplate(), u.username, u.nickname),
                                    onNotify,
                                    onMarked: loadUsers,
                                  }
                                )
                              }
                              title="1-Click mở TikTok + đẩy hồ sơ Đại Gia sang ChatTrans AI + đánh dấu Đã nhắn"
                              className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-gradient-to-r from-[#fe2c55] to-purple-600 text-white text-[10.5px] font-extrabold hover:brightness-110 cursor-pointer"
                            >
                              <Zap className="w-2.5 h-2.5" /> Nhắn
                            </button>
                            <button
                              onClick={() =>
                                onCopy(renderDmMessage(loadDmTemplate(), u.username, u.nickname))
                              }
                              className="p-1 rounded hover:bg-emerald-100 text-emerald-600 cursor-pointer"
                              title="Copy lời chào"
                            >
                              <MessageSquare className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => onCopy(`@${u.username}`)}
                              className="p-1 rounded hover:bg-slate-200 text-slate-400 hover:text-slate-700 cursor-pointer"
                              title="Copy @username"
                            >
                              <Copy className="w-3 h-3" />
                            </button>
                            <a
                              href={u.profile_url}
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
                          {u.nickname}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {u.total_coins > 0 ? (
                      <div>
                        <div className="font-mono font-bold text-amber-600">
                          {formatNumber(u.total_coins)} xu
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[140px]">
                          {u.gifts_summary || `${u.gift_count} quà`}
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400">-</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                    {formatNumber(u.follower_count)}
                    <span className="text-slate-400"> / {formatNumber(u.following_count)}</span>
                  </td>
                  <td className="px-3 py-2.5 max-w-[210px]">
                    {u.contact_in_bio && (
                      <div className="text-emerald-700 font-bold truncate">{u.contact_in_bio}</div>
                    )}
                    {u.bio && <div className="text-[11px] text-slate-500 truncate">{u.bio}</div>}
                    {!u.contact_in_bio && !u.bio && <span className="text-slate-400">-</span>}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    <CountryBadge country={u.detected_country || u.detected_language || u.nationality_status} />
                  </td>
                  <td className="px-3 py-2.5">
                    <IdolPills idols={u.idol_username} activeIdol={idol} onSelectIdol={setIdol} />
                  </td>
                  <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={Boolean(u.contacted)}
                      onChange={(e) => updateCrm(u.user_id, e.target.checked, null)}
                      className="accent-emerald-600 w-4 h-4 cursor-pointer"
                    />
                  </td>
                  <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
                    <input
                      key={`${u.user_id}:${u.note || ""}`}
                      defaultValue={u.note || ""}
                      onBlur={(e) => {
                        if (e.target.value !== (u.note || "")) {
                          updateCrm(u.user_id, null, e.target.value);
                        }
                      }}
                      placeholder="Ghi chú..."
                      className="w-32 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-800 outline-none focus:bg-white focus:border-sky-500"
                    />
                  </td>
                  {isAdmin && (
                    <td className="px-2 py-2.5" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => deleteRow(u.user_id, u.username)}
                        title="Xóa dòng này"
                        className="p-1.5 rounded-lg hover:bg-rose-100 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {users.length >= limit && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setLimit((prev) => prev + 150)}
            className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 cursor-pointer"
          >
            Tải thêm 150 user (đang hiện {users.length})
          </button>
        </div>
      )}
      <GoogleSheetModal
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        dataset="users"
        filters={{
          search,
          idol: idol.replace(/^@+/, "").trim(),
          contacted,
          period: dateFrom || dateTo ? "all" : period,
          date_from: dateFrom,
          date_to: dateTo,
          has_contact: hasContact,
          country,
        }}
        onNotify={onNotify}
      />
    </div>
  );
}
