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

    <!-- Toast -->
    <div id="ct-toast" class="ct-toast"></div>
  `;

  const $dock = shadow.getElementById("ct-dock");
  const $fabBtn = shadow.getElementById("ct-fab-btn");
  const $drawer = shadow.getElementById("ct-drawer");
  const $drawerHead = shadow.getElementById("ct-drawer-head");
  const $btnHarvestLive = shadow.getElementById("ct-harvest-live");
  const $btnCloseDrawer = shadow.getElementById("ct-close-drawer");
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
  chrome.runtime.onMessage.addListener((msg) => {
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
