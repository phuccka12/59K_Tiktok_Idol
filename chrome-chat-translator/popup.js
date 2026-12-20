/* ChatTrans AI — Clean 3-Tab Popup Controller (Direct Gemini Test + Auto-Save) */

const DEFAULTS = {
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
const $groqBox = document.getElementById("groqBox");
const $xkiroBox = document.getElementById("xkiroBox");
const $geminiModelField = document.getElementById("geminiModelField");
const $geminiApiKey = document.getElementById("geminiApiKey");
const $toggleEye = document.getElementById("toggleEye");
const $testKeyBtn = document.getElementById("testKeyBtn");
const $testStatus = document.getElementById("testStatus");
const $geminiModel = document.getElementById("geminiModel");

const $groqApiKey = document.getElementById("groqApiKey");
const $toggleGroqEye = document.getElementById("toggleGroqEye");
const $testGroqBtn = document.getElementById("testGroqBtn");
const $groqStatus = document.getElementById("groqStatus");
const $groqModelSelect = document.getElementById("groqModelSelect");
const $groqModel = document.getElementById("groqModel");
const $groqBaseUrl = document.getElementById("groqBaseUrl");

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
const $tokenSaverMode = document.getElementById("tokenSaverMode");
const $aiOnSendOnly = document.getElementById("aiOnSendOnly");
const $rotateProviders = document.getElementById("rotateProviders");
const $rotChipsBox = document.getElementById("rotChipsBox");
const $rotChips = Array.from(document.querySelectorAll(".rot-chip[data-rot-provider]"));
const $filterHealthyGatewaysBtn = document.getElementById("filterHealthyGatewaysBtn");
const $rotStatus = document.getElementById("rotStatus");
let rotationProvidersState = ["xkiro", "groq", "kiro_aws", "gemini"];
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
$toggleGroqEye.addEventListener("click", () => {
  const isPw = $groqApiKey.type === "password";
  $groqApiKey.type = isPw ? "text" : "password";
  $toggleGroqEye.textContent = isPw ? "🙈" : "👁";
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
  currentProvider =
    prov === "groq"
      ? "groq"
      : prov === "kiro_aws"
        ? "kiro_aws"
        : prov === "xkiro"
          ? "xkiro"
          : "gemini";
  $providerBtns.forEach((b) => b.classList.toggle("active", b.dataset.provider === currentProvider));
  const isGroq = currentProvider === "groq";
  const isXk = currentProvider === "xkiro";
  const isAws = currentProvider === "kiro_aws";
  const isGem = currentProvider === "gemini";
  $geminiBox.style.display = isGem ? "flex" : "none";
  $geminiModelField.style.display = isGem ? "flex" : "none";
  $groqBox.style.display = isGroq ? "flex" : "none";
  $xkiroBox.style.display = isXk ? "flex" : "none";
  $kiroAwsBox.style.display = isAws ? "flex" : "none";
  if (isGroq) {
    $providerKeyLink.href = "https://console.groq.com/keys";
    $providerKeyLink.textContent = "Lấy Key Groq ↗";
  } else if (isAws) {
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

function splitKeysClient(raw) {
  return Array.from(
    new Set(
      String(raw || "")
        .split(/[,;\n|]+/)
        .map((s) => s.trim())
        .filter(Boolean)
    )
  );
}

function firstKeyOf(raw) {
  return splitKeysClient(raw)[0] || "";
}

function gatewayHasKey(prov) {
  if (prov === "xkiro") return splitKeysClient($xkiroApiKey.value).length > 0;
  if (prov === "groq") return splitKeysClient($groqApiKey.value).length > 0;
  if (prov === "gemini") return splitKeysClient($geminiApiKey.value).length > 0;
  if (prov === "kiro_aws") {
    const k = firstKeyOf($kiroAwsApiKey.value);
    return Boolean(k && ($kiroAwsBaseUrl.value.trim() || $kiroAwsProtocol.value === "bedrock" || k.startsWith("ABSK")));
  }
  return false;
}

function refreshRotationUI() {
  const rotOn = $rotateProviders ? $rotateProviders.checked : true;
  if ($rotChipsBox) {
    $rotChipsBox.style.opacity = rotOn ? "1" : "0.48";
  }
  $rotChips.forEach((chip) => {
    const prov = chip.dataset.rotProvider;
    const hasKey = gatewayHasKey(prov);
    const keyCount =
      prov === "xkiro"
        ? splitKeysClient($xkiroApiKey.value).length
        : prov === "groq"
          ? splitKeysClient($groqApiKey.value).length
          : prov === "kiro_aws"
            ? splitKeysClient($kiroAwsApiKey.value).length
            : splitKeysClient($geminiApiKey.value).length;
    const inPool = rotationProvidersState.includes(prov);
    chip.classList.toggle("has-key", hasKey);
    chip.classList.toggle("on", hasKey && inPool);
    const baseLabel =
      prov === "xkiro" ? "⚡ xKiro" : prov === "groq" ? "🚀 Groq" : prov === "kiro_aws" ? "☁️ Kiro" : "🧠 Gemini";
    chip.textContent = keyCount > 1 ? `${baseLabel}×${keyCount}` : baseLabel;
  });
}

$rotChips.forEach((chip) => {
  chip.addEventListener("click", () => {
    const prov = chip.dataset.rotProvider;
    if (!gatewayHasKey(prov)) return;
    if (rotationProvidersState.includes(prov)) {
      if (rotationProvidersState.length <= 1) return;
      rotationProvidersState = rotationProvidersState.filter((p) => p !== prov);
    } else {
      rotationProvidersState = [...rotationProvidersState, prov];
    }
    refreshRotationUI();
    persistSync();
  });
});

function showRotStatus(kind, msg) {
  if (!$rotStatus) return;
  $rotStatus.className = `status-box ${kind}`;
  $rotStatus.textContent = msg;
}

$filterHealthyGatewaysBtn?.addEventListener("click", async () => {
  const candidates = ["xkiro", "groq", "kiro_aws", "gemini"].filter((p) => gatewayHasKey(p));
  if (!candidates.length) {
    showRotStatus("err", "⚠ Chưa có cổng nào được nhập Key hợp lệ.");
    return;
  }
  $filterHealthyGatewaysBtn.disabled = true;
  $filterHealthyGatewaysBtn.textContent = "⏳ Đang test...";
  showRotStatus("info", `⏳ Đang test song song ${candidates.length} cổng để lọc cổng sống...`);

  const checks = await Promise.all(
    candidates.map(async (p) => {
      try {
        if (p === "xkiro") {
          await testXkiroDirect(
            firstKeyOf($xkiroApiKey.value),
            $xkiroBaseUrl.value.trim() || DEFAULTS.xkiroBaseUrl,
            $xkiroModel.value.trim() || DEFAULTS.xkiroModel
          );
          return { p, ok: true };
        }
        if (p === "groq") {
          await testGroqDirect(
            firstKeyOf($groqApiKey.value),
            $groqBaseUrl.value.trim() || DEFAULTS.groqBaseUrl,
            $groqModel.value.trim() || DEFAULTS.groqModel
          );
          return { p, ok: true };
        }
        if (p === "gemini") {
          await testGeminiDirect(firstKeyOf($geminiApiKey.value), $geminiModel.value || "auto");
          return { p, ok: true };
        }
        const awsRes = await new Promise((resolve) => {
          chrome.runtime.sendMessage(
            {
              type: "TEST_KIRO_AWS",
              payload: {
                apiKey: firstKeyOf($kiroAwsApiKey.value),
                baseUrl: $kiroAwsBaseUrl.value.trim(),
                model: $kiroAwsModel.value.trim() || DEFAULTS.kiroAwsModel,
                protocol: $kiroAwsProtocol.value || "auto",
                region: $kiroAwsRegion.value.trim() || "us-east-1"
              }
            },
            (r) => resolve(r || { ok: false, error: chrome.runtime?.lastError?.message || "Lỗi kết nối" })
          );
        });
        return { p, ok: Boolean(awsRes?.ok), err: awsRes?.error };
      } catch (e) {
        return { p, ok: false, err: String(e?.message || e) };
      }
    })
  );

  const alive = checks.filter((c) => c.ok).map((c) => c.p);
  const dead = checks.filter((c) => !c.ok);
  const labels = { xkiro: "xKiro", groq: "Groq", kiro_aws: "Kiro", gemini: "Gemini" };

  if (alive.length) {
    rotationProvidersState = alive;
    if (!alive.includes(currentProvider)) {
      switchProviderUI(alive[0]);
    }
    $rotateProviders.checked = alive.length > 1;
    persistSync();
    updateBadge();
    const deadTxt = dead.length ? ` · Đã tắt cổng lỗi: ${dead.map((d) => labels[d.p]).join(", ")}` : "";
    showRotStatus("ok", `✅ Đang dùng cổng sống: ${alive.map((p) => labels[p]).join(", ")}${deadTxt}`);
  } else {
    showRotStatus("err", `❌ Cả ${dead.length} cổng đều đang lỗi/hết quota — kiểm tra lại Key hoặc dùng chế độ Free.`);
  }
  $filterHealthyGatewaysBtn.disabled = false;
  $filterHealthyGatewaysBtn.textContent = "🧪 Lọc cổng sống";
});

function updateBadge() {
  refreshRotationUI();
  const activeKey =
    currentProvider === "groq"
      ? $groqApiKey.value.trim()
      : currentProvider === "kiro_aws"
        ? $kiroAwsApiKey.value.trim()
        : currentProvider === "xkiro"
          ? $xkiroApiKey.value.trim()
          : $geminiApiKey.value.trim();
  const activeRotPool = ["xkiro", "groq", "kiro_aws", "gemini"].filter(
    (p) => gatewayHasKey(p) && rotationProvidersState.includes(p)
  );
  const anyKey = Boolean(activeKey) || activeRotPool.length > 0;
  const active = $useGemini.checked && anyKey;
  $engineBadge.className = `badge ${active ? "badge-ai" : "badge-free"}`;
  if (!active) {
    $engineBadge.textContent = "● Free Mode";
  } else if ($rotateProviders?.checked && activeRotPool.length > 1) {
    $engineBadge.textContent = `🔄 Xoay ${activeRotPool.length} cổng`;
  } else if (currentProvider === "groq") {
    const shortG = ($groqModel.value.trim() || "Groq").split("/").pop().slice(0, 16);
    $engineBadge.textContent = `🚀 ${shortG}`;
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
      groqBaseUrl: $groqBaseUrl.value.trim() || DEFAULTS.groqBaseUrl,
      groqModel: $groqModel.value.trim() || DEFAULTS.groqModel,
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
      tokenSaverMode: $tokenSaverMode.checked,
      aiOnSendOnly: $aiOnSendOnly.checked,
      rotateProviders: $rotateProviders.checked,
      rotationProviders: rotationProvidersState,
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

function persistGroqKey() {
  const cleanKey = $groqApiKey.value.trim();
  if (cleanKey && (!$useGemini.checked || currentProvider !== "groq")) {
    $useGemini.checked = true;
    switchProviderUI("groq");
    persistSync();
  }
  chrome.storage.local.set({ groqApiKey: cleanKey }, () => {
    updateBadge();
    flashSaved();
  });
}

function showGroqStatus(kind, msg) {
  $groqStatus.className = `status-box ${kind}`;
  $groqStatus.textContent = msg;
}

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

function populateGroqSelect(models, currentVal) {
  if (!Array.isArray(models) || !models.length) return;
  const ranked = Array.from(new Set(models))
    .filter((id) => rankGroqModel(id) > 0)
    .sort((a, b) => rankGroqModel(b) - rankGroqModel(a));
  if (!ranked.length) return;

  $groqModelSelect.innerHTML = "";
  const grp = document.createElement("optgroup");
  grp.label = `✅ Model đang mở trên Key Groq (${ranked.length})`;
  ranked.forEach((id) => {
    const opt = document.createElement("option");
    opt.value = id;
    const prefix = id.includes("120b") ? "👑 " : id.includes("qwen") ? "🌐 " : id.includes("20b") || id.includes("instant") ? "⚡ " : "✨ ";
    opt.textContent = prefix + id;
    grp.appendChild(opt);
  });
  const autoOpt = document.createElement("option");
  autoOpt.value = "auto";
  autoOpt.textContent = "✨ Tự chọn model Groq khả dụng nhanh nhất";
  grp.appendChild(autoOpt);
  $groqModelSelect.appendChild(grp);

  if (currentVal === "auto" || ranked.includes(currentVal)) {
    $groqModelSelect.value = currentVal;
  } else {
    $groqModelSelect.value = ranked[0];
  }
}

$groqModelSelect.addEventListener("change", () => {
  $groqModel.value = $groqModelSelect.value;
  persistSync();
});

async function testGroqDirect(apiKey, baseUrl, modelId) {
  const cleanBase = String(baseUrl || DEFAULTS.groqBaseUrl).trim().replace(/\/+$/, "");
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`
  };
  let fetchedModels = [];
  try {
    const mRes = await fetch(`${cleanBase}/models`, { method: "GET", headers });
    if (mRes.ok) {
      const mData = await mRes.json();
      const raw = Array.isArray(mData?.data) ? mData.data : [];
      fetchedModels = raw
        .map((m) => String(m?.id || "").trim())
        .filter((id) => rankGroqModel(id) > 0)
        .sort((a, b) => rankGroqModel(b) - rankGroqModel(a));
      if (fetchedModels.length) {
        chrome.storage.local.set({ groqModels: fetchedModels });
        populateGroqSelect(fetchedModels, modelId);
      }
    }
  } catch {
    // ignore /models error
  }

  const candidates = [];
  const requested = String(modelId || "").trim();
  if (requested && requested !== "auto") {
    if (!fetchedModels.length || fetchedModels.includes(requested)) {
      candidates.push(requested);
    }
  }
  for (const m of fetchedModels) {
    if (!candidates.includes(m)) candidates.push(m);
  }
  if (!candidates.length) candidates.push(DEFAULTS.groqModel);

  let lastErr = "Không kết nối được Groq API.";
  let autoSwitchedFrom = "";

  for (const targetModel of candidates.slice(0, 5)) {
    const isQwen3 = /\bqwen3/i.test(targetModel);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 14000);
    let res;
    try {
      res = await fetch(`${cleanBase}/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: targetModel,
          messages: [
            {
              role: "user",
              content:
                'Reply ONLY strict JSON: {"translatedText":"Hey there!"}' +
                (isQwen3 ? "\n/no_think" : "")
            }
          ],
          temperature: 0.2,
          max_tokens: 256
        }),
        signal: ctrl.signal
      });
    } catch (err) {
      clearTimeout(timer);
      if (err?.name === "AbortError") throw new Error("Quá thời gian chờ (14s) — kiểm tra mạng / Base URL.");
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
      if (res.status === 401 || res.status === 403) {
        throw new Error(`Groq Key không hợp lệ hoặc hết hạn (${detail})`);
      }
      if (res.status === 404 || /does not exist|not found|decommission/i.test(detail)) {
        if (!autoSwitchedFrom) autoSwitchedFrom = targetModel;
        lastErr = `Groq (${targetModel}): ${detail}`;
        continue;
      }
      if (res.status === 429) {
        lastErr = `Groq (${targetModel}) tạm hết quota (429)`;
        continue;
      }
      throw new Error(`Groq (${targetModel}): ${detail}`);
    }

    const data = await res.json();
    const raw = String(data?.choices?.[0]?.message?.content || "").trim();
    let sample = "Hey there!";
    try {
      const cleaned = raw
        .replace(/<think>[\s\S]*?<\/think>/gi, "")
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "")
        .trim();
      const parsed = JSON.parse(cleaned);
      if (parsed?.translatedText) sample = parsed.translatedText;
    } catch {
      if (raw) sample = raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim().slice(0, 60) || "OK";
    }
    const finalModel = data?.model || targetModel;
    if (requested !== targetModel && requested !== "auto") {
      autoSwitchedFrom = requested;
    }
    // Persist the verified working model so future translations never hit 404!
    $groqModel.value = targetModel;
    if (fetchedModels.length) populateGroqSelect(fetchedModels, targetModel);
    else $groqModelSelect.value = targetModel;
    chrome.storage.sync.set({ groqModel: targetModel });
    updateBadge();
    return {
      model: finalModel,
      sample,
      totalModels: fetchedModels.length,
      autoSwitchedFrom
    };
  }
  throw new Error(lastErr);
}

