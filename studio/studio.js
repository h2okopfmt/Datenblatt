// Produktfoto-Studio — vanilla JS, ruft OpenAI Images Edits API direkt vom Browser.

const MODEL = "gpt-image-2";
const ENDPOINT = "https://api.openai.com/v1/images/edits";
const MAX_BYTES = 4 * 1024 * 1024;

const LS_KEY = "studio.openai_api_key";
const LS_SESSION = "studio.session";

// Preise auf gpt-image-1-Stand (pro Bild, USD). Sobald gpt-image-2-Preise final, hier aktualisieren.
const PRICING = {
  "1024x1024": { low: 0.011, medium: 0.042, high: 0.167, auto: 0.042 },
  "1536x1024": { low: 0.016, medium: 0.063, high: 0.250, auto: 0.063 },
  "1024x1536": { low: 0.016, medium: 0.063, high: 0.250, auto: 0.063 },
};

const BACKGROUND_PROMPTS = {
  white: "nahtloser reinweißer Studio-Hintergrund (#FFFFFF), kein Schlagschatten, sauberer Produktfreisteller",
  gray: "neutraler hellgrauer Verlaufshintergrund, ruhiger Studio-Look",
  transparent: "vollständig transparenter Hintergrund (Alpha-Kanal), Produkt sauber freigestellt ohne Schatten",
  lifestyle: "atmosphärische, passende Lifestyle-Szene mit unscharfem Hintergrund, die zum Produkt passt",
};

const LIGHTING_PROMPTS = {
  softbox: "weiches Softbox-Studiolicht von vorne-oben, sanfte Schatten, ausgewogene Kontraste",
  dramatic: "dramatisches Seitenlicht mit weichen Schatten und sanftem Rim-Light für Tiefe",
  daylight: "natürliches Tageslicht, leicht warm, klare Lichtstimmung wie an einem hellen Tag am Fenster",
  highkey: "High-Key Beleuchtung, sehr hell, fast schattenfrei, luftig und sauber",
  lowkey: "Low-Key Beleuchtung, tiefe Schatten, kontrastreich, edler Look",
};

const ANGLE_PROMPTS = {
  front: "frontale Ansicht direkt auf das Produkt, leichte Augenhöhe",
  "three-quarter": "Drei-Viertel-Ansicht leicht von oben, etwa 35°, zeigt zwei Seiten des Produkts",
  top: "Top-Down-Aufnahme direkt von oben (Flatlay)",
  eye: "Eye-Level, exakt auf Produkthöhe, neutrale Perspektive",
  macro: "Macro-Close-up, sehr nah am Produkt, betont feine Details und Materialität",
};

// === State ===
const state = {
  file: null,
  fileDataUrl: null,
  promptDirty: false,
  lastResultBlobUrl: null,
  isGenerating: false,
};

// === Init ===
document.addEventListener("DOMContentLoaded", () => {
  bindUi();
  loadSession();
  updateSuggestedPrompt();
  updateEstimate();

  if (!getKey()) {
    openKeyDialog();
  }
});

// === DOM-Refs ===
const $ = (id) => document.getElementById(id);

function bindUi() {
  // Datei-Input + Drag&Drop
  const dropzone = $("dropzone");
  const fileInput = $("file-input");
  fileInput.addEventListener("change", (e) => handleFiles(e.target.files));
  dropzone.addEventListener("dragover", (e) => { e.preventDefault(); dropzone.classList.add("dragover"); });
  dropzone.addEventListener("dragleave", () => dropzone.classList.remove("dragover"));
  dropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("dragover");
    handleFiles(e.dataTransfer.files);
  });

  $("btn-clear-input").addEventListener("click", (e) => { e.preventDefault(); clearInput(); });

  // Settings reagieren
  document.querySelectorAll('input[type="radio"]').forEach((el) => {
    el.addEventListener("change", () => {
      if (el.name === "background") {
        $("background-custom").hidden = el.value !== "custom";
      }
      updateSuggestedPrompt();
      updateEstimate();
    });
  });
  $("background-custom").addEventListener("input", () => updateSuggestedPrompt());

  // Prompt-Editing markiert dirty
  $("prompt-text").addEventListener("input", () => {
    state.promptDirty = true;
    $("btn-reset-prompt").hidden = false;
  });
  $("btn-reset-prompt").addEventListener("click", () => {
    state.promptDirty = false;
    $("btn-reset-prompt").hidden = true;
    updateSuggestedPrompt();
  });

  // Buttons
  $("btn-generate").addEventListener("click", generate);
  $("btn-regenerate").addEventListener("click", generate);
  $("btn-download").addEventListener("click", downloadResult);
  $("btn-reset-cost").addEventListener("click", resetSession);
  $("btn-change-key").addEventListener("click", () => openKeyDialog());

  // Key-Dialog
  $("key-form").addEventListener("submit", (e) => {
    const v = $("key-input").value.trim();
    if (v) setKey(v);
  });
  $("btn-key-cancel").addEventListener("click", () => $("key-dialog").close());
}

