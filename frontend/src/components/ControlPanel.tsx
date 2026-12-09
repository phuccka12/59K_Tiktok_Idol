"use client";

import { useState, useEffect, useRef } from "react";
import { Play, Square, Plus, Sparkles, Radio } from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import type { AppState } from "@/lib/types";

interface ControlPanelProps {
  state: AppState;
  linksText: string;
  setLinksText: (val: string) => void;
  onRefreshState: () => void;
  onNotify: (msg: string) => void;
}

export function ControlPanel({
  state,
  linksText,
  setLinksText,
  onRefreshState,
  onNotify,
}: ControlPanelProps) {
  const isAdmin = state.current_user?.role === "admin";
  const [minLevel, setMinLevel] = useState(21);
  const [maxLevel, setMaxLevel] = useState(27);
  const [regionMode, setRegionMode] = useState("foreign_strict");
  const [maxRooms, setMaxRooms] = useState(5);
  const [roomMaxMinutes, setRoomMaxMinutes] = useState(30);
  const [signApiKey, setSignApiKey] = useState("");
  const [continuousRotate, setContinuousRotate] = useState(true);
  const [verifiedPublicOnly, setVerifiedPublicOnly] = useState(true);
  const [autoPk, setAutoPk] = useState(true);
  const [watchClipboard, setWatchClipboard] = useState(true);
  const [busy, setBusy] = useState(false);

  const logEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [state.logs.length]);

  async function handleStart() {
    setBusy(true);
    try {
      const data = await apiFetch<{ count: number }>("/api/start", {
        method: "POST",
        body: JSON.stringify({
          links: linksText,
          min_level: minLevel,
          max_level: maxLevel,
          region_mode: regionMode,
          verified_public_only: verifiedPublicOnly,
          auto_pk: autoPk,
          watch_clipboard: watchClipboard,
          continuous_rotate: continuousRotate,
          room_max_minutes: roomMaxMinutes,
          max_rooms: maxRooms,
          sign_api_key: isAdmin ? signApiKey.trim() : "",
        }),
      });
      onNotify(`▶ Đã bắt đầu crawl ${data.count} idol!`);
      onRefreshState();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không thể khởi chạy"));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddHot() {
    setBusy(true);
    try {
      const data = await apiFetch<{ count: number }>("/api/add-links", {
        method: "POST",
        body: JSON.stringify({ links: linksText }),
      });
      onNotify(`＋ Đã thêm ${data.count} link vào phiên đang chạy!`);
      onRefreshState();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không thêm được link"));
    } finally {
      setBusy(false);
    }
  }

  async function handleStop() {
    setBusy(true);
    try {
      await apiFetch("/api/stop", { method: "POST" });
      onNotify("■ Đã dừng và lưu toàn bộ dữ liệu!");
      onRefreshState();
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không dừng được"));
    } finally {
      setBusy(false);
    }
  }

  async function handleOptimizeIdols() {
    setBusy(true);
    try {
      const data = await apiFetch<{
        total: number;
        hot_count: number;
        links_text: string;
        top_preview: Array<{ username: string; score: number }>;
      }>("/api/idols/optimize", {
        method: "POST",
        body: JSON.stringify({ links: linksText, drop_zero: false }),
      });
      setLinksText(data.links_text);
      const top3 = (data.top_preview || [])
        .slice(0, 3)
        .map((x) => `@${x.username}`)
        .join(", ");
      onNotify(`🧠 Đã đưa ${data.hot_count}/${data.total} phòng nổ xu cao lên đầu (${top3})!`);
    } catch (err) {
      onNotify("Lỗi: " + (err instanceof ApiError ? err.message : "Không sắp xếp được"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Config & Links */}
      <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-extrabold text-slate-900">
            🎛️ 1. Cấu hình &amp; Danh sách Link Live Idol
          </h2>
          <span
            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
              state.has_sign_key
                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {state.has_sign_key ? "✅ Đã có SIGN_API_KEY" : "ℹ Chưa có SIGN_API_KEY (~5 phòng/phút)"}
          </span>
        </div>

        <textarea
          value={linksText}
          onChange={(e) => setLinksText(e.target.value)}
          rows={4}
          placeholder={"Dán 1 hoặc nhiều link live vào đây (mỗi dòng 1 link), ví dụ:\nhttps://www.tiktok.com/@glamgirls_27/live"}
          className="w-full rounded-xl border border-slate-300 bg-slate-50/60 p-3 text-xs font-mono text-slate-800 placeholder-slate-400 outline-none focus:bg-white focus:border-sky-500 focus:ring-4 focus:ring-sky-500/10 resize-y"
        />

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 mt-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Cấp từ</label>
            <input
              type="number"
              value={minLevel}
              min={1}
              max={50}
              onChange={(e) => setMinLevel(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Đến cấp</label>
            <input
              type="number"
              value={maxLevel}
              min={1}
              max={50}
              onChange={(e) => setMaxLevel(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 font-semibold"
            />
          </div>
          <div className="col-span-2 sm:col-span-1 lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Lọc quốc tịch</label>
            <select
              value={regionMode}
              onChange={(e) => setRegionMode(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 font-medium"
            >
              <option value="foreign_strict">Chỉ nước ngoài (chặt)</option>
              <option value="exclude_vn">Loại VN (rộng hơn)</option>
              <option value="all">Tất cả (không lọc)</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Phòng song song</label>
            <input
              type="number"
              value={maxRooms}
              min={1}
              max={20}
              onChange={(e) => setMaxRooms(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 font-semibold"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Đổi phòng (phút)</label>
            <input
              type="number"
              value={roomMaxMinutes}
              min={5}
              max={240}
              onChange={(e) => setRoomMaxMinutes(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 font-semibold"
            />
          </div>
        </div>

        {isAdmin && (
          <div className="mt-2.5">
            <input
              type="password"
              value={signApiKey}
              onChange={(e) => setSignApiKey(e.target.value)}
              placeholder="EulerStream SIGN_API_KEY (tùy chọn — chỉ Admin mới cập nhật được)"
              className="w-full rounded-xl border border-slate-300 bg-slate-50/70 px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:bg-white focus:border-sky-500 outline-none"
            />
          </div>
        )}

        <div className="flex flex-wrap gap-3.5 mt-3 text-xs text-slate-700 font-medium">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={continuousRotate}
              onChange={(e) => setContinuousRotate(e.target.checked)}
              className="accent-[#fe2c55]"
            />
            🔄 Chạy 24/7 xoay vòng
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={verifiedPublicOnly}
              onChange={(e) => setVerifiedPublicOnly(e.target.checked)}
              className="accent-[#fe2c55]"
            />
            🔓 Chỉ TK công khai
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={autoPk}
              onChange={(e) => setAutoPk(e.target.checked)}
              className="accent-[#fe2c55]"
            />
            ⚔️ Tự mở rộng PK
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={watchClipboard}
              onChange={(e) => setWatchClipboard(e.target.checked)}
              className="accent-[#fe2c55]"
            />
            📋 Tự bắt link Copy
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 mt-4">
          <button
            disabled={busy || state.running}
            onClick={handleStart}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-[#fe2c55] to-[#ff4d6d] text-white text-xs font-bold shadow-sm hover:brightness-105 disabled:opacity-50 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" /> Bắt đầu Crawl
          </button>
          {state.running && (
            <button
              disabled={busy}
              onClick={handleAddHot}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 text-white text-xs font-bold hover:bg-sky-700 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Thêm link nóng
            </button>
          )}
          <button
            disabled={busy}
            onClick={handleOptimizeIdols}
            title="Đưa các phòng nổ nhiều xu & ra nhiều user ngon lên đầu"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-800 text-xs font-bold hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-600" /> Xếp ưu tiên Idol
          </button>
          <button
            disabled={busy || !state.running}
            onClick={handleStop}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold hover:bg-rose-100 disabled:opacity-40 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5" /> Dừng &amp; Lưu
          </button>
        </div>
      </div>

      {/* Right: Active Rooms & Live Log */}
      <div className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h2 className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
            <Radio className={`w-4 h-4 ${state.running ? "text-emerald-500 animate-pulse" : "text-slate-400"}`} />
            2. Phòng LIVE &amp; Nhật ký
          </h2>
          <span className="text-[11px] font-mono text-slate-500 truncate max-w-[180px]">
            {state.db_file}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5 mb-2.5 min-h-[26px]">
          {state.active_idols.length > 0 ? (
            state.active_idols.map((idol) => (
              <span
                key={idol}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 border border-emerald-200 text-emerald-700"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse-dot" />
                @{idol}
              </span>
            ))
          ) : (
            <span className="text-[11.5px] text-slate-400">Chưa có phòng nào đang kết nối</span>
          )}
        </div>

        <div className="flex-1 min-h-[195px] max-h-[245px] overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-700 space-y-1">
          {state.logs.length === 0 ? (
            <div className="text-slate-400">
              Dán link live bên trái rồi bấm &quot;Bắt đầu Crawl&quot; để theo dõi realtime...
            </div>
          ) : (
            state.logs.slice(-80).map((line, idx) => (
              <div key={idx} className="break-words">
                {line}
              </div>
            ))
          )}
          <div ref={logEndRef} />
        </div>
      </div>
    </div>
  );
}
