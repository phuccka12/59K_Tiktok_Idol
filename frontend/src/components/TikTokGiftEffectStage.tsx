"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import { Search, Sparkles, Volume2, VolumeX, X, Zap } from "lucide-react";
import { apiFetch, formatNumber } from "@/lib/api";
import type { CatalogAnimatedGift, GiftEffectMeta, RecentGift } from "@/lib/types";
import { UserAvatar } from "@/components/Badges";

export interface GiftEffectStageHandle {
  enqueueLiveGift: (gift: RecentGift, isStreakOnly?: boolean) => void;
  playShowcaseGift: (item: {
    gift_id: number;
    name: string;
    coins: number;
    effect_id: number;
    icon_url?: string;
  }) => void;
}

interface Queued3DEffect {
  qid: string;
  gift: RecentGift;
  meta: GiftEffectMeta;
  isDemo?: boolean;
}

interface ComboTrayItem {
  key: string;
  gift: RecentGift;
  updatedAt: number;
  bumpSeq: number;
}

export interface GiftFxSettings {
  enabled3d: boolean;
  sound3d: boolean;
  comboTray: boolean;
  minCoins3d: number;
  minCoinsCombo: number;
}

const DEFAULT_FX_SETTINGS: GiftFxSettings = {
  enabled3d: true,
  sound3d: true,
  comboTray: true,
  minCoins3d: 1000,
  minCoinsCombo: 30,
};

const QUICK_SHOWCASE_PRESETS: CatalogAnimatedGift[] = [
  {
    gift_id: 6369,
    name: "Lion (Sư Tử)",
    coins: 29999,
    effect_id: 6585,
    icon_url:
      "https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/4fb89af2082a290b37d704e20f4fe729~tplv-obj.webp",
  },
  {
    gift_id: 9072,
    name: "TikTok Universe",
    coins: 44999,
    effect_id: 7306,
    icon_url:
      "https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/8f471afbcebfda3841a6cc515e381f58~tplv-obj.webp",
  },
  {
    gift_id: 9427,
    name: "Pegasus (Ngựa Thần)",
    coins: 42999,
    effect_id: 8883,
    icon_url: "",
  },
  {
    gift_id: 7823,
    name: "Leon and Lion",
    coins: 34000,
    effect_id: 7575,
    icon_url: "",
  },
  {
    gift_id: 16284,
    name: "Zeus",
    coins: 34000,
    effect_id: 6401,
    icon_url: "",
  },
  {
    gift_id: 8391,
    name: "Sam the Whale",
    coins: 30000,
    effect_id: 6423,
    icon_url: "",
  },
  {
    gift_id: 7610,
    name: "Dragon Flame (Rồng Lửa)",
    coins: 26999,
    effect_id: 23504,
    icon_url: "",
  },
  {
    gift_id: 7319,
    name: "Phoenix (Phượng Hoàng)",
    coins: 25999,
    effect_id: 23513,
    icon_url: "",
  },
  {
    gift_id: 6089,
    name: "Sports Car (Siêu Xe)",
    coins: 7000,
    effect_id: 365,
    icon_url:
      "https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/e7ce188f898714bf1724fca93266d092~tplv-obj.webp",
  },
  {
    gift_id: 11046,
    name: "Galaxy (Dải Ngân Hà)",
    coins: 1000,
    effect_id: 9468,
    icon_url:
      "https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/resource/79a02148079527079f7599150da9fd28.png~tplv-obj.webp",
  },
  {
    gift_id: 7168,
    name: "Money Gun (Súng Tiền)",
    coins: 500,
    effect_id: 7839,
    icon_url:
      "https://p16-webcast.tiktokcdn.com/img/maliva/webcast-va/e0589e95a2b41970f0f30f6202f5fce6~tplv-obj.webp",
  },
];

const VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
attribute vec2 a_uv;
varying vec2 v_screenUV;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  v_screenUV = a_uv;
}
`;

const FRAGMENT_SHADER_SRC = `
precision mediump float;
uniform sampler2D u_tex;
uniform vec4 u_rgbRect;
uniform vec4 u_alphaRect;
uniform float u_aspectRatio; // (canvasW / canvasH) / (videoFrameW / videoFrameH)
uniform float u_zoom;        // >1.0 zooms subject slightly so full-screen feels massive
uniform float u_fullscreen;  // 1.0 = widescreen full-bleed cinema mode, 0.0 = compact mode
varying vec2 v_screenUV;

