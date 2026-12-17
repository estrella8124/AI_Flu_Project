/* ==========================================================================
   Contador de tokens para Gemini
   - Estimación local (sin enviar nada a internet).
   - Conteo exacto opcional con la API oficial countTokens (requiere API key).
   ========================================================================== */
(() => {
  "use strict";

  // ---------------------------------------------------------------- Config
  const API_BASE = "https://generativelanguage.googleapis.com/v1beta";
  const INLINE_MAX_BYTES = 19 * 1024 * 1024; // límite práctico de datos inline (~20 MB por petición)
  const GAUGE_LEN = 2 * Math.PI * 84;

  // Reglas de tokenización multimodal documentadas por Google (Gemini 2.x)
  const TOKENS_PER_PDF_PAGE = 258;
  const TOKENS_PER_IMAGE_TILE = 258;
  const TOKENS_PER_SEC_VIDEO = 263;
  const TOKENS_PER_SEC_AUDIO = 32;

  // Valores aproximados: Google puede cambiarlos según plan/modelo.
  const CONTEXT_PRESETS = [
    { id: "app-free", label: "App Gemini · gratuita (≈32K)", limit: 32000 },
    { id: "app-pro", label: "App Gemini · Google AI Pro / Ultra (≈1M)", limit: 1000000 },
    { id: "api-1m", label: "API · Gemini 2.5 Pro / Flash (1.048.576)", limit: 1048576 },
    { id: "custom", label: "Personalizado…", limit: null },
  ];

  const LIBS = {
    pdf: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js",
    pdfWorker: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js",
    xlsx: "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js",
    mammoth: "https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js",
  };

  const TEXT_EXT = new Set([
    "txt", "md", "markdown", "csv", "tsv", "json", "jsonl", "xml", "html", "htm", "css", "js", "ts",
    "jsx", "tsx", "py", "r", "rmd", "qmd", "sql", "java", "c", "cpp", "h", "hpp", "cs", "go", "rs",
    "rb", "php", "sh", "ps1", "bat", "yaml", "yml", "toml", "ini", "cfg", "log", "tex", "bib", "do",
    "sas", "m", "jl", "kt", "swift", "scala", "vue", "svelte", "env", "rtf", "srt", "vtt",
  ]);
  const SHEET_EXT = new Set(["xlsx", "xls", "xlsm", "ods"]);

  // ---------------------------------------------------------------- Estado
  const state = { files: [], nextId: 1, apiModels: [] };

  // ---------------------------------------------------------------- DOM
  const $ = (id) => document.getElementById(id);
  const el = {
    dropzone: $("dropzone"), fileInput: $("file-input"), fileList: $("file-list"), btnClear: $("btn-clear"),
    prompt: $("prompt-input"), promptTokens: $("prompt-tokens"), history: $("history-input"),
    total: $("total-tokens"), pct: $("total-pct"), gauge: $("gauge-bar"), status: $("status-box"),
    ctxSelect: $("context-select"), customWrap: $("custom-limit-wrap"), customLimit: $("custom-limit"),
    sumFiles: $("sum-files"), sumPrompt: $("sum-prompt"), sumHistory: $("sum-history"), sumLimit: $("sum-limit"),
    precision: $("precision-note"), apiKey: $("api-key"), remember: $("remember-key"),
    modelSelect: $("model-select"), btnModels: $("btn-models"), btnExact: $("btn-exact"), apiMsg: $("api-msg"),
    tpl: $("file-item-tpl"),
  };

  const nf = new Intl.NumberFormat("es-ES");
  const fmt = (n) => nf.format(Math.round(n));
  const fmtShort = (n) => {
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 1 : 2).replace(".", ",") + " M";
    if (n >= 1e4) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace(".", ",") + " K";
    return fmt(n);
  };
  const fmtBytes = (b) => {
    if (b < 1024) return b + " B";
    if (b < 1024 ** 2) return (b / 1024).toFixed(1).replace(".", ",") + " KB";
    return (b / 1024 ** 2).toFixed(1).replace(".", ",") + " MB";
  };
  const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // ---------------------------------------------------------------- Utilidades
  const scriptCache = {};
  function loadScript(url) {
    if (!scriptCache[url]) {
      scriptCache[url] = new Promise((resolve, reject) => {
        const s = document.createElement("script");
        s.src = url;
        s.onload = resolve;
        s.onerror = () => reject(new Error("No se pudo cargar " + url + " (¿sin conexión a internet?)"));
        document.head.appendChild(s);
      });
    }
    return scriptCache[url];
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1] || "");
      r.onerror = () => reject(r.error);
      r.readAsDataURL(file);
    });
  }

  /**
   * Estimación heurística del tokenizador de Gemini (SentencePiece, ~256K vocab).
   * - Palabras latinas: ~4,2 caracteres por token.
   * - Dígitos: el tokenizador los separa de uno en uno (1 token por dígito).
   * - Signos de puntuación / símbolos: ~0,8 tokens cada uno.
   * - CJK y emojis: ~1 token por carácter.
   */
  function estimateTextTokens(text) {
    if (!text) return 0;
    const len = text.length;
    // Para textos enormes se muestrea y se extrapola (rápido y suficientemente preciso).
    const SAMPLE = 400000;
    let sample = text;
    if (len > SAMPLE) {
      const chunk = SAMPLE / 4;
      sample = "";
      for (let i = 0; i < 4; i++) {
        const start = Math.floor((len - chunk) * (i / 3));
        sample += text.slice(start, start + chunk);
      }
    }
    let letters = 0, digits = 0, punct = 0, spaces = 0, newlines = 0, wide = 0;
    for (let i = 0; i < sample.length; i++) {
      const c = sample.charCodeAt(i);
      if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 192 && c <= 591)) letters++;
      else if (c >= 48 && c <= 57) digits++;
      else if (c === 32 || c === 9) spaces++;
      else if (c === 10 || c === 13) newlines++;
      else if (c >= 0x2e80 || (c >= 0xd800 && c <= 0xdbff)) wide++;
      else punct++;
    }
    const t = letters / 4.2 + digits + punct * 0.8 + newlines * 0.6 + spaces * 0.03 + wide;
    return Math.max(1, Math.ceil(t * (len / sample.length)));
  }

  // ---------------------------------------------------------------- Análisis de archivos
  function kindOf(file) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const mime = file.type || "";
    if (ext === "ipynb") return { kind: "notebook", ext };
    if (ext === "pdf" || mime === "application/pdf") return { kind: "pdf", ext };
    if (SHEET_EXT.has(ext)) return { kind: "sheet", ext };
    if (ext === "docx") return { kind: "docx", ext };
    if (mime.startsWith("image/")) return { kind: "image", ext };
    if (mime.startsWith("audio/")) return { kind: "audio", ext };
    if (mime.startsWith("video/")) return { kind: "video", ext };
    if (TEXT_EXT.has(ext) || mime.startsWith("text/") || mime === "application/json") return { kind: "text", ext };
    return { kind: "unknown", ext };
  }

  async function analyzeEntry(entry) {
    const { file } = entry;
    try {
      switch (entry.kind) {
        case "text": {
          const text = await file.text();
          entry.text = text;
          entry.est = estimateTextTokens(text);
          entry.meta = `${fmt(text.length)} caracteres`;
          break;
        }
        case "notebook": await analyzeNotebook(entry); break;
        case "pdf": await analyzePdf(entry); break;
        case "sheet": await analyzeSheet(entry); break;
        case "docx": {
          await loadScript(LIBS.mammoth);
          const res = await window.mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
          entry.text = res.value;
          entry.est = estimateTextTokens(res.value);
          entry.meta = `Word · ${fmt(res.value.length)} caracteres de texto`;
          break;
        }
        case "image": await analyzeImage(entry); break;
        case "audio":
        case "video": await analyzeMedia(entry); break;
        default:
          entry.est = Math.ceil(file.size / 4);
          entry.meta = "Tipo no reconocido · estimación muy aproximada por tamaño";
      }
      entry.status = "ready";
    } catch (err) {
      console.error(err);
      entry.status = "error";
      entry.error = err.message || String(err);
      entry.est = 0;
    }
    render();
  }

  async function analyzeNotebook(entry) {
    const raw = await entry.file.text();
    entry.text = raw;
    let nb;
    try { nb = JSON.parse(raw); } catch { throw new Error("El .ipynb no es un JSON válido"); }
    const cells = nb.cells || [];
    const join = (s) => (Array.isArray(s) ? s.join("") : s || "");
    let sourceText = "", outText = "", images = 0, imageBytes = 0, codeCells = 0, mdCells = 0;
    for (const cell of cells) {
      if (cell.cell_type === "code") codeCells++; else if (cell.cell_type === "markdown") mdCells++;
      sourceText += `# [${cell.cell_type}]\n${join(cell.source)}\n\n`;
      for (const out of cell.outputs || []) {
        if (out.text) outText += join(out.text);
        if (out.traceback) outText += out.traceback.join("\n");
        const data = out.data || {};
        for (const [mime, val] of Object.entries(data)) {
          if (mime.startsWith("image/")) { images++; imageBytes += join(val).length; }
          else outText += join(val);
        }
      }
    }
    const fullTok = estimateTextTokens(raw);
    const srcTok = estimateTextTokens(sourceText);
    const outTok = estimateTextTokens(outText);
    entry.est = fullTok;
    entry.meta = `Notebook · ${codeCells} celdas de código, ${mdCells} de markdown`;
    entry.notebook = { nb, fullTok, srcTok, outTok, images, imageBytes };
  }

  async function analyzePdf(entry) {
    await loadScript(LIBS.pdf);
    const pdfjs = window.pdfjsLib;
    pdfjs.GlobalWorkerOptions.workerSrc = LIBS.pdfWorker;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await entry.file.arrayBuffer()) }).promise;
    const pages = doc.numPages;
    let text = "";
    for (let p = 1; p <= pages; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      text += content.items.map((i) => i.str).join(" ") + "\n";
      if (p % 20 === 0) { entry.meta = `Leyendo página ${p} de ${pages}…`; render(); }
    }
    const textTok = estimateTextTokens(text);
    const visualTok = pages * TOKENS_PER_PDF_PAGE;
    entry.est = textTok + visualTok;
    entry.pdfText = text;
    const scanned = text.trim().length < pages * 40;
    entry.meta = `PDF · ${pages} páginas · ~${fmt(textTok)} tokens de texto + ${fmt(visualTok)} de imagen de página`;
    if (scanned) entry.warn = "Parece un PDF escaneado (casi sin texto): Gemini tendrá que hacer OCR, lo que es más lento.";
  }

  async function analyzeSheet(entry) {
    await loadScript(LIBS.xlsx);
    const wb = window.XLSX.read(await entry.file.arrayBuffer(), { type: "array" });
    let text = "", rows = 0;
    for (const name of wb.SheetNames) {
      const csv = window.XLSX.utils.sheet_to_csv(wb.Sheets[name], { blankrows: false });
      rows += csv.split("\n").length;
      text += `### Hoja: ${name}\n${csv}\n\n`;
    }
    entry.text = text;
    entry.est = estimateTextTokens(text);
    entry.meta = `Hoja de cálculo · ${wb.SheetNames.length} hoja(s) · ${fmt(rows)} filas (convertido a CSV)`;
  }

  function analyzeImage(entry) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(entry.file);
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth, h = img.naturalHeight;
        URL.revokeObjectURL(url);
        const tiles = w <= 384 && h <= 384 ? 1 : Math.ceil(w / 768) * Math.ceil(h / 768);
        entry.est = tiles * TOKENS_PER_IMAGE_TILE;
        entry.meta = `Imagen · ${w}×${h} px · ${tiles} tesela(s) de ${TOKENS_PER_IMAGE_TILE} tokens`;
        resolve();
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la imagen")); };
      img.src = url;
    });
  }

  function analyzeMedia(entry) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(entry.file);
      const media = document.createElement(entry.kind);
      media.preload = "metadata";
      media.onloadedmetadata = () => {
        const secs = media.duration;
        URL.revokeObjectURL(url);
        if (!isFinite(secs)) return reject(new Error("No se pudo leer la duración"));
        const perSec = entry.kind === "video" ? TOKENS_PER_SEC_VIDEO + TOKENS_PER_SEC_AUDIO : TOKENS_PER_SEC_AUDIO;
        entry.est = Math.ceil(secs * perSec);
        const mm = Math.floor(secs / 60), ss = Math.round(secs % 60);
        entry.meta = `${entry.kind === "video" ? "Vídeo" : "Audio"} · ${mm}:${String(ss).padStart(2, "0")} min · ~${perSec} tokens/seg`;
        resolve();
      };
      media.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Formato no soportado por el navegador")); };
      media.src = url;
    });
  }

  function addFiles(fileList) {
    for (const file of fileList) {
      const { kind, ext } = kindOf(file);
      const entry = { id: state.nextId++, file, kind, ext, status: "loading", est: 0, exact: null, meta: "Analizando…" };
      state.files.push(entry);
      analyzeEntry(entry);
    }
    render();
  }

  // ---------------------------------------------------------------- Notebook limpio
  function cleanNotebook(nb) {
    const copy = JSON.parse(JSON.stringify(nb));
    for (const cell of copy.cells || []) {
      if (cell.cell_type === "code") { cell.outputs = []; cell.execution_count = null; }
      if (cell.attachments) delete cell.attachments;
    }
    return copy;
  }

  function downloadClean(entry) {
    const blob = new Blob([JSON.stringify(cleanNotebook(entry.notebook.nb), null, 1)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = entry.file.name.replace(/\.ipynb$/i, "") + "_sin_salidas.ipynb";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  function replaceWithClean(entry) {
    const json = JSON.stringify(cleanNotebook(entry.notebook.nb), null, 1);
    const name = entry.file.name.replace(/\.ipynb$/i, "") + "_sin_salidas.ipynb";
    const file = new File([json], name, { type: "application/json" });
    const idx = state.files.indexOf(entry);
    const fresh = { id: state.nextId++, file, kind: "notebook", ext: "ipynb", status: "loading", est: 0, exact: null, meta: "Analizando…" };
    state.files.splice(idx, 1, fresh);
    analyzeEntry(fresh);
    render();
  }

  // ---------------------------------------------------------------- Contexto
  function buildContextOptions() {
    const prev = el.ctxSelect.value || localStorage.getItem("gtc-context") || "app-pro";
    el.ctxSelect.innerHTML = "";
    const groupApp = document.createElement("optgroup");
    groupApp.label = "Referencias";
    for (const p of CONTEXT_PRESETS) groupApp.appendChild(new Option(p.label, p.id));
    el.ctxSelect.appendChild(groupApp);
    if (state.apiModels.length) {
      const g = document.createElement("optgroup");
      g.label = "Modelos de tu API key";
      for (const m of state.apiModels) g.appendChild(new Option(`${m.displayName} (${fmt(m.inputTokenLimit)})`, "model:" + m.id));
      el.ctxSelect.appendChild(g);
    }
    el.ctxSelect.value = [...el.ctxSelect.options].some((o) => o.value === prev) ? prev : "app-pro";
  }

  function currentLimit() {
    const v = el.ctxSelect.value;
    if (v === "custom") return Math.max(1, Number(el.customLimit.value) || 0);
    if (v.startsWith("model:")) {
      const m = state.apiModels.find((x) => "model:" + x.id === v);
      return m ? m.inputTokenLimit : 1048576;
    }
    return (CONTEXT_PRESETS.find((p) => p.id === v) || CONTEXT_PRESETS[1]).limit;
  }

  // ---------------------------------------------------------------- Render
  const tokensOf = (e) => (e.exact != null ? e.exact : e.est);

  function renderFileItem(entry, total) {
    const node = el.tpl.content.firstElementChild.cloneNode(true);
    node.querySelector(".fi-icon").textContent = (entry.ext || "?").slice(0, 4);
    node.querySelector(".fi-name").textContent = entry.file.name;
    node.querySelector(".fi-name").title = entry.file.name;

    const tokEl = node.querySelector(".fi-tokens");
    if (entry.status === "loading") tokEl.innerHTML = '<span class="spinner"></span>';
    else if (entry.status === "error") tokEl.innerHTML = '<span class="badge badge-err">error</span>';
    else {
      const badge = entry.exact != null ? '<span class="badge badge-exact">exacto</span>' : '<span class="badge badge-est">estimado</span>';
      tokEl.innerHTML = `${entry.exact == null ? "~" : ""}${fmt(tokensOf(entry))}${badge}`;
    }

    const share = total > 0 && entry.status === "ready" ? ` · ${Math.round((tokensOf(entry) / total) * 100)} % del total` : "";
    node.querySelector(".fi-meta").textContent = `${fmtBytes(entry.file.size)} · ${entry.error || entry.meta}${share}`;

    const extra = node.querySelector(".fi-extra");
    let html = "";
    if (entry.warn) html += `<p class="muted">⚠️ ${escapeHtml(entry.warn)}</p>`;
    if (entry.exactError) html += `<p class="muted">Conteo exacto: ${escapeHtml(entry.exactError)}</p>`;
    if (entry.notebook) {
      const n = entry.notebook;
      const heavy = n.fullTok > n.srcTok * 2 && n.fullTok - n.srcTok > 5000;
      html += `<div class="nb-box ${heavy ? "" : "calm"}">
        ${heavy ? "<strong>Las salidas (gráficos, tablas) ocupan la mayor parte del notebook.</strong>" : "<strong>Desglose del notebook</strong>"}
        <div class="nb-grid">
          <div><span>Archivo completo (JSON)</span><strong>~${fmt(n.fullTok)}</strong></div>
          <div><span>Solo código + markdown</span><strong>~${fmt(n.srcTok)}</strong></div>
          <div><span>Salidas de texto</span><strong>~${fmt(n.outTok)}</strong></div>
          <div><span>Imágenes incrustadas</span><strong>${n.images} (${fmtBytes(n.imageBytes)})</strong></div>
        </div>
        <div class="btn-row" style="margin-top:0">
          <button class="btn btn-sm btn-primary" data-act="replace">Usar versión sin salidas</button>
          <button class="btn btn-sm" data-act="download">Descargar sin salidas</button>
        </div>
      </div>`;
    }
    extra.innerHTML = html;

    extra.querySelector('[data-act="replace"]')?.addEventListener("click", () => replaceWithClean(entry));
    extra.querySelector('[data-act="download"]')?.addEventListener("click", () => downloadClean(entry));
    node.querySelector(".fi-remove").addEventListener("click", () => {
      state.files = state.files.filter((f) => f !== entry);
      render();
    });
    return node;
  }

  function render() {
    const promptText = el.prompt.value;
    const promptTok = state.promptExact != null && state.promptExactFor === promptText ? state.promptExact : estimateTextTokens(promptText);
    const promptIsExact = state.promptExact != null && state.promptExactFor === promptText;
    const historyTok = Math.max(0, Number(el.history.value) || 0);
    const filesTok = state.files.reduce((s, f) => s + (f.status === "ready" ? tokensOf(f) : 0), 0);
    const total = filesTok + promptTok + historyTok;
    const limit = currentLimit();
    const ratio = total / limit;

    // Lista
    el.fileList.innerHTML = "";
    for (const f of state.files) el.fileList.appendChild(renderFileItem(f, total));
    el.btnClear.hidden = state.files.length === 0;

    // Totales
    el.promptTokens.textContent = `${promptIsExact ? "" : "~"}${fmt(promptTok)} tokens`;
    el.total.textContent = fmtShort(total);
    el.total.title = fmt(total) + " tokens";
    el.pct.textContent = (ratio * 100 < 1 && total > 0 ? "<1" : Math.round(ratio * 100)) + " %";
    el.sumFiles.textContent = fmt(filesTok);
    el.sumPrompt.textContent = fmt(promptTok);
    el.sumHistory.textContent = fmt(historyTok);
    el.sumLimit.textContent = fmt(limit);
    el.customWrap.hidden = el.ctxSelect.value !== "custom";

    // Medidor
    const shown = Math.min(1, ratio);
    el.gauge.style.strokeDashoffset = String(GAUGE_LEN * (1 - shown));
    const level = ratio >= 1 ? "bad" : ratio >= 0.75 ? "warn" : "ok";
    el.gauge.setAttribute("stroke", `url(#g-${level})`);

    // Mensaje de estado
    const loading = state.files.some((f) => f.status === "loading");
    let msg;
    if (total === 0 && !loading) msg = "Añade archivos o texto para empezar.";
    else if (ratio >= 1) msg = `<strong>Te pasas de la ventana de contexto</strong> por ~${fmt(total - limit)} tokens. Gemini recortará el contenido o fallará. Reduce archivos, elimina salidas de notebooks o divide la tarea.`;
    else if (ratio >= 0.75) msg = `<strong>Muy cerca del límite.</strong> Cabe, pero queda poco margen para la respuesta y el procesado será lento. Te quedan ~${fmt(limit - total)} tokens.`;
    else if (total > 200000) msg = `<strong>Cabe en el contexto</strong>, pero son muchos tokens (${fmtShort(total)}). Peticiones así pueden tardar minutos y provocar el aviso de “está tardando demasiado”.`;
    else msg = `<strong>Todo bien:</strong> estás usando el ${Math.max(1, Math.round(ratio * 100))} % del contexto. Si Gemini tarda, probablemente no sea por el tamaño.`;
    if (loading) msg = '<span class="spinner"></span> Analizando archivos… ' + (total ? msg : "");
    el.status.className = "status status-" + level;
    el.status.innerHTML = msg;

    const ready = state.files.filter((f) => f.status === "ready");
    const allExact = ready.length > 0 && ready.every((f) => f.exact != null) && (promptIsExact || !promptText);
    el.precision.textContent = allExact
      ? "✅ Todos los valores proceden del contador oficial de Google."
      : "Los valores “estimados” se calculan en local (margen típico ±15 %). Para la cifra exacta usa el conteo con API key.";
  }

  // ---------------------------------------------------------------- API de Gemini
  async function apiFetch(path, body) {
    const key = el.apiKey.value.trim();
    if (!key) throw new Error("Introduce tu API key primero.");
    const res = await fetch(API_BASE + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
    return data;
  }

  async function loadModels() {
    el.btnModels.disabled = true;
    el.apiMsg.textContent = "Cargando modelos…";
    try {
      const data = await apiFetch("/models?pageSize=1000");
      state.apiModels = (data.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("countTokens") && /gemini/i.test(m.name))
        .map((m) => ({ id: m.name.replace(/^models\//, ""), displayName: m.displayName || m.name, inputTokenLimit: m.inputTokenLimit || 0 }))
        .sort((a, b) => a.id.localeCompare(b.id));
      const prev = el.modelSelect.value;
      el.modelSelect.innerHTML = "";
      for (const m of state.apiModels) el.modelSelect.appendChild(new Option(`${m.id} · ${fmtShort(m.inputTokenLimit)}`, m.id));
      el.modelSelect.value = state.apiModels.some((m) => m.id === prev) ? prev : (state.apiModels.find((m) => /flash/.test(m.id)) || state.apiModels[0] || {}).id;
      buildContextOptions();
      el.apiMsg.textContent = `✅ ${state.apiModels.length} modelos cargados. También aparecen en “Ventana de contexto”.`;
      render();
    } catch (err) {
      el.apiMsg.textContent = "❌ " + err.message;
    } finally {
      el.btnModels.disabled = false;
    }
  }

  async function partsFor(entry) {
    if (entry.text != null) return [{ text: entry.text }];
    if (entry.kind === "unknown") throw new Error("tipo no soportado por la API");
    if (entry.file.size > INLINE_MAX_BYTES) throw new Error("archivo > 19 MB, demasiado grande para contarlo inline; se mantiene la estimación");
    const mimeType = entry.kind === "pdf" ? "application/pdf" : entry.file.type;
    return [{ inlineData: { mimeType, data: await fileToBase64(entry.file) } }];
  }

  async function countExact() {
    const model = el.modelSelect.value;
    if (!model) { el.apiMsg.textContent = "Elige un modelo."; return; }
    if (!el.apiKey.value.trim()) { el.apiMsg.textContent = "❌ Introduce tu API key primero."; return; }
    saveKeyPref();
    el.btnExact.disabled = true;
    let ok = 0, fail = 0;
    const targets = state.files.filter((f) => f.status === "ready");
    el.apiMsg.innerHTML = '<span class="spinner"></span> Contando con el modelo ' + escapeHtml(model) + "…";
    for (const entry of targets) {
      entry.exactError = null;
      try {
        const parts = await partsFor(entry);
        const data = await apiFetch(`/models/${encodeURIComponent(model)}:countTokens`, { contents: [{ role: "user", parts }] });
        entry.exact = data.totalTokens ?? 0;
        ok++;
      } catch (err) {
        entry.exactError = err.message;
        fail++;
        if (/API key|PERMISSION|UNAUTHENTICATED|invalid/i.test(err.message) && ok === 0) break;
      }
      render();
    }
    const promptText = el.prompt.value;
    if (promptText.trim()) {
      try {
        const data = await apiFetch(`/models/${encodeURIComponent(model)}:countTokens`, { contents: [{ role: "user", parts: [{ text: promptText }] }] });
        state.promptExact = data.totalTokens ?? 0;
        state.promptExactFor = promptText;
        ok++;
      } catch (err) { fail++; }
    }
    el.btnExact.disabled = false;
    el.apiMsg.textContent = fail === 0 ? `✅ Conteo exacto completado (${ok} elemento(s)).` : `⚠️ ${ok} contados, ${fail} con error (ver detalle en cada archivo).`;
    if (ok === 0 && targets.length === 0 && !promptText.trim()) el.apiMsg.textContent = "Añade algún archivo o texto primero.";
    render();
  }

  function saveKeyPref() {
    if (el.remember.checked) localStorage.setItem("gtc-key", el.apiKey.value.trim());
    else localStorage.removeItem("gtc-key");
  }

  // ---------------------------------------------------------------- Eventos
  el.fileInput.addEventListener("change", (e) => { addFiles(e.target.files); e.target.value = ""; });
  ["dragenter", "dragover"].forEach((t) => el.dropzone.addEventListener(t, (e) => { e.preventDefault(); el.dropzone.classList.add("drag"); }));
  ["dragleave", "drop"].forEach((t) => el.dropzone.addEventListener(t, (e) => { e.preventDefault(); el.dropzone.classList.remove("drag"); }));
  el.dropzone.addEventListener("drop", (e) => addFiles(e.dataTransfer.files));
  // Evita que soltar un archivo fuera de la zona abra el archivo en la pestaña
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => { e.preventDefault(); if (!el.dropzone.contains(e.target)) addFiles(e.dataTransfer.files); });

  let promptTimer;
  el.prompt.addEventListener("input", () => { clearTimeout(promptTimer); promptTimer = setTimeout(render, 120); });
  el.history.addEventListener("input", render);
  el.ctxSelect.addEventListener("change", () => { localStorage.setItem("gtc-context", el.ctxSelect.value); render(); });
  el.customLimit.addEventListener("input", render);
  el.btnClear.addEventListener("click", () => { state.files = []; render(); });
  el.btnModels.addEventListener("click", loadModels);
  el.btnExact.addEventListener("click", countExact);
  el.remember.addEventListener("change", saveKeyPref);
  el.modelSelect.addEventListener("change", () => {
    // Al cambiar de modelo los conteos exactos dejan de ser válidos
    state.files.forEach((f) => { f.exact = null; f.exactError = null; });
    state.promptExact = null;
    render();
  });

  // ---------------------------------------------------------------- Inicio
  const savedKey = localStorage.getItem("gtc-key");
  if (savedKey) { el.apiKey.value = savedKey; el.remember.checked = true; }
  buildContextOptions();
  render();
})();
