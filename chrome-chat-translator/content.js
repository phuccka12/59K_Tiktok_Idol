/* ChatTrans — In-Page 2-Way Multinational Chat Translator (Content Script) */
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

  let settings = {
    myLang: "vi",
    targetLang: "en",
    selectionPopup: true,
    autoTranslateChat: false,
    showFloatingDock: true,
    showInputQuickBtn: true,
    rememberContactLang: true,
    chatSitesOnly: true,
    autoAdaptLang: false,
    useGemini: true,
    aiTone: "friendly",
    dockAnchor: "bottom-right",
    dockCustomPos: null,
    drawerCustomPos: null,
    keepDrawerOpen: false,
    hasGeminiKey: false
  };

  function isChatWebsite() {
    const h = location.hostname.toLowerCase();
    return (
      h.includes("tiktok.com") ||
      h.includes("instagram.com") ||
      h.includes("telegram.org") ||
      h.includes("whatsapp.com") ||
      h.includes("messenger.com") ||
      h.includes("discord.com") ||
      h.includes("x.com") ||
      h.includes("twitter.com") ||
      h.includes("zalo.me") ||
      h.includes("shopee.")
    );
  }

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
  let lastUndoState = null; // { el, text }
  let scratchSeq = 0;

  const CONTACT_LANG_KEY = "chattrans_contact_langs_v1";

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
      const uidEl =
        document.querySelector('[data-e2e="chat-uniqueid"]') ||
        document.querySelector('[class*="PUniqueId"]') ||
        document.querySelector('[class*="DivChatHeader"] a[href*="/@"]');
      if (uidEl) {
        const txt = cleanId(uidEl.textContent || uidEl.getAttribute("href")?.match(/@([^/?#]+)/)?.[1]);
        if (txt) return `tiktok:${txt.startsWith("@") ? txt : "@" + txt}`;
      }
      const nickEl = document.querySelector('[data-e2e="chat-nickname"], [class*="DivChatHeader"] [class*="Nickname"]');
      if (nickEl) {
        const txt = cleanId(nickEl.textContent);
        if (txt) return `tiktok:${txt}`;
      }
    } else if (h.includes("instagram.com")) {
      const header = document.querySelector('main header a[href^="/"], main header h2, main header span[dir="auto"]');
      const txt = cleanId(header?.textContent);
      if (txt) return `ig:${txt}`;
    } else if (h.includes("web.telegram.org")) {
      const title = document.querySelector(".ChatInfo .title, .top .peer-title, .chat-info .peer-title");
      const txt = cleanId(title?.textContent);
      if (txt) return `tg:${txt}`;
    } else if (h.includes("web.whatsapp.com")) {
      const title = document.querySelector('#main header span[dir="auto"][title], #main header span[dir="auto"]');
      const txt = cleanId(title?.textContent);
      if (txt) return `wa:${txt}`;
    } else if (h.includes("messenger.com") || h.includes("facebook.com")) {
      const title = document.querySelector('div[role="main"] h2 span, div[role="main"] a[role="link"] span');
      const txt = cleanId(title?.textContent);
      if (txt) return `fb:${txt}`;
    } else if (h.includes("discord.com")) {
      const title = document.querySelector('h1[class*="title"], [class*="header"] h1');
      const txt = cleanId(title?.textContent);
      if (txt) return `dc:${txt}`;
    }
    return "";
  }

  function persistContactLangMap() {
    try {
      if (!chrome?.runtime?.id) return;
      const entries = Object.entries(contactLangMap);
      if (entries.length > 500) {
        contactLangMap = Object.fromEntries(entries.slice(-500));
      }
      chrome.storage.local.set({ [CONTACT_LANG_KEY]: contactLangMap }, () => {
        void chrome.runtime?.lastError;
      });
    } catch {
      // ignore
    }
  }

  function loadPerChatLang() {
    activeContactId = detectActiveContact();
    if (settings.rememberContactLang && activeContactId && contactLangMap[activeContactId]) {
      const saved = contactLangMap[activeContactId];
      if (LANG_MAP.has(saved.toLowerCase())) {
        settings.targetLang = saved;
        return;
      }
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

  function savePerChatLang(code, { saveForContact = true } = {}) {
    settings.targetLang = code;
    try {
      sessionStorage.setItem(conversationKey(), code);
    } catch {
      // ignore
    }
    if (saveForContact && settings.rememberContactLang) {
      const cid = detectActiveContact() || activeContactId;
      if (cid) {
        activeContactId = cid;
        contactLangMap[cid] = code;
        persistContactLangMap();
      }
    }
    syncDockUI();
    updateInputPill();
  }

  function syncActiveContact(notify = false) {
    const cid = detectActiveContact();
    if (!cid || cid === activeContactId) return;
    activeContactId = cid;
    if (settings.rememberContactLang && contactLangMap[cid]) {
      const saved = contactLangMap[cid];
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
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          {
            type: "TRANSLATE",
            text,
            sourceLang,
            targetLang,
            preferFast,
            chatContext: opts.chatContext || "",
            bypassCache: Boolean(opts.bypassCache)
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

  function batchAutoTranslate(texts, chatContext = "") {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          { type: "BATCH_AUTO_TRANSLATE", texts, chatContext },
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

  function suggestReplies(clientText, targetLang, chatContext = "") {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          { type: "SUGGEST_REPLIES", text: clientText, targetLang, chatContext },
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

  // ===== Editable Input Helpers (Works with TikTok/IG/WhatsApp/Telegram) =====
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

    // ContentEditable (TikTok DM, Instagram DM, WhatsApp Web, Telegram Web, Messenger)
    try {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(el);
      sel.removeAllRanges();
      sel.addRange(range);

      // Method 1: execCommand('insertText') — respected natively by Lexical, Draft.js, ProseMirror, WhatsApp
      const ok = document.execCommand("insertText", false, newText);
      if (ok && getEditableText(el).trim() === newText.trim()) {
        return true;
      }

      // Method 2: Synthetic ClipboardEvent paste (very reliable for Lexical / TikTok / IG)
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

      // Method 3: Direct fallback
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

    // Common chat box selectors across TikTok, Instagram, Telegram, WhatsApp, Messenger
    const selectors = [
      '[data-e2e="message-input-area"] [contenteditable="true"]',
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

      /* Ultra-compact Floating Bubble (ONLY 1 small circle when drawer is closed!) */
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
      .ct-btn-active {
        background: #0284c7;
        color: #ffffff;
      }

      /* Quick Panel Drawer */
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
        width: 356px;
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
        display: none;
        max-width: 110px;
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
      /* Inline Quick-Translate Floating Pill beside focused chat input */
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
        gap: 3px;
      }
      .ct-pos-btn {
        border: 1px solid rgba(148, 163, 184, 0.25);
        background: rgba(15, 23, 42, 0.6);
        color: #94a3b8;
        border-radius: 6px;
        padding: 2px 5px;
        font-size: 10px;
        font-weight: 700;
        cursor: pointer;
        line-height: 1.2;
      }
      .ct-pos-btn:hover, .ct-pos-btn.active {
        background: rgba(14, 165, 233, 0.25);
        border-color: #38bdf8;
        color: #ffffff;
      }
      .ct-title {
        font-size: 13px;
        font-weight: 800;
        display: flex;
        align-items: center;
        gap: 6px;
        white-space: nowrap;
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
      .ct-body { padding: 12px; display: flex; flex-direction: column; gap: 10px; max-height: 70vh; overflow-y: auto; }
      .ct-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
      .ct-textarea {
        width: 100%;
        min-height: 64px;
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
        min-height: 40px;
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
        padding: 7px 10px;
        border-radius: 10px;
        background: #1e293b;
        font-size: 11.5px;
        cursor: pointer;
      }
      .ct-switch input { accent-color: #0ea5e9; width: 15px; height: 15px; cursor: pointer; }
      .ct-hint {
        font-size: 10.5px;
        color: #94a3b8;
        text-align: center;
        padding-top: 2px;
      }

      /* Selection Floating Tooltip */
      .ct-tip {
        position: fixed;
        display: none;
        flex-direction: column;
        gap: 6px;
        max-width: 340px;
        min-width: 210px;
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
      .ct-ai-card-label { font-size: 10px; font-weight: 800; color: #d8b4fe; text-transform: uppercase; }
      .ct-ai-card-reply { font-size: 12px; font-weight: 600; color: #ffffff; margin-top: 2px; }
      .ct-ai-card-vi { font-size: 10.5px; color: #cbd5e1; margin-top: 2px; }
      .ct-btn-ai {
        background: linear-gradient(135deg, #8b5cf6, #ec4899);
        color: #ffffff;
      }

      /* Toast */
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

    <!-- Clean Single-Row Header Quick Translate Drawer -->
    <div id="ct-drawer" class="ct-drawer ct-pointer">
      <div id="ct-drawer-head" class="ct-drawer-head" title="Giữ chuột trái vào thanh này để kéo di chuyển">
        <div class="ct-title">
          <span style="color:#94a3b8;font-size:13px;">✥</span>
          <span>ChatTrans</span>
          <span id="ct-engine-badge" class="ct-badge">Gemini AI</span>
          <span id="ct-contact-pill" class="ct-contact-pill" title="Đang nhớ ngôn ngữ riêng cho khách này"></span>
        </div>
        <div class="ct-pos-bar">
          <button id="ct-close-drawer" class="ct-btn ct-btn-ghost" style="padding:3px 8px;" title="Đóng bảng (Alt + Q)">✕</button>
        </div>
      </div>
      <div class="ct-body">
        <label class="ct-switch">
          <span>✨ Tự dịch tin nhắn khách trong khung chat</span>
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

        <div class="ct-row">
          <select id="ct-dir" class="ct-select" style="padding:4px 8px;font-size:11px;flex:1;">
            <option value="out">🇻🇳 Việt → Ngôn ngữ khách</option>
            <option value="in">🌍 Tiếng khách → 🇻🇳 Việt</option>
          </select>
          <select id="ct-drawer-lang" class="ct-select" style="padding:4px 8px;font-size:11px;" title="Ngôn ngữ đích"></select>
        </div>

        <textarea id="ct-scratch" class="ct-textarea" placeholder="Gõ tiếng Việt để dịch (tự đọc ngữ cảnh chat!), hoặc bấm luôn 🧠 Gợi ý 3 câu..."></textarea>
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
          <button id="ct-ai-suggest" class="ct-btn ct-btn-ai" title="AI tự đọc khung chat đang mở & gợi ý 3 câu trả lời cực khéo">
            🧠 Gợi ý 3 câu
          </button>
          <button id="ct-retranslate" class="ct-btn ct-btn-ghost" title="Dịch lại bản mới mượt hơn">↻</button>
          <button id="ct-copy-scratch" class="ct-btn ct-btn-ghost" title="Copy bản dịch">📋</button>
        </div>

        <div id="ct-ai-results" class="ct-ai-box" style="display:none;"></div>

        <div class="ct-hint">
          <b>Alt + T</b> dịch ô chat · <b>Ctrl + Enter</b> điền nhanh · <b>Alt + Q</b> đóng/mở
        </div>
      </div>
    </div>

    <!-- Inline Quick-Translate Pill (docks gently above focused chat box) -->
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
  const $btnCloseDrawer = shadow.getElementById("ct-close-drawer");
  const $autoChat = shadow.getElementById("ct-auto-chat");
  const $engineBadge = shadow.getElementById("ct-engine-badge");
  const $contactPill = shadow.getElementById("ct-contact-pill");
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
    // Prevent stealing focus from chat input before translating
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
      const wx = Math.max(8, Math.min(window.innerWidth - 360, settings.drawerCustomPos.x));
      const wy = Math.max(8, Math.min(window.innerHeight - 160, settings.drawerCustomPos.y));
      $drawer.style.left = `${wx}px`;
      $drawer.style.top = `${wy}px`;
      $drawer.style.right = "auto";
      $drawer.style.bottom = "auto";
    }
  }

  function syncDockUI() {
    // Show small floating bubble ONLY when drawer is closed (never 2 overlapping bars!)
    const shouldShowFab =
      !drawerOpen && Boolean(settings.showFloatingDock) && (!settings.chatSitesOnly || isChatWebsite());
    $dock.classList.toggle("hidden", !shouldShowFab);
    $drawerLang.value = settings.targetLang;
    $autoChat.checked = Boolean(settings.autoTranslateChat);
    $tone.value = settings.aiTone || "friendly";
    const aiOn = Boolean(settings.useGemini && settings.hasGeminiKey);
    $engineBadge.textContent = aiOn ? "🧠 Gemini AI" : "⚡ Free";
    $engineBadge.style.background = aiOn ? "rgba(168,85,247,0.28)" : "rgba(14,165,233,0.2)";
    $engineBadge.style.color = aiOn ? "#e9d5ff" : "#7dd3fc";
    $engineBadge.title = aiOn
      ? "Đang chạy bộ não Gemini AI"
      : !settings.hasGeminiKey
        ? "Chưa lưu thấy Gemini API Key — bấm icon Extension trên thanh Chrome để dán lại Key"
        : "Đang tắt công tắc Gemini AI trong Popup";
    if (activeContactId && settings.rememberContactLang) {
      const shortName = activeContactId.includes(":")
        ? activeContactId.split(":").slice(1).join(":")
        : activeContactId;
      $contactPill.textContent = shortName;
      $contactPill.classList.add("show");
      $fabBtn.title = `ChatTrans AI (${shortName}) · Alt + Q mở bảng · Giữ kéo di chuyển`;
    } else {
      $contactPill.classList.remove("show");
      $fabBtn.title = "Bấm mở bảng ChatTrans AI (Alt + Q) · Giữ kéo để di chuyển";
    }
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
    (res.suggestions || []).forEach((item) => {
      const card = document.createElement("button");
      card.className = "ct-ai-card";
      card.innerHTML =
        `<div class="ct-ai-card-label">✨ ${escapeHtml(item.label)}</div>` +
        `<div class="ct-ai-card-reply">${escapeHtml(item.reply)}</div>` +
        (item.vi ? `<div class="ct-ai-card-vi">🇻🇳 ${escapeHtml(item.vi)}</div>` : "");
      card.addEventListener("click", async () => {
        const targetInput = findBestChatInput();
        if (targetInput && (await replaceEditableText(targetInput, item.reply))) {
          showToast("🧠 Đã điền câu trả lời AI vào ô chat — bấm Enter gửi ngay!");
          if (closeOnPick) {
            hideTip();
            toggleDrawer(false);
          }
        } else {
          navigator.clipboard?.writeText(item.reply).catch(() => {});
          showToast("📋 Đã copy câu trả lời AI — bấm Ctrl+V vào ô chat nhé!");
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

  // ===== Zero-Stick Hold-to-Drag Movement (Pointer Capture + Buttons Safety Guard) =====
  let dragTarget = null; // "dock" | "drawer" | null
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

  // Single floating bubble: click = open drawer, hold-drag = move bubble!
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

  // Hold-drag anywhere on Drawer header bar (except close button)
  $drawerHead.addEventListener("pointerdown", (e) => {
    if (e.target && e.target.closest?.("button")) return;
    startHoldDrag("drawer", $drawerHead, e);
  });

  function onPointerMoveDrag(e) {
    if (!dragTarget) return;
    // Safety guard: if left mouse button is no longer pressed, release IMMEDIATELY!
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
      const ctx = extractRecentChatContext(6);
      const res = await translateText(raw, "auto", settings.targetLang, false, { chatContext: ctx });
      if (!res.ok) {
        showToast("❌ " + res.error);
        return;
      }
      lastUndoState = { el, text: raw };
      const ok = await replaceEditableText(el, res.translatedText);
      const info = getLangInfo(settings.targetLang);
      const detInfo = getLangInfo(res.detectedLang || "vi");
      const via = String(res.provider || "").startsWith("gemini") ? "🧠 Gemini" : "⚡ Free";
      if (ok) {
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

  $autoChat.addEventListener("change", () => {
    settings.autoTranslateChat = $autoChat.checked;
    safeStorageSet({ autoTranslateChat: settings.autoTranslateChat });
    if (settings.autoTranslateChat) {
      startAutoChatObserver();
      showToast("✨ Đã BẬT tự dịch tin nhắn khách trong khung chat!");
    } else {
      stopAutoChatObserver();
      showToast("Đã TẮT tự dịch khung chat.");
    }
  });

  // Live Scratchpad Translate inside Drawer
  let scratchTimer = null;
  let lastScratchTranslated = "";
  let lastAltTranslated = "";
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

  async function runScratchTranslate(bypassCache = false) {
    const seq = ++scratchSeq;
    const txt = $scratch.value.trim();
    if (!txt) {
      lastScratchTranslated = "";
      lastAltTranslated = "";
      $detectBar.className = "ct-detect-bar";
      $detectBar.innerHTML = "";
      $backCheck.style.display = "none";
      $altRow.style.display = "none";
      $scratchOut.textContent = "Bản dịch sẽ hiện ở đây...";
      return;
    }
    const isOut = $dir.value === "out";
    const targetInfo = getLangInfo(settings.targetLang);
    const ctx = extractRecentChatContext(6);
    showDetectBar(
      isOut
        ? `⏳ Đang dịch sang ${targetInfo.flag} ${targetInfo.label}${ctx ? " (có ngữ cảnh chat)" : ""}...`
        : "⏳ Đang phát hiện ngôn ngữ khách & dịch sang 🇻🇳 Tiếng Việt..."
    );
    $scratchOut.textContent = "...";
    $backCheck.style.display = "none";
    $altRow.style.display = "none";

    const res = await translateText(txt, "auto", isOut ? settings.targetLang : "vi", false, {
      chatContext: ctx,
      bypassCache
    });
    // Ignore stale response if user kept typing!
    if (seq !== scratchSeq) return;
    if (!res.ok) {
      showDetectBar("⚠ Lỗi dịch", { warn: true });
      $scratchOut.textContent = "❌ " + res.error;
      return;
    }
    lastScratchTranslated = res.translatedText;
    lastAltTranslated = res.altText || "";
    const isGemini = String(res.provider || "").startsWith("gemini");
    const via = isGemini ? "🧠 Gemini" : "⚡ Google";
    const ctxTag = ctx && isGemini ? " · 📖 Ngữ cảnh" : "";
    const detCode = String(res.detectedLang || "auto").toLowerCase();
    const detInfo = getLangInfo(detCode);

    if (res.fallbackReason && !isGemini) {
      showToast(`⚠ Gemini rớt về Google: ${String(res.fallbackReason).slice(0, 90)}`);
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
          `⚠ Đang dùng Google (Gemini lỗi: ${String(res.fallbackReason).slice(0, 65)})`,
          { warn: true }
        );
      } else {
        showDetectBar(
          `${via}${ctxTag} · Phát hiện: ${detInfo.flag} ${detInfo.label} → ${targetInfo.flag} ${targetInfo.label}`
        );
      }
      $scratchOut.textContent = res.translatedText;
      if (res.backVi) {
        $backCheck.style.display = "block";
        $backCheck.textContent = `🔍 Khách sẽ hiểu là: "${res.backVi}"`;
      }
      if (lastAltTranslated && lastAltTranslated.toLowerCase() !== lastScratchTranslated.toLowerCase()) {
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

  $btnRetranslate.addEventListener("click", () => runScratchTranslate(true));

  $scratch.addEventListener("input", () => {
    if (scratchTimer) clearTimeout(scratchTimer);
    scratchTimer = setTimeout(() => runScratchTranslate(false), 320);
  });
  $scratch.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      $btnInsertScratch.click();
    }
  });
  $dir.addEventListener("change", () => runScratchTranslate(false));

  $btnInsertScratch.addEventListener("click", async () => {
    if (!lastScratchTranslated) {
      await runScratchTranslate();
    }
    if (!lastScratchTranslated) return;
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

  $btnAiSuggest.addEventListener("click", async () => {
    const txt = $scratch.value.trim();
    const ctx = extractRecentChatContext(8);
    if (!txt && !ctx) {
      showToast("⚠ Chưa thấy tin nhắn trong khung chat — hãy dán tin khách vào ô trên nhé!");
      return;
    }
    $btnAiSuggest.disabled = true;
    const oldTxt = $btnAiSuggest.textContent;
    $btnAiSuggest.textContent = "⏳ Đang đọc chat...";
    const res = await suggestReplies(txt, settings.targetLang, ctx);
    $btnAiSuggest.disabled = false;
    $btnAiSuggest.textContent = oldTxt;
    if (res.ok && res.incomingVi) {
      const detInfo = getLangInfo(res.detectedLang);
      showDetectBar(`🧠 AI đọc khung chat · Phát hiện: ${detInfo.flag} ${detInfo.label}`);
      $scratchOut.textContent = `🇻🇳 Khách nói: ${res.incomingVi}`;
    }
    renderAiSuggestions($aiResults, res, true);
  });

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

  // Detect switching between chat partners (e.g. clicking another user in TikTok Messages sidebar)
  document.addEventListener(
    "click",
    () => {
      if (!isChatWebsite()) return;
      setTimeout(() => {
        syncActiveContact(true);
        if (settings.autoTranslateChat) queueScan(160);
      }, 280);
    },
    true
  );
  window.addEventListener("scroll", () => {
    if ($inputPill.classList.contains("show")) updateInputPill();
  }, true);

  // ===== Keyboard Shortcuts: Alt+T (translate input) & Alt+Q (toggle drawer) =====
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        const k = e.key.toLowerCase();
        if (k === "t") {
          e.preventDefault();
          e.stopPropagation();
          translateCurrentChatBox();
        } else if (k === "q") {
          e.preventDefault();
          e.stopPropagation();
          toggleDrawer();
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

  // ===== Selection Tooltip (Highlight Client Message -> Instant Vietnamese) =====
  function hideTip() {
    $tip.classList.remove("open");
  }
  $tipClose.addEventListener("click", hideTip);

  function positionTip(rect) {
    const pad = 10;
    const tipW = 330;
    const tipH = 140;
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

  function showTranslationTip(rect, original, res) {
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
    const viaTag = String(res.provider || "").startsWith("gemini") ? "🧠 " : "⚡ ";
    $tipLang.textContent = `${viaTag}Phát hiện: ${detInfo.flag} ${detInfo.label} → 🇻🇳 Tiếng Việt`;
    $tipText.textContent = res.nuanceNote
      ? `${res.translatedText}\n\n💡 ${res.nuanceNote}`
      : res.translatedText;

    const btnAi = document.createElement("button");
    btnAi.className = "ct-btn ct-btn-ai";
    btnAi.textContent = "🧠 Gợi ý 3 câu trả lời";
    btnAi.addEventListener("click", async () => {
      btnAi.disabled = true;
      btnAi.textContent = "⏳ Gemini đang nghĩ...";
      const sugRes = await suggestReplies(original, settings.targetLang, extractRecentChatContext(8));
      btnAi.disabled = false;
      btnAi.textContent = "🧠 Gợi ý 3 câu trả lời";
      renderAiSuggestions($tipAi, sugRes, true);
    });
    $tipActions.appendChild(btnAi);

    const btnCopy = document.createElement("button");
    btnCopy.className = "ct-btn ct-btn-ghost";
    btnCopy.textContent = "📋 Copy";
    btnCopy.addEventListener("click", () => {
      navigator.clipboard?.writeText(res.translatedText).catch(() => {});
      showToast("📋 Đã copy bản dịch!");
    });
    $tipActions.appendChild(btnCopy);

    // 1-click switch outgoing language to match client's detected language
    if (detCode && detCode !== "vi" && detCode !== "auto") {
      const normalized = detCode.startsWith("zh") ? "zh-CN" : detCode.split("-")[0];
      if (LANG_MAP.has(normalized.toLowerCase())) {
        const btnUse = document.createElement("button");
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

  let selTimer = null;
  document.addEventListener("mouseup", (e) => {
    if (!settings.selectionPopup) return;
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

      $tipLang.textContent = "⏳ Đang dịch...";
      $tipText.textContent = text.slice(0, 120) + (text.length > 120 ? "..." : "");
      $tipActions.innerHTML = "";
      positionTip(rect);
      $tip.classList.add("open");

      // If selected text looks Vietnamese -> translate to client's targetLang; else -> Vietnamese
      const isVi = looksVietnamese(text);
      const res = await translateText(text, isVi ? "vi" : "auto", isVi ? settings.targetLang : "vi", false, {
        chatContext: extractRecentChatContext(6)
      });
      if (isVi && res.ok) {
        const tInfo = getLangInfo(settings.targetLang);
        $tipLang.textContent = `🇻🇳 Tiếng Việt → ${tInfo.flag} ${tInfo.label}`;
        $tipText.textContent = res.translatedText;
        $tipActions.innerHTML = "";
        const bCopy = document.createElement("button");
        bCopy.className = "ct-btn ct-btn-primary";
        bCopy.textContent = "📋 Copy bản dịch";
        bCopy.addEventListener("click", () => {
          navigator.clipboard?.writeText(res.translatedText).catch(() => {});
          showToast("📋 Đã copy!");
          hideTip();
        });
        $tipActions.appendChild(bCopy);
      } else {
        showTranslationTip(rect, text, res);
      }
    }, 180);
  });

  document.addEventListener("mousedown", (e) => {
    if (e.target && e.target.closest?.("#chattrans-shadow-host")) return;
    hideTip();
  });

  // Receive context menu translations from background.js
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "SHOW_CONTEXT_TRANSLATION") {
      const rect = { left: window.innerWidth / 2 - 160, bottom: 80, top: 80, width: 100, height: 20 };
      showTranslationTip(rect, msg.original, msg.result);
    }
  });

  // ===== Accurate Vietnamese Detector (NEVER confuses Spanish/French/Portuguese accents á é í ó ú!) =====
  // Characters strictly unique to Vietnamese (never used in ES / FR / PT / IT / DE / TR)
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
    const h = location.hostname;
    if (h.includes("tiktok.com")) {
      return [
        '[data-e2e="chat-item"] p',
        '[data-e2e="message-item"] p',
        '[class*="DivTextContainer"] p',
        '[class*="PText"]'
      ];
    }
    if (h.includes("instagram.com")) {
      return ['div[role="row"] div[dir="auto"]'];
    }
    if (h.includes("web.telegram.org")) {
      return [".message .translatable-message", ".text-content .translatable-message", ".Message .text-content"];
    }
    if (h.includes("web.whatsapp.com")) {
      return ['span.selectable-text.copyable-text'];
    }
    if (h.includes("messenger.com") || h.includes("facebook.com")) {
      return ['div[role="row"] div[dir="auto"]'];
    }
    if (h.includes("discord.com")) {
      return ['[id^="message-content-"]'];
    }
    if (h.includes("zalo.me")) {
      return [".text-message__container .text", ".card--text .text"];
    }
    return [];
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
      .chattrans-inline-sub.ct-loading {
        background: linear-gradient(90deg, rgba(148,163,184,0.14) 25%, rgba(56,189,248,0.22) 50%, rgba(148,163,184,0.14) 75%);
        background-size: 200% 100%;
        animation: ctShimmer 1.2s infinite linear;
        color: #64748b;
        border-left-color: #94a3b8;
        font-style: italic;
      }
      .chattrans-inline-sub.ct-dark.ct-loading {
        color: #94a3b8;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function isDarkPage() {
    try {
      const bg =
        getComputedStyle(document.body).backgroundColor ||
        getComputedStyle(document.documentElement).backgroundColor ||
        "";
      const m = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
      if (!m) return false;
      const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
      if (alpha === 0) return window.matchMedia?.("(prefers-color-scheme: dark)").matches || false;
      const lum = (0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3]) / 255;
      return lum < 0.45;
    } catch {
      return false;
    }
  }

  function getRawNodeTextWithoutSub(node) {
    const clone = node.cloneNode(true);
    clone.querySelectorAll?.(".chattrans-inline-sub").forEach((el) => el.remove());
    return (clone.innerText || clone.textContent || "").trim();
  }

  function extractRecentChatContext(maxLines = 8) {
    const selectors = getChatBubbleSelectors();
    if (!selectors.length) return "";
    const nodes = Array.from(document.querySelectorAll(selectors.join(",")));
    const lines = [];
    for (const node of nodes) {
      if (node.closest("#chattrans-shadow-host") || isEditableElement(node)) continue;
      const t = getRawNodeTextWithoutSub(node);
      if (t.length < 2 || t.length > 300) continue;
      if (/^[\d\s:.,/+-]+$/.test(t)) continue;
      lines.push(t.replace(/\s+/g, " "));
    }
    const tail = lines.slice(-maxLines);
    return tail.map((l, i) => `${i + 1}. ${l}`).join("\n");
  }

  let autoScanning = false;

  async function flushVisibleQueue() {
    if (!settings.autoTranslateChat || autoScanning || !visibleQueue.length) return;
    ensureInlineSubStyles();
    const dark = isDarkPage();

    // Take up to 10 visible items at a time
    const batchItems = visibleQueue.splice(0, 10).filter((it) => document.contains(it.node));
    if (!batchItems.length) return;

    autoScanning = true;
    // Show sleek shimmer loading placeholders immediately for zero-lag feel!
    for (const it of batchItems) {
      if (it.node.querySelector(".chattrans-inline-sub")) continue;
      const ph = document.createElement("div");
      ph.className = `chattrans-inline-sub ct-loading${dark ? " ct-dark" : ""}`;
      ph.textContent = "⏳ Đang dịch...";
      it.placeholder = ph;
      it.node.appendChild(ph);
    }

    try {
      const ctx = extractRecentChatContext(8);
      const batch = await batchAutoTranslate(
        batchItems.map((p) => p.text),
        ctx
      );
      if (!batch?.ok || !Array.isArray(batch.results)) {
        for (const it of batchItems) {
          it.placeholder?.remove();
          delete it.node.dataset.chattransDone;
        }
        return;
      }

      for (let i = 0; i < batchItems.length; i++) {
        const it = batchItems[i];
        const res = batch.results[i];
        const invalid =
          !res?.ok ||
          !res.translatedText ||
          res.detectedLang === "vi" ||
          res.translatedText.trim().toLowerCase() === it.text.toLowerCase();

        if (invalid) {
          it.placeholder?.remove();
          continue;
        }

        // Auto-detect & lock language for a NEW contact if enabled
        const norm = res.detectedLang
          ? res.detectedLang.startsWith("zh")
            ? "zh-CN"
            : res.detectedLang.split("-")[0]
          : "";
        if (norm && norm !== "vi" && LANG_MAP.has(norm.toLowerCase()) && it.text.length >= 12) {
          const cid = detectActiveContact() || activeContactId;
          const shouldAutoLockNewContact =
            settings.rememberContactLang && cid && !contactLangMap[cid];
          if (shouldAutoLockNewContact || (settings.autoAdaptLang && it.text.length >= 20)) {
            if (norm !== settings.targetLang || shouldAutoLockNewContact) {
              savePerChatLang(norm);
            }
          }
        }

        const sub = it.placeholder || document.createElement("div");
        sub.className = `chattrans-inline-sub${dark ? " ct-dark" : ""}`;
        const info = getLangInfo(res.detectedLang);
        const viaIcon = String(res.provider || "").startsWith("gemini") ? "🧠" : "⚡";
        sub.textContent = `${viaIcon} [${info.flag} ${info.label}] ${res.translatedText}`;
        if (!sub.parentNode && document.contains(it.node)) {
          it.node.appendChild(sub);
        }
      }
    } finally {
      autoScanning = false;
      if (visibleQueue.length) {
        if (visibleFlushTimer) clearTimeout(visibleFlushTimer);
        visibleFlushTimer = setTimeout(flushVisibleQueue, 120);
      }
    }
  }

  function enqueueBubbleForTranslation(node) {
    if (!node || !document.contains(node)) return;
    if (node.dataset.chattransDone === "1") return;
    if (node.closest("#chattrans-shadow-host") || isEditableElement(node)) return;

    const text = getRawNodeTextWithoutSub(node);
    node.dataset.chattransDone = "1";

    if (text.length < 3 || text.length > 600) return;
    if (/^[\d\s:.,/+-]+$/.test(text)) return;
    if (/^https?:\/\//i.test(text)) return;
    if (looksVietnamese(text)) return;

    visibleQueue.push({ node, text, placeholder: null });
    if (visibleFlushTimer) clearTimeout(visibleFlushTimer);
    visibleFlushTimer = setTimeout(flushVisibleQueue, 120);
  }

  function scanChatMessages() {
    if (!settings.autoTranslateChat) return;
    const selectors = getChatBubbleSelectors();
    if (!selectors.length) return;

    syncActiveContact(false);
    const nodes = document.querySelectorAll(selectors.join(","));
    for (const node of nodes) {
      if (node.dataset.chattransObserved === "1" || node.dataset.chattransDone === "1") continue;
      if (node.closest("#chattrans-shadow-host") || isEditableElement(node)) continue;
      node.dataset.chattransObserved = "1";
      if (bubbleIntersectObserver) {
        bubbleIntersectObserver.observe(node);
      } else {
        enqueueBubbleForTranslation(node);
      }
    }
  }

  function queueScan(delay = 220) {
    if (autoScanTimer) clearTimeout(autoScanTimer);
    autoScanTimer = setTimeout(() => {
      if (typeof window.requestIdleCallback === "function") {
        window.requestIdleCallback(() => scanChatMessages(), { timeout: 350 });
      } else {
        scanChatMessages();
      }
    }, delay);
  }

  function startAutoChatObserver() {
    stopAutoChatObserver();
    ensureInlineSubStyles();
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
      let hasNewNodes = false;
      for (const m of mutations) {
        if (!m.addedNodes || !m.addedNodes.length) continue;
        for (const n of m.addedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.id === "chattrans-shadow-host" || n.classList?.contains("chattrans-inline-sub")) continue;
          hasNewNodes = true;
          break;
        }
        if (hasNewNodes) break;
      }
      if (hasNewNodes) queueScan(220);
    });
    autoObserver.observe(document.body, { childList: true, subtree: true });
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

  // ===== Load Settings & Watch Changes =====
  chrome.storage.sync.get(settings, (stored) => {
    chrome.storage.local.get({ geminiApiKey: "", [CONTACT_LANG_KEY]: {} }, (localCfg) => {
      if (localCfg?.[CONTACT_LANG_KEY] && typeof localCfg[CONTACT_LANG_KEY] === "object") {
        contactLangMap = localCfg[CONTACT_LANG_KEY];
      }
      settings = {
        ...settings,
        ...stored,
        hasGeminiKey: Boolean(String(localCfg.geminiApiKey || "").trim())
      };
      loadPerChatLang();
      syncDockUI();
      if (settings.keepDrawerOpen && (!settings.chatSitesOnly || isChatWebsite())) {
        toggleDrawer(true);
      }
      if (settings.autoTranslateChat) {
        startAutoChatObserver();
      }
    });
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local") {
      if (changes.geminiApiKey) {
        settings.hasGeminiKey = Boolean(String(changes.geminiApiKey.newValue || "").trim());
        syncDockUI();
      }
      if (changes[CONTACT_LANG_KEY]?.newValue && typeof changes[CONTACT_LANG_KEY].newValue === "object") {
        contactLangMap = changes[CONTACT_LANG_KEY].newValue;
      }
      return;
    }
    if (area !== "sync") return;
    for (const [k, v] of Object.entries(changes)) {
      // Preserve this tab's chosen conversation language when syncing other settings
      if (k === "targetLang" && (sessionStorage.getItem(conversationKey()) || (activeContactId && contactLangMap[activeContactId]))) {
        continue;
      }
      settings[k] = v.newValue;
    }
    syncDockUI();
    if (settings.autoTranslateChat) {
      startAutoChatObserver();
    } else {
      stopAutoChatObserver();
    }
  });
})();
