"use client";

import { useEffect, useState } from "react";
import { X, ExternalLink, Copy, MessageSquare, CheckCircle2 } from "lucide-react";
import { apiFetch, formatNumber } from "@/lib/api";
import { loadDmTemplate, renderDmMessage } from "@/lib/dmTemplate";
import type { GifterDetail } from "@/lib/types";
import { CountryBadge, LevelBadge, UserAvatar } from "./Badges";

export function ProfileModal({
  userId,
  onClose,
  onCopy,
}: {
  userId: string | null;
  onClose: () => void;
  onCopy: (txt: string) => void;
}) {
  const [detail, setDetail] = useState<GifterDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [markedContacted, setMarkedContacted] = useState(false);
  const [contactedBy, setContactedBy] = useState("");
  const [contactedAt, setContactedAt] = useState("");
  const [noteInput, setNoteInput] = useState("");

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    setLoading(true);
    setError("");
    setDetail(null);
    setMarkedContacted(false);
    setContactedBy("");
    setContactedAt("");
    setNoteInput("");
    apiFetch<GifterDetail>(`/api/gifters/${encodeURIComponent(userId)}`)
      .then((d) => {
        if (alive) {
          setDetail(d);
          setMarkedContacted(Boolean(d.contacted));
          setContactedBy(d.contacted_by || "");
          setContactedAt(d.contacted_at || "");
          setNoteInput(d.note || "");
        }
      })
      .catch((e) => {
        if (alive) setError(String(e?.message || "Không tải được hồ sơ"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  if (!userId) return null;

  const maxWeekly = Math.max(1, ...(detail?.weekly_stats || []).map((w) => w.total_coins));

  async function markContacted() {
    if (!detail) return;
    const nextVal = !markedContacted;
    try {
      const res = await apiFetch<{ actor?: string }>(`/api/users/${encodeURIComponent(detail.user_id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          contacted: nextVal,
          note: noteInput,
          username: detail.username,
          nickname: detail.nickname,
          profile_url: detail.profile_url,
        }),
      });
      setMarkedContacted(nextVal);
      if (nextVal) {
        setContactedBy(res.actor || "admin");
        setContactedAt(new Date().toISOString().slice(0, 16));
      } else {
        setContactedBy("");
        setContactedAt("");
      }
    } catch {
      // ignore
    }
  }

  async function saveDrawerNote() {
    if (!detail) return;
    await apiFetch(`/api/users/${encodeURIComponent(detail.user_id)}`, {
      method: "PATCH",
      body: JSON.stringify({
        note: noteInput,
        username: detail.username,
        nickname: detail.nickname,
        profile_url: detail.profile_url,
      }),
    }).catch(() => {});
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/35 backdrop-blur-[2px] flex justify-end"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="w-full max-w-[560px] h-full bg-white border-l border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Sticky Drawer Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50/80 shrink-0">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Hồ sơ chi tiết
            </div>
            <h2 className="text-base font-extrabold text-slate-900">
              {detail ? `@${detail.username}` : "Đang tải..."}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {loading && <div className="py-16 text-center text-sm text-slate-400">Đang tải hồ sơ...</div>}
          {error && <div className="py-12 text-center text-sm text-rose-600">{error}</div>}

          {detail && (
            <>
              {/* Identity Card */}
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                <div className="flex items-start gap-3.5">
                  <UserAvatar username={detail.username} avatarUrl={detail.avatar_url} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-base font-extrabold text-slate-900 truncate">
                        @{detail.username}
                      </span>
                      <LevelBadge level={detail.gifter_level} />
                      <CountryBadge country={detail.detected_country} />
                      {detail.privacy_status === "public_confirmed" && (
                        <span className="px-2 py-0.5 rounded-full text-[10.5px] bg-emerald-100 text-emerald-700 font-bold">
                          🔓 Công khai
                        </span>
                      )}
                      {detail.privacy_status === "private" && (
                        <span className="px-2 py-0.5 rounded-full text-[10.5px] bg-rose-100 text-rose-700 font-bold">
                          🔒 Riêng tư
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {detail.nickname}
                      {detail.follower_count != null && (
                        <span>
                          {" · "}
                          <b className="text-slate-700">{formatNumber(detail.follower_count)}</b> followers
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {detail.contact_in_bio && (
                  <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-bold">
                    📩 Liên hệ: {detail.contact_in_bio}
                  </div>
                )}
                {detail.bio && (
                  <div className="text-xs text-slate-600 bg-white rounded-xl border border-slate-200/80 p-2.5 whitespace-pre-line">
                    {detail.bio}
                  </div>
                )}

                {/* 1-click Outreach Actions */}
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    onClick={() =>
                      onCopy(renderDmMessage(loadDmTemplate(), detail.username, detail.nickname))
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs text-white font-bold cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> Copy lời chào
                  </button>
                  <a
                    href={detail.profile_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#fe2c55] hover:brightness-105 text-xs text-white font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> Mở TikTok
                  </a>
                  <button
                    onClick={() => onCopy(`@${detail.username}`)}
                    className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs text-slate-700 font-semibold cursor-pointer"
                    title="Copy @username"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={markContacted}
                    className={`inline-flex items-center gap-1 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      markedContacted
                        ? "bg-emerald-100 border-emerald-300 text-emerald-800"
                        : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100"
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {markedContacted ? "Đã nhắn" : "Đánh dấu"}
                  </button>
                </div>

                {markedContacted && (
                  <div className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-1.5">
                    ✅ Đã nhắn bởi <b>@{contactedBy || "team"}</b>
                    {contactedAt ? ` lúc ${contactedAt.replace("T", " ").slice(0, 16)}` : ""}
                  </div>
                )}

                <div className="flex gap-1.5">
                  <input
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    onBlur={saveDrawerNote}
                    placeholder="📝 Ghi chú chăm sóc khách (VD: Đã nhắn IG, chờ rep)..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* Compact 3-Metric Row */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3">
                  <div className="text-[10.5px] font-semibold text-amber-700">Tổng Xu</div>
                  <div className="text-lg font-extrabold text-amber-700 font-mono">
                    {formatNumber(detail.total_coins)}
                  </div>
                  <div className="text-[10.5px] text-amber-600">~${Number(detail.est_usd || 0).toFixed(2)}</div>
                </div>
                <div className="rounded-xl bg-sky-50 border border-sky-200/80 p-3">
                  <div className="text-[10.5px] font-semibold text-sky-700">Quà đã đập</div>
                  <div className="text-lg font-extrabold text-sky-700 font-mono">
                    {formatNumber(detail.total_gifts)}
                  </div>
                  <div className="text-[10.5px] text-sky-600">{detail.total_drops} lượt</div>
                </div>
                <div className="rounded-xl bg-emerald-50 border border-emerald-200/80 p-3">
                  <div className="text-[10.5px] font-semibold text-emerald-700">Độ phủ</div>
                  <div className="text-lg font-extrabold text-emerald-700 font-mono">
                    {detail.by_idol.length} phòng
                  </div>
                  <div className="text-[10.5px] text-emerald-600">{detail.active_days} ngày</div>
                </div>
              </div>

              {/* Weekly Bar Chart */}
              {detail.weekly_stats && detail.weekly_stats.length > 0 && (
                <div className="rounded-2xl border border-slate-200 p-3.5">
                  <div className="text-xs font-bold text-slate-800 mb-2.5">📈 Xu theo tuần</div>
                  <div className="space-y-2">
                    {detail.weekly_stats.slice(0, 5).map((w, idx) => {
                      const label = w.week_label || w.week || `Tuần ${idx + 1}`;
                      return (
                        <div key={`${label}-${idx}`} className="flex items-center gap-2.5 text-xs">
                          <span className="w-20 font-mono text-[11px] text-slate-500 shrink-0">{label}</span>
                          <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#fe2c55] to-amber-400"
                              style={{ width: `${Math.max(5, Math.round((w.total_coins / maxWeekly) * 100))}%` }}
                            />
                          </div>
                          <span className="w-20 text-right font-mono font-bold text-slate-800 shrink-0">
                            {formatNumber(w.total_coins)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Top Gifts */}
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                  🎁 Quà hay tặng nhất ({detail.by_gift.length})
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                  {detail.by_gift.map((g, i) => (
                    <div key={i} className="flex items-center justify-between px-3.5 py-2 text-xs">
                      <span className="text-slate-800 font-medium">
                        {g.gift_name} <span className="text-sky-600 font-mono font-bold">×{g.total_qty}</span>
                      </span>
                      <span className="font-mono font-bold text-amber-600">
                        {formatNumber(g.total_coins)} xu
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Idols Supported */}
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                  📺 Phòng Idol đã ủng hộ ({detail.by_idol.length})
                </div>
                <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                  {detail.by_idol.map((id, i) => (
                    <div key={i} className="flex items-center justify-between px-3.5 py-2 text-xs">
                      <span className="text-slate-800 font-semibold">@{id.idol_username}</span>
                      <span className="font-mono font-bold text-amber-600">
                        {formatNumber(id.total_coins)} xu
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Drops */}
              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                  ⚡ Lịch sử gần nhất ({detail.history.length})
                </div>
                <div className="max-h-52 overflow-y-auto divide-y divide-slate-100">
                  {detail.history.slice(0, 30).map((h, i) => (
                    <div key={i} className="flex items-center justify-between px-3.5 py-2 text-xs gap-2">
                      <div className="min-w-0">
                        <div className="text-slate-800 font-medium truncate">
                          {h.gift_name} <span className="text-sky-600 font-mono">×{h.repeat_count}</span> →{" "}
                          <span className="text-slate-500">@{h.idol_username}</span>
                        </div>
                        <div className="text-[10.5px] font-mono text-slate-400">
                          {h.sent_at.replace("T", " ").slice(0, 19)}
                        </div>
                      </div>
                      <span className="font-mono font-bold text-amber-600 shrink-0">
                        {formatNumber(h.total_coins)} xu
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
