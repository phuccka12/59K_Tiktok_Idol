/* ChatTrans AI — Clean 3-Tab Popup Controller (Direct Gemini Test + Auto-Save) */

const DEFAULTS = {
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
  keepDrawerOpen: false,
  glossary: "",
  aiPersona:
    "Mình đang trò chuyện làm quen và chăm sóc bạn bè / khách quốc tế trên TikTok LIVE. Giọng điệu tự nhiên, gần gũi, chân thành, ngắn gọn như người thật đang nhắn tin."
};

const PERSONA_PRESETS = {
  live: "Mình đang trò chuyện làm quen và chăm sóc bạn bè / khách quốc tế trên TikTok LIVE. Giọng điệu tự nhiên, gần gũi, chân thành, ngắn gọn như người thật đang nhắn tin.",
  sales: "Mình là tư vấn viên chăm sóc khách hàng quốc tế. Trả lời lịch sự, rõ ràng, nhiệt tình, dễ hiểu và khéo léo giữ kết nối.",
  friend: "Mình đang nhắn tin giao lưu kết bạn bình thường. Dùng ngôn ngữ đời thường, thoải mái, vui vẻ như bạn bè bản xứ."
};

let savedTimer = null;
let keySaveTimer = null;

const $engineBadge = document.getElementById("engineBadge");
const $savedPill = document.getElementById("savedPill");

const $useGemini = document.getElementById("useGemini");
const $geminiApiKey = document.getElementById("geminiApiKey");
const $toggleEye = document.getElementById("toggleEye");
const $testKeyBtn = document.getElementById("testKeyBtn");
const $testStatus = document.getElementById("testStatus");
const $geminiModel = document.getElementById("geminiModel");
const $aiTone = document.getElementById("aiTone");
const $aiPersona = document.getElementById("aiPersona");
const $glossary = document.getElementById("glossary");

const $targetLang = document.getElementById("targetLang");
const $autoTranslateChat = document.getElementById("autoTranslateChat");
const $aiAutoChat = document.getElementById("aiAutoChat");
const $rememberContactLang = document.getElementById("rememberContactLang");
const $showInputQuickBtn = document.getElementById("showInputQuickBtn");
const $autoAdaptLang = document.getElementById("autoAdaptLang");
const $selectionPopup = document.getElementById("selectionPopup");
const $showFloatingDock = document.getElementById("showFloatingDock");
const $chatSitesOnly = document.getElementById("chatSitesOnly");
const $keepDrawerOpen = document.getElementById("keepDrawerOpen");
const $resetPosBtn = document.getElementById("resetPosBtn");
const $clearCacheBtn = document.getElementById("clearCacheBtn");
const $cacheInfo = document.getElementById("cacheInfo");
const $anchorBtns = Array.from(document.querySelectorAll(".anchor-btn[data-anchor]"));
let currentAnchor = "bottom-right";

function refreshCacheStats() {
  chrome.storage.local.get({ chattrans_disk_cache_v2: [] }, (data) => {
    const cnt = Array.isArray(data?.chattrans_disk_cache_v2) ? data.chattrans_disk_cache_v2.length : 0;
    $cacheInfo.textContent = `Đã lưu ${cnt.toLocaleString("vi-VN")} / 2,500 câu đã dịch (F5 hay mở lại Chrome không cần dịch lại!)`;
  });
}

$clearCacheBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "CLEAR_CACHE" }, () => {
    chrome.storage.local.set({ chattrans_disk_cache_v2: [] }, () => {
      refreshCacheStats();
      flashSaved();
    });
  });
});

function highlightAnchor(anchor) {
  currentAnchor = anchor || "bottom-right";
  $anchorBtns.forEach((b) => {
    const active = b.dataset.anchor === currentAnchor;
    b.style.borderColor = active ? "#38bdf8" : "";
    b.style.background = active ? "rgba(14,165,233,0.22)" : "";
    b.style.color = active ? "#ffffff" : "";
  });
}

$anchorBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    const anchor = btn.dataset.anchor || "bottom-right";
    highlightAnchor(anchor);
    chrome.storage.sync.set(
      { dockAnchor: anchor, dockCustomPos: null, drawerCustomPos: null },
      flashSaved
    );
  });
});

$resetPosBtn.addEventListener("click", () => {
  chrome.storage.sync.set(
    { dockAnchor: currentAnchor, dockCustomPos: null, drawerCustomPos: null },
    flashSaved
  );
});

// ===== Tabs =====
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const id = btn.dataset.tab;
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${id}`));
  });
});

// ===== Persona Preset Chips =====
document.querySelectorAll(".chip[data-persona]").forEach((chip) => {
  chip.addEventListener("click", () => {
    const key = chip.dataset.persona;
    if (PERSONA_PRESETS[key]) {
      $aiPersona.value = PERSONA_PRESETS[key];
      persistSync();
    }
  });
});

// ===== Show / Hide API Key =====
$toggleEye.addEventListener("click", () => {
  const isPw = $geminiApiKey.type === "password";
  $geminiApiKey.type = isPw ? "text" : "password";
  $toggleEye.textContent = isPw ? "🙈" : "👁";
});

function updateBadge() {
  const active = $useGemini.checked && Boolean($geminiApiKey.value.trim());
  $engineBadge.className = `badge ${active ? "badge-ai" : "badge-free"}`;
  $engineBadge.textContent = active ? "● Gemini AI" : "● Free Mode";
}

function flashSaved() {
  $savedPill.classList.add("show");
  if (savedTimer) clearTimeout(savedTimer);
  savedTimer = setTimeout(() => $savedPill.classList.remove("show"), 1600);
}

function persistSync() {
  chrome.storage.sync.set(
    {
      useGemini: $useGemini.checked,
      geminiModel: $geminiModel.value,
      aiTone: $aiTone.value,
      aiPersona: $aiPersona.value.trim() || DEFAULTS.aiPersona,
      glossary: $glossary.value.trim(),
      targetLang: $targetLang.value,
      autoTranslateChat: $autoTranslateChat.checked,
      aiAutoChat: $aiAutoChat.checked,
      rememberContactLang: $rememberContactLang.checked,
      showInputQuickBtn: $showInputQuickBtn.checked,
      autoAdaptLang: $autoAdaptLang.checked,
      selectionPopup: $selectionPopup.checked,
      showFloatingDock: $showFloatingDock.checked,
      chatSitesOnly: $chatSitesOnly.checked,
      keepDrawerOpen: $keepDrawerOpen.checked
    },
    () => {
      updateBadge();
      flashSaved();
    }
  );
}

function persistKey() {
  const cleanKey = $geminiApiKey.value.trim();
  // Auto-enable Gemini AI when user pastes a valid-looking key so it never stays stuck in Free mode
  if (cleanKey && !$useGemini.checked) {
    $useGemini.checked = true;
    persistSync();
  }
  chrome.storage.local.set({ geminiApiKey: cleanKey }, () => {
    updateBadge();
    flashSaved();
  });
}

// ===== Direct Gemini Model Auto-Discovery & Test (Zero 404 / Zero port drop!) =====
function showTestStatus(kind, msg) {
  $testStatus.className = `status-box ${kind}`;
  $testStatus.textContent = msg;
}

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

function populateModelSelect(models, selectedValue) {
  const prev = selectedValue || $geminiModel.value || "auto";
  $geminiModel.innerHTML = "";
  const autoOpt = document.createElement("option");
  autoOpt.value = "auto";
  autoOpt.textContent = "✨ Tự chọn Flash nhanh nhất";
  $geminiModel.appendChild(autoOpt);

  const unique = Array.from(new Set(models)).slice(0, 12);
  unique.forEach((id) => {
    const opt = document.createElement("option");
    opt.value = id;
    const prefix = id.includes("flash-lite") ? "🚀 " : id.includes("flash") ? "⚡ " : "✨ ";
    opt.textContent = prefix + id;
    $geminiModel.appendChild(opt);
  });

  if (prev === "auto" || unique.includes(prev)) {
    $geminiModel.value = prev;
  } else if (unique.length) {
    $geminiModel.value = unique[0];
  } else {
    $geminiModel.value = "auto";
  }
}

async function discoverModelsDirect(apiKey) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 12000);
  let res;
  try {
    res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=100", {
      method: "GET",
      headers: { "x-goog-api-key": apiKey },
      signal: ctrl.signal
    });
  } catch (err) {
    clearTimeout(timer);
    if (err?.name === "AbortError") throw new Error("Quá thời gian chờ (12s) — kiểm tra mạng nhé.");
    throw new Error(`Lỗi mạng: ${err?.message || err}`);
  }
  clearTimeout(timer);

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      detail = j?.error?.message || detail;
    } catch {
      // ignore
    }
    if (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(detail)) {
      throw new Error("API Key không hợp lệ — kiểm tra lại key AIzaSy... nhé.");
    }
    throw new Error(`Không lấy được danh sách model (${detail})`);
  }

  const data = await res.json();
  const raw = Array.isArray(data?.models) ? data.models : [];
  const usable = raw
    .filter((m) => Array.isArray(m?.supportedGenerationMethods) && m.supportedGenerationMethods.includes("generateContent"))
    .map((m) => String(m.name || "").replace(/^models\//, "").trim())
    .filter((id) => rankChatModel(id) > 0)
    .sort((a, b) => rankChatModel(b) - rankChatModel(a));

  if (!usable.length) {
    throw new Error("API Key này không có model generateContent nào đang bật.");
  }
  return usable;
}

async function testGeminiDirect(apiKey, preferredModel) {
  // Always discover real available models on this API key so 404 never blocks the user!
  const liveModels = await discoverModelsDirect(apiKey);
  chrome.storage.local.set({ discoveredModels: liveModels });

  const candidates = [];
  if (preferredModel && preferredModel !== "auto" && liveModels.includes(preferredModel)) {
    candidates.push(preferredModel);
  }
  for (const m of liveModels) {
    if (!candidates.includes(m)) candidates.push(m);
  }

  let lastErr = "Không kết nối được Gemini.";
  for (const model of candidates.slice(0, 5)) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    const is25 = /gemini-2\.5|gemini-3/.test(model);
    const genConfig = {
      temperature: 0.2,
      responseMimeType: "application/json"
    };
    if (is25) {
      genConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: 'Translate "Chào bạn!" to casual English. Return JSON: {"translatedText":"..."}' }]
            }
          ],
          generationConfig: genConfig
        }),
        signal: ctrl.signal
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === "AbortError") {
        throw new Error("Quá thời gian chờ (15s) — kiểm tra mạng rồi thử lại.");
      }
      throw new Error(`Lỗi mạng: ${err?.message || err}`);
    }
    clearTimeout(timer);

    if (res.status === 400 && genConfig.thinkingConfig) {
      delete genConfig.thinkingConfig;
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [{ text: 'Translate "Chào bạn!" to casual English. Return JSON: {"translatedText":"..."}' }]
            }
          ],
          generationConfig: genConfig
        })
      });
    }

    if (res.status === 404) {
      lastErr = `Model ${model} chưa mở (404)`;
      continue;
    }
    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        detail = j?.error?.message || detail;
      } catch {
        // ignore
      }
      if (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(detail)) {
        throw new Error("API Key không đúng — kiểm tra lại key AIzaSy... nhé.");
      }
      if (res.status === 429) {
        lastErr = `Model ${model} tạm hết quota (429)`;
        continue;
      }
      throw new Error(detail);
    }

    const data = await res.json();
    const raw =
      data?.candidates?.[0]?.content?.parts
        ?.map((p) => (typeof p?.text === "string" ? p.text : ""))
        .join("")
        .trim() || "";
    let sample = "Hey there!";
    try {
      const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim();
      const parsed = JSON.parse(cleaned);
      if (parsed?.translatedText) sample = String(parsed.translatedText);
    } catch {
      if (raw) sample = raw.slice(0, 60);
    }
    populateModelSelect(liveModels, model);
    chrome.storage.sync.set({ geminiModel: model });
    return { model, sample, totalModels: liveModels.length };
  }
  throw new Error(lastErr);
}

$testKeyBtn.addEventListener("click", async () => {
  const apiKey = $geminiApiKey.value.trim();
  const model = $geminiModel.value;
  if (!apiKey) {
    showTestStatus("err", "⚠ Vui lòng dán Gemini API Key (AIzaSy...) trước khi Test.");
    return;
  }
  persistKey();
  $testKeyBtn.disabled = true;
  $testKeyBtn.textContent = "⏳...";
  showTestStatus("info", "⏳ Đang tự dò model khả dụng & test Gemini API...");

  try {
    const res = await testGeminiDirect(apiKey, model);
    showTestStatus(
      "ok",
      `✅ Thành công với ${res.model} (tìm thấy ${res.totalModels} model) · Test: "${res.sample}"`
    );
  } catch (err) {
    showTestStatus("err", `❌ ${err?.message || err}`);
  } finally {
    $testKeyBtn.disabled = false;
    $testKeyBtn.textContent = "🧪 Test";
  }
});

// ===== Load Initial State =====
chrome.storage.sync.get(DEFAULTS, (st) => {
  $useGemini.checked = st.useGemini !== false;
  $aiTone.value = st.aiTone || "friendly";
  $aiPersona.value = st.aiPersona || DEFAULTS.aiPersona;
  $glossary.value = st.glossary || "";
  $targetLang.value = st.targetLang || "en";
  $autoTranslateChat.checked = Boolean(st.autoTranslateChat);
  $aiAutoChat.checked = st.aiAutoChat !== false;
  $rememberContactLang.checked = st.rememberContactLang !== false;
  $showInputQuickBtn.checked = st.showInputQuickBtn !== false;
  $autoAdaptLang.checked = Boolean(st.autoAdaptLang);
  $selectionPopup.checked = st.selectionPopup !== false;
  $showFloatingDock.checked = st.showFloatingDock !== false;
  $chatSitesOnly.checked = st.chatSitesOnly !== false;
  $keepDrawerOpen.checked = Boolean(st.keepDrawerOpen);
  highlightAnchor(st.dockAnchor || "bottom-right");

  chrome.storage.local.get({ geminiApiKey: "", discoveredModels: [] }, (localCfg) => {
    $geminiApiKey.value = localCfg.geminiApiKey || "";
    if (Array.isArray(localCfg.discoveredModels) && localCfg.discoveredModels.length) {
      populateModelSelect(localCfg.discoveredModels, st.geminiModel || "auto");
    } else {
      $geminiModel.value = st.geminiModel || "auto";
    }
    updateBadge();
    refreshCacheStats();
  });
});

// ===== Instant Auto-Save Listeners (0ms for API Key so closing popup never loses it!) =====
$geminiApiKey.addEventListener("input", persistKey);
$geminiApiKey.addEventListener("change", persistKey);
$geminiApiKey.addEventListener("blur", persistKey);
$geminiApiKey.addEventListener("paste", () => setTimeout(persistKey, 10));

let personaTimer = null;
$aiPersona.addEventListener("input", () => {
  if (personaTimer) clearTimeout(personaTimer);
  personaTimer = setTimeout(persistSync, 450);
});
let glossaryTimer = null;
$glossary.addEventListener("input", () => {
  if (glossaryTimer) clearTimeout(glossaryTimer);
  glossaryTimer = setTimeout(persistSync, 400);
});
$glossary.addEventListener("blur", persistSync);

[
  $useGemini,
  $geminiModel,
  $aiTone,
  $targetLang,
  $autoTranslateChat,
  $aiAutoChat,
  $rememberContactLang,
  $showInputQuickBtn,
  $autoAdaptLang,
  $selectionPopup,
  $showFloatingDock,
  $chatSitesOnly,
  $keepDrawerOpen
].forEach((el) => {
  el.addEventListener("change", persistSync);
});
