/* AI Flu Project · web móvil. Sin dependencias externas.
   Los datos reales se cargan bajo demanda (un .js por proyecto en assets/) para que la portada vuele en el móvil. */
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const nf = (d = 0) => new Intl.NumberFormat("es-ES", { maximumFractionDigits: d, minimumFractionDigits: d });
const fmt = (x, d = 0) => nf(d).format(x);
const eur = (x) => fmt(x) + " €";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const median = (a) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const quant = (s, q) => s[Math.min(s.length - 1, Math.max(0, Math.floor(q * (s.length - 1))))]; // s ordenado
const COL = { acc: "#ffd23f", cy: "#38e1ff", ok: "#3ddc97", bad: "#ff5d73", vio: "#a78bfa", mut: "#9fb0d6", line: "#24304f" };

/* ---------- carga perezosa de datos ---------- */
const _scripts = {};
function load(src) {
  return (_scripts[src] ||= new Promise((ok, ko) => {
    const s = document.createElement("script");
    s.src = src; s.onload = ok;
    // un microcorte de Wi-Fi no deja la vista rota para siempre: se olvida la promesa fallida y se quita el <script>
    s.onerror = () => { delete _scripts[src]; s.remove(); ko(new Error("No se pudo cargar " + src)); };
    document.head.appendChild(s);
  }));
}

/* ---------- gráfico de líneas en canvas ---------- */
function chart(cv, o) {
  if (cv.isConnected && !cv.clientWidth) return;     // oculto (otra pestaña): nada de dibujarlo deformado a 600 px
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 600, H = cv.clientHeight || 260;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const L = 48, R = o.right ?? 12, B = 26, n = o.labels.length;
  // En Flujos, reservar espacio para todas las filas de la leyenda antes de trazar el eje.
  const legend = [...o.series, ...(o.points || [])].filter((s) => s.name);
  const start = o.wrapLegend ? 12 : L;
  let lx = start, ly = 15;
  g.font = "12px system-ui"; g.textAlign = "left";
  legend.forEach((s) => {
    const w = g.measureText(s.name).width;
    if (lx + w + 22 > W - R) {
      if (!o.wrapLegend) return;
      lx = start; ly += 18;
    }
    g.fillStyle = s.color; g.fillRect(lx, ly - 6, 12, 4);
    g.fillStyle = "#dfe6ff"; g.fillText(s.name, lx + 16, ly); lx += w + 30;
  });
  const T = o.wrapLegend ? ly + 27 : 30;
  let vals = [];
  o.series.forEach((s) => s.data.forEach((v) => v != null && isFinite(v) && vals.push(v)));
  (o.bands || []).forEach((b) => vals.push(...b.lo, ...b.hi));
  (o.points || []).forEach((p) => p.data.forEach((v) => v != null && vals.push(v)));
  let lo = o.ymin ?? Math.min(...vals), hi = o.ymax ?? Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const pad = (hi - lo) * 0.08; if (o.ymin == null) lo -= pad; if (o.ymax == null) hi += pad;
  const step = niceStep((hi - lo) / 4); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const X = (i) => L + (n === 1 ? 0 : (i * (W - L - R)) / (n - 1)), Y = (v) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  g.font = "11px system-ui"; g.fillStyle = COL.mut; g.strokeStyle = COL.line; g.lineWidth = 1;
  for (let v = lo; v <= hi + step / 2; v += step) {
    g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(W - R, Y(v)); g.stroke();
    g.textAlign = "right"; g.fillText((o.yfmt || ((x) => fmt(x, step < 1 ? 1 : 0)))(v), L - 6, Y(v) + 4);
  }
  if (o.zero && lo < 0 && hi > 0) { g.strokeStyle = "#5b6a90"; g.setLineDash([4, 4]); g.beginPath(); g.moveTo(L, Y(0)); g.lineTo(W - R, Y(0)); g.stroke(); g.setLineDash([]); }
  const every = o.xStep || Math.ceil(n / Math.max(2, Math.floor((W - L) / 48)));
  g.textAlign = "center"; g.fillStyle = COL.mut;
  o.labels.forEach((lb, i) => { if (i % every === 0 || i === n - 1) g.fillText(lb, X(i), H - 8); });
  (o.bands || []).forEach((b) => {
    g.fillStyle = b.color; g.beginPath();
    b.lo.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))));
    for (let i = b.hi.length - 1; i >= 0; i--) g.lineTo(X(i), Y(b.hi[i]));
    g.closePath(); g.fill();
  });
  o.series.forEach((s) => {
    g.strokeStyle = s.color; g.lineWidth = s.width || 2.5; g.setLineDash(s.dash || []);
    g.beginPath(); let st = false;
    s.data.forEach((v, i) => { if (v == null || !isFinite(v)) return; st ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v)); st = true; });
    g.stroke(); g.setLineDash([]);
  });
  (o.points || []).forEach((p) => {
    g.fillStyle = p.color; g.strokeStyle = "#000"; g.lineWidth = 1;
    p.data.forEach((v, i) => { if (v == null) return; g.beginPath(); g.arc(X(i), Y(v), 4.5, 0, 7); g.fill(); g.stroke(); });
  });
}
function niceStep(x) { const p = Math.pow(10, Math.floor(Math.log10(x || 1))), f = x / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }

/* ---------- utilidades de UI ---------- */
function bars(el, rows, o = {}) {
  const max = o.max || Math.max(...rows.map((r) => Math.abs(r.v)));
  el.innerHTML = rows.map((r) => `<div class="b"><span>${esc(r.k)}</span><div class="t" style="width:${Math.max(2, (100 * Math.abs(r.v)) / max)}%;background:${r.c || COL.cy}"></div><span class="v">${esc(r.lab ?? fmt(r.v, o.d || 0))}</span></div>`).join("");
}
const kpis = (el, arr) => (el.innerHTML = arr.map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join(""));
function figs(el, list) {
  el.innerHTML = list.map(([src, cap]) => `<figure><img loading="lazy" decoding="async" src="${src}" alt="${esc(cap)}"><figcaption>${esc(cap)}</figcaption></figure>`).join("");
}
function sliders(ids, fn) {
  ids.forEach(([id, out, f]) => {
    const s = $("#" + id), o = $("#" + out);
    const upd = () => { o.textContent = f(+s.value); fn(); };
    s.addEventListener("input", upd); o.textContent = f(+s.value);
  });
}
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function gauss(rnd) { let u = 0; while (!u) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rnd()); }
/* Un temporizador por gráfico: con uno compartido, cada resize solo redibujaba el último gráfico registrado */
const onResize = (fn) => { let t; window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(fn, 150); }); };

/* =====================================================================
   ROUTER: #inicio, #futuro, #radar-tfg, #negocio (experiencias en vivo), #p1..#p6 (anclas de los QR),
   #pN/sim (pestaña de simulación), #proyectos / #mas / #en-vivo (bloques de la portada) y #config (panel del stand)
   ===================================================================== */
const ASSET_V = "20261219d";
const inits = {}, simInits = {}, done = new Set();
const VISTAS = /^(p[1-6]|futuro|radar-tfg|negocio)$/, ANCLAS = new Set(["mas", "proyectos", "en-vivo"]);
function route() {
  const h = (location.hash || "#inicio").slice(1), [v, tab] = h.split("/");
  if (v === "config") { if (!$("section.view.on")) mostrar("inicio"); abrirConfig(); return; }
  const id = VISTAS.test(v) ? v : "inicio";
  mostrar(id, v);
  if (id !== "inicio") {
    if (!done.has(id)) { done.add(id); inits[id] && inits[id]().catch((e) => fallo(id, e)); }
    if (/^p[1-6]$/.test(id)) { chipsProyectos(id); selectTab($("#v-" + id), tab === "sim" ? "sim" : "res"); }
  }
  if (ANCLAS.has(v)) requestAnimationFrame(() => document.getElementById(v)?.scrollIntoView({ block: "start" }));
  else window.scrollTo(0, 0);
}
function mostrar(id, v = id) {
  $$("section.view").forEach((s) => s.classList.toggle("on", s.id === "v-" + id));
  const nav = /^p[1-6]$/.test(id) || v === "proyectos" || v === "mas" ? "proyectos" : id;
  $$("nav.bottom a").forEach((a) => a.classList.toggle("on", a.dataset.v === nav));
  // los <canvas> de la vista recién mostrada se redibujan con su ancho real (móvil)
  requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
}
function chipsProyectos(id) {
  const sec = $("#v-" + id);
  if (!$(".s-pchips", sec)) {
    const nombres = ["Multimodal", "UAH", "Vivienda", "ABM", "Juegos", "Metasistema"];
    sec.insertAdjacentHTML("afterbegin", `<nav class="s-pchips" aria-label="Proyectos">${nombres.map((n, i) => `<a href="#p${i + 1}" data-p="p${i + 1}">${i + 1} · ${n}</a>`).join("")}</nav>`);
  }
  $$(".s-pchips a", sec).forEach((a) => a.classList.toggle("on", a.dataset.p === id));
}
function fallo(id, e) {
  console.error(e);
  const sec = $("#v-" + id);
  if (sec && !/^p[1-6]$/.test(id)) sec.insertAdjacentHTML("beforeend", `<p class="note">⚠️ No se pudo iniciar esta experiencia: ${esc(e.message || e)}. Recarga la página.</p>`);
  else err(e);
}
/* Experiencias en vivo: su código se carga solo al entrar (la portada sigue siendo ligera) */
[["futuro", "futuro"], ["radar-tfg", "radar"], ["negocio", "negocio"]].forEach(([vista, mod]) => {
  inits[vista] = async () => {
    await load(`assets/js/stand/core.js?v=${ASSET_V}`);
    await load(`assets/js/stand/${mod}.js?v=${ASSET_V}`);
    await window.STAND[mod]();
  };
});
/* Panel del stand: 5 toques en el logo (en menos de 3 s) o #config */
async function abrirConfig() {
  try {
    await Promise.all([load("assets/js/qr.js"), load(`assets/js/stand/core.js?v=${ASSET_V}`)]);
    window.STAND.abrirConfig();
  } catch (e) { err(e); }
}
let _toques = [];
document.getElementById("logo")?.addEventListener("click", () => {
  const t = Date.now();
  _toques = _toques.filter((x) => t - x < 3000).concat(t);
  if (_toques.length >= 5) { _toques = []; abrirConfig(); }
});
function selectTab(sec, t) {
  $$(".tabs button", sec).forEach((b) => b.setAttribute("aria-selected", b.dataset.tab === t));
  $$(".panel", sec).forEach((p) => p.classList.toggle("on", p.dataset.panel === t));
  const id = sec.id.slice(2), key = id + "-" + t;
  // Los <canvas> de la pestaña oculta no se dibujan (ancho 0): al mostrar «res» o «sim» se redibujan con su ancho real
  requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  if (t === "sim" && !done.has(key)) {
    done.add(key);
    (inits[id] && done.has(id) ? Promise.resolve() : Promise.resolve()).then(() => simInits[id] && simInits[id]().catch(err));
  }
}
function err(e) { console.error(e); alert("Error cargando datos: " + e.message); }
document.addEventListener("click", (e) => {
  const b = e.target.closest(".tabs button");
  if (!b) return;
  const sec = b.closest("section"); selectTab(sec, b.dataset.tab);
  history.replaceState(null, "", "#" + sec.id.slice(2) + (b.dataset.tab === "sim" ? "/sim" : ""));
});
window.addEventListener("hashchange", route);

/* =====================================================================
   P1 · MULTIMODAL
   ===================================================================== */
