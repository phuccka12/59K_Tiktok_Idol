"use client";

import { useState } from "react";
import { Calendar, Clock, X } from "lucide-react";

export interface DateRangeBarProps {
  period: string;
  dateFrom: string;
  dateTo: string;
  onChange: (next: { period: string; dateFrom: string; dateTo: string }) => void;
  defaultPeriod?: string;
}

const PRESETS: Array<{ value: string; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "15m", label: "⚡ 15 phút" },
  { value: "30m", label: "30 phút" },
  { value: "1h", label: "1 giờ" },
  { value: "6h", label: "6 giờ" },
  { value: "today", label: "Hôm nay" },
  { value: "yesterday", label: "Hôm qua" },
  { value: "week", label: "7 ngày" },
  { value: "month", label: "30 ngày" },
];

function convertInputValue(val: string, withTime: boolean, isEnd: boolean): string {
  if (!val) return "";
  if (withTime) {
    if (val.length === 10) return `${val}T${isEnd ? "23:59" : "00:00"}`;
    return val.slice(0, 16);
  }
  return val.slice(0, 10);
}

export function DateRangeBar({
  period,
  dateFrom,
  dateTo,
  onChange,
  defaultPeriod = "all",
}: DateRangeBarProps) {
  const [withTime, setWithTime] = useState(
    () => dateFrom.includes("T") || dateTo.includes("T")
  );

  const hasCustom = Boolean(dateFrom || dateTo);

  function selectPreset(val: string) {
    onChange({ period: val, dateFrom: "", dateTo: "" });
  }

  function handleDateFrom(val: string) {
    onChange({ period: "custom", dateFrom: val, dateTo });
  }

  function handleDateTo(val: string) {
    onChange({ period: "custom", dateFrom, dateTo: val });
  }

  function toggleTimePrecision() {
    const nextWithTime = !withTime;
    setWithTime(nextWithTime);
    if (dateFrom || dateTo) {
      onChange({
        period: "custom",
        dateFrom: convertInputValue(dateFrom, nextWithTime, false),
        dateTo: convertInputValue(dateTo, nextWithTime, true),
      });
    }
  }

  function clearCustom() {
    onChange({ period: defaultPeriod, dateFrom: "", dateTo: "" });
  }

  const inputType = withTime ? "datetime-local" : "date";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50/80 border border-slate-200/80">
      {/* Quick Time Presets */}
      <div className="flex flex-wrap items-center gap-1">
        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 mr-1">
          <Calendar className="w-3.5 h-3.5 text-sky-600" /> Mốc thời gian:
        </span>
        {PRESETS.map((p) => {
          const active = !hasCustom && period === p.value;
          return (
            <button
              key={p.value}
              type="button"
              onClick={() => selectPreset(p.value)}
              className={`px-2.5 py-1 rounded-lg text-[11.5px] font-bold transition cursor-pointer ${
                active
                  ? "bg-sky-600 text-white shadow-xs"
                  : "bg-white text-slate-600 border border-slate-200 hover:bg-sky-50 hover:text-sky-700 hover:border-sky-200"
              }`}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      {/* Custom From -> To Picker */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold text-slate-500">Từ</span>
        <input
          type={inputType}
          value={convertInputValue(dateFrom, withTime, false)}
          onChange={(e) => handleDateFrom(e.target.value)}
          className={`rounded-lg border px-2 py-1 text-[11.5px] font-medium outline-none transition ${
            hasCustom
              ? "border-sky-400 bg-sky-50/60 text-sky-900"
              : "border-slate-300 bg-white text-slate-800 focus:border-sky-500"
          }`}
          title="Chọn ngày/giờ bắt đầu"
        />
        <span className="text-[11px] font-semibold text-slate-500">đến</span>
        <input
          type={inputType}
          value={convertInputValue(dateTo, withTime, true)}
          onChange={(e) => handleDateTo(e.target.value)}
          className={`rounded-lg border px-2 py-1 text-[11.5px] font-medium outline-none transition ${
            hasCustom
              ? "border-sky-400 bg-sky-50/60 text-sky-900"
              : "border-slate-300 bg-white text-slate-800 focus:border-sky-500"
          }`}
          title="Chọn ngày/giờ kết thúc"
        />
        <button
          type="button"
          onClick={toggleTimePrecision}
          title={withTime ? "Đang chọn theo Ngày + Giờ (bấm để chỉ chọn Ngày)" : "Bấm để lọc chi tiết theo Giờ:Phút"}
          className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
            withTime
              ? "bg-indigo-50 border-indigo-300 text-indigo-700"
              : "bg-white border-slate-200 text-slate-600 hover:bg-slate-100"
          }`}
        >
          <Clock className="w-3 h-3" />
          {withTime ? "Có giờ" : "Giờ"}
        </button>
        {hasCustom && (
          <button
            type="button"
            onClick={clearCustom}
            title="Xóa khoảng ngày tùy chọn"
            className="inline-flex items-center gap-0.5 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[11px] font-bold cursor-pointer"
          >
            <X className="w-3 h-3" /> Xóa
          </button>
        )}
      </div>
    </div>
  );
}
