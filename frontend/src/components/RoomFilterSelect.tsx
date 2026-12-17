"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Radio, Search, Tv, X } from "lucide-react";
import { apiFetch, formatNumber } from "@/lib/api";

export interface RoomItem {
  idol_username: string;
  is_live: boolean;
  in_pool: boolean;
  viewer_count?: number;
  total_coins: number;
  unique_gifters: number;
  total_drops: number;
  user_count: number;
  last_gift_at: string;
}

let cachedRooms: RoomItem[] | null = null;
let cachedAt = 0;
let inflightPromise: Promise<RoomItem[]> | null = null;

async function fetchRoomsCached(force = false): Promise<RoomItem[]> {
  if (!force && cachedRooms && Date.now() - cachedAt < 12000) {
    return cachedRooms;
  }
  if (!force && inflightPromise) {
    return inflightPromise;
  }
  inflightPromise = apiFetch<{ rooms: RoomItem[] }>("/api/rooms")
    .then((res) => {
      cachedRooms = res.rooms || [];
      cachedAt = Date.now();
      return cachedRooms;
    })
    .catch(() => cachedRooms || [])
    .finally(() => {
      inflightPromise = null;
    });
  return inflightPromise;
}

export function RoomFilterSelect({
  value,
  onChange,
  placeholder = "Tất cả phòng Room",
}: {
  value: string;
  onChange: (nextRoom: string) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [rooms, setRooms] = useState<RoomItem[]>(cachedRooms || []);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let alive = true;
    fetchRoomsCached().then((list) => {
      if (alive) setRooms(list);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetchRoomsCached(true).then((list) => {
      if (alive) setRooms(list);
    });
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (ev: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(ev.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  const cleanVal = value.replace(/^@+/, "").trim().toLowerCase();
  const selectedMeta = useMemo(
    () => rooms.find((r) => r.idol_username.toLowerCase() === cleanVal) || null,
    [rooms, cleanVal]
  );

  const filtered = useMemo(() => {
    const q = query.replace(/^@+/, "").trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter((r) => r.idol_username.toLowerCase().includes(q));
  }, [rooms, query]);

  const liveRooms = useMemo(() => filtered.filter((r) => r.is_live), [filtered]);
  const otherRooms = useMemo(() => filtered.filter((r) => !r.is_live), [filtered]);

  return (
    <div ref={rootRef} className="relative inline-flex items-center gap-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-bold transition cursor-pointer ${
          cleanVal
            ? "bg-rose-50 border-rose-300 text-rose-700 shadow-sm"
            : "bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100"
        }`}
        title="Lọc Đại Gia & User theo từng Room / Phòng Idol"
      >
        {selectedMeta?.is_live ? (
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
        ) : (
          <Tv className="w-3.5 h-3.5 shrink-0 text-[#fe2c55]" />
        )}
        <span className="truncate max-w-[165px]">
          {cleanVal ? `@${cleanVal}` : placeholder}
        </span>
        <ChevronDown className="w-3.5 h-3.5 opacity-70 shrink-0" />
      </button>

      {cleanVal && (
        <button
          type="button"
          onClick={() => {
            onChange("");
            setQuery("");
          }}
          title="Bỏ lọc phòng (xem tất cả Room)"
          className="p-1.5 rounded-xl bg-rose-100 hover:bg-rose-200 text-rose-700 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}

      {open && (
        <div className="absolute left-0 top-full mt-1.5 z-40 w-80 rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          <div className="p-2.5 border-b border-slate-100 bg-slate-50/80">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                ref={inputRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && query.trim()) {
                    onChange(query.replace(/^@+/, "").trim());
                    setOpen(false);
                  } else if (e.key === "Escape") {
                    setOpen(false);
                  }
                }}
                placeholder="Gõ tìm tên phòng @idol..."
                className="w-full rounded-xl border border-slate-200 bg-white pl-8 pr-7 py-1.5 text-xs text-slate-900 placeholder-slate-400 outline-none focus:border-sky-500"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 text-xs">
            <button
              type="button"
              onClick={() => {
                onChange("");
                setQuery("");
                setOpen(false);
              }}
              className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between hover:bg-sky-50/60 cursor-pointer ${
                !cleanVal ? "bg-sky-50/80 font-extrabold text-sky-800" : "text-slate-700 font-semibold"
              }`}
            >
              <span>🌐 Tất cả Room Phòng ({rooms.length})</span>
              {!cleanVal && <span className="text-[10.5px] font-bold text-sky-600">Đang chọn</span>}
            </button>

            {liveRooms.length > 0 && (
              <div>
                <div className="px-3.5 py-1.5 bg-emerald-50/80 text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 flex items-center gap-1.5">
                  <Radio className="w-3 h-3 text-emerald-600 animate-pulse" />
                  Đang LIVE ngay lúc này ({liveRooms.length})
                </div>
                {liveRooms.map((r) => {
                  const active = r.idol_username.toLowerCase() === cleanVal;
                  return (
                    <button
                      key={`live-${r.idol_username}`}
                      type="button"
                      onClick={() => {
                        onChange(r.idol_username);
                        setOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 hover:bg-emerald-50/50 cursor-pointer ${
                        active ? "bg-rose-50 font-extrabold text-rose-700" : "text-slate-800"
                      }`}
                    >
                      <div className="min-w-0 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                        <span className="font-bold truncate">@{r.idol_username}</span>
                      </div>
                      <div className="shrink-0 text-right font-mono text-[10.5px]">
                        {Boolean(r.viewer_count && r.viewer_count > 0) && (
                          <span className="font-extrabold text-emerald-600 mr-1">
                            👥 {formatNumber(r.viewer_count)} ·
                          </span>
                        )}
                        <span className="font-bold text-amber-600">{formatNumber(r.total_coins)} xu</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {otherRooms.length > 0 && (
              <div>
                <div className="px-3.5 py-1.5 bg-slate-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                  Phòng đã thu thập ({otherRooms.length})
                </div>
                {otherRooms.map((r) => {
                  const active = r.idol_username.toLowerCase() === cleanVal;
                  return (
                    <button
                      key={`room-${r.idol_username}`}
                      type="button"
                      onClick={() => {
                        onChange(r.idol_username);
                        setOpen(false);
                      }}
                      className={`w-full px-3.5 py-2 text-left flex items-center justify-between gap-2 hover:bg-sky-50/50 cursor-pointer ${
                        active ? "bg-rose-50 font-extrabold text-rose-700" : "text-slate-800"
                      }`}
                    >
                      <span className="font-semibold truncate">@{r.idol_username}</span>
                      <div className="shrink-0 text-right font-mono text-[10.5px]">
                        {r.total_coins > 0 ? (
                          <span className="font-bold text-amber-600">{formatNumber(r.total_coins)} xu</span>
                        ) : (
                          <span className="text-slate-400">0 xu</span>
                        )}
                        <span className="text-slate-400"> · {r.unique_gifters || r.user_count} khách</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {filtered.length === 0 && query.trim() && (
              <button
                type="button"
                onClick={() => {
                  onChange(query.replace(/^@+/, "").trim());
                  setOpen(false);
                }}
                className="w-full px-3.5 py-3 text-left text-sky-700 font-bold hover:bg-sky-50 cursor-pointer"
              >
                🔍 Lọc theo tên phòng: @{query.replace(/^@+/, "").trim()}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
