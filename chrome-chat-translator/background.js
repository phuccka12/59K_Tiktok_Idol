/* ChatTrans AI v3.0.0 — Context-Aware AI Translation, Circuit Breaker, Pronoun Lock & VIP Whale Bridge (MV3) */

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
  aiProvider: "xkiro",
  geminiModel: "auto",
  xkiroBaseUrl: "https://api.xkiro.com/v1",
  xkiroModel: "qwen/qwen3.8-omni-flash:free",
  kiroAwsBaseUrl: "",
  kiroAwsModel: "claude-sonnet-4-5",
  kiroAwsProtocol: "auto",
  kiroAwsRegion: "us-east-1",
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

const PRONOUN_RULES = {
  "em-anh": {
    inVi:
      'LOCKED PRONOUNS: The foreign speaker [Them] is an older/respected male ("Anh") and the Vietnamese user [Me] is younger ("Em"). In your Vietnamese translation, ALWAYS refer to [Them] as "anh" and address [Me] as "em" naturally.',
    outForeign:
      'LOCKED PRONOUNS & HONORIFICS (Em -> Anh): The sender [Me] is "Em" (younger/sweet/respectful) speaking to a male customer/friend "Anh" (older brother / gentleman VIP).\n' +
      '- In Thai: use warm polite female/younger particles ("ค่ะ/คะ/นะคะ"), address him as "พี่" (P\'), never stiff "ฉัน/คุณ".\n' +
      '- In Korean: use warm friendly-polite 해요체 and address him as "오빠" (oppa) where natural.\n' +
      '- In Japanese: use warm, charming polite-friendly chat.\n' +
      '- In Indonesian/Malay: use warm "kak" / "abang" and "aku".\n' +
      '- In English/Spanish/other languages: keep a sweet, warm, respectful younger-to-older-gentleman vibe.\n' +
      '- In Vietnamese back-translations ("backVi" / "vi"): STRICTLY use "em" (for sender) and "anh" (for recipient).'
  },
  "em-chi": {
    inVi:
      'LOCKED PRONOUNS: The foreign speaker [Them] is an older/respected female ("Chị") and the Vietnamese user [Me] is younger ("Em"). In your Vietnamese translation, ALWAYS refer to [Them] as "chị" and address [Me] as "em" naturally.',
    outForeign:
      'LOCKED PRONOUNS & HONORIFICS (Em -> Chị): The sender [Me] is "Em" (younger/warm/respectful) speaking to a female customer/friend "Chị" (older sister / lady VIP).\n' +
      '- In Thai: address her warmly as "พี่" (P\') with polite warm particles ("ค่ะ/คะ/นะคะ").\n' +
      '- In Korean: use warm friendly-polite 해요체 (with "언니" where natural).\n' +
      '- In Indonesian/Malay: use warm "kak" / "kakak" and "aku".\n' +
      '- In Vietnamese back-translations ("backVi" / "vi"): STRICTLY use "em" (for sender) and "chị" (for recipient).'
  },
  "minh-ban": {
    inVi:
      'LOCKED PRONOUNS: Peer-to-peer friendly equals ("Mình" - "Bạn"). Translate into Vietnamese using natural peer pronouns ("mình" / "bạn" or "cậu" / "tớ").',
    outForeign:
      'LOCKED PRONOUNS & HONORIFICS (Mình -> Bạn): Equal-age friendly peers chatting casually and warmly.\n' +
      '- In Thai: casual friendly peer tone ("เรา/เธอ" or friendly particles "นะ/เลย").\n' +
      '- In Korean: friendly casual-polite 해요체 between peers.\n' +
      '- In Vietnamese back-translations ("backVi" / "vi"): STRICTLY use "mình" and "bạn".'
  },
  "anh-em": {
    inVi:
      'LOCKED PRONOUNS: The foreign speaker [Them] is younger ("Em") and the Vietnamese user [Me] is an older male ("Anh"). In your Vietnamese translation, ALWAYS refer to [Them] as "em" and address [Me] as "anh" naturally.',
    outForeign:
      'LOCKED PRONOUNS & HONORIFICS (Anh -> Em): The sender [Me] is "Anh" (caring, confident, warm older brother / gentleman) speaking to younger "Em".\n' +
      '- In Thai: use warm male polite particles ("ครับ/นะครับ"), self "พี่", addressing them warmly as "น้อง" or by name.\n' +
      '- In Korean/Japanese/English/etc.: warm, caring, attentive older-brother / gentleman tone.\n' +
      '- In Vietnamese back-translations ("backVi" / "vi"): STRICTLY use "anh" (for sender) and "em" (for recipient).'
  }
};

function formatPronounAndNoteBlock(pronounStyle, contactNote, isToVietnamese = false) {
  let out = "";
  const pKey = String(pronounStyle || "auto").trim().toLowerCase();
  if (pKey && pKey !== "auto" && PRONOUN_RULES[pKey]) {
    out += (isToVietnamese ? PRONOUN_RULES[pKey].inVi : PRONOUN_RULES[pKey].outForeign) + "\n\n";
  }
  const cleanNote = String(contactNote || "").trim().slice(0, 400);
  if (cleanNote) {
    out += `Customer CRM Note / Personal Context (tailor tone & references subtly to this): ${cleanNote}\n\n`;
  }
  return out;
}

const MAX_CACHE = 2500;
const DISK_CACHE_KEY = "chattrans_disk_cache_v2";
const VIP_DOSSIERS_KEY = "chattrans_vip_dossiers";
const MAX_VIP_DOSSIERS = 300;
const STUDIO_TABS_KEY = "chattrans_studio_tabs";

const translationCache = new Map();
const inFlightTranslations = new Map();
let cacheLoaded = false;
let cacheLoadPromise = null;
let diskFlushTimer = null;

// ===== Model Cooldown Circuit Breaker (60s cooldown on 429 / 502 / 503 / Timeout) =====
const MODEL_COOLDOWN_MS = 60_000;
const modelCooldownUntil = new Map();

function isModelCooledDown(modelKey) {
  const until = modelCooldownUntil.get(modelKey);
  if (!until) return false;
  if (Date.now() >= until) {
    modelCooldownUntil.delete(modelKey);
    return false;
  }
  return true;
}

function markModelCooldown(modelKey, durationMs = MODEL_COOLDOWN_MS) {
  modelCooldownUntil.set(modelKey, Date.now() + durationMs);
}

// ===== Tracked TikTok Studio Tabs (No extra "tabs" permission required!) =====
const studioTabIds = new Set();
let studioTabsLoaded = false;

async function ensureStudioTabsLoaded() {
  if (studioTabsLoaded) return;
  await new Promise((resolve) => {
    chrome.storage.local.get({ [STUDIO_TABS_KEY]: [] }, (data) => {
      const list = Array.isArray(data?.[STUDIO_TABS_KEY]) ? data[STUDIO_TABS_KEY] : [];
      for (const id of list) {
        if (typeof id === "number" && id > 0) studioTabIds.add(id);
      }
      studioTabsLoaded = true;
      resolve();
    });
  });
}

function persistStudioTabs() {
  const arr = Array.from(studioTabIds).slice(-20);
  chrome.storage.local.set({ [STUDIO_TABS_KEY]: arr });
}

async function registerStudioTab(tabId) {
  if (typeof tabId !== "number" || tabId <= 0) return;
  await ensureStudioTabsLoaded();
  if (!studioTabIds.has(tabId)) {
    studioTabIds.add(tabId);
    persistStudioTabs();
  }
}

try {
  chrome.tabs?.onRemoved?.addListener((tabId) => {
    if (studioTabIds.delete(tabId)) {
      persistStudioTabs();
    }
  });
} catch {
  // ignore if unavailable
}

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

function getIncomingViSharedKey(text, aiActive, glossHash = "") {
  return `in-vi-v3|${aiActive ? "ai" : "free"}|${glossHash}|${text}`;
}

function getBubbleViSharedKey(text, speaker = "them", pronounStyle = "auto", aiActive = true, glossHash = "") {
  const role = speaker === "me" ? "me" : "them";
  const pKey = String(pronounStyle || "auto").trim().toLowerCase() || "auto";
  if (role === "them" && pKey === "auto") {
    return getIncomingViSharedKey(text, aiActive, glossHash);
  }
  return `bub-vi-v31|${role}|${pKey}|${aiActive ? "ai" : "free"}|${glossHash}|${text}`;
}

function getOutgoingPhraseSharedKey(text, sourceLang, targetLang, mode, tone, pronounStyle, glossHash, compact = false) {
  const sl = sourceLang || "auto";
  const tl = targetLang || "en";
  const pKey = String(pronounStyle || "auto").trim().toLowerCase() || "auto";
  return `out-phr-v32|${compact ? "c" : "f"}|${mode}|${tone}|${sl}|${tl}|${pKey}|${glossHash}|${text}`;
}

