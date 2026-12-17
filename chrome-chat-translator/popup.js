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
const $providerBtns = Array.from(document.querySelectorAll(".prov-btn[data-provider]"));
const $providerKeyLink = document.getElementById("providerKeyLink");
const $geminiBox = document.getElementById("geminiBox");
const $xkiroBox = document.getElementById("xkiroBox");
const $geminiModelField = document.getElementById("geminiModelField");
const $geminiApiKey = document.getElementById("geminiApiKey");
const $toggleEye = document.getElementById("toggleEye");
const $testKeyBtn = document.getElementById("testKeyBtn");
const $testStatus = document.getElementById("testStatus");
const $geminiModel = document.getElementById("geminiModel");

const $xkiroApiKey = document.getElementById("xkiroApiKey");
const $toggleXkiroEye = document.getElementById("toggleXkiroEye");
const $testXkiroBtn = document.getElementById("testXkiroBtn");
const $xkiroStatus = document.getElementById("xkiroStatus");
const $xkiroModelSelect = document.getElementById("xkiroModelSelect");
const $xkiroModel = document.getElementById("xkiroModel");
const $xkiroBaseUrl = document.getElementById("xkiroBaseUrl");

const $kiroAwsBox = document.getElementById("kiroAwsBox");
const $kiroAwsApiKey = document.getElementById("kiroAwsApiKey");
const $toggleKiroAwsEye = document.getElementById("toggleKiroAwsEye");
const $testKiroAwsBtn = document.getElementById("testKiroAwsBtn");
const $kiroAwsStatus = document.getElementById("kiroAwsStatus");
const $kiroAwsModelSelect = document.getElementById("kiroAwsModelSelect");
const $kiroAwsModel = document.getElementById("kiroAwsModel");
const $kiroAwsBaseUrl = document.getElementById("kiroAwsBaseUrl");
const $kiroAwsProtocol = document.getElementById("kiroAwsProtocol");
const $kiroAwsRegion = document.getElementById("kiroAwsRegion");

let currentProvider = "xkiro";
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
  chrome.storage.local.get({ chattrans_disk_cache_v2: [], chattrans_vip_dossiers: {} }, (data) => {
    const cnt = Array.isArray(data?.chattrans_disk_cache_v2) ? data.chattrans_disk_cache_v2.length : 0;
    const vipCnt =
      data?.chattrans_vip_dossiers && typeof data.chattrans_vip_dossiers === "object"
        ? Object.keys(data.chattrans_vip_dossiers).length
        : 0;
    const vipTag = vipCnt > 0 ? ` · 👑 ${vipCnt} Hồ sơ Đại Gia VIP đã đồng bộ` : "";
    $cacheInfo.textContent = `Đã lưu ${cnt.toLocaleString("vi-VN")} / 2,500 câu đã dịch${vipTag}`;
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
$toggleXkiroEye.addEventListener("click", () => {
  const isPw = $xkiroApiKey.type === "password";
  $xkiroApiKey.type = isPw ? "text" : "password";
  $toggleXkiroEye.textContent = isPw ? "🙈" : "👁";
});
$toggleKiroAwsEye.addEventListener("click", () => {
  const isPw = $kiroAwsApiKey.type === "password";
  $kiroAwsApiKey.type = isPw ? "text" : "password";
  $toggleKiroAwsEye.textContent = isPw ? "🙈" : "👁";
});

function switchProviderUI(prov) {
  currentProvider = prov === "kiro_aws" ? "kiro_aws" : prov === "xkiro" ? "xkiro" : "gemini";
  $providerBtns.forEach((b) => b.classList.toggle("active", b.dataset.provider === currentProvider));
  const isXk = currentProvider === "xkiro";
  const isAws = currentProvider === "kiro_aws";
  const isGem = currentProvider === "gemini";
  $geminiBox.style.display = isGem ? "flex" : "none";
  $geminiModelField.style.display = isGem ? "flex" : "none";
  $xkiroBox.style.display = isXk ? "flex" : "none";
  $kiroAwsBox.style.display = isAws ? "flex" : "none";
  if (isAws) {
    $providerKeyLink.href = "https://kiro.dev";
    $providerKeyLink.textContent = "Kiro AWS ↗";
  } else if (isXk) {
    $providerKeyLink.href = "https://xkiro.com";
    $providerKeyLink.textContent = "Lấy Key xKiro ↗";
  } else {
    $providerKeyLink.href = "https://aistudio.google.com/apikey";
    $providerKeyLink.textContent = "Lấy Key miễn phí ↗";
  }
  updateBadge();
}

$providerBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    switchProviderUI(btn.dataset.provider);
    persistSync();
  });
});