inits.p1 = async () => {
  await load("assets/p1_multimodal/multimodal.js");
  const s = window.MULTI.sentimiento;
  const draw = () => chart($("#c1sent"), { labels: s.map((x) => x.marca_de_tiempo), ymin: -1, ymax: 1, zero: true,
    series: [{ name: "Sentimiento (−1 pánico · +1 confianza)", color: COL.acc, data: s.map((x) => x.sentimiento_economico) }],
    points: [{ color: COL.cy, data: s.map((x) => x.sentimiento_economico) }] });
  draw(); onResize(draw);
  const P = "assets/p1_multimodal/";
  figs($("#p1figs"), [
    [P + "grafico_sentimiento_economico.webp", "Módulo I · Audio: sentimiento del discurso y regresión OLS"],
    [P + "grafico_extraccion_imagen.webp", "Módulo II · Imagen: series macro chinas extraídas de gráficos"],
    [P + "grafico_deconstruccion_video.webp", "Módulo III · Vídeo: deconstrucción de la reacción del mercado"],
    [P + "grafico_backtesting_multimodal.webp", "Backtesting de la cartera guiada por IA"],
    [P + "grafico_ml_y_benchmark.webp", "Machine learning (Random Forest / PCA) y benchmark de modelos"],
    [P + "grafico_montecarlo_multimodal.webp", "Monte Carlo de Merton: abanico de probabilidad, VaR y CVaR"],
  ]);
};
simInits.p1 = async () => {
  await Promise.all([load("assets/p1_multimodal/multimodal.js"), load(`assets/js/proyectos/multimodal_sim.js?v=${ASSET_V}`), load(`assets/js/stand/core.js?v=${ASSET_V}`)]);
  const mc = window.MULTI.montecarlo, M = window.SIM_MULTI, ST = window.STAND; let seed = 2026;
  let efecto = null;                       // {s, base:{mu,sig,lam}, aplicado:{mu,sig,lam}} del último titular analizado
  const def = { s1cap: 100000, s1mu: +(mc.retorno_anual_esperado_mu * 100).toFixed(1), s1sig: +(mc.volatilidad_anual_sigma * 100).toFixed(1), s1lam: mc.intensidad_saltos_lambda };
  const setDef = () => Object.entries(def).forEach(([k, v]) => ($("#" + k).value = v));
  setDef();
  /* Monte Carlo de Merton: 2.000 trayectorias × 252 días (misma semilla para comparar base y titular) */
  function simular(C, mu, sig, lam) {
    const mJ = mc.media_salto_shock_pct, sJ = mc.volatilidad_salto_pct, k = Math.exp(mJ + (sJ * sJ) / 2) - 1;
    const N = 2000, D = 252, dt = 1 / D, every = 6, nP = Math.floor(D / every) + 1;
    const rnd = mulberry32(seed), drift = (mu - (sig * sig) / 2 - lam * k) * dt, vol = sig * Math.sqrt(dt), pj = lam * dt;
    const snap = [...Array(nP)].map(() => new Float64Array(N)), fin = new Float64Array(N);
    for (let p = 0; p < N; p++) {
      let x = 0; snap[0][p] = C;
      for (let d = 1; d <= D; d++) {
        x += drift + vol * gauss(rnd);
        if (rnd() < pj) x += mJ + sJ * gauss(rnd);
        if (d % every === 0) snap[d / every][p] = C * Math.exp(x);
      }
      fin[p] = C * Math.exp(x);
    }
    return { N, every, qs: snap.map((a) => Array.from(a).sort((x, y) => x - y)), f: Array.from(fin).sort((a, b) => a - b) };
  }
  const run = () => {
    const C = +$("#s1cap").value, base = { mu: $("#s1mu").value / 100, sig: $("#s1sig").value / 100, lam: +$("#s1lam").value };
    const p = efecto ? M.impactoMC(efecto.s, base) : base;
    if (efecto) { efecto.base = base; efecto.aplicado = p; pintarAplicado(); }
    const { N, every, qs, f } = simular(C, p.mu, p.sig, p.lam);
    const q = (pp) => qs.map((s) => quant(s, pp));
    const sin = efecto ? simular(C, base.mu, base.sig, base.lam) : null;
    chart($("#c1mc"), { xStep: 7, right: 18, labels: qs.map((_, i) => "d" + i * every), yfmt: (v) => fmt(v / 1000) + "k",
      bands: [{ lo: q(0.05), hi: q(0.95), color: "rgba(56,225,255,.16)" }, { lo: q(0.25), hi: q(0.75), color: "rgba(56,225,255,.30)" }],
      series: [{ name: efecto ? "Mediana tras el titular" : "Mediana P50", color: COL.acc, data: q(0.5), width: 3 },
        ...(sin ? [{ name: "Mediana sin titular", color: COL.vio, data: sin.qs.map((s) => quant(s, 0.5)), width: 2, dash: [4, 3] }] : []),
        { name: "P5 (VaR 95 %)", color: COL.bad, data: q(0.05), dash: [6, 4] }, { name: "Capital inicial", color: COL.mut, data: qs.map(() => C), width: 1, dash: [3, 3] }] });
    const v95 = quant(f, 0.05), v99 = quant(f, 0.01), med = quant(f, 0.5);
    const tail = f.slice(0, Math.max(1, Math.floor(0.01 * N))), cvar = tail.reduce((a, b) => a + b, 0) / tail.length;
    const resultado = (v) => v > C ? "ganancia" : v < C ? "pérdida" : "sin cambio";
    kpis($("#k1"), [
      [fmt(med) + " $", "Patrimonio mediano a 1 año"],
      ...(sin ? [[(med >= quant(sin.f, 0.5) ? "+" : "") + fmt(med - quant(sin.f, 0.5)) + " $", "Efecto del titular en la mediana"]] : []),
      [fmt((100 * f.filter((v) => v > C).length) / N, 1) + " %", "Probabilidad de ganar"],
      [fmt(v95 - C) + " $", `VaR 95 % (${resultado(v95)})`],
      [fmt(v99 - C) + " $", `VaR 99 % (${resultado(v99)})`],
      [fmt(cvar - C) + " $", "CVaR 99 % (cola)"],
    ]);
  };
  sliders([["s1cap", "o1cap", (v) => fmt(v) + " $"], ["s1mu", "o1mu", (v) => fmt(v, 1) + " %"], ["s1sig", "o1sig", (v) => fmt(v, 1) + " %"], ["s1lam", "o1lam", (v) => fmt(v, 2)]], run);
  $("#b1new").onclick = () => { seed = (Math.random() * 1e9) | 0; run(); };
  $("#b1reset").onclick = () => { setDef(); $$("#v-p1 input[type=range]").forEach((s) => s.dispatchEvent(new Event("input"))); };

  /* ---------- analizador de titulares: /api/multimodal con la regla de los 6 s y respaldo léxico */
  const caja = $("#p1-resultado"), texto = $("#p1-texto");
  $("#p1-ejemplos").innerHTML = M.EJEMPLOS.map((e) => `<button type="button" class="s-chip" data-ej="${e.id}" title="${esc(e.fuente)}">${esc(e.etiqueta)}</button>`).join("");
  let ronda = 0;
  // Nueva ronda: una respuesta de la IA que llegue tarde ya no corresponde a lo que hay en pantalla y se descarta
  const nuevaRonda = (recalcular = false) => {
    ronda++; $("#p1-analizar").disabled = false;
    caja.innerHTML = "";
    if (efecto || recalcular) { efecto = null; run(); }
  };
  $("#p1-ejemplos").onclick = (e) => { const b = e.target.closest("[data-ej]"); if (!b) return; const ej = M.EJEMPLOS.find((x) => x.id === b.dataset.ej); nuevaRonda(true); texto.value = ej.texto; texto.dataset.fuente = ej.fuente; contar(); };
  const contar = () => { $("#p1-cuenta").textContent = `${texto.value.length}/600`; };
  texto.addEventListener("input", () => { nuevaRonda(); delete texto.dataset.fuente; contar(); });
  function pintarAplicado() {
    const el = $("#p1-aplicado");
    if (el && efecto) el.innerHTML = `Aplicado al Monte Carlo: μ ${fmt(efecto.base.mu * 100, 1)} % → <b>${fmt(efecto.aplicado.mu * 100, 1)} %</b> · σ ${fmt(efecto.base.sig * 100, 1)} % → <b>${fmt(efecto.aplicado.sig * 100, 1)} %</b> · λ ${fmt(efecto.base.lam, 2)} → <b>${fmt(efecto.aplicado.lam, 2)}</b>`;
  }
  function aplicar(res, info, fuenteEj) {
    const s = Math.max(-1, Math.min(1, +res.sentimiento || 0)), tono = res.tono || M.tonoDe(s), r = M.reaccion(s);
    const etq = { hawkish: ["bad", "Hawkish · restrictivo"], dovish: ["ok", "Dovish · expansivo"], neutral: ["mid", "Neutral"] }[tono] || ["mid", "Neutral"];
    const origen = info.ia ? `🤖 IA del stand · ${esc(info.ia.proveedor)} (${esc(info.ia.modelo)}) · ${fmt((info.ia.ms || 0) / 1000, 1)} s${info.tarde ? " · llegó después y sustituyó al respaldo" : ""}`
      : esc((ST.RESPALDO && ST.RESPALDO[info.respaldo]) || "⚙️ Respaldo determinista (análisis léxico en tu móvil).");
    caja.innerHTML = `<div class="p1-res"><div class="p1-termo" role="img" aria-label="Tono ${fmt(s, 2)} entre −1 dovish y +1 hawkish"><i style="left:${((s + 1) / 2) * 100}%"></i></div>` +
      `<div class="p1-escala"><span>−1 dovish</span><span>0</span><span>+1 hawkish</span></div>` +
      `<p><span class="pill ${etq[0]}">${etq[1]} ${s > 0 ? "+" : ""}${fmt(s, 2)}</span> <b>${esc(res.tema)}</b></p>` +
      `<blockquote class="p1-cita">«${esc(res.cita_clave)}»<span class="small mut"> · ${res.cita_verificada === false ? "frase del texto más parecida a la que propuso la IA" : "cita literal verificada en el texto"}</span></blockquote>` +
      `<p class="small"><b>Impacto en mercado:</b> ${esc(res.impacto_mercado)}</p><p class="small"><b>Por qué:</b> ${esc(res.explicacion)}</p>` +
      `<div class="kpis"><div class="kpi"><b>${r.bonos_pb > 0 ? "+" : ""}${r.bonos_pb} pb</b><span>Bono a 10 años (orientativo)</span></div><div class="kpi"><b>${r.bolsa_pct > 0 ? "+" : ""}${fmt(r.bolsa_pct, 1)} %</b><span>Bolsa (orientativo)</span></div>` +
      `<div class="kpi"><b>${r.divisa_pct > 0 ? "+" : ""}${fmt(r.divisa_pct, 1)} %</b><span>Divisa (orientativo)</span></div></div>` +
      `<p class="small" id="p1-aplicado"></p><div class="row"><button type="button" class="btn alt" id="p1-quitar">Quitar el efecto del titular</button></div>` +
      `<p class="s-origen">${origen}${fuenteEj ? ` · Texto: ${esc(fuenteEj)}` : ""}</p></div>`;
    efecto = { s };
    $("#p1-quitar").onclick = () => { nuevaRonda(); };
    run();
  }
  $("#p1-analizar").onclick = async () => {
    const t = texto.value.trim(), fuenteEj = texto.dataset.fuente || "";
    nuevaRonda(t.length < 10);
    const yo = ronda;
    if (t.length < 10) { caja.innerHTML = `<p class="note">Escribe o pega al menos 10 caracteres (o elige un ejemplo real).</p>`; return; }
    const btn = $("#p1-analizar");
    btn.disabled = true;
    caja.innerHTML = `<p class="s-origen">⏳ Analizando el texto (máximo 6 s)…</p>`;
    try {
      const local = M.analizar(t);
      const r = await ST.iaPost("/api/multimodal", { texto: t }, { rapido: 6000, alTardar: (j) => { if (yo === ronda && j && j.resultado) aplicar(j.resultado, { ia: j, tarde: true }, fuenteEj); } });
      if (yo !== ronda) return;
      if (r.modo === "ia") aplicar(r.j.resultado, { ia: r.j }, fuenteEj);
      else aplicar(local, { respaldo: r.modo }, fuenteEj);
    } finally { if (yo === ronda) btn.disabled = false; }
  };
  run(); onResize(run);
};