vec4 sampleAlphaVideo(vec2 q) {
  vec2 clamped = clamp(q, vec2(0.002), vec2(0.998));
  vec2 rgbUV = u_rgbRect.xy + clamped * u_rgbRect.zw;
  vec2 aUV = u_alphaRect.xy + clamped * u_alphaRect.zw;
  vec3 rgb = texture2D(u_tex, rgbUV).rgb;
  float a = texture2D(u_tex, aUV).r;
  return vec4(rgb * a, a);
}

void main() {
  if (u_fullscreen < 0.5) {
    // Compact / Medium mode: direct 1:1 frame with soft outer feather
    vec4 col = sampleAlphaVideo(v_screenUV);
    float fx = smoothstep(0.0, 0.06, v_screenUV.x) * smoothstep(1.0, 0.94, v_screenUV.x);
    float fy = smoothstep(0.0, 0.05, v_screenUV.y) * smoothstep(1.0, 0.95, v_screenUV.y);
    gl_FragColor = col * (fx * fy);
    return;
  }

  // Full-Screen Widescreen Cinema Mode (100vw x 100vh):
  // 1. Hero 1:1 subject in center (unstretched, zoomed to fill full screen height majestically)
  float heroHalfW = 0.5 / max(u_aspectRatio, 0.01) * u_zoom;
  float heroX = (v_screenUV.x - 0.5) / (heroHalfW * 2.0) + 0.5;
  float heroY = (v_screenUV.y - 0.5) / u_zoom + 0.5;

  vec4 heroCol = vec4(0.0);
  float heroBlend = 0.0;
  if (heroX >= 0.0 && heroX <= 1.0 && heroY >= 0.0 && heroY <= 1.0) {
    heroCol = sampleAlphaVideo(vec2(heroX, heroY));
    // Soft seamless feather on left/right seams when widescreen is wider than 9:16
    float seamW = u_aspectRatio > 1.08 ? 0.14 : 0.03;
    float fx = smoothstep(0.0, seamW, heroX) * smoothstep(1.0, 1.0 - seamW, heroX);
    float fy = smoothstep(0.0, 0.04, heroY) * smoothstep(1.0, 0.96, heroY);
    heroBlend = fx * fy;
  }

  // 2. Seamless Full-Screen Atmospheric Wing Extension (eliminates sharp 9:16 box borders!)
  // Samples the outer scene atmosphere with 3-tap soft blur so forest/cosmos/ocean scenes
  // fill 100vw x 100vh edge-to-edge while transparent cutout gifts stay 100% transparent!
  float wingSampleX = heroX < 0.5
    ? mix(0.03, 0.16, clamp(v_screenUV.x / max(0.5 - heroHalfW + 0.08, 0.05), 0.0, 1.0))
    : mix(0.84, 0.97, clamp((v_screenUV.x - (0.5 + heroHalfW - 0.08)) / max(0.5 - heroHalfW + 0.08, 0.05), 0.0, 1.0));
  float wingY = clamp(heroY, 0.03, 0.97);

  vec4 amb = (
    sampleAlphaVideo(vec2(wingSampleX, clamp(wingY - 0.035, 0.02, 0.98))) +
    sampleAlphaVideo(vec2(wingSampleX, wingY)) * 1.5 +
    sampleAlphaVideo(vec2(wingSampleX, clamp(wingY + 0.035, 0.02, 0.98)))
  ) / 3.5;

  // Vignette outer monitor corners gently
  float screenVigX = smoothstep(0.0, 0.08, v_screenUV.x) * smoothstep(1.0, 0.92, v_screenUV.x);
  float screenVigY = smoothstep(0.0, 0.06, v_screenUV.y) * smoothstep(1.0, 0.94, v_screenUV.y);
  amb *= 0.88 * screenVigX * screenVigY;

  gl_FragColor = mix(amb, heroCol, heroBlend);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

export function loadGiftFxSettings(): GiftFxSettings {
  if (typeof window === "undefined") return DEFAULT_FX_SETTINGS;
  try {
    const raw = window.localStorage.getItem("tt_studio_gift_fx_v2");
    if (!raw) return DEFAULT_FX_SETTINGS;
    return { ...DEFAULT_FX_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_FX_SETTINGS;
  }
}

export function saveGiftFxSettings(next: GiftFxSettings): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem("tt_studio_gift_fx_v2", JSON.stringify(next));
  } catch {
    // ignore
  }
}

export const TikTokGiftEffectStage = forwardRef<
  GiftEffectStageHandle,
  {
    fxSettings: GiftFxSettings;
    onSelectGifter: (userId: string) => void;
    onQuickVipOutreach: (gift: RecentGift) => void;
    onNotify: (msg: string) => void;
  }