function formatBatchTwoWayPronounBlock(pronounStyle, contactNote) {
  let out = "";
  const pKey = String(pronounStyle || "auto").trim().toLowerCase();
  if (pKey === "em-anh") {
    out +=
      'LOCKED 2-WAY PRONOUNS (Em <-> Anh): [Them] is an older/respected male ("anh") and [Me] is younger ("em").\n' +
      '- For [Them] messages: translate into Vietnamese with [Them] as "anh" addressing [Me] as "em".\n' +
      '- For [Me] messages: translate into Vietnamese with [Me] as "em" addressing [Them] as "anh".\n\n';
  } else if (pKey === "em-chi") {
    out +=
      'LOCKED 2-WAY PRONOUNS (Em <-> Chị): [Them] is an older/respected female ("chị") and [Me] is younger ("em").\n' +
      '- For [Them] messages: translate into Vietnamese with [Them] as "chị" addressing [Me] as "em".\n' +
      '- For [Me] messages: translate into Vietnamese with [Me] as "em" addressing [Them] as "chị".\n\n';
  } else if (pKey === "minh-ban") {
    out +=
      'LOCKED 2-WAY PRONOUNS (Mình <-> Bạn): Friendly equals. Translate both [Them] and [Me] messages into natural Vietnamese using "mình" / "bạn".\n\n';
  } else if (pKey === "anh-em") {
    out +=
      'LOCKED 2-WAY PRONOUNS (Anh <-> Em): [Me] is an older male ("anh") and [Them] is younger ("em").\n' +
      '- For [Them] messages: translate into Vietnamese with [Them] as "em" addressing [Me] as "anh".\n' +
      '- For [Me] messages: translate into Vietnamese with [Me] as "anh" addressing [Them] as "em".\n\n';
  }
  const cleanNote = String(contactNote || "").trim().slice(0, 320);
  if (cleanNote) {
    out += `Customer CRM Context: ${cleanNote}\n\n`;
  }
  return out;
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

function getCacheHit(key) {
  if (!translationCache.has(key)) return null;
  const hit = translationCache.get(key);
  translationCache.delete(key);
  translationCache.set(key, hit);
  return hit;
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

let cachedConfig = null;
let configLoadPromise = null;

chrome.storage.onChanged.addListener((changes, area) => {
  if (!cachedConfig) return;
  if (area === "sync") {
    for (const [k, v] of Object.entries(changes)) {
      cachedConfig[k] = v.newValue !== undefined ? v.newValue : DEFAULT_SETTINGS[k];
    }
  } else if (area === "local") {
    if (changes.geminiApiKey) {
      cachedConfig.geminiApiKey = String(changes.geminiApiKey.newValue || "").trim();
    }
    if (changes.xkiroApiKey) {
      cachedConfig.xkiroApiKey = String(changes.xkiroApiKey.newValue || "").trim();
    }
    if (changes.kiroAwsApiKey) {
      cachedConfig.kiroAwsApiKey = String(changes.kiroAwsApiKey.newValue || "").trim();
    }
  }
});

function getAllConfig() {
  if (cachedConfig) return Promise.resolve({ ...cachedConfig });
  if (configLoadPromise) return configLoadPromise.then((c) => ({ ...c }));
  configLoadPromise = Promise.all([
    new Promise((res) => chrome.storage.sync.get(DEFAULT_SETTINGS, res)),
    new Promise((res) => chrome.storage.local.get({ geminiApiKey: "", xkiroApiKey: "", kiroAwsApiKey: "" }, res))
  ]).then(([syncCfg, localCfg]) => {
    cachedConfig = {
      ...DEFAULT_SETTINGS,
      ...syncCfg,
      geminiApiKey: String(localCfg?.geminiApiKey || "").trim(),
      xkiroApiKey: String(localCfg?.xkiroApiKey || "").trim(),
      kiroAwsApiKey: String(localCfg?.kiroAwsApiKey || "").trim()
    };
    configLoadPromise = null;
    return cachedConfig;
  });
  return configLoadPromise.then((c) => ({ ...c }));
}

function extractJsonObject(rawText) {
  const s = String(rawText || "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .trim();
  const fenced = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
  try {
    return JSON.parse(fenced);
  } catch {
    const start = fenced.indexOf("{");
    const end = fenced.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(fenced.slice(start, end + 1));
    }
    throw new Error("AI không trả về JSON hợp lệ.");
  }
}

async function fetchWithTimeout(url, options, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } catch (err) {
    if (err?.name === "AbortError") {
      const secs = (timeoutMs / 1000).toFixed(1).replace(/\.0$/, "");
      const tErr = new Error(`Quá thời gian chờ (${secs}s) — tự chuyển model dự phòng.`);
      tErr.isTimeout = true;
      throw tErr;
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
    10000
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

const modelsWithoutThinkingConfig = new Set();
const modelsWithoutJsonFormat = new Set();

async function callGeminiJson(prompt, apiKey, preferredModel, temperature = 0.6, timeoutMs = 11000, opts = {}) {
  const hasPreferred = Boolean(preferredModel && preferredModel !== "auto");
  const keyHash = apiKey.slice(0, 12) + ":" + apiKey.length;
  const cacheWarm =
    discoveredModelsCache.keyHash === keyHash &&
    discoveredModelsCache.models.length > 0 &&
    Date.now() - discoveredModelsCache.at < 10 * 60 * 1000;
  let pool = [];
  let discovered = cacheWarm;

  if (hasPreferred && !isModelCooledDown(`gemini:${preferredModel}`)) {
    pool.push(preferredModel);
  } else if (cacheWarm) {
    const live = discoveredModelsCache.models;
    pool = hasPreferred ? [preferredModel, ...live.filter((m) => m !== preferredModel)] : [...live];
  } else {
    // Zero-wait cold start: fire fast Flash defaults immediately and warm discovery asynchronously!
    pool = opts.fastLiteFirst
      ? ["gemini-2.5-flash-lite", "gemini-2.5-flash", "gemini-2.0-flash"]
      : ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];
    discoverGeminiModels(apiKey).catch(() => {});
  }

  let candidates = pool.filter((m) => !isModelCooledDown(`gemini:${m}`));
  if (!candidates.length && pool.length) {
    candidates = [pool[0]];
  }

  let lastErr = null;
  for (let i = 0; i < candidates.length; i++) {
    const model = candidates[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const isFlash25 = /gemini-(2\.5|3).*flash/i.test(model) && !modelsWithoutThinkingConfig.has(model);
    const genConfig = {
      temperature,
      responseMimeType: "application/json"
    };
    if (opts.maxTokens) {
      genConfig.maxOutputTokens = opts.maxTokens;
    }
    if (isFlash25) {
      genConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    let res;
    try {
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
        timeoutMs
      );

      if (res.status === 400 && genConfig.thinkingConfig) {
        modelsWithoutThinkingConfig.add(model);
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
          timeoutMs
        );
      }
    } catch (fetchErr) {
      markModelCooldown(`gemini:${model}`);
      lastErr = fetchErr;
      if (!discovered) {
        discovered = true;
        try {
          const liveModels = await discoverGeminiModels(apiKey);
          for (const lm of liveModels) {
            if (!candidates.includes(lm) && !isModelCooledDown(`gemini:${lm}`)) {
              candidates.push(lm);
            }
          }
        } catch {
          // ignore
        }
      }
      continue;
    }

    if (res.status === 404 || res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) {
      if (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) {
        markModelCooldown(`gemini:${model}`);
      }
      lastErr = new Error(`Model ${model}: HTTP ${res.status}`);
      if (!discovered) {
        discovered = true;
        try {
          const liveModels = await discoverGeminiModels(apiKey);
          for (const lm of liveModels) {
            if (!candidates.includes(lm) && !isModelCooledDown(`gemini:${lm}`)) {
              candidates.push(lm);
            }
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
      lastErr = new Error(`Gemini (${model}) trả về nội dung trống.`);
      continue;
    }
    return { json: extractJsonObject(text), model };
  }

  throw lastErr || new Error("Không tìm thấy model Gemini phù hợp trên API Key này.");
}

const XKIRO_FREE_FALLBACKS = [
  "qwen/qwen3.8-omni-flash:free",
  "qwen/qwen3.7-flash:free",
  "qwen/qwen3.5-flash:free",
  "qwen/qwen3.8-max:free",
  "cohere/command-a-translate",
  "cohere/command-a-plus",
  "cohere/aya-expanse-32b",
  "meta/muse-ember-1.1:free",
  "sensenova/sensenova-6.8-flash-lite"
];

async function callSingleXkiroModel(prompt, apiKey, model, cleanBase, temperature, timeoutMs = 8500, maxTokens = 560) {
  const url = `${cleanBase}/chat/completions`;
  const isQwen3 = /\bqwen3/i.test(model);
  const sysPrompt = isQwen3
    ? "You are a precise, ultra-fast JSON API. Reply with valid JSON only, no markdown fences, no thinking. /no_think"
    : "You are a precise JSON API. Always reply with valid JSON only, no markdown fences or extra commentary.";
  const makeBody = (withJsonFormat) => {
    const payload = {
      model,
      messages: [
        {
          role: "system",
          content: sysPrompt
        },
        { role: "user", content: isQwen3 ? `${prompt}\n/no_think` : prompt }
      ],
      temperature,
      max_tokens: maxTokens
    };
    if (withJsonFormat) {
      payload.response_format = { type: "json_object" };
    }
    return JSON.stringify(payload);
  };

  const useJsonFormat = !modelsWithoutJsonFormat.has(model);
  let res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "x-api-key": apiKey
      },
      body: makeBody(useJsonFormat)
    },
    timeoutMs
  );

  // Remember models that reject response_format: json_object so future calls never waste an HTTP round-trip!
  if (useJsonFormat && (res.status === 400 || res.status === 422)) {
    modelsWithoutJsonFormat.add(model);
    res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "x-api-key": apiKey
        },
        body: makeBody(false)
      },
      timeoutMs
    );
  }

  return res;
}

async function callXkiroJson(prompt, apiKey, modelId, baseUrl, temperature = 0.6, timeoutMs = 8500, maxTokens = 560) {
  const cleanBase = String(baseUrl || "https://api.xkiro.com/v1").trim().replace(/\/+$/, "");
  const primary = String(modelId || "").trim() || "qwen/qwen3.8-omni-flash:free";
  const pool = [primary, ...XKIRO_FREE_FALLBACKS.filter((m) => m !== primary)];
  const healthy = pool.filter((m) => !isModelCooledDown(`xkiro:${m}`));
  const candidates = (healthy.length ? healthy : [primary]).slice(0, 4);

  let lastErr = null;
  for (const model of candidates) {
    let res;
    try {
      res = await callSingleXkiroModel(prompt, apiKey, model, cleanBase, temperature, timeoutMs, maxTokens);
    } catch (fetchErr) {
      markModelCooldown(`xkiro:${model}`);
      lastErr = new Error(`xKiro (${model}): ${fetchErr?.message || fetchErr}`);
      continue;
    }

    if (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504) {
      markModelCooldown(`xkiro:${model}`);
      lastErr = new Error(`xKiro (${model}): HTTP ${res.status}`);
      continue;
    }
    if (res.status === 404) {
      markModelCooldown(`xkiro:${model}`);
      lastErr = new Error(`xKiro (${model}): HTTP 404`);
      continue;
    }
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const errJson = await res.json();
        detail = errJson?.error?.message || errJson?.message || detail;
      } catch {
        // ignore
      }
      if (res.status === 401 || res.status === 403) {
        throw new Error(`xKiro API (${model}): ${detail}`);
      }
      lastErr = new Error(`xKiro API (${model}): ${detail}`);
      continue;
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    const text = Array.isArray(content)
      ? content.map((p) => (typeof p?.text === "string" ? p.text : "")).join("").trim()
      : String(content || "").trim();
    if (!text) {
      lastErr = new Error(`xKiro (${model}) trả về nội dung trống.`);
      continue;
    }
    try {
      return { json: extractJsonObject(text), model: data?.model || model };
    } catch (parseErr) {
      lastErr = parseErr;
      continue;
    }
  }

  throw lastErr || new Error("Không kết nối được model xKiro.");
}