/* =====================================================================
   P2 · FINANCIACIÓN UAH
   ===================================================================== */
const miles = new Intl.NumberFormat("es-ES", { useGrouping: "always", maximumFractionDigits: 0 });
const eurUAH = (x) => miles.format(x) + "\u00a0€";
inits.p2 = async () => {
  await load("assets/p2_uah/uah.js");
  const U = window.UAH, cap = U.presupuesto_uah_capitulos, tot = cap.reduce((a, r) => a + r.Importe_Millones_EUR, 0);
  const g = (c) => cap.find((r) => r.Codigo === c);
  const uah = U.acuerdo_financiacion_madrid_2026_2031.find((r) => r.Universidad === "UAH");
  kpis($("#k2"), [
    [fmt(tot, 1) + "\u00a0M€", "Presupuesto UAH analizado"],
    [fmt(g("Cap_I").Porcentaje_Total, 1) + "\u00a0%", "Personal (Cap. 1, factor L)"],
    [fmt(g("Cap_VI").Importe_Millones_EUR, 2) + "\u00a0M€", "Inversión real (Cap. 6, factor K)"],
    [eurUAH(uah.Financiacion_Base_Anual_por_Estudiante_EUR), "Financiación base por estudiante"],
  ]);
  const fin = [...U.acuerdo_financiacion_madrid_2026_2031].sort((a, b) => b.Financiacion_Base_Anual_por_Estudiante_EUR - a.Financiacion_Base_Anual_por_Estudiante_EUR);
  bars($("#b2fin"), fin.map((r) => ({ k: r.Universidad, v: r.Financiacion_Base_Anual_por_Estudiante_EUR, lab: eurUAH(r.Financiacion_Base_Anual_por_Estudiante_EUR), c: r.Universidad === "UAH" ? COL.acc : COL.cy })));
  bars($("#b2gap"), U.brechas_desempeno_uah_vs_uc3m.map((r) => ({ k: r.Indicador.replace(/\s*\(%\)/, ""), v: r.Brecha_Puntos, lab: fmt(r.Brecha_Puntos, 1) + " pp", c: COL.bad })));
  $("#t2esc").innerHTML = "<tr><th>Escenario</th><th>Graduación 2030</th><th>Empleo Grupo 1</th><th>Base cotización</th></tr>" +
    U.escenarios_reforma_uah.map((r) => `<tr><td>${esc(r.Escenario)}</td><td class="n">${fmt(r.Tasa_Graduacion_Tiempo_2030_Pct, 1)} %</td><td class="n">${fmt(r.Tasa_Ajuste_Grupo1_4Anios_Pct, 1)} %</td><td class="n">${eur(r.Base_Cotizacion_Esperada_EUR)}</td></tr>`).join("");
  const P = "assets/p2_uah/";
  figs($("#p2figs"), [
    [P + "fig1_presupuesto_uah_L_K_mantenimiento.webp", "Fig. 1 · Presupuesto UAH: trabajo (L), capital (K) y mantenimiento"],
    [P + "fig2_comparativa_publica_privada_madrid.webp", "Fig. 2 · Universidades públicas y privadas de Madrid"],
    [P + "fig3_frontera_produccion_cuello_botella.webp", "Fig. 3 · Frontera de producción y cuello de botella"],
    [P + "fig4_evaluacion_impacto_DiD_escenarios.webp", "Fig. 4 · Evaluación de impacto (DiD) de los escenarios"],
  ]);
};
simInits.p2 = async () => {
  await load("assets/p2_uah/uah.js");
  const U = window.UAH, real = U.dinamica_capital_depreciacion_uah, tot = U.presupuesto_uah_capitulos.reduce((a, r) => a + r.Importe_Millones_EUR, 0);
  await load(`assets/js/proyectos/uah_sim.js?v=${ASSET_V}`);
  const SU = window.SIM_UAH, K0 = SU.K0;
  const years = []; for (let y = 2026; y <= 2035; y++) years.push(y);
  const run = (serie) => {
    const d = $("#s2dep").value / 100, m = $("#s2man").value / 100;
    let K = K0, acum = 0; const S = { K: [], D: [], I: [], M: [], R: [] };
    years.forEach((y, i) => {
      const I = (serie[i] || serie.at(-1)).I, D = d * K; acum += I; K = K + I - D;
      S.K.push(K); S.D.push(D); S.I.push(I); S.M.push(m * acum); S.R.push(D + m * acum);
    });
    const lab = years.map(String), pad = (k) => years.map((y) => (real.find((r) => r.Anio === y) || {})[k] ?? null);
    chart($("#c2k"), { labels: lab, series: [{ name: "Capital K", color: COL.acc, data: S.K, width: 3 }] });
    chart($("#c2f"), { labels: lab, ymin: 0, wrapLegend: true, series: [
      { name: "Inversión", color: COL.ok, data: S.I }, { name: "Depreciación", color: COL.bad, data: S.D },
      { name: "Mantenimiento", color: COL.vio, data: S.M }, { name: "Compromiso rígido", color: COL.acc, data: S.R, width: 3 }],
      points: [{ name: "Datos del informe", color: "#fff", data: pad("Compromiso_Rigido_Total_Derivado_de_K_M_EUR") }, { color: COL.bad, data: pad("Depreciacion_Estimada_M_EUR") }] });
    const cruce = years.find((y, i) => S.D[i] > S.I[i]);
    kpis($("#k2sim"), [
      [miles.format(S.K.at(-1)) + "\u00a0M€", "Capital en 2035 (" + (S.K.at(-1) >= K0 ? "crece" : "se descapitaliza") + ")"],
      [fmt(S.R.at(-1), 1) + "\u00a0M€", "Gasto rígido anual en 2035"],
      [fmt((100 * S.R.at(-1)) / tot, 1) + "\u00a0%", "Del presupuesto actual (" + fmt(tot, 0) + "\u00a0M€)"],
      [cruce ? String(cruce) : "Nunca", "Año en que la depreciación supera a la inversión"],
    ]);
  };
  /* ---------- Leontief (cuello de botella) + Becker (brecha salarial) con el capital útil 2026–2031 */
  const NOMBRE = { capital: "Capital (ladrillo y equipos)", curricular: "Relevancia curricular", evaluacion: "Exigencia evaluadora" };
  // invInforme: la inversión sigue la senda EXACTA del informe (inversion: null) hasta que alguien mueve su deslizador
  let invInforme = true, aplicando = false;
  const todo = () => {
    const m = SU.modelo({ inversion: invInforme ? null : +$("#s2inv").value, delta: +$("#s2dep").value, mantenimiento: +$("#s2man").value, relevancia: +$("#s2rel").value, exigencia: +$("#s2exi").value });
    run(m.serie);
    const vals = Object.values(m.techos), max = Math.max(1, ...vals.map(Math.abs));
    $("#p2-leontief").innerHTML = `<div class="p2-caja"><b>ΔY = min(α·ΔK, β·ΔI<sub>doc</sub>, γ·ΔD<sub>eval</sub>) = ${m.dY >= 0 ? "+" : ""}${eurUAH(Math.round(m.dY))}/año</b>` +
      Object.entries(m.techos).map(([k, v]) => `<div class="p2-techo${k === m.limitante ? " limita" : ""}"><span>${NOMBRE[k]}${k === m.limitante ? " · <b>LIMITANTE</b>" : ""}</span>` +
        `<i style="width:${Math.max(2, (100 * Math.max(0, v)) / max)}%"></i><em>${v >= 0 ? "+" : ""}${eurUAH(Math.round(v))}</em></div>`).join("") +
      `<p class="small">${m.techos.capital <= 0 ? "El capital útil no crece. La productividad del egresado queda limitada por el menor de los tres techos." :
        m.limitante === "capital" ? "El capital es ahora el cuello de botella: sin aulas, laboratorios y equipos al día, la reforma docente no rinde." :
        m.techos.capital > m.dY + 1 ? `El capital permitiría una mejora de ${eurUAH(Math.round(m.techos.capital))} al año, pero el factor limitante determina la variación efectiva (función de Leontief, sin sustitución).` :
          "Los tres factores están equilibrados: mejorar uno solo apenas cambia el resultado."}</p>` +
      `<p class="small mut">ΔK = ${m.dCapital >= 0 ? "+" : ""}${fmt(m.dCapital, 1)} puntos de capital útil (2031 frente a 2025) · gasto rígido en 2031: ${fmt(m.serie.at(-1).rigido, 1)} M€.</p></div>`;
    const pctUAH = (100 * m.salario) / Math.max(m.salario, SU.DATOS.salarioUC3M);
    $("#p2-becker").innerHTML = `<div class="p2-caja"><b>Base media de cotización a 4 años ADE-UAH (aproximación salarial): ${eurUAH(Math.round(m.salario))}</b>` +
      `<div class="p2-sal"><span>UAH</span><i style="width:${pctUAH}%"></i><em>${eurUAH(Math.round(m.salario))}</em></div>` +
      `<div class="p2-sal uc3m"><span>UC3M</span><i style="width:${(100 * SU.DATOS.salarioUC3M) / Math.max(m.salario, SU.DATOS.salarioUC3M)}%"></i><em>${eurUAH(SU.DATOS.salarioUC3M)}</em></div>` +
      `<p class="small">${m.brecha > 0 ? `Brecha frente a la UC3M: <b>${eurUAH(Math.round(m.brecha))}</b> (cerrada al ${fmt(Math.max(0, m.cierrePct), 0)} %).` : "La UAH iguala a la UC3M (brecha cerrada al 100 %)."} ` +
      `Coste de adiestramiento extra que descuenta la empresa (C<sub>train</sub>): ${eurUAH(SU.BRECHA)} → <b>${eurUAH(Math.round(m.cTrainExtra))}</b>.</p>` +
      `<p class="small mut">w₀ = VPMgL − C<sub>train</sub> (Becker, formación general). Referencias del informe: Escenario 1 = ${eurUAH(SU.DATOS.escenario1)}, Escenario 2 = ${eurUAH(SU.DATOS.escenario2)}.</p></div>`;
    chart($("#c2util"), { labels: SU.ANIOS.map(String), series: [{ name: "Tu escenario", color: COL.acc, data: m.serie.map((x) => x.K), width: 3 },
      { name: "Plan del informe", color: COL.mut, data: m.plan.map((x) => x.K), dash: [5, 4], width: 2 }] });
  };
  const limpiarEscenario = () => { $$("#p2-escenarios button").forEach((x) => x.classList.remove("on")); $("#p2-escenario-ayuda").textContent = ""; };
  // antes que sliders(): el estado se actualiza antes de recalcular
  ["s2inv", "s2dep", "s2man", "s2rel", "s2exi"].forEach((id) => $("#" + id).addEventListener("input", () => {
    if (aplicando) return;
    if (id === "s2inv") invInforme = false;
    limpiarEscenario();                                   // ya no es el escenario que estaba marcado
  }));
  const poner = (pares, informe) => {
    aplicando = true;
    try {
      invInforme = informe;
      pares.forEach(([id, v]) => { $("#" + id).value = v; $("#" + id).dispatchEvent(new Event("input")); });
    } finally { aplicando = false; }
  };
  sliders([["s2inv", "o2inv", (v) => invInforme ? "Plan del informe (31→35 M€)" : fmt(v) + " M€"], ["s2dep", "o2dep", (v) => fmt(v, 1) + " %"], ["s2man", "o2man", (v) => fmt(v, 1) + " %"],
    ["s2rel", "o2rel", (v) => v + " % de créditos"], ["s2exi", "o2exi", (v) => String(v)]], todo);
  $("#p2-escenarios").innerHTML = Object.entries(SU.ESCENARIOS).map(([k, e]) => `<button type="button" class="s-chip" data-esc="${k}" title="${esc(e.ayuda)}">${esc(e.etiqueta)}</button>`).join("");
  $("#p2-escenarios").onclick = (ev) => {
    const b = ev.target.closest("[data-esc]"); if (!b) return;
    const e = SU.ESCENARIOS[b.dataset.esc];
    poner([["s2inv", e.inversion === null ? 35 : e.inversion], ["s2dep", e.delta], ["s2man", e.mantenimiento], ["s2rel", e.relevancia], ["s2exi", e.exigencia]], e.inversion === null);
    $$("#p2-escenarios button").forEach((x) => x.classList.toggle("on", x === b));
    $("#p2-escenario-ayuda").textContent = `${e.etiqueta}: ${e.ayuda}`;
  };
  // ↺ Valores del informe: senda exacta [26,92, 31, 34, 35, 35, 35] y ningún escenario marcado
  $("#b2reset").onclick = () => { poner([["s2inv", 35], ["s2dep", 8.5], ["s2man", 6], ["s2rel", 15], ["s2exi", 35]], true); limpiarEscenario(); todo(); };
  todo(); onResize(todo);
};

