/* ChatTrans AI v2.5 — Ultra-Smooth Context-Aware Gemini Translation & Smart Reply Engine (MV3) */

const DEFAULT_SETTINGS = {
  myLang: "vi",
  targetLang: "en",
  selectionPopup: true,
  autoTranslateChat: false,
  aiAutoChat: true,
  showFloatingDock: true,
  showInputQuickBtn: true,
  rememberContactLang: true,
  chatSitesOnly: true,
  autoAdaptLang: false,
  useGemini: true,
  geminiModel: "auto",
  aiTone: "friendly",
  dockAnchor: "bottom-right",
  dockCustomPos: null,
  drawerCustomPos: null,
  keepDrawerOpen: false,
  glossary: "",
  aiPersona:
    "Mình đang trò chuyện làm quen và chăm sóc bạn bè / khách quốc tế trên TikTok LIVE. Giọng điệu tự nhiên, gần gũi, chân thành, ngắn gọn như người thật đang nhắn tin."
};

const LANG_NAMES = {
  vi: "Vietnamese",
  en: "English (US/Global casual texting)",
  es: "Spanish (natural Latin/Spain texting using 'tú')",
  th: "Thai (natural friendly chat with particles like นะ/เลย)",
  id: "Indonesian (natural casual bahasa gaul/chat, not stiff formal)",
  ja: "Japanese (natural polite-friendly chat)",
  ko: "Korean (natural friendly 해요체 chat)",
  "zh-CN": "Simplified Chinese (natural conversational chat)",
  ar: "Arabic (natural warm conversational Arabic)",
  pt: "Portuguese (natural Brazilian/friendly chat)",
  ru: "Russian (natural friendly chat)",
  fr: "French (natural conversational French)",
  de: "German (natural friendly German)",
  tr: "Turkish (natural friendly Turkish)",
  tl: "Tagalog / Taglish (natural Filipino chat)",
  ms: "Malay (natural casual chat)"
};

const TONE_PROMPTS = {
  friendly:
    "warm, natural, authentic everyday texting style — use natural contractions, relaxed rhythm, zero textbook stiffness, like a real native friend chatting",
  warm:
    "charming, sweet, affectionate, emotionally warm and engaging chat style — makes the reader smile and want to reply, tasteful and genuine",
  professional:
    "polite, respectful, articulate, warm yet courteous messaging style",
  casual:
    "short, punchy, playful modern texting style with light natural slang and casual energy"
};

const MAX_CACHE = 2500;
const DISK_CACHE_KEY = "chattrans_disk_cache_v2";
const translationCache = new Map();
const inFlightTranslations = new Map();
let cacheLoaded = false;
let cacheLoadPromise = null;
let diskFlushTimer = null;

function formatGlossaryBlock(rawGlossary) {
  const lines = String(rawGlossary || "")
    .split(/[\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 40);
  if (!lines.length) return "";
  return (
    "Custom Glossary (STRICTLY follow these term locks / custom translations — never alter locked names/brands):\n" +
    lines
      .map((entry) => {
        if (entry.includes("=")) {
          const [k, ...rest] = entry.split("=");
          return `- "${k.trim()}" => "${rest.join("=").trim()}"`;
        }
        return `- Keep "${entry}" EXACTLY as written`;
      })
      .join("\n") +
    "\n\n"
  );
}

function getCacheKey(text, sl, tl, mode, tone, ctxHash = "") {
  return `${mode}|${tone}|${sl}|${tl}|${ctxHash}|${text}`;
}

function hashContext(ctx) {
  const s = String(ctx || "").trim();
  if (!s) return "";
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = (h * 31 + s.charCodeAt(i)) | 0;
  }
  return String(h);
}

function ensureCacheLoaded() {
  if (cacheLoaded) return Promise.resolve();
  if (cacheLoadPromise) return cacheLoadPromise;
  cacheLoadPromise = new Promise((resolve) => {
    chrome.storage.local.get({ [DISK_CACHE_KEY]: [] }, (data) => {
      const entries = Array.isArray(data?.[DISK_CACHE_KEY]) ? data[DISK_CACHE_KEY] : [];
      for (const pair of entries) {
        if (Array.isArray(pair) && pair.length === 2 && typeof pair[0] === "string" && pair[1]) {
          translationCache.set(pair[0], pair[1]);
        }
      }
      cacheLoaded = true;
      resolve();
    });
  });
  return cacheLoadPromise;
}