// ===== Kiro AWS Multi-Protocol Engine (OpenAI /v1/chat/completions + Anthropic /v1/messages + AWS Bedrock ABSK) =====
const BEDROCK_MODEL_ALIAS = {
  "claude-sonnet-4-5": "us.anthropic.claude-sonnet-4-5-20250929-v1:0",
  "claude-sonnet-4-5-20250929": "us.anthropic.claude-sonnet-4-5-20250929-v1:0",
  "claude-haiku-4-5": "us.anthropic.claude-haiku-4-5-20251001-v1:0",
  "claude-haiku-4-5-20251001": "us.anthropic.claude-haiku-4-5-20251001-v1:0",
  "claude-sonnet-4-20250514": "us.anthropic.claude-sonnet-4-20250514-v1:0",
  "claude-opus-4-5": "us.anthropic.claude-opus-4-5-20251101-v1:0",
  "claude-3-7-sonnet-20250219": "us.anthropic.claude-3-7-sonnet-20250219-v1:0",
  "claude-3-5-sonnet-20241022": "us.anthropic.claude-3-5-sonnet-20241022-v2:0",
  "claude-3-5-haiku-20241022": "us.anthropic.claude-3-5-haiku-20241022-v1:0"
};

const resolvedKiroAwsProtoByBase = new Map();

function normalizeKiroAwsBase(rawUrl) {
  let u = String(rawUrl || "").trim().replace(/\/+$/, "");
  u = u.replace(/\/chat\/completions$/i, "").replace(/\/messages$/i, "");
  return u;
}

function buildKiroAwsEndpointCandidates(cleanBase, proto) {
  const hasV1 = /\/v\d+$/i.test(cleanBase) || /\/anthropic$/i.test(cleanBase);
  if (proto === "anthropic") {
    return hasV1 ? [`${cleanBase}/messages`] : [`${cleanBase}/v1/messages`, `${cleanBase}/messages`];
  }
  return hasV1
    ? [`${cleanBase}/chat/completions`]
    : [`${cleanBase}/v1/chat/completions`, `${cleanBase}/chat/completions`];
}

async function callBedrockConverseJson(prompt, apiKey, modelId, region, baseUrl, temperature, timeoutMs, maxTokens) {
  const cleanReg = String(region || "us-east-1").trim() || "us-east-1";
  let host = `https://bedrock-runtime.${cleanReg}.amazonaws.com`;
  if (baseUrl && /amazonaws\.com/i.test(baseUrl)) {
    host = String(baseUrl).trim().replace(/\/+$/, "").replace(/\/model\/.*$/i, "");
  }
  const resolvedModel = BEDROCK_MODEL_ALIAS[modelId] || modelId || "us.anthropic.claude-sonnet-4-5-20250929-v1:0";
  const url = `${host}/model/${encodeURIComponent(resolvedModel)}/converse`;
  const sysPrompt =
    "You are a precise JSON API. Always reply with valid JSON only, no markdown fences or extra commentary.";

  const res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        system: [{ text: sysPrompt }],
        messages: [{ role: "user", content: [{ text: prompt }] }],
        inferenceConfig: {
          maxTokens: maxTokens || 560,
          temperature
        }
      })
    },
    timeoutMs
  );

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      detail = errJson?.message || errJson?.error?.message || detail;
    } catch {
      // ignore
    }
    throw new Error(`Kiro AWS Bedrock (${resolvedModel}): ${detail}`);
  }

  const data = await res.json();
  const blocks = data?.output?.message?.content;
  const text = Array.isArray(blocks)
    ? blocks.map((b) => (typeof b?.text === "string" ? b.text : "")).join("").trim()
    : "";
  if (!text) {
    throw new Error(`Kiro AWS Bedrock (${resolvedModel}) trả về trống.`);
  }
  return { json: extractJsonObject(text), model: resolvedModel };
}