/* =====================================================================
   P3 · VIVIENDA ESPACIAL
   ===================================================================== */
const eurM2 = (x) => miles.format(x) + "\u00a0€/m²";
const MAGMA = ["#000004", "#1d1147", "#51127c", "#822681", "#b63679", "#e65164", "#fb8861", "#fec287", "#fcfdbf"];
function ramp(t) { t = Math.max(0, Math.min(1, t)) * (MAGMA.length - 1); const i = Math.floor(t), f = t - i, a = MAGMA[i], b = MAGMA[Math.min(i + 1, MAGMA.length - 1)];
  const h = (s, k) => parseInt(s.slice(1 + 2 * k, 3 + 2 * k), 16); return `rgb(${[0, 1, 2].map((k) => Math.round(h(a, k) + (h(b, k) - h(a, k)) * f)).join(",")})`; }
const cuota = (P, r = 0.03, n = 30) => { const i = r / 12, N = n * 12; return (P * i) / (1 - Math.pow(1 + i, -N)); };
const nivelEsfuerzo = (pct) => pct <= 35 ? "ok" : pct <= 45 ? "mid" : "bad";
function mostrarEsfuerzo(pct) {
  const umbral = pct > 45 ? 45 : 35;
  return pct > umbral && pct < umbral + 0.005 ? `>${umbral} %` : fmt(pct, 2) + " %";
}

