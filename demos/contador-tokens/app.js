/* TokenDiet + Contador de Tokens para Gemini · interfaz (el motor está en tokendiet.js)
   - Lee en el navegador CSV, Excel (SheetJS), JSON, TXT/MD, PDF (PDF.js), Word (mammoth), HTML, notebooks y código;
     imágenes, audio y vídeo solo se cuentan. Librerías externas con versión fija e integridad SRI verificada.
   - Recuento exacto: POST /api/tokens del servidor del stand (apiStand(), sin clave) o, para textos > 64 KB y
     multimedia, con la clave propia del visitante directamente contra Google (nunca pasa por el stand).
   - Todo lo dinámico se escapa (escH / textContent). */
(() => {
  "use strict";
  const TD = window.TokenDiet;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const { fmtInt, fmtTokens } = TD;
  const nf1 = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });

  /* ---------------------------------------------------------------- librerías externas (versión fija + SRI) */
  // Hashes SHA-384 calculados sobre los archivos reales y contrastados con lo que publican las propias CDN (18-12-2026)
  const LIBS = {
    xlsx: { url: "https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js", sri: "sha384-EnyY0/GSHQGSxSgMwaIPzSESbqoOLSexfnSMN2AP+39Ckmn92stwABZynq1JyzdT", global: "XLSX" },
    jszip: { url: "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.2/jszip.min.js", sri: "sha384-DdGlNq+wVXAn83gXqwyeFHB7iyXy6L0rLrNzgDmhKWPjiJLg9vj6qosYmZmkMfQ+", global: "JSZip" },
    pdf: { url: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js", sri: "sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e", global: "pdfjsLib" },
    mammoth: { url: "https://cdn.jsdelivr.net/npm/mammoth@1.13.1/mammoth.browser.min.js", sri: "sha384-bQoq4ieEm8Csj50AInBmWbAeEP4t5EXnDZS9LUXf3XyBh09kWLkOpaMb7BxarpIL", global: "mammoth" },
  };
  // El worker de PDF.js no admite el atributo integrity: se descarga, se comprueba su SHA-384 y se ejecuta desde un blob
  const PDF_WORKER = { url: "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js", sha384: "SnzOobpRMLXZ52iJvZm/C0fYw0OQemTXzTjIsdsfMcrCtCEe9qgzxTd3RSklO5x2" };
  const cargadas = {};
  function cargarLibreria(clave) {
    const L = LIBS[clave];
    if (window[L.global]) return Promise.resolve(window[L.global]);
    return (cargadas[clave] ||= new Promise((ok, ko) => {
      const s = document.createElement("script");
      s.src = L.url; s.integrity = L.sri; s.crossOrigin = "anonymous"; s.referrerPolicy = "no-referrer";
      s.onload = () => (window[L.global] ? ok(window[L.global]) : ko(new Error("La librería no se inicializó")));
      s.onerror = () => { delete cargadas[clave]; s.remove(); ko(new Error(`No se pudo cargar ${clave === "xlsx" ? "el lector de Excel" : clave === "pdf" ? "el lector de PDF" : clave === "mammoth" ? "el lector de Word" : "el compresor .zip"} (¿sin conexión?)`)); };
      document.head.appendChild(s);
    }));
  }
  let workerPdf = null;
  async function workerPdfVerificado() {
    if (workerPdf) return workerPdf;
    if (!crypto.subtle) throw new Error("Este navegador no puede verificar el lector de PDF (abre la página por https)");
    const r = await fetch(PDF_WORKER.url, { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) throw new Error("No se pudo descargar el lector de PDF");
    const buf = await r.arrayBuffer(), h = new Uint8Array(await crypto.subtle.digest("SHA-384", buf));
    if (btoa(String.fromCharCode(...h)) !== PDF_WORKER.sha384) throw new Error("El lector de PDF descargado no supera la verificación de integridad");
    workerPdf = URL.createObjectURL(new Blob([buf], { type: "text/javascript" }));
    return workerPdf;
  }

  /* ---------------------------------------------------------------- estado */
  const estado = { entradas: [], siguiente: 1, prompt: { exacto: null, para: "" }, midiendo: false };
  const ctx = () => ({ peticion: $("#peticion").value, contexto: $("#contexto").value });
  function ajustes() {
    const plan = TD.PLANES[$("#plan").value] || TD.PLANES.gratis, dec = $("#decimales").value;
    return {
      planClave: $("#plan").value, plan, cuaderno: $("#destino .on").dataset.v === "cuaderno",
      contexto: Math.max(8000, +$("#contexto-tokens").value || plan.contexto), parte: Math.max(2000, +$("#parte").value || plan.parte),
      historial: Math.max(0, +$("#historial").value || 0), fuentes: plan.fuentes, formato: $("#formato .on").dataset.v,
      decimales: dec === "exacto" ? null : +dec, leyendas: $("#leyendas").checked, constantes: $("#constantes").checked,
      duplicados: $("#duplicados").checked, ultra: $("#ultra").checked, repetidas: $("#repetidas").checked, repetir: $("#repetir").checked,
    };
  }
  const tokensDe = (e) => (e.media ? e.media.tokens : !e.resultado ? 0 : e.exacto && e.exacto.para === e.resultado.textoOptimizado ? e.exacto.tokens : e.resultado.tokensDespues);
  const exactoVigente = (e) => !!(e.resultado && e.exacto && e.exacto.para === e.resultado.textoOptimizado);
  const tokensPrompt = () => { const t = [ctx().peticion, ctx().contexto].filter((x) => x.trim()).join("\n\n"); return estado.prompt.exacto != null && estado.prompt.para === t ? estado.prompt.exacto : TD.estimarTokens(t); };

  /* ---------------------------------------------------------------- utilidades de UI */
  function descargar(nombre, contenido, tipo = "text/plain;charset=utf-8") {
    const url = URL.createObjectURL(contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo })), a = document.createElement("a");
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function copiar(texto) {
    try { await navigator.clipboard.writeText(texto); return true; } catch (e) {
      const t = document.createElement("textarea"); t.value = texto; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
      let ok = false; try { ok = document.execCommand("copy"); } catch (e2) { ok = false; } t.remove(); return ok;
    }
  }
  function aviso(el, texto, ms = 2500) { el.textContent = texto; if (ms) setTimeout(() => { if (el.textContent === texto) el.textContent = ""; }, ms); }
  const temporizadores = {};
  const pendientes = {};
  const despues = (clave, ms, fn) => {
    clearTimeout(temporizadores[clave]);
    pendientes[clave] = fn;
    temporizadores[clave] = setTimeout(() => { delete pendientes[clave]; fn(); }, ms);
  };
  /* Ejecuta YA lo que espera en un temporizador (p. ej. los 120 ms tras tocar un filtro): descargar, copiar o medir
     siempre trabaja con la selección que se ve en pantalla, nunca con la anterior */
  function procesarPendientes() {
    for (const clave of Object.keys(pendientes)) {
      const fn = pendientes[clave];
      clearTimeout(temporizadores[clave]); delete pendientes[clave];
      try { fn(); } catch (err) { console.warn(err); }
    }
  }
  const extDe = (nombre) => ((/\.([^.]+)$/.exec(nombre) || [])[1] || "").toLowerCase();
  const raiz = (n) => TD.raizNombre(n);

  /* ---------------------------------------------------------------- lectura de archivos */
  const EXT = {
    tabla: new Set(["csv", "tsv"]), excel: new Set(["xlsx", "xls", "xlsm", "ods"]), json: new Set(["json", "jsonl"]),
    texto: new Set(["txt", "md", "markdown", "rmd", "qmd", "tex", "bib", "log", "srt", "vtt", "xml", "yaml", "yml", "toml", "ini", "cfg", "rtf"]),
    codigo: new Set(["py", "r", "js", "mjs", "cjs", "ts", "jsx", "tsx", "java", "c", "cpp", "h", "hpp", "cs", "go", "rs", "rb", "php", "sh", "ps1", "bat", "sql", "m", "jl", "kt", "swift", "scala", "do", "sas", "sps", "css", "vue", "svelte"]),
  };
  const MAX_BYTES = 60 * 1024 * 1024;
  function nuevaEntrada(nombre, tamano) {
    const e = { id: estado.siguiente++, nombre, ext: extDe(nombre), tamano, estado: "cargando", seleccion: {}, pestana: "enviar", avisosExtra: [], exacto: null };
    estado.entradas.push(e);
    return e;
  }
  async function leerArchivo(file) {
    const e = nuevaEntrada(file.name, file.size);
    e.archivo = file;
    pintarLista();
    try {
      if (file.size > MAX_BYTES) throw new Error("El archivo pasa de 60 MB: divídelo o exporta solo las columnas y filas necesarias");
      const ext = e.ext, mime = file.type || "";
      if (mime.startsWith("image/")) e.media = await medirImagen(file);
      else if (mime.startsWith("audio/") || mime.startsWith("video/")) e.media = await medirAudioVideo(file, mime.startsWith("video/") ? "video" : "audio");
      else if (EXT.excel.has(ext)) await leerExcel(e, file);
      else if (EXT.tabla.has(ext)) {
        const { texto } = TD.decodificar(await file.arrayBuffer());
        e.clase = "tabla"; e.tablas = [TD.tablaCsv(texto, ext === "tsv" ? "\t" : undefined)]; e.descripcion = ext.toUpperCase() + " → tabla compacta";
      } else if (EXT.json.has(ext)) {
        const { texto } = TD.decodificar(await file.arrayBuffer());
        try { e.tablas = TD.tablasJson(texto); e.clase = "tabla"; e.descripcion = "JSON → tabla"; }
        catch (err) { e.clase = "documento"; e.doc = { texto, descripcion: "JSON → texto" }; e.avisosExtra.push("No es un JSON válido: se trata como texto."); }
      } else if (ext === "pdf" || mime === "application/pdf") await leerPdf(e, file);
      else if (ext === "docx") await leerWord(e, file);
      else if (ext === "html" || ext === "htm") {
        const { texto } = TD.decodificar(await file.arrayBuffer());
        e.clase = "documento"; e.doc = { texto: htmlAMarkdown(texto), crudo: texto, descripcion: "HTML → Markdown" };
      } else if (ext === "ipynb") leerNotebook(e, TD.decodificar(await file.arrayBuffer()).texto);
      else {
        const buf = new Uint8Array(await file.arrayBuffer());
        if (!EXT.texto.has(ext) && !EXT.codigo.has(ext) && buf.subarray(0, 8192).includes(0)) throw new Error("Formato binario no soportado: expórtalo a CSV, PDF o texto");
        const { texto } = TD.decodificar(buf), codigo = EXT.codigo.has(ext);
        e.clase = "documento";
        e.doc = { texto, descripcion: codigo ? `${ext.toUpperCase()} → código (se respeta la sangría)` : `${(ext || "texto").toUpperCase()} → Markdown`, codigo };
      }
      e.estado = "listo";
      procesar(e);
    } catch (err) {
      console.warn(err);
      e.estado = "error"; e.error = err.message || String(err);
    }
    pintarTodo();
  }
  // Códigos de error de Excel: una celda #N/A no es el número 42
  const ERRORES_EXCEL = { 0: "#NULL!", 7: "#DIV/0!", 15: "#VALUE!", 23: "#REF!", 29: "#NAME?", 36: "#NUM!", 42: "#N/A", 43: "#GETTING_DATA" };
  async function leerExcel(e, file) {
    const XLSX = await cargarLibreria("xlsx");
    const wb = XLSX.read(new Uint8Array(await file.arrayBuffer()), { type: "array", cellDates: true, cellNF: false, cellText: false });
    e.tablas = wb.SheetNames.map((nombre) => {
      const ws = wb.Sheets[nombre];
      for (const k of Object.keys(ws)) if (k[0] !== "!" && ws[k] && ws[k].t === "e") ws[k] = { t: "s", v: ws[k].w || ERRORES_EXCEL[ws[k].v] || "#ERROR" };
      return TD.tablaDesdeRejilla(nombre, XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: false }));
    });
    e.clase = "tabla"; e.descripcion = "Excel → tabla compacta";
  }
  async function leerPdf(e, file) {
    const pdfjs = await cargarLibreria("pdf");
    pdfjs.GlobalWorkerOptions.workerSrc = await workerPdfVerificado();
    // isEvalSupported: false evita la ejecución de código en fuentes (CVE-2024-4367): aquí solo se extrae el texto
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, disableFontFace: true }).promise;
    const paginas = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const tc = await (await doc.getPage(p)).getTextContent();
      paginas.push(tc.items.map((i) => (i.str || "") + (i.hasEOL ? "\n" : "")).join(""));
      if (p % 15 === 0) { e.progreso = `Leyendo página ${p} de ${doc.numPages}…`; pintarLista(); }
    }
    doc.destroy();
    e.clase = "documento";
    e.doc = { paginas, descripcion: `PDF (${doc.numPages} págs.) → Markdown`, tokensExtraAntes: paginas.length * TD.MULTIMEDIA.pagina_pdf };
    e.avisosExtra.push(`«Antes» incluye ${fmtInt(paginas.length * TD.MULTIMEDIA.pagina_pdf)} tokens de imagen de página (${TD.MULTIMEDIA.pagina_pdf} por página) que Gemini gasta si subes el PDF tal cual.`);
  }
  async function leerWord(e, file) {
    const mammoth = await cargarLibreria("mammoth"), buf = await file.arrayBuffer();
    const [html, crudo] = await Promise.all([mammoth.convertToHtml({ arrayBuffer: buf }), mammoth.extractRawText({ arrayBuffer: buf.slice(0) })]);
    e.clase = "documento"; e.doc = { texto: htmlAMarkdown(html.value), crudo: crudo.value, descripcion: "Word → Markdown" };
  }
  function leerNotebook(e, raw) {
    let nb;
    try { nb = JSON.parse(raw); } catch (err) { throw new Error("El .ipynb no es un JSON válido"); }
    const unir = (s) => (Array.isArray(s) ? s.join("") : s || ""), lenguaje = (nb.metadata && ((nb.metadata.kernelspec || {}).language || (nb.metadata.language_info || {}).name)) || "python";
    let salidas = "", imagenes = 0, bytesImg = 0, nCod = 0, nMd = 0;
    const piezas = [];
    for (const c of nb.cells || []) {
      const src = unir(c.source).replace(/\s+$/, "");
      if (c.cell_type === "code") { nCod++; if (src.trim()) piezas.push("```" + lenguaje + "\n" + src + "\n```"); }
      else { if (c.cell_type === "markdown") nMd++; if (src.trim()) piezas.push(src); }
      for (const o of c.outputs || []) {
        if (o.text) salidas += unir(o.text);
        if (o.traceback) salidas += o.traceback.join("\n");
        for (const [mime, v] of Object.entries(o.data || {})) { if (mime.startsWith("image/")) { imagenes++; bytesImg += unir(v).length; } else salidas += unir(v); }
      }
    }
    e.clase = "documento"; e.nb = nb;
    e.doc = { texto: piezas.join("\n\n"), crudo: raw, descripcion: `Notebook (${nCod} celdas de código, ${nMd} de texto) → celdas sin salidas`, codigo: true };
    if (imagenes || salidas) e.avisosExtra.push(`Se han quitado las salidas (~${fmtInt(TD.estimarTokens(salidas))} tokens de texto) y ${imagenes} imágenes incrustadas (${TD.fmtKB(bytesImg)} en base64): Gemini no las necesita para entender el código.`);
  }
  function medirImagen(file) {
    return new Promise((ok, ko) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const w = img.naturalWidth, h = img.naturalHeight, teselas = w <= 384 && h <= 384 ? 1 : Math.ceil(w / 768) * Math.ceil(h / 768);
        URL.revokeObjectURL(url);
        ok({ tokens: teselas * TD.MULTIMEDIA.tesela, meta: `Imagen ${w}×${h} px · ${teselas} tesela(s) de ${TD.MULTIMEDIA.tesela} tokens` });
      };
      img.onerror = () => { URL.revokeObjectURL(url); ko(new Error("No se pudo leer la imagen")); };
      img.src = url;
    });
  }
  function medirAudioVideo(file, tipo) {
    return new Promise((ok, ko) => {
      const url = URL.createObjectURL(file), m = document.createElement(tipo);
      m.preload = "metadata";
      m.onloadedmetadata = () => {
        const s = m.duration; URL.revokeObjectURL(url);
        if (!Number.isFinite(s)) return ko(new Error("No se pudo leer la duración"));
        const porSeg = tipo === "video" ? TD.MULTIMEDIA.video_s + TD.MULTIMEDIA.audio_s : TD.MULTIMEDIA.audio_s;
        ok({ tokens: Math.ceil(s * porSeg), meta: `${tipo === "video" ? "Vídeo" : "Audio"} ${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")} min · ~${porSeg} tokens/s` });
      };
      m.onerror = () => { URL.revokeObjectURL(url); ko(new Error("Formato no soportado por el navegador")); };
      m.src = url;
    });
  }
  /* HTML (o Word convertido) -> Markdown sencillo: títulos, párrafos, listas, código y tablas */
  const BLOQUES = "p,div,section,article,main,header,footer,h1,h2,h3,h4,h5,h6,ul,ol,li,table,pre,blockquote,figure,dl,dt,dd";
  function htmlAMarkdown(html) {
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    doc.querySelectorAll("script,style,nav,footer,header,svg,noscript,iframe,aside,form,button,meta,link,canvas,audio,video,object,embed,input,select,textarea,img,picture,template").forEach((n) => n.remove());
    const bloques = [], limpio = (n) => n.textContent.replace(/\s+/g, " ").trim();
    (function recorrer(n) {
      for (const h of n.childNodes) {
        if (h.nodeType === 3) { const t = h.textContent.replace(/\s+/g, " ").trim(); if (t) bloques.push(t); continue; }
        if (h.nodeType !== 1) continue;
        const tag = h.tagName.toLowerCase();
        if (/^h[1-6]$/.test(tag)) { const t = limpio(h); if (t) bloques.push("#".repeat(+tag[1]) + " " + t); }
        else if (tag === "li") { const t = limpio(h); if (t) bloques.push("- " + t); }
        else if (tag === "pre") { const t = h.textContent.replace(/\s+$/, ""); if (t.trim()) bloques.push("```\n" + t + "\n```"); }
        else if (tag === "table") {
          const filas = [...h.querySelectorAll("tr")].map((tr) => [...tr.querySelectorAll("th,td")].map((c) => limpio(c).replace(/\|/g, "/"))).filter((f) => f.some(Boolean));
          if (filas.length) bloques.push(filas.map((f) => `|${f.join("|")}|`).join("\n"));
        } else if (h.querySelector(BLOQUES)) recorrer(h);
        else { const t = limpio(h); if (t) bloques.push(t); }
      }
    })(doc.body || doc.documentElement);
    return bloques.join("\n\n");
  }
  function anadirPegado() {
    const texto = $("#pegado").value;
    if (!texto.trim()) { aviso($("#pegado-tipo"), "Pega algo primero."); return; }
    const tabla = TD.pareceTabla(texto), n = estado.entradas.filter((x) => x.pegado).length + 1;
    const e = nuevaEntrada(tabla ? `tabla_pegada_${n}.csv` : `texto_pegado_${n}.txt`, TD.bytesUtf8(texto));
    e.pegado = true;
    if (tabla) { e.clase = "tabla"; e.tablas = [TD.tablaCsv(texto)]; e.descripcion = "Tabla pegada → tabla compacta"; }
    else { e.clase = "documento"; e.doc = { texto, descripcion: "Texto pegado → Markdown" }; }
    e.estado = "listo";
    procesar(e);
    $("#pegado").value = ""; $("#pegado-tipo").textContent = "";
    pintarTodo();
  }

  /* ---------------------------------------------------------------- procesamiento */
  function procesar(e) {
    if (e.estado !== "listo" || e.media) return;
    const a = ajustes();
    try {
      if (e.clase === "tabla") e.resultado = TD.optimizarTablas(e.nombre, e.tablas, { decimales: a.decimales, formato: a.formato, constantes: a.constantes, leyendas: a.leyendas, duplicados: a.duplicados }, e.seleccion, e.descripcion);
      else e.resultado = TD.optimizarDocumento(e.nombre, e.doc, { decimales: a.decimales, ultra: a.ultra, quitarRepetidas: a.repetidas });
      repartir(e, a);
      e.error = "";
    } catch (err) {
      console.warn(err);
      e.resultado = null; e.partes = []; e.error = "No se pudo optimizar: " + (err.message || err);
    }
  }
  /* Partes según el recuento más fiable: si la medición exacta supera a la estimación, se vuelve a dividir */
  function repartir(e, a = ajustes()) {
    if (!e.resultado) { e.partes = []; return; }
    const ex = exactoVigente(e) ? e.exacto.tokens : null;
    const r = ex != null && ex > e.resultado.tokensDespues ? { ...e.resultado, tokensDespues: ex } : e.resultado;
    const limite = a.cuaderno ? a.parte : Math.min(a.parte, a.contexto);
    e.partes = TD.partesDe(r, limite, a.repetir ? TD.preambuloDe(ctx()) : "");
  }
  const reprocesarTodo = () => { estado.entradas.forEach(procesar); pintarTodo(); };
  const pctAhorro = (r) => { const p = TD.ahorroPct(r); return p >= 0.05 ? "−" + nf1.format(p) + " %" : "0 %"; };

  /* ---------------------------------------------------------------- pintado: lista y resumen global */
  function pintarLista() {
    $("#lista").innerHTML = estado.entradas.map((e) => `<li><span class="ext">${escH((e.ext || "txt").slice(0, 5))}</span><span class="nom" title="${escH(e.nombre)}">${escH(e.nombre)}</span>` +
      `<span class="tok">${e.estado === "cargando" ? `<span class="spin"></span> ${escH(e.progreso || "Leyendo…")}` : e.estado === "error" ? "⚠️ error" : `~${escH(fmtTokens(tokensDe(e)))}`}</span>` +
      `<button type="button" data-quitar="${e.id}" aria-label="Quitar ${escH(e.nombre)}">×</button></li>`).join("");
    $("#b-quitar").hidden = estado.entradas.length < 2;
  }
  const LARGO_ARO = 2 * Math.PI * 84;
  // Los documentos de texto sí tienen archivo, pero no usan bloques de tabla.
  const sinDatos = (r) => !r.archivos.length || (r.esTabla && !r.bloques.length);
  const descargable = (e) => e.resultado && !sinDatos(e.resultado);
  const numeroPartes = (e) => sinDatos(e.resultado) ? 0 : e.partes.length || 1;
  const SIN_FILAS = "Sin filas tras los filtros (no hay datos que enviar)";
  function pintarGlobal() {
    const a = ajustes(), listas = estado.entradas.filter((e) => e.estado === "listo");
    const antes = listas.reduce((s, e) => s + (e.media ? e.media.tokens : e.resultado ? e.resultado.tokensAntes : 0), 0);
    const desp = listas.reduce((s, e) => s + tokensDe(e), 0), prompt = tokensPrompt(), total = desp + prompt + a.historial, ratio = total / a.contexto;
    $("#g-total").textContent = fmtTokens(total); $("#g-total").title = fmtInt(total) + " tokens";
    $("#g-pct").textContent = (total && ratio < 0.01 ? "<1" : Math.round(ratio * 100)) + " % de la memoria";
    $("#g-antes").textContent = fmtTokens(antes); $("#g-despues").textContent = fmtTokens(desp);
    $("#g-ahorro").textContent = antes > desp && antes ? `−${Math.round(((antes - desp) / antes) * 100)} %` : "—";
    $("#g-prompt").textContent = fmtTokens(prompt); $("#g-hist").textContent = fmtTokens(a.historial); $("#g-mem").textContent = fmtTokens(a.contexto);
    const aro = $("#aro"), nivel = ratio >= 1 ? "bad" : ratio >= 0.75 ? "warn" : "ok";
    aro.style.strokeDashoffset = String(LARGO_ARO * (1 - Math.min(1, ratio)));
    aro.classList.toggle("warn", nivel === "warn"); aro.classList.toggle("bad", nivel === "bad");
    const est = $("#g-estado"), cargando = estado.entradas.some((e) => e.estado === "cargando");
    let msg, clase = "ok";
    if (!estado.entradas.length) msg = "Añade archivos o pega un texto para empezar.";
    else if (listas.length && listas.every((e) => e.resultado && sinDatos(e.resultado))) { clase = "warn"; msg = SIN_FILAS; }
    else if (a.cuaderno) {
      const fuentes = 1 + listas.filter(descargable).reduce((s, e) => s + (e.resultado ? (e.partes.length || e.resultado.archivos.length) + (e.resultado.resumenMd ? 1 : 0) : 0), 0);
      const st = TD.estadoCuaderno(fuentes, a.fuentes, desp);
      if (st === "ok") msg = `📒 <b>Listo para tu cuaderno:</b> ${fuentes} fuentes (~${escH(fmtTokens(desp))} tokens). Descarga el .zip y súbelas como fuentes.`;
      else if (st === "too_many_sources") { clase = "bad"; msg = `🚫 <b>Son ${fuentes} fuentes</b> y tu plan permite unas ${a.fuentes} por cuaderno: sube el tamaño de cada parte o reduce filas y columnas.`; }
      else { clase = "warn"; msg = `📒 <b>Cabe (${fuentes} fuentes), pero son ~${escH(fmtTokens(desp))} tokens.</b> Gemini puede no revisar todas las filas en cada respuesta: filtra, ordena y quédate con las primeras.`; }
    } else {
      const st = TD.estadoAjuste(total, a.parte, a.contexto);
      if (st === "single") msg = `✅ <b>Cabe en un solo mensaje</b> (~${escH(fmtInt(total))} tokens, el ${Math.max(1, Math.round(ratio * 100))} % de la memoria de ${escH(a.plan.etiqueta.split(" · ")[0])}).`;
      else if (st === "parts") { clase = "warn"; msg = "🧩 <b>Cabe en la memoria de tu plan, pero no en un solo mensaje.</b> Envíalo en partes: abajo tienes las partes y los mensajes que debes copiar."; }
      else { clase = "bad"; msg = `🚫 <b>No cabe en la memoria de tu plan</b> (~${escH(fmtTokens(total))} frente a ~${escH(fmtTokens(a.contexto))}). Envía el resumen estadístico, quita columnas o filtra filas, usa un cuaderno o el Método B (parte por parte).`; }
    }
    if (cargando) msg = `<span class="spin"></span> Leyendo archivos… ` + (listas.length ? msg : "");
    est.className = "estado " + clase; est.innerHTML = msg;
    const medidos = listas.filter((e) => e.resultado && exactoVigente(e)), conTexto = listas.filter((e) => e.resultado).length;
    const calibrados = medidos.filter((e) => e.exacto.modo === "calibrado").length;
    $("#g-precision").textContent = conTexto && medidos.length === conTexto
      ? (calibrados ? `✅ Medido con Gemini (countTokens): ${medidos.length - calibrados} exacto(s) y ${calibrados} calibrado(s) con una muestra (aproximación muy cercana, no exacta).`
        : "✅ Recuento exacto: los valores de los archivos proceden de Gemini (countTokens).")
      : `Estimación local con +${Math.round((TD.MARGEN - 1) * 100)} % de margen de seguridad. Para la cifra exacta, «Medir tokens exactos con Gemini».`;
    $("#b-todo").hidden = listas.filter(descargable).length < 2;
  }

  /* ---------------------------------------------------------------- pintado: tarjeta de resultado */
  function pintarResultados() {
    const cont = $("#resultados");
    const ids = new Set(estado.entradas.map((e) => "res-" + e.id));
    $$(".res", cont).forEach((n) => { if (!ids.has(n.id)) n.remove(); });
    for (const e of estado.entradas) {
      let card = document.getElementById("res-" + e.id);
      if (!card) {
        card = document.createElement("article");
        card.className = "res"; card.id = "res-" + e.id;
        card.innerHTML = `<header class="res-cab"><span class="res-ext">${escH((e.ext || "txt").slice(0, 5))}</span><h3>${escH(e.nombre)}</h3>` +
          `<button type="button" class="btn fantasma peq" data-quitar="${e.id}" aria-label="Quitar ${escH(e.nombre)}">×</button></header>` +
          `<div class="res-cuerpo"><div class="res-arriba"></div><div class="res-sel"></div><div class="res-abajo"></div></div>`;
        cont.appendChild(card);
      }
      pintarTarjeta(e, card);
    }
  }
  function metrica(valor, texto, chapa = "") { return `<div class="metrica"><b>${valor}${chapa}</b><span>${texto}</span></div>`; }
  function pintarTarjeta(e, card) {
    const arriba = $(".res-arriba", card), abajo = $(".res-abajo", card), sel = $(".res-sel", card);
    if (e.estado === "cargando") { arriba.innerHTML = `<p class="vacio"><span class="spin"></span> ${escH(e.progreso || "Leyendo el archivo…")}</p>`; abajo.innerHTML = ""; return; }
    if (e.estado === "error" || (!e.resultado && !e.media)) { arriba.innerHTML = `<ul class="avisos"><li class="mal">⚠️ ${escH(e.error || "No se pudo leer el archivo")}</li></ul>`; abajo.innerHTML = ""; return; }
    if (e.media) {
      arriba.innerHTML = `<div class="metricas">${metrica(fmtInt(e.media.tokens), "tokens (se envía tal cual)", e.exactoMedia ? '<span class="chapa exa">exacto</span>' : '<span class="chapa est">estimado</span>')}</div>` +
        `<p class="meta">${escH(e.media.meta)}. Las imágenes, el audio y el vídeo no se pueden comprimir aquí: solo se cuentan. Para la cifra exacta usa tu propia clave.</p>`;
      abajo.innerHTML = ""; return;
    }
    const r = e.resultado, a = ajustes(), ex = exactoVigente(e), nPartes = numeroPartes(e);
    const deshabilitado = nPartes ? "" : " disabled";
    const chapa = ex ? `<span class="chapa ${e.exacto.modo === "exacto" ? "exa" : "cal"}">${e.exacto.modo === "exacto" ? "exacto" : "calibrado"}</span>` : '<span class="chapa est">estimado</span>';
    const meta = [`<b>Conversión:</b> ${escH(r.descripcion)}`];
    if (r.esTabla) meta.push(`<b>Filas enviadas:</b> ${fmtInt(r.metadata.filasDespues)}`);
    if (r.metadata.lineasQuitadas) meta.push(`<b>Cabeceras/pies/líneas repetidas quitadas:</b> ${fmtInt(r.metadata.lineasQuitadas)}`);
    const leyendas = r.bloques.filter((b) => Object.keys(b.leyendas).length).map((b) => `${b.hoja ? "«" + b.hoja + "»: " : ""}${Object.keys(b.leyendas).map((c) => "«" + c + "»").join(", ")}`);
    const avisos = [...e.avisosExtra, ...r.avisos].map((x) => `<li>${escH(x)}</li>`);
    if (leyendas.length) avisos.push(`<li>Columnas codificadas con leyenda → ${escH(leyendas.join("; "))}</li>`);
    for (const [tabla, desc, quitadas] of r.metadata.filtros || []) avisos.push(`<li class="${quitadas ? "ok" : "mal"}">🔎 ${escH(tabla)} · ${escH(desc)}: quita ${fmtInt(quitadas)} filas${quitadas ? "" : " (no quita ninguna: revisa el filtro)"}</li>`);
    if (ex && e.exacto.modo === "calibrado") avisos.push(`<li>🎯 Recuento calibrado con Gemini: se midió una muestra de ${TD.fmtKB(e.exacto.muestra)} y se extrapoló a todo el texto (para la cifra exacta de más de 64 KB, usa tu propia clave).</li>`);
    arriba.innerHTML = `<div class="metricas">${metrica(fmtTokens(r.tokensAntes), "tokens antes")}${metrica(fmtTokens(tokensDe(e)), "tokens después", chapa)}` +
      `${metrica(pctAhorro(r), "ahorro")}${metrica(TD.fmtKB(r.bytesDespues), `tamaño (original ${TD.fmtKB(e.tamano || 0)})`)}${metrica(String(nPartes), nPartes === 1 ? "parte" : "partes")}</div>` +
      `<p class="meta">${meta.join(" · ")}</p>${avisos.length ? `<ul class="avisos">${avisos.join("")}</ul>` : ""}`;
    if (r.esTabla && !sel.dataset.listo) { sel.innerHTML = htmlSeleccion(e); sel.dataset.listo = "1"; }
    if (!r.esTabla) sel.innerHTML = "";
    const pest = [["enviar", "📨 Cómo enviarlo a Gemini"], ["comparar", "👀 Antes / Después"], ["resumen", "📊 Resumen estadístico"], ["ocupa", "⚖️ Qué ocupa más"]];
    e._copias = [];
    abajo.innerHTML = `<div class="descargas">` +
      `<button type="button" class="btn acc" data-descargar="zip"${deshabilitado}>${e.partes.length ? `🧩 ${e.partes.length} partes + instrucciones (.zip)` : "📦 Archivo + instrucciones (.zip)"}</button>` +
      `<button type="button" class="btn fantasma" data-descargar="completo"${deshabilitado}>⬇️ Archivo completo (${escH(r.archivos.length === 1 ? "." + extDe(r.archivos[0][0]) : r.archivos.length + " tablas")})</button>` +
      (r.resumenMd ? `<button type="button" class="btn fantasma" data-descargar="resumen">📊 Resumen estadístico (.md)</button>` : "") +
      (e.nb ? `<button type="button" class="btn fantasma" data-descargar="nb">📓 .ipynb sin salidas</button>` : "") + `</div>` +
      `<div class="pestanas" role="tablist">${pest.map(([k, t]) => `<button type="button" role="tab" id="tab-${e.id}-${k}" aria-controls="pan-${e.id}-${k}" aria-selected="${e.pestana === k}" data-pestana="${k}">${t}</button>`).join("")}</div>` +
      pest.map(([k]) => `<div class="panel" role="tabpanel" id="pan-${e.id}-${k}" aria-labelledby="tab-${e.id}-${k}"${e.pestana === k ? "" : " hidden"}>${e.pestana === k ? htmlPanel(e, k, a) : ""}</div>`).join("");
  }
  function cajaMensaje(e, texto) { const i = e._copias.push(texto) - 1; return `<div class="mensaje"><button type="button" class="btn peq copiar" data-copiar="${i}">Copiar</button>${escH(texto)}</div>`; }
  function htmlPanel(e, k, a) {
    if (k === "enviar") return htmlEnviar(e, a);
    if (k === "comparar") return htmlComparar(e);
    if (k === "resumen") return htmlResumen(e);
    return htmlOcupa(e);
  }
  function htmlEnviar(e, a) {
    if (sinDatos(e.resultado)) return `<div class="alerta warn">${SIN_FILAS}</div>`;
    const r = e.resultado, partes = e.partes, n = Math.max(1, partes.length), c = ctx();
    const patron = partes.length ? partes[0].nombreArchivo.replace("parte01", "parteXX").replace("parte001", "parteXXX") : "";
    const m = TD.mensajes(r.nombre, n, r.esTabla, c, patron, !!r.resumenMd);
    let h = c.peticion.trim() ? "" : `<div class="alerta info">💡 Escribe tu petición arriba («Qué quieres que haga Gemini») y aparecerá ya puesta en estos mensajes.</div>`;
    const tabla = () => `<div class="scroll"><table><tr><th>Archivo</th><th>≈ tokens</th><th>Contenido</th></tr>${partes.map((p) => `<tr><td>${escH(p.nombreArchivo)}</td><td class="n">${fmtInt(p.tokens)}</td><td>${escH(p.descripcion)}</td></tr>`).join("")}</table></div>`;
    if (a.cuaderno) {
      const fuentes = [TD.ARCHIVO_CONTEXTO, ...(r.resumenMd ? [`${raiz(r.nombre)}_resumen.md`] : []), ...(partes.length ? partes.map((p) => p.nombreArchivo) : r.archivos.map(([x]) => x))];
      h += `<p class="paso">1. Sube como fuentes del cuaderno (${fuentes.length} archivos, están en el .zip):</p><pre class="vista">${escH(fuentes.join("\n"))}</pre>`;
      h += `<p class="paso">2. Escribe en el chat del cuaderno:</p>${cajaMensaje(e, m.notebook)}`;
      if (partes.length) h += `<p class="paso">3. Si se salta partes, ve parte por parte:</p>${cajaMensaje(e, m.notebook_partial)}`;
      return h;
    }
    const st = TD.estadoAjuste(tokensDe(e), a.parte, a.contexto);
    if (!partes.length) {
      if (st === "overflow") h += `<div class="alerta bad">El archivo cabe en una parte de tu tamaño máximo, pero no en la memoria del plan junto a lo demás: revisa la memoria o reduce los datos.</div>`;
      return h + `<p class="paso">Adjunta <code>${escH(r.archivos[0][0])}</code> (o el .zip) y escribe:</p>${cajaMensaje(e, m.single)}`;
    }
    if (st === "overflow") h += `<div class="alerta bad">🚫 El total supera la memoria de tu plan: aunque envíes las partes, Gemini irá olvidando las primeras. Envía antes el <b>resumen estadístico</b>, reduce columnas o filas, usa un <b>cuaderno</b> o el <b>Método B</b>.</div>`;
    else h += `<div class="alerta warn">🧩 Cabe en la memoria de tu plan, pero no en un solo mensaje: envíalo en ${partes.length} partes.</div>`;
    h += `<p class="paso">Método A — las ${partes.length} partes en el mismo chat</p><p class="paso">1. Primer mensaje (copia y pega):</p>${cajaMensaje(e, m.first)}`;
    h += `<p class="paso">2. Un mensaje por parte: adjunta el archivo y escribe «Parte X de ${partes.length}».</p>${tabla()}`;
    h += `<p class="paso">3. Último mensaje:</p>${cajaMensaje(e, m.last)}`;
    h += `<p class="paso">Método B — parte por parte (si no cabe todo o Gemini se pierde), en cada parte:</p>${cajaMensaje(e, m.partial)}`;
    return h + `<p class="ayuda">Al final, pega en un chat nuevo todos los resultados parciales y pide que los combine sumando los conteos y las sumas.</p>`;
  }
  const PREVIA = 6000;
  const recorte = (t) => (t.length <= PREVIA ? t : t.slice(0, PREVIA) + `\n\n… [vista previa recortada; el archivo completo tiene ${fmtInt(t.length)} caracteres]`);
  function htmlComparar(e) {
    const r = e.resultado, despues = e.partes.length ? e.partes[0].texto : r.textoOptimizado;
    return `<div class="metricas">${metrica(fmtTokens(r.tokensAntes), "tokens antes")}${metrica(fmtTokens(tokensDe(e)), "tokens después")}${metrica(pctAhorro(r), "ahorro")}` +
      `${metrica(TD.fmtKB(e.tamano || 0), "tamaño original")}${metrica(TD.fmtKB(r.bytesDespues), "tamaño optimizado")}${metrica(String(numeroPartes(e)), "partes")}</div>` +
      `<div class="comparar" style="margin-top:10px"><div><h4>Antes (enviar el archivo tal cual)</h4><pre class="vista">${escH(recorte(r.vistaAntes || "(sin vista previa)"))}</pre></div>` +
      `<div><h4>Después (optimizado${e.partes.length ? ", parte 1" : ""})</h4><pre class="vista">${escH(recorte(despues))}</pre></div></div>`;
  }
  function htmlResumen(e) {
    const r = e.resultado;
    if (!r.esTabla) return `<p class="vacio">El resumen estadístico es para tablas (CSV, Excel, JSON o celdas pegadas). Este archivo es un documento.</p>`;
    if (!r.resumenTablas.length) return `<p class="vacio">No quedan filas tras los filtros.</p>`;
    return `<p class="ayuda">Calculado en tu navegador sobre todas las filas (tras los filtros): cifras exactas en ~${fmtInt(r.resumenTokens)} tokens. Envíalo junto con los datos (o en su lugar si no caben).</p>` +
      `<div class="fila-botones"><button type="button" class="btn peq" data-copiar="${e._copias.push(r.resumenMd) - 1}">Copiar resumen</button><button type="button" class="btn fantasma peq" data-descargar="resumen">Descargar .md</button></div>` +
      r.resumenTablas.map((t) => `<h4 style="margin:12px 0 4px">${escH(t.etiqueta)} · ${escH(t.forma)}</h4><div class="scroll"><table><tr><th>Columna</th><th>Tipo</th><th>Vacíos</th><th>Distintos</th><th>Resumen</th></tr>` +
        t.filas.map((p) => `<tr><td>${escH(p.columna)}</td><td>${escH(p.tipo)}</td><td class="n">${escH(p.vacios)}</td><td class="n">${fmtInt(p.distintos)}</td><td>${escH(p.resumen)}</td></tr>`).join("") + `</table></div>`).join("");
  }
  function htmlOcupa(e) {
    const r = e.resultado, filas = TD.queOcupaMas(r), max = Math.max(1, ...filas.map((f) => f.tokens));
    if (!filas.length) return `<p class="vacio">Nada que mostrar.</p>`;
    return `<p class="ayuda">${r.esTabla ? "Columnas que más tokens gastan. Si alguna no te hace falta, quítala en «Elegir columnas, filtrar y ordenar»." : "Secciones o bloques del documento que más tokens gastan."}</p>` +
      `<div class="barras">${filas.map((f) => `<div class="barra"><span title="${escH(f.etiqueta)}">${escH(f.etiqueta)}</span><i style="width:${Math.max(2, (100 * f.tokens) / max)}%"></i><em>~${fmtInt(f.tokens)} · ${Math.round(f.peso * 100)} %</em></div>`).join("")}</div>`;
  }

  /* ---------------------------------------------------------------- selección por tabla (columnas, filtros, orden) */
  const selDe = (e, hoja) => (e.seleccion[hoja] ||= { incluir: true, excluidas: [], filtros: [], ordenarPor: "", desc: true, maxFilas: 0, elegir: "primeras" });
  function htmlSeleccion(e) {
    const tablas = e.tablas.filter((t) => t.columnas.length), filas = tablas.reduce((s, t) => s + t.filas.length, 0);
    return `<details class="seleccion"><summary>🎛️ Elegir columnas, filtrar y ordenar · ${tablas.length} tabla(s), ${fmtInt(filas)} filas</summary><div class="sel-cuerpo">` +
      `<p class="ayuda">Quitar columnas y filas que Gemini no necesita es lo que más ahorra. El resumen estadístico se calcula siempre con todas las filas que pasan los filtros.</p>` +
      tablas.map((t, i) => htmlSelTabla(e, t, i)).join("") + `</div></details>`;
  }
  function htmlSelTabla(e, t, i) {
    const s = selDe(e, t.hoja), opcionesCol = t.columnas.map((c) => `<option value="${escH(c)}"${s.ordenarPor === c ? " selected" : ""}>${escH(c)}</option>`).join("");
    return `<div class="sel-tabla" data-hoja="${i}"><h4>${t.hoja ? `Hoja «${escH(t.hoja)}»` : "Tabla"} · ${fmtInt(t.filas.length)} filas × ${t.columnas.length} columnas</h4>` +
      `<label class="check"><input type="checkbox" data-sel="incluir"${s.incluir ? " checked" : ""}> Incluir esta tabla</label>` +
      `<span class="etq">Columnas (toca para quitar o volver a poner)</span><div class="chips">${t.columnas.map((c, j) => `<button type="button" class="chip${s.excluidas.includes(c) ? " fuera" : ""}" data-col="${j}" aria-pressed="${!s.excluidas.includes(c)}" title="${escH(c)}">${escH(c)}</button>`).join("")}</div>` +
      `<span class="etq">Filtros (se cumplen todos a la vez)</span><div class="filtros">${s.filtros.map((f, k) => htmlFiltro(t, f, k, `${e.id}-${i}`)).join("")}</div>` +
      `<button type="button" class="btn fantasma peq" data-sel="mas-filtro">+ Añadir filtro</button>` +
      `<div class="dos"><label class="campo">Ordenar por<select data-sel="orden"><option value="">(sin ordenar)</option>${opcionesCol}</select></label>` +
      `<label class="campo">Sentido<select data-sel="desc"><option value="1"${s.desc ? " selected" : ""}>De mayor a menor</option><option value="0"${s.desc ? "" : " selected"}>De menor a mayor</option></select></label>` +
      `<label class="campo">Máximo de filas (0 = todas)<input type="number" min="0" step="100" inputmode="numeric" data-sel="max" value="${s.maxFilas || 0}"></label>` +
      `<label class="campo">Si hay más filas, ¿cuáles?<select data-sel="elegir"><option value="primeras"${s.elegir === "primeras" ? " selected" : ""}>Las primeras (según el orden)</option><option value="azar"${s.elegir === "azar" ? " selected" : ""}>Al azar</option></select></label></div></div>`;
  }
  function htmlFiltro(t, f, k, prefijo) {
    const j = t.columnas.indexOf(f.columna), tipoCol = j >= 0 ? t.tipos[j] : "texto";
    const top = j >= 0 && tipoCol === "texto" ? [...new Map(t.filas.map((r) => [TD.fmtCelda(r[j], null), 1])).keys()].filter(Boolean).slice(0, 40) : [];
    const lista = `dl-${prefijo}-${k}`;
    return `<div class="filtro" data-filtro="${k}"><label>Columna<select data-f="columna">${t.columnas.map((c) => `<option value="${escH(c)}"${c === f.columna ? " selected" : ""}>${escH(c)}</option>`).join("")}</select></label>` +
      `<label>Condición<select data-f="tipo">${Object.entries(TD.FILTROS).map(([v, txt]) => `<option value="${v}"${v === f.tipo ? " selected" : ""}>${escH(txt)}</option>`).join("")}</select></label>` +
      (f.tipo === "entre" ? `<label>Desde<input data-f="desde" value="${escH(f.desde ?? "")}" placeholder="${tipoCol === "fecha" ? "AAAA-MM-DD" : "mín."}"></label><label>Hasta<input data-f="hasta" value="${escH(f.hasta ?? "")}" placeholder="${tipoCol === "fecha" ? "AAAA-MM-DD" : "máx."}"></label>`
        : `<label>Valores (separa con comas)<input data-f="valores" list="${lista}" value="${escH(f.valores ?? "")}" placeholder="Da igual mayúsculas y tildes"></label><datalist id="${lista}">${top.map((v) => `<option value="${escH(v)}">`).join("")}</datalist>`) +
      `<label class="check"><input type="checkbox" data-f="conVacias"${f.conVacias ? " checked" : ""}> Incluir filas sin dato</label>` +
      `<button type="button" class="btn fantasma peq quitar" data-sel="quitar-filtro" aria-label="Quitar filtro">Quitar</button></div>`;
  }
  function eventosSeleccion(ev) {
    const card = ev.target.closest(".res"), bloque = ev.target.closest(".sel-tabla");
    if (!card || !bloque) return false;
    const e = estado.entradas.find((x) => "res-" + x.id === card.id), t = e.tablas.filter((x) => x.columnas.length)[+bloque.dataset.hoja], s = selDe(e, t.hoja);
    const ctl = ev.target.closest("[data-sel],[data-col],[data-f]");
    if (!ctl) return false;
    // Botones (chips, añadir/quitar filtro) con «click»; casillas, desplegables y cuadros de texto solo con «change»
    // (abrir un desplegable no debe redibujarlo, y escribir un valor no debe recalcular en cada tecla)
    if ((ev.type === "click") !== (ctl.tagName === "BUTTON")) return ctl.tagName !== "BUTTON";
    let repintarBloque = false;
    if (ctl.dataset.col !== undefined && ev.type === "click") {
      const c = t.columnas[+ctl.dataset.col];
      s.excluidas = s.excluidas.includes(c) ? s.excluidas.filter((x) => x !== c) : [...s.excluidas, c];
      ctl.classList.toggle("fuera"); ctl.setAttribute("aria-pressed", String(!s.excluidas.includes(c)));
    } else if (ctl.dataset.sel) {
      const k = ctl.dataset.sel;
      if (k === "incluir") s.incluir = ctl.checked;
      else if (k === "orden") s.ordenarPor = ctl.value;
      else if (k === "desc") s.desc = ctl.value === "1";
      else if (k === "max") s.maxFilas = Math.max(0, Math.floor(+ctl.value || 0));
      else if (k === "elegir") s.elegir = ctl.value;
      else if (k === "mas-filtro" && ev.type === "click") {
        const j = 0, tipo = ["numero", "fecha"].includes(t.tipos[j]) ? "entre" : "contiene";
        s.filtros.push({ columna: t.columnas[j], tipo, valores: "", desde: "", hasta: "", conVacias: false }); repintarBloque = true;
      } else if (k === "quitar-filtro" && ev.type === "click") { s.filtros.splice(+ctl.closest("[data-filtro]").dataset.filtro, 1); repintarBloque = true; }
      else return false;
    } else if (ctl.dataset.f) {
      const f = s.filtros[+ctl.closest("[data-filtro]").dataset.filtro], k = ctl.dataset.f;
      if (k === "conVacias") f.conVacias = ctl.checked;
      else f[k] = ctl.value;
      if (k === "columna") { const j = t.columnas.indexOf(f.columna); f.tipo = ["numero", "fecha"].includes(t.tipos[j]) ? "entre" : "contiene"; f.valores = ""; f.desde = ""; f.hasta = ""; repintarBloque = true; }
      if (k === "tipo") repintarBloque = true;
    } else return false;
    if (repintarBloque) bloque.outerHTML = htmlSelTabla(e, t, +bloque.dataset.hoja);
    despues("sel-" + e.id, 120, () => { procesar(e); pintarTarjeta(e, card); pintarLista(); pintarGlobal(); });
    return true;
  }

  /* ---------------------------------------------------------------- descargas */
  async function crearZip(archivos) {
    const unicos = TD.nombresUnicos(archivos);
    try {
      const JSZip = await cargarLibreria("jszip"), z = new JSZip();
      for (const [n, c] of unicos) z.file(n, c);
      return await z.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } });
    } catch (err) {
      console.warn("JSZip no disponible: .zip sin compresión", err);
      return new Blob([TD.zipAlmacen(unicos)], { type: "application/zip" });
    }
  }
  const ajustesInstr = () => { const a = ajustes(); return { cuaderno: a.cuaderno, contexto: a.contexto, parte: a.parte, fuentes: a.cuaderno ? a.fuentes : 0 }; };
  async function accionDescarga(e, tipo, boton) {
    procesarPendientes();
    const r = e.resultado;
    if (!r || ((tipo === "completo" || tipo === "zip") && sinDatos(r))) return;
    if (tipo === "completo") {
      if (r.archivos.length === 1) descargar(r.archivos[0][0], r.archivos[0][1], r.archivos[0][0].endsWith(".csv") ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8");
      else descargar(`${raiz(r.nombre)}_tablas_gemini.zip`, await crearZip(r.archivos));
    } else if (tipo === "resumen") descargar(`${raiz(r.nombre)}_resumen.md`, r.resumenMd, "text/markdown;charset=utf-8");
    else if (tipo === "nb") {
      const limpio = JSON.parse(JSON.stringify(e.nb));
      for (const c of limpio.cells || []) { if (c.cell_type === "code") { c.outputs = []; c.execution_count = null; } delete c.attachments; }
      descargar(`${raiz(r.nombre)}_sin_salidas.ipynb`, JSON.stringify(limpio, null, 1), "application/json");
    } else if (tipo === "zip") {
      const t = boton.textContent; boton.disabled = true; boton.textContent = "Preparando…";
      try { descargar(`${raiz(r.nombre)}_para_gemini.zip`, await crearZip(TD.archivosParaEnviar(r, e.partes, ajustesInstr(), ctx()))); }
      finally { boton.disabled = false; boton.textContent = t; }
    }
  }
  async function descargarTodo() {
    procesarPendientes();
    const b = $("#b-todo"), listas = estado.entradas.filter(descargable), datos = [], archivos = [];
    if (!listas.length) return;
    b.disabled = true;
    try {
      for (const e of listas) { datos.push(TD.descripcionDatos(e.resultado, e.partes)); archivos.push(...TD.archivosParaEnviar(e.resultado, e.partes, ajustesInstr(), ctx(), raiz(e.nombre), false)); }
      archivos.unshift([TD.ARCHIVO_CONTEXTO, TD.fichaContexto(ctx(), datos)]);
      descargar("tokendiet_gemini.zip", await crearZip(archivos));
    } finally { b.disabled = false; }
  }

  /* ---------------------------------------------------------------- recuento exacto */
  const MAX_STAND = 63000;            // bytes del CUERPO JSON completo (el Worker admite 64 KB; el escape JSON también cuenta)
  const cuerpoTokens = (texto) => JSON.stringify({ texto, modelo: $("#modelo").value });
  const cabeEnStand = (texto) => TD.bytesUtf8(cuerpoTokens(texto)) <= MAX_STAND;
  const apiBase = () => (typeof window.apiStand === "function" ? window.apiStand() : "");
  async function pedirJson(url, opciones = {}, ms = 9000) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(url, { ...opciones, signal: ctl.signal, credentials: "omit", referrerPolicy: "no-referrer" });
      const j = await r.json().catch(() => ({}));
      return { status: r.status, j };
    } finally { clearTimeout(t); }
  }
  /* Muestra ≤ 60 KB repartida en 3 ventanas (inicio, mitad, final) para calibrar textos grandes */
  function muestraDe(texto) {
    let tam = 19000, m;
    do {
      const v = Math.min(tam, Math.floor(texto.length / 3)), medio = Math.max(0, Math.floor(texto.length / 2 - v / 2));
      m = [texto.slice(0, v), texto.slice(medio, medio + v), texto.slice(-v)].join("\n");
      tam = Math.floor(tam * 0.8);
    } while (!cabeEnStand(m) && tam > 50);
    return m;
  }
  async function contarStand(api, texto) {
    if (!texto.length) return { ok: true, tokens: 0, modelo: $("#modelo").value };      // nada que contar: sin llamar al servidor
    if (!cabeEnStand(texto)) { const e = new Error("El texto no cabe en una petición al stand (64 KB)."); e.status = 413; throw e; }
    const { status, j } = await pedirJson(api + "/api/tokens", { method: "POST", headers: { "Content-Type": "application/json" }, body: cuerpoTokens(texto) }, 15000);
    if (status === 200 && j.ok) return j;
    if (status === 422 && Array.isArray(j.modelos) && j.modelos.length) {       // el servidor no admite ese modelo: el suyo por defecto
      const r2 = await pedirJson(api + "/api/tokens", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto }) }, 15000);
      if (r2.status === 200 && r2.j.ok) return r2.j;
    }
    const e = new Error(status === 429 ? "Mucha gente midiendo a la vez: inténtalo dentro de un minuto." : status === 503 ? "El servidor del stand no tiene ahora el contador de Gemini: usa tu propia clave."
      : status === 404 ? "El servidor del stand aún no tiene el contador exacto (/api/tokens): usa tu propia clave." : `El servidor respondió ${status}.`);
    e.status = status; throw e;
  }
  async function medirConStand() {
    const msg = $("#exacto-msg"), b = $("#b-exacto"), api = apiBase();
    if (estado.midiendo) return;
    if (!api) { msg.textContent = "Modo autónomo: no hay servidor del stand configurado. Usa tu propia clave (abajo) o quédate con la estimación local."; return; }
    const listas = estado.entradas.filter((e) => e.resultado);
    const pt = [ctx().peticion, ctx().contexto].filter((x) => x.trim()).join("\n\n");
    if (!listas.length && !pt) { msg.textContent = "Añade algún archivo o escribe tu petición primero."; return; }
    procesarPendientes();
    estado.midiendo = true; b.disabled = true; msg.innerHTML = '<span class="spin"></span> Comprobando el servidor del stand…';
    try {
      const s = await pedirJson(api + "/api/health", {}, 4000).catch(() => null);
      if (!s || s.status !== 200) throw new Error("El servidor del stand no responde: se mantiene la estimación local.");
      if (s.j.tokens_exactos === false) throw new Error("El servidor del stand no tiene ahora el contador de Gemini: usa tu propia clave.");
      let ok = 0, fallos = 0, ultimo = "";
      for (const e of listas) {
        const texto = e.resultado.textoOptimizado;
        msg.innerHTML = `<span class="spin"></span> Midiendo «${escH(e.nombre)}» con Gemini…`;
        try {                         // un archivo que falla (413, 422, 429…) no detiene a los demás
          if (cabeEnStand(texto)) {
            const j = await contarStand(api, texto);
            e.exacto = { tokens: j.tokens, modo: "exacto", para: texto, via: "stand", modelo: j.modelo };
          } else {
            const m = muestraDe(texto), j = await contarStand(api, m);
            e.exacto = { tokens: m.length ? Math.round((j.tokens / m.length) * texto.length) : 0, modo: "calibrado", para: texto, via: "stand", modelo: j.modelo, muestra: TD.bytesUtf8(m) };
          }
          if (e.resultado && e.resultado.textoOptimizado === texto) repartir(e);
          ok++;
        } catch (err) {
          if (err.name === "AbortError" || err.status === 429 || err.status === 503) throw err;
          fallos++; ultimo = err.message;
        }
        pintarTodo();
      }
      if (pt) { const j = await contarStand(api, pt); estado.prompt = { exacto: j.tokens, para: pt }; }
      msg.textContent = fallos ? `⚠️ ${ok} archivo(s) medidos y ${fallos} con error (${ultimo}); en esos se mantiene la estimación local.`
        : `✅ Medido con Gemini (countTokens) en ${ok} archivo(s)${pt ? " y los campos de petición y contexto que has rellenado" : ""}. Los textos de más de 64 KB se calibran con una muestra.`;
    } catch (err) {
      msg.textContent = "⚠️ " + (err.name === "AbortError" ? "El servidor tardó demasiado: se mantiene la estimación local." : err.message);
    } finally { estado.midiendo = false; b.disabled = false; pintarTodo(); }
  }
  /* ---------- clave propia (directo navegador -> Google; nunca pasa por el stand) */
  const API_GOOGLE = "https://generativelanguage.googleapis.com/v1beta";
  async function google(ruta, cuerpo) {
    const clave = $("#clave").value.trim();
    if (!clave) throw new Error("Escribe tu clave primero.");
    const r = await fetch(API_GOOGLE + ruta, { method: cuerpo ? "POST" : "GET", headers: { "Content-Type": "application/json", "x-goog-api-key": clave }, body: cuerpo ? JSON.stringify(cuerpo) : undefined, credentials: "omit", referrerPolicy: "no-referrer" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || `HTTP ${r.status}`);
    return j;
  }
  const aBase64 = (file) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] || ""); r.onerror = () => ko(r.error); r.readAsDataURL(file); });
  async function cargarModelos() {
    const msg = $("#propia-msg");
    try {
      const j = await google("/models?pageSize=1000");
      const modelos = (j.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("countTokens") && /gemini/i.test(m.name)).map((m) => m.name.replace(/^models\//, "")).sort();
      if (!modelos.length) throw new Error("tu clave no devolvió modelos con countTokens");
      const prev = $("#modelo").value;
      $("#modelo").innerHTML = modelos.map((m) => `<option value="${escH(m)}">${escH(m)}</option>`).join("");
      if (modelos.includes(prev)) $("#modelo").value = prev;
      msg.textContent = `✅ ${modelos.length} modelos cargados.`;
    } catch (err) { msg.textContent = "❌ " + err.message; }
  }
  async function contarConMiClave() {
    procesarPendientes();
    const msg = $("#propia-msg"), b = $("#b-propia"), modeloSel = $("#modelo").value, modelo = encodeURIComponent(modeloSel);
    if (!$("#clave").value.trim()) { msg.textContent = "Escribe tu clave primero."; return; }
    b.disabled = true;
    let ok = 0, fallos = 0;
    try {
      for (const e of estado.entradas.filter((x) => x.estado === "listo")) {
        msg.innerHTML = `<span class="spin"></span> Contando «${escH(e.nombre)}»…`;
        try {
          if (e.resultado) {
            const texto = e.resultado.textoOptimizado;          // capturado ANTES del await
            const j = await google(`/models/${modelo}:countTokens`, { contents: [{ role: "user", parts: [{ text: texto }] }] });
            // si mientras tanto cambió el texto (filtros, ajustes) o el modelo, el recuento ya no vale: se descarta
            if (!e.resultado || e.resultado.textoOptimizado !== texto || $("#modelo").value !== modeloSel) { fallos++; e.avisoExacto = "cambió mientras se contaba"; continue; }
            e.exacto = { tokens: j.totalTokens || 0, modo: "exacto", para: texto, via: "propia" };
            repartir(e);
          } else if (e.media && e.archivo) {
            if (e.archivo.size > 19 * 1024 * 1024) throw new Error("más de 19 MB: se mantiene la estimación");
            const j = await google(`/models/${modelo}:countTokens`, { contents: [{ role: "user", parts: [{ inlineData: { mimeType: e.archivo.type, data: await aBase64(e.archivo) } }] }] });
            e.media.tokens = j.totalTokens || e.media.tokens; e.exactoMedia = true;
          }
          ok++;
        } catch (err) { fallos++; e.avisoExacto = err.message; if (/API key|PERMISSION|UNAUTHENTICATED|invalid/i.test(err.message) && !ok) throw err; }
        pintarTodo();
      }
      const pt = [ctx().peticion, ctx().contexto].filter((x) => x.trim()).join("\n\n");
      if (pt) { const j = await google(`/models/${modelo}:countTokens`, { contents: [{ role: "user", parts: [{ text: pt }] }] }); estado.prompt = { exacto: j.totalTokens || 0, para: pt }; }
      msg.textContent = fallos ? `⚠️ ${ok} contados y ${fallos} con error.` : `✅ Recuento exacto con tu clave (${ok} elemento(s)).`;
    } catch (err) { msg.textContent = "❌ " + err.message; }
    finally { b.disabled = false; pintarTodo(); }
  }

  /* ---------------------------------------------------------------- pintado general y eventos */
  function pintarTodo() { pintarLista(); pintarGlobal(); pintarResultados(); }
  function pintarPlan(reiniciar) {
    const a = ajustes(), p = TD.PLANES[$("#plan").value];
    $("#plan-ayuda").textContent = p.ayuda || "";
    if (reiniciar) { $("#contexto-tokens").value = p.contexto; $("#parte").value = a.cuaderno ? TD.PARTE_CUADERNO : p.parte; }
    $("#contexto-tokens").disabled = $("#plan").value !== "personalizado";
  }
  function quitar(id) {
    estado.entradas = estado.entradas.filter((e) => String(e.id) !== String(id));
    pintarTodo();
  }
  function iniciar() {
    $("#plan").innerHTML = Object.entries(TD.PLANES).map(([k, p]) => `<option value="${k}">${escH(p.etiqueta)}</option>`).join("");
    $("#plan").value = "gratis";
    pintarPlan(true);
    // Petición y contexto: vacíos por defecto, solo en el localStorage de este navegador
    try {
      $("#peticion").value = localStorage.getItem("td-peticion") || "";
      $("#contexto").value = localStorage.getItem("td-contexto") || "";
      // La clave propia vive SOLO en la memoria de esta pestaña: nunca se guarda ni se migra. Se borran las que
      // hubieran dejado versiones anteriores (td-clave, gtc-key) sin leerlas.
      ["td-clave", "gtc-key", "gtc-context"].forEach((k) => localStorage.removeItem(k));
    } catch (e) { /* almacenamiento bloqueado: funciona igual sin guardar */ }

    const zona = $("#zona"), input = $("#archivo");
    input.addEventListener("change", () => { [...input.files].forEach(leerArchivo); input.value = ""; });
    ["dragenter", "dragover"].forEach((t) => zona.addEventListener(t, (ev) => { ev.preventDefault(); zona.classList.add("encima"); }));
    ["dragleave", "drop"].forEach((t) => zona.addEventListener(t, (ev) => { ev.preventDefault(); zona.classList.remove("encima"); }));
    window.addEventListener("dragover", (ev) => ev.preventDefault());
    window.addEventListener("drop", (ev) => { ev.preventDefault(); [...(ev.dataTransfer ? ev.dataTransfer.files : [])].forEach(leerArchivo); });
    $("#b-pegado").addEventListener("click", anadirPegado);
    $("#pegado").addEventListener("input", () => despues("pegado", 300, () => {
      const t = $("#pegado").value;
      $("#pegado-tipo").textContent = !t.trim() ? "" : TD.pareceTabla(t) ? "Detectado: tabla (se compactará como tabla)." : "Detectado: texto.";
    }));
    $("#b-quitar").addEventListener("click", () => { estado.entradas = []; pintarTodo(); });

    const alEscribir = () => despues("ctx", 350, () => {
      try { localStorage.setItem("td-peticion", $("#peticion").value); localStorage.setItem("td-contexto", $("#contexto").value); } catch (e) { /* nada */ }
      if ($("#repetir").checked) reprocesarTodo(); else { pintarGlobal(); pintarResultados(); }
    });
    $("#peticion").addEventListener("input", alEscribir);
    $("#contexto").addEventListener("input", alEscribir);
    $("#b-limpiar").addEventListener("click", () => {
      $("#peticion").value = ""; $("#contexto").value = "";
      try { localStorage.removeItem("td-peticion"); localStorage.removeItem("td-contexto"); } catch (e) { /* nada */ }
      estado.prompt = { exacto: null, para: "" };
      reprocesarTodo();
    });
    // Configuración: cualquier cambio vuelve a optimizar todo (los archivos ya leídos se reutilizan)
    const seg = (id, alCambiar) => $(id).addEventListener("click", (ev) => { const b = ev.target.closest("button"); if (!b) return; $$(id + " button").forEach((x) => x.classList.toggle("on", x === b)); alCambiar(); });
    seg("#destino", () => { pintarPlan(true); $("#repetir").checked = ajustes().cuaderno; reprocesarTodo(); });
    seg("#formato", reprocesarTodo);
    $("#plan").addEventListener("change", () => { pintarPlan(true); reprocesarTodo(); });
    ["#contexto-tokens", "#parte", "#historial"].forEach((id) => $(id).addEventListener("input", () => despues("cfg", 250, reprocesarTodo)));
    ["#decimales", "#leyendas", "#constantes", "#duplicados", "#ultra", "#repetidas", "#repetir"].forEach((id) => $(id).addEventListener("change", reprocesarTodo));

    // Resultados (delegación): pestañas, copiar, descargar, quitar y panel de selección
    const res = $("#resultados");
    res.addEventListener("click", (ev) => {
      if (eventosSeleccion(ev)) return;
      const card = ev.target.closest(".res"), e = card && estado.entradas.find((x) => "res-" + x.id === card.id);
      const b = ev.target.closest("[data-pestana],[data-copiar],[data-descargar],[data-quitar]");
      if (!b) return;
      if (b.dataset.quitar) return quitar(b.dataset.quitar);
      if (!e) return;
      if (b.dataset.pestana) { e.pestana = b.dataset.pestana; pintarTarjeta(e, card); $(`#tab-${e.id}-${e.pestana}`)?.focus(); }
      else if (b.dataset.copiar !== undefined) {
        const i = +b.dataset.copiar;
        procesarPendientes();                          // copia lo que se ve ahora (no la selección de hace 120 ms)
        copiar((e._copias || [])[i] || "").then((ok) => { const t = b.textContent; b.textContent = ok ? "¡Copiado!" : "No se pudo"; setTimeout(() => (b.textContent = t), 1400); });
      } else if (b.dataset.descargar) accionDescarga(e, b.dataset.descargar, b).catch((err) => alert("No se pudo descargar: " + err.message));
    });
    res.addEventListener("change", eventosSeleccion);
    $("#lista").addEventListener("click", (ev) => { const b = ev.target.closest("[data-quitar]"); if (b) quitar(b.dataset.quitar); });
    $("#b-todo").addEventListener("click", () => descargarTodo().catch((err) => alert("No se pudo preparar el .zip: " + err.message)));
    $("#b-exacto").addEventListener("click", medirConStand);
    $("#b-modelos").addEventListener("click", cargarModelos);
    $("#b-propia").addEventListener("click", contarConMiClave);
    $("#modelo").addEventListener("change", () => { estado.entradas.forEach((e) => { e.exacto = null; }); estado.prompt = { exacto: null, para: "" }; pintarTodo(); });
    pintarTodo();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar); else iniciar();
})();