// === Datei-Handling ===

function handleFiles(files) {
  if (!files || files.length === 0) return;
  const f = files[0];
  if (!/^image\/(png|jpeg|webp)$/.test(f.type)) {
    showError("Bitte ein PNG, JPEG oder WebP wählen.");
    return;
  }
  if (f.size > MAX_BYTES) {
    showError(`Bild ist zu groß (${(f.size / 1024 / 1024).toFixed(1)} MB). Maximum: 4 MB.`);
    return;
  }
  state.file = f;
  const reader = new FileReader();
  reader.onload = () => {
    state.fileDataUrl = reader.result;
    const img = $("input-preview");
    img.src = reader.result;
    img.hidden = false;
    $("dropzone-empty").hidden = true;
    $("btn-clear-input").hidden = false;
    clearError();
    refreshGenerateButton();
  };
  reader.readAsDataURL(f);
}

function clearInput() {
  state.file = null;
  state.fileDataUrl = null;
  $("file-input").value = "";
  $("input-preview").hidden = true;
  $("input-preview").src = "";
  $("dropzone-empty").hidden = false;
  $("btn-clear-input").hidden = true;
  refreshGenerateButton();
}

// === Prompt ===

function selectedValue(name) {
  const el = document.querySelector(`input[name="${name}"]:checked`);
  return el ? el.value : null;
}

function buildSuggestedPrompt() {
  const bg = selectedValue("background");
  const li = selectedValue("lighting");
  const an = selectedValue("angle");

  let bgText;
  if (bg === "custom") {
    const v = $("background-custom").value.trim();
    bgText = v || "passender, klar definierter Hintergrund";
  } else {
    bgText = BACKGROUND_PROMPTS[bg];
  }

  return [
    "Erstelle ein professionelles Produktfoto des abgebildeten Objekts.",
    `Hintergrund: ${bgText}.`,
    `Beleuchtung: ${LIGHTING_PROMPTS[li]}.`,
    `Perspektive: ${ANGLE_PROMPTS[an]}.`,
    "Stil: gestochen scharf, hochauflösend, kommerziell, fotorealistisch.",
    "Identität, Form, Farbe und Proportionen des Objekts unverändert lassen.",
  ].join(" ");
}

function updateSuggestedPrompt() {
  if (state.promptDirty) return;
  $("prompt-text").value = buildSuggestedPrompt();
}

// === Kosten ===

function currentEstimate() {
  const size = selectedValue("aspect");
  const quality = selectedValue("quality");
  return PRICING[size][quality];
}

function fmtUsd(n) {
  return `$${n.toFixed(3).replace(/0+$/, "").replace(/\.$/, ".00")}`;
}

function updateEstimate() {
  $("estimate").textContent = `≈ ${fmtUsd(currentEstimate())} erwartet`;
}

function loadSession() {
  let s = { total: 0, count: 0, lastCost: null, lastLabel: null };
  try {
    const raw = localStorage.getItem(LS_SESSION);
    if (raw) s = { ...s, ...JSON.parse(raw) };
  } catch (_) {}
  renderSession(s);
}