async function callKiroAwsJson(
  prompt,
  apiKey,
  modelId,
  baseUrl,
  protocol = "auto",
  region = "us-east-1",
  temperature = 0.6,
  timeoutMs = 9500,
  maxTokens = 560
) {
  const cleanKey = String(apiKey || "").trim();
  if (!cleanKey) {
    throw new Error("Chưa nhập Kiro AWS API Key.");
  }
  const cleanBase = normalizeKiroAwsBase(baseUrl);
  const targetModel = String(modelId || "").trim() || "claude-sonnet-4-5";

  // 1. Native AWS Bedrock Bearer Key (ABSK...) or bedrock-runtime.*.amazonaws.com
  const isBedrockDirect =
    protocol === "bedrock" ||
    /bedrock-runtime\.[a-z0-9-]+\.amazonaws\.com/i.test(cleanBase) ||
    (cleanKey.startsWith("ABSK") && !cleanBase);
  if (isBedrockDirect) {
    return callBedrockConverseJson(
      prompt,
      cleanKey,
      targetModel,
      region,
      cleanBase,
      temperature,
      timeoutMs,
      maxTokens
    );
  }

  if (!cleanBase) {
    throw new Error(
      "Vui lòng nhập Base URL của Kiro AWS Gateway (VD: http://127.0.0.1:8000/v1 hoặc https://your-kiro-api.com/v1), hoặc dùng key AWS Bedrock (ABSK...)."
    );
  }

  const sysPrompt =
    "You are a precise JSON API. Always reply with valid JSON only, no markdown fences or extra commentary.";
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${cleanKey}`,
    "x-api-key": cleanKey,
    "anthropic-version": "2023-06-01"
  };

  let protoOrder = ["openai", "anthropic"];
  if (protocol === "openai") {
    protoOrder = ["openai"];
  } else if (protocol === "anthropic") {
    protoOrder = ["anthropic"];
  } else {
    const cachedProto = resolvedKiroAwsProtoByBase.get(cleanBase);
    if (cachedProto) {
      protoOrder = cachedProto === "anthropic" ? ["anthropic", "openai"] : ["openai", "anthropic"];
    } else if (cleanKey.startsWith("ksk_") || cleanKey.startsWith("sk-ant-") || /\/anthropic$/i.test(cleanBase)) {
      protoOrder = ["anthropic", "openai"];
    }
  }

  let lastErr = null;
  for (const proto of protoOrder) {
    const endpoints = buildKiroAwsEndpointCandidates(cleanBase, proto);
    for (const ep of endpoints) {
      let res;
      try {
        const bodyObj =
          proto === "anthropic"
            ? {
                model: targetModel,
                max_tokens: maxTokens || 560,
                temperature,
                system: sysPrompt,
                messages: [{ role: "user", content: prompt }]
              }
            : {
                model: targetModel,
                max_tokens: maxTokens || 560,
                temperature,
                messages: [
                  { role: "system", content: sysPrompt },
                  { role: "user", content: prompt }
                ]
              };

        res = await fetchWithTimeout(
          ep,
          {
            method: "POST",
            headers,
            body: JSON.stringify(bodyObj)
          },
          timeoutMs
        );
      } catch (fetchErr) {
        lastErr = new Error(`Kiro AWS (${ep}): ${fetchErr?.message || fetchErr}`);
        continue;
      }

      if (res.status === 401 || res.status === 403) {
        let detail = `HTTP ${res.status}`;
        try {
          const j = await res.json();
          detail = j?.error?.message || j?.message || detail;
        } catch {
          // ignore
        }
        throw new Error(`Kiro AWS Key không hợp lệ hoặc hết hạn (${detail})`);
      }

      if (res.status === 404 || res.status === 405) {
        lastErr = new Error(`Kiro AWS (${ep}): HTTP ${res.status}`);
        continue;
      }

      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const j = await res.json();
          detail = j?.error?.message || j?.message || detail;
        } catch {
          // ignore
        }
        lastErr = new Error(`Kiro AWS (${targetModel}): ${detail}`);
        continue;
      }

      const data = await res.json();
      let text = "";
      if (proto === "anthropic" || Array.isArray(data?.content)) {
        text = Array.isArray(data?.content)
          ? data.content
              .filter((b) => b && (b.type === "text" || typeof b.text === "string"))
              .map((b) => String(b.text || ""))
              .join("")
              .trim()
          : "";
      } else {
        const msgContent = data?.choices?.[0]?.message?.content;
        text = Array.isArray(msgContent)
          ? msgContent.map((c) => c?.text || "").join("").trim()
          : String(msgContent || "").trim();
      }

      if (!text) {
        lastErr = new Error(`Kiro AWS (${targetModel}) trả về nội dung trống.`);
        continue;
      }

      resolvedKiroAwsProtoByBase.set(cleanBase, proto);
      return { json: extractJsonObject(text), model: data?.model || targetModel, protocol: proto };
    }
  }

  throw lastErr || new Error("Không kết nối được Kiro AWS — hãy kiểm tra Base URL & API Key.");
}

async function handleTestKiroAws(payload) {
  const apiKey = String(payload?.apiKey || "").trim();
  const baseUrl = String(payload?.baseUrl || "").trim();
  const model = String(payload?.model || "").trim() || "claude-sonnet-4-5";
  const protocol = String(payload?.protocol || "auto").trim();
  const region = String(payload?.region || "us-east-1").trim();

  if (!apiKey) {
    return { ok: false, error: "Vui lòng dán Kiro AWS API Key trước khi Test." };
  }

  let fetchedModels = [];
  const cleanBase = normalizeKiroAwsBase(baseUrl);
  if (cleanBase && !/bedrock-runtime/i.test(cleanBase)) {
    const modelUrls = /\/v\d+$/i.test(cleanBase)
      ? [`${cleanBase}/models`]
      : [`${cleanBase}/v1/models`, `${cleanBase}/models`];
    for (const mUrl of modelUrls) {
      try {
        const mRes = await fetchWithTimeout(
          mUrl,
          {
            method: "GET",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "x-api-key": apiKey,
              "anthropic-version": "2023-06-01"
            }
          },
          6000
        );
        if (mRes.ok) {
          const mData = await mRes.json();
          const raw = Array.isArray(mData?.data)
            ? mData.data
            : Array.isArray(mData?.models)
              ? mData.models
              : [];
          fetchedModels = raw.map((m) => String(m?.id || m?.name || m || "").trim()).filter(Boolean);
          if (fetchedModels.length) {
            chrome.storage.local.set({ kiroAwsModels: fetchedModels });
            break;
          }
        }
      } catch {
        // ignore /models failure on strict Anthropic-only gateways
      }
    }
  }

  try {
    const chosenModel = String(payload?.model || "").trim() || fetchedModels[0] || "claude-sonnet-4-5";
    const out = await callKiroAwsJson(
      'Translate "Chào bạn, rất vui được làm quen!" into natural friendly English. Return strict JSON: {"translatedText": "..."}',
      apiKey,
      chosenModel,
      baseUrl,
      protocol,
      region,
      0.3,
      16000,
      200
    );
    return {
      ok: true,
      model: out.model,
      protocol: out.protocol || (apiKey.startsWith("ABSK") ? "bedrock" : protocol),
      sample: String(out.json?.translatedText || "Hey there, nice to meet you!"),
      models: fetchedModels
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || err), models: fetchedModels };
  }
}

function resolveActiveProvider(cfg) {
  const pref = cfg.aiProvider;
  if (pref === "kiro_aws" && cfg.kiroAwsApiKey) return "kiro_aws";
  if (pref === "xkiro" && cfg.xkiroApiKey) return "xkiro";
  if (pref === "gemini" && cfg.geminiApiKey) return "gemini";
  if (cfg.kiroAwsApiKey) return "kiro_aws";
  if (cfg.xkiroApiKey) return "xkiro";
  if (cfg.geminiApiKey) return "gemini";
  return pref || "xkiro";
}

function hasAnyAiKey(cfg) {
  return Boolean(cfg.kiroAwsApiKey || cfg.xkiroApiKey || cfg.geminiApiKey);
}

async function callActiveAiJson(
  prompt,
  cfg,
  temperature = 0.6,
  { isBatch = false, compact = false, maxTokens: customMaxTokens = 0 } = {}
) {
  const isLongGen = isBatch || customMaxTokens >= 800;
  const xkiroTimeout = compact ? 5500 : isLongGen ? 11000 : 8000;
  const kiroAwsTimeout = compact ? 6500 : isLongGen ? 13000 : 9500;
  const geminiTimeout = compact ? 6500 : isLongGen ? 12500 : 9500;
  const maxTokens = customMaxTokens || (compact ? 260 : isBatch ? 1100 : 560);
  const gemOpts = { fastLiteFirst: Boolean(isBatch || compact), maxTokens };

  const active = resolveActiveProvider(cfg);
  const order = [active, "kiro_aws", "xkiro", "gemini"].filter(
    (v, idx, arr) =>
      arr.indexOf(v) === idx &&
      ((v === "kiro_aws" && cfg.kiroAwsApiKey) ||
        (v === "xkiro" && cfg.xkiroApiKey) ||
        (v === "gemini" && cfg.geminiApiKey))
  );

  let lastErr = null;
  for (const prov of order) {
    try {
      if (prov === "kiro_aws") {
        const out = await callKiroAwsJson(
          prompt,
          cfg.kiroAwsApiKey,
          cfg.kiroAwsModel,
          cfg.kiroAwsBaseUrl,
          cfg.kiroAwsProtocol,
          cfg.kiroAwsRegion,
          temperature,
          kiroAwsTimeout,
          maxTokens
        );
        return { ...out, providerLabel: `kiro-aws (${out.model})` };
      }
      if (prov === "xkiro") {
        const out = await callXkiroJson(
          prompt,
          cfg.xkiroApiKey,
          cfg.xkiroModel,
          cfg.xkiroBaseUrl,
          temperature,
          xkiroTimeout,
          maxTokens
        );
        return { ...out, providerLabel: `xkiro (${out.model})` };
      }
      if (prov === "gemini") {
        const out = await callGeminiJson(
          prompt,
          cfg.geminiApiKey,
          cfg.geminiModel,
          temperature,
          geminiTimeout,
          gemOpts
        );
        return { ...out, providerLabel: `gemini (${out.model})` };
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error("Chưa cấu hình API Key AI hợp lệ.");
}

async function translateViaGemini(text, sourceLang, targetLang, cfg, chatContext = "", opts = {}) {
  const targetName = LANG_NAMES[targetLang] || targetLang;
  const sourceName =
    sourceLang && sourceLang !== "auto" ? LANG_NAMES[sourceLang] || sourceLang : "auto-detected language";
  const toneDesc = TONE_PROMPTS[cfg.aiTone] || TONE_PROMPTS.friendly;
  const persona = cfg.aiPersona ? `User persona: ${cfg.aiPersona}\n` : "";
  const glossaryBlock = formatGlossaryBlock(cfg.glossary);
  const isToVietnamese = targetLang === "vi";
  const pronounBlock = formatPronounAndNoteBlock(opts.pronounStyle, opts.contactNote, isToVietnamese);
  const ctxBlock = chatContext
    ? `Recent conversation context ([Them] = other person/customer, [Me] = Vietnamese user — USE THIS to resolve pronouns, topics, and speaker roles accurately!):\n${chatContext}\n\n`
    : "";

  const prompt = isToVietnamese
    ? `You are an elite multilingual chat translator who specializes in natural spoken Vietnamese.\n` +
      `${glossaryBlock}` +
      `${pronounBlock}` +
      `${ctxBlock}` +
      `Translate the foreign chat message below into natural, vivid spoken Vietnamese (NOT stiff Google-Translate Vietnamese).\n` +
      `Rules:\n` +
      `- Understand internet slang, abbreviations (lol, wyd, ngl, hmu, btw, wkwk, 555, jajajaja, etc.), sarcasm, and cultural nuance.\n` +
      `- Use the conversation context and any locked pronoun rule above to resolve pronouns & references accurately.\n` +
      `- If the message contains slang or an idiom worth knowing, put a super short Vietnamese note in "nuanceNote" (otherwise "").\n` +
      `- Detect the original ISO 639-1 language code ("detectedLang", e.g. "en", "es", "th", "id", "ja", "ko", "zh-CN", "ar", "pt", "ru", "fr", "de", "tr", "tl", "ms", "vi").\n` +
      `Return strict JSON: {"translatedText": "...", "detectedLang": "...", "nuanceNote": "..."}\n\n` +
      `Message:\n"""${text}"""`
    : `You are an elite native-level bilingual chat localizer.\n` +
      `${persona}` +
      `${glossaryBlock}` +
      `${pronounBlock}` +
      `${ctxBlock}` +
      `Translate and localize the message below from ${sourceName} into ${targetName}.\n` +
      `Style: ${toneDesc}.\n` +
      `Critical Localization Rules:\n` +
      `- Deeply understand Vietnamese slang, Southern/Northern dialect & Telex typos (e.g. "zạy/vậy", "nhóc con" -> could be a cute pet/baby/person depending on chat context!, "ko/không", "hong/không", "đc/được", "quá trời", "xỉu", "dễ thương quá zạy", "rảnh ko", "ngủ ngon nha").\n` +
      `- Preserve Vietnamese warmth, politeness & locked relationship pronouns naturally in the target language (e.g., "em / anh + ạ" -> in Thai use warm polite particles "คะ/ค่ะ/นะคะ" and "พี่" for "anh", NEVER stiff "ฉัน/คุณ"; in Korean use natural 해요체 / 오빠 when locked to Em-Anh; in English use warm casual tone without stiff phrasing; in Indonesian use "kak/aku/kamu").\n` +
      `- NEVER translate word-for-word awkwardly! Sound 100% like an authentic native speaker of ${targetName} texting.\n` +
      `- Keep emojis, @mentions, and emotional warmth intact.\n` +
      (opts.compact
        ? `Return strict JSON: {"translatedText": "...", "detectedLang": "..."}\n\n`
        : `- Provide:\n` +
          `  1. "translatedText": the BEST primary natural version in ${targetName}.\n` +
          `  2. "altText": a second alternative phrasing (slightly more expressive/playful or shorter) in ${targetName}.\n` +
          `  3. "backVi": honest Vietnamese back-translation of "translatedText" (respecting locked Vietnamese pronouns!) so the Vietnamese sender can verify 100% what the foreign person will actually understand.\n` +
          `  4. "detectedLang": ISO 639-1 code of the input text.\n` +
          `Return strict JSON: {"translatedText": "...", "altText": "...", "backVi": "...", "detectedLang": "..."}\n\n`) +
      `Message:\n"""${text}"""`;

  const { json, providerLabel } = await callActiveAiJson(prompt, cfg, opts.compact ? 0.45 : 0.62, {
    compact: Boolean(opts.compact)
  });
  const translatedText = String(json?.translatedText || "").trim();
  const detectedLang = String(json?.detectedLang || sourceLang || "auto").trim();
  if (!translatedText) {
    throw new Error("AI dịch ra chuỗi rỗng.");
  }
  return {
    translatedText,
    altText: String(json?.altText || "").trim(),
    backVi: String(json?.backVi || "").trim(),
    nuanceNote: String(json?.nuanceNote || "").trim(),
    detectedLang,
    provider: providerLabel
  };
}

async function translateBatchViaGemini(items, cfg, chatContext = "", opts = {}) {
  const glossaryBlock = formatGlossaryBlock(cfg.glossary);
  const pronounBlock = formatBatchTwoWayPronounBlock(opts.pronounStyle, opts.contactNote);
  const ctxBlock = chatContext
    ? `Recent chat context ([Them] = chat partner, [Me] = Vietnamese user):\n${chatContext}\n\n`
    : "";
  const numbered = items
    .map((it, idx) => {
      const roleTag = it.speaker === "me" ? "[Me - sent by user]" : "[Them - received from partner]";
      return `${idx} ${roleTag}: ${JSON.stringify(it.text)}`;
    })
    .join("\n");
  const prompt =
    `You are an elite multilingual chat translator translating BOTH incoming ([Them]) and outgoing ([Me]) foreign chat bubbles into natural spoken Vietnamese so the Vietnamese user ([Me]) can read the entire 2-way conversation clearly.\n` +
    `${glossaryBlock}` +
    `${pronounBlock}` +
    `${ctxBlock}` +
    `For EACH numbered message below:\n` +
    `- Pay attention to whether the bubble belongs to [Them - received from partner] or [Me - sent by user] so Vietnamese pronouns ("anh/em/chị/mình/bạn") match the speaker's direction naturally!\n` +
    `- Detect its ISO 639-1 language code ("detectedLang") and translate it into natural, fluent spoken Vietnamese ("translatedText", understanding slang like lol, wyd, wkwk, 555, jaja, etc. — never robotic!).\n` +
    `- If a message is already Vietnamese, set "detectedLang": "vi" and repeat it unchanged.\n` +
    `Return strict JSON: {"items": [{"idx": 0, "detectedLang": "en", "translatedText": "..."}]}\n\n` +
    `Messages:\n${numbered}`;

  const { json, providerLabel } = await callActiveAiJson(prompt, cfg, 0.35, { isBatch: true });
  const out = Array.isArray(json?.items) ? json.items : [];
  const map = new Map();
  for (const row of out) {
    if (row && typeof row.idx === "number" && typeof row.translatedText === "string") {
      map.set(row.idx, {
        translatedText: row.translatedText.trim(),
        detectedLang: String(row.detectedLang || "auto").trim(),
        provider: providerLabel
      });
    }
  }
  return map;
}

