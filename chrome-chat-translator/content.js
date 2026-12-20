/* ChatTrans AI v3.0.0 — In-Page 2-Way Multinational Chat Translator, Speaker Attribution & VIP Whale HUD */
(() => {
  if (window.__CHATTRANS_LOADED__) return;
  window.__CHATTRANS_LOADED__ = true;

  const LANGUAGES = [
    { code: "en", flag: "🇺🇸", label: "Tiếng Anh (EN)" },
    { code: "es", flag: "🇪🇸", label: "Tây Ban Nha (ES)" },
    { code: "th", flag: "🇹🇭", label: "Tiếng Thái (TH)" },
    { code: "id", flag: "🇮🇩", label: "Indonesia (ID)" },
    { code: "ja", flag: "🇯🇵", label: "Tiếng Nhật (JA)" },
    { code: "ko", flag: "🇰🇷", label: "Tiếng Hàn (KO)" },
    { code: "zh-CN", flag: "🇨🇳", label: "Tiếng Trung (ZH)" },
    { code: "ar", flag: "🇸🇦", label: "Tiếng Ả Rập (AR)" },
    { code: "pt", flag: "🇧🇷", label: "Bồ Đào Nha (PT)" },
    { code: "ru", flag: "🇷🇺", label: "Tiếng Nga (RU)" },
    { code: "fr", flag: "🇫🇷", label: "Tiếng Pháp (FR)" },
    { code: "de", flag: "🇩🇪", label: "Tiếng Đức (DE)" },
    { code: "tr", flag: "🇹🇷", label: "Thổ Nhĩ Kỳ (TR)" },
    { code: "tl", flag: "🇵🇭", label: "Philippines (TL)" },
    { code: "ms", flag: "🇲🇾", label: "Malaysia (MS)" },
    { code: "vi", flag: "🇻🇳", label: "Tiếng Việt (VI)" }
  ];

  const PRONOUN_OPTIONS = [
    { id: "auto", label: "Tự động" },
    { id: "em-anh", label: "Em-Anh" },
    { id: "em-chi", label: "Em-Chị" },
    { id: "minh-ban", label: "Mình-Bạn" },
    { id: "anh-em", label: "Anh-Em" }
  ];
  const VALID_PRONOUNS = new Set(PRONOUN_OPTIONS.map((p) => p.id));

  const LANG_MAP = new Map(LANGUAGES.map((l) => [l.code.toLowerCase(), l]));

  function getLangInfo(code) {
    if (!code) return { code: "en", flag: "🌐", label: "Tự động" };
    const low = String(code).toLowerCase();
    if (LANG_MAP.has(low)) return LANG_MAP.get(low);
    const short = low.split("-")[0];
    if (short === "zh") return LANG_MAP.get("zh-cn");
    if (LANG_MAP.has(short)) return LANG_MAP.get(short);
    return { code, flag: "🌐", label: String(code).toUpperCase() };
  }

  function mapCountryCodeToLang(cc, sampleText = "") {
    const c = String(cc || "").trim().toUpperCase();
    if (!c) return "en";
    if (c === "JP") return "ja";
    if (c === "KR") return "ko";
    if (c === "TH") return "th";
    if (c === "ID") return "id";
    if (c === "MY") return "ms";
    if (c === "PH") return "tl";
    if (c === "CN" || c === "TW" || c === "HK" || c === "ZH") return "zh-CN";
    if (c === "BR" || c === "PT") return "pt";
    if (c === "AR") {
      return /[\u0600-\u06FF]/.test(sampleText) ? "ar" : "es";
    }
    if (["ES", "LATAM", "MX", "CO", "CL", "PE", "VE", "EC", "UY"].includes(c)) return "es";
    if (["SA", "AE", "QA", "KW", "ME", "MENA", "EG", "BH", "OM", "JO", "IQ", "LB", "MA", "ARAB"].includes(c)) {
      return "ar";
    }
    if (["RU", "UA", "KZ", "BY"].includes(c)) return "ru";
    if (c === "FR" || c === "BE") return "fr";
    if (c === "DE" || c === "AT") return "de";
    if (c === "TR") return "tr";
    return "en";
  }

  function decodeBase64UrlUtf8Json(b64url) {
    const norm = String(b64url || "")
      .trim()
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    if (!norm) return null;
    const padded = norm + "=".repeat((4 - (norm.length % 4)) % 4);
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const jsonStr = new TextDecoder("utf-8").decode(bytes);
    return JSON.parse(jsonStr);
  }

  let settings = {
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
    groqModel: "openai/gpt-oss-120b",
    xkiroModel: "qwen/qwen3.8-omni-flash:free",
    kiroAwsModel: "claude-sonnet-4-5",
    aiTone: "friendly",
    dockAnchor: "bottom-right",
    dockCustomPos: null,
    drawerCustomPos: null,
    keepDrawerOpen: false,
    hasGeminiKey: false,
    hasGroqKey: false,
    hasXkiroKey: false,
    hasKiroAwsKey: false
  };

  function isStudioPage() {
    const h = location.hostname.toLowerCase();
    return h === "localhost" || h === "127.0.0.1" || h.endsWith(".trycloudflare.com");
  }

  function isTikTokLivePage() {
    const h = location.hostname.toLowerCase();
    if (!h.includes("tiktok.com")) return false;
    return /(^|\/)live(\/|$)/i.test(location.pathname);
  }

  function isChatWebsite() {
    const h = location.hostname.toLowerCase();
    return (
      h.includes("tiktok.com") ||
      h.includes("instagram.com") ||
      h.includes("telegram.org") ||
      h.includes("whatsapp.com") ||
      h.includes("messenger.com") ||
      h.includes("facebook.com") ||
      h.includes("discord.com") ||
      h.includes("x.com") ||
      h.includes("twitter.com") ||
      h.includes("zalo.me") ||
      h.includes("shopee.")
    );
  }

  // ===== TikTok Studio Bridge (localhost / 127.0.0.1 / *.trycloudflare.com) =====
  function setupStudioBridge() {
    if (!isStudioPage()) return;
    const registerTab = () => {
      try {
        chrome.runtime.sendMessage({ type: "STUDIO_REGISTER" }, () => {
          void chrome.runtime?.lastError;
        });
      } catch {
        // ignore
      }
    };
    registerTab();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") registerTab();
    });

    window.addEventListener("message", (e) => {
      const d = e?.data;
      if (!d || typeof d !== "object") return;
      if (d.source === "OLYMPIC_TIKTOK_STUDIO" && d.type === "SYNC_VIP_WHALE" && d.payload) {
        try {
          chrome.runtime.sendMessage(
            { type: "SAVE_VIP_DOSSIER", payload: d.payload, fromStudio: true },
            (res) => {
              void chrome.runtime?.lastError;
              window.postMessage(
                {
                  source: "CHATTRANS_EXTENSION",
                  type: "SYNC_VIP_WHALE_ACK",
                  ok: Boolean(res?.ok),
                  savedCount: res?.savedCount || 0,
                  total: res?.total || 0
                },
                "*"
              );
            }
          );
        } catch {
          // ignore
        }
      } else if (d.source === "OLYMPIC_TIKTOK_STUDIO" && d.type === "ANALYZE_WHALE_PROFILE" && d.detail) {
        const reqId = String(d.requestId || "");
        try {
          window.postMessage(
            {
              source: "CHATTRANS_EXTENSION",
              type: "ANALYZE_WHALE_PROFILE_ACK",
              requestId: reqId
            },
            "*"
          );
          chrome.runtime.sendMessage(
            { type: "ANALYZE_WHALE_PROFILE", detail: d.detail, fromStudio: true },
            (res) => {
              const errMsg = chrome.runtime?.lastError?.message;
              window.postMessage(
                {
                  source: "CHATTRANS_EXTENSION",
                  type: "WHALE_PROFILE_RESULT",
                  requestId: reqId,
                  result: errMsg ? { ok: false, error: errMsg } : res || { ok: false, error: "Empty AI response" }
                },
                "*"
              );
            }
          );
        } catch (err) {
          window.postMessage(
            {
              source: "CHATTRANS_EXTENSION",
              type: "WHALE_PROFILE_RESULT",
              requestId: reqId,
              result: { ok: false, error: String(err?.message || err) }
            },
            "*"
          );
        }
      }
    });
  }
  setupStudioBridge();

  let lastEditable = null;
  let drawerOpen = false;
  let isTranslatingInput = false;
  let autoObserver = null;
  let autoScanTimer = null;
  let bubbleIntersectObserver = null;
  let visibleQueue = [];
  let visibleFlushTimer = null;
  let activeContactId = "";
  let contactLangMap = {};
  let contactsMap = {}; // cid -> { lang, pronoun, note }
  let vipDossiers = {}; // "tiktok:@username" -> dossier
  let sessionPronoun = "auto";
  let lastUndoState = null; // { el, text }
  let scratchSeq = 0;
  let tipReqSeq = 0;

  const CONTACT_LANG_KEY = "chattrans_contact_langs_v1";
  const CONTACTS_V2_KEY = "chattrans_contacts_v2";
  const VIP_DOSSIERS_KEY = "chattrans_vip_dossiers";

  function conversationKey() {
    return `chattrans_lang_${location.hostname}${location.pathname.slice(0, 60)}`;
  }

  function detectActiveContact() {
    const h = location.hostname.toLowerCase();
    const cleanId = (s) =>
      String(s || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 60);

    if (h.includes("tiktok.com")) {
      if (isTikTokLivePage()) {
        const liveMatch = location.pathname.match(/\/@([^/?#]+)\/live/i);
        if (liveMatch && liveMatch[1]) {
          return `tiktok-live:@${cleanId(liveMatch[1]).replace(/^@+/, "")}`;
        }
        return "tiktok-live:stream";
      }
      const uidEl =
        document.querySelector('[data-e2e="chat-uniqueid"]') ||
        document.querySelector('[class*="PUniqueId"]') ||
        document.querySelector('[class*="DivChatHeader"] a[href*="/@"]');
      if (uidEl) {
        const hrefHandle = uidEl.getAttribute?.("href")?.match(/@([^/?#]+)/)?.[1];
        const txt = cleanId(hrefHandle || uidEl.textContent);
        if (txt) return `tiktok:@${txt.replace(/^@+/, "")}`;
      }
      const nickEl = document.querySelector('[data-e2e="chat-nickname"], [class*="DivChatHeader"] [class*="Nickname"]');
      if (nickEl) {
        const txt = cleanId(nickEl.textContent);
        if (txt) return `tiktok:${txt}`;
      }
      const profMatch = location.pathname.match(/^\/@([^/?#]+)/);
      if (profMatch && profMatch[1]) {
        return `tiktok:@${cleanId(profMatch[1]).replace(/^@+/, "")}`;
      }
    } else if (h.includes("instagram.com")) {
      const header = document.querySelector('main header a[href^="/"], main header h2, main header span[dir="auto"]');
      const txt = cleanId(header?.textContent);
      if (txt) return `ig:${txt}`;
    } else if (h.includes("telegram.org")) {
      const title = document.querySelector(".ChatInfo .title, .top .peer-title, .chat-info .peer-title");
      const txt = cleanId(title?.textContent);
      if (txt) return `tg:${txt}`;
    } else if (h.includes("whatsapp.com")) {
      const title = document.querySelector('#main header span[dir="auto"][title], #main header span[dir="auto"]');
      const txt = cleanId(title?.textContent);
      if (txt) return `wa:${txt}`;
    } else if (h.includes("messenger.com") || h.includes("facebook.com")) {
      const title = document.querySelector('div[role="main"] h2 span, div[role="main"] a[role="link"] span');
      const txt = cleanId(title?.textContent);
      if (txt) return `fb:${txt}`;
    } else if (h.includes("x.com") || h.includes("twitter.com")) {
      const title = document.querySelector(
        '[data-testid="DmScrollerContainer"] ~ div span, [data-testid="DM_Conversation_Avatar"], main h2[role="heading"] span'
      );
      const txt = cleanId(title?.textContent);
      if (txt) return `x:${txt}`;
    } else if (h.includes("discord.com")) {
      const title = document.querySelector('h1[class*="title"], [class*="header"] h1');
      const txt = cleanId(title?.textContent);
      if (txt) return `dc:${txt}`;
    }
    return "";
  }

  function hydrateContactsStorage(v1Raw, v2Raw) {
    const mergedV2 = {};
    const mergedV1 = {};
    if (v1Raw && typeof v1Raw === "object") {
      for (const [cid, lang] of Object.entries(v1Raw)) {
        if (typeof lang === "string" && lang) {
          mergedV1[cid] = lang;
          mergedV2[cid] = { lang, pronoun: "auto", note: "" };
        }
      }
    }
    if (v2Raw && typeof v2Raw === "object") {
      for (const [cid, entry] of Object.entries(v2Raw)) {
        if (!entry || typeof entry !== "object") continue;
        const lang = String(entry.lang || mergedV1[cid] || "").trim();
        const pronoun = VALID_PRONOUNS.has(entry.pronoun) ? entry.pronoun : "auto";
        const note = String(entry.note || "").trim();
        mergedV2[cid] = { lang, pronoun, note };
        if (lang) mergedV1[cid] = lang;
      }
    }
    contactLangMap = mergedV1;
    contactsMap = mergedV2;
  }

  function persistContactsStorage() {
    try {
      if (!chrome?.runtime?.id) return;
      const v2Entries = Object.entries(contactsMap);
      if (v2Entries.length > 500) {
        contactsMap = Object.fromEntries(v2Entries.slice(-500));
      }
      const v1Entries = Object.entries(contactLangMap);
      if (v1Entries.length > 500) {
        contactLangMap = Object.fromEntries(v1Entries.slice(-500));
      }
      chrome.storage.local.set(
        {
          [CONTACTS_V2_KEY]: contactsMap,
          [CONTACT_LANG_KEY]: contactLangMap
        },
        () => {
          void chrome.runtime?.lastError;
        }
      );
    } catch {
      // ignore
    }
  }

  function findContactEntry(cid) {
    if (!cid) return null;
    if (contactsMap[cid]) return contactsMap[cid];
    const low = cid.toLowerCase();
    for (const [k, v] of Object.entries(contactsMap)) {
      if (k.toLowerCase() === low) return v;
    }
    if (contactLangMap[cid]) {
      return { lang: contactLangMap[cid], pronoun: "auto", note: "" };
    }
    return null;
  }

  function updateContactEntry(cid, patch) {
    if (!cid) return;
    const canonicalKey = cid.startsWith("tiktok:@") ? cid.toLowerCase() : cid;
    const prev = findContactEntry(canonicalKey) || { lang: "", pronoun: "auto", note: "" };
    const next = {
      lang: patch.lang !== undefined ? String(patch.lang || "") : prev.lang,
      pronoun:
        patch.pronoun !== undefined && VALID_PRONOUNS.has(patch.pronoun)
          ? patch.pronoun
          : prev.pronoun || "auto",
      note: patch.note !== undefined ? String(patch.note || "").trim() : prev.note || ""
    };
    contactsMap[canonicalKey] = next;
    if (next.lang) {
      contactLangMap[canonicalKey] = next.lang;
    }
    persistContactsStorage();
  }

  function getActivePronounStyle() {
    const cid = activeContactId || detectActiveContact();
    const entry = findContactEntry(cid);
    if (entry && VALID_PRONOUNS.has(entry.pronoun)) {
      return entry.pronoun;
    }
    return sessionPronoun || "auto";
  }

  function resolveActiveVipDossier() {
    if (!location.hostname.toLowerCase().includes("tiktok.com")) return null;
    if (isTikTokLivePage()) return null;

    // 1. Check activeContactId (e.g. "tiktok:@username" or "tiktok:Nickname")
    const cid = activeContactId || detectActiveContact();
    if (cid) {
      const lowCid = cid.toLowerCase();
      if (vipDossiers[lowCid]) return vipDossiers[lowCid];
      if (lowCid.startsWith("tiktok:") && !lowCid.startsWith("tiktok:@")) {
        const rawName = lowCid.slice("tiktok:".length).trim();
        if (vipDossiers[`tiktok:@${rawName}`]) return vipDossiers[`tiktok:@${rawName}`];
        for (const d of Object.values(vipDossiers)) {
          if (d && String(d.n || "").trim().toLowerCase() === rawName) {
            return d;
          }
        }
      }
    }

    // 2. Check profile URL /@username
    const pm = location.pathname.match(/^\/@([^/?#]+)/);
    if (pm && pm[1]) {
      const key = `tiktok:@${pm[1].toLowerCase()}`;
      if (vipDossiers[key]) return vipDossiers[key];
    }
    return null;
  }

  function getActiveContactNote() {
    const vip = resolveActiveVipDossier();
    if (vip?.note) return String(vip.note).trim();
    const cid = activeContactId || detectActiveContact();
    const entry = findContactEntry(cid);
    return String(entry?.note || "").trim();
  }

  function loadPerChatLang() {
    activeContactId = detectActiveContact();
    const entry = findContactEntry(activeContactId);
    if (settings.rememberContactLang && entry?.lang && LANG_MAP.has(entry.lang.toLowerCase())) {
      settings.targetLang = entry.lang;
      return;
    }
    try {
      const saved = sessionStorage.getItem(conversationKey());
      if (saved && LANG_MAP.has(saved.toLowerCase())) {
        settings.targetLang = saved;
      }
    } catch {
      // ignore
    }
  }

  function savePerChatLang(code, { saveForContact = true, explicitContactId = "" } = {}) {
    settings.targetLang = code;
    try {
      sessionStorage.setItem(conversationKey(), code);
    } catch {
      // ignore
    }
    if (saveForContact && settings.rememberContactLang) {
      const cid = explicitContactId || detectActiveContact() || activeContactId;
      if (cid) {
        activeContactId = cid;
        updateContactEntry(cid, { lang: code });
      }
    }
    syncDockUI();
    updateInputPill();
  }

  function syncActiveContact(notify = false) {
    const cid = detectActiveContact();
    if (!cid || cid === activeContactId) return;
    activeContactId = cid;
    const entry = findContactEntry(cid);
    if (settings.rememberContactLang && entry?.lang) {
      const saved = entry.lang;
      if (LANG_MAP.has(saved.toLowerCase()) && saved !== settings.targetLang) {
        settings.targetLang = saved;
        try {
          sessionStorage.setItem(conversationKey(), saved);
        } catch {
          // ignore
        }
        if (notify) {
          const info = getLangInfo(saved);
          const shortName = cid.includes(":") ? cid.split(":").slice(1).join(":") : cid;
          showToast(`🎯 ${shortName} · tự chuyển sang ${info.flag} ${info.label}`);
        }
      }
    }
    syncDockUI();
    updateInputPill();
    if (settings.autoTranslateChat) {
      queueScan(80);
    }
  }

  function friendlyRuntimeError(raw) {
    const s = String(raw || "");
    if (/context invalidated|message port closed/i.test(s)) {
      return "Vui lòng bấm F5 tải lại trang chat sau khi cập nhật Extension nhé!";
    }
    return s || "Không nhận được phản hồi dịch.";
  }

  function safeStorageSet(obj) {
    try {
      if (!chrome?.runtime?.id) return;
      chrome.storage.sync.set(obj, () => {
        void chrome.runtime?.lastError;
      });
    } catch {
      // Tab was opened before extension reload — silently ignore until F5
    }
  }

  function translateText(text, sourceLang, targetLang, preferFast = false, opts = {}) {
    const pronounStyle = opts.pronounStyle || getActivePronounStyle();
    const contactNote = opts.contactNote !== undefined ? opts.contactNote : getActiveContactNote();
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          {
            type: "TRANSLATE",
            text,
            sourceLang,
            targetLang,
            preferFast,
            compact: Boolean(opts.compact),
            chatContext: opts.chatContext || "",
            pronounStyle,
            contactNote,
            bypassCache: Boolean(opts.bypassCache),
            forceAi: Boolean(opts.forceAi),
            forceExtras: Boolean(opts.forceExtras)
          },
          (res) => {
            if (chrome.runtime.lastError) {
              resolve({ ok: false, error: friendlyRuntimeError(chrome.runtime.lastError.message) });
              return;
            }
            resolve(res || { ok: false, error: "Không nhận được phản hồi dịch." });
          }
        );
      } catch (err) {
        resolve({ ok: false, error: friendlyRuntimeError(err?.message || err) });
      }
    });
  }

  const sentViMemory = new Map();

  function normalizeSentKey(str) {
    return String(str || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function rememberSentMeaning(foreignText, viMeaning, langCode = "", provider = "ai") {
    const fKey = normalizeSentKey(foreignText);
    const cleanVi = String(viMeaning || "").trim();
    if (!fKey || !cleanVi || fKey === normalizeSentKey(cleanVi)) return;
    if (sentViMemory.size >= 300) {
      const firstKey = sentViMemory.keys().next().value;
      sentViMemory.delete(firstKey);
    }
    sentViMemory.set(fKey, {
      translatedText: cleanVi,
      detectedLang: langCode || settings.targetLang || "en",
      provider: provider || "ai"
    });
  }

  function batchAutoTranslate(items, chatContext = "", opts = {}) {
    const pronounStyle = getActivePronounStyle();
    const contactNote = getActiveContactNote();
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          {
            type: "BATCH_AUTO_TRANSLATE",
            items,
            texts: items.map((it) => (typeof it === "string" ? it : it.text)),
            chatContext,
            preferFast: Boolean(opts.preferFast),
            pronounStyle,
            contactNote
          },
          (res) => {
            if (chrome.runtime.lastError) {
              resolve({ ok: false, error: friendlyRuntimeError(chrome.runtime.lastError.message) });
              return;
            }
            resolve(res || { ok: false, results: [] });
          }
        );
      } catch (err) {
        resolve({ ok: false, error: friendlyRuntimeError(err?.message || err) });
      }
    });
  }

  function suggestReplies(clientText, targetLang, chatContext = "", opts = {}) {
    const pronounStyle = opts.pronounStyle || getActivePronounStyle();
    const contactNote = opts.contactNote !== undefined ? opts.contactNote : getActiveContactNote();
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          {
            type: "SUGGEST_REPLIES",
            text: clientText,
            lastThemText: opts.lastThemText || "",
            targetLang,
            chatContext,
            pronounStyle,
            contactNote
          },
          (res) => {
            if (chrome.runtime.lastError) {
              resolve({ ok: false, error: friendlyRuntimeError(chrome.runtime.lastError.message) });
              return;
            }
            resolve(res || { ok: false, error: "Không nhận được phản hồi AI." });
          }
        );
      } catch (err) {
        resolve({ ok: false, error: friendlyRuntimeError(err?.message || err) });
      }
    });
  }

  function requestVipIcebreakers(dossier, targetLang) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          {
            type: "SUGGEST_VIP_ICEBREAKER",
            dossier,
            targetLang,
            pronounStyle: getActivePronounStyle(),
            contactNote: getActiveContactNote()
          },
          (res) => {
            if (chrome.runtime.lastError) {
              resolve({ ok: false, error: friendlyRuntimeError(chrome.runtime.lastError.message) });
              return;
            }
            resolve(res || { ok: false, error: "Không nhận được câu chào VIP từ AI." });
          }
        );
      } catch (err) {
        resolve({ ok: false, error: friendlyRuntimeError(err?.message || err) });
      }
    });
  }

  function requestWhaleAnalysis(dossier, targetLang) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          {
            type: "ANALYZE_WHALE_PROFILE",
            detail: dossier,
            targetLang
          },
          (res) => {
            if (chrome.runtime.lastError) {
              resolve({ ok: false, error: friendlyRuntimeError(chrome.runtime.lastError.message) });
              return;
            }
            resolve(res || { ok: false, error: "Không nhận được phân tích Gu Đại Gia từ AI." });
          }
        );
      } catch (err) {
        resolve({ ok: false, error: friendlyRuntimeError(err?.message || err) });
      }
    });
  }

  function sendStudioCrmUpdate(dossier, patch = {}) {
    if (!dossier || !dossier.u) return;
    const cleanU = String(dossier.u).replace(/^@+/, "").toLowerCase();
    const key = `tiktok:@${cleanU}`;
    const updated = {
      ...dossier,
      ...patch,
      u: cleanU,
      key,
      ts: Date.now()
    };
    vipDossiers[key] = updated;
    if (patch.note !== undefined) {
      updateContactEntry(key, { note: patch.note });
    }
    try {
      chrome.runtime.sendMessage(
        {
          type: "STUDIO_UPDATE_CRM",
          payload: {
            uid: updated.uid || "",
            u: cleanU,
            username: cleanU,
            note: updated.note,
            contacted: updated.contacted,
            updatedAt: Date.now()
          }
        },
        () => {
          void chrome.runtime?.lastError;
        }
      );
    } catch {
      // ignore
    }
    renderVipHudCard();
  }

  function markActiveVipContactedIfAny() {
    const vip = resolveActiveVipDossier();
    if (!vip) return;
    sendStudioCrmUpdate(vip, { contacted: true });
  }

  // ===== Editable Input Helpers (Works with TikTok DM & LIVE, IG, WhatsApp, Telegram, X, FB) =====
  function isEditableElement(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.closest && el.closest("#chattrans-shadow-host")) return false;
    const tag = el.tagName;
    if (tag === "TEXTAREA") return !el.disabled && !el.readOnly;
    if (tag === "INPUT") {
      const t = (el.type || "text").toLowerCase();
      return ["text", "search", "email", "url", ""].includes(t) && !el.disabled && !el.readOnly;
    }
    if (el.isContentEditable) return true;
    const ce = el.closest?.('[contenteditable="true"], [role="textbox"]');
    return Boolean(ce);
  }

  function resolveEditable(el) {
    if (!el || el.nodeType !== 1) return null;
    if (el.closest && el.closest("#chattrans-shadow-host")) return null;
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") return el;
    if (el.isContentEditable) {
      return el.closest('[contenteditable="true"]') || el;
    }
    return el.closest?.('[contenteditable="true"], [role="textbox"]') || null;
  }

  function getEditableText(el) {
    if (!el) return "";
    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      return el.value || "";
    }
    return (el.innerText || el.textContent || "").replace(/\u200B/g, "").trim();
  }

  function setNativeInputValue(el, value) {
    const proto =
      el.tagName === "TEXTAREA"
        ? window.HTMLTextAreaElement.prototype
        : window.HTMLInputElement.prototype;
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    if (desc && desc.set) {
      desc.set.call(el, value);
    } else {
      el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function replaceEditableText(el, newText) {
    if (!el) return false;
    el.focus();

    if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") {
      setNativeInputValue(el, newText);
      return true;
    }

    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);

      const ok = document.execCommand("insertText", false, newText);
      if (ok && getEditableText(el).trim() === newText.trim()) {
        return true;
      }

      const dt = new DataTransfer();
      dt.setData("text/plain", newText);
      const pasteEv = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: dt
      });
      el.dispatchEvent(pasteEv);
      await new Promise((r) => setTimeout(r, 40));
      if (getEditableText(el).trim().includes(newText.trim().slice(0, 12))) {
        return true;
      }

      el.textContent = newText;
      el.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          cancelable: true,
          data: newText,
          inputType: "insertText"
        })
      );
      return true;
    } catch {
      return false;
    }
  }

  function findBestChatInput() {
    if (lastEditable && document.contains(lastEditable)) return lastEditable;
    const active = resolveEditable(document.activeElement);
    if (active) return active;

    const selectors = [
      '[data-e2e="comment-input"] [contenteditable="true"]',
      '[data-e2e="message-input-area"] [contenteditable="true"]',
      '[data-testid="dmComposerTextInput"]',
      'div[role="textbox"][contenteditable="true"]',
      'footer [contenteditable="true"]',
      '.input-message-input[contenteditable="true"]',
      'textarea[placeholder*="Message" i]',
      'textarea[placeholder*="Tin nhắn" i]',
      'div[contenteditable="true"]'
    ];
    for (const sel of selectors) {
      const found = document.querySelector(sel);
      if (found && !found.closest("#chattrans-shadow-host")) return found;
    }
    return null;
  }

  // ===== Shadow DOM UI =====
  const host = document.createElement("div");
  host.id = "chattrans-shadow-host";
  host.style.cssText =
    "position:fixed;inset:0;pointer-events:none;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,sans-serif;";
  document.documentElement.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, sans-serif; }
      ::-webkit-scrollbar { width: 5px; height: 5px; }
      ::-webkit-scrollbar-track { background: transparent; }
      ::-webkit-scrollbar-thumb { background: rgba(148, 163, 184, 0.28); border-radius: 999px; }
      ::-webkit-scrollbar-thumb:hover { background: rgba(148, 163, 184, 0.48); }
      .ct-pointer { pointer-events: auto; }

      .ct-dock {
        position: fixed;
        right: 18px;
        bottom: 24px;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 0;
        border-radius: 999px;
        background: transparent;
        user-select: none;
        touch-action: none;
        transition: opacity 0.2s ease, transform 0.2s ease;
      }
      .ct-dock.hidden { display: none; }
      .ct-fab {
        width: 40px;
        height: 40px;
        border-radius: 999px;
        border: 1px solid rgba(192, 132, 252, 0.45);
        background: linear-gradient(135deg, #0ea5e9, #8b5cf6, #fe2c55);
        color: #ffffff;
        font-size: 18px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        box-shadow: 0 8px 24px rgba(15, 23, 42, 0.45);
        transition: transform 0.15s ease, filter 0.15s ease;
      }
      .ct-fab.vip-glow {
        border: 1.5px solid #fbbf24;
        box-shadow: 0 0 18px rgba(251, 191, 36, 0.55), 0 8px 24px rgba(15, 23, 42, 0.5);
      }
      .ct-fab:hover { transform: scale(1.07); filter: brightness(1.08); }
      .ct-fab:active { transform: scale(0.95); }
      .ct-select {
        background: rgba(30, 41, 59, 0.95);
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.32);
        border-radius: 999px;
        padding: 4px 8px;
        font-size: 11.5px;
        font-weight: 700;
        outline: none;
        cursor: pointer;
      }
      .ct-btn {
        border: none;
        border-radius: 999px;
        padding: 5px 10px;
        font-size: 11.5px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        transition: filter 0.15s ease, transform 0.1s ease;
      }
      .ct-btn:hover { filter: brightness(1.08); }
      .ct-btn:active { transform: scale(0.97); }
      .ct-btn:disabled { opacity: 0.6; cursor: wait; }
      .ct-btn-primary {
        background: linear-gradient(135deg, #0ea5e9, #fe2c55);
        color: #ffffff;
      }
      .ct-btn-ghost {
        background: rgba(255, 255, 255, 0.1);
        color: #e2e8f0;
      }
      .ct-btn-green {
        background: #059669;
        color: #ffffff;
      }
      .ct-btn-vip {
        background: linear-gradient(135deg, #f59e0b, #a855f7, #ec4899);
        color: #ffffff;
        box-shadow: 0 3px 12px rgba(245, 158, 11, 0.28);
      }

      @keyframes ctPopIn {
        from { opacity: 0; transform: translateY(8px) scale(0.97); }
        to { opacity: 1; transform: translateY(0) scale(1); }
      }
      @keyframes ctToastIn {
        from { opacity: 0; transform: translate(-50%, 10px); }
        to { opacity: 1; transform: translate(-50%, 0); }
      }
      .ct-drawer {
        position: fixed;
        right: 18px;
        bottom: 134px;
        width: 366px;
        max-width: calc(100vw - 24px);
        background: rgba(15, 23, 42, 0.96);
        backdrop-filter: blur(14px);
        color: #f1f5f9;
        border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 16px;
        box-shadow: 0 20px 50px rgba(2, 6, 23, 0.55);
        overflow: hidden;
        display: none;
        flex-direction: column;
      }
      .ct-drawer.open { display: flex; animation: ctPopIn 0.16s ease-out; }
      .ct-contact-pill {
        max-width: 112px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        flex-shrink: 1;
        display: none;
        max-width: 112px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-size: 10px;
        font-weight: 700;
        padding: 2px 7px;
        border-radius: 999px;
        background: rgba(16, 185, 129, 0.18);
        color: #6ee7b7;
        border: 1px solid rgba(16, 185, 129, 0.35);
      }
      .ct-contact-pill.show { display: inline-block; }

      .ct-input-pill {
        position: fixed;
        display: none;
        align-items: center;
        gap: 5px;
        padding: 4px 10px;
        border-radius: 999px;
        border: 1px solid rgba(192, 132, 252, 0.45);
        background: linear-gradient(135deg, rgba(15, 23, 42, 0.95), rgba(49, 46, 129, 0.95));
        color: #f8fafc;
        font-size: 11px;
        font-weight: 800;
        cursor: pointer;
        box-shadow: 0 8px 20px rgba(2, 6, 23, 0.42);
        transition: transform 0.12s ease, filter 0.12s ease;
        user-select: none;
      }
      .ct-input-pill.show { display: inline-flex; animation: ctPopIn 0.14s ease-out; }
      .ct-input-pill:hover { filter: brightness(1.14); transform: translateY(-1px); }
      .ct-input-pill:active { transform: scale(0.96); }
      .ct-drawer.moving, .ct-dock.moving {
        outline: 2px dashed #38bdf8;
        box-shadow: 0 0 0 4px rgba(56, 189, 248, 0.2), 0 20px 50px rgba(2, 6, 23, 0.6);
        cursor: move !important;
      }
      .ct-drawer-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 10px 13px;
        background: rgba(30, 41, 59, 0.85);
        border-bottom: 1px solid rgba(148, 163, 184, 0.16);
        cursor: grab;
        user-select: none;
        touch-action: none;
      }
      .ct-drawer-head:active { cursor: grabbing; }
      .ct-pos-bar {
        display: flex;
        align-items: center;
        gap: 4px;
        flex-shrink: 0;
        white-space: nowrap;
      }
      .ct-title {
        font-size: 13px;
        font-weight: 800;
        display: flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
        min-width: 0;
        overflow: hidden;
      }
      .ct-badge {
        font-size: 10px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(14, 165, 233, 0.2);
        color: #7dd3fc;
        white-space: nowrap;
      }
      .ct-body { padding: 10px 12px; display: flex; flex-direction: column; gap: 7px; max-height: 78vh; overflow-y: auto; }
      .ct-body > * { flex-shrink: 0; }
      .ct-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }

      /* VIP Whale Dossier Card */
      .ct-vip-card {
        display: none;
        flex-direction: column;
        gap: 6px;
        padding: 9px 10px;
        border-radius: 12px;
        border: 1px solid rgba(251, 191, 36, 0.48);
        background: linear-gradient(135deg, rgba(120, 53, 15, 0.34), rgba(88, 28, 135, 0.38), rgba(15, 23, 42, 0.9));
        box-shadow: 0 6px 18px rgba(245, 158, 11, 0.12);
      }
      .ct-vip-card.show { display: flex; animation: ctPopIn 0.16s ease-out; }
      .ct-vip-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }
      .ct-vip-title {
        font-size: 11.5px;
        font-weight: 800;
        color: #fde68a;
        display: flex;
        align-items: center;
        gap: 5px;
      }
      .ct-vip-pill {
        font-size: 9.5px;
        font-weight: 800;
        padding: 1.5px 6px;
        border-radius: 999px;
        background: rgba(251, 191, 36, 0.2);
        color: #fef08a;
        border: 1px solid rgba(251, 191, 36, 0.38);
      }
      .ct-vip-pill.contacted {
        background: rgba(16, 185, 129, 0.22);
        color: #6ee7b7;
        border-color: rgba(16, 185, 129, 0.42);
      }
      .ct-vip-meta {
        font-size: 11px;
        font-weight: 600;
        color: #f8fafc;
        line-height: 1.38;
        word-break: break-word;
      }
      .ct-vip-bio {
        font-size: 10.5px;
        color: #cbd5e1;
        font-style: italic;
        line-height: 1.32;
        max-height: 28px;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .ct-vip-crm-row {
        display: flex;
        align-items: center;
        gap: 5px;
      }
      .ct-vip-input {
        flex: 1;
        border-radius: 8px;
        border: 1px solid rgba(251, 191, 36, 0.32);
        background: rgba(15, 23, 42, 0.78);
        color: #f8fafc;
        padding: 4px 8px;
        font-size: 11px;
        outline: none;
      }
      .ct-vip-input:focus { border-color: #fbbf24; }
      .ct-vip-insight {
        display: none;
        flex-direction: column;
        gap: 4px;
        padding: 7px 8px;
        border-radius: 9px;
        background: rgba(15, 23, 42, 0.72);
        border: 1px solid rgba(192, 132, 252, 0.35);
        font-size: 10.5px;
        line-height: 1.38;
        color: #e2e8f0;
      }
      .ct-vip-insight.show { display: flex; }
      .ct-vip-persona {
        font-size: 11px;
        font-weight: 800;
        color: #f0abfc;
      }
      .ct-vip-tip {
        color: #fde68a;
        font-weight: 600;
      }
      .ct-vip-time {
        color: #7dd3fc;
        font-size: 10px;
        font-weight: 700;
      }

      /* Compact 1-Row Pronoun Bar */
      .ct-pronoun-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 3px;
        padding: 4px 6px;
        border-radius: 10px;
        background: rgba(30, 41, 59, 0.85);
        border: 1px solid rgba(148, 163, 184, 0.18);
      }
      .ct-pronoun-lbl {
        font-size: 10px;
        font-weight: 800;
        color: #94a3b8;
        white-space: nowrap;
        margin-right: 2px;
      }
      .ct-pronoun-pills {
        display: flex;
        align-items: center;
        gap: 2px;
        flex: 1;
        justify-content: flex-end;
      }
      .ct-pronoun-btn {
        border: 1px solid transparent;
        background: transparent;
        color: #cbd5e1;
        border-radius: 999px;
        padding: 2.5px 6px;
        font-size: 10px;
        font-weight: 700;
        cursor: pointer;
        white-space: nowrap;
        transition: all 0.14s ease;
      }
      .ct-pronoun-btn:hover {
        background: rgba(255, 255, 255, 0.08);
        color: #ffffff;
      }
      .ct-pronoun-btn.active {
        background: linear-gradient(135deg, rgba(139, 92, 246, 0.42), rgba(14, 165, 233, 0.35));
        border-color: rgba(192, 132, 252, 0.55);
        color: #ffffff;
      }

      .ct-textarea {
        width: 100%;
        min-height: 60px;
        resize: vertical;
        border-radius: 10px;
        border: 1px solid rgba(148, 163, 184, 0.28);
        background: #1e293b;
        color: #f8fafc;
        padding: 8px 10px;
        font-size: 12.5px;
        outline: none;
      }
      .ct-textarea:focus { border-color: #38bdf8; }
      .ct-result-box {
        border-radius: 10px;
        background: rgba(14, 165, 233, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.28);
        padding: 8px 10px;
        font-size: 12.5px;
        line-height: 1.45;
        color: #e0f2fe;
        white-space: pre-wrap;
        word-break: break-word;
        min-height: 38px;
      }
      .ct-section-label {
        font-size: 10.5px;
        font-weight: 800;
        text-transform: uppercase;
        letter-spacing: 0.04em;
        color: #94a3b8;
      }
      .ct-detect-bar {
        display: none;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        flex-wrap: wrap;
        padding: 6px 9px;
        border-radius: 9px;
        background: rgba(14, 165, 233, 0.14);
        border: 1px solid rgba(56, 189, 248, 0.32);
        font-size: 11px;
        font-weight: 700;
        color: #bae6fd;
      }
      .ct-detect-bar.show { display: flex; }
      .ct-detect-bar.warn {
        background: rgba(245, 158, 11, 0.16);
        border-color: rgba(251, 191, 36, 0.45);
        color: #fde68a;
      }
      .ct-detect-btn {
        border: 1px solid rgba(255, 255, 255, 0.25);
        background: rgba(255, 255, 255, 0.12);
        color: #ffffff;
        border-radius: 999px;
        padding: 2px 8px;
        font-size: 10.5px;
        font-weight: 800;
        cursor: pointer;
      }
      .ct-detect-btn:hover { background: rgba(255, 255, 255, 0.22); }
      .ct-switch {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 6px 10px;
        border-radius: 10px;
        background: #1e293b;
        font-size: 11.5px;
        cursor: pointer;
      }
      .ct-switch input { accent-color: #0ea5e9; width: 15px; height: 15px; cursor: pointer; }
      .ct-hint {
        font-size: 10px;
        color: #94a3b8;
        text-align: center;
        padding-top: 1px;
        line-height: 1.4;
      }

      /* Selection Floating Tooltip */
      .ct-tip {
        position: fixed;
        display: none;
        flex-direction: column;
        gap: 6px;
        max-width: 346px;
        min-width: 215px;
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.45);
        border-radius: 14px;
        padding: 10px 12px;
        box-shadow: 0 14px 36px rgba(2, 6, 23, 0.52);
        font-size: 12.5px;
        line-height: 1.45;
      }
      .ct-tip.open { display: flex; animation: ctPopIn 0.14s ease-out; }
      .ct-tip-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11px;
        color: #7dd3fc;
        font-weight: 700;
      }
      .ct-tip-text { color: #f8fafc; white-space: pre-wrap; word-break: break-word; }
      .ct-tip-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .ct-ai-box {
        display: flex;
        flex-direction: column;
        gap: 6px;
        margin-top: 2px;
      }
      .ct-ai-card {
        text-align: left;
        width: 100%;
        border: 1px solid rgba(168, 85, 247, 0.38);
        background: rgba(88, 28, 135, 0.22);
        color: #f8fafc;
        border-radius: 10px;
        padding: 7px 9px;
        cursor: pointer;
        transition: background 0.15s ease, border-color 0.15s ease;
      }
      .ct-ai-card:hover { background: rgba(126, 34, 206, 0.35); border-color: #c084fc; }
      .ct-ai-card-top {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
      }
      .ct-ai-card-label { font-size: 10px; font-weight: 800; color: #d8b4fe; text-transform: uppercase; }
      .ct-ai-card-key {
        font-size: 9.5px;
        font-weight: 700;
        color: #94a3b8;
        background: rgba(15, 23, 42, 0.65);
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 5px;
        padding: 0 5px;
      }
      .ct-ai-card-reply { font-size: 12px; font-weight: 600; color: #ffffff; margin-top: 2px; }
      .ct-ai-card-vi { font-size: 10.5px; color: #cbd5e1; margin-top: 2px; }
      .ct-btn-ai {
        background: linear-gradient(135deg, #8b5cf6, #ec4899);
        color: #ffffff;
      }

      .ct-toast {
        position: fixed;
        bottom: 24px;
        left: 50%;
        transform: translateX(-50%);
        background: rgba(15, 23, 42, 0.96);
        backdrop-filter: blur(10px);
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.4);
        border-radius: 999px;
        padding: 7px 14px;
        font-size: 12px;
        font-weight: 700;
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.4);
        display: none;
        align-items: center;
        gap: 8px;
        pointer-events: auto;
      }
      .ct-toast.show { display: inline-flex; animation: ctToastIn 0.16s ease-out; }
      .ct-toast-btn {
        border: 1px solid rgba(255, 255, 255, 0.28);
        background: rgba(56, 189, 248, 0.22);
        color: #e0f2fe;
        border-radius: 999px;
        padding: 2px 9px;
        font-size: 11px;
        font-weight: 800;
        cursor: pointer;
      }
      .ct-toast-btn:hover { background: rgba(56, 189, 248, 0.38); }

      /* ===== Inbox Report & Crawler Modal ===== */
      .ct-report-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(2, 6, 23, 0.62);
        backdrop-filter: blur(4px);
        display: none;
        align-items: center;
        justify-content: center;
        padding: 18px;
        pointer-events: auto;
        z-index: 2147483647;
      }
      .ct-report-backdrop.open { display: flex; animation: ctPopIn 0.16s ease-out; }
      .ct-report-panel {
        width: min(1080px, 96vw);
        max-height: 90vh;
        background: #0f172a;
        color: #f8fafc;
        border: 1px solid rgba(56, 189, 248, 0.32);
        border-radius: 16px;
        box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
        display: flex;
        flex-direction: column;
        overflow: hidden;
      }
      .ct-report-head {
        padding: 12px 16px;
        background: linear-gradient(90deg, rgba(14, 165, 233, 0.16), rgba(139, 92, 246, 0.16));
        border-bottom: 1px solid rgba(148, 163, 184, 0.2);
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
      }
      .ct-report-title { font-size: 14px; font-weight: 800; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .ct-rep-pill-status {
        font-size: 10.5px;
        font-weight: 700;
        padding: 2px 8px;
        border-radius: 999px;
        background: rgba(245, 158, 11, 0.18);
        color: #fde68a;
        border: 1px solid rgba(245, 158, 11, 0.35);
      }
      .ct-rep-pill-status.ok {
        background: rgba(16, 185, 129, 0.18);
        color: #6ee7b7;
        border-color: rgba(16, 185, 129, 0.38);
      }
      .ct-report-controls {
        padding: 10px 16px;
        background: rgba(15, 23, 42, 0.92);
        border-bottom: 1px solid rgba(148, 163, 184, 0.16);
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 7px;
      }
      .ct-rep-input {
        background: #020617;
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.28);
        border-radius: 8px;
        padding: 5px 9px;
        font-size: 11.5px;
        outline: none;
      }
      .ct-rep-input:focus { border-color: #38bdf8; }
      .ct-rep-check {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        font-size: 11.5px;
        color: #cbd5e1;
        font-weight: 600;
        cursor: pointer;
        user-select: none;
      }
      .ct-rep-progress-wrap {
        display: none;
        padding: 8px 16px;
        background: rgba(14, 165, 233, 0.1);
        border-bottom: 1px solid rgba(56, 189, 248, 0.22);
        flex-direction: column;
        gap: 5px;
      }
      .ct-rep-progress-wrap.show { display: flex; }
      .ct-rep-progress-text { font-size: 11.5px; color: #bae6fd; font-weight: 700; display: flex; justify-content: space-between; }
      .ct-rep-progress-bar { width: 100%; height: 6px; border-radius: 999px; background: rgba(148, 163, 184, 0.2); overflow: hidden; }
      .ct-rep-progress-fill { height: 100%; width: 0%; background: linear-gradient(90deg, #0ea5e9, #a855f7, #fe2c55); transition: width 0.2s ease; }
      .ct-rep-kpis {
        display: grid;
        grid-template-columns: repeat(5, minmax(0, 1fr));
        gap: 8px;
        padding: 10px 16px;
        border-bottom: 1px solid rgba(148, 163, 184, 0.16);
      }
      @media (max-width: 780px) {
        .ct-rep-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      }
      .ct-rep-kpi {
        background: rgba(30, 41, 59, 0.72);
        border: 1px solid rgba(148, 163, 184, 0.18);
        border-radius: 10px;
        padding: 8px 10px;
      }
      .ct-rep-kpi-lbl { font-size: 10px; font-weight: 700; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.04em; }
      .ct-rep-kpi-val { font-size: 17px; font-weight: 800; color: #f8fafc; margin-top: 2px; font-variant-numeric: tabular-nums; }
      .ct-rep-kpi-sub { font-size: 10px; color: #94a3b8; margin-top: 1px; }
      .ct-rep-stages {
        padding: 8px 16px;
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        align-items: center;
        border-bottom: 1px solid rgba(148, 163, 184, 0.14);
      }
      .ct-rep-stage-pill {
        border: 1px solid rgba(148, 163, 184, 0.26);
        background: rgba(30, 41, 59, 0.75);
        color: #cbd5e1;
        border-radius: 999px;
        padding: 4px 10px;
        font-size: 11px;
        font-weight: 700;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      .ct-rep-stage-pill:hover { border-color: #38bdf8; color: #fff; }
      .ct-rep-stage-pill.active {
        background: linear-gradient(135deg, rgba(14, 165, 233, 0.4), rgba(139, 92, 246, 0.4));
        border-color: #7dd3fc;
        color: #fff;
      }
      .ct-rep-table-wrap {
        flex: 1;
        overflow: auto;
        padding: 0 16px 14px;
      }
      .ct-rep-table { width: 100%; border-collapse: collapse; font-size: 11.5px; }
      .ct-rep-table th {
        position: sticky;
        top: 0;
        background: #0f172a;
        color: #94a3b8;
        font-size: 10px;
        font-weight: 800;
        text-transform: uppercase;
        text-align: left;
        padding: 9px 7px;
        border-bottom: 1px solid rgba(148, 163, 184, 0.22);
        z-index: 2;
      }
      .ct-rep-table td {
        padding: 8px 7px;
        border-bottom: 1px solid rgba(148, 163, 184, 0.12);
        vertical-align: top;
      }
      .ct-rep-table tr:hover td { background: rgba(56, 189, 248, 0.06); }
      .ct-rep-stage-sel {
        background: #020617;
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.3);
        border-radius: 7px;
        padding: 3px 6px;
        font-size: 11px;
        font-weight: 700;
      }
      .ct-rep-empty {
        text-align: center;
        padding: 38px 16px;
        color: #94a3b8;
        font-size: 12.5px;
        line-height: 1.6;
      }

      /* Compact Manual Tag Bar inside ChatTrans Drawer */
      .ct-manual-box {
        display: none;
        flex-direction: column;
        gap: 5px;
        padding: 7px 8px;
        border-radius: 11px;
        background: rgba(14, 165, 233, 0.08);
        border: 1px solid rgba(56, 189, 248, 0.28);
      }
      .ct-manual-box.show { display: flex; }
      .ct-manual-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        font-size: 10.5px;
        font-weight: 800;
        color: #7dd3fc;
      }
      .ct-manual-status {
        font-size: 9.5px;
        font-weight: 700;
        padding: 1px 6px;
        border-radius: 999px;
        background: rgba(15, 23, 42, 0.72);
        color: #cbd5e1;
        border: 1px solid rgba(148, 163, 184, 0.25);
        max-width: 155px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .ct-manual-status.saved {
        color: #6ee7b7;
        border-color: rgba(16, 185, 129, 0.4);
        background: rgba(16, 185, 129, 0.14);
      }
      .ct-manual-pills {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 4px;
      }
      .ct-manual-btn {
        border: 1px solid rgba(148, 163, 184, 0.24);
        background: rgba(15, 23, 42, 0.65);
        color: #cbd5e1;
        border-radius: 8px;
        padding: 4px 5px;
        font-size: 10px;
        font-weight: 700;
        cursor: pointer;
        text-align: center;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
        transition: all 0.12s ease;
      }
      .ct-manual-btn:hover { border-color: #38bdf8; color: #ffffff; }
      .ct-manual-btn.active {
        background: linear-gradient(135deg, rgba(14, 165, 233, 0.42), rgba(139, 92, 246, 0.42));
        border-color: #7dd3fc;
        color: #ffffff;
        box-shadow: 0 0 0 1px rgba(125, 211, 252, 0.25);
      }
      .ct-manual-row {
        display: flex;
        align-items: center;
        gap: 4px;
      }
      .ct-manual-note {
        flex: 1;
        min-width: 0;
        background: rgba(2, 6, 23, 0.72);
        color: #f8fafc;
        border: 1px solid rgba(148, 163, 184, 0.25);
        border-radius: 7px;
        padding: 3px 7px;
        font-size: 10.5px;
        outline: none;
      }
      .ct-manual-note:focus { border-color: #38bdf8; }
    </style>

    <!-- Compact Single Floating Bubble (auto-hides when drawer is open!) -->
    <div id="ct-dock" class="ct-dock ct-pointer">
      <button id="ct-fab-btn" class="ct-fab" title="Bấm mở bảng ChatTrans AI (Alt + Q) · Giữ kéo để di chuyển">
        🧠
      </button>
    </div>

    <!-- Quick Translate & VIP CRM Drawer -->
    <div id="ct-drawer" class="ct-drawer ct-pointer">
      <div id="ct-drawer-head" class="ct-drawer-head" title="Giữ chuột trái vào thanh này để kéo di chuyển">
        <div class="ct-title">
          <span style="color:#94a3b8;font-size:13px;">✥</span>
          <span>ChatTrans</span>
          <span id="ct-engine-badge" class="ct-badge" style="cursor:pointer;" title="Bấm để chuyển nhanh giữa xKiro và Gemini">⚡ xKiro</span>
          <span id="ct-contact-pill" class="ct-contact-pill" title="Đang nhớ hồ sơ riêng cho khách này"></span>
        </div>
        <div class="ct-pos-bar">
          <button id="ct-open-report" class="ct-btn ct-btn-ghost" style="display:none;padding:3px 7px;font-size:10.5px;white-space:nowrap;flex-shrink:0;color:#7dd3fc;border:1px solid rgba(56,189,248,0.38);" title="Quét toàn bộ hộp thư & làm báo cáo (Chưa rep / Chờ khách / Đang nch / Thân thiết / Đập xu)">📊 Báo cáo</button>
          <button id="ct-harvest-live" class="ct-btn ct-btn-ghost" style="display:none;padding:3px 7px;font-size:10.5px;white-space:nowrap;flex-shrink:0;color:#fda4af;border-color:rgba(244,63,94,0.38);" title="Quét toàn bộ link LIVE đang hiện trên trang TikTok này & gửi thẳng về Radar Săn LIVE của TikTok Studio">📡 LIVE</button>
          <button id="ct-close-drawer" class="ct-btn ct-btn-ghost" style="padding:3px 8px;" title="Đóng bảng (Alt + Q)">✕</button>
        </div>
      </div>
      <div class="ct-body">
        <!-- VIP Whale HUD Card (Auto-activates when viewing a synced TikTok Studio Whale!) -->
        <div id="ct-vip-card" class="ct-vip-card">
          <div class="ct-vip-top">
            <span class="ct-vip-title">👑 Hồ sơ Đại Gia</span>
            <div style="display:flex;align-items:center;gap:4px;">
              <span id="ct-vip-cc" class="ct-vip-pill">VIP</span>
              <span id="ct-vip-status" class="ct-vip-pill" style="display:none;">✓ Đã liên hệ</span>
            </div>
          </div>
          <div id="ct-vip-meta" class="ct-vip-meta"></div>
          <div id="ct-vip-bio" class="ct-vip-bio" style="display:none;"></div>
          <div id="ct-vip-insight" class="ct-vip-insight"></div>
          <div class="ct-vip-crm-row">
            <input id="ct-vip-note" class="ct-vip-input" type="text" placeholder="Ghi chú CRM (đồng bộ TikTok Studio)..." autocomplete="off" />
            <button id="ct-vip-save-note" class="ct-btn ct-btn-ghost" type="button" style="padding:4px 7px;font-size:11px;" title="Lưu Ghi chú CRM & đồng bộ về TikTok Studio">💾</button>
            <button id="ct-vip-analyze" class="ct-btn ct-btn-ai" type="button" style="padding:4px 8px;font-size:10.5px;white-space:nowrap;" title="AI phân tích Gu, Tâm lý & cách bắt chuyện với Đại Gia này">🧠 Gu</button>
            <button id="ct-vip-icebreaker" class="ct-btn ct-btn-vip" type="button" style="padding:4px 8px;font-size:10.5px;white-space:nowrap;" title="Tạo 3 câu chào làm quen chuẩn gu Đại Gia này">👑 3 câu</button>
          </div>
        </div>

        <label class="ct-switch">
          <span>✨ Tự dịch cả khung chat (tin khách &amp; tin mình gửi)</span>
          <input id="ct-auto-chat" type="checkbox" />
        </label>

        <div class="ct-row">
          <span class="ct-section-label">Giọng điệu AI</span>
          <select id="ct-tone" class="ct-select" style="padding:3px 7px;font-size:11px;">
            <option value="friendly">😊 Thân thiện / Tự nhiên</option>
            <option value="warm">✨ Ngọt ngào / Hút khách</option>
            <option value="professional">💼 Lịch sự / Chuyên nghiệp</option>
            <option value="casual">🔥 Ngắn gọn / Đời thường</option>
          </select>
        </div>

        <!-- Per-Customer 1-Row Pronoun Bar -->
        <div class="ct-pronoun-bar">
          <span class="ct-pronoun-lbl">Xưng hô:</span>
          <div id="ct-pronoun-pills" class="ct-pronoun-pills"></div>
        </div>

        <!-- Quick Manual Inbox Tag Bar (when clicking into each chat manually) -->
        <div id="ct-manual-box" class="ct-manual-box">
          <div class="ct-manual-head">
            <span>🏷️ Ghi nhận kênh này</span>
            <span id="ct-manual-status" class="ct-manual-status">Chưa lưu</span>
          </div>
          <div id="ct-manual-pills" class="ct-manual-pills"></div>
          <div class="ct-manual-row">
            <input id="ct-manual-time" class="ct-manual-note" type="datetime-local" title="Ngày giờ nhắn tin (để trống sẽ tự lấy giờ hiện tại / giờ đọc được trong chat)" style="max-width:162px;color-scheme:dark;" />
            <input id="ct-manual-note" class="ct-manual-note" type="text" placeholder="Ghi chú nhanh..." autocomplete="off" />
            <button id="ct-manual-auto-save" type="button" class="ct-btn ct-btn-ghost" style="padding:3px 7px;font-size:10px;white-space:nowrap;" title="Tự đếm tin nhắn &amp; tự phân loại kênh đang mở">⚡ Lưu</button>
          </div>
        </div>

        <div class="ct-row">
          <select id="ct-dir" class="ct-select" style="padding:4px 8px;font-size:11px;flex:1;">
            <option value="out">🇻🇳 Việt → Ngôn ngữ khách</option>
            <option value="in">🌍 Tiếng khách → 🇻🇳 Việt</option>
          </select>
          <select id="ct-drawer-lang" class="ct-select" style="padding:4px 8px;font-size:11px;" title="Ngôn ngữ đích"></select>
        </div>

        <textarea id="ct-scratch" class="ct-textarea" placeholder="Gõ tiếng Việt để dịch (tự đọc ngữ cảnh [Khách]/[Mình]!), hoặc bấm 🧠 Gợi ý 3 câu (Alt+S)..."></textarea>
        <div id="ct-detect-bar" class="ct-detect-bar"></div>
        <div id="ct-scratch-out" class="ct-result-box">Bản dịch sẽ hiện ở đây...</div>
        <div id="ct-back-check" style="display:none;font-size:11px;line-height:1.4;padding:6px 9px;border-radius:8px;background:rgba(16,185,129,0.12);border:1px solid rgba(16,185,129,0.28);color:#a7f3d0;"></div>
        <div id="ct-alt-row" style="display:none;align-items:center;justify-content:space-between;gap:6px;padding:6px 9px;border-radius:8px;background:rgba(139,92,246,0.14);border:1px solid rgba(168,85,247,0.32);font-size:11.5px;color:#e9d5ff;">
          <span id="ct-alt-text" style="flex:1;line-height:1.35;"></span>
          <button id="ct-use-alt" class="ct-detect-btn" type="button" style="white-space:nowrap;">✨ Dùng câu 2</button>
        </div>

        <div class="ct-row">
          <button id="ct-insert-scratch" class="ct-btn ct-btn-primary" style="flex:1;justify-content:center;">
            📩 Điền ô chat
          </button>
          <button id="ct-ai-suggest" class="ct-btn ct-btn-ai" title="AI tự trả lời đúng câu mới nhất của khách (Alt + S)">
            🧠 Gợi ý 3 câu
          </button>
          <button id="ct-retranslate" class="ct-btn ct-btn-ghost" title="Dịch lại bản mới mượt hơn">↻</button>
          <button id="ct-copy-scratch" class="ct-btn ct-btn-ghost" title="Copy bản dịch">📋</button>
        </div>

        <div id="ct-ai-results" class="ct-ai-box" style="display:none;"></div>

        <div class="ct-hint">
          <b>Alt+T</b> dịch ô chat · <b>Alt+S</b> gợi ý 3 câu · <b>Alt+1/2/3</b> chèn nhanh · <b>Alt+Q</b> đóng/mở
        </div>
      </div>
    </div>

    <!-- Inline Quick-Translate Pill -->
    <button id="ct-input-pill" class="ct-input-pill ct-pointer" type="button" title="Dịch nhanh tin vừa gõ trong ô chat (Alt + T)">
      ⚡ Dịch ngay
    </button>

    <!-- Selection Translation Tooltip -->
    <div id="ct-tip" class="ct-tip ct-pointer">
      <div class="ct-tip-head">
        <span id="ct-tip-lang">🌐 Đang dịch...</span>
        <button id="ct-tip-close" class="ct-btn ct-btn-ghost" style="padding:1px 6px;font-size:10px;">✕</button>
      </div>
      <div id="ct-tip-text" class="ct-tip-text">...</div>
      <div id="ct-tip-actions" class="ct-tip-actions"></div>
      <div id="ct-tip-ai" class="ct-ai-box" style="display:none;"></div>
    </div>

    <!-- Inbox Report & Crawler Modal -->
    <div id="ct-report-modal" class="ct-report-backdrop">
      <div class="ct-report-panel">
        <div class="ct-report-head">
          <div class="ct-report-title">
            <span>📊 Quét &amp; Báo cáo Trò chuyện (Inbox CRM)</span>
            <span id="ct-rep-studio-status" class="ct-rep-pill-status">🟡 Chế độ cục bộ</span>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            <button id="ct-rep-export-xlsx" type="button" class="ct-btn ct-btn-green" style="font-size:11px;" title="Xuất file Excel (.xlsx) chuẩn 2 sheet: Tổng hợp &amp; Chi tiết">📊 Xuất Excel (.xlsx)</button>
            <button id="ct-rep-export-csv" type="button" class="ct-btn ct-btn-ghost" style="font-size:11px;" title="Xuất CSV chuẩn UTF-8 (dán thẳng Google Sheet)">CSV</button>
            <button id="ct-rep-close" type="button" class="ct-btn ct-btn-ghost" style="padding:4px 9px;">✕</button>
          </div>
        </div>

        <div class="ct-report-controls">
          <button id="ct-rep-scan-noseen" type="button" class="ct-btn ct-btn-green" style="font-size:11px;" title="Chỉ cuộn danh sách bên trái để đọc tên, tin cuối, ngày &amp; dấu chưa đọc — KHÔNG bấm mở chat, 0% bị Seen!">🛡 Quét KHÔNG SEEN</button>
          <button id="ct-rep-scan-all" type="button" class="ct-btn ct-btn-primary" style="font-size:11px;" title="Mở từng cuộc trò chuyện (hoặc bỏ qua tin chưa đọc) để đếm sâu tin nhắn &amp; lịch sử nhiều ngày">🔍 Quét sâu tất cả</button>
          <button id="ct-rep-scan-one" type="button" class="ct-btn ct-btn-ai" style="font-size:11px;">⚡ Quét cuộc đang mở</button>
          <button id="ct-rep-pause" type="button" class="ct-btn ct-btn-ghost" style="display:none;font-size:11px;">⏸ Tạm dừng</button>
          <button id="ct-rep-stop" type="button" class="ct-btn ct-btn-ghost" style="display:none;font-size:11px;color:#fda4af;">⏹ Dừng</button>
          <button id="ct-rep-sync-studio" type="button" class="ct-btn ct-btn-ghost" style="font-size:11px;" title="Đồng bộ sang TikTok Studio &amp; tự phân loại lại các mục Chưa rõ">🔄 Đồng bộ Studio</button>
          <button id="ct-rep-clear" type="button" class="ct-btn ct-btn-ghost" style="font-size:11px;color:#fda4af;" title="Xóa toàn bộ dữ liệu báo cáo (Extension &amp; Studio) để quét lại">🗑 Xóa hết</button>
          <input id="ct-rep-own-idols" class="ct-rep-input" style="width:185px;" placeholder="@idol_nha_minh (phòng mình)" title="Nhập username các phòng live của team bạn (cách dấu phẩy) để đếm ai đã vào live nhà mình" />
          <label class="ct-rep-check" title="Khi bấm Quét sâu tất cả, các cuộc có chấm ĐỎ/số chưa đọc sẽ được đọc ở thanh bên trái mà KHÔNG bấm mở (giữ nguyên chưa Seen)">
            <input id="ct-rep-skip-unread" type="checkbox" checked />
            <span>🙈 Né tin chưa đọc</span>
          </label>
          <label class="ct-rep-check" title="Cuộn lên trong khung chat để đọc thêm tin nhắn cũ &amp; ngày bắt đầu nhắn">
            <input id="ct-rep-deep-scan" type="checkbox" checked />
            <span>🕰 Quét sâu lịch sử &amp; ngày</span>
          </label>
          <label class="ct-rep-check" title="Gọi AI chấm mức độ thân thiết cho hội thoại ≥ 4 tin nhắn (tốn ít token)">
            <input id="ct-rep-use-ai" type="checkbox" />
            <span>🤖 AI chấm thân thiết</span>
          </label>
        </div>

        <div id="ct-rep-progress" class="ct-rep-progress-wrap">
          <div class="ct-rep-progress-text">
            <span id="ct-rep-progress-label">Đang chuẩn bị...</span>
            <span id="ct-rep-progress-pct">0%</span>
          </div>
          <div class="ct-rep-progress-bar">
            <div id="ct-rep-progress-fill" class="ct-rep-progress-fill"></div>
          </div>
        </div>

        <div id="ct-rep-kpis" class="ct-rep-kpis"></div>

        <div id="ct-rep-stages" class="ct-rep-stages"></div>

        <div id="ct-rep-tiers" class="ct-rep-stages" style="padding-top:4px;padding-bottom:6px;border-bottom:1px solid rgba(148,163,184,0.12);"></div>

        <div style="padding:6px 16px 8px;display:flex;flex-wrap:wrap;gap:8px;align-items:center;border-bottom:1px solid rgba(148,163,184,0.12);">
          <input id="ct-rep-search" class="ct-rep-input" style="width:185px;" placeholder="🔍 Tìm @username, ghi chú, quà..." />
          <input id="ct-rep-date-from" class="ct-rep-input" type="date" title="Lọc từ ngày ghi nhận / nhắn" style="color-scheme:dark;padding:4px 6px;" />
          <span style="font-size:10.5px;color:#64748b;">→</span>
          <input id="ct-rep-date-to" class="ct-rep-input" type="date" title="Lọc đến ngày ghi nhận / nhắn" style="color-scheme:dark;padding:4px 6px;" />
          <label class="ct-rep-check">
            <input id="ct-rep-only-gifted" type="checkbox" />
            <span>💎 Có tặng xu vào live</span>
          </label>
          <label class="ct-rep-check">
            <input id="ct-rep-only-need-reply" type="checkbox" />
            <span>🔥 Chờ rep</span>
          </label>
          <div style="display:flex;align-items:center;gap:4px;margin-left:auto;">
            <input id="ct-rep-add-user" class="ct-rep-input" style="width:118px;" placeholder="+ @username" title="Thêm nhanh 1 khách thủ công vào báo cáo (kể cả chưa mở DM)" />
            <input id="ct-rep-add-time" class="ct-rep-input" type="datetime-local" title="Ngày giờ nhắn (tuỳ chọn)" style="width:152px;color-scheme:dark;padding:4px 5px;" />
            <select id="ct-rep-add-stage" class="ct-rep-stage-sel" style="padding:4px 6px;">
              <option value="sent_no_reply">⏳ Chưa rep</option>
              <option value="replied_waiting">💤 Chờ phản hồi</option>
              <option value="need_reply">🔥 Cần rep</option>
              <option value="chatting">💬 Đang nch</option>
              <option value="close_bond">💖 Thân thiết</option>
              <option value="dm_locked">🔒 Khóa DM</option>
            </select>
            <button id="ct-rep-add-btn" type="button" class="ct-btn ct-btn-primary" style="padding:4px 8px;font-size:10.5px;">+ Thêm</button>
          </div>
          <span id="ct-rep-count-hint" style="font-size:11px;color:#94a3b8;font-weight:700;"></span>
        </div>

        <div class="ct-rep-table-wrap">
          <div id="ct-rep-body"></div>
        </div>
      </div>
    </div>

    <!-- Toast -->
    <div id="ct-toast" class="ct-toast"></div>
  `;

  const $dock = shadow.getElementById("ct-dock");
  const $fabBtn = shadow.getElementById("ct-fab-btn");
  const $drawer = shadow.getElementById("ct-drawer");
  const $drawerHead = shadow.getElementById("ct-drawer-head");
  const $btnOpenReport = shadow.getElementById("ct-open-report");
  const $btnHarvestLive = shadow.getElementById("ct-harvest-live");
  const $btnCloseDrawer = shadow.getElementById("ct-close-drawer");
  if ($btnOpenReport && isChatWebsite() && !isTikTokLivePage()) {
    $btnOpenReport.style.display = "inline-flex";
  }
  const $reportModal = shadow.getElementById("ct-report-modal");
  const $repStudioStatus = shadow.getElementById("ct-rep-studio-status");
  const $repExportXlsx = shadow.getElementById("ct-rep-export-xlsx");
  const $repExportCsv = shadow.getElementById("ct-rep-export-csv");
  const $repClose = shadow.getElementById("ct-rep-close");
  const $repScanNoSeen = shadow.getElementById("ct-rep-scan-noseen");
  const $repScanAll = shadow.getElementById("ct-rep-scan-all");
  const $repScanOne = shadow.getElementById("ct-rep-scan-one");
  const $repPause = shadow.getElementById("ct-rep-pause");
  const $repStop = shadow.getElementById("ct-rep-stop");
  const $repSyncStudio = shadow.getElementById("ct-rep-sync-studio");
  const $repClear = shadow.getElementById("ct-rep-clear");
  const $repOwnIdols = shadow.getElementById("ct-rep-own-idols");
  const $repSkipUnread = shadow.getElementById("ct-rep-skip-unread");
  const $repDeepScan = shadow.getElementById("ct-rep-deep-scan");
  const $repUseAi = shadow.getElementById("ct-rep-use-ai");
  const $repProgress = shadow.getElementById("ct-rep-progress");
  const $repProgressLabel = shadow.getElementById("ct-rep-progress-label");
  const $repProgressPct = shadow.getElementById("ct-rep-progress-pct");
  const $repProgressFill = shadow.getElementById("ct-rep-progress-fill");
  const $repKpis = shadow.getElementById("ct-rep-kpis");
  const $repStages = shadow.getElementById("ct-rep-stages");
  const $repTiers = shadow.getElementById("ct-rep-tiers");
  const $repSearch = shadow.getElementById("ct-rep-search");
  const $repDateFrom = shadow.getElementById("ct-rep-date-from");
  const $repDateTo = shadow.getElementById("ct-rep-date-to");
  const $repOnlyGifted = shadow.getElementById("ct-rep-only-gifted");
  const $repOnlyNeedReply = shadow.getElementById("ct-rep-only-need-reply");
  const $repAddUser = shadow.getElementById("ct-rep-add-user");
  const $repAddTime = shadow.getElementById("ct-rep-add-time");
  const $repAddStage = shadow.getElementById("ct-rep-add-stage");
  const $repAddBtn = shadow.getElementById("ct-rep-add-btn");
  const $repCountHint = shadow.getElementById("ct-rep-count-hint");
  const $repBody = shadow.getElementById("ct-rep-body");
  const $manualBox = shadow.getElementById("ct-manual-box");
  const $manualStatus = shadow.getElementById("ct-manual-status");
  const $manualPills = shadow.getElementById("ct-manual-pills");
  const $manualTime = shadow.getElementById("ct-manual-time");
  const $manualNote = shadow.getElementById("ct-manual-note");
  const $manualAutoSave = shadow.getElementById("ct-manual-auto-save");
  if (
    $btnHarvestLive &&
    location.hostname.toLowerCase().includes("tiktok.com") &&
    !location.pathname.toLowerCase().startsWith("/messages")
  ) {
    $btnHarvestLive.style.display = "inline-flex";
  }
  const $vipCard = shadow.getElementById("ct-vip-card");
  const $vipCc = shadow.getElementById("ct-vip-cc");
  const $vipStatus = shadow.getElementById("ct-vip-status");
  const $vipMeta = shadow.getElementById("ct-vip-meta");
  const $vipBio = shadow.getElementById("ct-vip-bio");
  const $vipInsight = shadow.getElementById("ct-vip-insight");
  const $vipNote = shadow.getElementById("ct-vip-note");
  const $btnVipSaveNote = shadow.getElementById("ct-vip-save-note");
  const $btnVipAnalyze = shadow.getElementById("ct-vip-analyze");
  const $btnVipIcebreaker = shadow.getElementById("ct-vip-icebreaker");
  const $autoChat = shadow.getElementById("ct-auto-chat");
  const $engineBadge = shadow.getElementById("ct-engine-badge");
  const $contactPill = shadow.getElementById("ct-contact-pill");
  const $pronounPills = shadow.getElementById("ct-pronoun-pills");
  const $inputPill = shadow.getElementById("ct-input-pill");
  const $tone = shadow.getElementById("ct-tone");
  const $dir = shadow.getElementById("ct-dir");
  const $drawerLang = shadow.getElementById("ct-drawer-lang");
  const $scratch = shadow.getElementById("ct-scratch");
  const $detectBar = shadow.getElementById("ct-detect-bar");
  const $scratchOut = shadow.getElementById("ct-scratch-out");
  const $backCheck = shadow.getElementById("ct-back-check");
  const $altRow = shadow.getElementById("ct-alt-row");
  const $altText = shadow.getElementById("ct-alt-text");
  const $btnUseAlt = shadow.getElementById("ct-use-alt");
  const $btnInsertScratch = shadow.getElementById("ct-insert-scratch");
  const $btnAiSuggest = shadow.getElementById("ct-ai-suggest");
  const $btnRetranslate = shadow.getElementById("ct-retranslate");
  const $btnCopyScratch = shadow.getElementById("ct-copy-scratch");
  const $aiResults = shadow.getElementById("ct-ai-results");
  const $tip = shadow.getElementById("ct-tip");
  const $tipLang = shadow.getElementById("ct-tip-lang");
  const $tipText = shadow.getElementById("ct-tip-text");
  const $tipActions = shadow.getElementById("ct-tip-actions");
  const $tipAi = shadow.getElementById("ct-tip-ai");
  const $tipClose = shadow.getElementById("ct-tip-close");
  const $toast = shadow.getElementById("ct-toast");

  // Render Pronoun Pills
  const pronounButtons = [];
  for (const opt of PRONOUN_OPTIONS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ct-pronoun-btn";
    b.dataset.pronoun = opt.id;
    b.textContent = opt.label;
    b.addEventListener("click", () => {
      sessionPronoun = opt.id;
      const cid = activeContactId || detectActiveContact();
      if (cid) {
        activeContactId = cid;
        updateContactEntry(cid, { pronoun: opt.id });
      }
      syncPronounUI();
      showToast(`💬 Xưng hô khách này: ${opt.label}`);
      if ($scratch.value.trim()) runScratchTranslate(true);
    });
    $pronounPills.appendChild(b);
    pronounButtons.push(b);
  }

  function syncPronounUI() {
    const activeP = getActivePronounStyle();
    for (const b of pronounButtons) {
      b.classList.toggle("active", b.dataset.pronoun === activeP);
    }
  }

  function renderVipHudCard() {
    const vip = resolveActiveVipDossier();
    if (!vip) {
      $vipCard.classList.remove("show");
      $fabBtn.classList.remove("vip-glow");
      return;
    }
    $vipCard.classList.add("show");
    $fabBtn.classList.add("vip-glow");

    const mappedLang = mapCountryCodeToLang(vip.cc, `${vip.n || ""} ${vip.bio || ""}`);
    const langInfo = getLangInfo(mappedLang);
    $vipCc.textContent = vip.cc ? `${vip.cc} · ${langInfo.flag}` : `${langInfo.flag} VIP`;
    if (vip.contacted) {
      $vipStatus.style.display = "inline-block";
      $vipStatus.className = "ct-vip-pill contacted";
      $vipStatus.textContent = "✓ Đã chào";
    } else {
      $vipStatus.style.display = "none";
    }

    const parts = [`@${vip.u}`];
    if (vip.lv) parts.push(`Lv.${vip.lv}`);
    if (vip.coins) parts.push(`${Number(vip.coins).toLocaleString("vi-VN")} xu`);
    if (vip.gift) parts.push(`${vip.gift}`);
    if (vip.idols) parts.push(`Idol: ${vip.idols}`);
    $vipMeta.textContent = parts.join(" · ");

    if (vip.bio) {
      $vipBio.style.display = "block";
      $vipBio.textContent = `“${vip.bio}”`;
      $vipBio.title = vip.bio;
    } else {
      $vipBio.style.display = "none";
    }

    const ins = vip.aiInsight || vip.ai_insight || null;
    if (ins && (ins.persona_tag || ins.vibe_summary)) {
      $vipInsight.classList.add("show");
      $vipInsight.innerHTML = "";
      if (ins.persona_tag) {
        const pEl = document.createElement("div");
        pEl.className = "ct-vip-persona";
        pEl.textContent = ins.persona_tag;
        $vipInsight.appendChild(pEl);
      }
      if (ins.vibe_summary) {
        const vEl = document.createElement("div");
        vEl.textContent = ins.vibe_summary;
        $vipInsight.appendChild(vEl);
      }
      if (ins.best_approach) {
        const aEl = document.createElement("div");
        aEl.className = "ct-vip-tip";
        aEl.textContent = `💡 ${ins.best_approach}`;
        $vipInsight.appendChild(aEl);
      }
      if (ins.golden_timing) {
        const tEl = document.createElement("div");
        tEl.className = "ct-vip-time";
        tEl.textContent = `🕒 ${ins.golden_timing}`;
        $vipInsight.appendChild(tEl);
      }
    } else {
      $vipInsight.classList.remove("show");
      $vipInsight.innerHTML = "";
    }

    if (shadow.activeElement !== $vipNote) {
      $vipNote.value = vip.note || "";
    }
  }

  function saveCurrentVipNote() {
    const vip = resolveActiveVipDossier();
    if (!vip) return;
    const newNote = $vipNote.value.trim();
    sendStudioCrmUpdate(vip, { note: newNote });
    showToast("💾 Đã lưu Ghi chú CRM & đồng bộ về TikTok Studio!");
  }

  $btnVipSaveNote.addEventListener("click", saveCurrentVipNote);

  function parseCompactViewerNumber(raw) {
    const s = String(raw || "").trim().replace(/\s+/g, "").toUpperCase();
    if (!s) return 0;
    const m = s.match(/^(\d+(?:[.,]\d+)?)([KM])?$/);
    if (!m) return 0;
    let num = parseFloat(m[1].replace(",", "."));
    if (Number.isNaN(num)) return 0;
    if (m[2] === "K") num *= 1000;
    else if (m[2] === "M") num *= 1000000;
    return Math.round(num);
  }

  function harvestTikTokLiveRoomsOnPage() {
    const map = new Map();
    const addRoom = (username, extra = {}) => {
      const u = String(username || "").trim().replace(/^@+/, "").toLowerCase();
      if (!u || !/^[a-z0-9._]{2,40}$/.test(u)) return;
      const prev = map.get(u) || { username: u, viewer_count: 0, title: "", source: "extension" };
      if ((extra.viewer_count || 0) > prev.viewer_count) prev.viewer_count = extra.viewer_count;
      if (extra.title && !prev.title) prev.title = String(extra.title).slice(0, 120);
      map.set(u, prev);
    };

    // 1. Current page if watching @username/live
    const curMatch = location.pathname.match(/^\/@([A-Za-z0-9._]{2,40})\/live/i);
    if (curMatch) {
      let curViewers = 0;
      const vEl = document.querySelector('[data-e2e="live-people-count"], [class*="DivViewerCount"], [class*="SpanViewerCount"]');
      if (vEl?.textContent) curViewers = parseCompactViewerNumber(vEl.textContent);
      addRoom(curMatch[1], { viewer_count: curViewers, title: document.title || "" });
    }

    // 2. All LIVE cards / links on tiktok.com/live, search/live, sidebar recommendations
    document.querySelectorAll('a[href*="/@"]').forEach((a) => {
      const href = String(a.getAttribute("href") || "");
      const m = href.match(/\/@([A-Za-z0-9._]{2,40})\/live/i);
      if (!m) return;
      let viewers = 0;
      const card = a.closest('[data-e2e*="live"], [class*="LiveCard"], [class*="ItemContainer"]') || a;
      const txt = String(card?.innerText || "").trim();
      const vm = txt.match(/\b(\d+(?:[.,]\d+)?[KMkm]?)\s*(?:viewers|người xem|watching)?\b/);
      if (vm) viewers = parseCompactViewerNumber(vm[1]);
      addRoom(m[1], { viewer_count: viewers });
    });

    return Array.from(map.values());
  }

  if ($btnHarvestLive) {
    $btnHarvestLive.addEventListener("click", (e) => {
      e.stopPropagation();
      const rooms = harvestTikTokLiveRoomsOnPage();
      if (!rooms.length) {
        showToast("⚠️ Chưa thấy link @idol/live nào trên trang này (hãy mở tiktok.com/live hoặc tìm LIVE)!");
        return;
      }
      const prev = $btnHarvestLive.textContent;
      $btnHarvestLive.textContent = `⏳ ${rooms.length}`;
      chrome.runtime.sendMessage({ type: "STUDIO_INGEST_RADAR", rooms }, (res) => {
        $btnHarvestLive.textContent = prev;
        if (chrome.runtime?.lastError || !res?.ok) {
          showToast(`❌ ${res?.error || "Chưa gửi được về Studio"}`);
          return;
        }
        if (!res.relayedTo) {
          const clip = rooms.map((r) => `https://www.tiktok.com/@${r.username}/live`).join("\n");
          navigator.clipboard?.writeText(clip).catch(() => {});
          showToast(`📋 Đã gom & copy ${rooms.length} link LIVE (mở tab TikTok Studio để tự đồng bộ)!`);
        } else {
          showToast(`📡 Đã bắn ${rooms.length} phòng LIVE sang Radar TikTok Studio để đo người xem!`);
        }
      });
    });
  }

  // ===== TikTok / Chat Inbox Scanner & CRM Report Controller =====
  const STAGE_META = [
    { id: "all", label: "📋 Tất cả", short: "Tất cả" },
    { id: "sent_no_reply", label: "⏳ Đã nhắn - Chưa rep", short: "Chưa rep" },
    { id: "replied_waiting", label: "💤 Đã rep - Chờ phản hồi", short: "Chờ phản hồi" },
    { id: "need_reply", label: "🔥 Khách nhắn - Cần rep", short: "Cần rep" },
    { id: "chatting", label: "💬 Đang nói chuyện", short: "Đang nch" },
    { id: "close_bond", label: "💖 Đang thân thiết", short: "Thân thiết" },
    { id: "dm_locked", label: "🔒 Khóa DM", short: "Khóa DM" },
    { id: "new_unclassified", label: "📥 Chưa rõ", short: "Chưa rõ" }
  ];
  const STAGE_LABEL_MAP = Object.fromEntries(STAGE_META.map((s) => [s.id, s.label]));
  const TIER_META = [
    { id: "all", label: "🎯 Mọi hạng khách" },
    { id: "khach_cung", label: "💎 User Cứng / Ruột" },
    { id: "than_thiet", label: "💖 Thân thiết" },
    { id: "heavy_chat", label: "💬 Nhắn nhiều (≥10 tin)" },
    { id: "tiem_nang", label: "🌱 Đang lên / Ấm" },
    { id: "lanh_im", label: "❄️ Lạnh / Ít rep" }
  ];

  let reportData = { items: [], summary: null, studioConnected: false };
  let reportFilterStage = "all";
  let reportFilterTier = "all";
  let scanRunning = false;
  let scanPaused = false;
  let scanAbort = false;

  const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

  function updateReportProgress(show, label = "", done = 0, total = 0) {
    if (!$repProgress) return;
    $repProgress.classList.toggle("show", Boolean(show));
    if (label) $repProgressLabel.textContent = label;
    const pct = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
    $repProgressPct.textContent = total > 0 ? `${done}/${total} (${pct}%)` : "";
    $repProgressFill.style.width = `${pct}%`;
  }

  function detectDmLockBanner() {
    const scope =
      document.querySelector('[data-e2e="chat-room"], [data-e2e="message-input-area"]')?.parentElement ||
      document.querySelector("main") ||
      document.body;
    const txt = String(scope?.innerText || "").toLowerCase();
    const lockPatterns = [
      "cannot receive messages",
      "can't send messages",
      "you can't message this account",
      "only accepts messages from friends",
      "follow each other to send messages",
      "unable to send messages",
      "due to this user's privacy settings",
      "không thể gửi tin nhắn",
      "chỉ nhận tin nhắn từ bạn bè",
      "cài đặt quyền riêng tư"
    ];
    return lockPatterns.some((p) => txt.includes(p));
  }

  function formatLocalDateTime(isoOrStr) {
    if (!isoOrStr) return "";
    const s = String(isoOrStr).trim();
    if (!s) return "";
    const mLocalDt = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2})?$/);
    if (mLocalDt) {
      return `${mLocalDt[3]}/${mLocalDt[2]}/${mLocalDt[1]} ${mLocalDt[4]}:${mLocalDt[5]}`;
    }
    const mDate = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (mDate) {
      return `${mDate[3]}/${mDate[2]}/${mDate[1]}`;
    }
    if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return s;
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return s.replace("T", " ").slice(0, 16);
    const pad = (n) => String(n).padStart(2, "0");
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function toDateOnlyIso(val) {
    if (!val) return "";
    const s = String(val).trim();
    const mIso = s.match(/(\d{4}-\d{2}-\d{2})/);
    if (mIso) return mIso[1];
    const mVn = s.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (mVn) return `${mVn[3]}-${String(mVn[2]).padStart(2, "0")}-${String(mVn[1]).padStart(2, "0")}`;
    return "";
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function dateToLocalYmd(d) {
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  }

  function normalizeChatDateTimeStr(raw, contextYmd = "", now = new Date()) {
    const s = String(raw || "").replace(/\s+/g, " ").trim();
    if (!s) return { iso: "", ymd: "", hadExplicitDate: false };

    let hh = null;
    let mm = null;
    const mTime = s.match(/\b(\d{1,2}):(\d{2})(?:\s*(AM|PM))?\b/i);
    if (mTime) {
      let hNum = Number(mTime[1]);
      const mNum = Number(mTime[2]);
      const ampm = String(mTime[3] || "").toUpperCase();
      if (ampm === "PM" && hNum < 12) hNum += 12;
      else if (ampm === "AM" && hNum === 12) hNum = 0;
      if (hNum >= 0 && hNum <= 23 && mNum >= 0 && mNum <= 59) {
        hh = hNum;
        mm = mNum;
      }
    }

    let ymd = "";
    const mIso = s.match(/\b(20\d{2})-(\d{1,2})-(\d{1,2})\b/);
    const mRelMin = s.match(/^(\d{1,2})\s*(?:m|min|mins|p|phút)$/i);
    const mRelHour = s.match(/^(\d{1,2})\s*(?:h|hr|hrs|giờ)$/i);
    const mRelDay = s.match(/^(\d{1,2})\s*(?:d|day|days|ngày)$/i);
    if (mIso) {
      ymd = `${mIso[1]}-${pad2(Number(mIso[2]))}-${pad2(Number(mIso[3]))}`;
    } else if (mRelMin || mRelHour) {
      const d = new Date(now);
      if (mRelMin) d.setMinutes(d.getMinutes() - Number(mRelMin[1]));
      else d.setHours(d.getHours() - Number(mRelHour[1]));
      ymd = dateToLocalYmd(d);
      hh = d.getHours();
      mm = d.getMinutes();
    } else if (mRelDay) {
      const d = new Date(now);
      d.setDate(d.getDate() - Number(mRelDay[1]));
      ymd = dateToLocalYmd(d);
    } else if (/\b(?:Hôm nay|Today|Vừa xong|Just now)\b/i.test(s)) {
      ymd = dateToLocalYmd(now);
    } else if (/\b(?:Hôm qua|Yesterday)\b/i.test(s)) {
      const d = new Date(now);
      d.setDate(d.getDate() - 1);
      ymd = dateToLocalYmd(d);
    } else {
      const MONTHS = {
        jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
        jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12
      };
      const mViMonth = s.match(/\b(\d{1,2})\s*(?:thg|tháng)\s*(\d{1,2})(?:[,\s]+(20\d{2}))?\b/i);
      const mEnMonth1 = s.match(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{1,2})(?:[,\s]+(20\d{2}))?\b/i);
      const mEnMonth2 = s.match(/\b(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*(?:[,\s]+(20\d{2}))?\b/i);
      const mSlashFull = s.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2}|\d{2})\b/);
      const mSlashShort = s.match(/\b(\d{1,2})[/-](\d{1,2})\b/);

      const resolveMonthDayYear = (dayNum, monthNum, yearRaw) => {
        if (monthNum < 1 || monthNum > 12 || dayNum < 1 || dayNum > 31) return "";
        let yNum = yearRaw ? Number(yearRaw.length === 2 ? `20${yearRaw}` : yearRaw) : now.getFullYear();
        const candidate = new Date(yNum, monthNum - 1, dayNum);
        if (!yearRaw && candidate.getTime() > now.getTime() + 86400000 * 2) {
          yNum -= 1;
        }
        return `${yNum}-${pad2(monthNum)}-${pad2(dayNum)}`;
      };

      if (mViMonth) {
        ymd = resolveMonthDayYear(Number(mViMonth[1]), Number(mViMonth[2]), mViMonth[3] || "");
      } else if (mEnMonth1) {
        ymd = resolveMonthDayYear(Number(mEnMonth1[2]), MONTHS[mEnMonth1[1].slice(0, 3).toLowerCase()], mEnMonth1[3] || "");
      } else if (mEnMonth2) {
        ymd = resolveMonthDayYear(Number(mEnMonth2[1]), MONTHS[mEnMonth2[2].slice(0, 3).toLowerCase()], mEnMonth2[3] || "");
      } else if (mSlashFull) {
        const a = Number(mSlashFull[1]);
        const b = Number(mSlashFull[2]);
        const dNum = b > 12 ? b : a;
        const monNum = b > 12 ? a : b;
        ymd = resolveMonthDayYear(dNum, monNum, mSlashFull[3]);
      } else if (mSlashShort) {
        const a = Number(mSlashShort[1]);
        const b = Number(mSlashShort[2]);
        const dNum = b > 12 ? b : a;
        const monNum = b > 12 ? a : b;
        ymd = resolveMonthDayYear(dNum, monNum, "");
      } else {
        let targetDow = null;
        if (/\b(?:Sun|CN|Chủ\s*nhật)\b/i.test(s)) targetDow = 0;
        else if (/\b(?:Mon|T2|Thứ\s*2)\b/i.test(s)) targetDow = 1;
        else if (/\b(?:Tue|T3|Thứ\s*3)\b/i.test(s)) targetDow = 2;
        else if (/\b(?:Wed|T4|Thứ\s*4)\b/i.test(s)) targetDow = 3;
        else if (/\b(?:Thu|T5|Thứ\s*5)\b/i.test(s)) targetDow = 4;
        else if (/\b(?:Fri|T6|Thứ\s*6)\b/i.test(s)) targetDow = 5;
        else if (/\b(?:Sat|T7|Thứ\s*7)\b/i.test(s)) targetDow = 6;
        if (targetDow !== null) {
          const curDow = now.getDay();
          const back = (curDow - targetDow + 7) % 7;
          const d = new Date(now);
          d.setDate(d.getDate() - back);
          ymd = dateToLocalYmd(d);
        }
      }
    }

    const effectiveYmd = ymd || contextYmd || (hh !== null ? dateToLocalYmd(now) : "");
    if (!effectiveYmd) return { iso: "", ymd: "", hadExplicitDate: false };
    const iso = hh !== null ? `${effectiveYmd}T${pad2(hh)}:${pad2(mm)}:00` : effectiveYmd;
    return { iso, ymd: effectiveYmd, hadExplicitDate: Boolean(ymd) };
  }

  function extractThreadTimeHints() {
    const DATE_LIKE_RE =
      /(\b\d{1,2}:\d{2}\s*(?:AM|PM)?\b|\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b|\b\d{1,2}\s*(?:thg|tháng)\s*\d{1,2}\b|\b(?:Hôm nay|Hôm qua|Chủ nhật|Today|Yesterday|Mon|Tue|Wed|Thu|Fri|Sat|Sun|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Thứ\s*[2-7]|CN|T[2-7])\b|\b20\d{2}-\d{2}-\d{2}\b)/i;
    const rawFound = [];
    const seen = new Set();
    const pushVal = (raw) => {
      const t = String(raw || "").replace(/\s+/g, " ").trim();
      if (!t || t.length > 54 || seen.has(t)) return;
      if (!DATE_LIKE_RE.test(t)) return;
      seen.add(t);
      rawFound.push(t);
    };

    const timeSelectors = [
      '[data-e2e="chat-room"] [class*="Time"]',
      '[data-e2e="message-item"] time',
      '[class*="DivTimeContainer"]',
      '[class*="TimeContainer"]',
      '[class*="MessageTime"]',
      "main time",
      "time"
    ];
    for (const sel of timeSelectors) {
      const list = document.querySelectorAll(sel);
      for (const el of list) {
        if (el.closest("#chattrans-shadow-host")) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) continue;
        if (sel === "time" && r.left < window.innerWidth * 0.28) continue;
        pushVal(el.getAttribute?.("datetime") || el.textContent);
      }
      if (rawFound.length) break;
    }

    // Also inspect short centered date divider spans inside chat list even if timeSelectors matched
    document.querySelectorAll('[data-e2e="chat-list"] span, [data-e2e="chat-list"] div, main span').forEach((el) => {
      if (el.closest("#chattrans-shadow-host") || el.children?.length > 0) return;
      const r = el.getBoundingClientRect();
      if (r.left < window.innerWidth * 0.3 || r.width === 0) return;
      const t = String(el.textContent || "").trim();
      if (t.length >= 4 && t.length <= 36 && DATE_LIKE_RE.test(t) && !/[.?!]{2,}/.test(t)) {
        pushVal(t);
      }
    });

    const now = new Date();
    let currentYmd = "";
    const parsed = [];
    const dateSet = new Set();
    for (const raw of rawFound) {
      const norm = normalizeChatDateTimeStr(raw, currentYmd, now);
      if (norm.hadExplicitDate && norm.ymd) currentYmd = norm.ymd;
      if (norm.ymd) dateSet.add(norm.ymd);
      if (norm.iso) parsed.push(norm.iso);
    }
    const sortedDates = Array.from(dateSet).sort();
    parsed.sort();
    return {
      firstTime: parsed[0] || rawFound[0] || "",
      lastTime: parsed.length ? parsed[parsed.length - 1] : (rawFound[rawFound.length - 1] || ""),
      messageDates: sortedDates,
      chatDaysCount: sortedDates.length
    };
  }

  function extractThreadTimeHint() {
    return extractThreadTimeHints().lastTime;
  }

  function getActiveChatIdentity() {
    const h = location.hostname.toLowerCase();
    let username = "";
    let nickname = "";
    let platform = "tiktok";
    if (h.includes("tiktok.com")) {
      platform = "tiktok";
      const isInRightPane = (el) => {
        if (!el || el.closest("#chattrans-shadow-host")) return false;
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left >= window.innerWidth * 0.25;
      };

      const uidCandidates = Array.from(
        document.querySelectorAll(
          '[data-e2e="chat-uniqueid"], [class*="DivChatHeader"] [class*="PUniqueId"], [class*="DivChatHeader"] a[href*="/@"], [class*="ChatHeader"] a[href*="/@"]'
        )
      ).filter(isInRightPane);
      const uidEl = uidCandidates[0] || null;
      if (uidEl) {
        const hrefHandle = uidEl.getAttribute?.("href")?.match(/@([^/?#]+)/)?.[1];
        username = String(hrefHandle || uidEl.textContent || "")
          .trim()
          .replace(/^@+/, "")
          .toLowerCase();
      }

      // Strictly scope nickname lookup to the RIGHT-HAND open chat header (never the left inbox sidebar!)
      const headerScope =
        uidEl?.closest?.('[class*="DivChatHeader"], [class*="ChatHeader"], [data-e2e*="chat-header"], header') ||
        Array.from(document.querySelectorAll('[class*="DivChatHeader"], [class*="ChatHeader"], [data-e2e*="chat-header"]')).find(isInRightPane) ||
        null;

      let nickEl = null;
      if (headerScope) {
        nickEl =
          headerScope.querySelector('[data-e2e="chat-nickname"]') ||
          headerScope.querySelector('[class*="Nickname"], [class*="NickName"]') ||
          headerScope.querySelector('h1, h2, h3, a[href*="/@"] span');
      }
      if (!nickEl) {
        const scopedNicks = Array.from(
          document.querySelectorAll('[data-e2e="chat-nickname"], [class*="DivChatHeader"] [class*="Nickname"]')
        ).filter(isInRightPane);
        nickEl = scopedNicks[0] || null;
      }
      if (nickEl) {
        const rawNick = String(nickEl.textContent || "").trim().slice(0, 80);
        // Guard against accidentally grabbing the @uniqueid as nickname
        if (rawNick && rawNick.replace(/^@+/, "").toLowerCase() !== username) {
          nickname = rawNick;
        }
      }
    } else if (h.includes("instagram.com")) {
      platform = "ig";
      const el = document.querySelector('main header a[href^="/"], main header h2');
      username = String(el?.textContent || "").trim().replace(/^@+/, "").toLowerCase();
      nickname = username;
    } else if (h.includes("telegram.org")) {
      platform = "tg";
      const el = document.querySelector(".ChatInfo .title, .top .peer-title, .chat-info .peer-title");
      nickname = String(el?.textContent || "").trim().slice(0, 80);
      username = nickname.toLowerCase().replace(/\s+/g, "_");
    } else {
      platform = h.split(".")[0] || "chat";
      const cid = detectActiveContact();
      nickname = cid.includes(":") ? cid.split(":").slice(1).join(":") : cid;
      username = nickname.replace(/^@+/, "").toLowerCase();
    }
    if (!username && nickname) {
      const cleanNick = nickname.replace(/^@+/, "");
      if (/^[a-z0-9._]{3,40}$/i.test(cleanNick) && !cleanNick.includes(" ")) {
        username = cleanNick.toLowerCase();
      }
    }
    return { platform, username, nickname };
  }

  function summarizeNonTextBubbleContent(wrapper) {
    if (!wrapper) return "";
    if (wrapper.querySelector('a[href*="/live"]')) return "[Chia sẻ LIVE]";
    if (wrapper.querySelector('a[href*="/video/"]')) return "[Chia sẻ Video]";
    if (wrapper.querySelector("video")) return "[Video]";
    if (wrapper.querySelector("audio")) return "[Tin nhắn thoại]";
    const imgs = wrapper.querySelectorAll("img");
    for (const img of imgs) {
      const r = img.getBoundingClientRect();
      if (r.width >= 44 && r.height >= 44) return "[Sticker / Ảnh]";
    }
    if (wrapper.querySelector("svg")) {
      const r = wrapper.getBoundingClientRect();
      if (r.width >= 24 && r.height >= 24) return "[Biểu cảm / Thả tim]";
    }
    const raw = String(wrapper.innerText || "").replace(/\s+/g, " ").trim();
    if (raw && raw.length <= 220 && !/^[\d\s:.,/+-]+$/.test(raw)) {
      return raw;
    }
    return "";
  }

  function parseOpenConversationSnapshot(fallbackNick = "", rowPreviewText = "") {
    const selectors = getChatBubbleSelectors();
    const identity = getActiveChatIdentity();
    const nickname = identity.nickname || String(fallbackNick || "").trim();
    const username = identity.username || "";
    const nodes = selectors.length ? Array.from(document.querySelectorAll(selectors.join(","))) : [];

    let myCount = 0;
    let theirCount = 0;
    let turnCount = 0;
    let prevRole = "";
    let lastSender = "";
    let lastMessage = "";
    const transcriptLines = [];

    for (const node of nodes) {
      if (node.closest("#chattrans-shadow-host") || isEditableElement(node)) continue;
      if (shouldSkipDuplicateWrapperNode(node)) continue;
      const text = getRawNodeTextWithoutSub(node).replace(/\s+/g, " ").trim();
      if (!text || text.length > 500) continue;
      if (/^[\d\s:.,/+-]+$/.test(text)) continue;

      const sp = classifyBubbleSpeaker(node);
      const role = sp === "me" ? "me" : "them";
      if (role === "me") myCount++;
      else theirCount++;
      if (prevRole && prevRole !== role) turnCount++;
      prevRole = role;
      lastSender = role;
      lastMessage = text;
      transcriptLines.push(`${role === "me" ? "[Me]" : "[Them]"}: ${text.slice(0, 180)}`);
    }

    // Pass 2: If no text <p> bubbles found, auto-detect videos, LIVE shares, stickers, images, hearts, or plain div bubbles!
    if (myCount === 0 && theirCount === 0) {
      const wrapSelectors = [
        '[data-e2e="chat-item"]',
        '[data-e2e="message-item"]',
        '[class*="DivChatItem"]',
        '[class*="DivMessageItem"]',
        'div[role="row"]'
      ];
      let wrappers = [];
      for (const sel of wrapSelectors) {
        const list = Array.from(document.querySelectorAll(sel)).filter((el) => {
          if (el.closest("#chattrans-shadow-host")) return false;
          const r = el.getBoundingClientRect();
          return r.width > 40 && r.height > 20 && r.left >= window.innerWidth * 0.2;
        });
        if (list.length) {
          wrappers = list;
          break;
        }
      }
      for (const wrap of wrappers) {
        const summary = summarizeNonTextBubbleContent(wrap);
        if (!summary) continue;
        const sp = classifyBubbleSpeaker(wrap);
        const role = sp === "me" ? "me" : "them";
        if (role === "me") myCount++;
        else theirCount++;
        if (prevRole && prevRole !== role) turnCount++;
        prevRole = role;
        lastSender = role;
        lastMessage = summary;
        transcriptLines.push(`${role === "me" ? "[Me]" : "[Them]"}: ${summary.slice(0, 140)}`);
      }
    }

    // Pass 3: Fallback to left-sidebar row preview snippet only when explicitly outgoing
    const preview = String(rowPreviewText || "").replace(/\s+/g, " ").trim();
    if (myCount === 0 && theirCount === 0 && preview) {
      const low = preview.toLowerCase();
      if (/^(bạn|mình|you)\s*:/i.test(preview) || low.includes("bạn đã gửi") || low.includes("you sent") || low.includes("bạn đã chia sẻ") || low.includes("you shared")) {
        myCount = 1;
        lastSender = "me";
        lastMessage = preview;
      } else {
        lastMessage = preview;
      }
    }

    const dmLocked = detectDmLockBanner();
    const { firstTime, lastTime, messageDates, chatDaysCount } = extractThreadTimeHints();
    const userKey = username
      ? `${identity.platform}:@${username}`
      : nickname
        ? `${identity.platform}:nick:${nickname.toLowerCase().slice(0, 60)}`
        : "";
    if (!userKey) return null;

    const nowIso = new Date().toISOString();
    const finalFirst = firstTime || lastTime || nowIso;
    const finalLast = lastTime || nowIso;
    const dateSet = new Set(Array.isArray(messageDates) ? messageDates : []);
    const fy = toDateOnlyIso(finalFirst);
    const ly = toDateOnlyIso(finalLast);
    if (fy) dateSet.add(fy);
    if (ly) dateSet.add(ly);
    const sortedDates = Array.from(dateSet).sort();

    return {
      user_key: userKey,
      platform: identity.platform,
      username,
      nickname: nickname || username,
      profile_url: identity.platform === "tiktok" && username ? `https://www.tiktok.com/@${username}` : "",
      my_msg_count: myCount,
      their_msg_count: theirCount,
      turn_count: turnCount,
      last_sender: lastSender,
      last_message: lastMessage.slice(0, 260),
      first_message_time: finalFirst,
      last_message_time: finalLast,
      message_dates: sortedDates,
      chat_days_count: Math.max(chatDaysCount || 0, sortedDates.length),
      dm_locked: dmLocked,
      scanned_at: nowIso,
      _transcript: transcriptLines.slice(-14).join("\n")
    };
  }

  function findRightPaneChatScrollBox() {
    const selectors = getChatBubbleSelectors();
    const sample = selectors.length
      ? Array.from(document.querySelectorAll(selectors.join(","))).find((el) => {
          if (el.closest("#chattrans-shadow-host")) return false;
          const r = el.getBoundingClientRect();
          return r.left >= window.innerWidth * 0.25 && r.width > 10;
        })
      : null;
    let el = sample?.parentElement || document.querySelector('[data-e2e="chat-list"], [data-e2e="chat-room"]');
    while (el && el !== document.body && el !== document.documentElement) {
      try {
        const oy = getComputedStyle(el).overflowY;
        if ((oy === "auto" || oy === "scroll" || oy === "overlay") && el.scrollHeight > el.clientHeight + 24) {
          return el;
        }
      } catch {
        // ignore
      }
      el = el.parentElement;
    }
    let best = null;
    let bestH = 0;
    document.querySelectorAll("div, ul, section").forEach((node) => {
      if (node.closest("#chattrans-shadow-host")) return;
      const r = node.getBoundingClientRect();
      if (r.left >= window.innerWidth * 0.25 && r.width >= 220 && r.height >= 200 && node.scrollHeight > node.clientHeight + 30) {
        try {
          const oy = getComputedStyle(node).overflowY;
          if ((oy === "auto" || oy === "scroll" || oy === "overlay") && node.scrollHeight > bestH) {
            best = node;
            bestH = node.scrollHeight;
          }
        } catch {
          // ignore
        }
      }
    });
    return best;
  }

  async function parseConversationDeepSnapshot(fallbackNick = "", rowPreviewText = "") {
    const shallow = parseOpenConversationSnapshot(fallbackNick, rowPreviewText);
    if (!$repDeepScan?.checked) return shallow;
    const box = findRightPaneChatScrollBox();
    if (!box) return shallow;

    let prevHeight = box.scrollHeight;
    for (let pass = 0; pass < 3; pass++) {
      if (scanAbort) break;
      if (box.scrollTop <= 2 && pass > 0 && box.scrollHeight <= prevHeight + 10) break;
      box.scrollTop = 0;
      await sleepMs(480);
      if (box.scrollHeight <= prevHeight + 10 && box.scrollTop <= 2) break;
      prevHeight = box.scrollHeight;
    }

    const deep = parseOpenConversationSnapshot(fallbackNick, rowPreviewText);
    try {
      box.scrollTop = box.scrollHeight;
    } catch {
      // ignore
    }
    if (!shallow) return deep;
    if (!deep) return shallow;

    const mergedDateSet = new Set([
      ...(Array.isArray(shallow.message_dates) ? shallow.message_dates : []),
      ...(Array.isArray(deep.message_dates) ? deep.message_dates : [])
    ]);
    const sortedDates = Array.from(mergedDateSet).sort();
    return {
      ...shallow,
      my_msg_count: Math.max(shallow.my_msg_count || 0, deep.my_msg_count || 0),
      their_msg_count: Math.max(shallow.their_msg_count || 0, deep.their_msg_count || 0),
      turn_count: Math.max(shallow.turn_count || 0, deep.turn_count || 0),
      last_sender: shallow.last_sender || deep.last_sender,
      last_message: shallow.last_message || deep.last_message,
      first_message_time: deep.first_message_time || shallow.first_message_time,
      last_message_time: shallow.last_message_time || deep.last_message_time,
      message_dates: sortedDates,
      chat_days_count: Math.max(shallow.chat_days_count || 0, deep.chat_days_count || 0, sortedDates.length),
      _transcript: deep._transcript || shallow._transcript
    };
  }

  function findConversationListItems() {
    const h = location.hostname.toLowerCase();
    if (h.includes("tiktok.com")) {
      const candidates = [
        '[data-e2e="chat-list-item"]',
        '[data-e2e="inbox-list-item"]',
        '[class*="DivItemWrapper"]',
        '[class*="LiChatItem"]',
        '[class*="DivConversationItem"]',
        'div[role="listitem"]'
      ];
      for (const sel of candidates) {
        const list = Array.from(document.querySelectorAll(sel)).filter((el) => {
          if (el.closest("#chattrans-shadow-host")) return false;
          const r = el.getBoundingClientRect();
          return r.width > 80 && r.height > 32 && r.left < window.innerWidth * 0.55;
        });
        if (list.length >= 1) return list;
      }
      // Fallback: detect clickable avatar/text rows inside the left message pane
      const fallbackRows = [];
      const seenEl = new Set();
      document.querySelectorAll("aside a, main div[tabindex], main button").forEach((el) => {
        if (el.closest("#chattrans-shadow-host")) return;
        const r = el.getBoundingClientRect();
        if (r.left < window.innerWidth * 0.42 && r.width > 120 && r.height >= 44 && r.height <= 110) {
          const txt = String(el.innerText || "").trim();
          if (txt && txt.length >= 2 && !seenEl.has(el)) {
            seenEl.add(el);
            fallbackRows.push(el);
          }
        }
      });
      if (fallbackRows.length >= 2) return fallbackRows;
    }
    return [];
  }

  function findConversationListScrollBox(items) {
    let el = items?.[0]?.parentElement;
    while (el && el !== document.body && el !== document.documentElement) {
      try {
        const oy = getComputedStyle(el).overflowY;
        if ((oy === "auto" || oy === "scroll" || oy === "overlay") && el.scrollHeight > el.clientHeight + 16) {
          return el;
        }
      } catch {
        // ignore
      }
      el = el.parentElement;
    }
    // Fallback: largest scrollable panel on the left side of the screen
    let best = null;
    let bestH = 0;
    document.querySelectorAll("div, ul, section").forEach((node) => {
      if (node.closest("#chattrans-shadow-host")) return;
      const r = node.getBoundingClientRect();
      if (r.left < window.innerWidth * 0.4 && r.width >= 150 && r.height >= 200 && node.scrollHeight > node.clientHeight + 30) {
        try {
          const oy = getComputedStyle(node).overflowY;
          if ((oy === "auto" || oy === "scroll" || oy === "overlay") && node.scrollHeight > bestH) {
            best = node;
            bestH = node.scrollHeight;
          }
        } catch {
          // ignore
        }
      }
    });
    return best;
  }

  function getConversationRowSignature(el) {
    const raw = String(el?.innerText || "").replace(/\s+/g, " ").trim();
    const link = el?.getAttribute?.("href") || el?.querySelector?.("a[href]")?.getAttribute?.("href") || "";
    const firstLine = String(el?.innerText || "").split("\n")[0]?.trim() || "";
    return {
      sig: `${link}|${firstLine}|${raw.slice(0, 48)}`.toLowerCase(),
      fallbackNick: firstLine.slice(0, 80)
    };
  }

  async function waitForChatSwitch(prevIdentityKey, timeoutMs = 1700) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const id = getActiveChatIdentity();
      const curKey = `${id.platform}|${id.username}|${id.nickname}`.toLowerCase();
      if (curKey && curKey !== prevIdentityKey && (id.username || id.nickname)) {
        // Give bubbles a tiny moment to finish hydrating
        await sleepMs(260);
        return true;
      }
      await sleepMs(110);
    }
    return false;
  }

  function sendRuntimeRpc(payload) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(payload, (res) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: friendlyRuntimeError(chrome.runtime.lastError.message) });
            return;
          }
          resolve(res || { ok: false, error: "Không nhận được phản hồi." });
        });
      } catch (err) {
        resolve({ ok: false, error: friendlyRuntimeError(err?.message || err) });
      }
    });
  }

  function renderInboxReportModal() {
    const sum = reportData?.summary || {
      total_scanned: 0,
      total_messaged: 0,
      need_reply_total: 0,
      entered_live_count: 0,
      entered_own_live_count: 0,
      gifted_count: 0,
      total_coins: 0,
      total_est_usd: 0,
      total_coins_after_contact: 0,
      stage_counts: {},
      stage_coins: {}
    };

    $repStudioStatus.className = `ct-rep-pill-status${reportData.studioConnected ? " ok" : ""}`;
    $repStudioStatus.textContent = reportData.studioConnected
      ? "🟢 Đã đồng bộ TikTok Studio"
      : "🟡 Cục bộ (Mở tab Studio để đồng bộ)";

    const allItemsRaw = sanitizePollutedNicknames(
      Array.isArray(reportData.items) ? reportData.items : []
    );
    const tc = { khach_cung: 0, than_thiet: 0, heavy_chat: 0, tiem_nang: 0, lanh_im: 0 };
    for (const it of allItemsRaw) {
      const cTier = it.customer_tier || "lanh_im";
      if (tc[cTier] !== undefined) tc[cTier]++;
      if ((Number(it.total_msgs || ((it.my_msg_count || 0) + (it.their_msg_count || 0))) >= 10) || Number(it.their_msg_count || 0) >= 6) {
        tc.heavy_chat++;
      }
    }

    // KPI Strip
    $repKpis.innerHTML =
      `<div class="ct-rep-kpi"><div class="ct-rep-kpi-lbl">Tổng tin nhắn</div><div class="ct-rep-kpi-val">${sum.total_scanned || 0}</div><div class="ct-rep-kpi-sub">Đã nhắn: ${sum.total_messaged || 0}</div></div>` +
      `<div class="ct-rep-kpi"><div class="ct-rep-kpi-lbl">💎 User Cứng / Ruột</div><div class="ct-rep-kpi-val" style="color:#f472b6;">${tc.khach_cung}</div><div class="ct-rep-kpi-sub">Thân thiết: ${tc.than_thiet} · Nhắn nhiều: ${tc.heavy_chat}</div></div>` +
      `<div class="ct-rep-kpi"><div class="ct-rep-kpi-lbl">Khách chờ rep</div><div class="ct-rep-kpi-val" style="color:#fb7185;">${sum.need_reply_total || 0}</div><div class="ct-rep-kpi-sub">Khách nhắn cuối</div></div>` +
      `<div class="ct-rep-kpi"><div class="ct-rep-kpi-lbl">Đã vào live</div><div class="ct-rep-kpi-val" style="color:#38bdf8;">${sum.entered_live_count || 0}</div><div class="ct-rep-kpi-sub">Tặng xu: ${sum.gifted_count || 0} người (tự nhập)</div></div>` +
      `<div class="ct-rep-kpi"><div class="ct-rep-kpi-lbl">Xu vào live</div><div class="ct-rep-kpi-val" style="color:#fbbf24;">${Number(sum.total_coins || 0).toLocaleString("vi-VN")}</div><div class="ct-rep-kpi-sub">~$${Number(sum.total_est_usd || 0).toFixed(2)} · tự nhập</div></div>`;

    // Stage Filter Pills
    $repStages.innerHTML = "";
    const sc = sum.stage_counts || {};
    const sCoins = sum.stage_coins || {};
    for (const st of STAGE_META) {
      const cnt = st.id === "all" ? sum.total_scanned || 0 : sc[st.id] || 0;
      const coinVal = st.id === "all" ? sum.total_coins || 0 : sCoins[st.id] || 0;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `ct-rep-stage-pill${reportFilterStage === st.id ? " active" : ""}`;
      btn.textContent =
        coinVal > 0
          ? `${st.label} (${cnt} · ${Number(coinVal).toLocaleString("vi-VN")} xu)`
          : `${st.label} (${cnt})`;
      btn.addEventListener("click", () => {
        reportFilterStage = st.id;
        renderInboxReportModal();
      });
      $repStages.appendChild(btn);
    }

    // Tier Filter Pills (User Cứng / Thân thiết / Nhắn nhiều)
    if ($repTiers) {
      $repTiers.innerHTML = "";
      for (const trMeta of TIER_META) {
        const tCnt = trMeta.id === "all" ? allItemsRaw.length : tc[trMeta.id] || 0;
        const tBtn = document.createElement("button");
        tBtn.type = "button";
        tBtn.className = `ct-rep-stage-pill${reportFilterTier === trMeta.id ? " active" : ""}`;
        tBtn.textContent = `${trMeta.label} (${tCnt})`;
        tBtn.addEventListener("click", () => {
          reportFilterTier = trMeta.id;
          renderInboxReportModal();
        });
        $repTiers.appendChild(tBtn);
      }
    }

    // Filter rows
    const q = String($repSearch.value || "").trim().toLowerCase().replace(/^@+/, "");
    const dateFrom = String($repDateFrom?.value || "").trim();
    const dateTo = String($repDateTo?.value || "").trim();
    const onlyGifted = Boolean($repOnlyGifted.checked);
    const onlyNeedReply = Boolean($repOnlyNeedReply.checked);
    const allItems = allItemsRaw;
    const filtered = allItems.filter((it) => {
      if (reportFilterStage !== "all" && it.stage !== reportFilterStage) return false;
      if (reportFilterTier !== "all") {
        const tMsgs = Number(it.total_msgs || ((it.my_msg_count || 0) + (it.their_msg_count || 0)));
        if (reportFilterTier === "heavy_chat") {
          if (tMsgs < 10 && Number(it.their_msg_count || 0) < 6) return false;
        } else if ((it.customer_tier || "lanh_im") !== reportFilterTier) {
          return false;
        }
      }
      if (onlyGifted && Number(it.total_coins || 0) <= 0) return false;
      if (onlyNeedReply && !it.need_reply) return false;
      if (dateFrom || dateTo) {
        const dates = Array.isArray(it.message_dates) ? [...it.message_dates] : [];
        const dKey =
          toDateOnlyIso(it.first_message_time) ||
          toDateOnlyIso(it.last_message_time) ||
          toDateOnlyIso(it.contacted_at) ||
          toDateOnlyIso(it.scanned_at) ||
          toDateOnlyIso(it.updated_at);
        if (dKey && !dates.includes(dKey)) dates.push(dKey);
        if (dates.length && !dates.some((d) => (!dateFrom || d >= dateFrom) && (!dateTo || d <= dateTo))) {
          return false;
        }
      }
      if (q) {
        const hay = `${it.username || ""} ${it.nickname || ""} ${it.last_message || ""} ${it.note || ""} ${it.gifts_summary || ""} ${it.idols || ""} ${it.customer_tier_label || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    $repCountHint.textContent = `Hiển thị ${filtered.length} / ${allItems.length} tin nhắn`;

    if (!filtered.length) {
      $repBody.innerHTML =
        `<div class="ct-rep-empty">` +
        `Chưa có dữ liệu hội thoại phù hợp.<br/>` +
        `Hãy mở <b>tiktok.com/messages</b> rồi bấm <b>🔍 Quét tất cả Inbox</b> (hoặc <b>⚡ Quét cuộc đang mở</b>) để tự động phân loại &amp; ghép Xu!` +
        `</div>`;
      return;
    }

    const table = document.createElement("table");
    table.className = "ct-rep-table";
    table.innerHTML =
      `<thead><tr>` +
      `<th style="width:18%;">Khách</th>` +
      `<th style="width:18%;">Phân loại</th>` +
      `<th style="width:24%;">Tình trạng chat &amp; Tin cuối</th>` +
      `<th style="width:20%;">Vào Live &amp; Xu vào live</th>` +
      `<th style="width:20%;">Ghi chú</th>` +
      `</tr></thead>`;
    const tbody = document.createElement("tbody");

    for (const it of filtered) {
      const tr = document.createElement("tr");

      // Col 1: Customer
      const tdUser = document.createElement("td");
      const metaBits = [];
      if (it.gifter_level) metaBits.push(`Lv.${it.gifter_level}`);
      if (it.detected_country) metaBits.push(it.detected_country);
      const dispName = it.username ? `@${it.username}` : it.nickname || "(ẩn)";
      tdUser.innerHTML =
        `<div style="font-weight:800;color:#f8fafc;">${escapeHtml(dispName)}</div>` +
        (it.nickname && it.username ? `<div style="font-size:10.5px;color:#94a3b8;">${escapeHtml(it.nickname)}</div>` : "") +
        (metaBits.length ? `<div style="font-size:10px;color:#7dd3fc;margin-top:2px;">${escapeHtml(metaBits.join(" · "))}</div>` : "") +
        (it.profile_url ? `<a href="${escapeHtml(it.profile_url)}" target="_blank" rel="noopener" style="font-size:10px;color:#a78bfa;text-decoration:none;">Mở trang ↗</a>` : "");

      // Col 2: Stage override + AI score
      const tdStage = document.createElement("td");
      const sel = document.createElement("select");
      sel.className = "ct-rep-stage-sel";
      for (const st of STAGE_META) {
        if (st.id === "all") continue;
        const opt = document.createElement("option");
        opt.value = st.id;
        opt.textContent = st.label;
        if (st.id === it.stage) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener("change", async () => {
        const nextStage = sel.value;
        it.stage = nextStage;
        it.stage_manual = 1;
        await sendRuntimeRpc({
          type: "INBOX_REPORT_UPDATE_ITEM",
          payload: { user_key: it.user_key, stage: nextStage }
        });
        const refreshed = await sendRuntimeRpc({
          type: "INBOX_REPORT_GET",
          ownIdols: $repOwnIdols.value.trim()
        });
        if (refreshed?.ok) {
          reportData = { ...reportData, ...refreshed };
          renderInboxReportModal();
        }
        showToast(`✅ Đã đổi trạng thái ${dispName} → ${STAGE_LABEL_MAP[nextStage] || nextStage}`);
      });
      tdStage.appendChild(sel);
      if (it.customer_tier_label) {
        const tierDiv = document.createElement("div");
        tierDiv.style.cssText = `margin-top:4px;font-size:10px;font-weight:800;color:${it.customer_tier === "khach_cung" ? "#f472b6" : it.customer_tier === "than_thiet" ? "#34d399" : "#94a3b8"};`;
        tierDiv.textContent = `${it.customer_tier_label} (${it.hardness_score ?? 0}/100)`;
        tdStage.appendChild(tierDiv);
      }
      if (it.ai_bond_score !== null && it.ai_bond_score !== undefined && it.ai_bond_score !== "") {
        const aiDiv = document.createElement("div");
        aiDiv.style.cssText = "font-size:10px;color:#d8b4fe;margin-top:2px;";
        aiDiv.textContent = `🤖 ${it.ai_bond_score}/100${it.ai_reason ? ` · ${it.ai_reason}` : ""}`;
        tdStage.appendChild(aiDiv);
      }

      // Col 3: Chat stats & last message
      const tdChat = document.createElement("td");
      const who = it.last_sender === "me" ? "Mình" : it.last_sender === "them" ? "Khách" : "—";
      const needBadge = it.need_reply
        ? `<span style="margin-left:5px;padding:1px 6px;border-radius:999px;background:rgba(244,63,94,0.22);color:#fda4af;font-size:9.5px;font-weight:800;">🔥 Chờ rep</span>`
        : "";
      const firstDisp = formatLocalDateTime(it.first_message_time || it.contacted_at);
      const lastDisp = formatLocalDateTime(it.last_message_time);
      const scanDisp = formatLocalDateTime(it.scanned_at || it.updated_at);
      const datesArr = Array.isArray(it.message_dates) ? it.message_dates : [];
      const daysCnt = Math.max(Number(it.chat_days_count || 0), datesArr.length);
      const daysPreview = datesArr.slice(-4).map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`).join(", ");
      const timeLines = [];
      if (daysCnt > 0) timeLines.push(`🗓 ${daysCnt} ngày nhắn${daysPreview ? ` (${escapeHtml(daysPreview)})` : ""}`);
      if (firstDisp) timeLines.push(`📅 Bắt đầu: ${escapeHtml(firstDisp)}`);
      if (lastDisp && lastDisp !== firstDisp) timeLines.push(`🕒 Tin cuối: ${escapeHtml(lastDisp)}`);
      else if (!firstDisp && scanDisp) timeLines.push(`📝 Ghi nhận: ${escapeHtml(scanDisp)}`);
      const totalM = Number(it.total_msgs || ((it.my_msg_count || 0) + (it.their_msg_count || 0)));
      tdChat.innerHTML =
        `<div style="font-size:10.5px;color:#cbd5e1;font-weight:700;">Tổng ${totalM} tin (Mình ${it.my_msg_count || 0} · Khách ${it.their_msg_count || 0} · ${it.turn_count || 0} lượt)${needBadge}</div>` +
        `<div style="font-size:11px;color:#f1f5f9;margin-top:2px;line-height:1.35;"><b>${escapeHtml(who)}:</b> ${escapeHtml((it.last_message || "(chưa đọc được nội dung)").slice(0, 120))}</div>` +
        (timeLines.length ? `<div style="font-size:9.5px;color:#94a3b8;margin-top:3px;line-height:1.4;">${timeLines.join(" · ")}</div>` : "");

      // Col 4: Manual Live status & Xu vào live inputs
      const tdCoins = document.createElement("td");
      const liveSel = document.createElement("select");
      liveSel.className = "ct-rep-stage-sel";
      liveSel.style.cssText = "width:100%;font-size:10.5px;margin-bottom:4px;";
      const curLiveVal = Number(it.manual_entered_live ?? (it.entered_own_live ? 2 : it.entered_live ? 1 : 0));
      [
        { v: 0, lbl: "— Chưa vào live" },
        { v: 1, lbl: "👀 Đã vào live" },
        { v: 2, lbl: "🏠 Vào live nhà mình" }
      ].forEach((optObj) => {
        const opt = document.createElement("option");
        opt.value = String(optObj.v);
        opt.textContent = optObj.lbl;
        if (optObj.v === curLiveVal) opt.selected = true;
        liveSel.appendChild(opt);
      });
      liveSel.addEventListener("change", async () => {
        const nextLive = Number(liveSel.value) || 0;
        await sendRuntimeRpc({
          type: "INBOX_REPORT_UPDATE_ITEM",
          payload: { user_key: it.user_key, manual_entered_live: nextLive }
        });
        const refreshed = await sendRuntimeRpc({
          type: "INBOX_REPORT_GET",
          ownIdols: $repOwnIdols.value.trim()
        });
        if (refreshed?.ok) {
          reportData = { ...reportData, ...refreshed };
          renderInboxReportModal();
        }
        showToast("💾 Đã cập nhật trạng thái Vào Live!");
      });
      tdCoins.appendChild(liveSel);

      const coinRow = document.createElement("div");
      coinRow.style.cssText = "display:flex;align-items:center;gap:4px;";
      const coinLbl = document.createElement("span");
      coinLbl.style.cssText = "font-size:10px;color:#fbbf24;font-weight:800;white-space:nowrap;";
      coinLbl.textContent = "🪙 Xu:";
      const coinIn = document.createElement("input");
      coinIn.type = "number";
      coinIn.min = "0";
      coinIn.step = "1";
      coinIn.className = "ct-rep-input";
      coinIn.style.cssText = "width:84px;padding:3px 6px;font-size:11px;font-weight:700;color:#fbbf24;";
      coinIn.placeholder = "0";
      coinIn.value = String(Number(it.manual_coins ?? it.total_coins ?? 0));
      const commitCoins = async () => {
        const nextCoins = Math.max(0, Math.round(Number(coinIn.value) || 0));
        const prevCoins = Math.max(0, Number(it.manual_coins ?? it.total_coins ?? 0));
        if (nextCoins === prevCoins) return;
        await sendRuntimeRpc({
          type: "INBOX_REPORT_UPDATE_ITEM",
          payload: { user_key: it.user_key, manual_coins: nextCoins }
        });
        const refreshed = await sendRuntimeRpc({
          type: "INBOX_REPORT_GET",
          ownIdols: $repOwnIdols.value.trim()
        });
        if (refreshed?.ok) {
          reportData = { ...reportData, ...refreshed };
          renderInboxReportModal();
        }
        showToast(`🪙 Đã lưu ${nextCoins.toLocaleString("vi-VN")} xu vào live!`);
      };
      coinIn.addEventListener("blur", commitCoins);
      coinIn.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commitCoins();
        }
      });
      coinRow.appendChild(coinLbl);
      coinRow.appendChild(coinIn);
      if (Number(it.total_coins || 0) > 0) {
        const usdSpan = document.createElement("span");
        usdSpan.style.cssText = "font-size:9.5px;color:#94a3b8;white-space:nowrap;";
        usdSpan.textContent = `~$${Number(it.est_usd || 0).toFixed(2)}`;
        coinRow.appendChild(usdSpan);
      }
      tdCoins.appendChild(coinRow);

      // Col 5: Inline Note
      const tdNote = document.createElement("td");
      const noteIn = document.createElement("input");
      noteIn.className = "ct-rep-input";
      noteIn.style.width = "100%";
      noteIn.value = it.note || "";
      noteIn.placeholder = "Thêm ghi chú...";
      const commitNote = async () => {
        const val = noteIn.value.trim();
        if (val === String(it.note || "").trim()) return;
        it.note = val;
        await sendRuntimeRpc({
          type: "INBOX_REPORT_UPDATE_ITEM",
          payload: { user_key: it.user_key, note: val }
        });
        showToast("💾 Đã lưu ghi chú báo cáo!");
      };
      noteIn.addEventListener("blur", commitNote);
      noteIn.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commitNote();
        }
      });
      tdNote.appendChild(noteIn);

      tr.appendChild(tdUser);
      tr.appendChild(tdStage);
      tr.appendChild(tdChat);
      tr.appendChild(tdCoins);
      tr.appendChild(tdNote);
      tbody.appendChild(tr);
    }

    table.appendChild(tbody);
    $repBody.innerHTML = "";
    $repBody.appendChild(table);
  }

  async function openInboxReportModal() {
    if (!$reportModal) return;
    $reportModal.classList.add("open");
    const res = await sendRuntimeRpc({
      type: "INBOX_REPORT_GET",
      ownIdols: $repOwnIdols.value.trim()
    });
    if (res?.ok) {
      if (res.meta?.ownIdols && !$repOwnIdols.value.trim()) {
        $repOwnIdols.value = res.meta.ownIdols;
      }
      reportData = { ...res, studioConnected: Boolean(res.meta?.studioMatchedAt) };
    }
    renderInboxReportModal();
  }

  async function syncItemsToBackgroundAndStudio(items, silent = false) {
    const res = await sendRuntimeRpc({
      type: "INBOX_REPORT_SYNC",
      payload: {
        items,
        ownIdols: $repOwnIdols.value.trim(),
        syncCrm: true
      }
    });
    if (res?.ok) {
      reportData = res;
      renderInboxReportModal();
      if (!silent) {
        showToast(
          res.studioConnected
            ? `🟢 Đã ghép Xu & Live từ Studio (${res.total || 0} hội thoại)!`
            : `💾 Đã lưu ${res.total || 0} hội thoại cục bộ (mở tab TikTok Studio để ghép Xu)!`
        );
      }
    } else if (!silent) {
      showToast(`❌ ${res?.error || "Chưa đồng bộ được báo cáo."}`);
    }
    return res;
  }

  async function maybeScoreBondWithAi(snap) {
    if (!$repUseAi.checked) return snap;
    const totalMsgs = (snap.my_msg_count || 0) + (snap.their_msg_count || 0);
    if (totalMsgs < 4 || !snap._transcript) return snap;
    const aiRes = await sendRuntimeRpc({
      type: "INBOX_REPORT_SCORE_BOND",
      transcript: snap._transcript,
      username: snap.username || snap.nickname
    });
    if (aiRes?.ok) {
      snap.ai_bond_score = aiRes.score;
      snap.ai_reason = aiRes.reason || "";
    }
    return snap;
  }

  function setScanUiActive(active) {
    scanRunning = active;
    if ($repScanNoSeen) $repScanNoSeen.disabled = active;
    $repScanAll.disabled = active;
    $repScanOne.disabled = active;
    $repPause.style.display = active ? "inline-flex" : "none";
    $repStop.style.display = active ? "inline-flex" : "none";
    if (!active) {
      scanPaused = false;
      $repPause.textContent = "⏸ Tạm dừng";
    }
  }

  function detectRowUnreadInfo(row) {
    if (!row) return { isUnread: false, unreadCount: 0 };
    let unreadCount = 0;
    const explicitSelectors = [
      '[data-e2e*="unread"]',
      '[class*="Unread"]',
      '[class*="unread"]',
      '[class*="RedDot"]',
      '[aria-label*="unread" i]',
      '[aria-label*="chưa đọc" i]'
    ];
    for (const sel of explicitSelectors) {
      const els = row.querySelectorAll(sel);
      for (const el of els) {
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        const txt = String(el.textContent || "").trim();
        if (/^\d{1,3}\+?$/.test(txt)) {
          unreadCount = Math.max(unreadCount, parseInt(txt, 10) || 1);
        } else {
          unreadCount = Math.max(unreadCount, 1);
        }
      }
    }
    if (!unreadCount) {
      const rowRect = row.getBoundingClientRect();
      row.querySelectorAll("span, div, i").forEach((el) => {
        if (unreadCount > 0) return;
        const r = el.getBoundingClientRect();
        if (r.width < 5 || r.width > 26 || r.height < 5 || r.height > 26) return;
        if (r.left < rowRect.left + rowRect.width * 0.65) return;
        const txt = String(el.textContent || "").trim();
        if (txt && !/^\d{1,3}\+?$/.test(txt)) return;
        try {
          const st = getComputedStyle(el);
          const bg = st.backgroundColor || "";
          const mRgb = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          if (mRgb) {
            const red = Number(mRgb[1]);
            const green = Number(mRgb[2]);
            const blue = Number(mRgb[3]);
            const br = parseFloat(st.borderRadius || "0");
            const isPinkRed = red >= 210 && green <= 105 && blue <= 130 && (br >= 3 || (st.borderRadius || "").includes("%"));
            if (isPinkRed) {
              unreadCount = /^\d{1,3}\+?$/.test(txt) ? Math.max(1, parseInt(txt, 10) || 1) : 1;
            }
          }
        } catch {
          // ignore
        }
      });
    }
    return { isUnread: unreadCount > 0, unreadCount };
  }

  function detectRowSentByMeIndicator(row, preview) {
    const low = String(preview || "").toLowerCase();
    if (
      /^(bạn|mình|you)\s*:/i.test(preview || "") ||
      low.includes("bạn đã gửi") ||
      low.includes("you sent") ||
      low.includes("bạn đã chia sẻ") ||
      low.includes("you shared") ||
      low.includes("bạn đã trả lời") ||
      low.includes("you replied")
    ) {
      return true;
    }
    // Common outgoing cold-outreach greeting structure when TikTok strips "Bạn:"
    if (/^(?:hey|hi)\s+[^!.,\n]{1,35}!\s*(?:love|loved|really like|came across|saw your|glad to)/i.test(preview || "")) {
      return true;
    }
    // Explicit sent/read check icon inside row
    if (row?.querySelector?.('[data-e2e*="read-status"], [data-e2e*="sent"], [class*="ReadStatus"], [class*="CheckIcon"]')) {
      return true;
    }
    return false;
  }

  function parseLeftSidebarRowSnapshot(row) {
    if (!row) return null;
    const { isUnread, unreadCount } = detectRowUnreadInfo(row);
    const SIDEBAR_TIME_RE =
      /^(\d{1,2}:\d{2}(?:\s*(?:AM|PM))?|\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|\d{1,2}\s*(?:thg|tháng)\s*\d{1,2}|\d{1,2}\s*(?:m|min|mins|p|phút|h|hr|hrs|giờ|d|day|days|ngày)|Hôm nay|Hôm qua|Vừa xong|Today|Yesterday|Just now|Mon|Tue|Wed|Thu|Fri|Sat|Sun|T[2-7]|CN|Thứ\s*[2-7])$/i;

    const rawLines = String(row.innerText || "")
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);
    if (!rawLines.length) return null;

    let username = "";
    // Check links / attributes inside row for @username if available
    const linkEls = [row, ...row.querySelectorAll("a[href], [data-e2e], [data-username], [title]")];
    for (const el of linkEls) {
      const cand =
        el.getAttribute?.("data-username") ||
        el.getAttribute?.("href") ||
        el.getAttribute?.("title") ||
        "";
      const mH = String(cand).match(/@([A-Za-z0-9._]{2,40})/);
      if (mH) {
        username = mH[1].toLowerCase();
        break;
      }
    }

    const filteredLines = rawLines.filter((ln, idx) => {
      if (idx > 0 && isUnread && /^\d{1,2}\+?$/.test(ln)) return false;
      return true;
    });
    let nickname = (filteredLines[0] || rawLines[0] || "").slice(0, 80);
    if (!username && /^@[A-Za-z0-9._]{2,40}$/.test(nickname)) {
      username = nickname.slice(1).toLowerCase();
    }

    let timeStr = "";
    const msgParts = [];
    for (let i = 1; i < filteredLines.length; i++) {
      const ln = filteredLines[i];
      if (!timeStr && SIDEBAR_TIME_RE.test(ln)) {
        timeStr = ln;
      } else {
        msgParts.push(ln);
      }
    }
    const preview = msgParts.join(" · ").replace(/\s+/g, " ").trim().slice(0, 260);
    const now = new Date();
    const normT = timeStr ? normalizeChatDateTimeStr(timeStr, "", now) : { iso: "", ymd: "" };
    const nowIso = now.toISOString();
    const finalLast = normT.iso || nowIso;
    const msgDates = normT.ymd ? [normT.ymd] : [];

    let myCount = 0;
    let theirCount = 0;
    let lastSender = "";
    if (isUnread) {
      theirCount = Math.max(1, unreadCount);
      lastSender = "them";
    } else if (detectRowSentByMeIndicator(row, preview)) {
      myCount = 1;
      lastSender = "me";
    }

    const avatarUrl = row.querySelector?.("img[src]")?.getAttribute?.("src") || "";
    const userKey = username
      ? `tiktok:@${username}`
      : nickname
        ? `tiktok:nick:${nickname.toLowerCase().slice(0, 60)}`
        : "";
    if (!userKey) return null;

    return {
      user_key: userKey,
      platform: "tiktok",
      username,
      nickname: nickname || username,
      avatar_url: avatarUrl && avatarUrl.startsWith("http") ? avatarUrl : "",
      profile_url: username ? `https://www.tiktok.com/@${username}` : "",
      my_msg_count: myCount,
      their_msg_count: theirCount,
      turn_count: 0,
      last_sender: lastSender,
      last_message: preview,
      is_unread_verified: Boolean(isUnread),
      passive_sidebar_scan: true,
      first_message_time: normT.iso || "",
      last_message_time: finalLast,
      message_dates: msgDates,
      chat_days_count: msgDates.length,
      dm_locked: false,
      scanned_at: nowIso
    };
  }

  async function scanAllInboxConversations(opts = {}) {
    const noSeenOnly = Boolean(opts?.noSeenOnly);
    if (scanRunning) return;
    const firstList = findConversationListItems();
    if (!firstList.length) {
      showToast("⚠️ Hãy mở trang tiktok.com/messages (có danh sách chat bên trái) rồi bấm Quét!");
      return;
    }

    setScanUiActive(true);
    scanAbort = false;
    scanPaused = false;

    const scrollBox = findConversationListScrollBox(firstList);
    if (scrollBox) {
      scrollBox.scrollTop = 0;
      await sleepMs(400);
    }

    const scannedBatch = [];
    const seenKeys = new Set();
    const seenRowSigs = new Set();
    let idleScrollPasses = 0;
    const MAX_IDLE_PASSES = 6;
    const MAX_SCAN_TOTAL = 500;
    let totalCount = firstList.length;
    let skippedUnreadCount = 0;

    updateReportProgress(
      true,
      noSeenOnly
        ? "🛡 Đang quét KHÔNG SEEN (chỉ cuộn danh sách bên trái, không mở chat)..."
        : "Đang quét lần lượt từng đoạn chat (cuộn sâu toàn bộ danh sách)...",
      0,
      totalCount
    );

    try {
      while (!scanAbort && scannedBatch.length < MAX_SCAN_TOTAL) {
        const visibleRows = findConversationListItems();
        let foundNewInViewport = false;

        for (let i = 0; i < visibleRows.length && !scanAbort; i++) {
          while (scanPaused && !scanAbort) {
            updateReportProgress(true, "⏸ Đang tạm dừng...", seenRowSigs.size, Math.max(totalCount, seenRowSigs.size));
            await sleepMs(300);
          }
          if (scanAbort) break;

          const row = visibleRows[i];
          if (!document.contains(row)) continue;
          const { sig, fallbackNick } = getConversationRowSignature(row);
          if (!sig || seenRowSigs.has(sig)) continue;
          seenRowSigs.add(sig);
          foundNewInViewport = true;
          totalCount = Math.max(totalCount, seenRowSigs.size);

          const unreadInfo = detectRowUnreadInfo(row);
          const passiveModeForRow = noSeenOnly || ($repSkipUnread?.checked && unreadInfo.isUnread);
          if (!noSeenOnly && passiveModeForRow) {
            skippedUnreadCount++;
          }

          updateReportProgress(
            true,
            passiveModeForRow
              ? `🛡 Đọc lướt (0 seen) #${seenRowSigs.size}: ${fallbackNick || "..."}`
              : `Đang quét sâu #${seenRowSigs.size}: ${fallbackNick || "..."}`,
            seenRowSigs.size,
            totalCount
          );

          let snap = null;
          if (passiveModeForRow) {
            try {
              row.scrollIntoView({ block: "nearest" });
            } catch {
              // ignore
            }
            snap = parseLeftSidebarRowSnapshot(row);
          } else {
            const prevId = getActiveChatIdentity();
            const prevKey = `${prevId.platform}|${prevId.username}|${prevId.nickname}`.toLowerCase();

            try {
              row.scrollIntoView({ block: "nearest" });
              const clickTarget = row.querySelector?.('a, [role="link"], [role="button"]') || row;
              clickTarget.click();
            } catch {
              // ignore
            }

            // Smart wait until right-hand conversation actually swaps to the clicked contact
            const switched = await waitForChatSwitch(prevKey, 1600);
            if (!switched) {
              await sleepMs(450);
            }

            const rowLines = String(row.innerText || "")
              .split("\n")
              .map((s) => s.trim())
              .filter(Boolean);
            const rowPreviewText = rowLines.length >= 2 ? rowLines.slice(1).join(" · ").slice(0, 160) : "";

            snap = await parseConversationDeepSnapshot(fallbackNick, rowPreviewText);
          }

          if (!snap) continue;
          if (seenKeys.has(snap.user_key)) continue;
          seenKeys.add(snap.user_key);

          if (!passiveModeForRow) {
            await maybeScoreBondWithAi(snap);
          }
          const cleanSnap = { ...snap };
          delete cleanSnap._transcript;
          scannedBatch.push(cleanSnap);

          // Flush every 5 chats in no-seen mode or every 3 chats in deep scan mode
          const flushEvery = passiveModeForRow ? 8 : 3;
          if (scannedBatch.length % flushEvery === 0) {
            await syncItemsToBackgroundAndStudio(scannedBatch.slice(-flushEvery), true);
          }
        }

        if (scanAbort || !scrollBox) break;

        if (foundNewInViewport) {
          idleScrollPasses = 0;
        } else {
          idleScrollPasses++;
        }

        const prevScrollTop = scrollBox.scrollTop;
        const maxScrollTop = Math.max(0, scrollBox.scrollHeight - scrollBox.clientHeight);
        if (prevScrollTop >= maxScrollTop - 8) {
          // Hit bottom: wait a bit longer so TikTok lazy-loads the next batch of conversations
          scrollBox.scrollTop = scrollBox.scrollHeight;
          await sleepMs(1150);
        } else {
          const step = Math.max(240, Math.round(scrollBox.clientHeight * 0.72));
          scrollBox.scrollTop = Math.min(maxScrollTop, prevScrollTop + step);
          await sleepMs(750);
        }

        const afterMax = Math.max(0, scrollBox.scrollHeight - scrollBox.clientHeight);
        const atVeryBottom = scrollBox.scrollTop >= afterMax - 8 && afterMax === maxScrollTop;
        if (!foundNewInViewport && atVeryBottom && idleScrollPasses >= MAX_IDLE_PASSES) {
          break;
        }
        if (idleScrollPasses >= MAX_IDLE_PASSES + 2) {
          break;
        }
        updateReportProgress(
          true,
          `Đang cuộn tải thêm hội thoại (đã quét ${scannedBatch.length} cuộc)...`,
          scannedBatch.length,
          Math.max(totalCount, scannedBatch.length + (atVeryBottom ? 0 : 1))
        );
      }

      if (scannedBatch.length) {
        const res = await syncItemsToBackgroundAndStudio(scannedBatch, true);
        const noSeenNote = noSeenOnly
          ? " · Không seen!"
          : skippedUnreadCount > 0
            ? ` · Né ${skippedUnreadCount} tin chưa đọc!`
            : "";
        updateReportProgress(
          true,
          scanAbort
            ? `⏹ Đã dừng — đã lưu ${scannedBatch.length} cuộc trò chuyện${noSeenNote}`
            : `✅ Hoàn tất ${scannedBatch.length} cuộc trò chuyện${noSeenNote}${res?.studioConnected ? " (đã ghép Xu Studio!)" : ""}`,
          scannedBatch.length,
          scannedBatch.length
        );
        showToast(
          scanAbort
            ? `⏹ Đã dừng — đã lưu ${scannedBatch.length} hội thoại!`
            : `✅ Quét xong ${scannedBatch.length} hội thoại${noSeenNote}!`
        );
      } else {
        updateReportProgress(false);
        showToast("⚠️ Chưa đọc được hội thoại nào — thử bấm vào từng chat và dùng ô 🏷️ Ghi nhận kênh này nhé!");
      }
    } finally {
      setScanUiActive(false);
    }
  }

  const PLAIN_STAGE_LABELS = {
    sent_no_reply: "Đã nhắn - Chưa rep",
    replied_waiting: "Đã rep - Chờ phản hồi",
    need_reply: "Khách nhắn - Cần rep",
    chatting: "Đang nói chuyện",
    close_bond: "Đang thân thiết",
    dm_locked: "Khóa DM",
    new_unclassified: "Chưa rõ"
  };

  function crc32Bytes(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc ^= bytes[i];
      for (let j = 0; j < 8; j++) {
        crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
      }
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function buildZipStoreBlob(files) {
    const enc = new TextEncoder();
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    const writeU16 = (arr, pos, v) => { arr[pos] = v & 0xff; arr[pos + 1] = (v >>> 8) & 0xff; };
    const writeU32 = (arr, pos, v) => {
      arr[pos] = v & 0xff; arr[pos + 1] = (v >>> 8) & 0xff;
      arr[pos + 2] = (v >>> 16) & 0xff; arr[pos + 3] = (v >>> 24) & 0xff;
    };

    for (const file of files) {
      const nameBytes = enc.encode(file.name);
      const dataBytes = typeof file.content === "string" ? enc.encode(file.content) : file.content;
      const crc = crc32Bytes(dataBytes);

      const lh = new Uint8Array(30 + nameBytes.length);
      writeU32(lh, 0, 0x04034b50);
      writeU16(lh, 4, 20);
      writeU16(lh, 6, 0x0800);
      writeU16(lh, 8, 0);
      writeU16(lh, 10, 0);
      writeU16(lh, 12, 0x5421);
      writeU32(lh, 14, crc);
      writeU32(lh, 18, dataBytes.length);
      writeU32(lh, 22, dataBytes.length);
      writeU16(lh, 26, nameBytes.length);
      writeU16(lh, 28, 0);
      lh.set(nameBytes, 30);
      localParts.push(lh, dataBytes);

      const ch = new Uint8Array(46 + nameBytes.length);
      writeU32(ch, 0, 0x02014b50);
      writeU16(ch, 4, 20);
      writeU16(ch, 6, 20);
      writeU16(ch, 8, 0x0800);
      writeU16(ch, 10, 0);
      writeU16(ch, 12, 0);
      writeU16(ch, 14, 0x5421);
      writeU32(ch, 16, crc);
      writeU32(ch, 20, dataBytes.length);
      writeU32(ch, 24, dataBytes.length);
      writeU16(ch, 28, nameBytes.length);
      writeU16(ch, 30, 0);
      writeU16(ch, 32, 0);
      writeU16(ch, 34, 0);
      writeU16(ch, 36, 0);
      writeU32(ch, 38, 0);
      writeU32(ch, 42, offset);
      ch.set(nameBytes, 46);
      centralParts.push(ch);

      offset += lh.length + dataBytes.length;
    }

    const centralLen = centralParts.reduce((a, b) => a + b.length, 0);
    const eocd = new Uint8Array(22);
    writeU32(eocd, 0, 0x06054b50);
    writeU16(eocd, 4, 0);
    writeU16(eocd, 6, 0);
    writeU16(eocd, 8, files.length);
    writeU16(eocd, 10, files.length);
    writeU32(eocd, 12, centralLen);
    writeU32(eocd, 16, offset);
    writeU16(eocd, 20, 0);

    return new Blob([...localParts, ...centralParts, eocd], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    });
  }

  function xmlEsc(v) {
    return String(v ?? "")
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function colIdxToLetter(idx) {
    let n = idx + 1;
    let out = "";
    while (n > 0) {
      const rem = (n - 1) % 26;
      out = String.fromCharCode(65 + rem) + out;
      n = Math.floor((n - 1) / 26);
    }
    return out;
  }

  function buildSheetXml(rows, colWidths, opts = {}) {
    const freezeHeader = Boolean(opts.freezeHeader);
    const hideGrid = Boolean(opts.hideGrid);
    const merges = Array.isArray(opts.merges) ? opts.merges : [];
    const rowHeights = opts.rowHeights || {};
    const autoFilterRef = opts.autoFilterRef || "";

    const colsXml = colWidths
      .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
      .join("");
    const rowsXml = rows
      .map((row, rIdx) => {
        const rNum = rIdx + 1;
        const h = rowHeights[rNum];
        const htAttr = h ? ` ht="${h}" customHeight="1"` : "";
        const cells = row
          .map((cellObj, cIdx) => {
            const ref = `${colIdxToLetter(cIdx)}${rNum}`;
            const val = cellObj && typeof cellObj === "object" ? cellObj.v : cellObj;
            const styleId = cellObj && typeof cellObj === "object" && cellObj.s !== undefined ? cellObj.s : 0;
            const formula = cellObj && typeof cellObj === "object" ? cellObj.f : "";
            const sAttr = styleId ? ` s="${styleId}"` : "";
            if (formula) {
              return `<c r="${ref}"${sAttr}><f>${xmlEsc(formula)}</f></c>`;
            }
            if (typeof val === "number" && Number.isFinite(val)) {
              return `<c r="${ref}"${sAttr}><v>${val}</v></c>`;
            }
            const strVal = String(val ?? "");
            if (!strVal) return `<c r="${ref}"${sAttr}/>`;
            return `<c r="${ref}" t="inlineStr"${sAttr}><is><t xml:space="preserve">${xmlEsc(strVal)}</t></is></c>`;
          })
          .join("");
        return `<row r="${rNum}"${htAttr}>${cells}</row>`;
      })
      .join("");

    const gridAttr = hideGrid ? ` showGridLines="0"` : "";
    const viewXml = freezeHeader
      ? `<sheetViews><sheetView workbookViewId="0"${gridAttr}><pane xSplit="3" ySplit="1" topLeftCell="D2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView workbookViewId="0"${gridAttr}/></sheetViews>`;
    const mergeXml = merges.length
      ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
      : "";
    const filterXml = autoFilterRef ? `<autoFilter ref="${autoFilterRef}"/>` : "";
    return (
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      viewXml +
      `<cols>${colsXml}</cols>` +
      `<sheetData>${rowsXml}</sheetData>` +
      mergeXml +
      filterXml +
      `</worksheet>`
    );
  }

  function cleanDisplayText(raw) {
    return String(raw || "")
      .replace(/[\uFFFD\u200B-\u200D\uFEFF]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function sanitizePollutedNicknames(items) {
    const nickToUsers = new Map();
    for (const it of items || []) {
      const n = String(it?.nickname || "").trim().toLowerCase();
      const u = String(it?.username || "").trim().toLowerCase();
      if (!n || !u) continue;
      if (!nickToUsers.has(n)) nickToUsers.set(n, new Set());
      nickToUsers.get(n).add(u);
    }
    const polluted = new Set();
    for (const [n, uSet] of nickToUsers.entries()) {
      if (uSet.size >= 4) polluted.add(n);
    }
    if (!polluted.size) return items;
    return (items || []).map((it) => {
      const nRaw = String(it?.nickname || "").trim();
      const nLow = nRaw.toLowerCase();
      const u = String(it?.username || "").trim().toLowerCase();
      if (nLow && polluted.has(nLow)) {
        const tokens = nLow.replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter((t) => t.length >= 3);
        const matchesUser = u && tokens.some((t) => u.includes(t));
        if (!matchesUser) {
          return { ...it, nickname: "" };
        }
      }
      return it;
    });
  }

  function makeAsciiBar(pct, width = 10) {
    const filled = Math.max(0, Math.min(width, Math.round((pct / 100) * width)));
    return "█".repeat(filled) + "░".repeat(width - filled);
  }

  function exportInboxReportXlsx() {
    const rawItems = Array.isArray(reportData?.items) ? reportData.items : [];
    const items = sanitizePollutedNicknames(rawItems);
    if (!items.length) {
      showToast("⚠️ Chưa có dữ liệu báo cáo để xuất Excel.");
      return;
    }
    const sum = reportData?.summary || {};
    const stageStyleMap = {
      sent_no_reply: 4,
      replied_waiting: 5,
      need_reply: 6,
      chatting: 7,
      close_bond: 8,
      dm_locked: 9,
      new_unclassified: 12
    };
    const totalScanned = Number(sum.total_scanned || items.length);
    const totalMessaged = Number(sum.total_messaged || items.filter((x) => Number(x.my_msg_count || 0) > 0).length);
    const sc = sum.stage_counts || {};
    const sCoins = sum.stage_coins || {};
    const repliedCnt = (sc.replied_waiting || 0) + (sc.need_reply || 0) + (sc.chatting || 0) + (sc.close_bond || 0);
    const replyRate = totalMessaged > 0 ? Math.round((repliedCnt * 1000) / totalMessaged) / 10 : 0;
    const closeCnt = sc.close_bond || 0;
    const closeRate = totalMessaged > 0 ? Math.round((closeCnt * 1000) / totalMessaged) / 10 : 0;
    const denom = Math.max(1, totalScanned);

    // ===== SHEET 1: TỔNG QUAN (Executive Dashboard) =====
    const nowStr = formatLocalDateTime(new Date().toISOString());
    const sumRows = [
      [{ v: "BÁO CÁO TỔNG QUAN CHĂM SÓC KHÁCH & DOANH THU XU", s: 13 }, { v: "", s: 13 }, { v: "", s: 13 }, { v: "", s: 13 }, { v: "", s: 13 }, { v: "", s: 13 }, { v: "", s: 13 }, { v: "", s: 13 }],
      [{ v: `Xuất lúc: ${nowStr}   |   Tổng cộng: ${totalScanned} tin nhắn`, s: 14 }, { v: "", s: 14 }, { v: "", s: 14 }, { v: "", s: 14 }, { v: "", s: 14 }, { v: "", s: 14 }, { v: "", s: 14 }, { v: "", s: 14 }],
      [],
      // KPI Row 1 (4 cards)
      [{ v: "TIN NHẮN / ĐÃ NHẮN", s: 15 }, { v: "", s: 15 }, { v: "TỶ LỆ KHÁCH PHẢN HỒI", s: 15 }, { v: "", s: 15 }, { v: "ĐANG THÂN THIẾT", s: 15 }, { v: "", s: 15 }, { v: "KHÁCH CHỜ REP NGAY", s: 15 }, { v: "", s: 15 }],
      [{ v: `${totalMessaged} / ${totalScanned}`, s: 16 }, { v: "", s: 16 }, { v: `${replyRate}%`, s: 17 }, { v: "", s: 17 }, { v: `${closeCnt} (${closeRate}%)`, s: 18 }, { v: "", s: 18 }, { v: Number(sum.need_reply_total || 0), s: 19 }, { v: "", s: 19 }],
      [{ v: `Khóa DM: ${sc.dm_locked || 0}`, s: 14 }, { v: "", s: 14 }, { v: `${repliedCnt} khách đã rep`, s: 14 }, { v: "", s: 14 }, { v: "Mối quan hệ ấm / VIP", s: 14 }, { v: "", s: 14 }, { v: "Ưu tiên trả lời sớm", s: 14 }, { v: "", s: 14 }],
      [],
      // KPI Row 2 (4 cards)
      [{ v: "KHÁCH ĐÃ VÀO LIVE", s: 15 }, { v: "", s: 15 }, { v: "USER TẶNG XU VÀO LIVE", s: 15 }, { v: "", s: 15 }, { v: "TỔNG XU VÀO LIVE", s: 15 }, { v: "", s: 15 }, { v: "XU TỰ NHẬP", s: 15 }, { v: "", s: 15 }],
      [{ v: Number(sum.entered_live_count || 0), s: 17 }, { v: "", s: 17 }, { v: Number(sum.gifted_count || 0), s: 16 }, { v: "", s: 16 }, { v: Number(sum.total_coins || 0), s: 20 }, { v: "", s: 20 }, { v: Number(sum.total_coins_after_contact || 0), s: 18 }, { v: "", s: 18 }],
      [{ v: `Nhà mình: ${sum.entered_own_live_count || 0}`, s: 14 }, { v: "", s: 14 }, { v: "Theo dữ liệu tự nhập", s: 14 }, { v: "", s: 14 }, { v: `~$${Number(sum.total_est_usd || 0).toFixed(2)}`, s: 14 }, { v: "", s: 14 }, { v: "Tổng hợp từ user tặng", s: 14 }, { v: "", s: 14 }],
      [],
      [{ v: "PHÂN BỔ THEO TRẠNG THÁI CHĂM SÓC", s: 2 }],
      [
        { v: "Trạng thái", s: 1 },
        { v: "Số khách", s: 1 },
        { v: "Tỷ trọng", s: 1 },
        { v: "Tiến độ", s: 1 },
        { v: "Tổng xu", s: 1 },
        { v: "Ước tính ($)", s: 1 }
      ]
    ];
    for (const [skey, slbl] of Object.entries(PLAIN_STAGE_LABELS)) {
      const cnt = Number(sc[skey] || 0);
      const coins = Number(sCoins[skey] || 0);
      const pct = Math.round((cnt * 1000) / denom) / 10;
      sumRows.push([
        { v: slbl, s: stageStyleMap[skey] || 0 },
        { v: cnt, s: 21 },
        { v: pct / 100, s: 22 },
        { v: makeAsciiBar(pct), s: 23 },
        { v: coins, s: 10 },
        { v: Math.round(coins * 0.005 * 100) / 100, s: 11 }
      ]);
    }
    const endStageRow = 13 + Object.keys(PLAIN_STAGE_LABELS).length;
    sumRows.push([
      { v: "TỔNG CỘNG", s: 24 },
      { f: `SUM(B14:B${endStageRow})`, s: 24 },
      { f: `SUM(C14:C${endStageRow})`, s: 22 },
      { v: "", s: 24 },
      { f: `SUM(E14:E${endStageRow})`, s: 24 },
      { f: `SUM(F14:F${endStageRow})`, s: 11 }
    ]);
    sumRows.push([]);
    const tierHeaderRowNum = sumRows.length + 1;
    sumRows.push([{ v: "PHÂN LOẠI USER CỨNG & THÂN THIẾT / NHẮN NHIỀU", s: 2 }]);
    sumRows.push([
      { v: "Hạng khách", s: 1 },
      { v: "Số khách", s: 1 },
      { v: "Tỷ trọng", s: 1 },
      { v: "Tiến độ", s: 1 },
      { v: "Tổng xu", s: 1 },
      { v: "Ước tính ($)", s: 1 }
    ]);
    const TIER_EXPORT_META = [
      { key: "khach_cung", label: "User Cứng / Ruột", s: 6 },
      { key: "than_thiet", label: "Thân thiết / Nhắn nhiều", s: 8 },
      { key: "tiem_nang", label: "Đang lên / Ấm", s: 5 },
      { key: "lanh_im", label: "Lạnh / Ít rep", s: 9 }
    ];
    const tcMap = sum.tier_counts || {};
    const tCoinsMap = sum.tier_coins || {};
    for (const tm of TIER_EXPORT_META) {
      const cnt = Number(tcMap[tm.key] ?? items.filter((x) => (x.customer_tier || "lanh_im") === tm.key).length);
      const coins = Number(tCoinsMap[tm.key] ?? items.filter((x) => (x.customer_tier || "lanh_im") === tm.key).reduce((a, x) => a + Number(x.total_coins || 0), 0));
      const pct = Math.round((cnt * 1000) / denom) / 10;
      sumRows.push([
        { v: tm.label, s: tm.s },
        { v: cnt, s: 21 },
        { v: pct / 100, s: 22 },
        { v: makeAsciiBar(pct), s: 23 },
        { v: coins, s: 10 },
        { v: Math.round(coins * 0.005 * 100) / 100, s: 11 }
      ]);
    }
    sumRows.push([]);
    const top10HeaderRowNum = sumRows.length + 1;
    sumRows.push([{ v: "TOP 10 KHÁCH CỨNG / ĐẬP XU & TƯƠNG TÁC CAO NHẤT", s: 2 }]);
    sumRows.push([
      { v: "#", s: 1 },
      { v: "Username", s: 1 },
      { v: "Hạng khách", s: 1 },
      { v: "Trạng thái", s: 1 },
      { v: "Tổng tin / Ngày nhắn", s: 1 },
      { v: "Tổng xu", s: 1 },
      { v: "Vào live", s: 1 },
      { v: "Ghi chú / Quà", s: 1 }
    ]);
    const top10 = [...items]
      .sort((a, b) => (Number(b.total_coins) || 0) - (Number(a.total_coins) || 0) || (Number(b.hardness_score) || 0) - (Number(a.hardness_score) || 0) || (Number(b.turn_count) || 0) - (Number(a.turn_count) || 0))
      .slice(0, 10);
    top10.forEach((it, i) => {
      const skey = String(it.stage || "new_unclassified");
      const totM = Number(it.total_msgs || ((it.my_msg_count || 0) + (it.their_msg_count || 0)));
      const daysC = Number(it.chat_days_count || (Array.isArray(it.message_dates) ? it.message_dates.length : 0));
      sumRows.push([
        { v: i + 1, s: 21 },
        { v: it.username ? `@${it.username}` : cleanDisplayText(it.nickname || "—"), s: 3 },
        { v: cleanDisplayText(it.customer_tier_label || "Chưa rõ"), s: it.customer_tier === "khach_cung" ? 6 : it.customer_tier === "than_thiet" ? 8 : 0 },
        { v: PLAIN_STAGE_LABELS[skey] || skey, s: stageStyleMap[skey] || 0 },
        { v: `${totM} tin · ${daysC} ngày`, s: 21 },
        { v: Number(it.total_coins || 0), s: 10 },
        { v: it.entered_own_live ? "Nhà mình" : it.entered_live ? "Có" : "—", s: 21 },
        { v: cleanDisplayText(it.gifts_summary || it.note || ""), s: 0 }
      ]);
    });

    const sumMerges = [
      "A1:H1", "A2:H2",
      "A4:B4", "C4:D4", "E4:F4", "G4:H4",
      "A5:B5", "C5:D5", "E5:F5", "G5:H5",
      "A6:B6", "C6:D6", "E6:F6", "G6:H6",
      "A8:B8", "C8:D8", "E8:F8", "G8:H8",
      "A9:B9", "C9:D9", "E9:F9", "G9:H9",
      "A10:B10", "C10:D10", "E10:F10", "G10:H10",
      "A12:F12", `A${tierHeaderRowNum}:F${tierHeaderRowNum}`, `A${top10HeaderRowNum}:H${top10HeaderRowNum}`
    ];
    const sumRowHeights = {
      1: 36, 2: 20, 3: 10, 4: 18, 5: 28, 6: 16, 7: 8, 8: 18, 9: 28, 10: 16, 11: 12, 12: 24, 13: 24,
      [endStageRow + 1]: 22,
      [tierHeaderRowNum]: 24,
      [tierHeaderRowNum + 1]: 24,
      [top10HeaderRowNum]: 24,
      [top10HeaderRowNum + 1]: 24
    };

    // ===== Shared Detail Sheet Builder =====
    const detailHeaders = [
      "#", "Hạng khách", "Điểm cứng", "Trạng thái", "Username", "Tên hiển thị", "Cấp", "Nước",
      "Tổng tin", "Mình", "Khách", "Lượt", "Số ngày nhắn", "Các ngày nhắn",
      "Cuối", "Tin nhắn cuối",
      "Bắt đầu nhắn", "Tin cuối lúc", "Ghi nhận lúc", "Cần rep",
      "Đã vào live", "Nhà mình", "Xu vào live", "Ước tính ($)", "Xu sau nhắn",
      "Quà chính", "Chi tiết quà", "Phòng Idol", "AI", "Lý do AI",
      "Ghi chú", "Link TikTok"
    ];
    const detailWidths = [5.5, 21, 9, 20, 19, 18, 6.5, 7, 8, 7, 7, 7, 11, 22, 8, 34, 18, 17, 17, 9, 9, 10, 12, 12, 12, 18, 26, 20, 7, 22, 26, 30];

    const makeDetailRows = (list) => {
      const rows = [detailHeaders.map((h) => ({ v: h, s: 1 }))];
      list.forEach((it, idx) => {
        const skey = String(it.stage || "new_unclassified");
        const lastWho = it.last_sender === "me" ? "Mình" : it.last_sender === "them" ? "Khách" : "";
        const totM = Number(it.total_msgs || ((it.my_msg_count || 0) + (it.their_msg_count || 0)));
        const msgDatesArr = Array.isArray(it.message_dates) ? it.message_dates : [];
        const daysCnt = Math.max(Number(it.chat_days_count || 0), msgDatesArr.length);
        const daysStr = msgDatesArr.map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`).join(", ");
        const tierStyle = it.customer_tier === "khach_cung" ? 6 : it.customer_tier === "than_thiet" ? 8 : it.customer_tier === "tiem_nang" ? 5 : 9;
        rows.push([
          { v: idx + 1, s: 21 },
          { v: cleanDisplayText(it.customer_tier_label || "Lạnh / Ít rep"), s: tierStyle },
          { v: Number(it.hardness_score || 0), s: 21 },
          { v: PLAIN_STAGE_LABELS[skey] || skey, s: stageStyleMap[skey] || 0 },
          it.username ? `@${it.username}` : "",
          cleanDisplayText(it.nickname || ""),
          it.gifter_level ?? "",
          it.detected_country || "",
          { v: totM, s: 21 },
          { v: Number(it.my_msg_count || 0), s: 21 },
          { v: Number(it.their_msg_count || 0), s: 21 },
          { v: Number(it.turn_count || 0), s: 21 },
          { v: daysCnt, s: 21 },
          daysStr,
          { v: lastWho, s: 21 },
          it.last_message || "",
          formatLocalDateTime(it.first_message_time || it.contacted_at || ""),
          formatLocalDateTime(it.last_message_time || ""),
          formatLocalDateTime(it.scanned_at || it.updated_at || ""),
          { v: it.need_reply ? "Có" : "Không", s: it.need_reply ? 6 : 21 },
          { v: it.entered_live ? "Có" : "Không", s: 21 },
          { v: it.entered_own_live ? "Có" : "Không", s: it.entered_own_live ? 8 : 21 },
          { v: Number(it.total_coins || 0), s: 10 },
          { v: Number(it.est_usd || 0), s: 11 },
          { v: Number(it.coins_after_contact || 0), s: 10 },
          it.biggest_gift || "",
          it.gifts_summary || "",
          it.idols || "",
          it.ai_bond_score ?? "",
          it.ai_reason || "",
          it.note || "",
          it.profile_url || ""
        ]);
      });
      return rows;
    };

    const actionItems = items
      .filter((it) => it.need_reply || it.stage === "need_reply" || it.stage === "close_bond" || Number(it.total_coins || 0) > 0)
      .sort((a, b) => (b.need_reply ? 1 : 0) - (a.need_reply ? 1 : 0) || (Number(b.total_coins) || 0) - (Number(a.total_coins) || 0));

    const detailRows = makeDetailRows(items);
    const actionRows = makeDetailRows(actionItems);
    const detailRowHeights = { 1: 28 };
    const actionRowHeights = { 1: 28 };

    const stylesXml =
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
      `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
      `<numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0"/><numFmt numFmtId="165" formatCode="$#,##0.00"/><numFmt numFmtId="166" formatCode="0.0%"/></numFmts>` +
      `<fonts count="11">` +
      `<font><sz val="10"/><name val="Segoe UI"/><color rgb="FF1E293B"/></font>` +
      `<font><b/><sz val="10"/><name val="Segoe UI"/><color rgb="FFFFFFFF"/></font>` +
      `<font><b/><sz val="11"/><name val="Segoe UI"/><color rgb="FF0F172A"/></font>` +
      `<font><b/><sz val="10"/><name val="Segoe UI"/><color rgb="FF0F172A"/></font>` +
      `<font><b/><sz val="16"/><name val="Segoe UI"/><color rgb="FFFFFFFF"/></font>` +
      `<font><sz val="9"/><name val="Segoe UI"/><color rgb="FF64748B"/></font>` +
      `<font><b/><sz val="8.5"/><name val="Segoe UI"/><color rgb="FF475569"/></font>` +
      `<font><b/><sz val="15"/><name val="Segoe UI"/><color rgb="FF0F172A"/></font>` +
      `<font><b/><sz val="15"/><name val="Segoe UI"/><color rgb="FF0369A1"/></font>` +
      `<font><b/><sz val="15"/><name val="Segoe UI"/><color rgb="FF15803D"/></font>` +
      `<font><b/><sz val="15"/><name val="Segoe UI"/><color rgb="FFBE123C"/></font>` +
      `</fonts>` +
      `<fills count="12">` +
      `<fill><patternFill patternType="none"/></fill>` +
      `<fill><patternFill patternType="gray125"/></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFE0F2FE"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFFFE4E6"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFEDE9FE"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFDCFCE7"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>` +
      `<fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>` +
      `</fills>` +
      `<borders count="3">` +
      `<border><left/><right/><top/><bottom/><diagonal/></border>` +
      `<border><left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right><top style="thin"><color rgb="FFE2E8F0"/></top><bottom style="thin"><color rgb="FFE2E8F0"/></bottom><diagonal/></border>` +
      `<border><left style="thin"><color rgb="FFE2E8F0"/></left><right style="thin"><color rgb="FFE2E8F0"/></right><top style="medium"><color rgb="FF0EA5E9"/></top><bottom style="thin"><color rgb="FFE2E8F0"/></bottom><diagonal/></border>` +
      `</borders>` +
      `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
      `<cellXfs count="25">` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyAlignment="1" applyBorder="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="1" fillId="2" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>` +
      `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="3" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="3" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="3" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="3" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="3" fillId="8" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="164" fontId="3" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>` +
      `<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="5" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="4" fillId="9" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="left" vertical="center" indent="1"/></xf>` +
      `<xf numFmtId="0" fontId="5" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="6" fillId="11" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="bottom"/></xf>` +
      `<xf numFmtId="0" fontId="7" fillId="11" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="8" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="9" fillId="7" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="10" fillId="5" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
      `<xf numFmtId="164" fontId="7" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
      `<xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
      `<xf numFmtId="0" fontId="5" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
      `<xf numFmtId="164" fontId="3" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>` +
      `</cellXfs>` +
      `</styleSheet>`;

    const files = [
      {
        name: "[Content_Types].xml",
        content:
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
          `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
          `<Default Extension="xml" ContentType="application/xml"/>` +
          `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
          `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
          `<Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
          `<Override PartName="/xl/worksheets/sheet3.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
          `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
          `</Types>`
      },
      {
        name: "_rels/.rels",
        content:
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
          `</Relationships>`
      },
      {
        name: "xl/workbook.xml",
        content:
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
          `<sheets>` +
          `<sheet name="Tổng quan" sheetId="1" r:id="rId1"/>` +
          `<sheet name="Cần chăm ngay" sheetId="2" r:id="rId2"/>` +
          `<sheet name="Chi tiết" sheetId="3" r:id="rId3"/>` +
          `</sheets>` +
          `</workbook>`
      },
      {
        name: "xl/_rels/workbook.xml.rels",
        content:
          `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
          `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
          `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
          `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>` +
          `<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet3.xml"/>` +
          `<Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
          `</Relationships>`
      },
      { name: "xl/styles.xml", content: stylesXml },
      {
        name: "xl/worksheets/sheet1.xml",
        content: buildSheetXml(sumRows, [24, 18, 19, 16, 15, 15, 14, 24], {
          hideGrid: true,
          merges: sumMerges,
          rowHeights: sumRowHeights
        })
      },
      {
        name: "xl/worksheets/sheet2.xml",
        content: buildSheetXml(actionRows, detailWidths, {
          freezeHeader: true,
          rowHeights: actionRowHeights,
          autoFilterRef: `A1:AF${Math.max(1, actionRows.length)}`
        })
      },
      {
        name: "xl/worksheets/sheet3.xml",
        content: buildSheetXml(detailRows, detailWidths, {
          freezeHeader: true,
          rowHeights: detailRowHeights,
          autoFilterRef: `A1:AF${Math.max(1, detailRows.length)}`
        })
      }
    ];

    const blob = buildZipStoreBlob(files);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "h");
    a.href = url;
    a.download = `Bao_cao_inbox_${stamp}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`📊 Đã xuất Excel 3 sheet Tổng quan xịn (${items.length} hội thoại)!`);
  }

  function exportInboxReportCsv() {
    const rawItems = Array.isArray(reportData?.items) ? reportData.items : [];
    const items = sanitizePollutedNicknames(rawItems);
    if (!items.length) {
      showToast("⚠️ Chưa có dữ liệu báo cáo để xuất CSV.");
      return;
    }
    const headers = [
      "STT", "Hạng khách", "Điểm cứng", "Trạng thái", "Username", "Tên hiển thị", "Cấp độ", "Quốc gia",
      "Tổng tin", "Tin mình", "Tin khách", "Số lượt chat", "Số ngày nhắn", "Các ngày nhắn",
      "Người nhắn cuối", "Tin nhắn cuối",
      "Ngày giờ bắt đầu nhắn", "Ngày giờ tin cuối", "Ngày giờ ghi nhận",
      "Cần rep", "Đã vào live", "Đã vào live nhà mình", "Xu vào live", "Ước tính ($)",
      "Xu sau khi nhắn", "Quà lớn nhất", "Chi tiết quà", "Các phòng Idol",
      "Điểm AI thân thiết", "Lý do AI", "Ghi chú", "Link TikTok"
    ];
    const esc = (v) => `"${String(v ?? "").replaceAll('"', '""').replace(/\r?\n/g, " ")}"`;
    const lines = [headers.map(esc).join(",")];
    items.forEach((it, idx) => {
      const totM = Number(it.total_msgs || ((it.my_msg_count || 0) + (it.their_msg_count || 0)));
      const msgDatesArr = Array.isArray(it.message_dates) ? it.message_dates : [];
      const daysCnt = Math.max(Number(it.chat_days_count || 0), msgDatesArr.length);
      const daysStr = msgDatesArr.map((d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`).join(", ");
      lines.push(
        [
          idx + 1,
          cleanDisplayText(it.customer_tier_label || "Lạnh / Ít rep"),
          it.hardness_score ?? 0,
          PLAIN_STAGE_LABELS[it.stage] || it.stage,
          it.username ? `@${it.username}` : "",
          it.nickname || "",
          it.gifter_level ?? "",
          it.detected_country || "",
          totM,
          it.my_msg_count || 0,
          it.their_msg_count || 0,
          it.turn_count || 0,
          daysCnt,
          daysStr,
          it.last_sender === "me" ? "Mình" : it.last_sender === "them" ? "Khách" : "",
          it.last_message || "",
          formatLocalDateTime(it.first_message_time || it.contacted_at || ""),
          formatLocalDateTime(it.last_message_time || ""),
          formatLocalDateTime(it.scanned_at || it.updated_at || ""),
          it.need_reply ? "Có" : "Không",
          it.entered_live ? "Có" : "Không",
          it.entered_own_live ? "Có" : "Không",
          it.total_coins || 0,
          it.est_usd || 0,
          it.coins_after_contact || 0,
          it.biggest_gift || "",
          it.gifts_summary || "",
          it.idols || "",
          it.ai_bond_score ?? "",
          it.ai_reason || "",
          it.note || "",
          it.profile_url || ""
        ]
          .map(esc)
          .join(",")
      );
    });
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 16).replace("T", "_").replace(":", "h");
    a.href = url;
    a.download = `Bao_cao_inbox_${stamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`📥 Đã xuất CSV (${items.length} hội thoại)!`);
  }

  $btnOpenReport?.addEventListener("click", (e) => {
    e.stopPropagation();
    openInboxReportModal();
  });
  $repClose?.addEventListener("click", () => $reportModal.classList.remove("open"));
  $reportModal?.addEventListener("click", (e) => {
    if (e.target === $reportModal) $reportModal.classList.remove("open");
  });
  $repScanNoSeen?.addEventListener("click", () => scanAllInboxConversations({ noSeenOnly: true }));
  $repScanAll?.addEventListener("click", () => scanAllInboxConversations({ noSeenOnly: false }));
  $repScanOne?.addEventListener("click", async () => {
    $repScanOne.disabled = true;
    const prev = $repScanOne.textContent;
    $repScanOne.textContent = "⏳ Đang quét sâu...";
    const snap = await parseConversationDeepSnapshot();
    if (!snap) {
      $repScanOne.disabled = false;
      $repScanOne.textContent = prev;
      showToast("⚠️ Chưa nhận diện được hội thoại đang mở.");
      return;
    }
    await maybeScoreBondWithAi(snap);
    delete snap._transcript;
    await syncItemsToBackgroundAndStudio([snap], false);
    $repScanOne.disabled = false;
    $repScanOne.textContent = prev;
  });
  $repPause?.addEventListener("click", () => {
    scanPaused = !scanPaused;
    $repPause.textContent = scanPaused ? "▶ Tiếp tục" : "⏸ Tạm dừng";
  });
  $repStop?.addEventListener("click", () => {
    scanAbort = true;
  });
  $repSyncStudio?.addEventListener("click", () => syncItemsToBackgroundAndStudio([], false));
  $repExportXlsx?.addEventListener("click", exportInboxReportXlsx);
  $repExportCsv?.addEventListener("click", exportInboxReportCsv);
  $repClear?.addEventListener("click", async () => {
    if (!confirm("Xóa toàn bộ dữ liệu báo cáo cục bộ trong Extension? (Dữ liệu trên Web Studio vẫn giữ nguyên)")) {
      return;
    }
    await sendRuntimeRpc({ type: "INBOX_REPORT_CLEAR" });
    reportData = { items: [], summary: null, studioConnected: false };
    renderInboxReportModal();
    showToast("🗑 Đã xóa báo cáo cục bộ.");
  });
  $repSearch?.addEventListener("input", renderInboxReportModal);
  $repDateFrom?.addEventListener("change", renderInboxReportModal);
  $repDateTo?.addEventListener("change", renderInboxReportModal);
  $repOnlyGifted?.addEventListener("change", renderInboxReportModal);
  $repOnlyNeedReply?.addEventListener("change", renderInboxReportModal);
  $repOwnIdols?.addEventListener("change", () => syncItemsToBackgroundAndStudio([], true));

  // Manual "+ Thêm" inside Report modal (works even without opening DM, e.g. locked DM profile)
  const submitManualAddUser = async () => {
    const rawU = String($repAddUser?.value || "").trim().replace(/^@+/, "");
    if (!rawU) {
      showToast("⚠️ Nhập @username trước khi bấm Thêm nhé!");
      return;
    }
    const cleanU = rawU.toLowerCase();
    const stVal = $repAddStage?.value || "sent_no_reply";
    const pickedTime = String($repAddTime?.value || "").trim();
    const nowIso = new Date().toISOString();
    const msgTimeVal = pickedTime ? new Date(pickedTime).toISOString() : nowIso;
    const item = {
      user_key: `tiktok:@${cleanU}`,
      platform: "tiktok",
      username: cleanU,
      nickname: rawU,
      profile_url: `https://www.tiktok.com/@${cleanU}`,
      stage: stVal,
      stage_manual: 1,
      my_msg_count: stVal === "dm_locked" ? 0 : 1,
      their_msg_count: ["replied_waiting", "need_reply", "chatting", "close_bond"].includes(stVal) ? 1 : 0,
      turn_count: stVal === "close_bond" ? 6 : stVal === "chatting" ? 3 : 0,
      last_sender: stVal === "need_reply" ? "them" : stVal === "dm_locked" ? "" : "me",
      first_message_time: msgTimeVal,
      last_message_time: msgTimeVal,
      dm_locked: stVal === "dm_locked",
      scanned_at: nowIso
    };
    $repAddUser.value = "";
    if ($repAddTime) $repAddTime.value = "";
    await syncItemsToBackgroundAndStudio([item], false);
  };
  $repAddBtn?.addEventListener("click", submitManualAddUser);
  $repAddUser?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      submitManualAddUser();
    }
  });

  // ===== Quick Manual Tag Bar inside ChatTrans Drawer =====
  const MANUAL_QUICK_STAGES = [
    { id: "sent_no_reply", label: "⏳ Chưa rep" },
    { id: "replied_waiting", label: "💤 Chờ rep" },
    { id: "need_reply", label: "🔥 Cần rep" },
    { id: "chatting", label: "💬 Đang nch" },
    { id: "close_bond", label: "💖 Thân" },
    { id: "dm_locked", label: "🔒 Khóa DM" }
  ];
  const manualStageBtns = [];
  let cachedLocalReportMap = {};

  function refreshLocalReportCacheForBar() {
    sendRuntimeRpc({ type: "INBOX_REPORT_GET", ownIdols: $repOwnIdols?.value?.trim() || "" }).then((res) => {
      if (res?.ok && Array.isArray(res.items)) {
        const nextMap = {};
        for (const it of res.items) {
          if (it?.user_key) nextMap[it.user_key] = it;
        }
        cachedLocalReportMap = nextMap;
        syncManualReportBar();
      }
    });
  }

  async function saveCurrentChatManual(forcedStage = null) {
    const snap = parseOpenConversationSnapshot();
    const id = getActiveChatIdentity();
    const fallbackUser = id.username || (resolveActiveVipDossier()?.u || "");
    const fallbackKey = fallbackUser
      ? `${id.platform || "tiktok"}:@${fallbackUser.toLowerCase()}`
      : "";
    const item = snap || (fallbackKey ? {
      user_key: fallbackKey,
      platform: id.platform || "tiktok",
      username: fallbackUser.toLowerCase(),
      nickname: id.nickname || fallbackUser,
      profile_url: (id.platform || "tiktok") === "tiktok" ? `https://www.tiktok.com/@${fallbackUser.toLowerCase()}` : "",
      my_msg_count: forcedStage === "dm_locked" ? 0 : 1,
      their_msg_count: ["replied_waiting", "need_reply", "chatting", "close_bond"].includes(forcedStage || "") ? 1 : 0,
      turn_count: 0,
      last_sender: forcedStage === "need_reply" ? "them" : "me",
      dm_locked: forcedStage === "dm_locked",
      scanned_at: new Date().toISOString()
    } : null);

    if (!item) {
      showToast("⚠️ Chưa nhận diện được kênh chat — hãy bấm mở 1 cuộc trò chuyện trước nhé!");
      return;
    }
    delete item._transcript;

    const noteVal = String($manualNote?.value || "").trim();
    if (noteVal) item.note = noteVal;
    const manualTimeVal = String($manualTime?.value || "").trim();
    if (manualTimeVal) {
      const isoLocal = new Date(manualTimeVal).toISOString();
      item.first_message_time = isoLocal;
      item.last_message_time = item.last_message_time || isoLocal;
    }
    if (forcedStage) {
      item.stage = forcedStage;
      item.stage_manual = 1;
      if (forcedStage === "dm_locked") item.dm_locked = true;
    } else {
      item.stage_manual = 0;
    }

    const res = await syncItemsToBackgroundAndStudio([item], true);
    if (res?.ok && Array.isArray(res.items)) {
      const nextMap = {};
      for (const it of res.items) {
        if (it?.user_key) nextMap[it.user_key] = it;
      }
      cachedLocalReportMap = nextMap;
    } else {
      cachedLocalReportMap[item.user_key] = { ...(cachedLocalReportMap[item.user_key] || {}), ...item };
    }
    syncManualReportBar();

    const disp = item.username ? `@${item.username}` : item.nickname;
    const savedObj = cachedLocalReportMap[item.user_key] || item;
    const stLabel = STAGE_LABEL_MAP[savedObj.stage] || savedObj.stage || "Đã lưu";
    const coinTip = Number(savedObj.total_coins || 0) > 0
      ? ` · 🪙 ${Number(savedObj.total_coins).toLocaleString("vi-VN")} xu`
      : "";
    showToast(`💾 Đã lưu ${disp} → ${stLabel}${coinTip}${res?.studioConnected ? " (Studio ✓)" : ""}`);
  }

  if ($manualPills) {
    for (const opt of MANUAL_QUICK_STAGES) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ct-manual-btn";
      b.dataset.stage = opt.id;
      b.textContent = opt.label;
      b.title = `Ghi nhận nhanh kênh đang mở là "${opt.label}"`;
      b.addEventListener("click", () => saveCurrentChatManual(opt.id));
      $manualPills.appendChild(b);
      manualStageBtns.push(b);
    }
  }
  $manualAutoSave?.addEventListener("click", () => saveCurrentChatManual(null));
  $manualNote?.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveCurrentChatManual(null);
    }
  });

  function syncManualReportBar() {
    if (!$manualBox) return;
    const showBar = isChatWebsite() && !isTikTokLivePage() && !isStudioPage();
    $manualBox.classList.toggle("show", showBar);
    if (!showBar) return;

    const id = getActiveChatIdentity();
    const vip = resolveActiveVipDossier();
    const key = id.username
      ? `${id.platform}:@${id.username}`
      : vip?.u
        ? `tiktok:@${String(vip.u).toLowerCase()}`
        : id.nickname
          ? `${id.platform}:nick:${id.nickname.toLowerCase().slice(0, 60)}`
          : "";
    const existing = key ? cachedLocalReportMap[key] : null;
    if (existing) {
      $manualStatus.className = "ct-manual-status saved";
      const lbl = STAGE_LABEL_MAP[existing.stage] || existing.stage;
      $manualStatus.textContent = lbl.replace(/^[^\s]+\s/, "");
      if (shadow.activeElement !== $manualNote) {
        $manualNote.value = existing.note || "";
      }
      for (const b of manualStageBtns) {
        b.classList.toggle("active", b.dataset.stage === existing.stage);
      }
    } else {
      $manualStatus.className = "ct-manual-status";
      $manualStatus.textContent = key ? "Chưa lưu" : "Chưa mở chat";
      for (const b of manualStageBtns) {
        b.classList.remove("active");
      }
    }
  }
  if (isChatWebsite() && !isTikTokLivePage() && !isStudioPage()) {
    refreshLocalReportCacheForBar();
  }
  $vipNote.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      saveCurrentVipNote();
    }
  });

  $btnVipAnalyze.addEventListener("click", async () => {
    const vip = resolveActiveVipDossier();
    if (!vip) return;
    $btnVipAnalyze.disabled = true;
    const prevTxt = $btnVipAnalyze.textContent;
    $btnVipAnalyze.textContent = "⏳...";
    const res = await requestWhaleAnalysis(vip, settings.targetLang);
    $btnVipAnalyze.disabled = false;
    $btnVipAnalyze.textContent = prevTxt;
    if (!res.ok || !res.insight) {
      showToast(`❌ ${res.error || "Chưa phân tích được Gu Đại Gia"}`);
      return;
    }
    const ins = res.insight;
    const key = `tiktok:@${vip.u}`;
    vipDossiers[key] = { ...vip, aiInsight: ins, ts: Date.now() };
    if (ins.recommended_pronoun && VALID_PRONOUNS.has(ins.recommended_pronoun) && getActivePronounStyle() === "auto") {
      sessionPronoun = ins.recommended_pronoun;
      updateContactEntry(key, { pronoun: ins.recommended_pronoun });
      syncPronounUI();
    }
    renderVipHudCard();
    if (ins.opening_hook) {
      renderAiSuggestions(
        $aiResults,
        {
          ok: true,
          replyLang: ins.reply_lang || settings.targetLang,
          suggestions: [
            {
              label: "🧠 Câu mở lời chuẩn Gu AI",
              reply: ins.opening_hook,
              vi: ins.opening_hook_vi || ""
            }
          ]
        },
        false
      );
    }
    showToast(`🧠 Đã phân tích Gu Đại Gia @${vip.u}!`);
  });

  $btnVipIcebreaker.addEventListener("click", async () => {
    const vip = resolveActiveVipDossier();
    if (!vip) return;
    if ($vipNote.value.trim() !== (vip.note || "")) {
      sendStudioCrmUpdate(vip, { note: $vipNote.value.trim() });
    }
    $btnVipIcebreaker.disabled = true;
    const prevTxt = $btnVipIcebreaker.textContent;
    $btnVipIcebreaker.textContent = "⏳ AI đang soạn...";
    const res = await requestVipIcebreakers(vip, settings.targetLang);
    $btnVipIcebreaker.disabled = false;
    $btnVipIcebreaker.textContent = prevTxt;
    if (res.ok) {
      const info = getLangInfo(res.replyLang || settings.targetLang);
      showDetectBar(`👑 AI soạn 3 câu chào Đại Gia @${vip.u} (${info.flag} ${info.label})`);
    }
    renderAiSuggestions($aiResults, res, false);
  });

  let toastTimer = null;
  function showToast(msg, opts = {}) {
    $toast.innerHTML = "";
    const span = document.createElement("span");
    span.textContent = msg;
    $toast.appendChild(span);
    if (opts.actionLabel && typeof opts.onAction === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ct-toast-btn";
      btn.textContent = opts.actionLabel;
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        opts.onAction();
        $toast.classList.remove("show");
      });
      $toast.appendChild(btn);
    }
    $toast.classList.add("show");
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove("show"), opts.duration || 2800);
  }

  // Inline Quick-Translate Pill positioning & visibility
  let pillHideTimer = null;
  function hideInputPill() {
    $inputPill.classList.remove("show");
  }

  function updateInputPill() {
    if (!settings.showInputQuickBtn || drawerOpen || !isChatWebsite()) {
      hideInputPill();
      return;
    }
    const el = lastEditable && document.contains(lastEditable) ? lastEditable : null;
    if (!el) {
      hideInputPill();
      return;
    }
    const raw = getEditableText(el).trim();
    if (!raw || raw.length < 2) {
      hideInputPill();
      return;
    }
    const rect = el.getBoundingClientRect();
    if (!rect || rect.width < 40 || rect.height === 0 || rect.bottom < 0 || rect.top > window.innerHeight) {
      hideInputPill();
      return;
    }
    const info = getLangInfo(settings.targetLang);
    $inputPill.textContent = isTranslatingInput ? "⏳ Đang dịch..." : `⚡ Dịch → ${info.flag}`;
    const pillW = 108;
    const left = Math.max(8, Math.min(window.innerWidth - pillW - 10, rect.right - pillW));
    const top = Math.max(8, rect.top - 32);
    $inputPill.style.left = `${left}px`;
    $inputPill.style.top = `${top}px`;
    $inputPill.classList.add("show");
  }

  $inputPill.addEventListener("mousedown", (e) => {
    e.preventDefault();
  });
  $inputPill.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    translateCurrentChatBox();
  });

  // Populate language dropdown in drawer
  for (const l of LANGUAGES) {
    if (l.code === "vi") continue;
    const opt2 = document.createElement("option");
    opt2.value = l.code;
    opt2.textContent = `${l.flag} ${l.label}`;
    $drawerLang.appendChild(opt2);
  }

  function applyAnchorPosition(anchor) {
    const a = anchor || "bottom-right";
    $dock.style.left = "auto";
    $dock.style.right = "auto";
    $dock.style.top = "auto";
    $dock.style.bottom = "auto";
    $drawer.style.left = "auto";
    $drawer.style.right = "auto";
    $drawer.style.top = "auto";
    $drawer.style.bottom = "auto";

    if (a === "top-left") {
      $dock.style.left = "18px";
      $dock.style.top = "18px";
      $drawer.style.left = "18px";
      $drawer.style.top = "18px";
    } else if (a === "top-right") {
      $dock.style.right = "18px";
      $dock.style.top = "18px";
      $drawer.style.right = "18px";
      $drawer.style.top = "18px";
    } else if (a === "bottom-left") {
      $dock.style.left = "18px";
      $dock.style.bottom = "24px";
      $drawer.style.left = "18px";
      $drawer.style.bottom = "24px";
    } else {
      $dock.style.right = "18px";
      $dock.style.bottom = "24px";
      $drawer.style.right = "18px";
      $drawer.style.bottom = "24px";
    }

    if (settings.dockCustomPos && typeof settings.dockCustomPos.x === "number") {
      const dx = Math.max(8, Math.min(window.innerWidth - 52, settings.dockCustomPos.x));
      const dy = Math.max(8, Math.min(window.innerHeight - 52, settings.dockCustomPos.y));
      $dock.style.left = `${dx}px`;
      $dock.style.top = `${dy}px`;
      $dock.style.right = "auto";
      $dock.style.bottom = "auto";
    }
    if (settings.drawerCustomPos && typeof settings.drawerCustomPos.x === "number") {
      const wx = Math.max(8, Math.min(window.innerWidth - 370, settings.drawerCustomPos.x));
      const wy = Math.max(8, Math.min(window.innerHeight - 160, settings.drawerCustomPos.y));
      $drawer.style.left = `${wx}px`;
      $drawer.style.top = `${wy}px`;
      $drawer.style.right = "auto";
      $drawer.style.bottom = "auto";
    }
  }

  function isAiProvider(providerStr) {
    const s = String(providerStr || "").toLowerCase();
    return (
      s.startsWith("gemini") ||
      s.startsWith("groq") ||
      s.startsWith("xkiro") ||
      s.startsWith("kiro-aws") ||
      s.startsWith("kiro_aws")
    );
  }

  function resolveUiActiveProvider() {
    if (settings.aiProvider === "groq" && settings.hasGroqKey) return "groq";
    if (settings.aiProvider === "kiro_aws" && settings.hasKiroAwsKey) return "kiro_aws";
    if (settings.aiProvider === "xkiro" && settings.hasXkiroKey) return "xkiro";
    if (settings.aiProvider === "gemini" && settings.hasGeminiKey) return "gemini";
    if (settings.hasGroqKey) return "groq";
    if (settings.hasKiroAwsKey) return "kiro_aws";
    if (settings.hasXkiroKey) return "xkiro";
    if (settings.hasGeminiKey) return "gemini";
    return settings.aiProvider || "xkiro";
  }

  function isAiCurrentlyActive() {
    const hasAny = Boolean(settings.hasGroqKey || settings.hasKiroAwsKey || settings.hasXkiroKey || settings.hasGeminiKey);
    return Boolean(settings.useGemini && hasAny);
  }

  function syncDockUI() {
    const shouldShowFab =
      !drawerOpen && Boolean(settings.showFloatingDock) && (!settings.chatSitesOnly || isChatWebsite());
    $dock.classList.toggle("hidden", !shouldShowFab);
    $drawerLang.value = settings.targetLang;
    $autoChat.checked = Boolean(settings.autoTranslateChat);
    $tone.value = settings.aiTone || "friendly";
    const activeProv = resolveUiActiveProvider();
    const hasKey = Boolean(settings.hasGroqKey || settings.hasKiroAwsKey || settings.hasXkiroKey || settings.hasGeminiKey);
    const aiOn = Boolean(settings.useGemini && hasKey);
    const shortGroq = String(settings.groqModel || "Groq")
      .split("/")
      .pop()
      .slice(0, 16);
    const shortXk = String(settings.xkiroModel || "xKiro")
      .split("/")
      .pop()
      .replace(/:free$/i, "")
      .slice(0, 16);
    const shortAws = String(settings.kiroAwsModel || "Kiro AWS")
      .split("/")
      .pop()
      .replace(/^us\.anthropic\./i, "")
      .slice(0, 16);
    const configuredCount = [
      settings.hasXkiroKey ? "xkiro" : null,
      settings.hasGroqKey ? "groq" : null,
      settings.hasKiroAwsKey ? "kiro_aws" : null,
      settings.hasGeminiKey ? "gemini" : null
    ].filter(
      (p) =>
        p &&
        (!Array.isArray(settings.rotationProviders) ||
          !settings.rotationProviders.length ||
          settings.rotationProviders.includes(p))
    ).length;
    const isRotating = aiOn && settings.rotateProviders !== false && configuredCount > 1;
    $engineBadge.textContent = !aiOn
      ? "⚡ Free"
      : isRotating
        ? `🔄 Xoay ${configuredCount} cổng`
        : activeProv === "groq"
          ? `🚀 ${shortGroq}`
          : activeProv === "kiro_aws"
            ? `☁️ ${shortAws}`
            : activeProv === "xkiro"
              ? `⚡ ${shortXk}`
              : "🧠 Gemini AI";
    $engineBadge.style.background = aiOn ? "rgba(168,85,247,0.28)" : "rgba(14,165,233,0.2)";
    $engineBadge.style.color = aiOn ? "#e9d5ff" : "#7dd3fc";
    $engineBadge.title = aiOn
      ? activeProv === "groq"
        ? `Đang chạy Groq (${settings.groqModel}) · Bấm để chuyển bộ não AI`
        : activeProv === "kiro_aws"
          ? `Đang chạy Kiro AWS (${settings.kiroAwsModel}) · Bấm để chuyển bộ não AI`
          : activeProv === "xkiro"
            ? `Đang chạy xKiro (${settings.xkiroModel}) · Bấm để chuyển bộ não AI`
            : "Đang chạy bộ não Gemini AI · Bấm để chuyển bộ não AI"
      : !hasKey
        ? "Chưa lưu API Key — bấm icon ChatTrans trên thanh Chrome để dán Key Groq / Kiro AWS / xKiro / Gemini"
        : "Đang tắt công tắc AI trong Popup";
    if (activeContactId && settings.rememberContactLang) {
      const shortName = activeContactId.includes(":")
        ? activeContactId.split(":").slice(1).join(":")
        : activeContactId;
      $contactPill.textContent = shortName;
      $contactPill.classList.add("show");
      $fabBtn.title = `ChatTrans AI (${shortName}) · Alt + Q mở bảng · Alt + S gợi ý 3 câu`;
    } else {
      $contactPill.classList.remove("show");
      $fabBtn.title = "Bấm mở bảng ChatTrans AI (Alt + Q) · Alt + S gợi ý 3 câu";
    }
    syncPronounUI();
    syncManualReportBar();
    renderVipHudCard();
    applyAnchorPosition(settings.dockAnchor);
    updateInputPill();
  }

  function renderAiSuggestions(container, res, closeOnPick) {
    container.innerHTML = "";
    container.style.display = "flex";
    if (!res.ok) {
      const errDiv = document.createElement("div");
      errDiv.style.cssText = "font-size:11.5px;color:#fda4af;padding:4px 2px;";
      errDiv.textContent = "⚠ " + (res.error || "Không tạo được gợi ý.");
      container.appendChild(errDiv);
      return;
    }
    if (res.replyLang && LANG_MAP.has(res.replyLang.toLowerCase()) && res.replyLang !== "vi") {
      savePerChatLang(res.replyLang);
    }
    (res.suggestions || []).forEach((item, idx) => {
      if (item.reply && item.vi) {
        rememberSentMeaning(item.reply, item.vi, res.replyLang || settings.targetLang, res.provider || "ai");
      }
      const card = document.createElement("button");
      card.type = "button";
      card.className = "ct-ai-card";
      card.dataset.sugIdx = String(idx);
      const shortcutBadge = idx < 3 ? `<span class="ct-ai-card-key">Alt+${idx + 1}</span>` : "";
      card.innerHTML =
        `<div class="ct-ai-card-top"><span class="ct-ai-card-label">✨ ${escapeHtml(item.label)}</span>${shortcutBadge}</div>` +
        `<div class="ct-ai-card-reply">${escapeHtml(item.reply)}</div>` +
        (item.vi ? `<div class="ct-ai-card-vi">🇻🇳 ${escapeHtml(item.vi)}</div>` : "");
      card.addEventListener("click", async () => {
        markActiveVipContactedIfAny();
        const targetInput = findBestChatInput();
        if (targetInput && (await replaceEditableText(targetInput, item.reply))) {
          showToast(`🧠 Đã điền câu #${idx + 1} vào ô chat — bấm Enter gửi ngay!`);
          if (closeOnPick) {
            hideTip();
            toggleDrawer(false);
          }
        } else {
          navigator.clipboard?.writeText(item.reply).catch(() => {});
          showToast(`📋 Đã copy câu #${idx + 1} — bấm Ctrl+V vào ô chat nhé!`);
        }
      });
      container.appendChild(card);
    });
  }

  function escapeHtml(str) {
    return String(str || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  // ===== Zero-Stick Hold-to-Drag Movement =====
  let dragTarget = null;
  let dragCaptureEl = null;
  let dragPointerId = null;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragMoved = false;
  let fabDragged = false;

  function placeElementAtCursor(target, clientX, clientY) {
    const el = target === "dock" ? $dock : $drawer;
    const x = Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, clientX - dragOffsetX));
    const y = Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 8, clientY - dragOffsetY));
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    el.style.right = "auto";
    el.style.bottom = "auto";
  }

  function finishMove(save) {
    if (!dragTarget) return;
    const target = dragTarget;
    const el = target === "dock" ? $dock : $drawer;
    el.classList.remove("moving");
    if (dragCaptureEl && dragPointerId !== null) {
      try {
        dragCaptureEl.releasePointerCapture(dragPointerId);
      } catch {
        // ignore
      }
    }
    if (save) {
      const rect = el.getBoundingClientRect();
      const pos = { x: Math.round(rect.left), y: Math.round(rect.top) };
      if (target === "dock") {
        settings.dockCustomPos = pos;
        safeStorageSet({ dockCustomPos: pos });
      } else {
        settings.drawerCustomPos = pos;
        safeStorageSet({ drawerCustomPos: pos });
      }
    }
    dragTarget = null;
    dragCaptureEl = null;
    dragPointerId = null;
    dragMoved = false;
  }

  function startHoldDrag(target, captureEl, e) {
    if (e.button !== 0) return;
    finishMove(false);
    dragTarget = target;
    dragCaptureEl = captureEl;
    dragPointerId = e.pointerId;
    dragMoved = false;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    const el = target === "dock" ? $dock : $drawer;
    const rect = el.getBoundingClientRect();
    dragOffsetX = e.clientX - rect.left;
    dragOffsetY = e.clientY - rect.top;
    el.classList.add("moving");
    try {
      captureEl.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    e.preventDefault();
  }

  $fabBtn.addEventListener("pointerdown", (e) => {
    fabDragged = false;
    startHoldDrag("dock", $fabBtn, e);
  });
  $fabBtn.addEventListener("click", () => {
    if (fabDragged) {
      fabDragged = false;
      return;
    }
    toggleDrawer(true);
  });

  $drawerHead.addEventListener("pointerdown", (e) => {
    if (e.target && e.target.closest?.("button")) return;
    startHoldDrag("drawer", $drawerHead, e);
  });

  function onPointerMoveDrag(e) {
    if (!dragTarget) return;
    if ((e.buttons & 1) === 0) {
      finishMove(dragMoved);
      return;
    }
    if (!dragMoved) {
      if (Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) < 4) return;
      dragMoved = true;
      if (dragTarget === "dock") fabDragged = true;
    }
    placeElementAtCursor(dragTarget, e.clientX, e.clientY);
  }

  function onPointerEndDrag() {
    if (!dragTarget) return;
    finishMove(dragMoved);
  }

  $drawerHead.addEventListener("pointermove", onPointerMoveDrag);
  $fabBtn.addEventListener("pointermove", onPointerMoveDrag);
  window.addEventListener("pointermove", onPointerMoveDrag, true);

  $drawerHead.addEventListener("pointerup", onPointerEndDrag);
  $drawerHead.addEventListener("pointercancel", onPointerEndDrag);
  $fabBtn.addEventListener("pointerup", onPointerEndDrag);
  $fabBtn.addEventListener("pointercancel", onPointerEndDrag);
  window.addEventListener("pointerup", onPointerEndDrag, true);
  window.addEventListener("pointercancel", onPointerEndDrag, true);
  window.addEventListener("blur", () => finishMove(dragMoved));
  window.addEventListener("resize", () => applyAnchorPosition(settings.dockAnchor));

  // ===== Translate Active Chat Box (Alt + T) =====
  async function translateCurrentChatBox() {
    if (isTranslatingInput) return;
    const el = findBestChatInput();
    if (!el) {
      showToast("⚠ Hãy bấm con trỏ vào ô gõ tin nhắn trước nhé!");
      return;
    }
    const raw = getEditableText(el).trim();
    if (!raw) {
      showToast("⚠ Ô tin nhắn đang trống — gõ tiếng Việt rồi bấm Alt + T!");
      return;
    }
    isTranslatingInput = true;
    updateInputPill();
    showToast("⏳ Đang dịch theo ngữ cảnh chat...");
    try {
      const { formatted: ctx } = extractRecentChatContext(6);
      const res = await translateText(raw, "auto", settings.targetLang, false, {
        chatContext: ctx,
        compact: true
      });
      if (!res.ok) {
        showToast("❌ " + res.error);
        return;
      }
      lastUndoState = { el, text: raw };
      rememberSentMeaning(res.translatedText, res.backVi || raw, settings.targetLang, res.provider);
      const ok = await replaceEditableText(el, res.translatedText);
      const info = getLangInfo(settings.targetLang);
      const detInfo = getLangInfo(res.detectedLang || "vi");
      const pStr = String(res.provider || "");
      const via = pStr.startsWith("groq")
        ? "🚀 Groq"
        : pStr.startsWith("kiro-aws")
          ? "☁️ Kiro AWS"
          : pStr.startsWith("xkiro")
            ? "⚡ xKiro"
            : isAiProvider(pStr)
              ? "🧠 Gemini"
              : "⚡ Free";
      if (ok) {
        markActiveVipContactedIfAny();
        showToast(`${via} · ${detInfo.flag} → ${info.flag} ${info.label}`, {
          duration: 5000,
          actionLabel: "↩ Hoàn tác",
          onAction: () => {
            if (lastUndoState?.el && document.contains(lastUndoState.el)) {
              replaceEditableText(lastUndoState.el, lastUndoState.text);
              showToast("↩ Đã khôi phục câu tiếng Việt gốc!");
            }
          }
        });
      } else {
        navigator.clipboard?.writeText(res.translatedText).catch(() => {});
        showToast(`📋 Đã copy (${detInfo.flag} → ${info.flag}) — bấm Ctrl+V để dán!`);
      }
    } finally {
      isTranslatingInput = false;
      updateInputPill();
    }
  }

  $drawerLang.addEventListener("change", () => {
    savePerChatLang($drawerLang.value);
    const info = getLangInfo($drawerLang.value);
    showToast(`🎯 Đã chuyển sang ${info.flag} ${info.label}`);
    if ($scratch.value.trim()) runScratchTranslate();
  });

  function toggleDrawer(force) {
    drawerOpen = typeof force === "boolean" ? force : !drawerOpen;
    $drawer.classList.toggle("open", drawerOpen);
    syncDockUI();
    if (drawerOpen) {
      setTimeout(() => $scratch.focus(), 40);
    }
  }
  $btnCloseDrawer.addEventListener("click", () => toggleDrawer(false));

  $engineBadge.addEventListener("click", (e) => {
    e.stopPropagation();
    const order = ["xkiro", "groq", "kiro_aws", "gemini"];
    const curIdx = order.indexOf(settings.aiProvider);
    const next = order[(curIdx + 1) % order.length];
    settings.aiProvider = next;
    safeStorageSet({ aiProvider: next, v26ProviderMigrated: true });
    syncDockUI();
    const msg =
      next === "groq"
        ? `🚀 Đã chuyển sang Groq (${settings.groqModel})`
        : next === "kiro_aws"
          ? `☁️ Đã chuyển sang Kiro AWS (${settings.kiroAwsModel})`
          : next === "xkiro"
            ? `⚡ Đã chuyển sang xKiro (${settings.xkiroModel})`
            : "🧠 Đã chuyển sang Gemini AI";
    showToast(msg);
    if ($scratch.value.trim()) runScratchTranslate(true);
  });

  $autoChat.addEventListener("change", () => {
    settings.autoTranslateChat = $autoChat.checked;
    safeStorageSet({ autoTranslateChat: settings.autoTranslateChat });
    if (settings.autoTranslateChat) {
      startAutoChatObserver();
      showToast("✨ Đã BẬT tự dịch 2 chiều (cả tin khách & tin mình gửi)!");
    } else {
      stopAutoChatObserver();
      showToast("Đã TẮT tự dịch khung chat.");
    }
  });

  // Live Scratchpad Translate inside Drawer (Eco-Smart 0-token typing + AI polish on pause/click)
  let scratchTimer = null;
  let scratchAiTimer = null;
  let lastScratchTranslated = "";
  let lastAltTranslated = "";
  let lastScratchIsAi = false;
  function showDetectBar(htmlText, { warn = false, actionLabel = "", onAction = null } = {}) {
    $detectBar.innerHTML = "";
    $detectBar.className = `ct-detect-bar show${warn ? " warn" : ""}`;
    const span = document.createElement("span");
    span.textContent = htmlText;
    $detectBar.appendChild(span);
    if (actionLabel && onAction) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ct-detect-btn";
      b.textContent = actionLabel;
      b.addEventListener("click", onAction);
      $detectBar.appendChild(b);
    }
  }

  async function runScratchTranslate(bypassCache = false, { preferFastOnly = false, forceAi = false } = {}) {
    const seq = ++scratchSeq;
    const txt = $scratch.value.trim();
    if (!txt) {
      lastScratchTranslated = "";
      lastAltTranslated = "";
      lastScratchIsAi = false;
      $detectBar.className = "ct-detect-bar";
      $detectBar.innerHTML = "";
      $backCheck.style.display = "none";
      $altRow.style.display = "none";
      $scratchOut.textContent = "Bản dịch sẽ hiện ở đây...";
      return;
    }
    const isOut = $dir.value === "out";
    const targetInfo = getLangInfo(settings.targetLang);
    const blockedBySendOnly = Boolean(settings.aiOnSendOnly && !forceAi && !bypassCache);
    const useAiCall =
      isAiCurrentlyActive() &&
      !preferFastOnly &&
      !blockedBySendOnly &&
      !(settings.tokenSaverMode !== false && !isOut && !bypassCache && !forceAi);
    const { formatted: ctx } = useAiCall ? extractRecentChatContext(4) : { formatted: "" };
    showDetectBar(
      isOut
        ? !useAiCall && isAiCurrentlyActive()
          ? settings.aiOnSendOnly
            ? `🎯 Đang gõ 0 token → ${targetInfo.flag} ${targetInfo.label} (bấm Điền hoặc ↻ để AI dịch)`
            : `⚡ Đang tạm dịch (0 token) → ${targetInfo.flag} ${targetInfo.label}...`
          : `⏳ Đang dịch sang ${targetInfo.flag} ${targetInfo.label}${ctx ? " (có ngữ cảnh chat)" : ""}...`
        : "⏳ Đang phát hiện ngôn ngữ khách & dịch sang 🇻🇳 Tiếng Việt..."
    );
    if (!lastScratchTranslated) $scratchOut.textContent = "...";
    $backCheck.style.display = "none";
    $altRow.style.display = "none";

    let aiSettled = false;
    const targetCode = isOut ? settings.targetLang : "vi";
    const aiPromise = translateText(txt, "auto", targetCode, !useAiCall, {
      chatContext: ctx,
      bypassCache,
      forceAi: Boolean(forceAi || bypassCache),
      forceExtras: Boolean(bypassCache)
    });

    // Dual-Stage Instant Preview (~90ms) while AI polishes idioms & pronouns
    if (useAiCall && !bypassCache) {
      setTimeout(() => {
        if (aiSettled || seq !== scratchSeq) return;
        translateText(txt, "auto", targetCode, true).then((fastRes) => {
          if (aiSettled || seq !== scratchSeq || !fastRes?.ok || !fastRes.translatedText) return;
          lastScratchTranslated = fastRes.translatedText;
          lastScratchIsAi = false;
          $scratchOut.textContent = fastRes.translatedText;
          if (isOut) {
            rememberSentMeaning(fastRes.translatedText, txt, settings.targetLang, "google");
            showDetectBar(`⚡ Tạm dịch tức thì → ${targetInfo.flag} ${targetInfo.label} · 🧠 AI đang trau chuốt...`);
          } else {
            const fDet = getLangInfo(String(fastRes.detectedLang || "auto").toLowerCase());
            showDetectBar(`⚡ Tạm dịch tức thì (${fDet.flag} ${fDet.label} → 🇻🇳) · 🧠 AI đang trau chuốt...`);
          }
        });
      }, 25);
    }

    const res = await aiPromise;
    aiSettled = true;
    if (seq !== scratchSeq) return;
    if (!res.ok) {
      showDetectBar("⚠ Lỗi dịch", { warn: true });
      $scratchOut.textContent = "❌ " + res.error;
      return;
    }
    lastScratchTranslated = res.translatedText;
    lastAltTranslated = res.altText || "";
    const isGemini = isAiProvider(res.provider);
    lastScratchIsAi = isGemini;
    const pStr = String(res.provider || "");
    const via = pStr.startsWith("groq")
      ? `🚀 ${pStr.split(" ")[0]}`
      : pStr.startsWith("kiro-aws")
        ? `☁️ ${pStr.split(" ")[0]}`
        : pStr.startsWith("xkiro")
          ? `⚡ ${pStr.split(" ")[0]}`
          : pStr === "local-0tok"
            ? "🌿 0 token"
            : isGemini
              ? `🧠 ${pStr.split(" ")[0] || "gemini"}`
              : (preferFastOnly || settings.aiOnSendOnly) && settings.tokenSaverMode !== false && isAiCurrentlyActive()
                ? "🌿 Tạm dịch 0 token"
                : "⚡ Google";
    const ctxTag = ctx && isGemini ? " · 📖 Ngữ cảnh" : "";
    const detCode = String(res.detectedLang || "auto").toLowerCase();
    const detInfo = getLangInfo(detCode);

    if (res.fallbackReason && !isGemini) {
      showToast(`⚠ AI tạm chuyển qua Google: ${String(res.fallbackReason).slice(0, 90)}`);
    }

    if (isOut) {
      const looksForeignInput = detCode && detCode !== "vi" && detCode !== "auto" && !looksVietnamese(txt);
      if (looksForeignInput) {
        showDetectBar(
          `⚠ Phát hiện đầu vào: ${detInfo.flag} ${detInfo.label} (không phải Tiếng Việt!)`,
          {
            warn: true,
            actionLabel: "Đổi sang → 🇻🇳 Việt",
            onAction: () => {
              $dir.value = "in";
              runScratchTranslate();
            }
          }
        );
      } else if (res.fallbackReason && !isGemini) {
        showDetectBar(
          `⚠ Đang dùng Google (AI lỗi: ${String(res.fallbackReason).slice(0, 65)})`,
          { warn: true }
        );
      } else {
        showDetectBar(
          `${via}${ctxTag} · Phát hiện: ${detInfo.flag} ${detInfo.label} → ${targetInfo.flag} ${targetInfo.label}`
        );
      }
      $scratchOut.textContent = res.translatedText;
      rememberSentMeaning(res.translatedText, res.backVi || txt, settings.targetLang, res.provider);
      if (res.backVi) {
        $backCheck.style.display = "block";
        $backCheck.textContent = `🔍 Khách sẽ hiểu là: "${res.backVi}"`;
      }
      if (lastAltTranslated && lastAltTranslated.toLowerCase() !== lastScratchTranslated.toLowerCase()) {
        rememberSentMeaning(lastAltTranslated, txt, settings.targetLang, res.provider);
        $altText.textContent = `✨ Câu 2: ${lastAltTranslated}`;
        $altRow.style.display = "flex";
      }
    } else {
      const normDet = detCode.startsWith("zh") ? "zh-CN" : detCode.split("-")[0];
      const canSetReply =
        normDet &&
        normDet !== "vi" &&
        normDet !== "auto" &&
        LANG_MAP.has(normDet.toLowerCase()) &&
        normDet !== settings.targetLang;
      showDetectBar(
        `${via}${ctxTag} · Phát hiện: ${detInfo.flag} ${detInfo.label} → 🇻🇳 Tiếng Việt`,
        canSetReply
          ? {
              actionLabel: `🎯 Trả lời bằng ${detInfo.flag}`,
              onAction: () => {
                savePerChatLang(normDet);
                showToast(`🎯 Đã chuyển ngôn ngữ trả lời sang ${detInfo.flag} ${detInfo.label}!`);
              }
            }
          : {}
      );
      $scratchOut.textContent = res.translatedText;
      if (res.nuanceNote) {
        $backCheck.style.display = "block";
        $backCheck.textContent = `💡 Sắc thái / Slang: ${res.nuanceNote}`;
      }
    }
  }

  $btnUseAlt.addEventListener("click", () => {
    if (!lastAltTranslated) return;
    const prev = lastScratchTranslated;
    lastScratchTranslated = lastAltTranslated;
    lastAltTranslated = prev;
    $scratchOut.textContent = lastScratchTranslated;
    $altText.textContent = `✨ Câu 2: ${lastAltTranslated}`;
    showToast("✨ Đã đổi sang phương án 2!");
  });

  $btnRetranslate.addEventListener("click", () => {
    if (scratchTimer) clearTimeout(scratchTimer);
    if (scratchAiTimer) clearTimeout(scratchAiTimer);
    runScratchTranslate(true, { preferFastOnly: false, forceAi: true });
  });

  $scratch.addEventListener("input", () => {
    if (scratchTimer) clearTimeout(scratchTimer);
    if (scratchAiTimer) clearTimeout(scratchAiTimer);
    if (settings.aiOnSendOnly && isAiCurrentlyActive()) {
      // Absolute 0-token typing mode: Google instant preview only, AI waits for Điền ô chat or ↻
      scratchTimer = setTimeout(() => runScratchTranslate(false, { preferFastOnly: true }), 180);
    } else if (settings.tokenSaverMode !== false && isAiCurrentlyActive()) {
      // Stage 1: Instant 0-token preview while user is still typing
      scratchTimer = setTimeout(() => runScratchTranslate(false, { preferFastOnly: true }), 200);
      // Stage 2: Call AI ONCE after user stops typing completely for 1.9s
      if ($dir.value === "out") {
        scratchAiTimer = setTimeout(() => runScratchTranslate(false, { preferFastOnly: false, forceAi: true }), 1900);
      }
    } else {
      const delayMs = isAiCurrentlyActive() ? 520 : 180;
      scratchTimer = setTimeout(() => runScratchTranslate(false), delayMs);
    }
  });
  $scratch.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      $btnInsertScratch.click();
    }
  });
  $dir.addEventListener("change", () => runScratchTranslate(false));

  $btnInsertScratch.addEventListener("click", async () => {
    if (scratchTimer) clearTimeout(scratchTimer);
    if (scratchAiTimer) clearTimeout(scratchAiTimer);
    if (!lastScratchTranslated || ($dir.value === "out" && isAiCurrentlyActive() && !lastScratchIsAi)) {
      await runScratchTranslate(false, { preferFastOnly: false, forceAi: true });
    }
    if (!lastScratchTranslated) return;
    markActiveVipContactedIfAny();
    const targetInput = findBestChatInput();
    if (targetInput && (await replaceEditableText(targetInput, lastScratchTranslated))) {
      showToast("📩 Đã điền thẳng bản dịch vào ô chat!");
      toggleDrawer(false);
    } else {
      navigator.clipboard?.writeText(lastScratchTranslated).catch(() => {});
      showToast("📋 Đã copy bản dịch — bấm Ctrl+V vào ô chat nhé!");
    }
  });

  $tone.addEventListener("change", () => {
    settings.aiTone = $tone.value;
    safeStorageSet({ aiTone: settings.aiTone });
    showToast("🎭 Đã đổi giọng điệu AI!");
    if ($scratch.value.trim()) runScratchTranslate();
  });

  async function runDrawerAiSuggest() {
    if ($btnAiSuggest.disabled) return;
    const txt = $scratch.value.trim();
    const { formatted: ctx, lastThemText } = extractRecentChatContext(8);
    if (!txt && !lastThemText && !ctx) {
      // If viewing a VIP whale with empty chat history, offer VIP Icebreakers automatically!
      const vip = resolveActiveVipDossier();
      if (vip) {
        $btnVipIcebreaker.click();
        return;
      }
      showToast("⚠ Chưa thấy tin nhắn của khách — hãy dán tin khách vào ô trên nhé!");
      return;
    }
    $btnAiSuggest.disabled = true;
    const oldTxt = $btnAiSuggest.textContent;
    $btnAiSuggest.textContent = "⏳ Đang đọc chat...";
    const res = await suggestReplies(txt || lastThemText, settings.targetLang, ctx, {
      lastThemText
    });
    $btnAiSuggest.disabled = false;
    $btnAiSuggest.textContent = oldTxt;
    if (res.ok && res.incomingVi) {
      const detInfo = getLangInfo(res.detectedLang);
      showDetectBar(`🧠 AI đọc tin khách · Phát hiện: ${detInfo.flag} ${detInfo.label}`);
      $scratchOut.textContent = `🇻🇳 Khách nói: ${res.incomingVi}`;
    }
    renderAiSuggestions($aiResults, res, true);
  }

  $btnAiSuggest.addEventListener("click", runDrawerAiSuggest);

  $btnCopyScratch.addEventListener("click", () => {
    if (!lastScratchTranslated) return;
    navigator.clipboard?.writeText(lastScratchTranslated).catch(() => {});
    showToast("📋 Đã copy bản dịch!");
  });

  // ===== Track Focus, Typing & Active Contact Switching =====
  document.addEventListener(
    "focusin",
    (e) => {
      const ed = resolveEditable(e.target);
      if (ed) {
        if (pillHideTimer) clearTimeout(pillHideTimer);
        lastEditable = ed;
        updateInputPill();
      }
      syncActiveContact(true);
    },
    true
  );

  document.addEventListener(
    "input",
    (e) => {
      const ed = resolveEditable(e.target);
      if (ed) {
        lastEditable = ed;
        updateInputPill();
      }
    },
    true
  );

  document.addEventListener(
    "focusout",
    (e) => {
      const ed = resolveEditable(e.target);
      if (ed && ed === lastEditable) {
        if (pillHideTimer) clearTimeout(pillHideTimer);
        pillHideTimer = setTimeout(() => {
          const activeEd = resolveEditable(document.activeElement);
          if (!activeEd) hideInputPill();
        }, 240);
      }
    },
    true
  );

  document.addEventListener(
    "click",
    () => {
      if (!isChatWebsite()) return;
      setTimeout(() => {
        syncActiveContact(true);
        if (settings.autoTranslateChat) queueScan(160);
      }, 260);
    },
    true
  );
  window.addEventListener("scroll", () => {
    if ($inputPill.classList.contains("show")) updateInputPill();
  }, true);

  // ===== Keyboard Shortcuts: Alt+T, Alt+Q, Alt+S, Alt+1/2/3 =====
  function pickVisibleSuggestionByIndex(idx) {
    if ($tip.classList.contains("open") && $tipAi.style.display !== "none") {
      const tipCards = $tipAi.querySelectorAll(".ct-ai-card");
      if (tipCards[idx]) {
        tipCards[idx].click();
        return true;
      }
    }
    if (drawerOpen && $aiResults.style.display !== "none") {
      const drawerCards = $aiResults.querySelectorAll(".ct-ai-card");
      if (drawerCards[idx]) {
        drawerCards[idx].click();
        return true;
      }
    }
    return false;
  }

  document.addEventListener(
    "keydown",
    (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const k = String(e.key || "").toLowerCase();
        const c = String(e.code || "");
        if (k === "t" || c === "KeyT") {
          e.preventDefault();
          e.stopPropagation();
          translateCurrentChatBox();
        } else if (k === "q" || c === "KeyQ") {
          e.preventDefault();
          e.stopPropagation();
          toggleDrawer();
        } else if (k === "s" || c === "KeyS") {
          e.preventDefault();
          e.stopPropagation();
          if (!drawerOpen) toggleDrawer(true);
          runDrawerAiSuggest();
        } else if (k === "1" || c === "Digit1" || c === "Numpad1") {
          if (pickVisibleSuggestionByIndex(0)) {
            e.preventDefault();
            e.stopPropagation();
          }
        } else if (k === "2" || c === "Digit2" || c === "Numpad2") {
          if (pickVisibleSuggestionByIndex(1)) {
            e.preventDefault();
            e.stopPropagation();
          }
        } else if (k === "3" || c === "Digit3" || c === "Numpad3") {
          if (pickVisibleSuggestionByIndex(2)) {
            e.preventDefault();
            e.stopPropagation();
          }
        }
      } else if (e.key === "Escape") {
        if (dragTarget) {
          finishMove(false);
          return;
        }
        hideTip();
        if (drawerOpen) toggleDrawer(false);
      }
    },
    true
  );

  // ===== Selection Tooltip with Dual-Stage Instant Preview =====
  function hideTip() {
    $tip.classList.remove("open");
  }
  $tipClose.addEventListener("click", hideTip);

  function positionTip(rect) {
    const pad = 10;
    const tipW = 336;
    const tipH = 145;
    let left = rect.left;
    let top = rect.bottom + 8;
    if (left + tipW > window.innerWidth - pad) {
      left = Math.max(pad, window.innerWidth - tipW - pad);
    }
    if (top + tipH > window.innerHeight - pad) {
      top = Math.max(pad, rect.top - tipH - 8);
    }
    $tip.style.left = `${Math.max(pad, left)}px`;
    $tip.style.top = `${Math.max(pad, top)}px`;
  }

  function showTranslationTip(rect, original, res, { isPreview = false } = {}) {
    positionTip(rect);
    $tip.classList.add("open");
    $tipActions.innerHTML = "";
    $tipAi.style.display = "none";
    $tipAi.innerHTML = "";

    if (!res.ok) {
      $tipLang.textContent = "⚠ Lỗi dịch";
      $tipText.textContent = res.error || "Không dịch được.";
      return;
    }

    const detCode = (res.detectedLang || "").toLowerCase();
    const detInfo = getLangInfo(detCode);
    const aiUsed = isAiProvider(res.provider);

    if (isPreview) {
      $tipLang.textContent = `⚡ Tạm dịch (${detInfo.flag} ${detInfo.label}) · 🧠 AI đang trau chuốt...`;
      $tipText.textContent = `⚡ Tạm dịch: ${res.translatedText}`;
    } else {
      const viaLabel = aiUsed ? "🧠 AI" : "⚡ Nhanh";
      $tipLang.textContent = `${viaLabel} · ${detInfo.flag} ${detInfo.label} → 🇻🇳 Tiếng Việt`;
      const prefix = aiUsed ? "🧠 AI: " : "";
      $tipText.textContent = res.nuanceNote
        ? `${prefix}${res.translatedText}\n\n💡 ${res.nuanceNote}`
        : `${prefix}${res.translatedText}`;
    }

    const btnAi = document.createElement("button");
    btnAi.type = "button";
    btnAi.className = "ct-btn ct-btn-ai";
    btnAi.textContent = "🧠 Gợi ý 3 câu trả lời";
    btnAi.addEventListener("click", async () => {
      btnAi.disabled = true;
      btnAi.textContent = "⏳ AI đang nghĩ...";
      const { formatted: ctx } = extractRecentChatContext(8);
      const sugRes = await suggestReplies(original, settings.targetLang, ctx, {
        lastThemText: original
      });
      btnAi.disabled = false;
      btnAi.textContent = "🧠 Gợi ý 3 câu trả lời";
      renderAiSuggestions($tipAi, sugRes, true);
    });
    $tipActions.appendChild(btnAi);

    const btnCopy = document.createElement("button");
    btnCopy.type = "button";
    btnCopy.className = "ct-btn ct-btn-ghost";
    btnCopy.textContent = "📋 Copy";
    btnCopy.addEventListener("click", () => {
      navigator.clipboard?.writeText(res.translatedText).catch(() => {});
      showToast("📋 Đã copy bản dịch!");
    });
    $tipActions.appendChild(btnCopy);

    if (detCode && detCode !== "vi" && detCode !== "auto") {
      const normalized = detCode.startsWith("zh") ? "zh-CN" : detCode.split("-")[0];
      if (LANG_MAP.has(normalized.toLowerCase())) {
        const btnUse = document.createElement("button");
        btnUse.type = "button";
        btnUse.className = "ct-btn ct-btn-green";
        btnUse.textContent = `🎯 Trả lời bằng ${detInfo.flag} ${normalized.toUpperCase()}`;
        btnUse.addEventListener("click", () => {
          savePerChatLang(normalized);
          showToast(`🎯 Đã chuyển ngôn ngữ trả lời sang ${detInfo.flag} ${detInfo.label}!`);
          hideTip();
        });
        $tipActions.appendChild(btnUse);
      }
    }
  }

  function renderVietnameseOutgoingTip(rect, res, { isPreview = false } = {}) {
    positionTip(rect);
    $tip.classList.add("open");
    const tInfo = getLangInfo(settings.targetLang);
    const aiUsed = isAiProvider(res.provider);
    if (isPreview) {
      $tipLang.textContent = `⚡ Tạm dịch (🇻🇳 → ${tInfo.flag} ${tInfo.label}) · 🧠 AI đang dịch...`;
      $tipText.textContent = `⚡ Tạm dịch: ${res.translatedText}`;
    } else {
      $tipLang.textContent = `${aiUsed ? "🧠 AI" : "⚡"} 🇻🇳 Tiếng Việt → ${tInfo.flag} ${tInfo.label}`;
      $tipText.textContent = aiUsed ? `🧠 AI: ${res.translatedText}` : res.translatedText;
    }
    $tipActions.innerHTML = "";
    const bCopy = document.createElement("button");
    bCopy.type = "button";
    bCopy.className = "ct-btn ct-btn-primary";
    bCopy.textContent = "📋 Copy bản dịch";
    bCopy.addEventListener("click", () => {
      navigator.clipboard?.writeText(res.translatedText).catch(() => {});
      showToast("📋 Đã copy!");
      hideTip();
    });
    $tipActions.appendChild(bCopy);
  }

  let selTimer = null;
  document.addEventListener("mouseup", (e) => {
    if (!settings.selectionPopup) return;
    if (isStudioPage() && settings.chatSitesOnly) return;
    if (e.target && e.target.closest?.("#chattrans-shadow-host")) return;
    if (isEditableElement(e.target)) return;

    if (selTimer) clearTimeout(selTimer);
    selTimer = setTimeout(async () => {
      const sel = window.getSelection();
      const text = (sel?.toString() || "").trim();
      if (!text || text.length < 2 || text.length > 1200) {
        hideTip();
        return;
      }
      if (!sel.rangeCount) return;
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (!rect || (rect.width === 0 && rect.height === 0)) return;

      const reqId = ++tipReqSeq;
      $tipLang.textContent = "⏳ Đang dịch...";
      $tipText.textContent = text.slice(0, 120) + (text.length > 120 ? "..." : "");
      $tipActions.innerHTML = "";
      $tipAi.style.display = "none";
      $tipAi.innerHTML = "";
      positionTip(rect);
      $tip.classList.add("open");

      const isVi = looksVietnamese(text);
      const sl = isVi ? "vi" : "auto";
      const tl = isVi ? settings.targetLang : "vi";
      const useAiForSel = isAiCurrentlyActive() && (isVi || settings.tokenSaverMode === false);
      const { formatted: ctx } = useAiForSel ? extractRecentChatContext(4) : { formatted: "" };
      const aiActive = useAiForSel;

      let aiSettled = false;
      const aiPromise = translateText(text, sl, tl, !useAiForSel, { chatContext: ctx });

      // Dual-Stage Instant Preview: if AI doesn't resolve from 0ms cache within 25ms, fire fast preview concurrently!
      if (aiActive) {
        setTimeout(() => {
          if (aiSettled || reqId !== tipReqSeq || !$tip.classList.contains("open")) return;
          translateText(text, sl, tl, true).then((fastRes) => {
            if (aiSettled || reqId !== tipReqSeq || !$tip.classList.contains("open")) return;
            if (!fastRes?.ok) return;
            if (isVi) {
              renderVietnameseOutgoingTip(rect, fastRes, { isPreview: true });
            } else {
              showTranslationTip(rect, text, fastRes, { isPreview: true });
            }
          });
        }, 25);
      }

      const res = await aiPromise;
      aiSettled = true;
      if (reqId !== tipReqSeq || !$tip.classList.contains("open")) return;

      if (isVi && res.ok) {
        renderVietnameseOutgoingTip(rect, res, { isPreview: false });
      } else {
        showTranslationTip(rect, text, res, { isPreview: false });
      }
    }, 150);
  });

  document.addEventListener("mousedown", (e) => {
    if (e.target && e.target.closest?.("#chattrans-shadow-host")) return;
    hideTip();
  });

  // Receive messages from background.js (context menu & Studio CRM sync)
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "SHOW_CONTEXT_TRANSLATION") {
      const rect = { left: window.innerWidth / 2 - 160, bottom: 80, top: 80, width: 100, height: 20 };
      showTranslationTip(rect, msg.original, msg.result);
    } else if (msg?.type === "APPLY_CRM_UPDATE" && isStudioPage()) {
      window.postMessage(
        {
          source: "CHATTRANS_EXTENSION",
          type: "APPLY_CRM_UPDATE",
          payload: msg.payload
        },
        "*"
      );
    } else if (msg?.type === "INGEST_RADAR_ROOMS" && isStudioPage()) {
      window.postMessage(
        {
          source: "CHATTRANS_EXTENSION",
          type: "INGEST_RADAR_ROOMS",
          rooms: msg.rooms || [],
          rawText: msg.rawText || ""
        },
        "*"
      );
    } else if (msg?.type === "UPDATE_INBOX_REPORT_ITEM" && isStudioPage()) {
      window.postMessage(
        {
          source: "CHATTRANS_EXTENSION",
          type: "UPDATE_INBOX_REPORT_ITEM",
          payload: msg.payload || {}
        },
        "*"
      );
    } else if (msg?.type === "CLEAR_INBOX_REPORT" && isStudioPage()) {
      window.postMessage(
        {
          source: "CHATTRANS_EXTENSION",
          type: "CLEAR_INBOX_REPORT"
        },
        "*"
      );
    } else if (msg?.type === "SYNC_INBOX_REPORT" && isStudioPage()) {
      const requestId = `inbox_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        window.removeEventListener("message", onReply);
        sendResponse({ ok: false, error: "Quá thời gian chờ Studio phản hồi." });
      }, 12000);
      const onReply = (ev) => {
        const d = ev.data;
        if (!d || d.source !== "OLYMPIC_TIKTOK_STUDIO" || d.type !== "SYNC_INBOX_REPORT_RESULT" || d.requestId !== requestId) {
          return;
        }
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        window.removeEventListener("message", onReply);
        sendResponse(d.result || { ok: false });
      };
      window.addEventListener("message", onReply);
      window.postMessage(
        {
          source: "CHATTRANS_EXTENSION",
          type: "SYNC_INBOX_REPORT",
          requestId,
          items: msg.items || [],
          ownIdols: msg.ownIdols || "",
          syncCrm: msg.syncCrm !== false
        },
        "*"
      );
      return true;
    }
  });

  // ===== Accurate Vietnamese Detector =====
  const STRICT_VI_CHAR_RE = /[ăđơưạảằắặẳẵầấậẩẫẹẻẽềếệểễịỉĩọỏồốộổỗờớợởỡụủũừứựửữỳỵỷỹ]/i;
  const VI_WORD_RE =
    /\b(không|của|những|được|người|nhưng|cũng|mình|nhiều|rất|quá|lắm|với|rồi|chưa|nhé|nha|vậy|zạy|luôn|hôm|cảm ơn|xin chào|bạn|anh|em|chị|ơi|thế|sao|gì|đâu|nào)\b/i;
  const NON_VI_LATIN_HINT_RE =
    /[¿¡ñçßğş]|(\b(que|para|con|por|una|los|las|del|muy|pero|como|más|está|eres|estoy|hola|gracias|mujer|hermosa|conozco|vous|avec|pour|mais|très|bonjour|merci|obrigado|obrigada|você|muito)\b)/i;

  function looksVietnamese(text) {
    const s = String(text || "").trim();
    if (!s) return false;
    if (STRICT_VI_CHAR_RE.test(s)) return true;
    if (NON_VI_LATIN_HINT_RE.test(s)) return false;
    const matches = s.match(new RegExp(VI_WORD_RE.source, "gi"));
    return Boolean(matches && matches.length >= 2);
  }

  function getChatBubbleSelectors() {
    const h = location.hostname.toLowerCase();
    if (h.includes("tiktok.com")) {
      if (isTikTokLivePage()) {
        return [
          '[data-e2e="chat-message"] [data-e2e="comment-text"]',
          '[data-e2e="chat-message"] span[class*="SpanComment"]'
        ];
      }
      return [
        '[data-e2e="chat-item"] p',
        '[data-e2e="message-item"] p',
        '[class*="DivTextContainer"] p',
        '[class*="PText"]'
      ];
    }
    if (h.includes("instagram.com") || h.includes("messenger.com") || h.includes("facebook.com")) {
      return ['div[role="row"] div[dir="auto"]'];
    }
    if (h.includes("x.com") || h.includes("twitter.com")) {
      return ['[data-testid="messageEntry"] [data-testid="tweetText"]'];
    }
    if (h.includes("telegram.org")) {
      return [
        ".message .translatable-message",
        ".text-content .translatable-message",
        ".bubble-content .message",
        ".Message .text-content"
      ];
    }
    if (h.includes("whatsapp.com")) {
      return ["span.selectable-text.copyable-text"];
    }
    if (h.includes("discord.com")) {
      return ['[id^="message-content-"]'];
    }
    if (h.includes("zalo.me")) {
      return [".text-message__container .text", ".card--text .text"];
    }
    return [];
  }

  function shouldSkipDuplicateWrapperNode(node) {
    if (!node || node.nodeType !== 1) return true;
    // IG & Messenger & Facebook: skip outer div[dir="auto"] wrappers that contain a nested child div[dir="auto"]
    if (node.matches?.('div[dir="auto"]') && node.querySelector('div[dir="auto"]')) {
      return true;
    }
    // Telegram WebK: skip outer .message container if inner .translatable-message exists
    if (node.matches?.(".message") && node.querySelector?.(".translatable-message")) {
      return true;
    }
    // TikTok LIVE: skip outer comment node if it contains an inner comment-text / SpanComment node
    if (
      isTikTokLivePage() &&
      node.querySelector?.('[data-e2e="comment-text"], span[class*="SpanComment"]')
    ) {
      return true;
    }
    return false;
  }

  // ===== Speaker Attribution ([Them] vs [Me]) =====
  function findChatScrollContainer(node, row) {
    let el = (row || node)?.parentElement;
    let fallbackWide = null;
    if (row) {
      const rr = row.getBoundingClientRect();
      if (rr.width >= 200) fallbackWide = row;
    }
    while (el && el !== document.body && el !== document.documentElement) {
      const r = el.getBoundingClientRect();
      if (r.width >= 200) {
        if (!fallbackWide) fallbackWide = el;
        try {
          const oy = window.getComputedStyle(el).overflowY;
          if (
            oy === "auto" ||
            oy === "scroll" ||
            oy === "overlay" ||
            el.matches?.('[data-e2e="chat-list"], [role="grid"], [role="log"], [data-testid="DmScrollerContainer"]')
          ) {
            return el;
          }
        } catch {
          // ignore
        }
      }
      el = el.parentElement;
    }
    return fallbackWide;
  }

  function classifyBubbleSpeaker(node) {
    if (!node || node.nodeType !== 1) return "unknown";
    const h = location.hostname.toLowerCase();

    // 1. TikTok LIVE stream chat: always incoming viewers ("them")
    if (isTikTokLivePage()) {
      return "them";
    }

    // 2. WhatsApp Web
    if (node.closest(".message-out")) return "me";
    if (node.closest(".message-in")) return "them";

    // 3. Telegram Web
    if (node.closest(".is-out, .own")) return "me";
    if (node.closest(".is-in")) return "them";

    // 4. Zalo Web
    if (h.includes("zalo.me") && node.closest(".chat-message.me, .me")) return "me";

    // 5. Discord aligns all messages on the left regardless of speaker
    if (h.includes("discord.com")) return "unknown";

    // 6. TikTok DM / Instagram / Messenger / Facebook / X (Twitter)
    const row = node.closest(
      '[data-e2e="chat-item"], [data-e2e="message-item"], div[role="row"], [data-testid="messageEntry"]'
    );

    let cur = node.parentElement;
    for (let depth = 0; cur && depth < 7; depth++) {
      try {
        if (window.getComputedStyle(cur).flexDirection === "row-reverse") {
          return "me";
        }
      } catch {
        // ignore
      }
      if (cur === row) break;
      cur = cur.parentElement;
    }
    if (row) {
      try {
        if (window.getComputedStyle(row).flexDirection === "row-reverse") {
          return "me";
        }
      } catch {
        // ignore
      }
    }

    const container = findChatScrollContainer(node, row);
    if (container) {
      const bubbleRect = node.getBoundingClientRect();
      const containerRect = container.getBoundingClientRect();
      if (bubbleRect.width > 0 && containerRect.width > 0) {
        const bubbleCenter = bubbleRect.left + bubbleRect.width / 2;
        const containerCenter = containerRect.left + containerRect.width / 2;
        if (bubbleCenter > containerCenter + 22) return "me";
        if (bubbleCenter < containerCenter - 10) return "them";
      }
    }

    return "unknown";
  }

  function extractTikTokLiveAuthor(node) {
    const wrap = node.closest?.('[data-e2e="chat-message"]');
    if (!wrap) return "";
    const authorEl = wrap.querySelector(
      '[data-e2e="message-owner-name"], [class*="SpanNickName"], [class*="NickName"], a[href*="/@"]'
    );
    if (!authorEl || authorEl === node || node.contains(authorEl)) return "";
    const raw = (authorEl.textContent || "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/^@+/, "")
      .replace(/:$/, "")
      .trim();
    return raw.slice(0, 32);
  }

  function ensureInlineSubStyles() {
    if (document.getElementById("chattrans-page-style")) return;
    const style = document.createElement("style");
    style.id = "chattrans-page-style";
    style.textContent = `
      @keyframes ctShimmer {
        0% { background-position: -200% 0; }
        100% { background-position: 200% 0; }
      }
      @keyframes ctFadeSub {
        from { opacity: 0; transform: translateY(2px); }
        to { opacity: 1; transform: translateY(0); }
      }
      .chattrans-inline-sub {
        margin-top: 4px;
        padding: 4px 8px;
        border-radius: 7px;
        font-size: 11.5px;
        line-height: 1.38;
        font-weight: 500;
        background: rgba(14, 165, 233, 0.13);
        color: #0369a1;
        border-left: 2.5px solid #0ea5e9;
        animation: ctFadeSub 0.16s ease-out;
        word-break: break-word;
      }
      .chattrans-inline-sub.ct-dark {
        background: rgba(56, 189, 248, 0.16);
        color: #bae6fd;
        border-left-color: #38bdf8;
      }
      .chattrans-inline-sub.ct-me {
        background: rgba(16, 185, 129, 0.14);
        color: #065f46;
        border-left-color: #10b981;
      }
      .chattrans-inline-sub.ct-me.ct-dark {
        background: rgba(15, 23, 42, 0.36);
        color: #ecfdf5;
        border-left-color: #34d399;
      }
      .chattrans-inline-sub.ct-loading {
        background: linear-gradient(90deg, rgba(148,163,184,0.14) 25%, rgba(56,189,248,0.22) 50%, rgba(148,163,184,0.14) 75%);
        background-size: 200% 100%;
        animation: ctShimmer 1.2s infinite linear;
        color: #64748b;
        border-left-color: #94a3b8;
        font-style: italic;
      }
      .chattrans-inline-sub.ct-dark.ct-loading {
        background: linear-gradient(90deg, rgba(15,23,42,0.28) 25%, rgba(56,189,248,0.28) 50%, rgba(15,23,42,0.28) 75%);
        background-size: 200% 100%;
        color: #e2e8f0;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function parseCssLuminance(colorStr) {
    const m = String(colorStr || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    if (!m) return null;
    const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
    if (alpha < 0.12) return null;
    return (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255;
  }

  function isDarkPage() {
    try {
      const lum =
        parseCssLuminance(getComputedStyle(document.body).backgroundColor) ??
        parseCssLuminance(getComputedStyle(document.documentElement).backgroundColor);
      if (lum === null) {
        return window.matchMedia?.("(prefers-color-scheme: dark)").matches || false;
      }
      return lum < 0.45;
    } catch {
      return false;
    }
  }

  function isDarkBubbleSurface(node, pageDarkFallback) {
    try {
      // Outgoing gradient/blue/purple bubbles (IG, Messenger, TikTok, X) use bright/white text even when bg is gradient
      const textLum = parseCssLuminance(getComputedStyle(node).color);
      if (textLum !== null && textLum > 0.74) {
        return true;
      }
      let cur = node;
      for (let d = 0; cur && cur !== document.body && d < 6; d++) {
        const bgLum = parseCssLuminance(getComputedStyle(cur).backgroundColor);
        if (bgLum !== null) {
          return bgLum < 0.48;
        }
        cur = cur.parentElement;
      }
    } catch {
      // ignore
    }
    return pageDarkFallback;
  }

  function getRawNodeTextWithoutSub(node) {
    const clone = node.cloneNode(true);
    clone
      .querySelectorAll?.(".chattrans-inline-sub, .MessageMeta, .time, .reactions, .Reactions")
      .forEach((el) => el.remove());
    return (clone.innerText || clone.textContent || "").trim();
  }

  function extractRecentChatContext(maxLines = 8) {
    const selectors = getChatBubbleSelectors();
    if (!selectors.length) return { formatted: "", lastThemText: "" };
    const isLive = isTikTokLivePage();
    const nodes = Array.from(document.querySelectorAll(selectors.join(",")));
    const lines = [];
    let lastThemText = "";
    let lastNonMeFallback = "";

    for (const node of nodes) {
      if (node.closest("#chattrans-shadow-host") || isEditableElement(node)) continue;
      if (shouldSkipDuplicateWrapperNode(node)) continue;
      const t = getRawNodeTextWithoutSub(node);
      if (t.length < 2 || t.length > 260) continue;
      if (/^[\d\s:.,/+-]+$/.test(t)) continue;
      const clean = t.replace(/\s+/g, " ").trim().slice(0, 120);
      const speaker = classifyBubbleSpeaker(node);
      let prefix = "[Them]";
      if (speaker === "me") {
        prefix = "[Me]";
      } else if (isLive) {
        const viewer = extractTikTokLiveAuthor(node);
        prefix = viewer ? `[@${viewer}]` : "[Them]";
      }
      lines.push(`${prefix}: ${clean}`);
      if (speaker === "them") {
        lastThemText = clean;
      } else if (speaker !== "me" && !looksVietnamese(clean)) {
        lastNonMeFallback = clean;
      }
    }

    const tail = lines.slice(-maxLines);
    return {
      formatted: tail.join("\n"),
      lastThemText: lastThemText || lastNonMeFallback
    };
  }

  let activeBatchFlushes = 0;
  const MAX_CONCURRENT_BATCHES = 2;

  function renderSingleBubbleSubtitle(it, res, opts = {}) {
    if (!document.contains(it.node) || getRawNodeTextWithoutSub(it.node) !== it.text) {
      it.placeholder?.remove();
      delete it.node.dataset.chattransSrc;
      delete it.node.dataset.chattransObserved;
      return "recycled";
    }
    const invalid =
      !res?.ok ||
      !res.translatedText ||
      res.detectedLang === "vi" ||
      res.translatedText.trim().toLowerCase() === it.text.toLowerCase();

    if (invalid) {
      if (res?.detectedLang === "vi" && looksVietnamese(it.text)) {
        it.subtitleEl?.remove();
        it.placeholder?.remove();
        return "invalid";
      }
      // Keep loading placeholder during Stage 1 preview on slang ("wyd", "wkwk") so layout doesn't flash;
      // and NEVER erase an already-rendered valid Stage 1 subtitle if Stage 2 AI times out!
      if (!opts.isPreview && !it.hasRenderedValid) {
        it.placeholder?.remove();
        if (it.subtitleEl?.classList.contains("ct-loading")) {
          it.subtitleEl.remove();
        }
      }
      return "invalid";
    }

    const norm = res.detectedLang
      ? res.detectedLang.startsWith("zh")
        ? "zh-CN"
        : res.detectedLang.split("-")[0]
      : "";
    if (
      it.speaker !== "me" &&
      !isTikTokLivePage() &&
      norm &&
      norm !== "vi" &&
      LANG_MAP.has(norm.toLowerCase()) &&
      it.text.length >= 12
    ) {
      const cid = detectActiveContact() || activeContactId;
      const existingProfile = findContactEntry(cid);
      const shouldAutoLockNewContact =
        settings.rememberContactLang && cid && !existingProfile?.lang;
      if (shouldAutoLockNewContact || (settings.autoAdaptLang && it.text.length >= 20)) {
        if (norm !== settings.targetLang || shouldAutoLockNewContact) {
          savePerChatLang(norm);
        }
      }
    }

    const sub = it.subtitleEl || it.placeholder || document.createElement("div");
    it.subtitleEl = sub;
    it.hasRenderedValid = true;
    it.placeholder = null;
    const roleCls = it.speaker === "me" ? " ct-me" : "";
    sub.className = `chattrans-inline-sub${roleCls}${it.surfaceDark ? " ct-dark" : ""}`;
    const info = getLangInfo(res.detectedLang);
    const viaIcon = isAiProvider(res.provider) ? "🧠" : "⚡";
    sub.textContent =
      it.speaker === "me"
        ? `${viaIcon} [Mình gửi · ${info.flag}] ${res.translatedText}`
        : `${viaIcon} [${info.flag} ${info.label}] ${res.translatedText}`;
    if (!sub.parentNode && document.contains(it.node)) {
      it.node.appendChild(sub);
    }
    return "ok";
  }

  async function flushVisibleQueue() {
    if (
      !settings.autoTranslateChat ||
      activeBatchFlushes >= MAX_CONCURRENT_BATCHES ||
      !visibleQueue.length
    ) {
      return;
    }
    ensureInlineSubStyles();
    const pageDark = isDarkPage();

    const batchItems = visibleQueue.splice(0, 10).filter((it) => {
      if (!document.contains(it.node)) return false;
      // Verify node wasn't recycled before flush
      return getRawNodeTextWithoutSub(it.node) === it.text;
    });
    if (!batchItems.length) return;

    activeBatchFlushes++;
    // If more items are waiting and a second slot is free, kick off parallel flush immediately!
    if (visibleQueue.length && activeBatchFlushes < MAX_CONCURRENT_BATCHES) {
      setTimeout(flushVisibleQueue, 5);
    }

    const networkIndices = [];

    for (let i = 0; i < batchItems.length; i++) {
      const it = batchItems[i];
      it.surfaceDark = isDarkBubbleSurface(it.node, pageDark);
      const memHit = it.speaker === "me" ? sentViMemory.get(normalizeSentKey(it.text)) : null;
      if (memHit) {
        renderSingleBubbleSubtitle(it, { ok: true, ...memHit });
        continue;
      }
      networkIndices.push(i);
      const existingSub = it.node.querySelector(".chattrans-inline-sub");
      if (existingSub) {
        it.subtitleEl = existingSub;
        continue;
      }
      const ph = document.createElement("div");
      const roleCls = it.speaker === "me" ? " ct-me" : "";
      ph.className = `chattrans-inline-sub ct-loading${roleCls}${it.surfaceDark ? " ct-dark" : ""}`;
      ph.textContent = "⏳ Đang dịch...";
      it.placeholder = ph;
      it.subtitleEl = ph;
      it.node.appendChild(ph);
    }

    try {
      if (!networkIndices.length) return;

      const { formatted: ctx } = extractRecentChatContext(8);
      const netPayload = networkIndices.map((idx) => ({
        text: batchItems[idx].text,
        speaker: batchItems[idx].speaker
      }));
      const useDualStageAi = isAiCurrentlyActive() && settings.aiAutoChat !== false;
      let aiFinished = false;

      // Stage 1 (~90ms): Multiplexed single-request fast translation so every bubble renders almost instantly!
      if (useDualStageAi) {
        batchAutoTranslate(netPayload, ctx, { preferFast: true })
          .then((fastBatch) => {
            if (aiFinished || !fastBatch?.ok || !Array.isArray(fastBatch.results)) return;
            for (let k = 0; k < networkIndices.length; k++) {
              const fastRes = fastBatch.results[k];
              if (fastRes?.ok && fastRes.translatedText) {
                renderSingleBubbleSubtitle(batchItems[networkIndices[k]], fastRes, { isPreview: true });
              }
            }
          })
          .catch(() => {});
      }

      // Stage 2 (or primary fast batch when AI is off): Full context-aware AI batch upgrade
      const batch = await batchAutoTranslate(netPayload, ctx, { preferFast: !useDualStageAi });
      aiFinished = true;

      if (!batch?.ok || !Array.isArray(batch.results)) {
        if (batch?.error && /tải lại Extension|F5|Extension context/i.test(batch.error)) {
          showToast("🔄 Extension vừa cập nhật — bấm F5 để tiếp tục dịch!", {
            duration: 9000,
            actionLabel: "🔄 F5 ngay",
            onAction: () => location.reload()
          });
        }
        for (const idx of networkIndices) {
          const it = batchItems[idx];
          if (it.subtitleEl?.classList.contains("ct-loading")) {
            it.subtitleEl.remove();
            delete it.node.dataset.chattransSrc;
            delete it.node.dataset.chattransObserved;
          }
        }
        return;
      }

      let needsRescanForRecycled = false;
      for (let k = 0; k < networkIndices.length; k++) {
        const it = batchItems[networkIndices[k]];
        const status = renderSingleBubbleSubtitle(it, batch.results[k]);
        if (status === "recycled") {
          needsRescanForRecycled = true;
        }
      }

      if (needsRescanForRecycled) {
        queueScan(50);
      }
    } finally {
      activeBatchFlushes = Math.max(0, activeBatchFlushes - 1);
      if (visibleQueue.length) {
        if (visibleFlushTimer) clearTimeout(visibleFlushTimer);
        visibleFlushTimer = setTimeout(flushVisibleQueue, 25);
      }
    }
  }

  function hasNonAsciiScript(str) {
    return /[\u0600-\u06FF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/.test(str);
  }

  function enqueueBubbleForTranslation(node) {
    if (!node || !document.contains(node)) return;
    if (node.closest("#chattrans-shadow-host") || isEditableElement(node)) return;
    if (shouldSkipDuplicateWrapperNode(node)) return;

    const text = getRawNodeTextWithoutSub(node);
    const minLen = hasNonAsciiScript(text) ? 1 : 2;
    if (text.length < minLen) {
      delete node.dataset.chattransObserved;
      return;
    }
    if (node.dataset.chattransSrc === text) return;
    node.dataset.chattransSrc = text;

    if (text.length > 600) return;
    if (/^[\d\s:.,/+-]+$/.test(text)) return;
    if (/^(ok|okay|oki)$/i.test(text)) return;
    if (/^https?:\/\//i.test(text)) return;
    if (looksVietnamese(text)) return;

    const speaker = classifyBubbleSpeaker(node) === "me" ? "me" : "them";
    visibleQueue.push({ node, text, speaker, placeholder: null });
    if (visibleFlushTimer) clearTimeout(visibleFlushTimer);
    visibleFlushTimer = setTimeout(flushVisibleQueue, 35);
  }

  function scanChatMessages() {
    if (!settings.autoTranslateChat) return;
    const selectors = getChatBubbleSelectors();
    if (!selectors.length) return;

    syncActiveContact(false);
    const nodes = document.querySelectorAll(selectors.join(","));
    for (const node of nodes) {
      if (node.closest("#chattrans-shadow-host") || isEditableElement(node)) continue;
      if (shouldSkipDuplicateWrapperNode(node)) continue;

      const currentRawText = getRawNodeTextWithoutSub(node);

      // SPA virtualized DOM recycling fix: if node text changed since last translation, reset & re-translate!
      if (node.dataset.chattransSrc !== undefined && currentRawText !== node.dataset.chattransSrc) {
        node.querySelectorAll(".chattrans-inline-sub").forEach((el) => el.remove());
        delete node.dataset.chattransSrc;
        delete node.dataset.chattransObserved;
        bubbleIntersectObserver?.unobserve(node);
      }

      const minLen = hasNonAsciiScript(currentRawText) ? 1 : 2;
      if (currentRawText.length < minLen) continue;
      if (node.dataset.chattransObserved === "1" || node.dataset.chattransSrc === currentRawText) continue;

      node.dataset.chattransObserved = "1";
      if (bubbleIntersectObserver) {
        bubbleIntersectObserver.observe(node);
      } else {
        enqueueBubbleForTranslation(node);
      }
    }
  }

  function queueScan(delay = 65) {
    if (autoScanTimer) clearTimeout(autoScanTimer);
    autoScanTimer = setTimeout(() => {
      if (document.visibilityState === "hidden" && typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(() => scanChatMessages(), { timeout: 250 });
      } else {
        scanChatMessages();
      }
    }, delay);
  }

  function startAutoChatObserver() {
    stopAutoChatObserver();
    ensureInlineSubStyles();
    const selectors = getChatBubbleSelectors();
    if (selectors.length) {
      document.querySelectorAll(selectors.join(",")).forEach((n) => {
        if (!n.querySelector?.(".chattrans-inline-sub")) {
          delete n.dataset.chattransObserved;
          delete n.dataset.chattransSrc;
        }
      });
    }
    if (typeof IntersectionObserver === "function") {
      bubbleIntersectObserver = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            bubbleIntersectObserver?.unobserve(entry.target);
            enqueueBubbleForTranslation(entry.target);
          }
        },
        { rootMargin: "220px 0px" }
      );
    }
    scanChatMessages();
    autoObserver = new MutationObserver((mutations) => {
      let shouldRescan = false;
      for (const m of mutations) {
        if (m.type === "characterData") {
          const p = m.target?.parentElement;
          if (p && !p.closest("#chattrans-shadow-host") && !p.closest(".chattrans-inline-sub")) {
            shouldRescan = true;
            break;
          }
        } else if (m.addedNodes && m.addedNodes.length) {
          for (const n of m.addedNodes) {
            if (n.nodeType !== 1) continue;
            if (n.id === "chattrans-shadow-host" || n.classList?.contains("chattrans-inline-sub")) continue;
            shouldRescan = true;
            break;
          }
          if (shouldRescan) break;
        }
      }
      if (shouldRescan) queueScan(55);
    });
    autoObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
  }

  function stopAutoChatObserver() {
    if (autoObserver) {
      autoObserver.disconnect();
      autoObserver = null;
    }
    if (bubbleIntersectObserver) {
      bubbleIntersectObserver.disconnect();
      bubbleIntersectObserver = null;
    }
    if (autoScanTimer) {
      clearTimeout(autoScanTimer);
      autoScanTimer = null;
    }
    if (visibleFlushTimer) {
      clearTimeout(visibleFlushTimer);
      visibleFlushTimer = null;
    }
    visibleQueue = [];
  }

  // ===== TikTok URL Hash `#ct_vip=...` Ingestion =====
  function ingestVipHashFromUrl() {
    if (!location.hostname.toLowerCase().includes("tiktok.com")) return false;
    const hash = String(location.hash || "");
    const match = hash.match(/(?:^|[#&])ct_vip=([A-Za-z0-9_-]+)/);
    if (!match || !match[1]) return false;

    let rawDossier = null;
    try {
      rawDossier = decodeBase64UrlUtf8Json(match[1]);
    } catch {
      return false;
    }
    if (!rawDossier || typeof rawDossier !== "object") return false;

    const cleanU = String(rawDossier.u || rawDossier.username || "")
      .trim()
      .replace(/^@+/, "")
      .toLowerCase();
    if (!cleanU) return false;

    const vipKey = `tiktok:@${cleanU}`;
    const existing = vipDossiers[vipKey];
    const normalized = {
      key: vipKey,
      uid: String(rawDossier.uid || existing?.uid || "").trim(),
      u: cleanU,
      n: String(rawDossier.n || existing?.n || cleanU).trim(),
      lv: Number(rawDossier.lv ?? existing?.lv ?? 0) || 0,
      coins: Number(rawDossier.coins ?? existing?.coins ?? 0) || 0,
      gift: String(rawDossier.gift ?? existing?.gift ?? "").trim(),
      idols: Array.isArray(rawDossier.idols)
        ? rawDossier.idols.join(", ")
        : String(rawDossier.idols ?? existing?.idols ?? "").trim(),
      cc: String(rawDossier.cc ?? existing?.cc ?? "").trim().toUpperCase(),
      gender: String(rawDossier.gender ?? existing?.gender ?? "").trim(),
      bio: String(rawDossier.bio ?? existing?.bio ?? "").trim(),
      note: String(rawDossier.note || existing?.note || "").trim(),
      aiInsight:
        rawDossier.aiInsight && typeof rawDossier.aiInsight === "object"
          ? rawDossier.aiInsight
          : rawDossier.ai_insight && typeof rawDossier.ai_insight === "object"
            ? rawDossier.ai_insight
            : existing?.aiInsight || null,
      contacted: Boolean(existing?.contacted),
      ts: Number(rawDossier.ts) || Date.now()
    };

    vipDossiers[vipKey] = normalized;
    if (normalized.note) {
      updateContactEntry(vipKey, { note: normalized.note });
    }

    // Persist to background storage
    try {
      chrome.runtime.sendMessage({ type: "SAVE_VIP_DOSSIER", payload: normalized }, () => {
        void chrome.runtime?.lastError;
      });
    } catch {
      // ignore
    }

    // Cleanly strip #ct_vip=... from URL without page reload
    try {
      const strippedHash = hash
        .replace(/([#&])ct_vip=[A-Za-z0-9_-]+/, (_m, sep) => (sep === "#" ? "#" : ""))
        .replace(/^#&/, "#")
        .replace(/^#$/, "");
      const cleanUrl = location.pathname + location.search + strippedHash;
      history.replaceState(history.state, "", cleanUrl);
    } catch {
      // ignore
    }

    // Auto-map country code -> target language & open Drawer showing VIP HUD Card!
    const mappedLang = mapCountryCodeToLang(normalized.cc, `${normalized.n} ${normalized.bio}`);
    activeContactId = vipKey;
    savePerChatLang(mappedLang, { saveForContact: true, explicitContactId: vipKey });
    toggleDrawer(true);
    const info = getLangInfo(mappedLang);
    showToast(`👑 Đã nạp Hồ sơ Đại Gia @${cleanU} · ${info.flag} ${info.label}`);
    return true;
  }

  window.addEventListener("hashchange", () => {
    ingestVipHashFromUrl();
  });

  // ===== Load Settings & Watch Changes =====
  chrome.storage.sync.get(settings, (stored) => {
    chrome.storage.local.get(
      {
        geminiApiKey: "",
        groqApiKey: "",
        xkiroApiKey: "",
        kiroAwsApiKey: "",
        [CONTACT_LANG_KEY]: {},
        [CONTACTS_V2_KEY]: {},
        [VIP_DOSSIERS_KEY]: {}
      },
      (localCfg) => {
        hydrateContactsStorage(localCfg?.[CONTACT_LANG_KEY], localCfg?.[CONTACTS_V2_KEY]);
        if (localCfg?.[VIP_DOSSIERS_KEY] && typeof localCfg[VIP_DOSSIERS_KEY] === "object") {
          vipDossiers = localCfg[VIP_DOSSIERS_KEY];
        }
        settings = {
          ...settings,
          ...stored,
          hasGeminiKey: Boolean(String(localCfg.geminiApiKey || "").trim()),
          hasGroqKey: Boolean(String(localCfg.groqApiKey || "").trim()),
          hasXkiroKey: Boolean(String(localCfg.xkiroApiKey || "").trim()),
          hasKiroAwsKey: Boolean(String(localCfg.kiroAwsApiKey || "").trim())
        };
        loadPerChatLang();
        const openedByVipHash = ingestVipHashFromUrl();
        syncDockUI();
        if (!openedByVipHash && settings.keepDrawerOpen && !isStudioPage() && (!settings.chatSitesOnly || isChatWebsite())) {
          toggleDrawer(true);
        }
        if (settings.autoTranslateChat && isChatWebsite()) {
          startAutoChatObserver();
        }
      }
    );
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local") {
      if (changes.geminiApiKey) {
        settings.hasGeminiKey = Boolean(String(changes.geminiApiKey.newValue || "").trim());
        syncDockUI();
      }
      if (changes.groqApiKey) {
        settings.hasGroqKey = Boolean(String(changes.groqApiKey.newValue || "").trim());
        syncDockUI();
      }
      if (changes.xkiroApiKey) {
        settings.hasXkiroKey = Boolean(String(changes.xkiroApiKey.newValue || "").trim());
        syncDockUI();
      }
      if (changes.kiroAwsApiKey) {
        settings.hasKiroAwsKey = Boolean(String(changes.kiroAwsApiKey.newValue || "").trim());
        syncDockUI();
      }
      if (changes[CONTACTS_V2_KEY]?.newValue || changes[CONTACT_LANG_KEY]?.newValue) {
        hydrateContactsStorage(
          changes[CONTACT_LANG_KEY]?.newValue || contactLangMap,
          changes[CONTACTS_V2_KEY]?.newValue || contactsMap
        );
        syncDockUI();
      }
      if (changes[VIP_DOSSIERS_KEY]?.newValue && typeof changes[VIP_DOSSIERS_KEY].newValue === "object") {
        vipDossiers = changes[VIP_DOSSIERS_KEY].newValue;
        renderVipHudCard();
      }
      return;
    }
    if (area !== "sync") return;
    for (const [k, v] of Object.entries(changes)) {
      if (
        k === "targetLang" &&
        (sessionStorage.getItem(conversationKey()) || findContactEntry(activeContactId)?.lang)
      ) {
        continue;
      }
      settings[k] = v.newValue;
    }
    syncDockUI();
    if (settings.autoTranslateChat && isChatWebsite()) {
      startAutoChatObserver();
    } else {
      stopAutoChatObserver();
    }
  });
})();