function scheduleDiskFlush() {
  if (diskFlushTimer) clearTimeout(diskFlushTimer);
  diskFlushTimer = setTimeout(() => {
    diskFlushTimer = null;
    try {
      const entries = Array.from(translationCache.entries()).slice(-MAX_CACHE);
      chrome.storage.local.set({ [DISK_CACHE_KEY]: entries });
    } catch {
      // ignore
    }
  }, 700);
}

function setCache(key, value) {
  if (translationCache.has(key)) {
    translationCache.delete(key);
  } else if (translationCache.size >= MAX_CACHE) {
    const oldestKey = translationCache.keys().next().value;
    translationCache.delete(oldestKey);
  }
  translationCache.set(key, value);
  scheduleDiskFlush();
}

async function clearPersistentCache() {
  await ensureCacheLoaded();
  translationCache.clear();
  if (diskFlushTimer) {
    clearTimeout(diskFlushTimer);
    diskFlushTimer = null;
  }
  await new Promise((resolve) => chrome.storage.local.set({ [DISK_CACHE_KEY]: [] }, resolve));
  return { ok: true, size: 0 };
}

function getAllConfig() {
  return new Promise((resolve) => {
    chrome.storage.sync.get(DEFAULT_SETTINGS, (syncCfg) => {
      chrome.storage.local.get({ geminiApiKey: "" }, (localCfg) => {
        resolve({
          ...DEFAULT_SETTINGS,
          ...syncCfg,
          geminiApiKey: String(localCfg.geminiApiKey || "").trim()
        });
      });
    });
  });
}

function extractJsonObject(rawText) {
  const s = String(rawText || "").trim();
  const fenced = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  try {
    return JSON.parse(fenced);
  } catch {
    const start = fenced.indexOf("{");
    const end = fenced.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(fenced.slice(start, end + 1));
    }
    throw new Error("Gemini không trả về JSON hợp lệ.");
  }
}

async function fetchWithTimeout(url, options, timeoutMs = 18000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error("Quá thời gian chờ (18s) — kiểm tra mạng rồi thử lại nhé.");
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

let discoveredModelsCache = { keyHash: "", models: [], at: 0 };

function rankChatModel(id) {
  const s = id.toLowerCase();
  if (/embed|tts|audio|image|imagen|veo|aqa|robotics|computer-use|transcribe|bisection|learnlm/.test(s)) {
    return -1;
  }
  if (!s.includes("gemini")) return -1;
  let score = 10;
  if (s.includes("flash")) score += 50;
  if (s.includes("flash-lite")) score += 10;
  if (s.includes("latest")) score += 15;
  if (/gemini-3|gemini-2\.5/.test(s)) score += 30;
  if (s.includes("exp")) score -= 8;
  if (s.includes("preview")) score -= 3;
  if (s.includes("pro")) score += 5;
  return score;
}

async function discoverGeminiModels(apiKey) {
  const keyHash = apiKey.slice(0, 12) + ":" + apiKey.length;
  if (
    discoveredModelsCache.keyHash === keyHash &&
    discoveredModelsCache.models.length > 0 &&
    Date.now() - discoveredModelsCache.at < 10 * 60 * 1000
  ) {
    return discoveredModelsCache.models;
  }
  const res = await fetchWithTimeout(
    "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100",
    {
      method: "GET",
      headers: { "x-goog-api-key": apiKey }
    },
    12000
  );
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      detail = j?.error?.message || detail;
    } catch {
      // ignore
    }
    throw new Error(`Không lấy được danh sách model Gemini: ${detail}`);
  }
  const data = await res.json();
  const rawModels = Array.isArray(data?.models) ? data.models : [];
  const usable = rawModels
    .filter((m) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
    .map((m) => String(m.name || "").replace(/^models\//, "").trim())
    .filter((id) => rankChatModel(id) > 0)
    .sort((a, b) => rankChatModel(b) - rankChatModel(a));

  discoveredModelsCache = { keyHash, models: usable, at: Date.now() };
  return usable;
}

async function callGeminiJson(prompt, apiKey, preferredModel, temperature = 0.6) {
  let candidates = [];
  if (preferredModel && preferredModel !== "auto") {
    candidates.push(preferredModel);
  }

  let discovered = false;
  if (!candidates.length) {
    candidates = await discoverGeminiModels(apiKey);
    discovered = true;
  }

  let lastErr = null;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const isFlash25 = /gemini-(2\.5|3).*flash/i.test(model);
    const genConfig = {
      temperature,
      responseMimeType: "application/json"
    };
    if (isFlash25) {
      genConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    let res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: genConfig
        })
      },
      18000
    );

    if (res.status === 400 && genConfig.thinkingConfig) {
      delete genConfig.thinkingConfig;
      res = await fetchWithTimeout(
        url,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: genConfig
          })
        },
        18000
      );
    }

    if (res.status === 404 || res.status === 429) {
      lastErr = new Error(`Model ${model}: HTTP ${res.status}`);
      if (!discovered) {
        discovered = true;
        try {
          const liveModels = await discoverGeminiModels(apiKey);
          for (const lm of liveModels) {
            if (!candidates.includes(lm)) candidates.push(lm);
          }
        } catch {
          // ignore
        }
      }
      continue;
    }
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        detail = errJson?.error?.message || detail;
      } catch {
        // ignore
      }
      throw new Error(`Gemini API: ${detail}`);
    }

    const data = await res.json();
    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => (typeof p?.text === "string" ? p.text : ""))
        .join("")
        .trim() || "";
    if (!text) {
      throw new Error("Gemini trả về nội dung trống.");
    }
    if (preferredModel && preferredModel !== "auto" && model !== preferredModel && res.status !== 429) {
      chrome.storage.sync.set({ geminiModel: model });
    }
    return { json: extractJsonObject(text), model };
  }

  throw lastErr || new Error("Không tìm thấy model Gemini phù hợp trên API Key này.");
}