inits.p3 = async () => {
  await Promise.all([load("assets/p3_vivienda/distritos.js"), load("assets/p3_vivienda/viviendas.js")]);
  const V = window.VIV, DI = window.DIST;
  kpis($("#k3"), [
    [miles.format(V.n), "Viviendas reales georreferenciadas"],
    ["21", "Distritos oficiales (GeoJSON)"],
    ["I = " + fmt(+V.moran[0], 3), "Moran: el precio se agrupa en el espacio (p = " + V.moran[1] + ")"],
    [eurM2(V.curva.y[0]), "Precio medio a 0-2 km de Sol"],
  ]);
  bars($("#b3curva"), V.curva.x.map((x, i) => ({ k: x, v: V.curva.y[i], lab: eurM2(V.curva.y[i]), c: COL.acc })));
  const rows = DI.nombres.map((n, i) => ({ n, r: DI.renta[i][0], p: DI.renta[i][1] })).filter((x) => x.p).sort((a, b) => b.p - a.p);
  $("#t3dist").innerHTML = "<tr><th>Distrito</th><th>€/m² Ayto.</th><th>Renta hogar INE</th></tr>" +
    [...rows.slice(0, 5), null, ...rows.slice(-5)].map((x) => (x ? `<tr><td>${esc(x.n)}</td><td class="n">${miles.format(x.p)}\u00a0€</td><td class="n">${eur(x.r)}</td></tr>` : `<tr><td colspan="3" class="mut">…</td></tr>`)).join("");
};
simInits.p3 = async () => {
  await Promise.all([load("assets/p3_vivienda/distritos.js"), load("assets/p3_vivienda/viviendas.js")]);
  const V = window.VIV, DI = window.DIST, F = V.filas;
  const sel = $("#s3dist");
  sel.innerHTML = `<option value="-1">Todos los distritos</option>` + DI.nombres.map((n, i) => [n, i]).sort((a, b) => a[0].localeCompare(b[0], "es")).map(([n, i]) => `<option value="${i}">${esc(n)}</option>`).join("");
  $("#mapWrap").innerHTML = `<svg viewBox="0 0 ${DI.w} ${DI.h}" aria-label="Mapa de distritos de Madrid">${DI.paths.map((d, i) => `<path data-i="${i}" d="${d}"><title>${esc(DI.nombres[i])}</title></path>`).join("")}<g id="g3dots"></g></svg>`;
  $("#mapWrap").addEventListener("click", (e) => { const p = e.target.closest("path"); if (!p) return; sel.value = sel.value === p.dataset.i ? "-1" : p.dataset.i; run(); });
  sel.addEventListener("change", () => run());
  const rentaMedia = median(DI.renta.map((r) => r[0]).filter(Boolean));
  let last = null, nDictamen = 0;
  function renovarDictamen() {
    // Tanto los filtros como una nueva petición invalidan la anterior y liberan su botón.
    $("#b3ia").disabled = $("#b3iaTas").disabled = false;
    return ++nDictamen;
  }
  function invalidarDictamen(motivo) {
    renovarDictamen();
    const box = $("#d3");
    if (!box.hidden) { box.hidden = true; box.textContent = ""; $("#p3iaModo").textContent = modoIA() + ` Has cambiado ${motivo}: vuelve a pedir el dictamen.`; }
  }
  const minM2 = $("#s3min"), maxM2 = $("#s3max");
  // El último deslizador movido manda. Ajustar el otro antes de filtrar.
  [minM2, maxM2].forEach((s) => s.addEventListener("input", () => {
    if (+minM2.value <= +maxM2.value) return;
    const otro = s === minM2 ? maxM2 : minM2;
    otro.value = s.value;
    $(otro === minM2 ? "#o3min" : "#o3max").textContent = otro.value + " m²";
  }));
  function filtrar() {
    const d = +sel.value, pre = +$("#s3pre").value, a = +minM2.value, b = +maxM2.value;
    return { d, pre, a, b, m: F.filter((f) => f[5] <= pre && f[3] >= a && f[3] <= b && (d < 0 || f[0] === d)) };
  }
  function run() {
    invalidarDictamen("los filtros");
    const { d, pre, a, b, m } = filtrar();
    // coropletas: €/m² mediano de lo que encaja (gris si no hay oferta)
    const by = DI.nombres.map(() => []);
    m.forEach((f) => by[f[0]].push(f[5] / f[3]));
    const med = by.map((v) => (v.length ? median(v) : null)), ok = med.filter((x) => x != null);
    const lo = ok.length ? Math.min(...ok) : 0, hi = ok.length ? Math.max(...ok) : 1;
    $$("#mapWrap path").forEach((p, i) => { p.style.fill = med[i] == null ? "#2a3150" : ramp((med[i] - lo) / (hi - lo || 1)); p.classList.toggle("sel", i === d); });
    $("#l3lo").textContent = ok.length ? eurM2(lo) : ""; $("#l3hi").textContent = ok.length ? eurM2(hi) : "";
    const sample = m.length > 1200 ? m.filter((_, i) => i % Math.ceil(m.length / 1200) === 0) : m;
    $("#g3dots").innerHTML = sample.map((f) => `<circle cx="${f[1]}" cy="${f[2]}" r="3.2" fill="#38e1ff" fill-opacity=".75"/>`).join("");
    const precios = m.map((f) => f[5]), pm2 = m.map((f) => f[5] / f[3]);
    const rentaZona = d >= 0 && DI.renta[d][0] ? DI.renta[d][0] : rentaMedia, tu = +$("#s3ren").value;
    const mp = median(precios), esf = m.length ? (100 * cuota(0.8 * mp)) / (tu / 12) : NaN;
    kpis($("#k3sim"), [
      [miles.format(m.length), "Viviendas que encajan (de " + miles.format(F.length) + ")"],
      [m.length ? eur(mp) : "—", "Precio mediano"],
      [m.length ? eurM2(median(pm2)) : "—", "€/m² mediano"],
      [m.length ? fmt(mp / tu, 1) + " años" : "—", "Años de tu renta íntegra"],
      [m.length ? `<span class="pill ${nivelEsfuerzo(esf)}">${mostrarEsfuerzo(esf)}</span>` : "—", "Esfuerzo hipotecario (umbral BdE 35 %)"],
    ]);
    const top = [...m].sort((x, y) => x[5] / x[3] - y[5] / y[3]).slice(0, 8);
    $("#t3top").innerHTML = top.length ? "<tr><th>Distrito</th><th>m²</th><th>Hab.</th><th>Precio</th><th>€/m²</th><th>Metro</th></tr>" +
      top.map((f) => `<tr><td>${esc(DI.nombres[f[0]])}</td><td class="n">${f[3]}</td><td class="n">${f[4]}</td><td class="n">${eur(f[5])}</td><td class="n">${miles.format(f[5] / f[3])}</td><td class="n">${miles.format(f[6] * 1000)}\u00a0m</td></tr>`).join("")
      : `<tr><td class="mut">Ninguna vivienda cumple los filtros. Sube el presupuesto o baja los m².</td></tr>`;
    // distritos más asequibles con oferta para el dictamen
    const rank = med.map((v, i) => [v, i, by[i].length]).filter((x) => x[0] != null).sort((x, y) => x[0] - y[0]);
    last = { distrito: d >= 0 ? DI.nombres[d] : "toda la ciudad de Madrid", presupuesto: pre, m2: [a, b], n: m.length, precio_mediano: Math.round(mp) || 0,
      eur_m2_mediano: Math.round(median(pm2)) || 0, renta_hogar: tu, renta_media_zona_ine: rentaZona, anios_renta: +(mp / tu).toFixed(1) || 0,
      esfuerzo_hipotecario_pct: esf || 0, mas_asequibles: rank.slice(0, 3).map(([v, i, c]) => ({ distrito: DI.nombres[i], eur_m2: Math.round(v), ofertas: c })),
      moran_I: +V.moran[0] };
  }
  sliders([["s3pre", "o3pre", eur], ["s3min", "o3min", (v) => v + " m²"], ["s3max", "o3max", (v) => v + " m²"], ["s3ren", "o3ren", eur]], run);
  const apiP3 = () => (typeof apiStand === "function" ? apiStand() : "");     // se lee en cada uso: #config cambia el destino al momento
  const modoIA = () => (apiP3() ? "Conectado al servidor IA del stand." : WORKER_URL ? "Conectado a la IA (Cloudflare Worker)." : "Modo local: no hay servidor IA configurado, el dictamen se genera en tu móvil.");
  $("#p3iaModo").textContent = modoIA();
  /* Regla de los 6 s (como las experiencias en vivo): si la IA tarda, se muestra ya el dictamen local y, si la IA
     responde después con los mismos filtros, lo sustituye */
  const LENTO = Symbol("lento");
  async function pedirDictamenIA(API, datos) {
    if (API) {   // servidor del stand (/api/vivienda: solo {datos} estructurados)
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 30000);
        const r = await fetch(API + "/api/vivienda", { method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl.signal,
          body: JSON.stringify({ datos }) });
        clearTimeout(to);
        if (r.status === 429) return { nota: "👥 Mucha gente probando la IA a la vez: te mostramos el cálculo determinista." };
        const j = await r.json();
        if (j.texto) return { txt: `🤖 Dictamen IA (${j.proveedor || "stand"}):\n\n` + j.texto };
      } catch (e) { console.warn("Servidor del stand no disponible para el dictamen", e); }
    }
    if (WORKER_URL) {
      try {
        const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 20000);
        const r = await fetch(WORKER_URL, { method: "POST", headers: { "Content-Type": "application/json" }, signal: ctl.signal,
          body: JSON.stringify({ prompt: promptIA(datos) }) });
        clearTimeout(to);
        const j = await r.json();
        if (j.texto) return { txt: "🤖 Dictamen IA (Gemini):\n\n" + j.texto };
      } catch (e) { console.warn("Worker no disponible, uso el dictamen local", e); }
    }
    return {};
  }
  /* Dictamen de la búsqueda (datos) o de una tasación concreta (datos + tasacion), con la regla de los 6 s */
  async function dictamen(datos, btn) {
    const box = $("#d3"), n = renovarDictamen(), API = apiP3();
    const vigente = () => n === nDictamen;
    $("#p3iaModo").textContent = modoIA();
    box.hidden = false;
    if (!datos || (!datos.n && !datos.tasacion)) { box.textContent = dictamenLocal(datos); return; }   // 0 viviendas: se resuelve aquí, sin IA
    if (!API && !WORKER_URL) { box.textContent = dictamenLocal(datos); return; }
    box.textContent = datos.tasacion ? "Analizando la tasación…" : "Analizando tu búsqueda…";
    btn.disabled = true;
    const ia = pedirDictamenIA(API, datos);
    let tc;
    try {
      const r = await Promise.race([ia, new Promise((ok) => { tc = setTimeout(() => ok(LENTO), 6000); })]);
      clearTimeout(tc);
      if (!vigente()) return;                         // filtros cambiados o petición más nueva: respuesta obsoleta
      if (r !== LENTO) { box.textContent = r.txt || (r.nota ? r.nota + "\n\n" : "") + dictamenLocal(datos); return; }
      box.textContent = "⚡ La IA tarda más de 6 s: aquí tienes el dictamen local (si la IA responde, aparecerá aquí).\n\n" + dictamenLocal(datos);
      btn.disabled = false;
      const tarde = await ia;
      if (!vigente() || box.hidden) return;
      if (tarde.txt) box.textContent = tarde.txt + "\n\n(llegó después del dictamen local)";
    } finally { if (vigente()) btn.disabled = false; }
  }
  $("#b3ia").onclick = () => dictamen(last, $("#b3ia"));

  /* ---------- tasador hedónico: MCO sobre las 6.141 viviendas reales (se estima en ~15 ms al abrir la pestaña) */
  await load(`assets/js/proyectos/vivienda_sim.js?v=${ASSET_V}`);
  const H = window.SIM_VIV, modelo = H.ajustar(F, DI.nombres.length), tsel = $("#t3distrito");
  tsel.innerHTML = DI.nombres.map((n, i) => [n, i]).sort((a, b) => a[0].localeCompare(b[0], "es")).map(([n, i]) => `<option value="${i}">${esc(n)}</option>`).join("");
  let tasacion = null;
  const campos = [["t3m2", "m2"], ["t3hab", "hab"], ["t3metro", "metro"], ["t3anio", "anio"], ["t3precio", "precio"]];
  function rellenarTipica() {
    const v = H.tipica(F, +tsel.value);
    if (v) campos.forEach(([id, k]) => { $("#" + id).value = v[k]; });
    tasar();
  }
  function tasar() {
    const v = { d: +tsel.value, m2: +$("#t3m2").value, hab: +$("#t3hab").value, metro: +$("#t3metro").value, anio: +$("#t3anio").value, precio: +$("#t3precio").value };
    // cotas superiores = las que acepta el servidor (m² ≤ 5.000, hab. ≤ 30, metro ≤ 100 km, precio ≤ 100 M€)
    if (!(v.m2 >= 15 && v.m2 <= 1000 && v.precio >= 10000 && v.precio <= 100_000_000 && v.anio >= 1800 && v.anio <= 2026
      && v.hab >= 0 && v.hab <= 30 && v.metro >= 0 && v.metro <= 100)) {
      tasacion = null; $("#t3res").innerHTML = `<p class="note">Completa los datos: superficie de 15 a 1.000 m², hasta 30 habitaciones, metro a menos de 100 km, año entre 1800 y 2026 y un precio pedido (máx. 100 M€).</p>`; return;
    }
    const t = H.tasar(modelo, v), clase = t.veredicto === "Sobrevalorado" ? "bad" : t.veredicto === "Infravalorado" ? "ok" : "mid", nombre = DI.nombres[v.d];
    tasacion = H.cuerpoTasacion(nombre, v, t, modelo);
    $("#t3res").innerHTML = `<div class="kpis"><div class="kpi"><b>${eur(Math.round(t.justo / 1000) * 1000)}</b><span>Precio justo estimado (${miles.format(Math.ceil(t.intervalo[0]))}\u00a0€–${miles.format(Math.floor(t.intervalo[1]))}\u00a0€)</span></div>` +
      `<div class="kpi"><b>${t.desviacionPct >= 0 ? "+" : ""}${fmt(t.desviacionPct, 1)} %</b><span>Precio pedido frente al justo</span></div>` +
      `<div class="kpi"><b><span class="pill ${clase}">${t.veredicto}</span></b><span>z = ${fmt(tasacion.z, 2)} (umbral ±1)</span></div>` +
      `<div class="kpi"><b>${eurM2(t.eurm2)}</b><span>Mediana del distrito: ${t.eurm2Mediano ? eurM2(t.eurm2Mediano) : "—"}</span></div></div>` +
      (t.percentil === null ? "" : `<div class="p3-pos"><span>Más barato</span><div><i style="left:clamp(3%, ${t.percentil}%, 97%)"></i></div><span>Más caro</span></div><p class="small">Por €/m², esta vivienda está por encima del <b>${fmt(t.percentil, 0)} %</b> de las ${miles.format(t.ofertas)} ofertas reales de ${esc(nombre)}.</p>`) +
      `<p class="small mut">Modelo hedónico MCO con ${miles.format(modelo.n)} viviendas y ${modelo.k} parámetros: R² = ${fmt(modelo.r2, 3)}, σ = ${fmt(modelo.sigma, 3)} en logaritmos; corrección de Duan ×${fmt(modelo.duan, 3)}.</p>`;
  }
  // cualquier cambio del tasador deja obsoleto el dictamen que se ve (y el que esté en camino)
  tsel.addEventListener("change", () => { invalidarDictamen("la vivienda que tasas"); rellenarTipica(); });
  campos.forEach(([id]) => $("#" + id).addEventListener("input", () => { invalidarDictamen("la vivienda que tasas"); clearTimeout(tasar._t); tasar._t = setTimeout(tasar, 150); }));
  $("#b3tipica").onclick = () => { invalidarDictamen("la vivienda que tasas"); rellenarTipica(); };
  // la tasación se recalcula YA (sin esperar los 150 ms) con lo que hay escrito al pulsar
  $("#b3iaTas").onclick = () => { clearTimeout(tasar._t); tasar(); if (tasacion) dictamen({ ...(last || {}), tasacion }, $("#b3iaTas")); };
  run();
  rellenarTipica();
};
function promptIA(s) {
  return "Eres un economista urbano. Con estos datos reales de una búsqueda de vivienda en Madrid (idealista18 + Catastro + INE), " +
    "redacta un dictamen breve (máx. 120 palabras, en español, tono divulgativo para un estudiante) sobre si es asequible y qué alternativa recomiendas. Datos: " + JSON.stringify(s);
}
function dictamenLocal(s) {
  if (!s) return "Ajusta primero los filtros.";
  if (s.tasacion) {
    const t = s.tasacion, txt = { Sobrevalorado: "CARO ❌", Infravalorado: "BARATO ✅", "En precio": "EN PRECIO ⚖️" }[t.veredicto];
    return `📋 Dictamen local de la tasación (sin IA externa)\n\nVeredicto: ${txt}\n\n` +
      `• Vivienda en ${t.distrito}: ${miles.format(t.m2)} m², ${t.habitaciones} habitaciones, a ${fmt(t.metro_km, 2)} km del metro y construida en ${t.anio}.\n` +
      `• Precio pedido ${eur(t.precio_pedido)} frente a un precio justo de ${eur(t.precio_justo)} según el modelo hedónico (${t.desviacion_pct >= 0 ? "+" : ""}${fmt(t.desviacion_pct, 1)} %).\n` +
      `• Residuo estandarizado z = ${fmt(t.z, 2)}: ${Math.abs(t.z) <= 1 ? "dentro de ±1, la variación normal del mercado" : t.z > 1 ? "más de una desviación típica por encima: hay margen para negociar" : "más de una desviación típica por debajo: posible oportunidad (revisa estado, planta y cargas)"}.\n` +
      `• Por €/m² está por encima del ${fmt(t.percentil_distrito, 0)} % de las ofertas reales del distrito. El modelo explica el ${fmt(t.r2 * 100, 0)} % de la variación de precios (R²).\n\n` +
      `Recuerda: el modelo no ve el estado de la vivienda, la planta, la luz ni las reformas.`;
  }
  const alt = s.mas_asequibles.map((x) => `${x.distrito} (${eurM2(x.eur_m2)}, ${miles.format(x.ofertas)} ofertas)`).join(", ");
  if (!s.n) return `📋 Dictamen local\n\nCon ${eur(s.presupuesto)} y entre ${s.m2[0]} y ${s.m2[1]} m² no hay ninguna vivienda en ${s.distrito}. ` +
    `Prueba a subir el presupuesto o a reducir la superficie mínima. El mercado de Madrid tiene un fuerte gradiente centro-periferia: alejarse de Sol abarata el m² de forma notable.`;
  const v = { ok: "ASEQUIBLE ✅", mid: "EXIGENTE ⚠️", bad: "NO ASEQUIBLE ❌" }[nivelEsfuerzo(s.esfuerzo_hipotecario_pct)];
  return `📋 Dictamen local (sin IA externa)\n\nVeredicto: ${v}\n\n` +
    `• Encajan ${miles.format(s.n)} viviendas en ${s.distrito}, con un precio mediano de ${eur(s.precio_mediano)} (${eurM2(s.eur_m2_mediano)}).\n` +
    `• Con una renta de ${eur(s.renta_hogar)} al año, la vivienda mediana equivale a ${fmt(s.anios_renta, 1)} años de renta íntegra.\n` +
    `• Una hipoteca del 80 % a 30 años al 3 % supone un esfuerzo del ${mostrarEsfuerzo(s.esfuerzo_hipotecario_pct)} de tu renta mensual (el Banco de España recomienda no pasar del 35 %).\n` +
    (alt ? `• Distritos más asequibles con oferta que encaja: ${alt}.\n` : "") +
    `• Los precios están muy agrupados en el espacio (I de Moran = ${fmt(s.moran_I, 3)}): los distritos vecinos de una zona barata suelen ser también baratos.\n\n` +
    `Recuerda: no incluye la entrada (~20 %) ni los impuestos (~10 %).`;
}

/* =====================================================================
   P4 · ABM HOTELLING / SALOP (canvas táctil)
   ===================================================================== */
