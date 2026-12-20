/* AI Flu Project · núcleo de las experiencias «En vivo» (#futuro, #radar-tfg, #negocio).
   - Cliente de APIs públicas con timeout, caché local de 15 min, proxy del stand (si hay API_STAND_URL) y
     «Referencia offline» (assets/stand/offline_snapshot.js) como último respaldo.
   - Llamadas a los agentes IA con la regla de los 6 s, contados desde que se pulsa (incluye comprobar /api/health):
     después, respaldo determinista; si la IA llega más tarde, se sustituye.
   - Gráficos en canvas, impresión limpia (PDF desde el móvil) y panel oculto de configuración del stand.
   Sin dependencias. Las funciones puras se exportan también para Node (tests_stand/test_core.mjs). */
(function (root) {
  "use strict";
  const TTL = 15 * 60 * 1000;
  const NAV = typeof document !== "undefined";
  const Q = new URLSearchParams(NAV ? location.search : "");
  const OPC = { demo: Q.has("demo"), offline: Q.has("offline") };

  /* ========================= utilidades puras ========================= */
  const nf = {};
  const num = (x, d = 0) => (x == null || !isFinite(x) ? "—" : (nf[d] ||= new Intl.NumberFormat("es-ES", { maximumFractionDigits: d, minimumFractionDigits: d })).format(x));
  function eur(x, d = 0) {
    if (x == null || !isFinite(x)) return "—";
    // Intl conserva el signo de −0 y de los importes que se redondean a cero.
    return num(x <= 0 && x > -Math.max(0.005, 0.5 / 10 ** d) ? 0 : x, d) + " €";
  }
  const pct = (x, d = 1) => (x == null || !isFinite(x) ? "—" : num(x, d) + " %");
  const escH = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const plano = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function normal(rnd) { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); }
  const cuota = (P, tasaAnual, meses) => { if (P <= 0) return 0; const i = tasaAnual / 12; return i <= 0 ? P / meses : (P * i) / (1 - Math.pow(1 + i, -meses)); };
  function cuantil(ordenado, q) { if (!ordenado.length) return NaN; const p = clamp(q, 0, 1) * (ordenado.length - 1), i = Math.floor(p), f = p - i; return i + 1 < ordenado.length ? ordenado[i] * (1 - f) + ordenado[i + 1] * f : ordenado[i]; }
  function mediana(a) { return cuantil([...a].sort((x, y) => x - y), 0.5); }
  function haversine(lat1, lon1, lat2, lon2) {
    const R = 6371000, r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  /* CSV con comillas (formato csvdata del ECB Data Portal) */
  function filasCsv(texto) {
    const filas = []; let fila = [], campo = "", q = false;
    for (let i = 0; i < texto.length; i++) {
      const c = texto[i];
      if (q) { if (c === '"') { if (texto[i + 1] === '"') { campo += '"'; i++; } else q = false; } else campo += c; }
      else if (c === '"') q = true;
      else if (c === ",") { fila.push(campo); campo = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && texto[i + 1] === "\n") i++; fila.push(campo); filas.push(fila); fila = []; campo = ""; }
      else campo += c;
    }
    if (campo || fila.length) { fila.push(campo); filas.push(fila); }
    return filas.filter((f) => f.length > 1);
  }
  function csvBce(texto) {
    const f = filasCsv(String(texto || ""));
    if (!f.length) return [];
    const ti = f[0].indexOf("TIME_PERIOD"), vi = f[0].indexOf("OBS_VALUE");
    if (ti < 0 || vi < 0) return [];
    return f.slice(1).map((r) => [r[ti], parseFloat(r[vi])]).filter(([p, v]) => p && isFinite(v)).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  /* JSON-stat 2.0 (Eurostat) -> {geo: {periodo: valor}} con la categoría preferida (o la primera) en las demás dimensiones */
  function jsonstat(d, pref = {}) {
    if (!d || !Array.isArray(d.id) || !d.dimension) throw new Error("Respuesta de Eurostat sin estructura JSON-stat");
    const ids = d.id, size = d.size, cats = ids.map((k) => { const idx = d.dimension[k].category.index; return Array.isArray(idx) ? idx : Object.keys(idx).sort((a, b) => idx[a] - idx[b]); });
    const pasos = []; let acc = 1;
    for (let i = ids.length - 1; i >= 0; i--) { pasos[i] = acc; acc *= size[i]; }
    const gi = ids.indexOf("geo"), ti = ids.indexOf("time");
    const fijo = ids.map((k, i) => (i === gi || i === ti ? 0 : Math.max(0, cats[i].indexOf(pref[k] ?? cats[i][0]))));
    const out = {}, geos = gi >= 0 ? cats[gi] : ["_"];
    geos.forEach((g, a) => cats[ti].forEach((t, b) => {
      let pos = 0;
      ids.forEach((k, i) => { pos += pasos[i] * (i === gi ? a : i === ti ? b : fijo[i]); });
      const v = Array.isArray(d.value) ? d.value[pos] : d.value[String(pos)];
      if (v != null && isFinite(v)) (out[g] ||= {})[t] = +v;
    }));
    return out;
  }
  function ultimo(serie) {
    const ks = Object.keys(serie || {}).sort();
    return ks.length ? { valor: serie[ks.at(-1)], periodo: ks.at(-1) } : null;
  }
  const periodoBonito = (p) => { const m = /^(\d{4})-(\d{2})/.exec(p || ""); if (!m) return p || ""; return ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][+m[2] - 1] + "-" + m[1].slice(2); };

  /* ---------- agentes IA: regla de los 6 s (fábricas puras: los tests de Node les pasan dobles de red y reloj) ---------- */
  const SALUD_OK_MS = 60000, SALUD_FALLO_MS = 12000;   // /api/health: un fallo se recuerda solo 12 s (reintento rápido)
  function crearSaludIA(pedirJson, ahora = Date.now) {
    let s = null;
    return async function saludIA(api) {
      if (s && s.api === api && ahora() - s.t < (s.ok ? SALUD_OK_MS : SALUD_FALLO_MS)) return s;
      try { const j = await pedirJson(api + "/api/health", { timeout: 3000 }); s = { api, t: ahora(), ok: !!j.ia_disponible, j }; }
      catch (e) { s = { api, t: ahora(), ok: false, caido: true }; }
      return s;
    };
  }
  function crearIaPost({ apiBase, saludIA, fetch: red, ahora = Date.now }) {
    return async function iaPost(ruta, cuerpo, { rapido = 6000, maximo = 105000, alTardar } = {}) {
      const t0 = ahora();                       // el presupuesto de 6 s empieza al entrar (salud incluida)
      const api = apiBase();
      if (!api) return { modo: "sin_api" };
      const ctl = new AbortController();
      const trabajo = (async () => {
        const s = await saludIA(api);
        if (!s.ok) return { modo: s.caido ? "error" : "sin_ia", error: new Error(s.caido ? "el servidor del stand no responde" : "sin IA activa") };
        const tmax = setTimeout(() => ctl.abort(), Math.max(1000, maximo - (ahora() - t0)));
        try {
          const r = await red(api + ruta, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo), signal: ctl.signal });
          const j = await r.json().catch(() => ({}));
          // 429 (demasiadas_peticiones / stand_saturado): mucha gente a la vez; se explica con un mensaje propio
          if (r.status === 429) return { modo: "saturado", error: new Error(j.error || "HTTP 429") };
          if (!r.ok || !j.ok) throw new Error(j.error || "HTTP " + r.status);
          return { modo: "ia", j };
        } catch (e) { return { modo: "error", error: e }; } finally { clearTimeout(tmax); }
      })();
      let tc;
      const corte = new Promise((ok) => { tc = setTimeout(() => ok({ modo: "lento" }), Math.max(0, rapido - (ahora() - t0))); });
      const r = await Promise.race([trabajo, corte]);
      clearTimeout(tc);
      if (r.modo === "lento" && alTardar) trabajo.then((x) => alTardar(x.modo === "ia" ? x.j : null));
      return r;
    };
  }

  /* Claves de la caché local: versión de esquema + backend normalizado (no se mezclan datos de servidores distintos) */
  const ESQUEMA_CACHE = 2;
  function claveCache(k, api) {
    let origen = "directo";
    if (api) { try { const u = new URL(api); origen = (u.origin + u.pathname).replace(/\/+$/, ""); } catch (e) { origen = String(api); } }
    return `v${ESQUEMA_CACHE}|${origen}|${k}`;
  }
  /* Timeouts de fuente(): el proxy del stand 10 s (su origen tiene 15 s, pero el móvil no espera tanto) y la API directa 6 s.
     Si el proxy responde 504 (el origen no contestó) o 429 (saturado), NO se reintenta directo: tardaría igual o más. */
  const TIEMPO_PROXY_MS = 10000, TIEMPO_DIRECTO_MS = 6000;
  const sinReintentoDirecto = (e) => !!e && (e.status === 504 || e.status === 429);

  const CORE = { num, eur, pct, escH, plano, clamp, mulberry32, normal, cuota, cuantil, mediana, haversine, filasCsv, csvBce, jsonstat, ultimo, periodoBonito,
    crearSaludIA, crearIaPost, SALUD_OK_MS, SALUD_FALLO_MS, claveCache, ESQUEMA_CACHE, TIEMPO_PROXY_MS, TIEMPO_DIRECTO_MS, sinReintentoDirecto };
  if (typeof module !== "undefined" && module.exports) { module.exports = CORE; return; }

  /* ========================= navegador ========================= */
  if (OPC.demo) document.body.classList.add("s-demo");
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const apiBase = () => (typeof root.apiStand === "function" ? root.apiStand() : "");
  const cargar = (src) => (typeof root.load === "function" ? root.load(src) : new Promise((ok, ko) => {
    const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => ko(new Error("No se pudo cargar " + src)); document.head.appendChild(s);
  }));

  /* ---------- caché local (localStorage, 15 min), separada por backend y versión de esquema ---------- */
  const cache = {
    // base: el backend capturado al EMPEZAR la consulta (si #config cambia la API a mitad, no se mezclan cachés)
    get(k, base = apiBase()) { try { const e = JSON.parse(localStorage.getItem("aiflu:" + claveCache(k, base))); if (e && Date.now() - e.t < TTL) return e; } catch (e) { /* sin almacenamiento */ } return null; },
    set(k, v, o, base = apiBase()) {
      const dato = JSON.stringify({ t: Date.now(), v, o }), kk = "aiflu:" + claveCache(k, base);
      try { localStorage.setItem(kk, dato); } catch (e) { cache.limpiar(); try { localStorage.setItem(kk, dato); } catch (e2) { /* lleno */ } }
    },
    limpiar() { try { Object.keys(localStorage).filter((k) => k.startsWith("aiflu:")).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* nada */ } },
  };

  /* ---------- red ---------- */
  async function pedir(url, { timeout = 9000, metodo = "GET", cuerpo, cabeceras, tipo = "json" } = {}) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), timeout);
    try {
      const r = await fetch(url, { method: metodo, body: cuerpo, headers: cabeceras, signal: ctl.signal });
      if (!r.ok) { const e = new Error("HTTP " + r.status); e.status = r.status; throw e; }
      return tipo === "text" ? await r.text() : await r.json();
    } catch (e) {
      throw e.name === "AbortError" ? new Error("tiempo agotado") : e;
    } finally { clearTimeout(t); }
  }
  /* Fuente con caché -> proxy del stand -> API directa. Devuelve {datos, estado: vivo|cache, origen, consultado} */
  async function fuente({ clave, proxy, directo, opciones = {}, validar }) {
    if (OPC.offline) throw new Error("modo offline forzado (?offline=1)");
    const base = apiBase();               // una sola lectura: la misma API para leer, pedir y guardar
    const c = cache.get(clave, base);
    if (c) return { datos: c.v, estado: "cache", origen: c.o || "", consultado: new Date(c.t) };
    const api = base, intentos = [];
    if (api && proxy) intentos.push(["stand", api + proxy]);
    if (directo) intentos.push(["directo", directo]);
    let error = new Error("sin fuente");
    for (const [origen, url] of intentos) {
      try {
        const tope = origen === "stand" ? TIEMPO_PROXY_MS : TIEMPO_DIRECTO_MS;
        const datos = await pedir(url, { ...opciones, timeout: Math.min(tope, opciones.timeout || tope) });
        if (validar) validar(datos);
        cache.set(clave, datos, origen, base);
        return { datos, estado: "vivo", origen, consultado: new Date() };
      } catch (e) {
        error = e;
        if (origen === "stand" && sinReintentoDirecto(e)) break;      // 504/429 del Worker: directo tampoco llegaría a tiempo
      }
    }
    throw error;
  }
  let _offline, _intentosOffline = 0;
  const offline = () => (_offline ||= cargar("assets/stand/offline_snapshot.js" + (_intentosOffline++ ? "?r=" + _intentosOffline : ""))
    .then(() => root.STAND_OFFLINE || Promise.reject(new Error("sin datos")))
    .catch(() => { if (_intentosOffline < 3) _offline = null; return root.STAND_OFFLINE || null; }));   // un fallo de red no se queda «cacheado»
  const fechaOffline = (off) => (off && off.generado ? off.generado.slice(0, 10).split("-").reverse().join("/") : "");

  /* ---------- badges de estado ---------- */
  const ICONO = { vivo: "🟢", cache: "🟡", offline: "⚪", defecto: "⚪", error: "🔴", cargando: "⏳" };
  const ROTULO = { vivo: "En vivo", cache: "Caché 15 min", offline: "Referencia offline", defecto: "Valor por defecto", error: "No disponible", cargando: "Cargando" };
  function badge(estado, texto, titulo = "") { return `<span class="s-badge s-${estado}" title="${escH(titulo)}">${ICONO[estado] || ""} ${escH(texto)}</span>`; }
  function estadoGlobal(estados) {
    const vivos = estados.filter((e) => e === "vivo" || e === "cache").length;
    return vivos === estados.length ? "vivo" : vivos === 0 ? "offline" : "parcial";
  }

  /* ---------- datos macro (BCE y Eurostat) ---------- */
  const BCE = {
    euribor: { flujo: "FM", clave: "M.U2.EUR.RT.MM.EURIBOR1YD_.HSTA", nombre: "Euríbor 12 meses" },
    hipotecas: { flujo: "MIR", clave: "M.ES.B.A2C.AM.R.A.2250.EUR.N", nombre: "Tipo hipotecas nuevas (ES)" },
    deposito: { flujo: "FM", clave: "B.U2.EUR.4F.KR.DFR.LEV", nombre: "Facilidad de depósito BCE" },
    empresas: { flujo: "MIR", clave: "M.ES.B.A2A.A.R.0.2240.EUR.N", nombre: "Préstamos a empresas ≤1 M€ (ES)" },
  };
  const DEFECTO = { euribor: 3.3, hipotecas: 3.0, deposito: 2.5, empresas: 3.8, inflacion: 3.0, emancipacion: 30.2, vivienda_precio: 8 };
  const NOMBRE_MACRO = { inflacion: "Inflación IPCA (ES)", emancipacion: "Edad media de emancipación (ES)", vivienda_precio: "Precio de la vivienda (ES)" };
  const urlEurostat = (ds, qs) => [`/api/proxy/eurostat/${ds}?${qs}`, `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${ds}?${qs}`];
  async function eurostat(ds, pref, geos = ["ES"], ultimos = 12) {
    const qs = geos.map((g) => "geo=" + g).concat(Object.entries(pref).map(([k, v]) => `${k}=${encodeURIComponent(v)}`), ["lastTimePeriod=" + ultimos]).join("&");
    const [proxy, directo] = urlEurostat(ds, qs);
    const r = await fuente({ clave: `eu:${ds}?${qs}`, proxy, directo, validar: (d) => jsonstat(d, pref) });
    return { ...r, porGeo: jsonstat(r.datos, pref) };
  }
  async function bce(k, n = 13) {
    const s = BCE[k], q = `?format=csvdata&lastNObservations=${n}`;
    const r = await fuente({ clave: `bce:${k}:${n}`, proxy: `/api/proxy/bce/${s.flujo}/${s.clave}${q}`,
      directo: `https://data-api.ecb.europa.eu/service/data/${s.flujo}/${s.clave}${q}`, opciones: { tipo: "text" },
      validar: (t) => { if (!csvBce(t).length) throw new Error("BCE sin observaciones"); } });
    const filas = csvBce(r.datos), [periodo, valor] = filas.at(-1);
    return { valor, periodo, estado: r.estado, fuente: "BCE", nombre: s.nombre, serie: filas };
  }
  async function datoMacro(k) {
    try {
      if (BCE[k]) return await bce(k);
      if (k === "inflacion") {
        let r;
        try { r = await eurostat("prc_hicp_minr", { unit: "RCH_A", coicop18: "TOTAL" }, ["ES"], 13); }
        catch (e) { r = await eurostat("prc_hicp_manr", { unit: "RCH_A", coicop: "CP00" }, ["ES"], 13); }
        return { ...ultimo(r.porGeo.ES), estado: r.estado, fuente: "Eurostat", nombre: NOMBRE_MACRO[k] };
      }
      if (k === "emancipacion") {
        const r = await eurostat("yth_demo_030", { unit: "AVG", sex: "T" }, ["ES", "EU27_2020"], 3);
        return { ...ultimo(r.porGeo.ES), ue: ultimo(r.porGeo.EU27_2020), estado: r.estado, fuente: "Eurostat", nombre: NOMBRE_MACRO[k] };
      }
      if (k === "vivienda_precio") {
        const r = await eurostat("prc_hpi_a", { purchase: "TOTAL", unit: "RCH_A_AVG" }, ["ES"], 3);
        return { ...ultimo(r.porGeo.ES), estado: r.estado, fuente: "Eurostat", nombre: NOMBRE_MACRO[k] };
      }
      throw new Error("dato desconocido " + k);
    } catch (e) {
      const off = await offline(), m = off && off.macro && off.macro[k];
      if (m && m.valor != null) return { ...m, estado: "offline", fuente: m.fuente, nombre: BCE[k] ? BCE[k].nombre : NOMBRE_MACRO[k], fecha: fechaOffline(off) };
      return { valor: DEFECTO[k], periodo: "", estado: "defecto", fuente: "valor por defecto", nombre: BCE[k] ? BCE[k].nombre : NOMBRE_MACRO[k] };
    }
  }
  async function macro(claves) {
    const vals = await Promise.all(claves.map(datoMacro));
    return Object.fromEntries(claves.map((k, i) => [k, vals[i]]));
  }
  function badgesMacro(m, formatos = {}) {
    const estados = Object.values(m).map((x) => x.estado);
    if (estados.includes("cargando")) {
      return badge("cargando", "Consultando BCE y Eurostat…") + Object.values(m).filter((x) => x.estado !== "cargando")
        .map((x) => badge(x.estado, `${x.nombre}: ${num(x.valor, 2)}`, `${x.fuente} · ${ROTULO[x.estado]}`)).join("");
    }
    const g = estadoGlobal(estados);
    const off = Object.values(m).find((x) => x.fecha);
    const cab = g === "vivo" ? badge("vivo", "En vivo (BCE/Eurostat)") : g === "parcial" ? badge("cache", "Parcial: en vivo + referencia offline") : badge("offline", "Referencia offline" + (off ? ` (${off.fecha})` : ""));
    return cab + Object.entries(m).map(([k, x]) => badge(x.estado, `${x.nombre}: ${(formatos[k] || ((v) => pct(v, 2)))(x.valor)}${x.periodo ? " · " + periodoBonito(x.periodo) : ""}`, `${x.fuente} · ${ROTULO[x.estado]}`)).join("");
  }

  /* ---------- agentes IA: regla de los 6 s ---------- */
  // /api/health del stand (60 s si hay IA, 12 s si falla): sin IA activa no se hace la petición (respuesta inmediata, sin 503)
  const saludIA = crearSaludIA(pedir);
  const RESPALDO = {
    lento: "⚡ Respaldo determinista inmediato: la IA tarda más de 6 s (si responde, aparecerá aquí).",
    error: "⚙️ Respaldo determinista: el servidor IA del stand no respondió.",
    sin_ia: "⚙️ Respaldo determinista: el servidor del stand no tiene ahora IA activa (ni claves en la nube ni modelo cargado en LM Studio).",
    sin_api: "⚙️ Calculado en tu móvil con tus números (no hay servidor IA del stand configurado).",
    saturado: "👥 Mucha gente probando la IA a la vez: te mostramos el cálculo determinista.",
  };
  const iaPost = crearIaPost({ apiBase, saludIA, fetch: (...a) => fetch(...a) });
  const origenIA = (j) => `🤖 IA del stand · ${escH(j.proveedor)} (${escH(j.modelo)}) · ${num(j.ms / 1000, 1)} s`;

  /* ---------- gráficos en canvas ---------- */
  /* null si el <canvas> está en la página pero oculto (ancho 0, p. ej. en otra pestaña): NO se dibuja a 600 px
     deformado; se redibuja en el «resize» que se dispara al mostrarlo */
  function lienzo(cv, ancho, alto) {
    if (cv && cv.isConnected && !cv.clientWidth) return null;
    const dpr = root.devicePixelRatio || 1, W = cv.clientWidth || ancho || 600, H = cv.clientHeight || alto || 260;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    return { g, W, H };
  }
  function paso(x) { const p = Math.pow(10, Math.floor(Math.log10(x || 1))), f = x / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }
  const MUT = "#9fb0d6", LINEA = "#24304f";
  /* lineas(cv, {etiquetas, series:[{nombre,color,datos,ancho,guiones}], bandas:[{lo,hi,color}], yfmt, cero, cursor}) */
  function lineas(cv, o) {
    const lz = lienzo(cv, o.ancho, o.alto);
    if (!lz) return;
    const { g, W, H } = lz, L = 56, R = 12, T = 30, B = 26, n = o.etiquetas.length;
    const MUT = o.claro ? "#555" : "#9fb0d6", LINEA = o.claro ? "#d9dde8" : "#24304f", TXT = o.claro ? "#111" : "#dfe6ff";
    if (o.claro) { g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); }
    const vals = [];
    o.series.forEach((s) => s.datos.forEach((v) => v != null && isFinite(v) && vals.push(v)));
    (o.bandas || []).forEach((b) => vals.push(...b.lo, ...b.hi));
    if (o.cero) vals.push(0);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    if (lo === hi) { lo -= 1; hi += 1; }
    const st = paso((hi - lo) / 4); lo = Math.floor(lo / st) * st; hi = Math.ceil(hi / st) * st;
    const X = (i) => L + (n === 1 ? 0 : (i * (W - L - R)) / (n - 1)), Y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);
    g.font = "11px system-ui"; g.lineWidth = 1;
    for (let v = lo; v <= hi + st / 2; v += st) {
      g.strokeStyle = LINEA; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke();
      g.fillStyle = MUT; g.textAlign = "right"; g.fillText((o.yfmt || ((x) => num(x)))(v), L - 6, Y(v) + 4);
    }
    if (o.cero && lo < 0 && hi > 0) { g.strokeStyle = "#8a96b8"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(L, Y(0)); g.lineTo(W - R, Y(0)); g.stroke(); g.setLineDash([]); }
    const cada = Math.ceil(n / Math.max(2, Math.floor((W - L) / 46)));
    g.textAlign = "center"; g.fillStyle = MUT;
    o.etiquetas.forEach((e, i) => { if (i % cada === 0 || i === n - 1) g.fillText(e, X(i), H - 8); });
    (o.bandas || []).forEach((b) => {
      g.fillStyle = b.color; g.beginPath();
      b.lo.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))));
      for (let i = b.hi.length - 1; i >= 0; i--) g.lineTo(X(i), Y(b.hi[i]));
      g.closePath(); g.fill();
    });
    o.series.forEach((s) => {
      g.strokeStyle = s.color; g.lineWidth = s.ancho || 2.5; g.setLineDash(s.guiones || []); g.beginPath();
      let ini = false;
      s.datos.forEach((v, i) => { if (v == null || !isFinite(v)) return; ini ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)); ini = true; });
      g.stroke(); g.setLineDash([]);
    });
    let lx = L; g.textAlign = "left"; g.font = "12px system-ui";
    o.series.filter((s) => s.nombre).forEach((s) => {
      const w = g.measureText(s.nombre).width;
      if (lx + w + 22 > W - R) return;
      g.fillStyle = s.color; g.fillRect(lx, 9, 12, 4); g.fillStyle = TXT; g.fillText(s.nombre, lx + 16, 15); lx += w + 30;
    });
    if (o.cursor != null && o.cursor >= 0 && o.cursor < n) {
      const i = o.cursor, x = X(i);
      g.strokeStyle = "#ffffff88"; g.beginPath(); g.moveTo(x, T); g.lineTo(x, H - B); g.stroke();
      const lineasT = [o.etiquetas[i], ...o.series.filter((s) => s.nombre && s.datos[i] != null).map((s) => `${s.nombre}: ${(o.tfmt || o.yfmt || num)(s.datos[i])}`)];
      g.font = "12px system-ui";
      const bw = Math.max(...lineasT.map((t) => g.measureText(t).width)) + 16, bh = lineasT.length * 16 + 8;
      const bx = clamp(x + 10 + bw > W - R ? x - bw - 10 : x + 10, L, W - R - bw), by = T + 4;
      g.fillStyle = "rgba(7,10,20,.92)"; g.strokeStyle = "#38e1ff"; g.fillRect(bx, by, bw, bh); g.strokeRect(bx, by, bw, bh);
      g.fillStyle = "#eef2ff"; lineasT.forEach((t, k) => g.fillText(t, bx + 8, by + 18 + k * 16));
      o.series.forEach((s) => { if (s.datos[i] == null) return; g.fillStyle = s.color; g.beginPath(); g.arc(x, Y(s.datos[i]), 4, 0, 7); g.fill(); });
    }
    return { X, Y, L, R, n, W };
  }
  /* Cursor táctil: redibuja con el índice más cercano */
  function interactivo(cv, dibujar) {
    let n = 0;
    const indice = (e) => { const r = cv.getBoundingClientRect(), L = 56, R = 12; const x = e.clientX - r.left; return Math.round(((x - L) / Math.max(1, r.width - L - R)) * (n - 1)); };
    const mover = (e) => { n = dibujar(null).n; dibujar(clamp(indice(e), 0, n - 1)); };
    cv.addEventListener("pointermove", mover);
    cv.addEventListener("pointerdown", mover);
    cv.addEventListener("pointerleave", () => dibujar(null));
  }
  function barras(cv, { etiquetas, valores, color = "#38e1ff", yfmt = (v) => num(v), resaltar }) {
    const lz = lienzo(cv);
    if (!lz) return;
    const { g, W, H } = lz, L = 46, R = 10, T = 14, B = 26, n = valores.length;
    const max = Math.max(1, ...valores), st = paso(max / 4), hi = Math.ceil(max / st) * st, Y = (v) => T + ((hi - v) * (H - T - B)) / hi;
    g.font = "11px system-ui";
    for (let v = 0; v <= hi + st / 2; v += st) { g.strokeStyle = LINEA; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke(); g.fillStyle = MUT; g.textAlign = "right"; g.fillText(yfmt(v), L - 6, Y(v) + 4); }
    const bw = (W - L - R) / Math.max(1, n), cada = Math.ceil(n / Math.max(2, Math.floor((W - L) / 40)));
    valores.forEach((v, i) => {
      g.fillStyle = resaltar && resaltar(i) ? "#ffd23f" : color;
      g.fillRect(L + i * bw + 1, Y(v), Math.max(1, bw - 2), Y(0) - Y(v));
      if (i % cada === 0 || i === n - 1) { g.fillStyle = MUT; g.textAlign = "center"; g.fillText(etiquetas[i], L + i * bw + bw / 2, H - 8); }
    });
  }

  /* ---------- tarjetas de agentes ---------- */
  function tarjetasAgentes(cont, agentes, { origen = "", votos = false, consenso = "" } = {}) {
    const iconos = ["📊", "🧭", "😈"], iconosJ = ["💰", "⚙️", "🛡️"];
    cont.innerHTML = agentes.map((a, i) => `<article class="s-agente a${i + 1}">
      <h4>${(votos ? iconosJ : iconos)[i] || "🤖"} ${escH(a.rol)}${votos ? `<span class="s-voto ${a.voto === "INVIERTO" ? "si" : "no"}">${escH(a.voto)}</span>` : ""}</h4>
      ${a.titular ? `<div class="s-tit">${escH(a.titular)}</div>` : ""}
      <ul>${(a.argumentos || []).map((x) => `<li>${escH(x)}</li>`).join("")}</ul>
      ${a.recomendacion ? `<div class="s-rec">👉 ${escH(a.recomendacion)}</div>` : ""}
    </article>`).join("") + (consenso ? `<div class="s-consenso"><b>Veredicto:</b> ${escH(consenso)}</div>` : "") + (origen ? `<p class="s-origen">${origen}</p>` : "");
  }

  /* ---------- impresión y descargas ---------- */
  function hojaHTML(titulo, cuerpo) {
    const css = [...document.styleSheets].filter((s) => (s.href || "").includes("stand.css")).map((s) => { try { return [...s.cssRules].map((r) => r.cssText).filter((t) => t.startsWith(".s-hoja")).join("\n"); } catch (e) { return ""; } }).join("\n");
    return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escH(titulo)}</title><style>body{margin:16px;background:#fff}${css}@media print{body{margin:0}}</style></head><body><div class="s-hoja">${cuerpo}</div></body></html>`;
  }
  function imprimir(titulo, cuerpo) {
    const hoja = $("#print-sheet");
    hoja.innerHTML = `<div class="s-hoja">${cuerpo}</div>`;
    document.body.classList.add("s-imprimiendo");
    const t0 = document.title; document.title = titulo;
    const fin = () => { document.body.classList.remove("s-imprimiendo"); document.title = t0; root.removeEventListener("afterprint", fin); };
    root.addEventListener("afterprint", fin);
    setTimeout(() => { try { root.print(); } finally { setTimeout(() => { if (!matchMedia("print").matches) fin(); }, 1500); } }, 60);
  }
  function descargar(nombre, contenido, tipo = "text/html;charset=utf-8") {
    const url = URL.createObjectURL(new Blob([contenido], { type: tipo })), a = document.createElement("a");
    a.href = url; a.download = nombre; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  async function copiar(texto) {
    try { await navigator.clipboard.writeText(texto); return true; } catch (e) {
      const t = document.createElement("textarea"); t.value = texto; t.style.position = "fixed"; t.style.opacity = "0"; document.body.appendChild(t); t.select();
      let ok = false; try { ok = document.execCommand("copy"); } catch (e2) { ok = false; } t.remove(); return ok;
    }
  }
  function verEn(el, margen = 64) {   // deja sitio a la cabecera fija; «instant» porque la web usa scroll-behavior: smooth
    if (el) root.scrollTo({ top: el.getBoundingClientRect().top + root.scrollY - margen, behavior: "instant" });
  }
  function aviso(el, html, ms = 3500) { if (!el) return; el.innerHTML = html; if (ms) setTimeout(() => { if (el.innerHTML === html) el.innerHTML = ""; }, ms); }

  /* ---------- controles ---------- */
  function segmento(el, alCambiar) {
    el.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; e.preventDefault(); $$("button", el).forEach((x) => x.classList.toggle("on", x === b)); alCambiar(b.dataset.v); });
    return () => ($("button.on", el) || {}).dataset?.v;
  }
  function deslizadores(defs, alCambiar) {
    defs.forEach(([id, out, f]) => {
      const s = $("#" + id), o = $("#" + out);
      const upd = () => { o.textContent = f(+s.value); };
      s.addEventListener("input", () => { upd(); alCambiar(id); });
      upd();
    });
  }
  const fijar = (id, v) => { const s = $("#" + id); s.value = v; s.dispatchEvent(new Event("input")); };

  /* ---------- panel oculto del stand (validación y destino: assets/js/api_stand.js) ---------- */
  function abrirConfig() {
    const dlg = $("#cfg"), inp = $("#cfg-url"), salud = $("#cfg-salud");
    const validar = (u, modo) => (typeof root.validarApi === "function" ? root.validarApi(u, { modo }) : { ok: false, motivo: "falta api_stand.js" });
    const info = () => (typeof root.apiStandInfo === "function" ? root.apiStandInfo() : { url: apiBase(), origen: "—" });
    let guardada = ""; try { guardada = localStorage.getItem("aiflu_api") || ""; } catch (e) { /* nada */ }
    inp.value = guardada || apiBase();
    const pintarActual = () => {
      const { url, origen } = info();
      $("#cfg-actual").innerHTML = `En uso: <b>${escH(url || "—")}</b> · origen: ${escH(origen)}`;
      const v = validar(inp.value, "manual"), vq = v.ok ? validar(v.url, "param") : v, qr = $("#cfg-qr");
      if (vq.ok && root.QR) {
        const enlace = location.origin + location.pathname + "?api=" + encodeURIComponent(vq.url) + "#inicio";
        qr.innerHTML = root.QR.svg(enlace, { ecl: "M", border: 2 }) + `<span class="small mut">Escanéalo con otro móvil para configurarlo al instante</span>`;
      } else qr.innerHTML = v.ok ? `<span class="small mut">El QR de configuración solo se genera para el servidor institucional (${escH(root.OFICIAL || "")}), el único que admite ?api=. Otros servidores se configuran aquí, a mano.</span>` : "";
      return v;
    };
    $("#cfg-probar").onclick = async () => {
      const v = validar(inp.value, "manual");
      if (!v.ok) { salud.textContent = "❌ " + v.motivo; return; }
      salud.textContent = "Probando…";
      try {
        const j = await pedir(v.url + "/api/health", { timeout: 6000 });
        const nube = (j.proveedores || []).filter((p) => p.configurado).map((p) => p.nombre);
        const lm = j.lmstudio || {};
        salud.innerHTML = `✅ Servidor del stand v${escH(j.version)} · IA en la nube: <b>${escH(nube.join(", ") || "ninguna")}</b> · LM Studio: <b>${lm.modelo ? escH(lm.modelo) : lm.activo ? "activo sin modelo" : "no responde"}</b>${lm.aviso ? `<br><span class="mut">${escH(lm.aviso)}</span>` : ""}`;
      } catch (e) { salud.textContent = "❌ No responde: " + e.message; }
    };
    $("#cfg-guardar").onclick = () => {
      const r = root.guardarApiStand ? root.guardarApiStand(inp.value) : { ok: false, motivo: "falta api_stand.js" };
      if (!r.ok) { salud.textContent = "❌ " + r.motivo; return; }
      inp.value = r.url; pintarActual();     // ?api= ya fuera de la barra y destino efectivo actualizado
      salud.textContent = r.guardada ? "✅ Guardada en este móvil y ya en uso en esta pestaña." : "✅ En uso en esta pestaña (el navegador no deja guardarla en el móvil).";
    };
    $("#cfg-borrar").onclick = () => {
      const m = root.borrarApiStand ? root.borrarApiStand() : { url: "" };
      inp.value = ""; pintarActual();
      salud.textContent = m.url ? `Borrada: vuelve el servidor institucional (DEFAULT_API_STAND · ${m.url}).` : "Borrada: modo autónomo (respaldos deterministas).";
    };
    const autonomo = $("#cfg-autonomo");
    if (autonomo) autonomo.onclick = () => {
      if (root.usarModoAutonomo) root.usarModoAutonomo();
      inp.value = ""; pintarActual();
      salud.textContent = "✅ Modo autónomo en esta sesión: sin IA, solo cálculos deterministas en el móvil. «Borrar» vuelve al servidor institucional.";
    };
    inp.oninput = () => { const v = pintarActual(); salud.textContent = inp.value.trim() && !v.ok ? "⚠️ " + v.motivo : ""; };
    const alCerrar = () => { if (location.hash === "#config") history.replaceState(history.state, "", "#inicio"); };   // recargar no reabre el panel
    dlg.onclose = alCerrar; dlg.oncancel = alCerrar;
    $("form", dlg).onsubmit = () => setTimeout(alCerrar, 0);
    salud.textContent = "";
    pintarActual();
    if (!dlg.open) dlg.showModal();
  }

  root.STAND = Object.assign(root.STAND || {}, CORE, {
    OPC, $, $$, apiBase, cargar, cache, pedir, fuente, offline, fechaOffline, badge, estadoGlobal, ROTULO, BCE, DEFECTO, NOMBRE_MACRO, macro, datoMacro, RESPALDO, saludIA,
    eurostat, bce, badgesMacro, iaPost, origenIA, lienzo, lineas, interactivo, barras, tarjetasAgentes, hojaHTML, imprimir, descargar,
    copiar, aviso, verEn, segmento, deslizadores, fijar, abrirConfig,
  });
})(typeof window !== "undefined" ? window : globalThis);