async function translateViaGemini(text, sourceLang, targetLang, cfg, chatContext = "") {
  const targetName = LANG_NAMES[targetLang] || targetLang;
  const sourceName =
    sourceLang && sourceLang !== "auto" ? LANG_NAMES[sourceLang] || sourceLang : "auto-detected language";
  const toneDesc = TONE_PROMPTS[cfg.aiTone] || TONE_PROMPTS.friendly;
  const persona = cfg.aiPersona ? `User persona: ${cfg.aiPersona}\n` : "";
  const glossaryBlock = formatGlossaryBlock(cfg.glossary);
  const ctxBlock = chatContext
    ? `Recent conversation context (USE THIS to understand pronouns, pets/people/topics being talked about!):\n${chatContext}\n\n`
    : "";

  const isToVietnamese = targetLang === "vi";

  const prompt = isToVietnamese
    ? `You are an elite multilingual chat translator who specializes in natural spoken Vietnamese.\n` +
      `${glossaryBlock}` +
      `${ctxBlock}` +
      `Translate the foreign chat message below into natural, vivid spoken Vietnamese (NOT stiff Google-Translate Vietnamese).\n` +
      `Rules:\n` +
      `- Understand internet slang, abbreviations (lol, wyd, ngl, hmu, btw, wkwk, 555, jajajaja, etc.), sarcasm, and cultural nuance.\n` +
      `- Use the conversation context to resolve pronouns & references accurately.\n` +
      `- If the message contains slang or an idiom worth knowing, put a super short Vietnamese note in "nuanceNote" (otherwise "").\n` +
      `- Detect the original ISO 639-1 language code ("detectedLang", e.g. "en", "es", "th", "id", "ja", "ko", "zh-CN", "ar", "pt", "ru", "fr", "de", "tr", "tl", "ms", "vi").\n` +
      `Return strict JSON: {"translatedText": "...", "detectedLang": "...", "nuanceNote": "..."}\n\n` +
      `Message:\n"""${text}"""`
    : `You are an elite native-level bilingual chat localizer.\n` +
      `${persona}` +
      `${glossaryBlock}` +
      `${ctxBlock}` +
      `Translate and localize the message below from ${sourceName} into ${targetName}.\n` +
      `Style: ${toneDesc}.\n` +
      `Critical Localization Rules:\n` +
      `- Deeply understand Vietnamese slang, Southern/Northern dialect & Telex typos (e.g. "zạy/vậy", "nhóc con" -> could be a cute pet/baby/person depending on chat context!, "ko/không", "hong/không", "đc/được", "quá trời", "xỉu", "dễ thương quá zạy", "rảnh ko", "ngủ ngon nha").\n` +
      `- Preserve Vietnamese warmth, politeness & relationship pronouns naturally in the target language (e.g., "em / anh + ạ" -> in Thai use warm polite particles "คะ/ค่ะ/นะคะ" and "พี่" for "anh", NEVER stiff "ฉัน/คุณ" or bureaucratic words like "ปฏิบัติหน้าที่"; in English use warm casual tone without stiff phrasing; in Indonesian use "kak/aku/kamu").\n` +
      `- NEVER translate word-for-word awkwardly! Sound 100% like an authentic native speaker of ${targetName} texting.\n` +
      `- Keep emojis, @mentions, and emotional warmth intact.\n` +
      `- Provide:\n` +
      `  1. "translatedText": the BEST primary natural version in ${targetName}.\n` +
      `  2. "altText": a second alternative phrasing (slightly more expressive/playful or shorter) in ${targetName}.\n` +
      `  3. "backVi": honest Vietnamese back-translation of "translatedText" so the Vietnamese sender can verify 100% what the foreign person will actually understand.\n` +
      `  4. "detectedLang": ISO 639-1 code of the input text.\n` +
      `Return strict JSON: {"translatedText": "...", "altText": "...", "backVi": "...", "detectedLang": "..."}\n\n` +
      `Message:\n"""${text}"""`;

  const { json, model } = await callGeminiJson(prompt, cfg.geminiApiKey, cfg.geminiModel, 0.62);
  const translatedText = String(json?.translatedText || "").trim();
  const detectedLang = String(json?.detectedLang || sourceLang || "auto").trim();
  if (!translatedText) {
    throw new Error("Gemini dịch ra chuỗi rỗng.");
  }
  return {
    translatedText,
    altText: String(json?.altText || "").trim(),
    backVi: String(json?.backVi || "").trim(),
    nuanceNote: String(json?.nuanceNote || "").trim(),
    detectedLang,
    provider: `gemini (${model})`
  };
}