function updateBadge() {
  const activeKey =
    currentProvider === "kiro_aws"
      ? $kiroAwsApiKey.value.trim()
      : currentProvider === "xkiro"
        ? $xkiroApiKey.value.trim()
        : $geminiApiKey.value.trim();
  const active = $useGemini.checked && Boolean(activeKey);
  $engineBadge.className = `badge ${active ? "badge-ai" : "badge-free"}`;
  if (!active) {
    $engineBadge.textContent = "● Free Mode";
  } else if (currentProvider === "kiro_aws") {
    const shortM = ($kiroAwsModel.value.trim() || "Kiro AWS").split("/").pop().replace(/^us\.anthropic\./, "").slice(0, 16);
    $engineBadge.textContent = `☁️ ${shortM}`;
  } else if (currentProvider === "xkiro") {
    const shortM = ($xkiroModel.value.trim() || "xKiro").split("/").pop().slice(0, 16);
    $engineBadge.textContent = `⚡ ${shortM}`;
  } else {
    $engineBadge.textContent = "● Gemini AI";
  }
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
      aiProvider: currentProvider,
      geminiModel: $geminiModel.value,
      xkiroBaseUrl: $xkiroBaseUrl.value.trim() || DEFAULTS.xkiroBaseUrl,
      xkiroModel: $xkiroModel.value.trim() || DEFAULTS.xkiroModel,
      kiroAwsBaseUrl: $kiroAwsBaseUrl.value.trim(),
      kiroAwsModel: $kiroAwsModel.value.trim() || DEFAULTS.kiroAwsModel,
      kiroAwsProtocol: $kiroAwsProtocol.value || "auto",
      kiroAwsRegion: $kiroAwsRegion.value.trim() || "us-east-1",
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
  // Auto-enable AI when user pastes a valid-looking key so it never stays stuck in Free mode
  if (cleanKey && !$useGemini.checked) {
    $useGemini.checked = true;
    persistSync();
  }
  chrome.storage.local.set({ geminiApiKey: cleanKey }, () => {
    updateBadge();
    flashSaved();
  });
}

function persistXkiroKey() {
  const cleanKey = $xkiroApiKey.value.trim();
  if (cleanKey && (!$useGemini.checked || currentProvider !== "xkiro")) {
    $useGemini.checked = true;
    switchProviderUI("xkiro");
    persistSync();
  }
  chrome.storage.local.set({ xkiroApiKey: cleanKey }, () => {
    updateBadge();
    flashSaved();
  });
}

function persistKiroAwsKey() {
  const cleanKey = $kiroAwsApiKey.value.trim();
  if (cleanKey && (!$useGemini.checked || currentProvider !== "kiro_aws")) {
    $useGemini.checked = true;
    switchProviderUI("kiro_aws");
    persistSync();
  }
  chrome.storage.local.set({ kiroAwsApiKey: cleanKey }, () => {
    updateBadge();
    flashSaved();
  });
}

function showKiroAwsStatus(kind, msg) {
  $kiroAwsStatus.className = `status-box ${kind}`;
  $kiroAwsStatus.textContent = msg;
}

