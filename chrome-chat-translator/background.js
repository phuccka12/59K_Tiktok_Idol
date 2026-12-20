/* ChatTrans AI v3.0.0 — Context-Aware AI Translation, Circuit Breaker, Pronoun Lock & VIP Whale Bridge (MV3) */

const DEFAULT_SETTINGS = {
  myLang: "vi",
  targetLang: "en",
  selectionPopup: true,
  autoTranslateChat: false,
  aiAutoChat: false,
  tokenSaverMode: true,
  aiOnSendOnly: false,
  rotateProviders: true,
  rotationProviders: ["xkiro", "groq", "kiro_aws", "gemini"],
  showFloatingDock: true,
  showInputQuickBtn: true,
  rememberContactLang: true,
  chatSitesOnly: true,
  autoAdaptLang: false,
  useGemini: true,
  aiProvider: "xkiro",
  geminiModel: "auto",
  groqBaseUrl: "https://api.groq.com/openai/v1",
  groqModel: "openai/gpt-oss-120b",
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

function formatPronounAndNoteBlock(pronounStyle, contactNote, isToVietnamese = false, targetLang = "en") {
  let out = "";
  const pKey = String(pronounStyle || "auto").trim().toLowerCase();
  if (pKey && pKey !== "auto" && PRONOUN_RULES[pKey]) {
    if (isToVietnamese) {
      out += PRONOUN_RULES[pKey].inVi + "\n";
    } else {
      const tl = String(targetLang || "en").toLowerCase();
      let rule = "";
      if (tl === "th") {
        rule =
          pKey === "em-anh"
            ? 'Pronoun Em->Anh: use warm "พี่" & particles "ค่ะ/นะคะ" (never ฉัน/คุณ); backVi uses em/anh.'
            : pKey === "em-chi"
              ? 'Pronoun Em->Chi: use warm "พี่" & particles "ค่ะ/นะคะ"; backVi uses em/chị.'
              : pKey === "anh-em"
                ? 'Pronoun Anh->Em: use "พี่/น้อง" & "ครับ/นะครับ"; backVi uses anh/em.'
                : 'Pronoun Minh->Ban: casual peer tone ("เรา/เธอ", "นะ"); backVi uses mình/bạn.';
      } else if (tl === "ko") {
        rule =
          pKey === "em-anh"
            ? "Pronoun Em->Anh: warm 해요체, use 오빠 where natural; backVi uses em/anh."
            : pKey === "em-chi"
              ? "Pronoun Em->Chi: warm 해요체, use 언니 where natural; backVi uses em/chị."
              : pKey === "anh-em"
                ? "Pronoun Anh->Em: warm older-brother 해요체; backVi uses anh/em."
                : "Pronoun Minh->Ban: casual-polite 해요체; backVi uses mình/bạn.";
      } else if (tl === "id" || tl === "ms") {
        rule =
          pKey === "em-anh"
            ? 'Pronoun Em->Anh: warm "kak/abang" & "aku"; backVi uses em/anh.'
            : pKey === "em-chi"
              ? 'Pronoun Em->Chi: warm "kak/kakak" & "aku"; backVi uses em/chị.'
              : pKey === "anh-em"
                ? 'Pronoun Anh->Em: warm caring tone; backVi uses anh/em.'
                : 'Pronoun Minh->Ban: casual "aku/kamu"; backVi uses mình/bạn.';
      } else {
        const pairMap = { "em-anh": "em/anh", "em-chi": "em/chị", "minh-ban": "mình/bạn", "anh-em": "anh/em" };
        rule = `Tone relationship (${pKey}): natural warm texting; backVi uses ${pairMap[pKey] || pKey}.`;
      }
      out += rule + "\n";
    }
  }
  const cleanNote = String(contactNote || "").trim().slice(0, 180);
  if (cleanNote) {
    out += `CRM Note: ${cleanNote}\n`;
  }
  return out;
}

const MAX_CACHE = 2500;
const DISK_CACHE_KEY = "chattrans_disk_cache_v2";
const VIP_DOSSIERS_KEY = "chattrans_vip_dossiers";
const INBOX_REPORT_KEY = "chattrans_inbox_report_v1";
const INBOX_REPORT_META_KEY = "chattrans_inbox_report_meta_v1";
const MAX_INBOX_REPORT_ITEMS = 1000;
const MAX_VIP_DOSSIERS = 300;
const STUDIO_TABS_KEY = "chattrans_studio_tabs";

const translationCache = new Map();
const inFlightTranslations = new Map();
let cacheLoaded = false;
let cacheLoadPromise = null;
let diskFlushTimer = null;

// ===== Model & Gateway Cooldown + Round-Robin Rotation =====
const MODEL_COOLDOWN_MS = 60_000;
const PROVIDER_COOLDOWN_MS = 60_000;
const PROVIDER_AUTH_COOLDOWN_MS = 10 * 60_000;
const ALL_GATEWAYS = ["xkiro", "groq", "kiro_aws", "gemini"];
const modelCooldownUntil = new Map();
const providerCooldownUntil = new Map();
const keyCooldownUntil = new Map();
const keyCursorByProvider = new Map();
let providerRotateCursor = 0;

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

function isProviderCooledDown(prov) {
  const until = providerCooldownUntil.get(prov);
  if (!until) return false;
  if (Date.now() >= until) {
    providerCooldownUntil.delete(prov);
    return false;
  }
  return true;
}

function markProviderCooldown(prov, durationMs = PROVIDER_COOLDOWN_MS) {
  providerCooldownUntil.set(prov, Date.now() + durationMs);
}

function splitApiKeys(raw) {
  const list = String(raw || "")
    .split(/[,;\n|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return Array.from(new Set(list));
}

function isKeyCooledDown(prov, key) {
  const mapKey = `${prov}:${key.slice(0, 12)}:${key.length}`;
  const until = keyCooldownUntil.get(mapKey);
  if (!until) return false;
  if (Date.now() >= until) {
    keyCooldownUntil.delete(mapKey);
    return false;
  }
  return true;
}

function markKeyCooldown(prov, key, durationMs = PROVIDER_COOLDOWN_MS) {
  if (!key) return;
  const mapKey = `${prov}:${key.slice(0, 12)}:${key.length}`;
  keyCooldownUntil.set(mapKey, Date.now() + durationMs);
}

function pickRotatedKey(prov, rawKeyString) {
  const keys = splitApiKeys(rawKeyString);
  if (!keys.length) return { key: "", idx: 0, total: 0 };
  if (keys.length === 1) return { key: keys[0], idx: 0, total: 1 };
  const healthy = keys.filter((k) => !isKeyCooledDown(prov, k));
  const pool = healthy.length ? healthy : keys;
  const cur = keyCursorByProvider.get(prov) || 0;
  const picked = pool[cur % pool.length];
  keyCursorByProvider.set(prov, (cur + 1) % 1000000);
  const realIdx = keys.indexOf(picked);
  return { key: picked, idx: realIdx >= 0 ? realIdx : 0, total: keys.length };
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
    .map((s) => s.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 25);
  if (!lines.length) return "";
  return (
    "Glossary (keep exact):\n" +
    lines
      .map((entry) => {
        if (entry.includes("=")) {
          const [k, ...rest] = entry.split("=");
          return `- ${k.trim()}=>${rest.join("=").trim()}`;
        }
        return `- Keep "${entry}"`;
      })
      .join("\n") +
    "\n"
  );
}

function getCacheKey(text, sl, tl, mode, tone, ctxHash = "") {
  return `${mode}|${tone}|${sl}|${tl}|${ctxHash}|${text}`;
}

function getIncomingViSharedKey(text, aiActive, glossHash = "") {
  return `in-vi-v4|${aiActive ? "ai" : "free"}|${glossHash}|${text}`;
}

function getBubbleViSharedKey(text, speaker = "them", pronounStyle = "auto", aiActive = true, glossHash = "") {
  const role = speaker === "me" ? "me" : "them";
  const pKey = String(pronounStyle || "auto").trim().toLowerCase() || "auto";
  if (role === "them" && pKey === "auto") {
    return getIncomingViSharedKey(text, aiActive, glossHash);
  }
  return `bub-vi-v4|${role}|${pKey}|${aiActive ? "ai" : "free"}|${glossHash}|${text}`;
}

function getOutgoingPhraseSharedKey(text, sourceLang, targetLang, mode, tone, pronounStyle, glossHash, compact = false) {
  const sl = sourceLang || "auto";
  const tl = targetLang || "en";
  const pKey = String(pronounStyle || "auto").trim().toLowerCase() || "auto";
  // Normalize across rotated AI providers so switching xKiro/Groq/Kiro/Gemini shares cached phrases!
  const normMode = mode === "free" ? "free" : "ai";
  return `out-phr-v34|${compact ? "c" : "f"}|${normMode}|${tone}|${sl}|${tl}|${pKey}|${glossHash}|${text}`;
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
    if (changes.groqApiKey) {
      cachedConfig.groqApiKey = String(changes.groqApiKey.newValue || "").trim();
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
    new Promise((res) => chrome.storage.local.get({ geminiApiKey: "", groqApiKey: "", xkiroApiKey: "", kiroAwsApiKey: "" }, res))
  ]).then(([syncCfg, localCfg]) => {
    cachedConfig = {
      ...DEFAULT_SETTINGS,
      ...syncCfg,
      geminiApiKey: String(localCfg?.geminiApiKey || "").trim(),
      groqApiKey: String(localCfg?.groqApiKey || "").trim(),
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
const modelsWithoutReasoningEffort = new Set();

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
  candidates = candidates.slice(0, 2);

  let lastErr = null;
  for (let i = 0; i < candidates.length && i < 2; i++) {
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
  const candidates = (healthy.length ? healthy : [primary]).slice(0, 2);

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
  let attempts = 0;
  for (const proto of protoOrder) {
    if (attempts >= 2) break;
    const endpoints = buildKiroAwsEndpointCandidates(cleanBase, proto);
    for (const ep of endpoints) {
      if (attempts >= 2) break;
      attempts++;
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

const GROQ_FALLBACKS = [
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b",
  "openai/gpt-oss-20b"
];

let groqModelsCache = { keyHash: "", models: [], at: 0 };

function rankGroqModel(id) {
  const s = String(id || "").toLowerCase();
  if (!s || /whisper|guard|safeguard|tts|playai|orpheus|embed|vision-preview|allam|compound/.test(s)) return -1;
  let score = 10;
  if (s.includes("gpt-oss-120b")) score += 60;
  else if (s.includes("qwen3.8")) score += 55;
  else if (s.includes("gpt-oss-20b")) score += 45;
  else if (s.includes("qwen")) score += 35;
  else if (s.includes("llama-3.3") || s.includes("llama-4")) score += 30;
  else if (s.includes("llama")) score += 20;
  else if (s.includes("kimi") || s.includes("deepseek")) score += 18;
  return score;
}

async function discoverGroqModels(apiKey, cleanBase) {
  const keyHash = `${cleanBase}|${apiKey.slice(0, 12)}:${apiKey.length}`;
  if (
    groqModelsCache.keyHash === keyHash &&
    groqModelsCache.models.length > 0 &&
    Date.now() - groqModelsCache.at < 10 * 60 * 1000
  ) {
    return groqModelsCache.models;
  }
  try {
    const res = await fetchWithTimeout(
      `${cleanBase}/models`,
      { method: "GET", headers: { Authorization: `Bearer ${apiKey}` } },
      6500
    );
    if (!res.ok) return [];
    const data = await res.json();
    const raw = Array.isArray(data?.data) ? data.data : [];
    const usable = raw
      .map((m) => String(m?.id || "").trim())
      .filter((id) => rankGroqModel(id) > 0)
      .sort((a, b) => rankGroqModel(b) - rankGroqModel(a));
    if (usable.length) {
      groqModelsCache = { keyHash, models: usable, at: Date.now() };
      chrome.storage.local.set({ groqModels: usable });
    }
    return usable;
  } catch {
    return [];
  }
}

async function callSingleGroqModel(prompt, apiKey, model, cleanBase, temperature, timeoutMs = 8000, maxTokens = 560) {
  const url = `${cleanBase}/chat/completions`;
  const isQwen3 = /\bqwen3/i.test(model);
  const isGptOss = /gpt-oss/i.test(model);
  const sysPrompt =
    "You are a precise, ultra-fast JSON API. Reply with valid JSON only, no markdown fences or extra commentary." +
    (isQwen3 ? " /no_think" : "");
  const makeBody = (withJsonFormat, withReasoningEffort) => {
    const payload = {
      model,
      messages: [
        { role: "system", content: sysPrompt },
        { role: "user", content: isQwen3 ? `${prompt}\n/no_think` : prompt }
      ],
      temperature,
      max_tokens: maxTokens || 560
    };
    if (withJsonFormat) {
      payload.response_format = { type: "json_object" };
    }
    if (withReasoningEffort && isGptOss) {
      payload.reasoning_effort = "low";
    }
    return JSON.stringify(payload);
  };

  const cacheTag = `groq:${model}`;
  let useJsonFormat = !modelsWithoutJsonFormat.has(cacheTag);
  let useReasoningEffort = isGptOss && !modelsWithoutReasoningEffort.has(cacheTag);
  let res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: makeBody(useJsonFormat, useReasoningEffort)
    },
    timeoutMs
  );

  if ((useJsonFormat || useReasoningEffort) && (res.status === 400 || res.status === 422)) {
    if (useJsonFormat) modelsWithoutJsonFormat.add(cacheTag);
    if (useReasoningEffort) modelsWithoutReasoningEffort.add(cacheTag);
    res = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`
        },
        body: makeBody(false, false)
      },
      timeoutMs
    );
  }

  return res;
}

async function callGroqJson(prompt, apiKey, modelId, baseUrl, temperature = 0.6, timeoutMs = 8000, maxTokens = 560) {
  const cleanBase = String(baseUrl || "https://api.groq.com/openai/v1").trim().replace(/\/+$/, "");
  const requested = String(modelId || "").trim();
  const primary = requested && requested !== "auto" ? requested : "openai/gpt-oss-120b";
  let discovered = groqModelsCache.models.length > 0;
  let pool = [primary, ...groqModelsCache.models.filter((m) => m !== primary), ...GROQ_FALLBACKS.filter((m) => m !== primary)];
  pool = Array.from(new Set(pool));
  const healthy = pool.filter((m) => !isModelCooledDown(`groq:${m}`));
  const candidates = (healthy.length ? healthy : [primary]).slice(0, 2);

  let lastErr = null;
  for (let i = 0; i < candidates.length && i < 2; i++) {
    const model = candidates[i];
    let res;
    try {
      res = await callSingleGroqModel(prompt, apiKey, model, cleanBase, temperature, timeoutMs, maxTokens);
    } catch (fetchErr) {
      markModelCooldown(`groq:${model}`);
      lastErr = new Error(`Groq (${model}): ${fetchErr?.message || fetchErr}`);
      continue;
    }

    if (res.status === 429 || res.status === 502 || res.status === 503 || res.status === 504 || res.status === 404) {
      markModelCooldown(`groq:${model}`);
      lastErr = new Error(`Groq (${model}): HTTP ${res.status}`);
      if (!discovered) {
        discovered = true;
        const live = await discoverGroqModels(apiKey, cleanBase);
        for (const lm of live) {
          if (!candidates.includes(lm) && !isModelCooledDown(`groq:${lm}`)) {
            candidates.push(lm);
          }
        }
      }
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
        throw new Error(`Groq Key không hợp lệ hoặc hết hạn (${detail})`);
      }
      if (/does not exist|not found|decommission/i.test(detail)) {
        markModelCooldown(`groq:${model}`);
        if (!discovered) {
          discovered = true;
          const live = await discoverGroqModels(apiKey, cleanBase);
          for (const lm of live) {
            if (!candidates.includes(lm) && !isModelCooledDown(`groq:${lm}`)) {
              candidates.push(lm);
            }
          }
        }
      }
      lastErr = new Error(`Groq (${model}): ${detail}`);
      continue;
    }

    const data = await res.json();
    const content = data?.choices?.[0]?.message?.content;
    const rawText = Array.isArray(content)
      ? content.map((p) => (typeof p?.text === "string" ? p.text : "")).join("").trim()
      : String(content || "").trim();
    const text = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    if (!text) {
      lastErr = new Error(`Groq (${model}) trả về nội dung trống.`);
      continue;
    }
    try {
      return { json: extractJsonObject(text), model: data?.model || model };
    } catch (parseErr) {
      lastErr = new Error(`Groq (${model}): ${parseErr?.message || parseErr}`);
      continue;
    }
  }

  throw lastErr || new Error("Không kết nối được Groq API — kiểm tra lại Key gsk_... nhé.");
}

async function handleTestGroq(payload) {
  const apiKey = String(payload?.apiKey || "").trim();
  const baseUrl = String(payload?.baseUrl || "https://api.groq.com/openai/v1").trim().replace(/\/+$/, "");
  const modelId = String(payload?.model || "openai/gpt-oss-120b").trim();
  if (!apiKey) {
    return { ok: false, error: "Vui lòng dán Groq API Key (gsk_...) trước khi Test." };
  }
  const fetchedModels = await discoverGroqModels(apiKey, cleanBaseUrl(baseUrl));
  try {
    const out = await callGroqJson(
      'Translate "Chào bạn, rất vui được làm quen!" into natural friendly English. Return strict JSON: {"translatedText": "..."}',
      apiKey,
      modelId,
      baseUrl,
      0.3,
      12000,
      256
    );
    return {
      ok: true,
      model: out.model,
      sample: String(out.json?.translatedText || "Hey there, nice to meet you!"),
      models: fetchedModels
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || err), models: fetchedModels };
  }
}

function cleanBaseUrl(raw) {
  return String(raw || "https://api.groq.com/openai/v1").trim().replace(/\/+$/, "");
}

function hasConfiguredGateway(cfg, prov) {
  if (prov === "groq") return splitApiKeys(cfg.groqApiKey).length > 0;
  if (prov === "xkiro") return splitApiKeys(cfg.xkiroApiKey).length > 0;
  if (prov === "gemini") return splitApiKeys(cfg.geminiApiKey).length > 0;
  if (prov === "kiro_aws") {
    const keys = splitApiKeys(cfg.kiroAwsApiKey);
    if (!keys.length) return false;
    return Boolean(String(cfg.kiroAwsBaseUrl || "").trim() || cfg.kiroAwsProtocol === "bedrock" || keys[0].startsWith("ABSK"));
  }
  return false;
}

function resolveActiveProvider(cfg) {
  const pref = cfg.aiProvider;
  if (pref && hasConfiguredGateway(cfg, pref)) return pref;
  for (const p of ALL_GATEWAYS) {
    if (hasConfiguredGateway(cfg, p)) return p;
  }
  return pref || "xkiro";
}

function hasAnyAiKey(cfg) {
  return ALL_GATEWAYS.some((p) => hasConfiguredGateway(cfg, p));
}

function getRotationOrder(cfg) {
  const active = resolveActiveProvider(cfg);
  const configured = ALL_GATEWAYS.filter((p) => hasConfiguredGateway(cfg, p));
  if (!configured.length) return [];

  if (cfg.rotateProviders !== false && configured.length > 1) {
    const allowed = Array.isArray(cfg.rotationProviders) && cfg.rotationProviders.length
      ? configured.filter((p) => cfg.rotationProviders.includes(p))
      : configured;
    const pool = allowed.length ? allowed : configured;
    const healthy = pool.filter((p) => !isProviderCooledDown(p));
    const finalPool = healthy.length ? healthy : pool;
    const startIdx = providerRotateCursor % finalPool.length;
    providerRotateCursor = (providerRotateCursor + 1) % 1000000;
    const rotated = finalPool.slice(startIdx).concat(finalPool.slice(0, startIdx));
    // Add at most 1 remaining healthy failover, capped at 2 attempts so dead keys never hang!
    for (const p of configured) {
      if (!rotated.includes(p) && !isProviderCooledDown(p)) rotated.push(p);
    }
    return rotated.slice(0, 2);
  }

  const ordered = [active, ...configured.filter((p) => p !== active)];
  const healthy = ordered.filter((p) => !isProviderCooledDown(p));
  return (healthy.length ? healthy : ordered).slice(0, 2);
}

function isAuthOrQuotaFatal(msg) {
  return /401|403|402|404|invalid|expired|hết hạn|unauthorized|billing|insufficient|failed to fetch/i.test(String(msg || ""));
}

async function callActiveAiJson(
  prompt,
  cfg,
  temperature = 0.6,
  { isBatch = false, compact = false, maxTokens: customMaxTokens = 0 } = {}
) {
  const isLongGen = isBatch || customMaxTokens >= 800;
  const order = getRotationOrder(cfg);
  const fastFail = order.length > 1;
  const groqTimeout = compact ? 4500 : isLongGen ? 8500 : fastFail ? 5500 : 7500;
  const xkiroTimeout = compact ? 4500 : isLongGen ? 9000 : fastFail ? 5500 : 8000;
  const kiroAwsTimeout = compact ? 5000 : isLongGen ? 10000 : fastFail ? 6000 : 9000;
  const geminiTimeout = compact ? 5000 : isLongGen ? 10000 : fastFail ? 6000 : 9000;
  const maxTokens = customMaxTokens || (compact ? 260 : isBatch ? 1100 : 560);
  const gemOpts = { fastLiteFirst: Boolean(isBatch || compact), maxTokens };
  let firstErr = null;
  let lastErr = null;

  for (const prov of order) {
    const rawKey =
      prov === "groq"
        ? cfg.groqApiKey
        : prov === "kiro_aws"
          ? cfg.kiroAwsApiKey
          : prov === "xkiro"
            ? cfg.xkiroApiKey
            : cfg.geminiApiKey;
    const picked = pickRotatedKey(prov, rawKey);
    if (!picked.key) continue;
    const keySuffix = picked.total > 1 ? `#${picked.idx + 1}` : "";

    try {
      if (prov === "groq") {
        const out = await callGroqJson(
          prompt,
          picked.key,
          cfg.groqModel,
          cfg.groqBaseUrl,
          temperature,
          groqTimeout,
          maxTokens
        );
        return { ...out, providerLabel: `groq${keySuffix} (${out.model})` };
      }
      if (prov === "kiro_aws") {
        const out = await callKiroAwsJson(
          prompt,
          picked.key,
          cfg.kiroAwsModel,
          cfg.kiroAwsBaseUrl,
          cfg.kiroAwsProtocol,
          cfg.kiroAwsRegion,
          temperature,
          kiroAwsTimeout,
          maxTokens
        );
        return { ...out, providerLabel: `kiro-aws${keySuffix} (${out.model})` };
      }
      if (prov === "xkiro") {
        const out = await callXkiroJson(
          prompt,
          picked.key,
          cfg.xkiroModel,
          cfg.xkiroBaseUrl,
          temperature,
          xkiroTimeout,
          maxTokens
        );
        return { ...out, providerLabel: `xkiro${keySuffix} (${out.model})` };
      }
      if (prov === "gemini") {
        const out = await callGeminiJson(
          prompt,
          picked.key,
          cfg.geminiModel,
          temperature,
          geminiTimeout,
          gemOpts
        );
        return { ...out, providerLabel: `gemini${keySuffix} (${out.model})` };
      }
    } catch (err) {
      const msg = String(err?.message || err);
      const authFatal = isAuthOrQuotaFatal(msg);
      markKeyCooldown(prov, picked.key, authFatal ? PROVIDER_AUTH_COOLDOWN_MS : PROVIDER_COOLDOWN_MS);
      // Only cool down whole gateway if single key or non-key gateway issue
      if (picked.total <= 1 || !authFatal) {
        markProviderCooldown(prov, authFatal ? PROVIDER_AUTH_COOLDOWN_MS : PROVIDER_COOLDOWN_MS);
      }
      if (!firstErr) firstErr = err;
      lastErr = err;
    }
  }

  throw firstErr || lastErr || new Error("Chưa cấu hình API Key AI hợp lệ.");
}

async function translateViaGemini(text, sourceLang, targetLang, cfg, chatContext = "", opts = {}) {
  const targetName = LANG_NAMES[targetLang] || targetLang;
  const sourceName =
    sourceLang && sourceLang !== "auto" ? LANG_NAMES[sourceLang] || sourceLang : "auto";
  const toneDesc = TONE_PROMPTS[cfg.aiTone] || TONE_PROMPTS.friendly;
  const isToVietnamese = targetLang === "vi";
  const personaMax = cfg.tokenSaverMode !== false ? 100 : 140;
  const persona = !isToVietnamese && cfg.aiPersona ? `Persona: ${cfg.aiPersona.slice(0, personaMax)}\n` : "";
  const glossaryBlock = formatGlossaryBlock(cfg.glossary);
  const pronounBlock = formatPronounAndNoteBlock(opts.pronounStyle, opts.contactNote, isToVietnamese, targetLang);
  const trimmedCtx = String(chatContext || "").trim().split("\n").slice(-4).map((l) => l.slice(0, 120)).join("\n");
  const ctxBlock = trimmedCtx ? `Chat context:\n${trimmedCtx}\n` : "";
  const wordCount = text.split(/\s+/).filter(Boolean).length;
  const shortLenCap = cfg.tokenSaverMode !== false ? 42 : 24;
  const shortWordCap = cfg.tokenSaverMode !== false ? 8 : 4;
  const isShortOut = !isToVietnamese && !opts.forceExtras && (opts.compact || (text.length <= shortLenCap && wordCount <= shortWordCap));

  const prompt = isToVietnamese
    ? `Translate chat message to natural spoken Vietnamese (understand slang/abbreviations). Reply strict JSON: {"translatedText":"...","detectedLang":"iso","nuanceNote":"short slang note or empty"}.\n` +
      `${glossaryBlock}${pronounBlock}${ctxBlock}` +
      `Msg: ${JSON.stringify(text)}`
    : `Localize from ${sourceName} to natural native ${targetName} texting (${toneDesc}). Understand VN slang/typos (ko, hong, dc, zay, nha). Keep emojis/@.\n` +
      `${persona}${glossaryBlock}${pronounBlock}${ctxBlock}` +
      (isShortOut
        ? `Reply strict JSON: {"translatedText":"...","detectedLang":"vi"}\n`
        : `Reply strict JSON: {"translatedText":"best natural","altText":"shorter/playful alt","backVi":"VN meaning check","detectedLang":"vi"}\n`) +
      `Msg: ${JSON.stringify(text)}`;

  const { json, providerLabel } = await callActiveAiJson(prompt, cfg, isShortOut ? 0.45 : 0.62, {
    compact: Boolean(isShortOut)
  });
  const raw = String(json?.translatedText || "").trim();
  const detectedLang = String(json?.detectedLang || sourceLang || "auto").trim();
  if (!raw) {
    throw new Error("AI dịch ra chuỗi rỗng.");
  }
  if (isToVietnamese && !isValidVietnameseOutput(text, raw, detectedLang)) {
    throw new Error(`AI trả nhầm tiếng nước ngoài thay vì Tiếng Việt (${detectedLang}).`);
  }
  return {
    translatedText: raw,
    altText: String(json?.altText || "").trim(),
    backVi: String(json?.backVi || "").trim(),
    nuanceNote: String(json?.nuanceNote || "").trim(),
    detectedLang,
    provider: providerLabel
  };
}

const VI_STRICT_DIACRITIC_RE = /[ăđơưạảằắặẳẵầấậẩẫẹẻẽềếệểễịỉĩọỏồốộổỗờớợởỡụủũừứựửữỳỵỷỹ]/i;
const VI_COMMON_WORD_RE =
  /\b(mình|bạn|anh|em|chị|tôi|cậu|tớ|nhà|đến|về|khi|của|không|được|rồi|này|kia|sẽ|đang|đã|chưa|làm|nói|vui|người|chào|cảm|ơn|nhé|nha|ơi|ạ|quá|lắm|cũng|thật|vào|xem|nhưng|nếu|để|cho|với|là|có|đi|ở|rất|một|ngày|hôm|nay|tối|mai)\b/gi;
const FOREIGN_LATIN_STOP_RE =
  /\b(estou|indo|vindo|para|casa|quando|chegar|entrarei|entro|voce|você|obrigado|obrigada|muito|tambem|também|quero|hola|gracias|estoy|estás|esta|pero|como|porque|muy|quiero|puedo|buenos|buenas|the|and|that|with|this|have|from|going|home|when|will|into|your|just|like|what|know|about|would|could|should|bonjour|merci|je|suis|avec|pour|dans|vous)\b/gi;

function isValidVietnameseOutput(srcText, translatedText, detectedLang = "auto") {
  const src = String(srcText || "").trim();
  const out = String(translatedText || "").trim();
  if (!out) return false;

  const det = String(detectedLang || "auto").toLowerCase().trim();
  // Pure emoji / numbers / @handles / short interjections (<= 3 letters) pass through
  const srcLetters = src.replace(/[^a-zA-Z\p{L}]/gu, "");
  if (srcLetters.length <= 3) return true;
  if (det === "vi" || det.startsWith("vi-")) {
    return true;
  }
  // If source already clearly looks Vietnamese with strict diacritics, echoing it is fine
  if (VI_STRICT_DIACRITIC_RE.test(src)) return true;

  const outHasViChar = VI_STRICT_DIACRITIC_RE.test(out);
  const outViWords = (out.match(VI_COMMON_WORD_RE) || []).length;
  const outForeignStops = (out.match(FOREIGN_LATIN_STOP_RE) || []).length;

  // Reject exact echo of a foreign sentence (>= 2 words or >= 8 chars)
  const normSrc = src.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const normOut = out.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  if (normSrc && normSrc === normOut && src.includes(" ")) {
    return false;
  }

  // If output has zero Vietnamese-specific letters AND zero common VI words, reject non-Vietnamese phrases (including 1-2 word English/ES/PT like "I understand", "Thank you")
  const outWords = normOut ? normOut.split(/\s+/).filter(Boolean) : [];
  if (!outHasViChar && outViWords === 0) {
    if (outForeignStops >= 1) return false;
    if (outWords.length >= 2) return false;
    if (
      outWords.length === 1 &&
      outWords[0].length >= 4 &&
      !/^(ok|okay|haha|hehe|hihi|live|tiktok|zalo|tele|telegram|instagram|facebook|vip|pk|idol|game|music|love|cute|nice|cool|good|bye)$/i.test(
        outWords[0]
      )
    ) {
      return false;
    }
  }

  // Word-overlap guard: catches paraphrased Portuguese/Spanish/English like
  // "Estou indo pra casa..." -> "Estou vindo para casa, quando chegar lá entrarei no live"
  const srcWords = new Set(
    (normSrc ? normSrc.split(/\s+/) : []).filter((w) => w.length >= 3 && !/^(live|tiktok|http|www)$/.test(w))
  );
  if (srcWords.size >= 3 && outWords.length >= 3) {
    let overlap = 0;
    for (const w of outWords) {
      if (w.length >= 3 && srcWords.has(w)) overlap++;
    }
    if (overlap / Math.min(srcWords.size, outWords.length) >= 0.45 && !outHasViChar) {
      return false;
    }
    if (outForeignStops >= 2 && outViWords === 0) {
      return false;
    }
  }

  // Even if output contains an accented letter like 'á'/'ã'/'é' shared with PT/ES/FR, catch foreign sentences!
  if (!outHasViChar && outForeignStops >= 2) {
    return false;
  }
  return true;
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
    `Translate ALL bubbles ([Them]/[Me]) into natural spoken Vietnamese (Tiếng Việt with proper diacritics). Never echo foreign text unless already Vietnamese. Match pronouns to [Them]/[Me].\n` +
    `${glossaryBlock}${pronounBlock}${ctxBlock}` +
    `JSON ONLY: {"items":[{"idx":0,"detectedLang":"iso","translatedText":"..."}]}\n` +
    `Msgs:\n${numbered}`;

  const { json, providerLabel } = await callActiveAiJson(prompt, cfg, 0.25, { isBatch: true });
  const out = Array.isArray(json?.items) ? json.items : [];
  const map = new Map();
  for (const row of out) {
    if (row && typeof row.idx === "number" && typeof row.translatedText === "string") {
      const srcItem = items[row.idx];
      const cleanedOut = row.translatedText.trim();
      const detLang = String(row.detectedLang || "auto").trim();
      if (srcItem && !isValidVietnameseOutput(srcItem.text, cleanedOut, detLang)) {
        // Reject foreign-language echo/hallucination so Google Translate fallback handles it cleanly
        continue;
      }
      map.set(row.idx, {
        translatedText: cleanedOut,
        detectedLang: detLang,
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
  const persona = cfg.aiPersona ? `Persona: ${cfg.aiPersona.slice(0, 140)}\n` : "";
  const glossaryBlock = formatGlossaryBlock(cfg.glossary);
  const pronounBlock = formatPronounAndNoteBlock(opts.pronounStyle, opts.contactNote, false, targetLang);
  const trimmedCtx = ctx ? ctx.split("\n").slice(-5).map((l) => l.slice(0, 130)).join("\n") : "";

  const focusMsg = targetCustomerMsg
    ? `Reply to [Them]: ${JSON.stringify(targetCustomerMsg)}\n`
    : `Reply to the latest [Them]/[@viewer] message in context.\n`;
  const ctxBlock = trimmedCtx ? `Chat history:\n${trimmedCtx}\n` : "";

  const prompt =
    `Help Vietnamese user [Me] reply naturally to [Them] (${toneDesc}).\n` +
    `${persona}${glossaryBlock}${pronounBlock}${ctxBlock}${focusMsg}` +
    `Tasks: detect [Them] lang -> incomingVi (VN); pick replyLang (match [Them] if non-VN else ${targetName}); write 3 natural replies in replyLang (1: warm follow-up, 2: open question, 3: short playful) + short VN label + VN meaning.\n` +
    `JSON: {"detectedLang":"","replyLang":"","incomingVi":"","suggestions":[{"label":"","reply":"","vi":""}]}`;

  try {
    const { json, providerLabel } = await callActiveAiJson(prompt, cfg, 0.72, { maxTokens: 650 });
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

let googleGtxCooldownUntil = 0;

async function translateViaClients5Google(text, sourceLang, targetLang) {
  const sl = sourceLang || "auto";
  const tl = targetLang || "vi";
  const url =
    "https://clients5.google.com/translate_a/t" +
    `?client=dict-chrome-ex&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(text)}`;
  const res = await fetchWithTimeout(url, { method: "GET" }, 8000);
  if (!res.ok) {
    throw new Error(`Google Mirror HTTP ${res.status}`);
  }
  const data = await res.json();
  let translatedText = "";
  let detectedLang = sl;
  if (Array.isArray(data)) {
    if (Array.isArray(data[0])) {
      translatedText = String(data[0][0] || "").trim();
      if (typeof data[0][1] === "string" && data[0][1]) {
        detectedLang = data[0][1];
      }
    } else if (typeof data[0] === "string") {
      translatedText = data[0].trim();
    }
  } else if (Array.isArray(data?.sentences)) {
    translatedText = data.sentences.map((s) => String(s?.trans || "")).join("").trim();
    if (typeof data?.src === "string" && data.src) detectedLang = data.src;
  }
  if (!translatedText) {
    throw new Error("Empty Google Mirror translation");
  }
  return {
    translatedText,
    detectedLang,
    provider: "google"
  };
}

async function translateViaGoogle(text, sourceLang, targetLang) {
  const sl = sourceLang || "auto";
  const tl = targetLang || "vi";
  if (Date.now() < googleGtxCooldownUntil) {
    return translateViaClients5Google(text, sl, tl);
  }
  const url =
    "https://translate.googleapis.com/translate_a/single" +
    `?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;

  try {
    const res = await fetchWithTimeout(url, { method: "GET" }, 7000);
    if (!res.ok) {
      if (res.status === 429 || res.status === 403 || res.status >= 500) {
        googleGtxCooldownUntil = Date.now() + 90 * 1000;
        return translateViaClients5Google(text, sl, tl);
      }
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
  } catch (err) {
    return translateViaClients5Google(text, sl, tl).catch(() => {
      throw err;
    });
  }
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
    if (Date.now() >= googleGtxCooldownUntil) {
      try {
        const url =
          "https://translate.googleapis.com/translate_a/single" +
          `?client=gtx&sl=auto&tl=vi&dt=t&q=${encodeURIComponent(joined)}`;
        const res = await fetchWithTimeout(url, { method: "GET" }, 5500);
        if (res.status === 429 || res.status === 403) {
          googleGtxCooldownUntil = Date.now() + 90 * 1000;
        } else if (res.ok) {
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
        // Fallback to clients5 mirror below
      }
    }

    // Fallback: clients5.google.com batch
    try {
      const c5 = await translateViaClients5Google(joined, "auto", "vi");
      const parts = c5.translatedText.split(/\s*\[\[#\]\]\s*/);
      if (parts.length === texts.length && parts.every((p) => p.trim().length > 0)) {
        return parts.map((p) => ({
          translatedText: p.trim(),
          detectedLang: c5.detectedLang || "auto",
          provider: "google"
        }));
      }
    } catch {
      // Fallback to parallel per-item calls below
    }
  }
  return Promise.all(texts.map((t) => translateViaGoogle(t, "auto", "vi")));
}

const TRIVIAL_ZERO_TOKEN_RE =
  /^(?:ok|oke|oki|okay|kk|k+|haha+|hihi+|hehe+|huhu+|kkk+|555+|wkwk+|jaja+|lol|lmao|omg|wow|hi+|hello|hey+|bye+|bye bye|yes|no|yep|nope|yeah|nah|ty|thx|tysm|thanks|thank you|cảm ơn|cam on|dạ|da|vâng|vang|ừ|uh|uhm|hmm+|good|nice|cool|cute|love u|gn|gm)$/i;

function isTrivialAckText(text) {
  const stripped = String(text || "")
    .trim()
    .replace(/[\s!.,?~*\uFE0F\p{Emoji_Presentation}\p{Extended_Pictographic}]+$/gu, "")
    .replace(/^[\s!.,?~*\uFE0F\p{Emoji_Presentation}\p{Extended_Pictographic}]+/gu, "")
    .trim();
  return Boolean(stripped && TRIVIAL_ZERO_TOKEN_RE.test(stripped));
}

function isNonLexicalText(text) {
  const s = String(text || "").trim();
  if (!s) return true;
  const withoutUrlsOrMentions = s.replace(/https?:\/\/\S+|@[a-z0-9_.]+/gi, "").trim();
  if (!/\p{L}/u.test(withoutUrlsOrMentions)) return true;
  const hasNonAscii = /[\u0600-\u06FF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/.test(withoutUrlsOrMentions);
  return !hasNonAscii && withoutUrlsOrMentions.length <= 1;
}

function shouldUseZeroTokenFastPath(text, cfg, opts = {}) {
  if (opts.bypassCache || opts.forceAi) return false;
  if (cfg.tokenSaverMode === false) return false;
  return isTrivialAckText(text);
}

async function handleTranslate(text, sourceLang = "auto", targetLang = "vi", opts = {}) {
  const clean = String(text || "").trim();
  if (!clean) {
    return { ok: false, error: "Không có nội dung để dịch." };
  }
  if (isNonLexicalText(clean)) {
    return {
      ok: true,
      translatedText: clean,
      detectedLang: "auto",
      provider: "local-0tok",
      cached: true
    };
  }

  await ensureCacheLoaded();
  const cfg = await getAllConfig();
  const trivialSkipAi = shouldUseZeroTokenFastPath(clean, cfg, opts);
  const shouldUseAi =
    !trivialSkipAi &&
    Boolean(cfg.useGemini) &&
    hasAnyAiKey(cfg) &&
    opts.preferFast !== true;
  const isCompact = Boolean(opts.compact);

  const activeProv = resolveActiveProvider(cfg);
  const mode = shouldUseAi
    ? activeProv === "groq"
      ? `groq:${cfg.groqModel}`
      : activeProv === "kiro_aws"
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
      const checkViCache = (k) => {
        const hit = getCacheHit(k);
        if (hit && !isValidVietnameseOutput(clean, hit.translatedText, hit.detectedLang)) {
          translationCache.delete(k);
          scheduleDiskFlush();
          return null;
        }
        return hit;
      };
      if (shouldUseAi) {
        const sharedAiHit = checkViCache(getIncomingViSharedKey(clean, true, aiGlossHash));
        if (sharedAiHit) {
          return { ok: true, cached: true, ...sharedAiHit };
        }
      } else {
        const sharedAiHit = checkViCache(getIncomingViSharedKey(clean, true, aiGlossHash));
        if (sharedAiHit) {
          return { ok: true, cached: true, ...sharedAiHit };
        }
        const sharedFreeHit = checkViCache(getIncomingViSharedKey(clean, false, ""));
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
          compact: isCompact,
          forceExtras: Boolean(opts.forceExtras)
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
          try {
            const mmRes = await translateViaMyMemory(clean, sourceLang, targetLang);
            if (isIncomingAutoVi) {
              setCache(getIncomingViSharedKey(clean, false, ""), mmRes);
            }
            return {
              ok: true,
              ...mmRes,
              fallbackReason: String(aiErr?.message || aiErr)
            };
          } catch {
            return {
              ok: false,
              error: `Lỗi AI (${aiErr?.message}) & Google (${gErr?.message})`
            };
          }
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
    ? activeBatchProv === "groq"
      ? `groq-batch:${cfg.groqModel}`
      : activeBatchProv === "kiro_aws"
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
    if (isNonLexicalText(clean)) {
      results[i] = { ok: true, translatedText: clean, detectedLang: "auto", provider: "local-0tok", cached: true };
      continue;
    }

    const sharedKey = getBubbleViSharedKey(clean, speaker, pronounStyle, useAi, glossHash);
    const legacyKey =
      speaker === "them" && pronounStyle === "auto"
        ? getCacheKey(clean, "auto", "vi", mode, "std", glossHash)
        : "";
    const checkBatchHit = (cacheKey) => {
      if (!cacheKey) return null;
      const candidate = getCacheHit(cacheKey);
      if (candidate && !isValidVietnameseOutput(clean, candidate.translatedText, candidate.detectedLang)) {
        translationCache.delete(cacheKey);
        scheduleDiskFlush();
        return null;
      }
      return candidate;
    };
    const hit =
      checkBatchHit(sharedKey) ||
      (!useAi
        ? checkBatchHit(getBubbleViSharedKey(clean, speaker, pronounStyle, true, aiGlossHash))
        : null) ||
      (legacyKey ? checkBatchHit(legacyKey) : null);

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

  const aiCandidates = useAi
    ? uniqueMisses.filter((m) => !(cfg.tokenSaverMode !== false && isTrivialAckText(m.text)))
    : [];

  if (useAi && aiCandidates.length) {
    try {
      const batchMap = await translateBatchViaGemini(
        aiCandidates.map((m) => ({ text: m.text, speaker: m.speaker })),
        cfg,
        chatContext,
        { pronounStyle, contactNote }
      );
      for (let j = 0; j < aiCandidates.length; j++) {
        const m = aiCandidates[j];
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
      if (!useAi && hasAnyAiKey(cfg) && cfg.useGemini) {
        try {
          const aiBatch = await translateBatchViaGemini(
            remaining.map((m) => ({ text: m.text, speaker: m.speaker })),
            cfg,
            chatContext,
            { pronounStyle, contactNote }
          );
          for (let j = 0; j < remaining.length; j++) {
            const m = remaining[j];
            const hit = aiBatch.get(j);
            if (hit && hit.translatedText) {
              setCache(getBubbleViSharedKey(m.text, m.speaker, pronounStyle, true, aiGlossHash), hit);
              for (const idx of m.indices) {
                results[idx] = { ok: true, ...hit };
              }
            }
          }
        } catch {
          // ignore
        }
      }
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

function classifyInboxStageLocal(item) {
  if (item?.dm_locked) return "dm_locked";
  let myC = Math.max(0, Number(item?.my_msg_count) || 0);
  let thC = Math.max(0, Number(item?.their_msg_count) || 0);
  const turns = Math.max(0, Number(item?.turn_count) || 0);
  let lastS = String(item?.last_sender || "").toLowerCase();
  const lastMsg = String(item?.last_message || "").trim();
  const aiScore =
    item?.ai_bond_score !== undefined && item?.ai_bond_score !== null && item?.ai_bond_score !== ""
      ? Number(item.ai_bond_score)
      : null;

  // Smart inference for rows that previously had 0 parsed text counts
  if (myC === 0 && thC === 0 && lastMsg) {
    if (
      /^(bạn|mình|you)\s*:/i.test(lastMsg) ||
      /^(?:bạn đã gửi|you sent|bạn đã chia sẻ|you shared)/i.test(lastMsg) ||
      /^(?:hey|hi)\s+[^!.,\n]{1,35}!\s*(?:love|loved|really like|came across|saw your|glad to)/i.test(lastMsg)
    ) {
      myC = 1;
      lastS = "me";
    } else if (item?.is_unread_verified || lastS === "them") {
      thC = 1;
      lastS = "them";
    }
  }
  if (myC === 0 && thC === 0 && (item?.contacted || item?.contacted_at)) {
    myC = 1;
    lastS = lastS || "me";
  }

  if (myC >= 4 && thC >= 4 && turns >= 6) return "close_bond";
  if (aiScore !== null && !Number.isNaN(aiScore) && aiScore >= 70 && thC >= 2) return "close_bond";
  if (myC >= 2 && thC >= 2 && turns >= 3) return "chatting";
  if (thC > 0 && lastS === "them") return "need_reply";
  if (myC > 0 && thC > 0 && lastS === "me") return "replied_waiting";
  if (myC > 0 && thC == 0) return "sent_no_reply";
  if (thC > 0 && myC == 0) return "need_reply";
  return "new_unclassified";
}

function extractYmdLocal(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  const mIso = s.match(/(\d{4}-\d{2}-\d{2})/);
  if (mIso) return mIso[1];
  const mVn = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (mVn) return `${mVn[3]}-${String(mVn[2]).padStart(2, "0")}-${String(mVn[1]).padStart(2, "0")}`;
  return "";
}

function mergeMessageDatesLocal(rawDates, firstTime = "", lastTime = "", existingDates = "") {
  const found = new Set();
  const pushSrc = (src) => {
    if (!src) return;
    const arr = Array.isArray(src) ? src : String(src).split(/[,\s;]+/);
    for (const part of arr) {
      const ymd = extractYmdLocal(part);
      if (ymd) found.add(ymd);
    }
  };
  pushSrc(rawDates);
  pushSrc(existingDates);
  const fYmd = extractYmdLocal(firstTime);
  if (fYmd) found.add(fYmd);
  const lYmd = extractYmdLocal(lastTime);
  if (lYmd) found.add(lYmd);
  return Array.from(found).sort();
}

function pickBoundaryTimeLocal(newT, oldT, pickMin = true) {
  const nt = String(newT || "").trim().slice(0, 60);
  const ot = String(oldT || "").trim().slice(0, 60);
  if (!nt) return ot;
  if (!ot) return nt;
  const nY = extractYmdLocal(nt);
  const oY = extractYmdLocal(ot);
  if (nY && !oY) return nt;
  if (oY && !nY) return ot;
  const dn = Date.parse(nt.replace(" ", "T"));
  const do_ = Date.parse(ot.replace(" ", "T"));
  if (!Number.isNaN(dn) && !Number.isNaN(do_)) {
    return pickMin ? (dn <= do_ ? nt : ot) : (dn >= do_ ? nt : ot);
  }
  return nt;
}

function computeInboxCareMetricsLocal(item) {
  const myC = Math.max(0, Number(item?.my_msg_count) || 0);
  const thC = Math.max(0, Number(item?.their_msg_count) || 0);
  const turns = Math.max(0, Number(item?.turn_count) || 0);
  const stage = String(item?.stage || "new_unclassified");
  const totalCoins = Math.max(0, Number(item?.total_coins) || 0);
  const coinsAfter = Math.max(0, Number(item?.coins_after_contact) || 0);
  const enteredOwn = Boolean(item?.entered_own_live);
  const enteredLive = Boolean(item?.entered_live);
  const needReply = Boolean(item?.need_reply);
  const gifterLv = Math.max(0, Number(item?.gifter_level) || 0);
  const activeDays = Math.max(0, Number(item?.active_days) || 0);
  const aiScore =
    item?.ai_bond_score !== undefined && item?.ai_bond_score !== null && String(item.ai_bond_score).trim() !== ""
      ? Number(item.ai_bond_score)
      : null;

  let behScore = 0;
  if (stage !== "dm_locked") {
    if (myC > 0) behScore += 8;
    if (thC > 0) behScore += 18;
    behScore += Math.min(32, turns * 4);
    behScore += Math.min(18, thC * 2);
    if (myC > 0 && thC > 0) {
      behScore += Math.round((Math.min(myC, thC) / Math.max(myC, thC)) * 10);
    }
    if (enteredOwn) behScore += 10;
    else if (enteredLive) behScore += 4;
    if (coinsAfter > 0) behScore += 12;
    else if (totalCoins > 0) behScore += 6;
    behScore = Math.min(100, behScore);
  }
  const bondScore = Math.max(
    0,
    Math.min(100, aiScore !== null && !Number.isNaN(aiScore) ? Math.round(behScore * 0.5 + aiScore * 0.5) : behScore)
  );
  let bondTier = "cold";
  let bondLabel = "Lạnh";
  if (bondScore >= 85) {
    bondTier = "vip_soulmate";
    bondLabel = "Tri kỷ / VIP";
  } else if (bondScore >= 70) {
    bondTier = "close";
    bondLabel = "Thân thiết";
  } else if (bondScore >= 50) {
    bondTier = "warm";
    bondLabel = "Ấm / Hợp gu";
  } else if (bondScore >= 25) {
    bondTier = "warming";
    bondLabel = "Mới quen";
  }

  const stageProgressMap = {
    new_unclassified: 5,
    dm_locked: 10,
    sent_no_reply: 25,
    replied_waiting: 50,
    need_reply: 55,
    chatting: 70,
    close_bond: 85
  };
  let careProgress = stageProgressMap[stage] ?? 10;
  if (enteredOwn) careProgress += 10;
  else if (enteredLive) careProgress += 4;
  if (coinsAfter > 0) careProgress = 100;
  careProgress = Math.min(100, careProgress);

  let nextAction = "Mở DM kiểm tra";
  if (stage === "dm_locked") nextAction = "Tìm IG/TG ở Bio";
  else if (needReply) nextAction = "Trả lời khách ngay";
  else if (stage === "close_bond" && coinsAfter === 0) nextAction = "Rủ vào live mình";
  else if (stage === "close_bond") nextAction = "Chăm VIP sát";
  else if (stage === "chatting") nextAction = "Giữ nhiệt, hỏi thăm";
  else if (stage === "replied_waiting") nextAction = "Chờ rep / nhắn bồi";
  else if (stage === "sent_no_reply") nextAction = "Chờ rep (nhắc sau 24h)";

  const datesList = mergeMessageDatesLocal(item?.message_dates, item?.first_message_time, item?.last_message_time);
  const chatDaysCount = Math.max(
    Number(item?.chat_days_count) || 0,
    datesList.length,
    String(item?.first_message_time || "").trim() && myC + thC > 0 ? 1 : 0
  );
  const totalMsgs = myC + thC;

  let hardness = 0;
  if (totalCoins >= 5000) hardness += 45;
  else if (totalCoins >= 1000) hardness += 35;
  else if (totalCoins >= 200) hardness += 22;
  else if (totalCoins > 0) hardness += 12;
  hardness += Math.min(18, activeDays * 6);
  if (gifterLv >= 32) hardness += 15;
  else if (gifterLv >= 28) hardness += 10;
  else if (gifterLv >= 20) hardness += 5;
  hardness += Math.min(14, chatDaysCount * 5);
  hardness += Math.min(12, thC);
  if (enteredOwn) hardness += 8;
  if (coinsAfter > 0) hardness += 10;
  const hardnessScore = Math.max(0, Math.min(100, Math.round(hardness * 0.7 + bondScore * 0.3)));

  let customerTier = "lanh_im";
  let customerTierLabel = "❄️ Lạnh / Ít rep";
  if (
    totalCoins >= 1000 ||
    (activeDays >= 2 && totalCoins > 0) ||
    (gifterLv >= 28 && thC >= 5) ||
    (thC >= 12 && turns >= 10 && chatDaysCount >= 2)
  ) {
    customerTier = "khach_cung";
    customerTierLabel = "💎 User Cứng / Ruột";
  } else if (bondScore >= 65 || totalMsgs >= 14 || turns >= 6) {
    customerTier = "than_thiet";
    customerTierLabel = "💖 Thân thiết / Nhắn nhiều";
  } else if (thC > 0 || totalCoins > 0) {
    customerTier = "tiem_nang";
    customerTierLabel = "🌱 Đang lên / Ấm";
  }

  return {
    bond_score: bondScore,
    bond_tier: bondTier,
    bond_label: bondLabel,
    care_progress: careProgress,
    next_action: nextAction,
    total_msgs: totalMsgs,
    chat_days_count: chatDaysCount,
    message_dates: datesList,
    hardness_score: hardnessScore,
    customer_tier: customerTier,
    customer_tier_label: customerTierLabel
  };
}

function buildLocalInboxReportResponse(storeObj, vipStore, ownIdols = "") {
  const ownSet = new Set(
    String(ownIdols || "")
      .replace(/[\n\s]+/g, ",")
      .split(",")
      .map((s) => s.trim().replace(/^@+/, "").toLowerCase())
      .filter(Boolean)
  );
  const stageCounts = {
    sent_no_reply: 0,
    replied_waiting: 0,
    need_reply: 0,
    chatting: 0,
    close_bond: 0,
    dm_locked: 0,
    new_unclassified: 0
  };
  const stageCoins = { ...stageCounts };
  const tierCounts = {
    khach_cung: 0,
    than_thiet: 0,
    tiem_nang: 0,
    lanh_im: 0
  };
  const tierCoins = { ...tierCounts };
  const items = [];
  let needReplyTotal = 0;
  let giftedCount = 0;
  let totalCoins = 0;
  let enteredLiveCount = 0;
  let enteredOwnLiveCount = 0;

  for (const raw of Object.values(storeObj || {})) {
    if (!raw || typeof raw !== "object") continue;
    const uname = String(raw.username || "").replace(/^@+/, "").toLowerCase();
    const vipKey = uname ? `tiktok:@${uname}` : "";
    const vip = vipKey && vipStore ? vipStore[vipKey] : null;
    const rawCoins = Math.max(0, Number(raw.manual_coins ?? 0) || 0);
    const manualLive = Math.max(0, Number(raw.manual_entered_live ?? 0) || 0);
    const coins = rawCoins;
    const enteredLive = manualLive > 0 || coins > 0;
    const enteredOwnLive = manualLive >= 2;
    const idolsStr = String(raw.idols || vip?.idols || "");
    const needReply = String(raw.last_sender || "") === "them" && Number(raw.their_msg_count || 0) > 0;
    const stKey = stageCounts[raw.stage] !== undefined ? raw.stage : classifyInboxStageLocal(raw);
    const baseItem = {
      ...raw,
      stage: stKey,
      username: uname,
      gifter_level: raw.gifter_level ?? vip?.lv ?? null,
      detected_country: raw.detected_country || vip?.cc || "",
      manual_entered_live: coins > 0 && manualLive === 0 ? 1 : manualLive,
      manual_coins: coins,
      total_coins: coins,
      coins_after_contact: coins,
      est_usd: Math.round(coins * 0.005 * 100) / 100,
      biggest_gift: raw.biggest_gift || "",
      gifts_summary: raw.gifts_summary || "",
      idols: idolsStr,
      entered_live: enteredLive,
      entered_own_live: enteredOwnLive,
      need_reply: needReply,
      matched_db: Boolean(raw.matched_db || vip)
    };
    const careMetrics = computeInboxCareMetricsLocal(baseItem);
    const enriched = { ...baseItem, ...careMetrics };
    stageCounts[stKey]++;
    stageCoins[stKey] += coins;
    tierCounts[enriched.customer_tier] = (tierCounts[enriched.customer_tier] || 0) + 1;
    tierCoins[enriched.customer_tier] = (tierCoins[enriched.customer_tier] || 0) + coins;
    if (needReply) needReplyTotal++;
    if (enteredLive) enteredLiveCount++;
    if (enteredOwnLive) enteredOwnLiveCount++;
    if (coins > 0) {
      giftedCount++;
      totalCoins += coins;
    }
    items.push(enriched);
  }
  // Auto-clean polluted duplicate nicknames (e.g. left-sidebar pinned name repeated across >= 4 distinct @usernames)
  const nickUsersMap = new Map();
  for (const it of items) {
    const nLow = String(it.nickname || "").trim().toLowerCase();
    const uLow = String(it.username || "").trim().toLowerCase();
    if (!nLow || !uLow) continue;
    if (!nickUsersMap.has(nLow)) nickUsersMap.set(nLow, new Set());
    nickUsersMap.get(nLow).add(uLow);
  }
  const pollutedNicks = new Set();
  for (const [nLow, uSet] of nickUsersMap.entries()) {
    if (uSet.size >= 4) pollutedNicks.add(nLow);
  }
  if (pollutedNicks.size) {
    for (const it of items) {
      const nLow = String(it.nickname || "").trim().toLowerCase();
      const uLow = String(it.username || "").trim().toLowerCase();
      if (nLow && pollutedNicks.has(nLow)) {
        const tokens = nLow.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter((t) => t.length >= 3);
        const matchesUser = uLow && tokens.some((t) => uLow.includes(t));
        if (!matchesUser) {
          const vipHit = uLow && vipStore ? vipStore[`tiktok:@${uLow}`] : null;
          it.nickname = vipHit?.n && String(vipHit.n).toLowerCase() !== nLow ? vipHit.n : "";
        }
      }
    }
  }

  items.sort((a, b) => (Number(b.total_coins) || 0) - (Number(a.total_coins) || 0) || String(b.updated_at || "").localeCompare(String(a.updated_at || "")));
  return {
    ok: true,
    total: items.length,
    summary: {
      total_scanned: items.length,
      total_messaged: items.filter((x) => Number(x.my_msg_count || 0) > 0).length,
      need_reply_total: needReplyTotal,
      entered_live_count: enteredLiveCount,
      entered_own_live_count: enteredOwnLiveCount,
      gifted_count: giftedCount,
      total_coins: totalCoins,
      total_est_usd: Math.round(totalCoins * 0.005 * 100) / 100,
      total_coins_after_contact: items.reduce((acc, x) => acc + (Number(x.coins_after_contact) || 0), 0),
      stage_counts: stageCounts,
      stage_coins: stageCoins,
      tier_counts: tierCounts,
      tier_coins: tierCoins
    },
    items
  };
}

const INBOX_REPORT_RESET_TOKEN = "reset_20261220_manual_live_v1";
const INBOX_REPORT_STAGE_FIX_TOKEN = "fix_noseen_needreply_20261221";

async function ensureCleanInboxResetLocal() {
  const data = await new Promise((resolve) => {
    chrome.storage.local.get(
      { [INBOX_REPORT_KEY]: {}, [INBOX_REPORT_META_KEY]: {} },
      resolve
    );
  });
  const meta = data?.[INBOX_REPORT_META_KEY] || {};
  if (meta.resetToken !== INBOX_REPORT_RESET_TOKEN) {
    const nextMeta = {
      ...meta,
      resetToken: INBOX_REPORT_RESET_TOKEN,
      stageFixToken: INBOX_REPORT_STAGE_FIX_TOKEN,
      lastResetAt: new Date().toISOString()
    };
    await new Promise((resolve) => {
      chrome.storage.local.set(
        { [INBOX_REPORT_KEY]: {}, [INBOX_REPORT_META_KEY]: nextMeta },
        resolve
      );
    });
    return true;
  }
  // Heal stale false-need_reply rows created before unread-detection fix (preserving all manual coins/notes/stages!)
  if (meta.stageFixToken !== INBOX_REPORT_STAGE_FIX_TOKEN) {
    const store = { ...(data?.[INBOX_REPORT_KEY] || {}) };
    let mutated = false;
    for (const [k, row] of Object.entries(store)) {
      if (!row || typeof row !== "object") continue;
      if (
        !row.stage_manual &&
        !row.is_unread_verified &&
        Number(row.turn_count || 0) === 0 &&
        Number(row.my_msg_count || 0) === 0 &&
        Number(row.their_msg_count || 0) === 1 &&
        row.stage === "need_reply"
      ) {
        const nextRow = { ...row, their_msg_count: 0, last_sender: "" };
        nextRow.stage = classifyInboxStageLocal(nextRow);
        store[k] = nextRow;
        mutated = true;
      }
    }
    const nextMeta = { ...meta, stageFixToken: INBOX_REPORT_STAGE_FIX_TOKEN };
    await new Promise((resolve) => {
      chrome.storage.local.set(
        mutated ? { [INBOX_REPORT_KEY]: store, [INBOX_REPORT_META_KEY]: nextMeta } : { [INBOX_REPORT_META_KEY]: nextMeta },
        resolve
      );
    });
    return mutated;
  }
  return false;
}

async function handleInboxReportGet(ownIdols = "") {
  await ensureCleanInboxResetLocal();
  return new Promise((resolve) => {
    chrome.storage.local.get(
      { [INBOX_REPORT_KEY]: {}, [VIP_DOSSIERS_KEY]: {}, [INBOX_REPORT_META_KEY]: {} },
      (data) => {
        const meta = data?.[INBOX_REPORT_META_KEY] || {};
        const useOwn = ownIdols || meta.ownIdols || "";
        const res = buildLocalInboxReportResponse(
          data?.[INBOX_REPORT_KEY] || {},
          data?.[VIP_DOSSIERS_KEY] || {},
          useOwn
        );
        resolve({ ...res, meta });
      }
    );
  });
}

async function handleInboxReportSync(payload) {
  await ensureCleanInboxResetLocal();
  const incoming = Array.isArray(payload?.items) ? payload.items : [];
  const ownIdols = String(payload?.ownIdols || "").trim();
  const syncCrm = payload?.syncCrm !== false;
  const nowIso = new Date().toISOString();

  // 1. Merge into local storage first so data is never lost even if Studio is closed
  const storageData = await new Promise((resolve) => {
    chrome.storage.local.get(
      { [INBOX_REPORT_KEY]: {}, [VIP_DOSSIERS_KEY]: {}, [INBOX_REPORT_META_KEY]: {} },
      resolve
    );
  });
  const store = { ...(storageData?.[INBOX_REPORT_KEY] || {}) };
  const vipStore = storageData?.[VIP_DOSSIERS_KEY] || {};
  const meta = {
    ...(storageData?.[INBOX_REPORT_META_KEY] || {}),
    ownIdols: ownIdols || storageData?.[INBOX_REPORT_META_KEY]?.ownIdols || "",
    lastSyncedAt: nowIso
  };

  // Build unique nickname -> user_key map so No-Seen sidebar scans (which may lack @username) merge into existing rows
  const nickToKey = new Map();
  for (const [existingKey, existingObj] of Object.entries(store)) {
    const nLow = String(existingObj?.nickname || "").trim().toLowerCase();
    if (!nLow || nLow.length < 2) continue;
    if (!nickToKey.has(nLow)) nickToKey.set(nLow, existingKey);
    else if (nickToKey.get(nLow) !== existingKey) nickToKey.set(nLow, null);
  }
  for (const [vipKey, vipObj] of Object.entries(vipStore || {})) {
    const nLow = String(vipObj?.n || vipObj?.nickname || "").trim().toLowerCase();
    if (!nLow || nLow.length < 2) continue;
    if (!nickToKey.has(nLow)) nickToKey.set(nLow, vipKey);
  }

  for (const raw of incoming) {
    if (!raw || typeof raw !== "object") continue;
    const platform = String(raw.platform || "tiktok").toLowerCase();
    let cleanU = String(raw.username || raw.u || "").trim().replace(/^@+/, "").toLowerCase();
    const nick = String(raw.nickname || raw.n || "").trim();
    const resolvedByNick = !cleanU && nick ? nickToKey.get(nick.toLowerCase()) : "";
    if (!cleanU && resolvedByNick && resolvedByNick.startsWith(`${platform}:@`)) {
      cleanU = resolvedByNick.slice(`${platform}:@`.length);
    }
    const key =
      (cleanU ? `${platform}:@${cleanU}` : "") ||
      resolvedByNick ||
      String(raw.user_key || "").trim() ||
      (nick ? `${platform}:nick:${nick.toLowerCase().slice(0, 60)}` : "");
    if (!key) continue;
    const existing = store[key] || {};
    const firstT = pickBoundaryTimeLocal(raw.first_message_time, existing.first_message_time, true);
    const lastT = pickBoundaryTimeLocal(raw.last_message_time, existing.last_message_time, false);
    const mergedDates = mergeMessageDatesLocal(raw.message_dates, firstT, lastT, existing.message_dates);
    const hasManualOverride = Boolean(raw.manual_live_override) || ("manual_entered_live" in raw) || ("manual_coins" in raw);
    const nextManualCoins = hasManualOverride
      ? Math.max(0, Number(raw.manual_coins ?? raw.total_coins ?? 0) || 0)
      : Math.max(0, Number(existing.manual_coins ?? 0) || 0);
    let nextManualLive = hasManualOverride
      ? Math.max(0, Number(raw.manual_entered_live ?? (raw.entered_own_live ? 2 : raw.entered_live ? 1 : 0)) || 0)
      : Math.max(0, Number(existing.manual_entered_live ?? 0) || 0);
    if (nextManualCoins > 0 && nextManualLive === 0) nextManualLive = 1;
    const allowPassiveOverwrite =
      Boolean(raw.passive_sidebar_scan) &&
      Number(existing.turn_count || 0) === 0 &&
      Number(existing.my_msg_count || 0) + Number(existing.their_msg_count || 0) <= 1;
    const merged = {
      ...existing,
      ...raw,
      user_key: key,
      platform,
      username: cleanU || existing.username || "",
      nickname: nick || existing.nickname || "",
      profile_url: raw.profile_url || existing.profile_url || (cleanU && platform === "tiktok" ? `https://www.tiktok.com/@${cleanU}` : ""),
      my_msg_count: allowPassiveOverwrite
        ? Number(raw.my_msg_count || 0)
        : Math.max(Number(raw.my_msg_count || 0), Number(existing.my_msg_count || 0)),
      their_msg_count: allowPassiveOverwrite
        ? Number(raw.their_msg_count || 0)
        : Math.max(Number(raw.their_msg_count || 0), Number(existing.their_msg_count || 0)),
      turn_count: Math.max(Number(raw.turn_count || 0), Number(existing.turn_count || 0)),
      last_sender: allowPassiveOverwrite ? String(raw.last_sender || "") : (raw.last_sender || existing.last_sender || ""),
      manual_entered_live: nextManualLive,
      manual_coins: nextManualCoins,
      first_message_time: firstT,
      last_message_time: lastT,
      message_dates: mergedDates,
      chat_days_count: Math.max(mergedDates.length, Number(raw.chat_days_count || 0), Number(existing.chat_days_count || 0)),
      updated_at: nowIso,
      scanned_at: raw.scanned_at || nowIso
    };
    if (existing.stage_manual) {
      merged.stage = existing.stage;
      merged.stage_manual = 1;
    } else if (!raw.stage_manual) {
      merged.stage = classifyInboxStageLocal(merged);
      merged.stage_manual = 0;
    }
    store[key] = merged;
  }

  // Cap local store size
  const entries = Object.entries(store);
  let finalStore = store;
  if (entries.length > MAX_INBOX_REPORT_ITEMS) {
    entries.sort((a, b) => String(a[1]?.updated_at || "").localeCompare(String(b[1]?.updated_at || "")));
    finalStore = Object.fromEntries(entries.slice(-MAX_INBOX_REPORT_ITEMS));
  }

  await new Promise((resolve) => {
    chrome.storage.local.set(
      { [INBOX_REPORT_KEY]: finalStore, [INBOX_REPORT_META_KEY]: meta },
      resolve
    );
  });

async function discoverStudioTabIds() {
  await ensureStudioTabsLoaded();
  try {
    if (chrome.tabs?.query) {
      const tabs = await chrome.tabs.query({
        url: ["http://localhost/*", "http://127.0.0.1/*", "https://*.trycloudflare.com/*"]
      });
      let changed = false;
      for (const t of tabs || []) {
        if (typeof t?.id === "number" && t.id > 0 && !studioTabIds.has(t.id)) {
          studioTabIds.add(t.id);
          changed = true;
        }
      }
      if (changed) persistStudioTabs();
    }
  } catch {
    // ignore
  }
  return Array.from(studioTabIds);
}

async function tryDirectStudioSync(syncItems, ownIdols, syncCrm) {
  const bases = ["http://127.0.0.1:8000", "http://localhost:8000", "http://127.0.0.1:3000", "http://localhost:3000"];
  for (const base of bases) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3200);
      const res = await fetch(`${base}/api/inbox-report/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ items: syncItems, own_idols: ownIdols, sync_crm: syncCrm }),
        signal: ctrl.signal
      });
      clearTimeout(t);
      if (!res.ok) continue;
      const data = await res.json();
      if (data && data.ok && Array.isArray(data.items)) {
        return data;
      }
    } catch {
      // try next base URL
    }
  }
  return null;
}

  // 2. Relay to open TikTok Studio tab (auto-discovered!) OR direct fetch to local backend to auto-fill coins/gifts/live!
  const candidateTabIds = await discoverStudioTabIds();
  let studioRes = null;
  let pruned = false;
  const syncItems = incoming.length ? incoming : Object.values(finalStore);
  for (const tabId of candidateTabIds) {
    try {
      const resp = await chrome.tabs.sendMessage(tabId, {
        type: "SYNC_INBOX_REPORT",
        items: syncItems,
        ownIdols: meta.ownIdols,
        syncCrm
      });
      if (resp && resp.ok && Array.isArray(resp.items)) {
        studioRes = resp;
        break;
      }
    } catch {
      studioTabIds.delete(tabId);
      pruned = true;
    }
  }
  if (pruned) persistStudioTabs();

  // Fallback: direct authenticated fetch to localhost:8000 / 3000 when Studio tab wasn't open or reloaded
  if (!studioRes) {
    studioRes = await tryDirectStudioSync(syncItems, meta.ownIdols, syncCrm);
  }

  if (studioRes && studioRes.ok) {
    const mergedFromStudio = { ...finalStore };
    for (const stItem of studioRes.items || []) {
      if (stItem?.user_key) {
        mergedFromStudio[stItem.user_key] = stItem;
      }
    }
    await new Promise((resolve) => {
      chrome.storage.local.set(
        {
          [INBOX_REPORT_KEY]: mergedFromStudio,
          [INBOX_REPORT_META_KEY]: { ...meta, studioMatchedAt: nowIso }
        },
        resolve
      );
    });
    return {
      ...studioRes,
      studioConnected: true,
      meta: { ...meta, studioMatchedAt: nowIso }
    };
  }

  const localResp = buildLocalInboxReportResponse(finalStore, vipStore, meta.ownIdols);
  return {
    ...localResp,
    studioConnected: false,
    meta
  };
}

async function handleInboxReportUpdateItem(payload) {
  const userKey = String(payload?.user_key || "").trim();
  if (!userKey) return { ok: false, error: "Thiếu user_key" };
  const data = await new Promise((resolve) => {
    chrome.storage.local.get({ [INBOX_REPORT_KEY]: {} }, resolve);
  });
  const store = { ...(data?.[INBOX_REPORT_KEY] || {}) };
  if (!store[userKey]) return { ok: false, error: "Không tìm thấy hội thoại." };
  const cur = { ...store[userKey], updated_at: new Date().toISOString() };
  if (typeof payload.stage === "string") {
    if (payload.stage === "auto") {
      cur.stage_manual = 0;
      cur.stage = classifyInboxStageLocal(cur);
    } else {
      cur.stage = payload.stage;
      cur.stage_manual = 1;
    }
  }
  if (typeof payload.note === "string") {
    cur.note = payload.note.trim();
  }
  if (typeof payload.manual_coins === "number") {
    cur.manual_coins = Math.max(0, Math.round(payload.manual_coins));
    cur.total_coins = cur.manual_coins;
    if (cur.manual_coins > 0 && typeof payload.manual_entered_live !== "number" && !cur.manual_entered_live) {
      cur.manual_entered_live = 1;
    }
  }
  if (typeof payload.manual_entered_live === "number") {
    cur.manual_entered_live = Math.max(0, Math.round(payload.manual_entered_live));
    cur.entered_live = cur.manual_entered_live > 0;
    cur.entered_own_live = cur.manual_entered_live >= 2;
  }
  store[userKey] = cur;
  await new Promise((resolve) => chrome.storage.local.set({ [INBOX_REPORT_KEY]: store }, resolve));

  await ensureStudioTabsLoaded();
  let pruned = false;
  for (const tabId of Array.from(studioTabIds)) {
    try {
      await chrome.tabs.sendMessage(tabId, {
        type: "UPDATE_INBOX_REPORT_ITEM",
        payload: {
          user_key: userKey,
          stage: payload.stage,
          note: payload.note,
          manual_entered_live: payload.manual_entered_live,
          manual_coins: payload.manual_coins
        }
      });
    } catch {
      studioTabIds.delete(tabId);
      pruned = true;
    }
  }
  if (pruned) persistStudioTabs();
  return { ok: true, item: cur };
}

async function handleInboxReportScoreBond(transcript, username = "") {
  const cfg = await getAllConfig();
  if (!hasAnyAiKey(cfg)) {
    return { ok: false, error: "Chưa có AI Key." };
  }
  const cleanText = String(transcript || "").trim().slice(0, 1800);
  if (!cleanText) return { ok: false, error: "Hội thoại trống." };
  const prompt =
    `Analyze this TikTok DM conversation between [Me] (our host/team) and [Them] (@${username || "customer"}).\n` +
    `Score how warm/close/trusting the relationship is from 0 to 100:\n` +
    `- 0-25: cold / no reply / short polite reply only\n` +
    `- 26-54: casual small talk / replied once or twice\n` +
    `- 55-69: active friendly conversation\n` +
    `- 70-100: warm/close/affectionate bond (personal sharing, flirting, promised to visit LIVE, shared IG/TG/WA, regular supporter)\n` +
    `Return strict JSON: {"score": 0, "reason": "lý do ngắn gọn tối đa 10 từ tiếng Việt"}\n\n` +
    `Chat:\n${cleanText}`;
  try {
    const { json } = await callActiveAiJson(prompt, cfg, 0.2, { compact: true });
    const score = Math.max(0, Math.min(100, Math.round(Number(json?.score) || 0)));
    const reason = String(json?.reason || "").trim().slice(0, 120);
    return { ok: true, score, reason };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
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
    if (!existing.v33AutoChatSafeMigrated) {
      next.aiAutoChat = false;
      next.v33AutoChatSafeMigrated = true;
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

  if (msg.type === "INBOX_REPORT_SYNC") {
    handleInboxReportSync(msg.payload || msg)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "INBOX_REPORT_GET") {
    handleInboxReportGet(msg.ownIdols || "")
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "INBOX_REPORT_UPDATE_ITEM") {
    handleInboxReportUpdateItem(msg.payload || msg)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: String(err?.message || err) }));
    return true;
  }

  if (msg.type === "INBOX_REPORT_CLEAR") {
    chrome.storage.local.set(
      {
        [INBOX_REPORT_KEY]: {},
        [INBOX_REPORT_META_KEY]: { resetToken: INBOX_REPORT_RESET_TOKEN, lastResetAt: new Date().toISOString() }
      },
      async () => {
        try {
          const tabIds = await discoverStudioTabIds();
          for (const tabId of tabIds) {
            chrome.tabs.sendMessage(tabId, { type: "CLEAR_INBOX_REPORT" }).catch(() => {});
          }
        } catch {
          // ignore
        }
        sendResponse({ ok: true });
      }
    );
    return true;
  }

  if (msg.type === "INBOX_REPORT_SCORE_BOND") {
    handleInboxReportScoreBond(msg.transcript, msg.username)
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
      bypassCache: Boolean(msg.bypassCache),
      forceAi: Boolean(msg.forceAi),
      forceExtras: Boolean(msg.forceExtras)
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

  if (msg.type === "TEST_GROQ") {
    handleTestGroq(msg.payload || msg)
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
