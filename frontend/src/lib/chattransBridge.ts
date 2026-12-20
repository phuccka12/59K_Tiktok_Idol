import { apiFetch } from "./api";
import type { GifterDetail, WhaleAiInsight } from "./types";

export interface WhaleBridgePayload {
  uid: string;
  u: string;
  n: string;
  lv: number | null;
  coins: number;
  gift: string;
  idols: string;
  cc: string;
  gender?: string;
  bio: string;
  note: string;
  aiInsight?: WhaleAiInsight | null;
  ts: number;
}

function encodeBase64UrlUtf8(obj: unknown): string {
  const json = JSON.stringify(obj);
  const bytes = new TextEncoder().encode(json);
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function launchVipOutreach(
  whale: Omit<WhaleBridgePayload, "ts">,
  opts?: {
    greetingText?: string;
    onNotify?: (msg: string) => void;
    onMarked?: () => void;
  }
): Promise<void> {
  const cleanUser = (whale.u || "").replace(/^@/, "").trim();
  if (!cleanUser) return;

  const payload: WhaleBridgePayload = {
    ...whale,
    u: cleanUser,
    bio: (whale.bio || "").slice(0, 160),
    note: (whale.note || "").slice(0, 160),
    ts: Date.now(),
  };

  // 1. Copy optional fallback greeting to clipboard
  if (opts?.greetingText) {
    try {
      await navigator.clipboard.writeText(opts.greetingText);
    } catch {
      // ignore
    }
  }

  // 2. Broadcast to ChatTrans AI v3.0 content script if active on this Studio tab
  try {
    window.postMessage(
      {
        source: "OLYMPIC_TIKTOK_STUDIO",
        type: "SYNC_VIP_WHALE",
        payload,
      },
      "*"
    );
  } catch {
    // ignore
  }

  // 3. Open TikTok profile carrying #ct_vip=<base64url> so ChatTrans AI opens VIP HUD + 3 VIP Icebreakers!
  const encoded = encodeBase64UrlUtf8(payload);
  const url = `https://www.tiktok.com/@${encodeURIComponent(cleanUser)}#ct_vip=${encoded}`;
  window.open(url, "_blank", "noopener");

  // 4. Mark contacted in TikTok Studio CRM automatically
  if (whale.uid) {
    try {
      await apiFetch(`/api/users/${encodeURIComponent(whale.uid)}`, {
        method: "PATCH",
        body: JSON.stringify({
          contacted: true,
          username: cleanUser,
          nickname: whale.n,
          profile_url: `https://www.tiktok.com/@${cleanUser}`,
        }),
      });
      window.dispatchEvent(new CustomEvent("tt-studio-crm-updated"));
      opts?.onMarked?.();
    } catch {
      // ignore
    }
  }

  opts?.onNotify?.(
    `⚡ Đã chuyển hồ sơ VIP @${cleanUser} sang ChatTrans AI & đánh dấu Đã nhắn!`
  );
}

export function installChatTransStudioListener(onSynced?: () => void): () => void {
  const handler = async (ev: MessageEvent) => {
    const data = ev.data;
    if (!data || data.source !== "CHATTRANS_EXTENSION") {
      return;
    }
    if (data.type === "INGEST_RADAR_ROOMS") {
      const rooms = Array.isArray(data.rooms) ? data.rooms : [];
      const rawText = typeof data.rawText === "string" ? data.rawText : "";
      if (!rooms.length && !rawText) return;
      try {
        await apiFetch("/api/radar/ingest", {
          method: "POST",
          body: JSON.stringify({ rooms, raw_text: rawText, probe_now: true }),
        });
        window.dispatchEvent(new CustomEvent("tt-studio-radar-updated"));
      } catch {
        // ignore
      }
      return;
    }
    if (data.type === "SYNC_INBOX_REPORT") {
      const requestId = data.requestId;
      const items = Array.isArray(data.items) ? data.items : [];
      const ownIdols = typeof data.ownIdols === "string" ? data.ownIdols : "";
      const syncCrm = data.syncCrm !== false;
      try {
        const res = await apiFetch<Record<string, unknown>>("/api/inbox-report/sync", {
          method: "POST",
          body: JSON.stringify({ items, own_idols: ownIdols, sync_crm: syncCrm }),
        });
        window.dispatchEvent(new CustomEvent("tt-studio-inbox-report-updated"));
        window.dispatchEvent(new CustomEvent("tt-studio-crm-updated"));
        window.postMessage(
          {
            source: "OLYMPIC_TIKTOK_STUDIO",
            type: "SYNC_INBOX_REPORT_RESULT",
            requestId,
            result: res,
          },
          "*"
        );
      } catch (err) {
        window.postMessage(
          {
            source: "OLYMPIC_TIKTOK_STUDIO",
            type: "SYNC_INBOX_REPORT_RESULT",
            requestId,
            result: { ok: false, error: err instanceof Error ? err.message : "Sync failed" },
          },
          "*"
        );
      }
      return;
    }
    if (data.type === "UPDATE_INBOX_REPORT_ITEM") {
      const p = data.payload || {};
      const userKey = String(p.user_key || "").trim();
      if (!userKey) return;
      try {
        const body: Record<string, unknown> = {};
        if (typeof p.stage === "string") body.stage = p.stage;
        if (typeof p.note === "string") body.note = p.note;
        if (typeof p.manual_entered_live === "number") body.manual_entered_live = p.manual_entered_live;
        if (typeof p.manual_coins === "number") body.manual_coins = p.manual_coins;
        await apiFetch(`/api/inbox-report/${encodeURIComponent(userKey)}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        window.dispatchEvent(new CustomEvent("tt-studio-inbox-report-updated"));
        window.dispatchEvent(new CustomEvent("tt-studio-crm-updated"));
      } catch {
        // ignore
      }
      return;
    }
    if (data.type === "CLEAR_INBOX_REPORT") {
      try {
        await apiFetch("/api/inbox-report", { method: "DELETE" });
        window.dispatchEvent(new CustomEvent("tt-studio-inbox-report-updated"));
      } catch {
        // ignore
      }
      return;
    }
    if (data.type !== "APPLY_CRM_UPDATE") {
      return;
    }
    const p = data.payload || {};
    const uid = String(p.uid || "").trim();
    if (!uid) return;
    try {
      const body: Record<string, unknown> = {};
      if (typeof p.contacted === "boolean") body.contacted = p.contacted;
      if (typeof p.note === "string") body.note = p.note;
      if (p.username) body.username = String(p.username).replace(/^@/, "");
      await apiFetch(`/api/users/${encodeURIComponent(uid)}`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });
      window.dispatchEvent(new CustomEvent("tt-studio-crm-updated"));
      onSynced?.();
    } catch {
      // ignore
    }
  };
  window.addEventListener("message", handler);
  return () => window.removeEventListener("message", handler);
}

export async function analyzeWhaleProfile(detail: GifterDetail): Promise<WhaleAiInsight> {
  // 1. Try ChatTrans AI Extension Bridge first (uses user's configured xKiro / Gemini brain with 0 duplicate key config!)
  const extInsight = await new Promise<WhaleAiInsight | null>((resolve) => {
    if (typeof window === "undefined") {
      resolve(null);
      return;
    }
    const requestId = `whale_${detail.user_id}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    let settled = false;
    let acked = false;

    const cleanup = () => {
      window.removeEventListener("message", onMsg);
      clearTimeout(ackTimer);
      clearTimeout(hardTimer);
    };

    const finish = (val: WhaleAiInsight | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(val);
    };

    const onMsg = (ev: MessageEvent) => {
      const d = ev.data;
      if (!d || d.source !== "CHATTRANS_EXTENSION" || d.requestId !== requestId) return;
      if (d.type === "ANALYZE_WHALE_PROFILE_ACK") {
        acked = true;
        clearTimeout(ackTimer);
      } else if (d.type === "WHALE_PROFILE_RESULT") {
        if (d.result?.ok && d.result?.insight) {
          finish(d.result.insight as WhaleAiInsight);
        } else {
          finish(null);
        }
      }
    };

    window.addEventListener("message", onMsg);

    // If extension content script isn't active on this browser/device, fallback to backend in 450ms
    const ackTimer = setTimeout(() => {
      if (!acked) finish(null);
    }, 450);

    // If extension ACKed, give LLM up to 16s to finish reasoning
    const hardTimer = setTimeout(() => {
      finish(null);
    }, 16000);

    try {
      window.postMessage(
        {
          source: "OLYMPIC_TIKTOK_STUDIO",
          type: "ANALYZE_WHALE_PROFILE",
          requestId,
          detail,
        },
        "*"
      );
    } catch {
      finish(null);
    }
  });

  if (extInsight) {
    // Persist extension-generated AI insight to SQLite so reopening or teammates viewing see it in 0ms!
    try {
      const savedRes = await apiFetch<{ ok: boolean; insight: WhaleAiInsight }>(
        `/api/gifters/${encodeURIComponent(detail.user_id)}/ai-insight`,
        {
          method: "POST",
          body: JSON.stringify(extInsight),
        }
      );
      return savedRes?.insight || extInsight;
    } catch {
      return extInsight;
    }
  }

  // 2. Fallback to Backend AI / Smart Behavioral Whale Analyzer
  const backendRes = await apiFetch<{ ok: boolean; insight: WhaleAiInsight }>(
    `/api/gifters/${encodeURIComponent(detail.user_id)}/ai-profile`,
    {
      method: "POST",
    }
  );
  return backendRes.insight;
}