function populateKiroAwsSelect(models, currentVal) {
  if (!Array.isArray(models) || !models.length) return;
  const existingSet = new Set(Array.from($kiroAwsModelSelect.options).map((o) => o.value));
  const extra = Array.from(new Set(models)).filter((id) => id && !existingSet.has(id)).sort();
  if (extra.length) {
    let extraGroup = $kiroAwsModelSelect.querySelector('optgroup[data-extra="1"]');
    if (!extraGroup) {
      extraGroup = document.createElement("optgroup");
      extraGroup.label = `📦 Model tải từ Kiro AWS (${extra.length})`;
      extraGroup.dataset.extra = "1";
      $kiroAwsModelSelect.appendChild(extraGroup);
    } else {
      extraGroup.innerHTML = "";
      extraGroup.label = `📦 Model tải từ Kiro AWS (${extra.length})`;
    }
    extra.forEach((id) => {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = id;
      extraGroup.appendChild(opt);
    });
  }
  const allVals = new Set(Array.from($kiroAwsModelSelect.options).map((o) => o.value));
  if (currentVal && allVals.has(currentVal)) {
    $kiroAwsModelSelect.value = currentVal;
  }
}

$kiroAwsModelSelect.addEventListener("change", () => {
  $kiroAwsModel.value = $kiroAwsModelSelect.value;
  persistSync();
});

$testKiroAwsBtn.addEventListener("click", () => {
  const apiKey = $kiroAwsApiKey.value.trim();
  const baseUrl = $kiroAwsBaseUrl.value.trim();
  const model = $kiroAwsModel.value.trim() || DEFAULTS.kiroAwsModel;
  const protocol = $kiroAwsProtocol.value || "auto";
  const region = $kiroAwsRegion.value.trim() || "us-east-1";

  if (!apiKey) {
    showKiroAwsStatus("err", "⚠ Vui lòng dán Kiro AWS API Key trước khi Test.");
    return;
  }
  persistKiroAwsKey();
  persistSync();
  $testKiroAwsBtn.disabled = true;
  $testKiroAwsBtn.textContent = "⏳...";
  showKiroAwsStatus("info", "⏳ Đang tự nhận diện giao thức & kết nối Kiro AWS...");

  chrome.runtime.sendMessage(
    {
      type: "TEST_KIRO_AWS",
      payload: { apiKey, baseUrl, model, protocol, region }
    },
    (res) => {
      $testKiroAwsBtn.disabled = false;
      $testKiroAwsBtn.textContent = "🧪 Test";
      if (chrome.runtime.lastError) {
        showKiroAwsStatus("err", `❌ ${chrome.runtime.lastError.message}`);
        return;
      }
      if (Array.isArray(res?.models) && res.models.length) {
        populateKiroAwsSelect(res.models, res.model || model);
      }
      if (res?.ok) {
        const countTxt = Array.isArray(res.models) && res.models.length ? ` · ${res.models.length} model` : "";
        showKiroAwsStatus(
          "ok",
          `✅ Kết nối ${res.model} (${res.protocol || "auto"}${countTxt}) · Test: "${res.sample}"`
        );
      } else {
        showKiroAwsStatus("err", `❌ ${res?.error || "Không kết nối được Kiro AWS."}`);
      }
    }
  );
});

// ===== xKiro Model Loader & Direct Test (Supports ANY vendor/model!) =====
function showXkiroStatus(kind, msg) {
  $xkiroStatus.className = `status-box ${kind}`;
  $xkiroStatus.textContent = msg;
}

function populateXkiroSelect(models, currentVal) {
  if (!Array.isArray(models) || !models.length) return;
  const existingSet = new Set(Array.from($xkiroModelSelect.options).map((o) => o.value));
  const extra = Array.from(new Set(models)).filter((id) => id && !existingSet.has(id)).sort();
  if (extra.length) {
    let extraGroup = $xkiroModelSelect.querySelector('optgroup[data-extra="1"]');
    if (!extraGroup) {
      extraGroup = document.createElement("optgroup");
      extraGroup.label = `📦 Model khác tải từ xKiro (${extra.length})`;
      extraGroup.dataset.extra = "1";
      $xkiroModelSelect.appendChild(extraGroup);
    } else {
      extraGroup.innerHTML = "";
      extraGroup.label = `📦 Model khác tải từ xKiro (${extra.length})`;
    }
    extra.forEach((id) => {
      const opt = document.createElement("option");
      opt.value = id;
      opt.textContent = id;
      extraGroup.appendChild(opt);
    });
  }
  const allVals = new Set(Array.from($xkiroModelSelect.options).map((o) => o.value));
  if (currentVal && allVals.has(currentVal)) {
    $xkiroModelSelect.value = currentVal;
  }
}