$testGroqBtn.addEventListener("click", async () => {
  const rawKeys = $groqApiKey.value.trim();
  const apiKey = firstKeyOf(rawKeys);
  const keyCount = splitKeysClient(rawKeys).length;
  const baseUrl = $groqBaseUrl.value.trim() || DEFAULTS.groqBaseUrl;
  const modelId = $groqModel.value.trim() || DEFAULTS.groqModel;
  if (!apiKey) {
    showGroqStatus("err", "⚠ Vui lòng dán Groq API Key (gsk_...) trước khi Test.");
    return;
  }
  persistGroqKey();
  $testGroqBtn.disabled = true;
  $testGroqBtn.textContent = "⏳...";
  showGroqStatus("info", "⏳ Đang tự dò model thật trên Key Groq & kiểm tra kết nối...");

  try {
    const res = await testGroqDirect(apiKey, baseUrl, modelId);
    const countTxt = res.totalModels ? ` · đã nạp ${res.totalModels} model` : "";
    const rotTxt = keyCount > 1 ? ` · xoay ${keyCount} Key` : "";
    const switchTxt = res.autoSwitchedFrom ? ` (tự chuyển từ ${res.autoSwitchedFrom})` : "";
    showGroqStatus("ok", `✅ Kết nối ${res.model}${switchTxt}${countTxt}${rotTxt} · Test: "${res.sample}"`);
  } catch (err) {
    showGroqStatus("err", `❌ ${err?.message || err}`);
  } finally {
    $testGroqBtn.disabled = false;
    $testGroqBtn.textContent = "🧪 Test";
  }
});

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
  const apiKey = firstKeyOf($kiroAwsApiKey.value.trim());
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
  const rawKeys = $xkiroApiKey.value.trim();
  const apiKey = firstKeyOf(rawKeys);
  const keyCount = splitKeysClient(rawKeys).length;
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
    const rotTxt = keyCount > 1 ? ` · xoay ${keyCount} Key` : "";
    showXkiroStatus("ok", `✅ Kết nối ${res.model}${countTxt}${rotTxt} · Test: "${res.sample}"`);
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
  const rawKeys = $geminiApiKey.value.trim();
  const apiKey = firstKeyOf(rawKeys);
  const keyCount = splitKeysClient(rawKeys).length;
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
    const rotTxt = keyCount > 1 ? ` · xoay ${keyCount} Key` : "";
    showTestStatus(
      "ok",
      `✅ Thành công với ${res.model} (tìm thấy ${res.totalModels} model)${rotTxt} · Test: "${res.sample}"`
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
  $groqBaseUrl.value = st.groqBaseUrl || DEFAULTS.groqBaseUrl;
  $groqModel.value = st.groqModel || DEFAULTS.groqModel;
  const groqSelectVals = new Set(Array.from($groqModelSelect.options).map((o) => o.value));
  if (groqSelectVals.has($groqModel.value)) {
    $groqModelSelect.value = $groqModel.value;
  }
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
  $aiAutoChat.checked = Boolean(st.aiAutoChat);
  $tokenSaverMode.checked = st.tokenSaverMode !== false;
  $aiOnSendOnly.checked = Boolean(st.aiOnSendOnly);
  $rotateProviders.checked = st.rotateProviders !== false;
  rotationProvidersState =
    Array.isArray(st.rotationProviders) && st.rotationProviders.length
      ? st.rotationProviders
      : [...DEFAULTS.rotationProviders];
  $rememberContactLang.checked = st.rememberContactLang !== false;
  $showInputQuickBtn.checked = st.showInputQuickBtn !== false;
  $autoAdaptLang.checked = Boolean(st.autoAdaptLang);
  $selectionPopup.checked = st.selectionPopup !== false;
  $showFloatingDock.checked = st.showFloatingDock !== false;
  $chatSitesOnly.checked = st.chatSitesOnly !== false;
  $keepDrawerOpen.checked = Boolean(st.keepDrawerOpen);
  highlightAnchor(st.dockAnchor || "bottom-right");

  chrome.storage.local.get(
    { geminiApiKey: "", groqApiKey: "", xkiroApiKey: "", kiroAwsApiKey: "", discoveredModels: [], groqModels: [], xkiroModels: [], kiroAwsModels: [] },
    (localCfg) => {
      $geminiApiKey.value = localCfg.geminiApiKey || "";
      $groqApiKey.value = localCfg.groqApiKey || "";
      $xkiroApiKey.value = localCfg.xkiroApiKey || "";
      $kiroAwsApiKey.value = localCfg.kiroAwsApiKey || "";
      let resolvedProvider = st.aiProvider || "xkiro";
      if (resolvedProvider === "groq" && !localCfg.groqApiKey) {
        if (localCfg.kiroAwsApiKey) resolvedProvider = "kiro_aws";
        else if (localCfg.xkiroApiKey) resolvedProvider = "xkiro";
        else if (localCfg.geminiApiKey) resolvedProvider = "gemini";
      } else if (resolvedProvider === "kiro_aws" && !localCfg.kiroAwsApiKey) {
        if (localCfg.groqApiKey) resolvedProvider = "groq";
        else if (localCfg.xkiroApiKey) resolvedProvider = "xkiro";
        else if (localCfg.geminiApiKey) resolvedProvider = "gemini";
      } else if (resolvedProvider === "gemini" && !localCfg.geminiApiKey) {
        if (localCfg.groqApiKey) resolvedProvider = "groq";
        else if (localCfg.kiroAwsApiKey) resolvedProvider = "kiro_aws";
        else if (localCfg.xkiroApiKey) resolvedProvider = "xkiro";
      }
      switchProviderUI(resolvedProvider);
      if (Array.isArray(localCfg.discoveredModels) && localCfg.discoveredModels.length) {
        populateModelSelect(localCfg.discoveredModels, st.geminiModel || "auto");
      } else {
        $geminiModel.value = st.geminiModel || "auto";
      }
      if (Array.isArray(localCfg.groqModels) && localCfg.groqModels.length) {
        populateGroqSelect(localCfg.groqModels, st.groqModel || DEFAULTS.groqModel);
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

$groqApiKey.addEventListener("input", persistGroqKey);
$groqApiKey.addEventListener("change", persistGroqKey);
$groqApiKey.addEventListener("blur", persistGroqKey);
$groqApiKey.addEventListener("paste", () => setTimeout(persistGroqKey, 10));

$xkiroApiKey.addEventListener("input", persistXkiroKey);
$xkiroApiKey.addEventListener("change", persistXkiroKey);
$xkiroApiKey.addEventListener("blur", persistXkiroKey);
$xkiroApiKey.addEventListener("paste", () => setTimeout(persistXkiroKey, 10));

$kiroAwsApiKey.addEventListener("input", persistKiroAwsKey);
$kiroAwsApiKey.addEventListener("change", persistKiroAwsKey);
$kiroAwsApiKey.addEventListener("blur", persistKiroAwsKey);
$kiroAwsApiKey.addEventListener("paste", () => setTimeout(persistKiroAwsKey, 10));

let xkiroFieldTimer = null;
[$groqModel, $groqBaseUrl, $xkiroModel, $xkiroBaseUrl, $kiroAwsModel, $kiroAwsBaseUrl, $kiroAwsRegion].forEach((el) => {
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
  $tokenSaverMode,
  $aiOnSendOnly,
  $rotateProviders,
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