simInits.p4 = async () => {
  await load(`assets/js/proyectos/abm_sim.js?v=${ASSET_V}`);
  const A = window.SIM_ABM, PRECIO = 1, COSTE_MG = 0.2;     // precio fijo del helado (€) y coste marginal para Cournot
  const opciones = () => ({ circular: mode === "s", v: +$("#s4v").value, p: PRECIO, t: +$("#s4t").value, calidades: [+$("#s4q").value] });
  const cv = $("#abmCanvas"), g = cv.getContext("2d"), W = cv.width, H = cv.height;
  const COLS = ["#ff6b35", "#2ea3f2", "#ffd23f", "#3ddc97", "#c77dff", "#ff4d8d", "#9ef01a", "#f8f9fa"];
  const NC = 600, DELTA = 0.01, MIN_GAIN = 1, MAX_STEPS = 250;
  let mode = "h", dist = "u", carts = [], cons = [], steps = 0, timer = null, stable = false;
  const rnd = mulberry32(7);
  function sample() {
    cons = [];
    for (let i = 0; i < NC; i++) {
      let x;
      if (dist === "u") x = rnd();
      else if (dist === "n") do x = 0.5 + 0.15 * gauss(rnd); while (x < 0 || x >= 1);
      else do x = (rnd() < 0.5 ? 0.25 : 0.75) + 0.08 * gauss(rnd); while (x < 0 || x >= 1);
      cons.push(x);
    }
  }
  const wrap = (x) => (mode === "h" ? Math.min(1, Math.max(0, x)) : (x + 1) % 1);
  // Con precio de reserva y calidad (abm_sim.js): −1 = el bañista no compra (camina demasiado para lo que vale el helado)
  // empate exacto (dos carritos en el mismo sitio): el bañista se reparte a partes iguales
  function shares(pos) { const s = pos.map(() => 0), o = opciones(); cons.forEach((x) => { const l = A.empatados(x, pos, o); l.forEach((i) => { s[i] += 1 / l.length; }); }); return s; }
  function step() {
    if (carts.length < 2 || steps >= MAX_STEPS) return false;
    let moved = false;
    carts.forEach((c, i) => {
      const pos = carts.map((k) => k.p);
      let best = c.p, bs = shares(pos)[i];
      // solo se mueve si gana al menos MIN_GAIN bañistas en alguno de los desplazamientos probados
      // mira un poco más lejos (1 %, 3 % y 10 %) para no atascarse en zonas vacías, pero avanza de paso en paso
      const base = bs;
      [-0.1, -0.03, -DELTA, DELTA, 0.03, 0.1].forEach((dlt) => { const t = pos.slice(); t[i] = wrap(c.p + dlt); const s = shares(t)[i];
        if (s >= base + MIN_GAIN && s > bs) { bs = s; best = wrap(c.p + Math.sign(dlt) * DELTA); } });
      if (best !== c.p) { c.p = best; moved = true; }
    });
    stable = !moved;
    steps++; return !stable && steps < MAX_STEPS;
  }
  function draw() {
    g.clearRect(0, 0, W, H); g.fillStyle = "#0a1020"; g.fillRect(0, 0, W, H);
    const pos = carts.map((c) => c.p), o = opciones();
    g.font = "bold 22px system-ui"; g.textAlign = "center";
    if (mode === "h") {
      const x0 = 40, x1 = W - 40, yb = H - 120, X = (v) => x0 + v * (x1 - x0);
      g.fillStyle = "#1b5e8a"; g.fillRect(0, yb + 40, W, H - yb - 40); // mar
      g.fillStyle = "#e9c46a"; g.fillRect(x0, yb, x1 - x0, 40); // arena
      const NB = 40, hist = Array.from({ length: NB }, () => Array(pos.length + 1).fill(0));
      cons.forEach((x, i) => hist[Math.min(NB - 1, Math.floor(x * NB))][A.eleccion(x, pos, o, i) + 1]++);
      const mx = Math.max(...hist.map((h) => h.reduce((a, b) => a + b))), bw = (x1 - x0) / NB;
      g.globalAlpha = 0.85;
      hist.forEach((h, b) => {
        let y = yb;
        h.forEach((n, j) => {
          if (!n) return;
          const bh = (n / mx) * (yb - 120);
          g.fillStyle = j ? COLS[j - 1] : "#4b587c";
          y -= bh; g.fillRect(x0 + b * bw + 1, y, bw - 2, bh);
        });
      });
      g.globalAlpha = 1;
      g.fillStyle = "#1e293b"; g.font = "600 26px system-ui"; g.fillText("toca la arena para colocar un carrito", W / 2, yb + 29);
      g.strokeStyle = "#ffffff55"; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(X(0.5), 70); g.lineTo(X(0.5), yb); g.stroke(); g.setLineDash([]);
      // Separar solo las insignias cuando varios carritos convergen en el mismo punto.
      const badges = pos.map((p, i) => ({ x: X(p), i })).sort((a, b) => a.x - b.x);
      let prev = x0 - 64;
      badges.forEach(({ x, i }, j) => {
        const bx = Math.min(Math.max(x, prev + 64), x1 - 64 * (badges.length - j - 1));
        prev = bx;
        g.strokeStyle = COLS[i]; g.lineWidth = 3;
        g.beginPath(); g.moveTo(bx, 84); g.lineTo(x, yb - 38); g.stroke();
        g.fillStyle = "#0f172a"; g.lineWidth = 5;
        g.beginPath(); g.arc(bx, 58, 26, 0, 2 * Math.PI); g.fill(); g.stroke();
        g.fillStyle = "#fff"; g.font = "bold 32px system-ui"; g.fillText(String.fromCharCode(65 + i), bx, 69);
        g.fillStyle = COLS[i]; g.strokeStyle = "#000"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x, yb - 6); g.lineTo(x - 16, yb - 38); g.lineTo(x + 16, yb - 38); g.closePath(); g.fill(); g.stroke();
      });
    } else {
      const cx = W / 2, cy = H / 2 + 10, R = Math.min(W, H) * 0.36, angulo = (v) => v * 2 * Math.PI - Math.PI / 2;
      g.strokeStyle = "#e9c46a"; g.lineWidth = 26; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
      cons.forEach((x, k) => { const elegido = A.eleccion(x, pos, o, k), r = R - 34 - (k % 9) * 7, a = angulo(x);
        g.fillStyle = elegido < 0 ? "#4b587c" : COLS[elegido]; g.fillRect(cx + r * Math.cos(a) - 2, cy + r * Math.sin(a) - 2, 4, 4); });
      A.gruposSalop(pos).forEach((grupo) => {
        const a = angulo(pos[grupo[0]]), x = cx + R * Math.cos(a), y = cy + R * Math.sin(a), arco = 2 * Math.PI / grupo.length;
        grupo.forEach((i, j) => {
          g.fillStyle = COLS[i]; g.beginPath(); g.moveTo(x, y); g.arc(x, y, 17, j * arco, (j + 1) * arco); g.fill();
        });
        g.strokeStyle = "#000"; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 17, 0, 7); g.stroke();
        g.fillStyle = "#fff"; g.font = "bold 22px system-ui";
        const etiqueta = grupo.map((i) => String.fromCharCode(65 + i)).join("·");
        const margen = Math.min(60, (grupo.length - 1) * 12);
        g.fillText(etiqueta, cx + (R + 40 + margen) * Math.cos(a), cy + (R + 40) * Math.sin(a) + 8, 130);
      });
      g.fillStyle = "#e2e8f0"; g.font = "600 25px system-ui"; g.fillText("toca el paseo circular", cx, cy + 8);
    }
    const s = shares(pos);
    $("#sh4").innerHTML = carts.map((c, i) => {
      const pct = (100 * s[i]) / NC;
      const label = pct < 11 ? "" : `${String.fromCharCode(65 + i)} ${Math.round(pct)}%`;
      return `<div style="width:${pct}%;background:${COLS[i]}">${label}</div>`;
    }).join("");
    $("#st4").innerHTML = carts.length < 2 ? "Añade al menos <b>2 carritos</b> tocando el dibujo." :
      `Paso ${steps} · ${stable ? "<b style='color:#3ddc97'>Sin mejora en los movimientos probados</b>" : steps >= MAX_STEPS ? "Ciclo dinámico (sin estabilizarse tras 250 pasos)" : "los carritos buscan más clientes…"}` +
      (mode === "h" && carts.length === 2 ? " · Óptimo social: ¼ y ¾" : "") +
      (mode === "s" && stable && dist === "u" ? " · En el Salop teórico con mercado cubierto, demanda uniforme y precios y calidades iguales, la cuota es constante entre dos vecinos fijos." : "");
    extras(pos);
  }
  /* Métricas en vivo + tarjetas de Salop (costes fijos) y Cournot */
  function extras(pos) {
    const o = opciones(), m = A.mercado(cons, pos, o), alc = A.alcance(o);
    kpis($("#k4"), [
      [pos.length ? m.cuotas.map((c, i) => `${String.fromCharCode(65 + i)} ${Math.round((100 * c) / NC)}%`).join(" · ") : "—", "Cuota de mercado de cada carrito"],
      [`${fmt(m.perdidos)} (${fmt(m.perdidosPct, 0)} %)`, "Clientes perdidos (no compran)"],
      [pos.length ? fmt(m.distanciaMedia * 100, 1) + " % playa" : "—", "Distancia media caminada"],
      [alc >= 1 ? "toda la playa" : fmt(alc * 100, 1) + " % playa", "Lo máximo que camina un bañista"],
    ]);
    const t = o.t, F = +$("#s4f").value, S = A.salop({ t, F, c: COSTE_MG });
    $("#r4salop").innerHTML = `<p class="small mut">Estas fórmulas suponen mercado cubierto (todos compran) y simetría (carritos idénticos y equidistantes, bañistas repartidos uniformemente).</p>` +
      `<div class="kpis"><div class="kpi"><b>${S.nL}</b><span>Carritos con libre entrada (n* = √(t/F) = ${fmt(S.nLibre, 2)})</span></div>` +
      `<div class="kpi"><b>${S.nO}</b><span>Óptimo social (n° = ½·√(t/F) = ${fmt(S.nOptimo, 2)})</span></div>` +
      `<div class="kpi"><b>${fmt(S.precio, 2)} €</b><span>Precio de equilibrio c + t/n</span></div><div class="kpi"><b>${fmt(S.perdida, 3)}</b><span>Pérdida de bienestar (costes de más)</span></div></div>` +
      (S.nL <= S.nO ? `<p class="small mut">Con costes fijos tan altos solo es viable 1 carrito, que coincide con el óptimo social entero.</p>`
        : `<p class="small mut">Entran carritos hasta que uno más haría negativo el beneficio t/n² − F. En el modelo continuo, la libre entrada da el doble de carritos que el óptimo social.</p>`);
    $("#b4libre").textContent = S.nL > 8 ? `Colocar 8 carritos (con libre entrada serían ${S.nL}; el paseo dibuja 8 como máximo)`
      : S.nL === 1 ? "Colocar el único carrito de libre entrada" : `Colocar los ${S.nL} carritos de libre entrada`;
    const n = Math.max(1, pos.length), Cn = A.cournot({ n, v: o.v, c: COSTE_MG, N: NC }), Mo = A.cournot({ n: 1, v: o.v, c: COSTE_MG, N: NC });
    $("#r4cournot").innerHTML = `<div style="overflow-x:auto"><table><tr><th></th><th>Precio</th><th>Bañistas servidos</th><th>Beneficio por carrito</th></tr>` +
      `<tr><td>Este ABM (precio fijo, compiten en ubicación)</td><td class="n">${fmt(PRECIO, 2)} €</td><td class="n">${fmt(NC - m.perdidos)}</td><td class="n">${fmt(pos.length ? ((PRECIO - COSTE_MG) * (NC - m.perdidos)) / n : 0)} €</td></tr>` +
      `<tr><td>Cournot con ${n} carrito${n > 1 ? "s" : ""}</td><td class="n">${fmt(Cn.precio, 2)} €</td><td class="n">${fmt(Cn.Q)}</td><td class="n">${fmt(Cn.beneficio)} €</td></tr>` +
      `<tr><td>Monopolio (1 carrito)</td><td class="n">${fmt(Mo.precio, 2)} €</td><td class="n">${fmt(Mo.Q)}</td><td class="n">${fmt(Mo.beneficio)} €</td></tr>` +
      `<tr><td>Competencia perfecta (Bertrand)</td><td class="n">${fmt(COSTE_MG, 2)} €</td><td class="n">${fmt(NC * (1 - COSTE_MG / o.v))}</td><td class="n">0 €</td></tr></table></div>` +
      `<p class="small mut">Cournot: demanda lineal P = v·(1 − Q/N) con v = precio de reserva, N = ${NC} bañistas y coste marginal ${fmt(COSTE_MG, 2)} €. Más competidores bajan el precio hacia el coste marginal.</p>`;
  }
  const stop = () => { clearInterval(timer); timer = null; $("#b4play").textContent = "▶ Play"; };
  $("#b4play").onclick = () => { if (timer) return stop(); if (steps >= MAX_STEPS || carts.length < 2) return; $("#b4play").textContent = "⏸ Pausa";
    timer = setInterval(() => { const m = step(); draw(); if (!m && carts.length >= 2) stop(); }, 90); };
  $("#b4step").onclick = () => { step(); draw(); };
  $("#b4clear").onclick = () => { stop(); carts = []; steps = 0; stable = false; draw(); };
  $$("#g4mode button").forEach((b) => (b.onclick = () => { $$("#g4mode button").forEach((x) => x.classList.toggle("on", x === b)); mode = b.dataset.m; stop(); carts = []; steps = 0; stable = false; seed(); draw(); }));
  $("#s4dist").onchange = (e) => { dist = e.target.value; sample(); steps = 0; stable = false; draw(); };
  cv.addEventListener("pointerdown", (e) => {
    const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) * W) / r.width, y = ((e.clientY - r.top) * H) / r.height;
    if (carts.length >= 8) return;
    let p;
    if (mode === "h") p = Math.min(1, Math.max(0, (x - 40) / (W - 80)));
    else { const a = Math.atan2(y - (H / 2 + 10), x - W / 2) + Math.PI / 2; p = ((a / (2 * Math.PI)) % 1 + 1) % 1; }
    carts.push({ p: Math.round(p * 100) / 100 }); steps = 0; stable = false; draw();
  });
  function seed() { carts = mode === "h" ? [{ p: 0.05 }, { p: 0.7 }] : [{ p: 0 }, { p: 0.1 }, { p: 0.5 }]; }
  // Precio de reserva, calidad, transporte y coste fijo: cambian la demanda, así que el equilibrio se vuelve a buscar
  const reiniciar = () => { steps = 0; stable = false; draw(); };
  sliders([["s4v", "o4v", (x) => fmt(x, 2) + " €"], ["s4q", "o4q", (x) => "+" + fmt(x, 2) + " €"], ["s4t", "o4t", (x) => fmt(x, 1) + " €"], ["s4f", "o4f", (x) => fmt(x, 3) + " €"]], reiniciar);
  $("#b4libre").onclick = () => {
    const S = A.salop({ t: +$("#s4t").value, F: +$("#s4f").value, c: COSTE_MG }), n = Math.min(8, S.nL);
    if (mode !== "s") $$("#g4mode button")[1].click();
    stop(); carts = Array.from({ length: n }, (_, i) => ({ p: Math.round((i / n) * 100) / 100 })); reiniciar();
  };
  sample(); seed(); draw();
};
inits.p4 = async () => {};