$xkiroModelSelect.addEventListener("change", () => {
  $xkiroModel.value = $xkiroModelSelect.value;
  persistSync();
});

async function testXkiroDirect(apiKey, baseUrl, modelId) {
  const cleanBase = String(baseUrl || DEFAULTS.xkiroBaseUrl).trim().replace(/\/+$/, "");
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
    "x-api-key": apiKey
  };

  // 1. Fetch all available models from xKiro /v1/models
  let fetchedModels = [];
  try {
    const mRes = await fetch(`${cleanBase}/models`, { method: "GET", headers });
    if (mRes.ok) {
      const mData = await mRes.json();
      const raw = Array.isArray(mData?.data) ? mData.data : Array.isArray(mData?.models) ? mData.models : [];
      fetchedModels = raw.map((m) => String(m?.id || m?.name || m || "").trim()).filter(Boolean);
      if (fetchedModels.length) {
        chrome.storage.local.set({ xkiroModels: fetchedModels });
        populateXkiroSelect(fetchedModels, modelId);
      }
    }
  } catch {
    // Some custom proxies don't expose /models; still test chat/completions directly!
  }

  const targetModel = String(modelId || "").trim() || fetchedModels[0] || DEFAULTS.xkiroModel;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 18000);
  let res;
  try {
    res = await fetch(`${cleanBase}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: targetModel,
        messages: [{ role: "user", content: 'Reply ONLY JSON: {"translatedText":"Hey there!"}' }],
        temperature: 0.2
      }),
      signal: ctrl.signal
    });
  } catch (err) {
    clearTimeout(timer);
    if (err?.name === "AbortError") throw new Error("Quá thời gian chờ (18s) — kiểm tra mạng / Base URL.");
    throw new Error(`Lỗi mạng: ${err?.message || err}`);
  }
  clearTimeout(timer);

  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      detail = j?.error?.message || j?.message || detail;
    } catch {
      // ignore
    }
    throw new Error(`xKiro (${targetModel}): ${detail}`);
  }

  const data = await res.json();
  const raw = String(data?.choices?.[0]?.message?.content || "").trim();
  let sample = "Hey there!";
  try {
    const parsed = JSON.parse(raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "").trim());
    if (parsed?.translatedText) sample = parsed.translatedText;
  } catch {
    if (raw) sample = raw.slice(0, 60);
  }
  return { model: data?.model || targetModel, sample, totalModels: fetchedModels.length };
}

$testXkiroBtn.addEventListener("click", async () => {
  const apiKey = $xkiroApiKey.value.trim();
  const baseUrl = $xkiroBaseUrl.value.trim() || DEFAULTS.xkiroBaseUrl;
  const modelId = $xkiroModel.value.trim() || DEFAULTS.xkiroModel;
  if (!apiKey) {
    showXkiroStatus("err", "⚠ Vui lòng dán xKiro API Key (sk-xt-...) trước khi Test.");
    return;
  }
  persistXkiroKey();
  $testXkiroBtn.disabled = true;
  $testXkiroBtn.textContent = "⏳...";
  showXkiroStatus("info", "⏳ Đang kết nối xKiro & tải danh sách mọi model...");

  try {
    const res = await testXkiroDirect(apiKey, baseUrl, modelId);
    const countTxt = res.totalModels ? ` · đã nạp ${res.totalModels} model` : "";
    showXkiroStatus("ok", `✅ Kết nối ${res.model}${countTxt} · Test: "${res.sample}"`);
  } catch (err) {
    showXkiroStatus("err", `❌ ${err?.message || err}`);
  } finally {
    $testXkiroBtn.disabled = false;
    $testXkiroBtn.textContent = "🧪 Test";
  }
});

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
  $xkiroBaseUrl.value = st.xkiroBaseUrl || DEFAULTS.xkiroBaseUrl;
  $xkiroModel.value = st.xkiroModel || DEFAULTS.xkiroModel;
  $kiroAwsBaseUrl.value = st.kiroAwsBaseUrl || "";
  $kiroAwsModel.value = st.kiroAwsModel || DEFAULTS.kiroAwsModel;
  $kiroAwsProtocol.value = st.kiroAwsProtocol || "auto";
  $kiroAwsRegion.value = st.kiroAwsRegion || "us-east-1";
  const awsSelectVals = new Set(Array.from($kiroAwsModelSelect.options).map((o) => o.value));
  if (awsSelectVals.has($kiroAwsModel.value)) {
    $kiroAwsModelSelect.value = $kiroAwsModel.value;
  }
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

  chrome.storage.local.get(
    { geminiApiKey: "", xkiroApiKey: "", kiroAwsApiKey: "", discoveredModels: [], xkiroModels: [], kiroAwsModels: [] },
    (localCfg) => {
      $geminiApiKey.value = localCfg.geminiApiKey || "";
      $xkiroApiKey.value = localCfg.xkiroApiKey || "";
      $kiroAwsApiKey.value = localCfg.kiroAwsApiKey || "";
      let resolvedProvider = st.aiProvider || "xkiro";
      if (resolvedProvider === "kiro_aws" && !localCfg.kiroAwsApiKey && (localCfg.xkiroApiKey || localCfg.geminiApiKey)) {
        resolvedProvider = localCfg.xkiroApiKey ? "xkiro" : "gemini";
      } else if (resolvedProvider === "gemini" && !localCfg.geminiApiKey) {
        if (localCfg.kiroAwsApiKey) resolvedProvider = "kiro_aws";
        else if (localCfg.xkiroApiKey) resolvedProvider = "xkiro";
      }
      switchProviderUI(resolvedProvider);
      if (Array.isArray(localCfg.discoveredModels) && localCfg.discoveredModels.length) {
        populateModelSelect(localCfg.discoveredModels, st.geminiModel || "auto");
      } else {
        $geminiModel.value = st.geminiModel || "auto";
      }
      if (Array.isArray(localCfg.xkiroModels) && localCfg.xkiroModels.length) {
        populateXkiroSelect(localCfg.xkiroModels, st.xkiroModel || DEFAULTS.xkiroModel);
      }
      if (Array.isArray(localCfg.kiroAwsModels) && localCfg.kiroAwsModels.length) {
        populateKiroAwsSelect(localCfg.kiroAwsModels, st.kiroAwsModel || DEFAULTS.kiroAwsModel);
      }
      updateBadge();
      refreshCacheStats();
    }
  );
});

// ===== Instant Auto-Save Listeners (0ms for API Keys so closing popup never loses them!) =====
$geminiApiKey.addEventListener("input", persistKey);
$geminiApiKey.addEventListener("change", persistKey);
$geminiApiKey.addEventListener("blur", persistKey);
$geminiApiKey.addEventListener("paste", () => setTimeout(persistKey, 10));

$xkiroApiKey.addEventListener("input", persistXkiroKey);
$xkiroApiKey.addEventListener("change", persistXkiroKey);
$xkiroApiKey.addEventListener("blur", persistXkiroKey);
$xkiroApiKey.addEventListener("paste", () => setTimeout(persistXkiroKey, 10));

$kiroAwsApiKey.addEventListener("input", persistKiroAwsKey);
$kiroAwsApiKey.addEventListener("change", persistKiroAwsKey);
$kiroAwsApiKey.addEventListener("blur", persistKiroAwsKey);
$kiroAwsApiKey.addEventListener("paste", () => setTimeout(persistKiroAwsKey, 10));

let xkiroFieldTimer = null;
[$xkiroModel, $xkiroBaseUrl, $kiroAwsModel, $kiroAwsBaseUrl, $kiroAwsRegion].forEach((el) => {
  el.addEventListener("input", () => {
    if (xkiroFieldTimer) clearTimeout(xkiroFieldTimer);
    xkiroFieldTimer = setTimeout(persistSync, 320);
  });
  el.addEventListener("blur", persistSync);
});
$kiroAwsProtocol.addEventListener("change", persistSync);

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
