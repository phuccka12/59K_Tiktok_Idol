"use client";

import { useState } from "react";
import type { GiftBreakdownItem } from "@/lib/types";

export const QUICK_COUNTRY_CHIPS = [
  { value: "", label: "🌍 Tất cả" },
  { value: "WESTERN", label: "🇺🇸🇪🇺 Mỹ/Âu" },
  { value: "EAST_ASIA", label: "🇯🇵🇰🇷 Đông Á" },
  { value: "SEA", label: "🇹🇭🇮🇩 ĐNA" },
  { value: "MIDDLE_EAST", label: "🇸🇦 Trung Đông" },
  { value: "LATAM", label: "🇧🇷 LatAm" },
  { value: "RU_CIS", label: "🇷🇺 Nga" },
];

export function CountryQuickChips({
  value,
  onChange,
}: {
  value: string;
  onChange: (val: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {QUICK_COUNTRY_CHIPS.map((chip) => {
        const active = value === chip.value;
        return (
          <button
            key={chip.value || "all"}
            type="button"
            onClick={() => onChange(chip.value)}
            className={`px-2.5 py-1 rounded-full text-[11.5px] font-semibold border transition cursor-pointer ${
              active
                ? "bg-sky-600 text-white border-sky-600 shadow-sm"
                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900"
            }`}
          >
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}

export function UserAvatar({
  username,
  avatarUrl,
  size = "md",
}: {
  username: string;
  avatarUrl?: string;
  size?: "sm" | "md" | "lg";
}) {
  const [broken, setBroken] = useState(false);
  const dim =
    size === "sm"
      ? "w-6 h-6 text-[10px]"
      : size === "lg"
        ? "w-12 h-12 text-base"
        : "w-9 h-9 text-xs";
  const initial = (username || "?").replace(/^@/, "").slice(0, 1).toUpperCase();

  if (avatarUrl && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={username}
        onError={() => setBroken(true)}
        className={`${dim} rounded-full object-cover shrink-0 border border-slate-200 bg-slate-100`}
      />
    );
  }
  return (
    <div
      className={`${dim} rounded-full shrink-0 flex items-center justify-center font-bold text-white bg-gradient-to-br from-[#fe2c55] to-sky-500 shadow-sm`}
    >
      {initial}
    </div>
  );
}

export function LevelBadge({ level }: { level: number | null | undefined }) {
  if (level == null) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-500 border border-slate-200">
        Lv.?
      </span>
    );
  }
  let cls = "bg-slate-100 text-slate-700 border-slate-200";
  if (level >= 35) cls = "bg-amber-100 text-amber-800 border-amber-300";
  else if (level >= 28) cls = "bg-purple-100 text-purple-800 border-purple-200";
  else if (level >= 21) cls = "bg-sky-100 text-sky-800 border-sky-200";
  return (
    <span className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-bold border font-mono ${cls}`}>
      Lv.{level}
    </span>
  );
}

export function CountryBadge({ country }: { country?: string }) {
  if (!country) return null;
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10.5px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
      {country}
    </span>
  );
}

export function GenderBadge({ gender }: { gender?: string }) {
  if (!gender || gender === "unknown") return null;
  if (gender === "male") {
    return (
      <span
        title="Dự đoán giới tính: Nam"
        className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10.5px] font-bold bg-sky-50 text-sky-700 border border-sky-200"
      >
        ♂ Nam
      </span>
    );
  }
  if (gender === "female") {
    return (
      <span
        title="Dự đoán giới tính: Nữ"
        className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[10.5px] font-bold bg-rose-50 text-rose-700 border border-rose-200"
      >
        ♀ Nữ
      </span>
    );
  }
  return null;
}

export function GiftChips({
  summary,
  breakdown,
}: {
  summary?: string;
  breakdown?: GiftBreakdownItem[];
}) {
  if (breakdown && breakdown.length > 0) {
    return (
      <div className="flex flex-wrap gap-1">
        {breakdown.slice(0, 4).map((b, idx) => {
          const qty = b.total_qty ?? b.qty ?? 0;
          const coins = b.total_coins ?? b.coins ?? 0;
          const icon = b.gift_icon_url || b.icon_url;
          return (
            <span
              key={idx}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
                coins >= 500
                  ? "bg-amber-50 border-amber-300 text-amber-800 font-semibold"
                  : "bg-slate-50 border-slate-200 text-slate-700"
              }`}
            >
              {icon ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={icon} alt="" className="w-3.5 h-3.5 object-contain" />
              ) : (
                <span>🎁</span>
              )}
              <span>{b.gift_name}</span>
              {qty > 0 && <span className="text-sky-600 font-mono font-bold">×{qty}</span>}
            </span>
          );
        })}
      </div>
    );
  }
  if (!summary) return <span className="text-slate-400 text-xs">-</span>;
  return <span className="text-xs text-slate-600">{summary}</span>;
}

export function IdolPills({
  idols,
  activeIdol,
  onSelectIdol,
}: {
  idols?: string;
  activeIdol?: string;
  onSelectIdol?: (idol: string) => void;
}) {
  if (!idols) return <span className="text-slate-400 text-xs">-</span>;
  const list = idols
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const cleanActive = (activeIdol || "").replace(/^@+/, "").trim().toLowerCase();

  return (
    <div className="flex flex-wrap gap-1" onClick={(e) => onSelectIdol && e.stopPropagation()}>
      {list.slice(0, 3).map((idol) => {
        const clean = idol.replace(/^@+/, "").trim();
        const isSelected = Boolean(cleanActive && clean.toLowerCase() === cleanActive);
        if (onSelectIdol) {
          return (
            <button
              key={clean}
              type="button"
              onClick={() => onSelectIdol(isSelected ? "" : clean)}
              title={isSelected ? `Bỏ lọc phòng @${clean}` : `Bấm để lọc riêng khách của phòng @${clean}`}
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] border font-semibold transition cursor-pointer ${
                isSelected
                  ? "bg-rose-100 text-rose-700 border-rose-300 shadow-xs"
                  : "bg-slate-100 hover:bg-sky-100 text-slate-700 hover:text-sky-800 border-slate-200 hover:border-sky-300"
              }`}
            >
              @{clean}
            </button>
          );
        }
        return (
          <span
            key={clean}
            className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] bg-slate-100 text-slate-700 border border-slate-200 font-medium"
          >
            @{clean}
          </span>
        );
      })}
      {list.length > 3 && (
        <span className="text-[11px] text-slate-500 font-semibold">+{list.length - 3}</span>
      )}
    </div>
  );
}