/* =====================================================================
   P5 · JUEGOS (solo enlaces)
   ===================================================================== */
inits.p5 = async () => {};

/* =====================================================================
   P6 · METASISTEMA MULTIAGENTE
   ===================================================================== */
inits.p6 = async () => {
  await load("assets/p6_metasistema/metasistema.js");
  const M = window.META, ag = M.agentes, E = M.eventos;
  let V = null; // ejecución final v6.0 (si falta el archivo se muestra la corrida anterior)
  try { await load("assets/p6_metasistema/metasistema_v6.js"); V = window.META_V6 || null; } catch (e) { console.warn("Sin datos v6.0 del metasistema", e); }
  if (V) {
    const L = V.llamadas, H = V.hallazgos, C = V.coauditor;
    $("#p6tema").innerHTML = `<b>Encargo v6.0 (${esc(V.fecha)}):</b> ${esc(V.tema)}`;
    kpis($("#k6"), [
      [`${V.agentes.length} + 1`, "Agentes IA + Co-Auditor local"],
      [V.despidos, "Despidos por calidad"],
      [fmt(L.total), `Llamadas a LLM (${L.nube} nube + ${L.local} local)`],
      [V.referencias_verificadas, "Referencias verificadas"],
      [fmt(V.formulas_excel), "Fórmulas Excel en el anexo"],
      [fmt(H.total), `Hallazgos auditados (${H.verificados} verificados)`],
      [fmt(V.palabras), `Palabras del TFG (≈${V.paginas} págs.)`],
      [fmt(V.coste.comercial_eur, 2) + " € → 0 €", "Coste en APIs comerciales vs. real"],
    ]);
    const niv = { 1: "Nivel 1 · Socio", 2: "Nivel 2 · Dirección y calidad", 3: "Nivel 3 · Revisores y analistas" };
    $("#u6org").innerHTML = [1, 2, 3].map((n) => `<li><b>${niv[n]}</b>: ` + V.agentes.filter((a) => a.nivel === n)
      .map((a) => `${esc(a.agente.split("#")[0].replace(/_/g, " "))} <i>(${esc(a.modelo.split(":").pop())})</i>`).join(", ") + "</li>").join("") +
      `<li><b>Independiente</b>: ${esc(C.agente || "CoAuditor_Local")} <i>(${esc(C.proveedor)} · ${esc(C.modelo)})</i></li>`;
    $("#d6coa").innerHTML = `<div class="kpis"><div class="kpi"><b>${fmt(C.nota_nube, 2)}</b><span>Nota de la auditoría en la nube</span></div>` +
      `<div class="kpi"><b>${fmt(C.nota_local, 1)}</b><span>Nota del co-auditor local</span></div>` +
      `<div class="kpi"><b>${C.discrepancias}</b><span>Discrepancias registradas</span></div></div>` +
      `<p class="note">${esc(C.dictamen)}</p>`;
  } else {
    kpis($("#k6"), [
      [ag.length, "Agentes contratados"], [ag.filter((a) => a.estado === "DESPEDIDO").length, "Despidos por calidad"],
      [fmt(M.total_eventos), "Eventos trazados"], [E.llm || 0, "Llamadas a LLM"],
      [E.revision || 0, "Revisiones de papeles"], [E.version || 0, "Versiones de borradores"],
      [new Set(ag.map((a) => a.modelo.split(":").pop())).size, "Modelos LLM distintos"], [M.encargos_cerrados, "Encargos cerrados"],
    ]);
  }
  const best = new Map();
  M.ranking.forEach((r) => { const k = r.modelo; if (!best.has(k) || best.get(k).fiabilidad < r.fiabilidad) best.set(k, r); });
  bars($("#b6rank"), [...best.values()].sort((a, b) => b.fiabilidad - a.fiabilidad).slice(0, 8)
    .map((r) => ({ k: r.modelo.split("/").pop(), v: r.fiabilidad, lab: fmt(r.fiabilidad * 100, 0) + " %", c: COL.vio })), { max: 1 });
  $("#u6lec").innerHTML = M.lecciones.slice(0, 4).map((l) => `<li><b>${esc(l.rol)}</b>: ${esc(l.regla)} <i>(${l.incidencias} incidencias)</i></li>`).join("");
  figs($("#p6figs"), V ? V.figuras.map((f) => ["assets/p6_metasistema/" + f.archivo, f.pie])
    : M.figuras.map((f) => ["assets/p6_metasistema/" + f.archivo.replace(".png", ".webp"), f.pie]));
};
/* Simulador del encargo multiagente: fuentes reales de OpenAlex (o respaldo offline), IA del stand por /api/metasistema
   con la regla de los 6 s (core.js) y, si no llega, el motor determinista (metasistema_sim.js) con las mismas reglas
   de auditoría y acta que el servidor. */