async function suggestRepliesViaGemini(clientMessage, targetLang, cfg, chatContext = "", opts = {}) {
  if (!hasAnyAiKey(cfg)) {
    return {
      ok: false,
      error:
        cfg.aiProvider === "kiro_aws"
          ? "Chưa nhập Kiro AWS API Key — bấm vào icon ChatTrans trên thanh Chrome để dán key nhé!"
          : cfg.aiProvider === "xkiro"
            ? "Chưa nhập xKiro API Key — bấm vào icon ChatTrans trên thanh Chrome để dán key nhé!"
            : "Chưa nhập Gemini API Key — bấm vào icon ChatTrans trên thanh Chrome để dán key miễn phí nhé!"
    };
  }
  const explicitMsg = String(clientMessage || "").trim();
  const lastThemText = String(opts.lastThemText || "").trim();
  const targetCustomerMsg = explicitMsg || lastThemText;
  const ctx = String(chatContext || "").trim();

  if (!targetCustomerMsg && !ctx) {
    return { ok: false, error: "Chưa có tin nhắn của khách trong khung chat để gợi ý." };
  }

  const targetName = LANG_NAMES[targetLang] || targetLang;
  const toneDesc = TONE_PROMPTS[cfg.aiTone] || TONE_PROMPTS.friendly;
  const persona = cfg.aiPersona ? `Sender ([Me]) persona: ${cfg.aiPersona}\n` : "";
  const glossaryBlock = formatGlossaryBlock(cfg.glossary);
  const pronounBlock = formatPronounAndNoteBlock(opts.pronounStyle, opts.contactNote, false);

  const focusMsg = targetCustomerMsg
    ? `Customer's ([Them]) latest message that [Me] MUST reply to (IMPORTANT: reply to THIS message from [Them], NEVER reply to [Me]'s own messages even if [Me] spoke last!):\n"""${targetCustomerMsg}"""\n`
    : `Find the latest message from [Them] (or [@viewer]) in the chat history below and craft [Me]'s reply to [Them] (NEVER reply to [Me]'s own message!).\n`;
  const ctxBlock = ctx
    ? `Recent chat history (oldest -> newest, where [Them]/[@viewer] = customer/viewer and [Me] = you):\n${ctx}\n\n`
    : "";

  const prompt =
    `You are an expert multilingual charm & conversation coach helping a Vietnamese user ([Me]) reply naturally to an international person ([Them]).\n` +
    `${persona}` +
    `${glossaryBlock}` +
    `${pronounBlock}` +
    `${ctxBlock}` +
    `${focusMsg}` +
    `Tasks:\n` +
    `1. Detect [Them]'s language ISO code ("detectedLang") and translate [Them]'s latest message into natural Vietnamese ("incomingVi").\n` +
    `2. Decide reply language ("replyLang"): match [Them]'s language if non-Vietnamese; otherwise use ${targetName}.\n` +
    `3. Craft 3 genuinely natural, human-sounding, context-aware reply options from [Me] to [Them] in "replyLang" using ${toneDesc} (strictly honoring any locked pronoun/honorific rules above):\n` +
    `   - Option 1: Warm & directly continues the exact topic [Them] mentioned\n` +
    `   - Option 2: Engaging open question that keeps the conversation flowing naturally\n` +
    `   - Option 3: Short, witty / playful / charming reaction\n` +
    `4. For each reply, include a concise Vietnamese tag ("label") and natural Vietnamese meaning ("vi", strictly using the locked Vietnamese pronouns if specified).\n` +
    `Return strict JSON:\n` +
    `{"detectedLang": "...", "replyLang": "...", "incomingVi": "...", "suggestions": [{"label": "...", "reply": "...", "vi": "..."}]}`;

  try {
    const { json, providerLabel } = await callActiveAiJson(prompt, cfg, 0.75, { maxTokens: 900 });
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
      return { ok: false, error: "AI chưa tạo được gợi ý, thử lại nhé." };
    }
    return {
      ok: true,
      detectedLang: String(json?.detectedLang || "auto").trim(),
      replyLang: String(json?.replyLang || targetLang || "en").trim(),
      incomingVi: String(json?.incomingVi || "").trim(),
      suggestions,
      provider: providerLabel
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

async function suggestVipIcebreaker(dossier, targetLang, cfg, opts = {}) {
  if (!hasAnyAiKey(cfg)) {
    return {
      ok: false,
      error:
        cfg.aiProvider === "kiro_aws"
          ? "Chưa nhập Kiro AWS API Key — bấm vào icon ChatTrans trên thanh Chrome để dán key nhé!"
          : cfg.aiProvider === "xkiro"
            ? "Chưa nhập xKiro API Key — bấm vào icon ChatTrans trên thanh Chrome để dán key nhé!"
            : "Chưa nhập Gemini API Key — bấm vào icon ChatTrans trên thanh Chrome để dán key miễn phí nhé!"
    };
  }
  if (!dossier || typeof dossier !== "object") {
    return { ok: false, error: "Chưa có dữ liệu Hồ sơ Đại Gia VIP." };
  }

  const targetName = LANG_NAMES[targetLang] || targetLang;
  const toneDesc = TONE_PROMPTS[cfg.aiTone] || TONE_PROMPTS.warm;
  const persona = cfg.aiPersona ? `Sender ([Me]) persona: ${cfg.aiPersona}\n` : "";
  const glossaryBlock = formatGlossaryBlock(cfg.glossary);
  const mergedNote = [opts.contactNote, dossier.note].map((s) => String(s || "").trim()).filter(Boolean).join(" | ");
  const pronounBlock = formatPronounAndNoteBlock(opts.pronounStyle, mergedNote, false);

  const aiInsight = dossier.aiInsight || dossier.ai_insight || null;
  const profileLines = [
    `- Username: @${dossier.u || ""}`,
    dossier.n ? `- Display Name: ${dossier.n}` : "",
    dossier.cc ? `- Country/Region: ${dossier.cc}` : "",
    dossier.gender ? `- Gender: ${dossier.gender}` : "",
    dossier.lv ? `- TikTok Wealth/Gifter Level: Lv.${dossier.lv}` : "",
    dossier.idols ? `- Supported LIVE Creator / Idol(s): ${dossier.idols}` : "",
    dossier.gift ? `- Notable Gift / Moment in Stream: ${dossier.gift}` : "",
    dossier.bio ? `- Profile Bio / Vibe: ${dossier.bio}` : "",
    aiInsight?.persona_tag ? `- Psychographic Archetype: ${aiInsight.persona_tag}` : "",
    aiInsight?.vibe_summary ? `- Whale Taste & Personality: ${aiInsight.vibe_summary}` : "",
    aiInsight?.best_approach ? `- Recommended Approach Strategy: ${aiInsight.best_approach}` : ""
  ]
    .filter(Boolean)
    .join("\n");

  const prompt =
    `You are an elite VIP relationship & social charisma coach for TikTok LIVE creators and talent managers.\n` +
    `${persona}` +
    `${glossaryBlock}` +
    `${pronounBlock}` +
    `VIP Supporter Dossier:\n${profileLines}\n\n` +
    `Goal: Craft 3 irresistible, 100% authentic, non-robotic first-message / icebreaker DMs in ${targetName} (style: ${toneDesc}).\n` +
    `CRITICAL VIP ETIQUETTE RULES:\n` +
    `- Sound like a real, warm, high-EQ native speaker of ${targetName} — NEVER sound like a marketing template, bot, or beggar!\n` +
    `- NEVER mention exact coin amounts or ask for gifts/money! If referencing their support or ${dossier.idols || "the LIVE stream"}, thank them gracefully for the awesome energy/vibe they brought to the LIVE.\n` +
    `- Subtly personalize using their display name (if natural, not awkward full symbols), bio/interests, country culture, or the idol stream they visited.\n` +
    `- Strictly honor any locked pronoun/honorific rule above (e.g. พี่/ค่ะ, 오빠, warm English, etc.).\n` +
    `- Provide 3 distinct angles:\n` +
    `  1. Warm & appreciative connection referencing the LIVE stream / @idol energy\n` +
    `  2. Charming, natural icebreaker question inspired by their bio, vibe, or culture\n` +
    `  3. Short, playful, high-status friendly greeting that feels effortless and easy to reply to\n` +
    `- For each option, provide a short Vietnamese tag ("label") and natural Vietnamese translation ("vi").\n` +
    `Return strict JSON:\n` +
    `{"replyLang": "${targetLang}", "suggestions": [{"label": "...", "reply": "...", "vi": "..."}]}`;

  try {
    const { json, providerLabel } = await callActiveAiJson(prompt, cfg, 0.78, { maxTokens: 900 });
    const suggestions = Array.isArray(json?.suggestions)
      ? json.suggestions
          .filter((s) => s && typeof s.reply === "string" && s.reply.trim())
          .slice(0, 3)
          .map((s) => ({
            label: String(s.label || "👑 Chào VIP").trim(),
            reply: String(s.reply || "").trim(),
            vi: String(s.vi || "").trim()
          }))
      : [];
    if (!suggestions.length) {
      return { ok: false, error: "AI chưa tạo được câu chào VIP, thử lại nhé." };
    }
    return {
      ok: true,
      replyLang: String(json?.replyLang || targetLang || "en").trim(),
      suggestions,
      provider: providerLabel
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

function inferReplyLangFromCountry(cc, textHint = "") {
  const up = String(cc || "").trim().toUpperCase();
  if (up === "TH") return "th";
  if (up === "ID") return "id";
  if (up === "KR") return "ko";
  if (up === "JP") return "ja";
  if (up === "CN" || up === "TW" || up === "CN/TW" || up === "HK") return "zh-CN";
  if (["ES", "ES/LATAM", "MX", "CO", "AR", "CL", "PE"].includes(up)) return "es";
  if (["BR", "BR/PT", "PT"].includes(up)) return "pt";
  if (up === "FR") return "fr";
  if (up === "DE") return "de";
  if (["RU", "UA", "RU/UA", "KZ"].includes(up)) return "ru";
  if (["ME/AR", "SA", "AE", "QA", "KW", "EG"].includes(up)) return "ar";
  if (/[\u0E00-\u0E7F]/.test(textHint)) return "th";
  if (/[\uAC00-\uD7AF]/.test(textHint)) return "ko";
  if (/[\u3040-\u30FF]/.test(textHint)) return "ja";
  if (/[\u4E00-\u9FFF]/.test(textHint)) return "zh-CN";
  if (/[\u0600-\u06FF]/.test(textHint)) return "ar";
  if (/[\u0400-\u04FF]/.test(textHint)) return "ru";
  return "en";
}

async function analyzeWhaleProfileViaAi(rawDetail, cfg, fallbackLang = "") {
  if (!hasAnyAiKey(cfg)) {
    return {
      ok: false,
      error:
        cfg.aiProvider === "kiro_aws"
          ? "Chưa nhập Kiro AWS API Key trong ChatTrans AI."
          : cfg.aiProvider === "xkiro"
            ? "Chưa nhập xKiro API Key trong ChatTrans AI."
            : "Chưa nhập Gemini API Key trong ChatTrans AI."
    };
  }
  if (!rawDetail || typeof rawDetail !== "object") {
    return { ok: false, error: "Thiếu dữ liệu hồ sơ Đại Gia." };
  }

  const username = String(rawDetail.username || rawDetail.u || "").replace(/^@+/, "").trim();
  const nickname = String(rawDetail.nickname || rawDetail.n || username).trim();
  const cc = String(rawDetail.detected_country || rawDetail.cc || "").trim().toUpperCase();
  const gender = String(rawDetail.gender || "unknown").trim();
  const lv = Number(rawDetail.gifter_level ?? rawDetail.lv ?? 0) || 0;
  const totalCoins = Number(rawDetail.total_coins ?? rawDetail.coins ?? 0) || 0;
  const totalDrops = Number(rawDetail.total_drops ?? rawDetail.drops ?? 0) || 0;
  const totalGifts = Number(rawDetail.total_gifts ?? 0) || 0;
  const activeDays = Number(rawDetail.active_days ?? rawDetail.activeDays ?? 0) || 0;
  const followers = rawDetail.follower_count ?? rawDetail.followers ?? null;
  const following = rawDetail.following_count ?? null;
  const bio = String(rawDetail.bio || "").trim();
  const contactInBio = String(rawDetail.contact_in_bio || "").trim();
  const note = String(rawDetail.note || "").trim();

  const byIdolList = Array.isArray(rawDetail.by_idol)
    ? rawDetail.by_idol
        .slice(0, 6)
        .map((x) => `@${x.idol_username} (${x.total_coins} xu, ${x.drops} lượt)`)
        .join(", ")
    : String(rawDetail.idols || "").trim();

  const byGiftList = Array.isArray(rawDetail.by_gift)
    ? rawDetail.by_gift
        .slice(0, 6)
        .map((g) => `${g.gift_name} x${g.total_qty} (${g.total_coins} xu)`)
        .join(", ")
    : String(rawDetail.gift || "").trim();

  const peakHoursStr = Array.isArray(rawDetail.peak_hours)
    ? rawDetail.peak_hours.slice(0, 4).join(", ")
    : String(rawDetail.peakHours || "").trim();

  const inferredLang = inferReplyLangFromCountry(cc, `${nickname} ${bio}`) || fallbackLang || "en";
  const targetLangName = LANG_NAMES[inferredLang] || inferredLang;
  const avgDrop = totalDrops > 0 ? Math.round(totalCoins / totalDrops) : totalCoins;

  const prompt =
    `You are an elite TikTok LIVE Whale Behavioral Psychologist & VIP Relationship Strategist.\n` +
    `Analyze this real TikTok LIVE supporter's behavioral dossier and produce a sharp, practical Vietnamese psychographic strategy card + 1 authentic native icebreaker DM.\n\n` +
    `WHALE DOSSIER:\n` +
    `- Username: @${username}\n` +
    `- Display Name: ${nickname}\n` +
    `- Country/Region: ${cc || "International"} | Target Language: ${targetLangName} (${inferredLang})\n` +
    `- Estimated Gender: ${gender}\n` +
    `- Gifter Wealth Level: ${lv ? `Lv.${lv}` : "Unknown"}\n` +
    `- Observed Spend: ${totalCoins.toLocaleString("en-US")} coins across ${totalDrops || 1} drops (${totalGifts || 1} total gifts, avg ~${avgDrop} coins/drop, active ${activeDays || 1} days)\n` +
    `- Followers / Following: ${followers ?? "unknown"} followers / ${following ?? "unknown"} following\n` +
    `- Supported LIVE Idol Rooms: ${byIdolList || "N/A"}\n` +
    `- Favorite Gifts Sent: ${byGiftList || "N/A"}\n` +
    `- Peak Online Hours: ${peakHoursStr || "N/A"}\n` +
    `- Bio: ${bio || "(empty)"}\n` +
    `- External Contact in Bio: ${contactInBio || "(none)"}\n` +
    (note ? `- Team CRM Note: ${note}\n` : "") +
    `\nANALYSIS INSTRUCTIONS:\n` +
    `1. "persona_tag": A punchy 1-line Vietnamese badge with 1 emoji summarizing their spender archetype & vibe (max 44 chars, e.g. "🦈 Cá Mập Đêm Khuya · Đập Dứt Khoát" or "🐋 Đại Gia Kín Tiếng · Gu Nhóm Nhảy").\n` +
    `2. "vibe_summary": 2 concise, insightful Vietnamese sentences explaining their taste in LIVE rooms (@idols), gifting habit (big single drops vs combo spam, loyal vs multi-room explorer), and account profile (e.g. low-follower private spender = high DM reply chance vs creator).\n` +
    `3. "best_approach": 1-2 actionable Vietnamese sentences on HOW to talk to them (tone, Vietnamese pronoun mapping, what topic/vibe to compliment, and NEVER mentioning exact coin counts or begging).\n` +
    `4. "recommended_pronoun": Choose best fit from ["em-anh", "em-chi", "minh-ban", "anh-em"].\n` +
    `5. "recommended_tone": Choose best fit from ["warm", "friendly", "professional", "casual"].\n` +
    `6. "golden_timing": 1 short Vietnamese line pointing out the best hours/moment to message them based on Peak Online Hours & timezone.\n` +
    `7. "opening_hook": 1 irresistible, 100% natural native-speaker first DM in ${targetLangName} (${inferredLang}) tailored to this exact person (subtle nod to @idol stream vibe or their bio/culture, warm & high-EQ, easy to reply to, ZERO mention of coins/money).\n` +
    `8. "opening_hook_vi": Natural Vietnamese translation of opening_hook.\n\n` +
    `Return strict JSON only:\n` +
    `{"persona_tag":"...","vibe_summary":"...","best_approach":"...","recommended_pronoun":"em-anh","recommended_tone":"warm","golden_timing":"...","opening_hook":"...","opening_hook_vi":"...","reply_lang":"${inferredLang}"}`;

  try {
    const { json, providerLabel } = await callActiveAiJson(prompt, cfg, 0.65, { maxTokens: 950 });
    if (!json || typeof json !== "object" || !String(json.vibe_summary || "").trim()) {
      return { ok: false, error: "AI chưa trả về đúng định dạng phân tích Gu Đại Gia." };
    }
    const validPronouns = new Set(["em-anh", "em-chi", "minh-ban", "anh-em"]);
    const validTones = new Set(["warm", "friendly", "professional", "casual"]);
    const recPronoun = String(json.recommended_pronoun || "").trim().toLowerCase();
    const recTone = String(json.recommended_tone || "").trim().toLowerCase();

    const insight = {
      persona_tag: String(json.persona_tag || "👑 Đại Gia Quốc Tế · Tiềm Năng").trim(),
      vibe_summary: String(json.vibe_summary || "").trim(),
      best_approach: String(json.best_approach || "").trim(),
      recommended_pronoun: validPronouns.has(recPronoun) ? recPronoun : "em-anh",
      recommended_tone: validTones.has(recTone) ? recTone : "warm",
      golden_timing: String(json.golden_timing || peakHoursStr || "Nhắn ngay khi khách vừa tương tác trên LIVE").trim(),
      opening_hook: String(json.opening_hook || "").trim(),
      opening_hook_vi: String(json.opening_hook_vi || "").trim(),
      reply_lang: String(json.reply_lang || inferredLang).trim(),
      provider: providerLabel,
      updated_at: new Date().toISOString()
    };

    // Also cache inside local VIP dossier if username is present!
    if (username) {
      await handleSaveVipDossier({
        uid: String(rawDetail.user_id || rawDetail.uid || "").trim(),
        u: username,
        n: nickname,
        lv,
        coins: totalCoins,
        gift: byGiftList.split(",")[0] || "",
        idols: Array.isArray(rawDetail.by_idol)
          ? rawDetail.by_idol.map((x) => x.idol_username).slice(0, 4).join(", ")
          : byIdolList,
        cc,
        gender,
        bio,
        note,
        aiInsight: insight
      }).catch(() => {});
    }

    return { ok: true, insight, provider: providerLabel };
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

  const res = await fetchWithTimeout(url, { method: "GET" }, 8000);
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
  const res = await fetchWithTimeout(url, { method: "GET" }, 8000);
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

async function translateBatchViaGoogleFast(texts) {
  if (!texts.length) return [];
  if (texts.length === 1) {
    const r = await translateViaGoogle(texts[0], "auto", "vi");
    return [r];
  }
  const SEP = "\n[[#]]\n";
  const joined = texts.map((t) => String(t || "").replace(/\[\[#\]\]/g, "")).join(SEP);
  if (joined.length <= 1800) {
    try {
      const url =
        "https://translate.googleapis.com/translate_a/single" +
        `?client=gtx&sl=auto&tl=vi&dt=t&q=${encodeURIComponent(joined)}`;
      const res = await fetchWithTimeout(url, { method: "GET" }, 5500);
      if (res.ok) {
        const data = await res.json();
        const segments = Array.isArray(data?.[0]) ? data[0] : [];
        const fullTranslated = segments
          .map((seg) => (Array.isArray(seg) && typeof seg[0] === "string" ? seg[0] : ""))
          .join("");
        const parts = fullTranslated.split(/\s*\[\[#\]\]\s*/);
        const detectedLang = typeof data?.[2] === "string" ? data[2] : "auto";
        if (parts.length === texts.length && parts.every((p) => p.trim().length > 0)) {
          return parts.map((p) => ({
            translatedText: p.trim(),
            detectedLang,
            provider: "google"
          }));
        }
      }
    } catch {
      // Fallback to parallel per-item GTX calls below
    }
  }
  return Promise.all(texts.map((t) => translateViaGoogle(t, "auto", "vi")));
}

async function handleTranslate(text, sourceLang = "auto", targetLang = "vi", opts = {}) {
  const clean = String(text || "").trim();
  if (!clean) {
    return { ok: false, error: "Không có nội dung để dịch." };
  }

  await ensureCacheLoaded();
  const cfg = await getAllConfig();
  const shouldUseAi =
    Boolean(cfg.useGemini) &&
    hasAnyAiKey(cfg) &&
    opts.preferFast !== true;
  const isCompact = Boolean(opts.compact);

  const activeProv = resolveActiveProvider(cfg);
  const mode = shouldUseAi
    ? activeProv === "kiro_aws"
      ? `kiro_aws:${cfg.kiroAwsModel}`
      : activeProv === "xkiro"
        ? `xkiro:${cfg.xkiroModel}`
        : `gemini:${cfg.geminiModel}`
    : "free";
  const tone = shouldUseAi ? cfg.aiTone : "std";
  const ctx = shouldUseAi ? String(opts.chatContext || "").trim() : "";
  const pronounStyle = shouldUseAi ? String(opts.pronounStyle || "auto").trim() : "auto";
  const contactNote = shouldUseAi ? String(opts.contactNote || "").trim() : "";
  const glossHash = shouldUseAi ? hashContext(cfg.glossary || "") : "";
  const aiGlossHash = hashContext(cfg.glossary || "");
  const extraHash = `${isCompact ? "c" : "f"}:${hashContext(ctx)}:${glossHash}:${pronounStyle}:${hashContext(contactNote)}`;
  const key = getCacheKey(clean, sourceLang, targetLang, mode, tone, extraHash);

  const isIncomingAutoVi = (!sourceLang || sourceLang === "auto") && targetLang === "vi";
  const isDefaultPronoun = (!pronounStyle || pronounStyle === "auto") && !contactNote;
  const canShareOutPhrase = !isIncomingAutoVi && clean.length <= 140 && !contactNote;
  const outFullPhraseKey = canShareOutPhrase
    ? getOutgoingPhraseSharedKey(clean, sourceLang, targetLang, mode, tone, pronounStyle, glossHash, false)
    : "";
  const outCompactPhraseKey =
    canShareOutPhrase && isCompact
      ? getOutgoingPhraseSharedKey(clean, sourceLang, targetLang, mode, tone, pronounStyle, glossHash, true)
      : "";

  if (!opts.bypassCache) {
    const exactHit = getCacheHit(key);
    if (exactHit) {
      return { ok: true, cached: true, ...exactHit };
    }
    if (canShareOutPhrase) {
      const fullPhraseHit = outFullPhraseKey ? getCacheHit(outFullPhraseKey) : null;
      if (fullPhraseHit) {
        return { ok: true, cached: true, ...fullPhraseHit };
      }
      if (isCompact && outCompactPhraseKey) {
        const compactPhraseHit = getCacheHit(outCompactPhraseKey);
        if (compactPhraseHit) {
          return { ok: true, cached: true, ...compactPhraseHit };
        }
      }
    }
    // Unified incoming auto -> vi cache: shares results with batch auto-translate in 0ms!
    if (isIncomingAutoVi && isDefaultPronoun) {
      if (shouldUseAi) {
        const sharedAiHit = getCacheHit(getIncomingViSharedKey(clean, true, aiGlossHash));
        if (sharedAiHit) {
          return { ok: true, cached: true, ...sharedAiHit };
        }
      } else {
        const sharedAiHit = getCacheHit(getIncomingViSharedKey(clean, true, aiGlossHash));
        if (sharedAiHit) {
          return { ok: true, cached: true, ...sharedAiHit };
        }
        const sharedFreeHit = getCacheHit(getIncomingViSharedKey(clean, false, ""));
        if (sharedFreeHit) {
          return { ok: true, cached: true, ...sharedFreeHit };
        }
      }
    }
  }

  if (!opts.bypassCache && inFlightTranslations.has(key)) {
    return inFlightTranslations.get(key);
  }

  const runPromise = (async () => {
    if (shouldUseAi) {
      try {
        const aiRes = await translateViaGemini(clean, sourceLang, targetLang, cfg, ctx, {
          pronounStyle,
          contactNote,
          compact: isCompact
        });
        setCache(key, aiRes);
        if (canShareOutPhrase) {
          if (!isCompact && outFullPhraseKey) {
            setCache(outFullPhraseKey, aiRes);
          } else if (isCompact && outCompactPhraseKey) {
            setCache(outCompactPhraseKey, aiRes);
          }
        }
        if (isIncomingAutoVi && isDefaultPronoun) {
          setCache(getIncomingViSharedKey(clean, true, aiGlossHash), aiRes);
        }
        return { ok: true, ...aiRes };
      } catch (aiErr) {
        try {
          const gRes = await translateViaGoogle(clean, sourceLang, targetLang);
          if (isIncomingAutoVi) {
            setCache(getIncomingViSharedKey(clean, false, ""), gRes);
          }
          return {
            ok: true,
            ...gRes,
            fallbackReason: String(aiErr?.message || aiErr)
          };
        } catch (gErr) {
          return {
            ok: false,
            error: `Lỗi AI (${aiErr?.message}) & Google (${gErr?.message})`
          };
        }
      }
    }

    try {
      const result = await translateViaGoogle(clean, sourceLang, targetLang);
      setCache(key, result);
      if (isIncomingAutoVi) {
        setCache(getIncomingViSharedKey(clean, false, ""), result);
      }
      return { ok: true, ...result };
    } catch (err1) {
      try {
        const fallback = await translateViaMyMemory(clean, sourceLang, targetLang);
        setCache(key, fallback);
        if (isIncomingAutoVi) {
          setCache(getIncomingViSharedKey(clean, false, ""), fallback);
        }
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

async function handleBatchAutoTranslate(rawItems, chatContext = "", opts = {}) {
  await ensureCacheLoaded();
  const cfg = await getAllConfig();
  const preferFast = Boolean(opts.preferFast);
  const useAi = !preferFast && Boolean(cfg.useGemini && hasAnyAiKey(cfg) && cfg.aiAutoChat !== false);
  const pronounStyle = String(opts.pronounStyle || "auto").trim().toLowerCase() || "auto";
  const contactNote = String(opts.contactNote || "").trim();
  const activeBatchProv = resolveActiveProvider(cfg);
  const mode = useAi
    ? activeBatchProv === "kiro_aws"
      ? `kiro_aws-batch:${cfg.kiroAwsModel}`
      : activeBatchProv === "xkiro"
        ? `xkiro-batch:${cfg.xkiroModel}`
        : `gemini-batch:${cfg.geminiModel}`
    : "free";
  const glossHash = useAi ? hashContext(cfg.glossary || "") : "";
  const aiGlossHash = hashContext(cfg.glossary || "");
  const normalizedList = Array.isArray(rawItems)
    ? rawItems.map((item) =>
        item && typeof item === "object"
          ? {
              text: String(item.text || "").trim(),
              speaker: item.speaker === "me" ? "me" : "them"
            }
          : { text: String(item || "").trim(), speaker: "them" }
      )
    : [];
  const results = new Array(normalizedList.length).fill(null);

  const uniqueMisses = [];
  const sigToMiss = new Map();

  for (let i = 0; i < normalizedList.length; i++) {
    const { text: clean, speaker } = normalizedList[i];
    if (!clean) continue;

    const sharedKey = getBubbleViSharedKey(clean, speaker, pronounStyle, useAi, glossHash);
    const legacyKey =
      speaker === "them" && pronounStyle === "auto"
        ? getCacheKey(clean, "auto", "vi", mode, "std", glossHash)
        : "";
    const hit =
      getCacheHit(sharedKey) ||
      (!useAi
        ? getCacheHit(getBubbleViSharedKey(clean, speaker, pronounStyle, true, aiGlossHash))
        : null) ||
      (legacyKey ? getCacheHit(legacyKey) : null);

    if (hit) {
      results[i] = { ok: true, cached: true, ...hit };
      continue;
    }
    const dedupSig = `${speaker}|${clean}`;
    if (sigToMiss.has(dedupSig)) {
      sigToMiss.get(dedupSig).indices.push(i);
    } else {
      const entry = { indices: [i], text: clean, speaker, sharedKey, legacyKey };
      sigToMiss.set(dedupSig, entry);
      uniqueMisses.push(entry);
    }
  }

  if (!uniqueMisses.length) {
    return { ok: true, results };
  }

  if (useAi) {
    try {
      const batchMap = await translateBatchViaGemini(
        uniqueMisses.map((m) => ({ text: m.text, speaker: m.speaker })),
        cfg,
        chatContext,
        { pronounStyle, contactNote }
      );
      for (let j = 0; j < uniqueMisses.length; j++) {
        const m = uniqueMisses[j];
        const hit = batchMap.get(j);
        if (hit && hit.translatedText) {
          setCache(m.sharedKey, hit);
          if (m.legacyKey) setCache(m.legacyKey, hit);
          for (const idx of m.indices) {
            results[idx] = { ok: true, ...hit };
          }
        }
      }
    } catch {
      // Fallback gracefully to Google for any remaining misses below
    }
  }

  const remaining = uniqueMisses.filter((m) => !results[m.indices[0]]);
  if (remaining.length) {
    try {
      const fastList = await translateBatchViaGoogleFast(remaining.map((m) => m.text));
      for (let k = 0; k < remaining.length; k++) {
        const m = remaining[k];
        const gRes = fastList[k];
        if (gRes && gRes.translatedText) {
          setCache(getBubbleViSharedKey(m.text, m.speaker, pronounStyle, false, ""), gRes);
          if (m.speaker === "them" && pronounStyle === "auto") {
            setCache(getCacheKey(m.text, "auto", "vi", "free", "std", ""), gRes);
          }
          for (const idx of m.indices) {
            results[idx] = { ok: true, ...gRes };
          }
        }
      }
    } catch (err) {
      for (const m of remaining) {
        for (const idx of m.indices) {
          if (!results[idx]) {
            results[idx] = { ok: false, error: String(err?.message || err) };
          }
        }
      }
    }
  }

  return { ok: true, results };
}

// ===== VIP Whale Dossier Storage & Studio CRM Relay =====
function normalizeVipDossier(raw, existing = null) {
  if (!raw || typeof raw !== "object") return null;
  const cleanU = String(raw.u || raw.username || raw.uniqueId || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
  if (!cleanU) return null;

  const key = `tiktok:@${cleanU}`;
  const incomingNote = typeof raw.note === "string" ? raw.note.trim() : "";
  const preservedNote =
    incomingNote || (raw.clearNote === true ? "" : String(existing?.note || "").trim());
  const idolsStr = Array.isArray(raw.idols)
    ? raw.idols.map((s) => String(s).trim()).filter(Boolean).join(", ")
    : String(raw.idols ?? existing?.idols ?? "").trim();

  const incomingInsight =
    raw.aiInsight && typeof raw.aiInsight === "object"
      ? raw.aiInsight
      : raw.ai_insight && typeof raw.ai_insight === "object"
        ? raw.ai_insight
        : existing?.aiInsight || null;

  return {
    key,
    uid: String(raw.uid ?? existing?.uid ?? "").trim(),
    u: cleanU,
    n: String(raw.n || raw.nickname || existing?.n || cleanU).trim(),
    lv: Number(raw.lv ?? existing?.lv ?? 0) || 0,
    coins: Number(raw.coins ?? existing?.coins ?? 0) || 0,
    gift: String(raw.gift ?? existing?.gift ?? "").trim(),
    idols: idolsStr,
    cc: String(raw.cc ?? existing?.cc ?? "").trim().toUpperCase(),
    gender: String(raw.gender ?? existing?.gender ?? "").trim(),
    bio: String(raw.bio ?? existing?.bio ?? "").trim(),
    note: preservedNote,
    aiInsight: incomingInsight,
    contacted: raw.contacted !== undefined ? Boolean(raw.contacted) : Boolean(existing?.contacted),
    ts: Number(raw.ts) || Date.now()
  };
}

async function handleSaveVipDossier(payload) {
  const items = Array.isArray(payload) ? payload : [payload];
  return new Promise((resolve) => {
    chrome.storage.local.get({ [VIP_DOSSIERS_KEY]: {} }, (data) => {
      const store =
        data?.[VIP_DOSSIERS_KEY] && typeof data[VIP_DOSSIERS_KEY] === "object"
          ? { ...data[VIP_DOSSIERS_KEY] }
          : {};

      let lastSaved = null;
      let savedCount = 0;
      for (const item of items) {
        const cleanU = String(item?.u || item?.username || item?.uniqueId || "")
          .trim()
          .replace(/^@+/, "")
          .toLowerCase();
        const existing = cleanU ? store[`tiktok:@${cleanU}`] : null;
        const norm = normalizeVipDossier(item, existing);
        if (!norm) continue;
        store[norm.key] = norm;
        lastSaved = norm;
        savedCount++;
      }

      if (!savedCount) {
        resolve({ ok: false, error: "Dossier thiếu username hợp lệ." });
        return;
      }

      // Cap at MAX_VIP_DOSSIERS (300) most recent entries
      const entries = Object.entries(store);
      let trimmedStore = store;
      if (entries.length > MAX_VIP_DOSSIERS) {
        entries.sort((a, b) => (Number(a[1]?.ts) || 0) - (Number(b[1]?.ts) || 0));
        trimmedStore = Object.fromEntries(entries.slice(-MAX_VIP_DOSSIERS));
      }

      chrome.storage.local.set({ [VIP_DOSSIERS_KEY]: trimmedStore }, () => {
        resolve({
          ok: true,
          dossier: lastSaved,
          savedCount,
          total: Object.keys(trimmedStore).length
        });
      });
    });
  });
}

async function handleStudioUpdateCrm(payload) {
  if (!payload || typeof payload !== "object") {
    return { ok: false, error: "Thiếu dữ liệu CRM." };
  }
  const cleanU = String(payload.u || payload.username || "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();

  if (cleanU) {
    await new Promise((resolve) => {
      chrome.storage.local.get({ [VIP_DOSSIERS_KEY]: {} }, (data) => {
        const store =
          data?.[VIP_DOSSIERS_KEY] && typeof data[VIP_DOSSIERS_KEY] === "object"
            ? { ...data[VIP_DOSSIERS_KEY] }
            : {};
        const key = `tiktok:@${cleanU}`;
        if (store[key]) {
          const updated = { ...store[key], ts: Date.now() };
          if (typeof payload.note === "string") updated.note = payload.note.trim();
          if (payload.contacted !== undefined) updated.contacted = Boolean(payload.contacted);
          store[key] = updated;
          chrome.storage.local.set({ [VIP_DOSSIERS_KEY]: store }, resolve);
        } else {
          resolve();
        }
      });
    });
  }

  await ensureStudioTabsLoaded();
  const outbound = {
    uid: String(payload.uid || "").trim(),
    u: cleanU,
    username: cleanU,
    note: typeof payload.note === "string" ? payload.note.trim() : undefined,
    contacted: payload.contacted !== undefined ? Boolean(payload.contacted) : undefined,
    updatedAt: Number(payload.updatedAt) || Date.now()
  };

  let relayedTo = 0;
  let pruned = false;
  for (const tabId of Array.from(studioTabIds)) {
    try {
      await chrome.tabs.sendMessage(tabId, {
        type: "APPLY_CRM_UPDATE",
        payload: outbound
      });
      relayedTo++;
    } catch {
      studioTabIds.delete(tabId);
      pruned = true;
    }
  }
  if (pruned) persistStudioTabs();

  return { ok: true, relayedTo, payload: outbound };
}

async function handleStudioIngestRadar(rooms, rawText = "") {
  const cleanRooms = Array.isArray(rooms) ? rooms.slice(0, 120) : [];
  if (!cleanRooms.length && !String(rawText || "").trim()) {
    return { ok: false, error: "Không tìm thấy link phòng LIVE nào trên trang này." };
  }
  await ensureStudioTabsLoaded();
  let relayedTo = 0;
  let pruned = false;
  for (const tabId of Array.from(studioTabIds)) {
    try {
      await chrome.tabs.sendMessage(tabId, {
        type: "INGEST_RADAR_ROOMS",
        rooms: cleanRooms,
        rawText: String(rawText || "")
      });
      relayedTo++;
    } catch {
      studioTabIds.delete(tabId);
      pruned = true;
    }
  }
  if (pruned) persistStudioTabs();
  return { ok: true, relayedTo, count: cleanRooms.length };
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
    const next = { ...DEFAULT_SETTINGS, ...existing };
    if (!existing.v26ProviderMigrated) {
      next.aiProvider = "xkiro";
      next.v26ProviderMigrated = true;
    }
    chrome.storage.sync.set(next);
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

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== "object") {
    sendResponse({ ok: false, error: "Yêu cầu không hợp lệ." });
    return false;
  }

  if (msg.type === "STUDIO_REGISTER") {
    registerStudioTab(sender?.tab?.id)
      .then(() => sendResponse({ ok: true, tabId: sender?.tab?.id || null }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (msg.type === "SAVE_VIP_DOSSIER") {
    if (msg.fromStudio && sender?.tab?.id) {
      registerStudioTab(sender.tab.id).catch(() => {});
    }
    handleSaveVipDossier(msg.payload)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "STUDIO_UPDATE_CRM") {
    handleStudioUpdateCrm(msg.payload)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "STUDIO_INGEST_RADAR") {
    handleStudioIngestRadar(msg.rooms, msg.rawText)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "ANALYZE_WHALE_PROFILE") {
    if (msg.fromStudio && sender?.tab?.id) {
      registerStudioTab(sender.tab.id).catch(() => {});
    }
    getAllConfig()
      .then((cfg) => analyzeWhaleProfileViaAi(msg.detail, cfg, msg.targetLang || cfg.targetLang))
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "SUGGEST_VIP_ICEBREAKER") {
    getAllConfig()
      .then((cfg) =>
        suggestVipIcebreaker(msg.dossier, msg.targetLang || cfg.targetLang, cfg, {
          pronounStyle: msg.pronounStyle || "auto",
          contactNote: msg.contactNote || ""
        })
      )
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "TRANSLATE") {
    handleTranslate(msg.text, msg.sourceLang || "auto", msg.targetLang || "vi", {
      preferFast: Boolean(msg.preferFast),
      compact: Boolean(msg.compact),
      chatContext: msg.chatContext || "",
      pronounStyle: msg.pronounStyle || "auto",
      contactNote: msg.contactNote || "",
      bypassCache: Boolean(msg.bypassCache)
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "BATCH_AUTO_TRANSLATE") {
    const rawList = Array.isArray(msg.items)
      ? msg.items
      : Array.isArray(msg.texts)
        ? msg.texts
        : [];
    handleBatchAutoTranslate(rawList, msg.chatContext || "", {
      preferFast: Boolean(msg.preferFast),
      pronounStyle: msg.pronounStyle || "auto",
      contactNote: msg.contactNote || ""
    })
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "SUGGEST_REPLIES") {
    getAllConfig()
      .then((cfg) =>
        suggestRepliesViaGemini(msg.text, msg.targetLang || cfg.targetLang, cfg, msg.chatContext || "", {
          lastThemText: msg.lastThemText || "",
          pronounStyle: msg.pronounStyle || "auto",
          contactNote: msg.contactNote || ""
        })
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

  if (msg.type === "TEST_KIRO_AWS") {
    handleTestKiroAws(msg.payload || msg)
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
