export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let data: unknown = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { detail: text };
    }
  }
  if (!res.ok) {
    const msg =
      typeof data === "object" && data !== null && "detail" in data
        ? String((data as { detail?: string }).detail || "Có lỗi xảy ra")
        : `HTTP ${res.status}`;
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export const COUNTRY_FILTER_OPTIONS = [
  { value: "", label: "🌍 Tất cả quốc gia" },
  { value: "WESTERN", label: "🇺🇸🇪🇺 Cụm Mỹ / Châu Âu" },
  { value: "EAST_ASIA", label: "🇯🇵🇰🇷 Đông Á (Nhật/Hàn/Trung)" },
  { value: "SEA", label: "🇹🇭🇮🇩 Đông Nam Á (trừ VN)" },
  { value: "MIDDLE_EAST", label: "🇸🇦🇦🇪 Trung Đông / Ả Rập" },
  { value: "LATAM", label: "🇧🇷🇲🇽 Mỹ Latin / TBN" },
  { value: "RU_CIS", label: "🇷🇺🇺🇦 Nga / Đông Âu" },
  { value: "US", label: "🇺🇸 Mỹ (US)" },
  { value: "EU", label: "🇪🇺 Châu Âu (EU)" },
  { value: "JP", label: "🇯🇵 Nhật Bản (JP)" },
  { value: "KR", label: "🇰🇷 Hàn Quốc (KR)" },
  { value: "CN/TW", label: "🇨🇳🇹🇼 Trung / Đài (CN/TW)" },
  { value: "TH", label: "🇹🇭 Thái Lan (TH)" },
  { value: "ID", label: "🇮🇩 Indonesia (ID)" },
  { value: "MY", label: "🇲🇾 Malaysia (MY)" },
  { value: "ME/AR", label: "🇦🇪 Ả Rập (ME/AR)" },
  { value: "RU/UA", label: "🇷🇺 Nga/Ukraine (RU/UA)" },
];

export function formatNumber(n: number | null | undefined): string {
  if (n == null || Number.isNaN(Number(n))) return "-";
  return Number(n).toLocaleString("en-US");
}

export const GENDER_FILTER_OPTIONS = [
  { value: "all", label: "👥 Giới tính: Tất cả" },
  { value: "male", label: "♂ Chỉ Nam" },
  { value: "not_female", label: "♂ Loại Nữ (Nam + Chưa rõ)" },
  { value: "female", label: "♀ Chỉ Nữ" },
];

let sharedAudioCtx: AudioContext | null = null;

export function playWhaleChime(coins: number): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx || sharedAudioCtx.state === "closed") {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    const notes =
      coins >= 2000 ? [587.33, 880, 1174.66, 1567.98] : [659.25, 987.77, 1318.51];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.085);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + i * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.085 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.085);
      osc.stop(ctx.currentTime + i * 0.085 + 0.36);
    });
  } catch {
    // ignore audio block
  }
}