const doiSeguro = (d) => (/^10\.\d{4,9}\/\S{1,100}$/.test(String(d || "")) ? "https://doi.org/" + encodeURI(d) : "");
simInits.p6 = async () => {
  await Promise.all([load(`assets/js/proyectos/metasistema_sim.js?v=${ASSET_V}`), load(`assets/js/stand/core.js?v=${ASSET_V}`), load(`assets/p6_metasistema/fuentes_offline.js?v=${ASSET_V}`)]);
  const S = window.SIM_META, ST = window.STAND, OFF = window.META_FUENTES || { temas: {}, generado: "" };
  $("#m6-rapidos").innerHTML = Object.values(S.TEMAS).map((t) => `<button type="button" class="s-chip" data-tema="${esc(t.titulo)}">${esc(t.titulo)}</button>`).join("");
  $("#m6-rapidos").onclick = (e) => { const b = e.target.closest("[data-tema]"); if (b) $("#m6-tema").value = b.dataset.tema; };
  $("#m6-rama").innerHTML = Object.entries(S.RAMAS).map(([k, r]) => `<option value="${k}">${esc(r.etiqueta)}</option>`).join("");
  $("#m6-enfoque").onclick = (e) => { const b = e.target.closest("button"); if (b) $$("#m6-enfoque button").forEach((x) => x.classList.toggle("on", x === b)); };
  const lento = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  let ronda = 0, defensa = [];
  $("#m6-modo").textContent = typeof apiStand === "function" && apiStand() ? "Conectado al servidor IA del stand: la IA redacta y el servidor audita." : "Modo local: sin servidor IA, el encargo se simula en tu móvil con las mismas reglas.";

  /* Fuentes: OpenAlex en vivo (corte a 4 s para respetar los 6 s) o la referencia offline real del tema */
  async function obtenerFuentes(tema, control) {
    const clave = S.temaClave(tema), offline = (clave && OFF.temas[clave]) || [];
    if (!control) return { fuentes: offline.map((f) => ({ ...f, verificada: false })), estado: "sin_control", texto: offline.length ? "Control duro apagado: referencias sin verificar en vivo" : "Control duro apagado y sin referencias para este tema" };
    const q = new URLSearchParams({ search: S.busquedaDe(tema), filter: "has_doi:true,type:article,cited_by_count:>5", "per-page": "8", sort: "relevance_score:desc", select: "id,doi,title,publication_year,primary_location,cited_by_count" }).toString();
    const vivo = ST.fuente({ clave: "m6:" + q, proxy: "/api/proxy/openalex/works?" + q, directo: "https://api.openalex.org/works?" + q,
      validar: (d) => { if (!d || !Array.isArray(d.results)) throw new Error("OpenAlex sin resultados"); } }).catch((e) => { console.warn("OpenAlex no disponible para #p6", e); return null; });
    let t;
    const r = await Promise.race([vivo, new Promise((ok) => { t = setTimeout(() => ok(null), 4000); })]);
    clearTimeout(t);
    const fuentes = r ? S.fuentesOpenAlex(r.datos, { verificada: true }) : [];
    if (fuentes.length) return { fuentes, estado: r.estado === "cache" ? "cache" : "vivo", texto: r.estado === "cache" ? "OpenAlex (caché de 15 min)" : "OpenAlex en vivo" };
    return { fuentes: offline.map((f) => ({ ...f, verificada: true })), estado: "offline", texto: offline.length ? `Referencia offline: artículos reales verificados en OpenAlex el ${OFF.generado.split("-").reverse().join("/")}` : "OpenAlex no responde y no hay referencia offline para este tema" };
  }
  function pintarFuentes(F) {
    const badge = { vivo: "🟢 En vivo", cache: "🟡 Caché", offline: "⚪ Referencia offline", sin_control: "🔓 Sin verificar" }[F.estado] || "";
    $("#m6-fuentes").innerHTML = `<details class="m6-fuentes"${F.fuentes.length ? "" : " open"}><summary>📚 ${F.fuentes.length} fuentes citables · ${esc(badge)} · ${esc(F.texto)}</summary>` +
      (F.fuentes.length ? `<ol>${F.fuentes.map((f) => { const u = doiSeguro(f.doi); return `<li><code>${esc(f.id)}</code> ${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(f.titulo)}</a>` : esc(f.titulo)} <span class="mut">(${esc(f.anio || "s.f.")}${f.revista ? " · " + esc(f.revista) : ""})</span> <span class="pill ${f.verificada ? "ok" : "mid"}">${f.verificada ? "DOI verificado" : "sin verificar"}</span></li>`; }).join("")}</ol>` : `<p class="small mut">Sin fuentes con DOI: los analistas no pueden citar nada y el control lo señalará.</p>`) + `</details>`;
  }
  const chipCita = (id, F) => { const f = F.find((x) => x.id === id), u = f && doiSeguro(f.doi); return `<span class="m6-cita ${f && f.verificada ? "ok" : "mid"}" title="${esc(f ? f.titulo : id)}">${u ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(id)}</a>` : esc(id)}</span>`; };
  const NOMBRE_AREA = { teoria: "📖 Teoría", cuantitativo: "📊 Cuantitativo", riesgos: "🛡️ Riesgos" };
  function etapas(cfg, res, conIA) {
    const F = cfg.fuentes, a = res.auditoria, d = res.direccion, c = res.carta;
    const e1 = `<h4><span class="m6-nivel">Nivel 1</span> Socio Director · planificación top-down</h4><p><b>Objetivo:</b> ${esc(d.objetivo)}</p>` +
      `<ul class="m6-lista">${d.hipotesis.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` +
      (d.normativa.length ? `<p class="small"><b>Normativa aplicada:</b> ${d.normativa.map((n) => `<span class="m6-norma">${esc(n)}</span>`).join(" ")}</p>` : "") +
      `<div class="m6-reparto">${["teoria", "cuantitativo", "riesgos"].map((k) => `<div><b>${NOMBRE_AREA[k]}</b><span>${esc(d.reparto[k] || "—")}</span></div>`).join("")}</div>`;
    const e2 = `<h4><span class="m6-nivel">Nivel 2</span> Analistas Junior · producción por áreas</h4><div class="m6-areas">` + res.analistas.map((x) => `<article><b>${NOMBRE_AREA[x.area]}</b><p>${esc(x.sintesis)}</p><div>${x.citas.map((id) => chipCita(id, F)).join(" ")}` +
      `${(x.no_detectadas || []).map((id) => `<span class="m6-cita bad" title="Cita que no está en la lista de fuentes">⚠️ ${esc(id)}</span>`).join(" ")}${x.citas.length || (x.no_detectadas || []).length ? "" : '<span class="mut small">sin citas</span>'}</div></article>`).join("") + `</div>`;
    const ctrl = { superado: ["ok", "Control duro superado"], "sin verificar": ["mid", "Fuentes sin verificar en vivo"], sin_verificar: ["mid", "Fuentes sin verificar en vivo"], "con incidencias": ["bad", "Control duro: incidencias bloqueadas"], desactivado: ["bad", "Control duro desactivado"] }[a.control_duro] || ["mid", a.control_duro];
    const e3 = `<h4><span class="m6-nivel">Nivel 3</span> Revisor Senior + Socio de Calidad / RRHH · bottom-up y controles duros</h4>` +
      `<p><span class="pill ${ctrl[0]}">${esc(ctrl[1])}</span> <span class="small">Rigor <b>${fmt(a.rigor, 1)}/10</b> · estructura ${a.estructura_ok ? "completa\u00a0✅" : "incompleta\u00a0⚠️"}</span></p>` +
      `<div class="kpis"><div class="kpi"><b>${a.verificadas.length}</b><span>Citas con DOI verificado</span></div><div class="kpi"><b>${a.no_verificadas.length}</b><span>Citas sin verificar</span></div>` +
      `<div class="kpi"><b>${Number(a.citas_inventadas_bloqueadas) || 0}</b><span>Citas inventadas bloqueadas</span></div><div class="kpi"><b>${(a.no_detectadas || []).length}</b><span>Citas inventadas NO detectadas</span></div></div>` +
      (a.rechazadas.length ? `<p class="small">🚫 Bloqueadas por no estar en la lista: ${a.rechazadas.map((x) => `<code>${esc(x)}</code>`).join(", ")}</p>` : "") +
      ((a.no_detectadas || []).length ? `<p class="small">⚠️ Sin control duro, estas citas llegan a la entrega: ${a.no_detectadas.map((x) => `<code>${esc(x)}</code>`).join(", ")}</p>` : "") +
      (a.areas_sin_cita.length ? `<p class="small">Áreas sin ninguna cita verificada: ${a.areas_sin_cita.map((x) => esc(NOMBRE_AREA[x] || x)).join(", ")}</p>` : "") +
      (res.acta ? `<div class="m6-acta"><b>📝 ACTA DE DESPIDO Y CONTRATACIÓN</b><dl><dt>Agente</dt><dd>${esc(res.acta.agente.replace(/_/g, " "))}</dd><dt>Motivo</dt><dd>${esc(res.acta.motivo)}</dd>` +
        `<dt>Relevo</dt><dd><s>${esc(res.acta.saliente)}</s> → <b>${esc(res.acta.entrante)}</b></dd><dt>Lección nueva en memoria_firma</dt><dd>«${esc(res.acta.leccion)}»</dd></dl>` +
        `<p class="small mut">${res.acta.origen === "sin_memoria" ? "Simulación v3: sin memoria, los errores ya corregidos se repiten." : "Disparada por el control duro de citas."}</p></div>`
        : a.control_duro === "superado" ? `<p class="m6-ok">✅ 0 despidos: todos los agentes superan el control, como en la ejecución final v6.0.</p>`
        : `<p class="note">0 despidos. ${a.control_duro === "desactivado" ? "El control duro estaba apagado." : a.control_duro === "con incidencias" ? "Se bloquearon incidencias sin relevar a ningún agente." : "Faltan fuentes verificadas para completar el control."}</p>`);
    const nota = (v, t) => `<div class="m6-nota"><b>${v === null ? "—" : fmt(v, 2)}</b><span>${t}</span></div>`;
    const e4 = `<h4><span class="m6-nivel">Nivel 4</span> Carta de opinión · ${c.nota_coauditor === null ? "auditoría simple" : "doble auditoría"}</h4>` +
      `<div class="m6-notas">${nota(c.nota_socio, "Socio de Calidad")}${c.nota_coauditor === null ? `<div class="m6-nota off"><b>—</b><span>Co-Auditor apagado</span></div>` : nota(c.nota_coauditor, "Co-Auditor")}` +
      `${c.discrepancia === null ? "" : `<div class="m6-nota dif"><b>${fmt(c.discrepancia, 2)}</b><span>Discrepancia exacta</span></div>`}</div>` +
      (c.nota_coauditor === null ? "" : `<p class="small mut">${conIA ? "La IA generó ambas notas en la misma respuesta didáctica." : "El respaldo calculó ambas notas por fórmula."}</p>`) +
      `<ul class="m6-lista">${c.observaciones.map((o) => `<li>${esc(o)}</li>`).join("")}</ul>`;
    const e5 = `<h4><span class="m6-nivel">Fase 5</span> Matriz de trazabilidad y defensa ante el tribunal</h4><div style="overflow-x:auto"><table class="m6-matriz"><tr><th>Hallazgo</th><th>Fuente</th><th>Estado</th></tr>` +
      res.matriz.map((h) => `<tr><td>${esc(h.texto)}</td><td>${h.fuente ? chipCita(h.fuente, F) : h.fuente_no_verificable ? `<span class="m6-cita bad">⚠️ ${esc(h.fuente_no_verificable)}</span>` : '<span class="mut">—</span>'}</td>` +
        `<td><span class="pill ${h.estado === "VERIFICADA" ? "ok" : "mid"}">${esc(h.estado)}</span></td></tr>`).join("") + `</table></div>` +
      `<div class="m6-tribunal">${res.tribunal.map((t, i) => `<div class="m6-preg"><p><b>${i + 1}.</b> ${esc(t.pregunta)}</p><details><summary>Ver pista de defensa</summary><p>${esc(t.pista)}</p></details>` +
        `<div class="m6-auto" data-i="${i}"><button type="button" class="s-chip" data-v="bien">✅ La defendí</button><button type="button" class="s-chip" data-v="medias">🤔 A medias</button><button type="button" class="s-chip" data-v="mal">❌ Me pilló</button></div></div>`).join("")}` +
      `<p class="small" id="m6-defensa"></p></div>`;
    return [e1, e2, e3, e4, e5];
  }
  let pintura = 0;                    // cada pintado anula el anterior (la IA puede llegar mientras se anima el respaldo)
  async function pintar(cfg, res, info) {
    const yo = ++pintura, cont = $("#m6-traza");
    const origen = info.ia ? `🤖 IA del stand · ${esc(info.ia.proveedor)} (${esc(info.ia.modelo)}) · ${fmt((info.ia.ms || 0) / 1000, 1)} s · auditada por el servidor${info.tarde ? " · llegó después y sustituyó al respaldo" : ""}`
      : esc(info.texto || (ST.RESPALDO && ST.RESPALDO[info.respaldo]) || "⚙️ Respaldo determinista con las mismas reglas que el servidor.");
    defensa = res.tribunal.map(() => null);
    cont.innerHTML = `<p class="s-origen">${origen}</p>`;
    const piezas = etapas(cfg, res, !!info.ia);
    for (let i = 0; i < piezas.length; i++) {
      if (yo !== pintura) return;
      cont.insertAdjacentHTML("beforeend", `<section class="m6-etapa">${piezas[i]}</section>`);
      // respaldo tras vencer los 6 s o movimiento reducido: las 5 fases de golpe (el usuario ya ha esperado)
      if (!lento && !info.tarde && !info.inmediato) await new Promise((ok) => setTimeout(ok, 260));
    }
  }
  $("#m6-traza").addEventListener("click", (e) => {
    const b = e.target.closest(".m6-auto button");
    if (!b) return;
    const caja = b.parentElement, i = +caja.dataset.i;
    defensa[i] = b.dataset.v;
    $$("button", caja).forEach((x) => x.classList.toggle("on", x === b));
    if (defensa.every(Boolean)) { const r = S.evaluarDefensa(defensa); $("#m6-defensa").innerHTML = `<b>Autoevaluación: ${r.puntos}/${r.max}</b> · ${esc(r.veredicto)}`; }
  });
  $("#m6-lanzar").onclick = async () => {
    const yo = ++ronda, btn = $("#m6-lanzar"), t0 = performance.now();
    const cfg = { tema: ($("#m6-tema").value || "").trim(), rama: $("#m6-rama").value, enfoque: $("#m6-enfoque .on").dataset.v,
      memoria_activa: $("#m6-memoria").checked, control_dois: $("#m6-dois").checked, doble_auditoria: $("#m6-doble").checked };
    if (cfg.tema.length < 3) { $("#m6-traza").innerHTML = `<p class="note">Escribe un tema de al menos 3 caracteres o elige uno de los rápidos.</p>`; return; }
    btn.disabled = true;
    $("#m6-traza").innerHTML = `<p class="s-origen">⏳ Nivel 1: el Socio Director prepara el encargo y busca artículos reales en OpenAlex…</p>`;
    try {
      const F = await obtenerFuentes(cfg.tema, cfg.control_dois);
      if (yo !== ronda) return;
      cfg.fuentes = F.fuentes;
      pintarFuentes(F);
      $("#m6-traza").innerHTML = `<p class="s-origen">⏳ Niveles 2 a 4: analistas, revisores y auditores trabajando…</p>`;
      const det = S.simular(cfg);
      // Control duro apagado: simulación didáctica determinista en el móvil. El servidor SIEMPRE audita las citas, así
      // que no se le pide (evita mostrar «apagado» y a la vez «citas bloqueadas por el servidor»)
      if (!cfg.control_dois) {
        await pintar(cfg, det, { respaldo: "sin_control", texto: "🔓 Control duro apagado: simulación didáctica en tu móvil (el servidor del stand audita siempre las citas)." });
        return;
      }
      const r = await ST.iaPost("/api/metasistema", S.cuerpoApi(cfg), { rapido: Math.max(1000, 6000 - (performance.now() - t0)),
        alTardar: (j) => { if (yo === ronda && j && j.resultado) pintar(cfg, j.resultado, { ia: j, tarde: true }); } });
      if (yo !== ronda) return;
      if (r.modo === "ia") await pintar(cfg, r.j.resultado, { ia: r.j });
      else await pintar(cfg, det, { respaldo: r.modo, inmediato: true });
    } catch (e) {
      console.error(e);
      $("#m6-traza").innerHTML = `<p class="note">⚠️ No se pudo completar el encargo: ${esc(e.message || e)}.</p>`;
    } finally { if (yo === ronda) btn.disabled = false; }
  };
};

route();