function persistSession(s) {
  localStorage.setItem(LS_SESSION, JSON.stringify(s));
  renderSession(s);
}

function readSession() {
  try {
    const raw = localStorage.getItem(LS_SESSION);
    if (raw) return JSON.parse(raw);
  } catch (_) {}
  return { total: 0, count: 0, lastCost: null, lastLabel: null };
}

function renderSession(s) {
  $("cost-last").textContent = s.lastCost != null
    ? `${fmtUsd(s.lastCost)} · ${s.lastLabel}`
    : "–";
  $("cost-total").textContent = `${fmtUsd(s.total)} (${s.count} ${s.count === 1 ? "Bild" : "Bilder"})`;
}

function recordCost(cost, label) {
  const s = readSession();
  s.total += cost;
  s.count += 1;
  s.lastCost = cost;
  s.lastLabel = label;
  persistSession(s);
}

function resetSession() {
  const empty = { total: 0, count: 0, lastCost: null, lastLabel: null };
  persistSession(empty);
}

// === API-Key ===

function getKey() {
  return localStorage.getItem(LS_KEY);
}

function setKey(v) {
  localStorage.setItem(LS_KEY, v);
  $("key-dialog").close();
  refreshGenerateButton();
}

function openKeyDialog() {
  $("key-input").value = getKey() || "";
  const d = $("key-dialog");
  if (typeof d.showModal === "function") {
    d.showModal();
  } else {
    const v = prompt("OpenAI API-Key:");
    if (v) setKey(v);
  }
}

// === Fehler ===

function showError(msg) {
  const el = $("output-error");
  el.textContent = msg;
  el.hidden = false;
}

function clearError() {
  $("output-error").hidden = true;
}

// === Generieren ===

function refreshGenerateButton() {
  $("btn-generate").disabled = !state.file || state.isGenerating;
}

async function generate() {
  if (!state.file) {
    showError("Bitte zuerst ein Bild hochladen.");
    return;
  }
  const key = getKey();
  if (!key) {
    openKeyDialog();
    return;
  }

  clearError();
  state.isGenerating = true;
  refreshGenerateButton();
  $("output-spinner").hidden = false;
  $("output-placeholder").hidden = true;
  $("output-preview").hidden = true;
  $("output-actions").hidden = true;

  const prompt = $("prompt-text").value.trim();
  const size = selectedValue("aspect");
  const quality = selectedValue("quality");

  const form = new FormData();
  form.append("model", MODEL);
  form.append("image", state.file);
  form.append("prompt", prompt);
  form.append("size", size);
  form.append("quality", quality);
  form.append("n", "1");

  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}` },
      body: form,
    });

    if (!res.ok) {
      let detail = `HTTP ${res.status}`;
      try {
        const j = await res.json();
        if (j?.error?.message) detail = j.error.message;
      } catch (_) {}
      if (res.status === 401) {
        showError(`API-Key ungültig oder abgelehnt. ${detail}`);
        openKeyDialog();
      } else {
        showError(detail);
      }
      return;
    }

    const json = await res.json();
    const b64 = json?.data?.[0]?.b64_json;
    if (!b64) {
      showError("Antwort enthielt kein Bild.");
      return;
    }

    const blob = b64ToBlob(b64, "image/png");
    if (state.lastResultBlobUrl) URL.revokeObjectURL(state.lastResultBlobUrl);
    state.lastResultBlobUrl = URL.createObjectURL(blob);

    const img = $("output-preview");
    img.src = state.lastResultBlobUrl;
    img.hidden = false;
    $("output-actions").hidden = false;

    const cost = PRICING[size][quality];
    recordCost(cost, `${quality} · ${size}`);
  } catch (err) {
    showError(`Netzwerkfehler: ${err.message}`);
  } finally {
    state.isGenerating = false;
    $("output-spinner").hidden = true;
    refreshGenerateButton();
  }
}

function b64ToBlob(b64, mime) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function downloadResult() {
  if (!state.lastResultBlobUrl) return;
  const a = document.createElement("a");
  a.href = state.lastResultBlobUrl;
  a.download = `produktfoto-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