>(function TikTokGiftEffectStage(
  { fxSettings, onSelectGifter, onQuickVipOutreach, onNotify },
  ref
) {
  const [activeEffect, setActiveEffect] = useState<Queued3DEffect | null>(null);
  const [loadingLabel, setLoadingLabel] = useState<string>("");
  const [comboTrays, setComboTrays] = useState<ComboTrayItem[]>([]);

  const fxRef = useRef(fxSettings);
  useEffect(() => {
    fxRef.current = fxSettings;
  }, [fxSettings]);

  const queueRef = useRef<Queued3DEffect[]>([]);
  const playingRef = useRef<boolean>(false);
  const metaCacheRef = useRef<Map<string, GiftEffectMeta | null>>(new Map());
  const seen3dKeyRef = useRef<Set<string>>(new Set());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const glCtxRef = useRef<{
    gl: WebGLRenderingContext;
    prog: WebGLProgram;
    tex: WebGLTexture;
    uRgbRect: WebGLUniformLocation | null;
    uAlphaRect: WebGLUniformLocation | null;
    uAspectRatio: WebGLUniformLocation | null;
    uZoom: WebGLUniformLocation | null;
    uFullscreen: WebGLUniformLocation | null;
  } | null>(null);
  const rafIdRef = useRef<number>(0);
  const vfcIdRef = useRef<number>(0);

  // Clean expired combo trays every 900ms ONLY when trays are non-empty (0% idle CPU!)
  useEffect(() => {
    if (comboTrays.length === 0) return;
    const t = window.setInterval(() => {
      const now = Date.now();
      setComboTrays((prev) => prev.filter((item) => now - item.updatedAt < 3400));
    }, 900);
    return () => window.clearInterval(t);
  }, [comboTrays.length]);

  const upsertComboTray = useCallback((gift: RecentGift) => {
    const key =
      gift.streak_id ||
      `${(gift.idol_username || "").toLowerCase()}:${gift.user_id}:${gift.gift_id || gift.gift_name}`;
    const now = Date.now();
    setComboTrays((prev) => {
      const idx = prev.findIndex((x) => x.key === key);
      if (idx >= 0) {
        const cur = prev[idx];
        const mergedRepeat = Math.max(gift.repeat_count || 1, cur.gift.repeat_count || 1);
        const updated: ComboTrayItem = {
          key,
          gift: {
            ...cur.gift,
            ...gift,
            repeat_count: mergedRepeat,
            total_coins: Math.max(gift.total_coins || 0, mergedRepeat * (gift.unit_coins || cur.gift.unit_coins || 1)),
          },
          updatedAt: now,
          bumpSeq: cur.bumpSeq + 1,
        };
        const copy = [...prev];
        copy[idx] = updated;
        return copy;
      }
      const next: ComboTrayItem = {
        key,
        gift,
        updatedAt: now,
        bumpSeq: 1,
      };
      return [...prev.slice(-2), next];
    });
  }, []);

  const ensureWebGL = useCallback(() => {
    if (glCtxRef.current) return glCtxRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const gl = (canvas.getContext("webgl", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
    }) ||
      canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
    if (!gl) return null;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SRC);
    if (!vs || !fs) return null;

    const prog = gl.createProgram();
    if (!prog) return null;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;

    gl.useProgram(prog);

    // Interleaved quad: [x, y, u, v] for 2 triangles covering clip space
    const verts = new Float32Array([
      -1, -1, 0, 1,
       1, -1, 1, 1,
      -1,  1, 0, 0,
      -1,  1, 0, 0,
       1, -1, 1, 1,
       1,  1, 1, 0,
    ]);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);

    const aPos = gl.getAttribLocation(prog, "a_pos");
    const aUv = gl.getAttribLocation(prog, "a_uv");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(aUv);
    gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 16, 8);

    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const ctx = {
      gl,
      prog,
      tex,
      uRgbRect: gl.getUniformLocation(prog, "u_rgbRect"),
      uAlphaRect: gl.getUniformLocation(prog, "u_alphaRect"),
      uAspectRatio: gl.getUniformLocation(prog, "u_aspectRatio"),
      uZoom: gl.getUniformLocation(prog, "u_zoom"),
      uFullscreen: gl.getUniformLocation(prog, "u_fullscreen"),
    };
    glCtxRef.current = ctx;
    return ctx;
  }, []);

  const stopRenderLoop = useCallback(() => {
    if (rafIdRef.current) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = 0;
    }
    const vid = videoRef.current as (HTMLVideoElement & {
      cancelVideoFrameCallback?: (id: number) => void;
    }) | null;
    if (vfcIdRef.current && vid?.cancelVideoFrameCallback) {
      vid.cancelVideoFrameCallback(vfcIdRef.current);
      vfcIdRef.current = 0;
    }
    const ctx = glCtxRef.current;
    if (ctx) {
      ctx.gl.clearColor(0, 0, 0, 0);
      ctx.gl.clear(ctx.gl.COLOR_BUFFER_BIT);
    }
  }, []);

  const playNextInQueue = useCallback(() => {
    stopRenderLoop();
    const next = queueRef.current.shift();
    if (!next) {
      playingRef.current = false;
      setActiveEffect(null);
      return;
    }
    playingRef.current = true;
    setActiveEffect(next);
  }, [stopRenderLoop]);

  const skipCurrentEffect = useCallback(() => {
    const vid = videoRef.current;
    if (vid) {
      vid.pause();
      vid.removeAttribute("src");
      vid.load();
    }
    playNextInQueue();
  }, [playNextInQueue]);

  // Start WebGL video playback whenever activeEffect changes
  useEffect(() => {
    if (!activeEffect) return;
    const vid = videoRef.current as (HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
    }) | null;
    const canvas = canvasRef.current;
    const ctx = ensureWebGL();
    if (!vid || !canvas || !ctx) {
      playNextInQueue();
      return;
    }

    const { meta, gift } = activeEffect;
    const coins = Math.max(Number(gift.total_coins || 0), Number(gift.unit_coins || 0));
    const isBigFullScreen = coins >= 1000;
    const isMegaCinema = coins >= 5000;
    const videoAspect = (meta.w || 720) / (meta.h || 1280);

    let cssW: number;
    let cssH: number;
    if (isBigFullScreen) {
      // FULL SCREEN 100vw x 100vh cho các quà lớn (>= 1.000 xu)
      cssW = window.innerWidth;
      cssH = window.innerHeight;
    } else {
      // Quà nhỏ (< 1.000 xu): chỉ hiện khung mini gọn nhẹ ở góc, không choán màn hình
      cssH = Math.min(Math.round(window.innerHeight * 0.42), 390);
      cssW = Math.round(cssH * videoAspect);
    }

    // Giới hạn độ phân giải nội bộ WebGL tối đa ~1366px để khóa cứng 60fps siêu mượt không lag
    const maxInternalDim = isBigFullScreen ? 1366 : 560;
    const rawDpr = Math.min(window.devicePixelRatio || 1, 1.35);
    const scaleCap = Math.min(rawDpr, maxInternalDim / Math.max(cssW, cssH, 1));
    canvas.width = Math.max(2, Math.round(cssW * scaleCap));
    canvas.height = Math.max(2, Math.round(cssH * scaleCap));
    canvas.style.width = isBigFullScreen ? "100vw" : `${cssW}px`;
    canvas.style.height = isBigFullScreen ? "100vh" : `${cssH}px`;

    const { gl, prog, tex, uRgbRect, uAlphaRect, uAspectRatio, uZoom, uFullscreen } = ctx;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(prog);

    const vw = meta.videoW || 1440;
    const vh = meta.videoH || 1280;
    const [rx, ry, rw, rh] = meta.rgbFrame;
    const [ax, ay, aw, ah] = meta.aFrame;
    const screenAspect = cssW / Math.max(cssH, 1);
    gl.uniform4f(uRgbRect, rx / vw, ry / vh, rw / vw, rh / vh);
    gl.uniform4f(uAlphaRect, ax / vw, ay / vh, aw / vw, ah / vh);
    gl.uniform1f(uAspectRatio, screenAspect / Math.max(videoAspect, 0.05));
    gl.uniform1f(uZoom, isMegaCinema ? 1.18 : 1.06);
    gl.uniform1f(uFullscreen, isBigFullScreen ? 1.0 : 0.0);

    let cancelled = false;

    const drawCurrentFrame = () => {
      if (cancelled || vid.readyState < 2) return;
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, vid);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const scheduleNextFrame = () => {
      if (cancelled || vid.paused || vid.ended) return;
      if (typeof vid.requestVideoFrameCallback === "function") {
        vfcIdRef.current = vid.requestVideoFrameCallback(() => {
          drawCurrentFrame();
          scheduleNextFrame();
        });
      } else {
        rafIdRef.current = window.requestAnimationFrame(() => {
          drawCurrentFrame();
          scheduleNextFrame();
        });
      }
    };

    const safetyTimeout = window.setTimeout(() => {
      if (!cancelled) playNextInQueue();
    }, 18000);

    const onEnded = () => {
      if (!cancelled) playNextInQueue();
    };
    const onError = () => {
      if (!cancelled) playNextInQueue();
    };

    vid.addEventListener("ended", onEnded);
    vid.addEventListener("error", onError);

    vid.muted = !fxRef.current.sound3d;
    vid.volume = 0.72;
    vid.src = meta.video_url;
    vid.currentTime = 0;

    vid
      .play()
      .then(() => {
        if (!cancelled) scheduleNextFrame();
      })
      .catch(() => {
        // Browser autoplay policy fallback: play muted so 3D visual ALWAYS works!
        vid.muted = true;
        vid
          .play()
          .then(() => {
            if (!cancelled) scheduleNextFrame();
          })
          .catch(() => {
            if (!cancelled) playNextInQueue();
          });
      });

    return () => {
      cancelled = true;
      window.clearTimeout(safetyTimeout);
      vid.removeEventListener("ended", onEnded);
      vid.removeEventListener("error", onError);
      stopRenderLoop();
    };
  }, [activeEffect, ensureWebGL, playNextInQueue, stopRenderLoop]);

  const resolveEffectMeta = useCallback(
    async (effectId: number, giftId: number, giftName: string): Promise<GiftEffectMeta | null> => {
      const cacheKey = `${effectId || 0}:${giftId || 0}:${(giftName || "").toLowerCase()}`;
      if (metaCacheRef.current.has(cacheKey)) {
        return metaCacheRef.current.get(cacheKey) || null;
      }
      try {
        const qs = new URLSearchParams({
          effect_id: String(effectId || 0),
          gift_id: String(giftId || 0),
          gift_name: giftName || "",
        });
        const res = await apiFetch<{ ok: boolean; effect: GiftEffectMeta | null }>(
          `/api/gift-effects/resolve?${qs.toString()}`
        );
        const meta = res.ok && res.effect ? res.effect : null;
        metaCacheRef.current.set(cacheKey, meta);
        return meta;
      } catch {
        return null;
      }
    },
    []
  );

  const enqueue3d = useCallback(
    (item: Queued3DEffect, playImmediately = false) => {
      if (playImmediately) {
        queueRef.current.unshift(item);
        if (playingRef.current) {
          skipCurrentEffect();
          return;
        }
      } else {
        // Keep queue max 3 items sorted by highest coins first so zero lag buildup
        queueRef.current.push(item);
        queueRef.current.sort((a, b) => (b.gift.total_coins || 0) - (a.gift.total_coins || 0));
        if (queueRef.current.length > 3) {
          queueRef.current.length = 3;
        }
      }
      if (!playingRef.current) {
        playNextInQueue();
      }
    },
    [playNextInQueue, skipCurrentEffect]
  );

  const enqueueLiveGift = useCallback(
    async (gift: RecentGift, isStreakOnly = false) => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      const cfg = fxRef.current;
      const totalCoins = Number(gift.total_coins || 0);
      const unitCoins = Number(gift.unit_coins || 0);

      // 1. Combo Tray for streaking or medium/small gifts
      if (cfg.comboTray && totalCoins >= cfg.minCoinsCombo && (isStreakOnly || totalCoins < cfg.minCoins3d || !cfg.enabled3d)) {
        upsertComboTray(gift);
      }
      if (isStreakOnly) {
        // If single tap inside a streak is already a massive 3D gift (e.g. Sports Car x2), trigger 3D once per streak!
        if (!cfg.enabled3d || unitCoins < cfg.minCoins3d) return;
        const streak3dKey = gift.streak_id || `${gift.idol_username}:${gift.user_id}:${gift.gift_id}`;
        if (seen3dKeyRef.current.has(streak3dKey)) return;
        seen3dKeyRef.current.add(streak3dKey);
        if (seen3dKeyRef.current.size > 400) {
          seen3dKeyRef.current.clear();
        }
      } else {
        if (!cfg.enabled3d || totalCoins < cfg.minCoins3d) return;
      }

      const meta = await resolveEffectMeta(
        Number(gift.effect_id || 0),
        Number(gift.gift_id || 0),
        gift.gift_name
      );
      if (!meta) {
        if (cfg.comboTray) upsertComboTray(gift);
        return;
      }

      enqueue3d({
        qid: `${gift.user_id}-${gift.gift_id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        gift,
        meta,
        isDemo: false,
      });
    },
    [enqueue3d, resolveEffectMeta, upsertComboTray]
  );

  const playShowcaseGift = useCallback(
    async (item: {
      gift_id: number;
      name: string;
      coins: number;
      effect_id: number;
      icon_url?: string;
    }) => {
      setLoadingLabel(`Đang tải 3D ${item.name}...`);
      const meta = await resolveEffectMeta(item.effect_id, item.gift_id, item.name);
      setLoadingLabel("");
      if (!meta) {
        onNotify(`⚠️ Món quà "${item.name}" chưa có gói video 3D trên CDN TikTok.`);
        return;
      }
      const demoGift: RecentGift = {
        user_id: "demo_whale",
        username: "vip_whale_demo",
        nickname: "Đại Gia Quốc Tế 👑",
        profile_url: "https://www.tiktok.com",
        gifter_level: 45,
        nationality_status: "foreign_confirmed",
        detected_country: "US",
        idol_username: "tiktok_live",
        gift_id: item.gift_id,
        gift_name: item.name,
        gift_icon_url: item.icon_url || "",
        effect_id: item.effect_id,
        repeat_count: 1,
        unit_coins: item.coins,
        total_coins: item.coins,
        est_usd: Number((item.coins * 0.005).toFixed(2)),
        sent_at: new Date().toISOString(),
      };
      enqueue3d(
        {
          qid: `demo-${item.effect_id}-${Date.now()}`,
          gift: demoGift,
          meta,
          isDemo: true,
        },
        true
      );
    },
    [enqueue3d, onNotify, resolveEffectMeta]
  );

  useImperativeHandle(
    ref,
    () => ({
      enqueueLiveGift,
      playShowcaseGift,
    }),
    [enqueueLiveGift, playShowcaseGift]
  );

  return (
    <>
      {/* Hidden hardware-decoded HTML5 video source */}
      <video
        ref={videoRef}
        playsInline
        preload="auto"
        style={{ display: "none" }}
      />

      {/* Loading pill when downloading a new 3D gift zip for the very first time */}
      {loadingLabel && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[75] pointer-events-none px-4 py-1.5 rounded-full bg-slate-900/90 text-amber-300 border border-amber-400/50 text-xs font-extrabold shadow-xl backdrop-blur-sm animate-pulse">
          ✨ {loadingLabel}
        </div>
      )}

      {/* TikTok LIVE Sliding Combo Trays (Bottom-Right, GPU transform) */}
      {comboTrays.length > 0 && (
        <div className="fixed bottom-5 right-4 sm:right-5 z-[65] flex flex-col items-end gap-2 pointer-events-none max-w-[360px]">
          {comboTrays.map((item) => {
            const g = item.gift;
            const isDemoTray = g.user_id === "demo_whale";
            return (
              <div
                key={item.key}
                onClick={() => !isDemoTray && onSelectGifter(g.user_id)}
                className="pointer-events-auto cursor-pointer flex items-center gap-2.5 pl-2 pr-3 py-1.5 rounded-full bg-gradient-to-r from-slate-950/92 via-slate-900/90 to-rose-950/88 border border-amber-400/45 hover:border-amber-300 text-white shadow-2xl backdrop-blur-md transition-transform duration-150 will-change-transform"
              >
                <UserAvatar username={g.username} avatarUrl={g.avatar_url} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 text-[11.5px] font-extrabold truncate">
                    <span className="truncate text-amber-200">@{g.username}</span>
                    {g.gifter_level ? (
                      <span className="px-1.5 py-0.2 rounded-full bg-indigo-500/40 text-[9.5px] text-indigo-100">
                        Lv.{g.gifter_level}
                      </span>
                    ) : null}
                  </div>
                  <div className="text-[10.5px] text-slate-300 truncate">
                    <span className="font-bold text-white">{g.gift_name}</span> ({formatNumber(g.total_coins)} xu) → @{g.idol_username}
                  </div>
                </div>
                {g.gift_icon_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={g.gift_icon_url}
                    alt={g.gift_name}
                    className="w-9 h-9 object-contain drop-shadow-[0_2px_8px_rgba(251,191,36,0.55)] shrink-0"
                  />
                ) : (
                  <span className="text-xl shrink-0">🎁</span>
                )}
                <div
                  key={item.bumpSeq}
                  className="shrink-0 font-black italic tracking-tight text-amber-300 drop-shadow-[0_2px_6px_rgba(245,158,11,0.75)] text-lg leading-none"
                >
                  ×{g.repeat_count}
                </div>
                {!isDemoTray && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onQuickVipOutreach(g);
                    }}
                    title="Nhắn tin ngay qua ChatTrans AI"
                    className="shrink-0 px-2 py-1 rounded-full bg-gradient-to-r from-[#fe2c55] to-purple-600 text-[10.5px] font-extrabold text-white shadow hover:brightness-110 cursor-pointer"
                  >
                    ⚡
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Official TikTok 3D AlphaPlayer WebGL Stage (100% click-through pointer-events-none!) */}
      {(() => {
        const activeCoins = activeEffect
          ? Math.max(Number(activeEffect.gift.total_coins || 0), Number(activeEffect.gift.unit_coins || 0))
          : 0;
        const isFull = activeCoins >= 1000;
        const isMega = activeCoins >= 5000;
        return (
          <div
            className={`fixed inset-0 z-[85] pointer-events-none transition-opacity duration-200 ${
              activeEffect ? "opacity-100 visible" : "opacity-0 invisible"
            } ${
              isFull
                ? `flex items-center justify-center ${isMega ? "bg-slate-950/30" : ""}`
                : "flex items-end justify-end p-5"
            }`}
          >
            {/* GPU WebGL Alpha Canvas (Full 100vw x 100vh for big gifts, mini corner for small gifts) */}
            <canvas
              ref={canvasRef}
              className="pointer-events-none select-none"
            />

            {/* Floating Top VIP Broadcast Banner while 3D effect roars */}
            {activeEffect && (
              <div className="pointer-events-auto fixed top-3.5 left-1/2 -translate-x-1/2 z-[90] flex items-center gap-3 pl-2.5 pr-3 py-2 rounded-full bg-gradient-to-r from-amber-500/95 via-rose-600/95 to-purple-700/95 text-white border-2 border-amber-200/80 shadow-[0_12px_40px_rgba(244,63,94,0.55)] backdrop-blur-md max-w-[94vw]">
                <div
                  onClick={() => !activeEffect.isDemo && onSelectGifter(activeEffect.gift.user_id)}
                  className="flex items-center gap-2.5 min-w-0 cursor-pointer"
                >
                  <UserAvatar
                    username={activeEffect.gift.username}
                    avatarUrl={activeEffect.gift.avatar_url}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-xs font-black truncate">
                      <span className="truncate">@{activeEffect.gift.username}</span>
                      {activeEffect.gift.gifter_level ? (
                        <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px] font-extrabold text-amber-200">
                          Lv.{activeEffect.gift.gifter_level}
                        </span>
                      ) : null}
                      {activeEffect.isDemo && (
                        <span className="px-1.5 py-0.5 rounded-full bg-white/20 text-[9.5px]">TEST 3D</span>
                      )}
                    </div>
                    <div className="text-[11px] font-bold text-amber-100 truncate">
                      đập <span className="underline decoration-amber-200">{activeEffect.gift.gift_name}</span> ×
                      {activeEffect.gift.repeat_count} ({formatNumber(activeEffect.gift.total_coins)} xu) → @
                      {activeEffect.gift.idol_username}
                    </div>
                  </div>
                </div>

                {activeEffect.gift.gift_icon_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activeEffect.gift.gift_icon_url}
                    alt={activeEffect.gift.gift_name}
                    className="w-8 h-8 object-contain shrink-0 drop-shadow"
                  />
                ) : null}

                {!activeEffect.isDemo && (
                  <button
                    type="button"
                    onClick={() => onQuickVipOutreach(activeEffect.gift)}
                    className="shrink-0 px-2.5 py-1 rounded-full bg-white text-rose-600 text-[11px] font-black shadow hover:bg-amber-50 cursor-pointer"
                  >
                    ⚡ Nhắn ngay
                  </button>
                )}

                <button
                  type="button"
                  onClick={skipCurrentEffect}
                  title="Bỏ qua hiệu ứng này"
                  className="shrink-0 p-1 rounded-full bg-black/25 hover:bg-black/45 text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        );
      })()}
    </>
  );
});

export function GiftEffectsControlPopover({
  settings,
  onChange,
  onPlayGift,
}: {
  settings: GiftFxSettings;
  onChange: (next: GiftFxSettings) => void;
  onPlayGift: (item: CatalogAnimatedGift) => void;
}) {
  const [open, setOpen] = useState(false);
  const [catalog, setCatalog] = useState<CatalogAnimatedGift[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [query, setQuery] = useState("");
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [open]);

  useEffect(() => {
    if (!open || catalog.length > 0 || loadingCatalog) return;
    setLoadingCatalog(true);
    apiFetch<{ total: number; gifts: CatalogAnimatedGift[] }>("/api/gift-effects/catalog")
      .then((res) => {
        if (Array.isArray(res.gifts) && res.gifts.length > 0) {
          setCatalog(res.gifts);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingCatalog(false));
  }, [open, catalog.length, loadingCatalog]);

  const filteredCatalog = useMemo(() => {
    const source = catalog.length > 0 ? catalog : QUICK_SHOWCASE_PRESETS;
    const q = query.trim().toLowerCase();
    if (!q) return source.slice(0, 60);
    return source
      .filter((g) => g.name.toLowerCase().includes(q) || String(g.coins).includes(q))
      .slice(0, 60);
  }, [catalog, query]);

  const update = (patch: Partial<GiftFxSettings>) => {
    const next = { ...settings, ...patch };
    onChange(next);
    saveGiftFxSettings(next);
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
          settings.enabled3d
            ? "bg-gradient-to-r from-amber-50 via-rose-50 to-purple-50 border-rose-200 text-rose-700 hover:brightness-95"
            : "bg-slate-100 border-slate-200 text-slate-500"
        }`}
        title="Hiệu ứng 3D gốc TikTok LIVE (Sư tử, Universe, Pegasus, Galaxy...) & Kho Test 2.132 hiệu ứng"
      >
        <Sparkles className="w-3.5 h-3.5 text-rose-500" />
        <span className="hidden md:inline">
          {settings.enabled3d ? `3D TikTok ≥${formatNumber(settings.minCoins3d)}` : "3D Tắt"}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-84 sm:w-96 rounded-2xl bg-white border border-slate-200 shadow-2xl p-4 z-50 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
              <span>🦁 Hiệu ứng Quà 3D Gốc TikTok</span>
              <span className="px-1.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px]">
                GPU 60fps
              </span>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1 rounded-lg hover:bg-slate-100 text-slate-400 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-2 text-xs">
            <label className="flex items-center justify-between text-slate-700 cursor-pointer">
              <span className="font-semibold">Bật video 3D tách nền (Sư tử, Universe...)</span>
              <input
                type="checkbox"
                checked={settings.enabled3d}
                onChange={(e) => update({ enabled3d: e.target.checked })}
                className="accent-rose-600 w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between text-slate-700 cursor-pointer">
              <span className="inline-flex items-center gap-1 font-semibold">
                {settings.sound3d ? (
                  <Volume2 className="w-3.5 h-3.5 text-amber-600" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                )}
                Âm thanh gốc của quà 3D (Sư tử gầm...)
              </span>
              <input
                type="checkbox"
                checked={settings.sound3d}
                onChange={(e) => update({ sound3d: e.target.checked })}
                className="accent-amber-500 w-4 h-4"
              />
            </label>

            <label className="flex items-center justify-between text-slate-700 cursor-pointer">
              <span className="font-semibold">Thanh trượt Combo ×N (quà vừa &amp; nhỏ)</span>
              <input
                type="checkbox"
                checked={settings.comboTray}
                onChange={(e) => update({ comboTray: e.target.checked })}
                className="accent-sky-600 w-4 h-4"
              />
            </label>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] font-semibold text-slate-500">Mốc xu bung Full 3D:</span>
              <select
                value={settings.minCoins3d}
                onChange={(e) => update({ minCoins3d: Number(e.target.value) })}
                className="rounded-xl border border-slate-200 px-2.5 py-1 text-xs font-bold text-slate-800 bg-slate-50"
              >
                <option value={1000}>Từ 1.000+ xu — Quà lớn Full màn (Khuyên dùng)</option>
                <option value={5000}>Từ 5.000+ xu — Siêu xe, Sư tử, Universe Full màn</option>
                <option value={20000}>Từ 20.000+ xu — Chỉ Sư tử / Universe Full màn</option>
                <option value={500}>Từ 500+ xu (Quà nhỏ hiện góc, quà lớn Full màn)</option>
              </select>
            </div>
          </div>

          <div className="border-t border-slate-100 pt-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-slate-700 flex items-center gap-1">
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                Bấm Test Full Màn Hình ({catalog.length > 0 ? `${catalog.length} món` : "Gốc TikTok"})
              </span>
              {loadingCatalog && <span className="text-[10px] text-slate-400">Đang tải kho...</span>}
            </div>

            {/* Quick Iconic Presets */}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SHOWCASE_PRESETS.slice(0, 7).map((p) => (
                <button
                  key={p.effect_id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onPlayGift(p);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-rose-50 border border-amber-200/80 hover:border-rose-300 text-[11px] font-bold text-slate-800 cursor-pointer transition"
                >
                  <span>{p.name.split(" (")[0]}</span>
                  <span className="text-[10px] font-mono text-amber-700">{formatNumber(p.coins)}</span>
                </button>
              ))}
            </div>

            {/* Searchable full 850+ catalog */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm mọi hiệu ứng: Lion, Dragon, Whale, Rose, Car..."
                className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:border-rose-400"
              />
            </div>

            <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 rounded-xl border border-slate-100 bg-slate-50/50">
              {filteredCatalog.map((item) => (
                <button
                  key={`${item.gift_id}-${item.effect_id}`}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onPlayGift(item);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 hover:bg-rose-50/70 text-left text-xs cursor-pointer transition"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {item.icon_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.icon_url} alt={item.name} className="w-6 h-6 object-contain shrink-0" />
                    ) : (
                      <span className="w-6 h-6 flex items-center justify-center text-sm shrink-0">🎁</span>
                    )}
                    <span className="font-bold text-slate-800 truncate">{item.name}</span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] font-extrabold text-amber-600">
                    {formatNumber(item.coins)} xu ▶
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