async function translateBatchViaGemini(items, cfg, chatContext = "") {
  const glossaryBlock = formatGlossaryBlock(cfg.glossary);
  const ctxBlock = chatContext
    ? `Recent chat context:\n${chatContext}\n\n`
    : "";
  const numbered = items.map((it, idx) => `${idx}: ${JSON.stringify(it.text)}`).join("\n");
  const prompt =
    `You are an elite multilingual chat translator translating incoming foreign chat bubbles into natural spoken Vietnamese.\n` +
    `${glossaryBlock}` +
    `${ctxBlock}` +
    `For EACH numbered message below, detect its ISO 639-1 language code ("detectedLang") and translate it into natural, fluent spoken Vietnamese ("translatedText", understanding slang like lol, wyd, wkwk, 555, jaja, etc. — never robotic!).\n` +
    `If a message is already Vietnamese, set "detectedLang": "vi" and repeat it unchanged.\n` +
    `Return strict JSON: {"items": [{"idx": 0, "detectedLang": "en", "translatedText": "..."}]}\n\n` +
    `Messages:\n${numbered}`;

  const { json, model } = await callGeminiJson(prompt, cfg.geminiApiKey, cfg.geminiModel, 0.35);
  const out = Array.isArray(json?.items) ? json.items : [];
  const map = new Map();
  for (const row of out) {
    if (row && typeof row.idx === "number" && typeof row.translatedText === "string") {
      map.set(row.idx, {
        translatedText: row.translatedText.trim(),
        detectedLang: String(row.detectedLang || "auto").trim(),
        provider: `gemini (${model})`
      });
    }
  }
  return map;
}

async function suggestRepliesViaGemini(clientMessage, targetLang, cfg, chatContext = "") {
  if (!cfg.geminiApiKey) {
    return {
      ok: false,
      error: "Chưa nhập Gemini API Key — bấm vào icon ChatTrans trên thanh Chrome để dán key miễn phí nhé!"
    };
  }
  const clean = String(clientMessage || "").trim();
  const ctx = String(chatContext || "").trim();
  if (!clean && !ctx) {
    return { ok: false, error: "Chưa có tin nhắn của khách trong khung chat để gợi ý." };
  }

  const targetName = LANG_NAMES[targetLang] || targetLang;
  const toneDesc = TONE_PROMPTS[cfg.aiTone] || TONE_PROMPTS.friendly;
  const persona = cfg.aiPersona ? `Sender persona: ${cfg.aiPersona}\n` : "";
  const glossaryBlock = formatGlossaryBlock(cfg.glossary);
  const focusMsg = clean
    ? `Latest message to reply to: """${clean}"""\n`
    : `Read the latest message from the other person at the bottom of the chat history below and reply to it!\n`;
  const ctxBlock = ctx ? `Recent chat history (oldest -> newest):\n${ctx}\n\n` : "";

  const prompt =
    `You are an expert multilingual charm & conversation coach helping a Vietnamese user reply naturally to an international person.\n` +
    `${persona}` +
    `${glossaryBlock}` +
    `${ctxBlock}` +
    `${focusMsg}` +
    `Tasks:\n` +
    `1. Detect the other person's language ISO code ("detectedLang") and translate their latest message into natural Vietnamese ("incomingVi").\n` +
    `2. Decide reply language ("replyLang"): match the other person's language if non-Vietnamese; otherwise use ${targetName}.\n` +
    `3. Craft 3 genuinely natural, human-sounding, context-aware reply options in "replyLang" using ${toneDesc}:\n` +
    `   - Option 1: Warm & directly continues the exact topic they mentioned\n` +
    `   - Option 2: Engaging open question that keeps the conversation flowing naturally\n` +
    `   - Option 3: Short, witty / playful / charming reaction\n` +
    `4. For each reply, include a concise Vietnamese tag ("label") and natural Vietnamese meaning ("vi").\n` +
    `Return strict JSON:\n` +
    `{"detectedLang": "...", "replyLang": "...", "incomingVi": "...", "suggestions": [{"label": "...", "reply": "...", "vi": "..."}]}`;

  try {
    const { json, model } = await callGeminiJson(prompt, cfg.geminiApiKey, cfg.geminiModel, 0.75);
    const suggestions = Array.isArray(json?.suggestions)
      ? json.suggestions
          .filter((s) => s && typeof s.reply === "string" && s.reply.trim())
          .slice(0, 3)
          .map((s) => ({
            label: String(s.label || "Gợi ý").trim(),
            reply: String(s.reply || "").trim(),
            vi: String(s.vi || "").trim()
          }))
      : [];
    if (!suggestions.length) {
      return { ok: false, error: "Gemini chưa tạo được gợi ý, thử lại nhé." };
    }
    return {
      ok: true,
      detectedLang: String(json?.detectedLang || "auto").trim(),
      replyLang: String(json?.replyLang || targetLang || "en").trim(),
      incomingVi: String(json?.incomingVi || "").trim(),
      suggestions,
      provider: `gemini (${model})`
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

async function translateViaGoogle(text, sourceLang, targetLang) {
  const sl = sourceLang || "auto";
  const tl = targetLang || "vi";
  const url =
    "https://translate.googleapis.com/translate_a/single" +
    `?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;

  const res = await fetchWithTimeout(url, { method: "GET" }, 10000);
  if (!res.ok) {
    throw new Error(`Google HTTP ${res.status}`);
  }
  const data = await res.json();
  const segments = Array.isArray(data?.[0]) ? data[0] : [];
  const translatedText = segments
    .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
    .join("")
    .trim();

  const detectedLang = typeof data?.[2] === "string" ? data[2] : sl;
  if (!translatedText) {
    throw new Error("Empty Google translation");
  }
  return {
    translatedText,
    detectedLang,
    provider: "google"
  };
}

async function translateViaMyMemory(text, sourceLang, targetLang) {
  const sl = !sourceLang || sourceLang === "auto" ? "autodetect" : sourceLang;
  const tl = targetLang || "vi";
  const url =
    "https://api.mymemory.translated.net/get" +
    `?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(sl)}|${encodeURIComponent(tl)}`;
  const res = await fetchWithTimeout(url, { method: "GET" }, 10000);
  if (!res.ok) {
    throw new Error(`MyMemory HTTP ${res.status}`);
  }
  const data = await res.json();
  const translatedText = String(data?.responseData?.translatedText || "").trim();
  if (!translatedText) {
    throw new Error("Empty MyMemory translation");
  }
  return {
    translatedText,
    detectedLang: sourceLang || "auto",
    provider: "mymemory"
  };
}

async function handleTranslate(text, sourceLang = "auto", targetLang = "vi", opts = {}) {
  const clean = String(text || "").trim();
  if (!clean) {
    return { ok: false, error: "Không có nội dung để dịch." };
  }

  await ensureCacheLoaded();
  const cfg = await getAllConfig();
  const shouldUseGemini =
    Boolean(cfg.useGemini) &&
    Boolean(cfg.geminiApiKey) &&
    opts.preferFast !== true;

  const mode = shouldUseGemini ? `gemini:${cfg.geminiModel}` : "free";
  const tone = shouldUseGemini ? cfg.aiTone : "std";
  const ctx = shouldUseGemini ? String(opts.chatContext || "").trim() : "";
  const glossHash = shouldUseGemini ? hashContext(cfg.glossary || "") : "";
  const key = getCacheKey(clean, sourceLang, targetLang, mode, tone, `${hashContext(ctx)}:${glossHash}`);

  if (!opts.bypassCache && translationCache.has(key)) {
    const hit = translationCache.get(key);
    translationCache.delete(key);
    translationCache.set(key, hit);
    return { ok: true, cached: true, ...hit };
  }

  // Deduplicate simultaneous identical in-flight requests
  if (!opts.bypassCache && inFlightTranslations.has(key)) {
    return inFlightTranslations.get(key);
  }

  const runPromise = (async () => {
    if (shouldUseGemini) {
      try {
        const aiRes = await translateViaGemini(clean, sourceLang, targetLang, cfg, ctx);
        setCache(key, aiRes);
        return { ok: true, ...aiRes };
      } catch (aiErr) {
        try {
          const gRes = await translateViaGoogle(clean, sourceLang, targetLang);
          return {
            ok: true,
            ...gRes,
            fallbackReason: String(aiErr?.message || aiErr)
          };
        } catch (gErr) {
          return {
            ok: false,
            error: `Lỗi Gemini (${aiErr?.message}) & Google (${gErr?.message})`
          };
        }
      }
    }

    try {
      const result = await translateViaGoogle(clean, sourceLang, targetLang);
      setCache(key, result);
      return { ok: true, ...result };
    } catch (err1) {
      try {
        const fallback = await translateViaMyMemory(clean, sourceLang, targetLang);
        setCache(key, fallback);
        return { ok: true, ...fallback };
      } catch (err2) {
        return {
          ok: false,
          error: `Lỗi dịch: ${err1?.message || err1} / ${err2?.message || err2}`
        };
      }
    }
  })();

  if (!opts.bypassCache) {
    inFlightTranslations.set(key, runPromise);
    runPromise.finally(() => inFlightTranslations.delete(key));
  }
  return runPromise;
}

async function handleBatchAutoTranslate(texts, chatContext = "") {
  await ensureCacheLoaded();
  const cfg = await getAllConfig();
  const useAi = Boolean(cfg.useGemini && cfg.geminiApiKey && cfg.aiAutoChat !== false);
  const mode = useAi ? `gemini-batch:${cfg.geminiModel}` : "free";
  const glossHash = useAi ? hashContext(cfg.glossary || "") : "";
  const results = new Array(texts.length).fill(null);

  // Deduplicate identical messages inside the same batch!
  const uniqueMisses = [];
  const textToMiss = new Map();

  for (let i = 0; i < texts.length; i++) {
    const clean = String(texts[i] || "").trim();
    if (!clean) continue;
    const key = getCacheKey(clean, "auto", "vi", mode, "std", glossHash);
    if (translationCache.has(key)) {
      results[i] = { ok: true, cached: true, ...translationCache.get(key) };
      continue;
    }
    if (textToMiss.has(clean)) {
      textToMiss.get(clean).indices.push(i);
    } else {
      const entry = { indices: [i], text: clean, key };
      textToMiss.set(clean, entry);
      uniqueMisses.push(entry);
    }
  }

  if (!uniqueMisses.length) {
    return { ok: true, results };
  }

  if (useAi) {
    try {
      const batchMap = await translateBatchViaGemini(
        uniqueMisses.map((m) => ({ text: m.text })),
        cfg,
        chatContext
      );
      for (let j = 0; j < uniqueMisses.length; j++) {
        const m = uniqueMisses[j];
        const hit = batchMap.get(j);
        if (hit && hit.translatedText) {
          setCache(m.key, hit);
          for (const idx of m.indices) {
            results[idx] = { ok: true, ...hit };
          }
        }
      }
    } catch {
      // Fallback gracefully to Google for any remaining misses below
    }
  }

  for (const m of uniqueMisses) {
    if (results[m.indices[0]]) continue;
    try {
      const gRes = await translateViaGoogle(m.text, "auto", "vi");
      const gKey = getCacheKey(m.text, "auto", "vi", "free", "std", "");
      setCache(gKey, gRes);
      for (const idx of m.indices) {
        results[idx] = { ok: true, ...gRes };
      }
    } catch (err) {
      for (const idx of m.indices) {
        results[idx] = { ok: false, error: String(err?.message || err) };
      }
    }
  }

  return { ok: true, results };
}

async function handleTestGemini(apiKey, model) {
  const cleanKey = String(apiKey || "").trim();
  if (!cleanKey) {
    return { ok: false, error: "Vui lòng dán Gemini API Key trước khi test." };
  }
  try {
    const { json, model: usedModel } = await callGeminiJson(
      'Translate "Chào bạn, rất vui được gặp bạn!" into natural English. Return JSON: {"translatedText": "..."}',
      cleanKey,
      model || "auto",
      0.3
    );
    return {
      ok: true,
      model: usedModel,
      sample: String(json?.translatedText || "OK")
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.sync.get(DEFAULT_SETTINGS, (existing) => {
    chrome.storage.sync.set({ ...DEFAULT_SETTINGS, ...existing });
  });

  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "chattrans-to-vi",
      title: "🧠 Dịch sang Tiếng Việt bằng AI (ChatTrans)",
      contexts: ["selection"]
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "chattrans-to-vi" || !info.selectionText || !tab?.id) return;
  const result = await handleTranslate(info.selectionText, "auto", "vi");
  chrome.tabs.sendMessage(tab.id, {
    type: "SHOW_CONTEXT_TRANSLATION",
    original: info.selectionText,
    result
  }).catch(() => {});
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== "object") {
    sendResponse({ ok: false, error: "Yêu cầu không hợp lệ." });
    return false;
  }

  if (msg.type === "TRANSLATE") {
    handleTranslate(msg.text, msg.sourceLang || "auto", msg.targetLang || "vi", {
      preferFast: Boolean(msg.preferFast),
      chatContext: msg.chatContext || "",
      bypassCache: Boolean(msg.bypassCache)
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "BATCH_AUTO_TRANSLATE") {
    handleBatchAutoTranslate(Array.isArray(msg.texts) ? msg.texts : [], msg.chatContext || "")
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "SUGGEST_REPLIES") {
    getAllConfig()
      .then((cfg) =>
        suggestRepliesViaGemini(msg.text, msg.targetLang || cfg.targetLang, cfg, msg.chatContext || "")
      )
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "TEST_GEMINI") {
    handleTestGemini(msg.apiKey, msg.model)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "GET_CACHE_STATS") {
    ensureCacheLoaded()
      .then(() => sendResponse({ ok: true, size: translationCache.size, max: MAX_CACHE }))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "CLEAR_CACHE") {
    clearPersistentCache()
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "GET_DEFAULTS") {
    sendResponse({ ok: true, defaults: DEFAULT_SETTINGS });
    return false;
  }

  sendResponse({ ok: false, error: `Unknown action: ${msg.type}` });
  return false;
});
