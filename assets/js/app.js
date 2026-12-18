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
  const dpr = window.devicePixelRatio || 1, W = cv.clientWidth || 600, H = cv.clientHeight || 260;
  cv.width = W * dpr; cv.height = H * dpr;
  const g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
  const L = 48, R = 12, T = 30, B = 26, n = o.labels.length;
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
  const every = Math.ceil(n / Math.max(2, Math.floor((W - L) / 48)));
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
  // leyenda
  let lx = L; g.textAlign = "left"; g.font = "12px system-ui";
  [...o.series.filter((s) => s.name), ...(o.points || []).filter((p) => p.name)].forEach((s) => {
    const w = g.measureText(s.name).width;
    if (lx + w + 22 > W - R) return;
    g.fillStyle = s.color; g.fillRect(lx, 9, 12, 4); g.fillStyle = "#dfe6ff"; g.fillText(s.name, lx + 16, 15); lx += w + 30;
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
const ASSET_V = "20261218a";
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
  // Si se entró directo por #pN/sim, los <canvas> de «resultados» se dibujaron ocultos (ancho 0): se redibujan al mostrarlos
  if (t === "res") requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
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
  await load("assets/p1_multimodal/multimodal.js");
  const mc = window.MULTI.montecarlo; let seed = 2026;
  const def = { s1cap: 100000, s1mu: +(mc.retorno_anual_esperado_mu * 100).toFixed(1), s1sig: +(mc.volatilidad_anual_sigma * 100).toFixed(1), s1lam: mc.intensidad_saltos_lambda };
  const setDef = () => Object.entries(def).forEach(([k, v]) => ($("#" + k).value = v));
  setDef();
  const run = () => {
    const C = +$("#s1cap").value, mu = $("#s1mu").value / 100, sig = $("#s1sig").value / 100, lam = +$("#s1lam").value;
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
    const qs = snap.map((a) => Array.from(a).sort((x, y) => x - y));
    const q = (pp) => qs.map((s) => quant(s, pp));
    chart($("#c1mc"), { labels: qs.map((_, i) => "d" + i * every), yfmt: (v) => fmt(v / 1000) + "k",
      bands: [{ lo: q(0.05), hi: q(0.95), color: "rgba(56,225,255,.16)" }, { lo: q(0.25), hi: q(0.75), color: "rgba(56,225,255,.30)" }],
      series: [{ name: "Mediana P50", color: COL.acc, data: q(0.5), width: 3 }, { name: "P5 (VaR 95 %)", color: COL.bad, data: q(0.05), dash: [6, 4] }, { name: "Capital inicial", color: COL.mut, data: qs.map(() => C), width: 1, dash: [3, 3] }] });
    const f = Array.from(fin).sort((a, b) => a - b), v95 = quant(f, 0.05), v99 = quant(f, 0.01);
    const tail = f.slice(0, Math.max(1, Math.floor(0.01 * N))), cvar = tail.reduce((a, b) => a + b, 0) / tail.length;
    kpis($("#k1"), [
      [fmt(quant(f, 0.5)) + " $", "Patrimonio mediano a 1 año"],
      [fmt((100 * f.filter((v) => v > C).length) / N, 1) + " %", "Probabilidad de ganar"],
      [fmt(v95 - C) + " $", "VaR 95 % (pérdida)"],
      [fmt(v99 - C) + " $", "VaR 99 % (pérdida)"],
      [fmt(cvar - C) + " $", "CVaR 99 % (cola)"],
    ]);
  };
  sliders([["s1cap", "o1cap", (v) => fmt(v) + " $"], ["s1mu", "o1mu", (v) => fmt(v, 1) + " %"], ["s1sig", "o1sig", (v) => fmt(v, 1) + " %"], ["s1lam", "o1lam", (v) => fmt(v, 2)]], run);
  $("#b1new").onclick = () => { seed = (Math.random() * 1e9) | 0; run(); };
  $("#b1reset").onclick = () => { setDef(); $$("#v-p1 input[type=range]").forEach((s) => s.dispatchEvent(new Event("input"))); };
  run(); onResize(run);
};

/* =====================================================================
   P2 · FINANCIACIÓN UAH
   ===================================================================== */
inits.p2 = async () => {
  await load("assets/p2_uah/uah.js");
  const U = window.UAH, cap = U.presupuesto_uah_capitulos, tot = cap.reduce((a, r) => a + r.Importe_Millones_EUR, 0);
  const g = (c) => cap.find((r) => r.Codigo === c);
  const uah = U.acuerdo_financiacion_madrid_2026_2031.find((r) => r.Universidad === "UAH");
  kpis($("#k2"), [
    [fmt(tot, 1) + " M€", "Presupuesto UAH analizado"],
    [fmt(g("Cap_I").Porcentaje_Total, 1) + " %", "Personal (Cap. 1, factor L)"],
    [fmt(g("Cap_VI").Importe_Millones_EUR, 2) + " M€", "Inversión real (Cap. 6, factor K)"],
    [eur(uah.Financiacion_Base_Anual_por_Estudiante_EUR), "Financiación base por estudiante"],
  ]);
  const fin = [...U.acuerdo_financiacion_madrid_2026_2031].sort((a, b) => b.Financiacion_Base_Anual_por_Estudiante_EUR - a.Financiacion_Base_Anual_por_Estudiante_EUR);
  bars($("#b2fin"), fin.map((r) => ({ k: r.Universidad, v: r.Financiacion_Base_Anual_por_Estudiante_EUR, lab: eur(r.Financiacion_Base_Anual_por_Estudiante_EUR), c: r.Universidad === "UAH" ? COL.acc : COL.cy })));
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
  const I0 = real[0].Inversion_Cap_VI_M_EUR, D0 = real[0].Depreciacion_Estimada_M_EUR, K0 = D0 / 0.085; // capital de partida implícito (2025)
  const years = []; for (let y = 2026; y <= 2035; y++) years.push(y);
  const run = () => {
    const inv = +$("#s2inv").value, d = $("#s2dep").value / 100, m = $("#s2man").value / 100;
    let K = K0, acum = 0; const S = { K: [], D: [], I: [], M: [], R: [] };
    years.forEach((y, i) => {
      const I = i === 0 ? I0 : inv, D = d * K; acum += I; K = K + I - D;
      S.K.push(K); S.D.push(D); S.I.push(I); S.M.push(m * acum); S.R.push(D + m * acum);
    });
    const lab = years.map(String), pad = (k) => years.map((y) => (real.find((r) => r.Anio === y) || {})[k] ?? null);
    chart($("#c2k"), { labels: lab, series: [{ name: "Capital K", color: COL.acc, data: S.K, width: 3 }] });
    chart($("#c2f"), { labels: lab, series: [
      { name: "Inversión", color: COL.ok, data: S.I }, { name: "Depreciación", color: COL.bad, data: S.D },
      { name: "Mantenimiento", color: COL.vio, data: S.M }, { name: "Compromiso rígido", color: COL.acc, data: S.R, width: 3 }],
      points: [{ name: "Datos del informe", color: "#fff", data: pad("Compromiso_Rigido_Total_Derivado_de_K_M_EUR") }, { color: COL.bad, data: pad("Depreciacion_Estimada_M_EUR") }] });
    const cruce = years.find((y, i) => S.D[i] > S.I[i]);
    kpis($("#k2sim"), [
      [fmt(S.K.at(-1), 0) + " M€", "Capital en 2035 (" + (S.K.at(-1) >= K0 ? "crece" : "se descapitaliza") + ")"],
      [fmt(S.R.at(-1), 1) + " M€", "Gasto rígido anual en 2035"],
      [fmt((100 * S.R.at(-1)) / tot, 1) + " %", "Del presupuesto actual (" + fmt(tot, 0) + " M€)"],
      [cruce ? String(cruce) : "Nunca", "Año en que la depreciación supera a la inversión"],
    ]);
  };
  sliders([["s2inv", "o2inv", (v) => fmt(v) + " M€"], ["s2dep", "o2dep", (v) => fmt(v, 1) + " %"], ["s2man", "o2man", (v) => fmt(v, 1) + " %"]], run);
  $("#b2reset").onclick = () => { [["s2inv", 35], ["s2dep", 8.5], ["s2man", 6]].forEach(([id, v]) => { $("#" + id).value = v; $("#" + id).dispatchEvent(new Event("input")); }); };
  run(); onResize(run);
};

/* =====================================================================
   P3 · VIVIENDA ESPACIAL
   ===================================================================== */
const MAGMA = ["#000004", "#1d1147", "#51127c", "#822681", "#b63679", "#e65164", "#fb8861", "#fec287", "#fcfdbf"];
function ramp(t) { t = Math.max(0, Math.min(1, t)) * (MAGMA.length - 1); const i = Math.floor(t), f = t - i, a = MAGMA[i], b = MAGMA[Math.min(i + 1, MAGMA.length - 1)];
  const h = (s, k) => parseInt(s.slice(1 + 2 * k, 3 + 2 * k), 16); return `rgb(${[0, 1, 2].map((k) => Math.round(h(a, k) + (h(b, k) - h(a, k)) * f)).join(",")})`; }
const cuota = (P, r = 0.03, n = 30) => { const i = r / 12, N = n * 12; return (P * i) / (1 - Math.pow(1 + i, -N)); };

inits.p3 = async () => {
  await Promise.all([load("assets/p3_vivienda/distritos.js"), load("assets/p3_vivienda/viviendas.js")]);
  const V = window.VIV, DI = window.DIST;
  kpis($("#k3"), [
    [fmt(V.n), "Viviendas reales georreferenciadas"],
    ["21", "Distritos oficiales (GeoJSON)"],
    ["I = " + fmt(+V.moran[0], 3), "Moran: el precio se agrupa en el espacio (p = " + V.moran[1] + ")"],
    [eur(V.curva.y[0]) + "/m²", "Precio medio a 0-2 km de Sol"],
  ]);
  bars($("#b3curva"), V.curva.x.map((x, i) => ({ k: x, v: V.curva.y[i], lab: eur(V.curva.y[i]) + "/m²", c: COL.acc })));
  const rows = DI.nombres.map((n, i) => ({ n, r: DI.renta[i][0], p: DI.renta[i][1] })).filter((x) => x.p).sort((a, b) => b.p - a.p);
  $("#t3dist").innerHTML = "<tr><th>Distrito</th><th>€/m² Ayto.</th><th>Renta hogar INE</th></tr>" +
    [...rows.slice(0, 5), null, ...rows.slice(-5)].map((x) => (x ? `<tr><td>${esc(x.n)}</td><td class="n">${eur(x.p)}</td><td class="n">${eur(x.r)}</td></tr>` : `<tr><td colspan="3" class="mut">…</td></tr>`)).join("");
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
  let last = null, revFiltros = 0;   // revisión de los filtros: un dictamen solo vale para los filtros con que se pidió
  function filtrar() {
    const d = +sel.value, pre = +$("#s3pre").value, a = +$("#s3min").value, b = Math.max(a, +$("#s3max").value);
    return { d, pre, a, b, m: F.filter((f) => f[5] <= pre && f[3] >= a && f[3] <= b && (d < 0 || f[0] === d)) };
  }
  function run() {
    revFiltros++;
    const box = $("#d3");
    if (!box.hidden) { box.hidden = true; box.textContent = ""; $("#p3iaModo").textContent = modoIA() + " Has cambiado los filtros: vuelve a pedir el dictamen."; }
    const { d, pre, a, b, m } = filtrar();
    // coropletas: €/m² mediano de lo que encaja (gris si no hay oferta)
    const by = DI.nombres.map(() => []);
    m.forEach((f) => by[f[0]].push(f[5] / f[3]));
    const med = by.map((v) => (v.length ? median(v) : null)), ok = med.filter((x) => x != null);
    const lo = ok.length ? Math.min(...ok) : 0, hi = ok.length ? Math.max(...ok) : 1;
    $$("#mapWrap path").forEach((p, i) => { p.style.fill = med[i] == null ? "#2a3150" : ramp((med[i] - lo) / (hi - lo || 1)); p.classList.toggle("sel", i === d); });
    $("#l3lo").textContent = ok.length ? eur(lo) + "/m²" : ""; $("#l3hi").textContent = ok.length ? eur(hi) + "/m²" : "";
    const sample = m.length > 1200 ? m.filter((_, i) => i % Math.ceil(m.length / 1200) === 0) : m;
    $("#g3dots").innerHTML = sample.map((f) => `<circle cx="${f[1]}" cy="${f[2]}" r="3.2" fill="#38e1ff" fill-opacity=".75"/>`).join("");
    const precios = m.map((f) => f[5]), pm2 = m.map((f) => f[5] / f[3]);
    const rentaZona = d >= 0 && DI.renta[d][0] ? DI.renta[d][0] : rentaMedia, tu = +$("#s3ren").value;
    const mp = median(precios), esf = m.length ? (100 * cuota(0.8 * mp)) / (tu / 12) : NaN;
    kpis($("#k3sim"), [
      [fmt(m.length), "Viviendas que encajan (de " + fmt(F.length) + ")"],
      [m.length ? eur(mp) : "—", "Precio mediano"],
      [m.length ? eur(median(pm2)) + "/m²" : "—", "€/m² mediano"],
      [m.length ? fmt(mp / tu, 1) + " años" : "—", "Años de tu renta íntegra"],
      [m.length ? `<span class="pill ${esf <= 35 ? "ok" : esf <= 45 ? "mid" : "bad"}">${fmt(esf, 0)} %</span>` : "—", "Esfuerzo hipotecario (umbral BdE 35 %)"],
    ]);
    const top = [...m].sort((x, y) => x[5] / x[3] - y[5] / y[3]).slice(0, 8);
    $("#t3top").innerHTML = top.length ? "<tr><th>Distrito</th><th>m²</th><th>Hab.</th><th>Precio</th><th>€/m²</th><th>Metro</th></tr>" +
      top.map((f) => `<tr><td>${esc(DI.nombres[f[0]])}</td><td class="n">${f[3]}</td><td class="n">${f[4]}</td><td class="n">${eur(f[5])}</td><td class="n">${fmt(f[5] / f[3])}</td><td class="n">${fmt(f[6] * 1000)} m</td></tr>`).join("")
      : `<tr><td class="mut">Ninguna vivienda cumple los filtros. Sube el presupuesto o baja los m².</td></tr>`;
    // distritos más asequibles con oferta para el dictamen
    const rank = med.map((v, i) => [v, i, by[i].length]).filter((x) => x[0] != null).sort((x, y) => x[0] - y[0]);
    last = { distrito: d >= 0 ? DI.nombres[d] : "toda la ciudad de Madrid", presupuesto: pre, m2: [a, b], n: m.length, precio_mediano: Math.round(mp) || 0,
      eur_m2_mediano: Math.round(median(pm2)) || 0, renta_hogar: tu, renta_media_zona_ine: rentaZona, anios_renta: +(mp / tu).toFixed(1) || 0,
      esfuerzo_hipotecario_pct: Math.round(esf) || 0, mas_asequibles: rank.slice(0, 3).map(([v, i, c]) => ({ distrito: DI.nombres[i], eur_m2: Math.round(v), ofertas: c })),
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
  $("#b3ia").onclick = async () => {
    const box = $("#d3"), btn = $("#b3ia"), yo = revFiltros, datos = last, API = apiP3();
    $("#p3iaModo").textContent = modoIA();
    box.hidden = false;
    if (!datos || !datos.n) { box.textContent = dictamenLocal(datos); return; }   // 0 viviendas: se resuelve aquí, sin IA
    if (!API && !WORKER_URL) { box.textContent = dictamenLocal(datos); return; }
    box.textContent = "Analizando tu búsqueda…";
    btn.disabled = true;
    const ia = pedirDictamenIA(API, datos);
    let tc;
    try {
      const r = await Promise.race([ia, new Promise((ok) => { tc = setTimeout(() => ok(LENTO), 6000); })]);
      clearTimeout(tc);
      if (yo !== revFiltros) return;                  // filtros cambiados mientras se esperaba: respuesta obsoleta
      if (r !== LENTO) { box.textContent = r.txt || (r.nota ? r.nota + "\n\n" : "") + dictamenLocal(datos); return; }
      box.textContent = "⚡ La IA tarda más de 6 s: aquí tienes el dictamen local (si la IA responde, aparecerá aquí).\n\n" + dictamenLocal(datos);
      btn.disabled = false;
      const tarde = await ia;
      if (yo !== revFiltros || box.hidden) return;
      if (tarde.txt) box.textContent = tarde.txt + "\n\n(llegó después del dictamen local)";
    } finally { btn.disabled = false; }
  };
  run();
};
function promptIA(s) {
  return "Eres un economista urbano. Con estos datos reales de una búsqueda de vivienda en Madrid (idealista18 + Catastro + INE), " +
    "redacta un dictamen breve (máx. 120 palabras, en español, tono divulgativo para un estudiante) sobre si es asequible y qué alternativa recomiendas. Datos: " + JSON.stringify(s);
}
function dictamenLocal(s) {
  if (!s) return "Ajusta primero los filtros.";
  const alt = s.mas_asequibles.map((x) => `${x.distrito} (${fmt(x.eur_m2)} €/m², ${x.ofertas} ofertas)`).join(", ");
  if (!s.n) return `📋 Dictamen local\n\nCon ${eur(s.presupuesto)} y entre ${s.m2[0]} y ${s.m2[1]} m² no hay ninguna vivienda en ${s.distrito}. ` +
    `Prueba a subir el presupuesto o a reducir la superficie mínima. El mercado de Madrid tiene un fuerte gradiente centro-periferia: alejarse de Sol abarata el m² de forma notable.`;
  const v = s.esfuerzo_hipotecario_pct <= 35 ? "ASEQUIBLE ✅" : s.esfuerzo_hipotecario_pct <= 45 ? "EXIGENTE ⚠️" : "NO ASEQUIBLE ❌";
  return `📋 Dictamen local (sin IA externa)\n\nVeredicto: ${v}\n\n` +
    `• Encajan ${fmt(s.n)} viviendas en ${s.distrito}, con un precio mediano de ${eur(s.precio_mediano)} (${fmt(s.eur_m2_mediano)} €/m²).\n` +
    `• Con una renta de ${eur(s.renta_hogar)} al año, la vivienda mediana equivale a ${fmt(s.anios_renta, 1)} años de renta íntegra.\n` +
    `• Una hipoteca del 80 % a 30 años al 3 % supone un esfuerzo del ${s.esfuerzo_hipotecario_pct} % de tu renta mensual (el Banco de España recomienda no pasar del 35 %).\n` +
    (alt ? `• Distritos más asequibles con oferta que encaja: ${alt}.\n` : "") +
    `• Los precios están muy agrupados en el espacio (I de Moran = ${fmt(s.moran_I, 3)}): los distritos vecinos de una zona barata suelen ser también baratos.\n\n` +
    `Recuerda: no incluye la entrada (~20 %) ni los impuestos (~10 %).`;
}

/* =====================================================================
   P4 · ABM HOTELLING / SALOP (canvas táctil)
   ===================================================================== */
simInits.p4 = async () => {
  const cv = $("#abmCanvas"), g = cv.getContext("2d"), W = cv.width, H = cv.height;
  const COLS = ["#ff6b35", "#2ea3f2", "#ffd23f", "#3ddc97", "#c77dff", "#ff4d8d", "#9ef01a", "#f8f9fa"];
  const NC = 600, DELTA = 0.01, MIN_GAIN = 1;
  let mode = "h", dist = "u", carts = [], cons = [], steps = 0, timer = null, stable = false, hist = [];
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
  const dst = (a, b) => (mode === "h" ? Math.abs(a - b) : Math.min(Math.abs(a - b), 1 - Math.abs(a - b)));
  const wrap = (x) => (mode === "h" ? Math.min(1, Math.max(0, x)) : (x + 1) % 1);
  function owner(x, pos) { let best = 0, bd = 9; pos.forEach((p, i) => { const d = dst(x, p); if (d < bd - 1e-12) { bd = d; best = i; } }); return best; }
  function shares(pos) { const s = pos.map(() => 0); cons.forEach((x) => s[owner(x, pos)]++); return s; }
  function step() {
    if (carts.length < 2) return false;
    let moved = false;
    carts.forEach((c, i) => {
      const pos = carts.map((k) => k.p);
      let best = c.p, bs = shares(pos)[i];
      // solo se mueve si gana al menos MIN_GAIN bañistas (pequeño coste de moverse): así se detecta el equilibrio
      // mira un poco más lejos (1 %, 3 % y 10 %) para no atascarse en zonas vacías, pero avanza de paso en paso
      const base = bs;
      [-0.1, -0.03, -DELTA, DELTA, 0.03, 0.1].forEach((dlt) => { const t = pos.slice(); t[i] = wrap(c.p + dlt); const s = shares(t)[i];
        if (s >= base + MIN_GAIN && s > bs) { bs = s; best = wrap(c.p + Math.sign(dlt) * DELTA); } });
      if (best !== c.p) { c.p = best; moved = true; }
    });
    // equilibrio = nadie se mueve, o los carritos repiten un ciclo de posiciones (oscilan en torno al mismo punto)
    const key = carts.map((k) => k.p.toFixed(3)).join("|");
    stable = !moved || hist.includes(key);
    hist.push(key); if (hist.length > 8) hist.shift();
    steps++; return !stable;
  }
  function draw() {
    g.clearRect(0, 0, W, H); g.fillStyle = "#0a1020"; g.fillRect(0, 0, W, H);
    const pos = carts.map((c) => c.p);
    g.font = "bold 22px system-ui"; g.textAlign = "center";
    if (mode === "h") {
      const x0 = 40, x1 = W - 40, yb = H - 120, X = (v) => x0 + v * (x1 - x0);
      g.fillStyle = "#1b5e8a"; g.fillRect(0, yb + 40, W, H - yb - 40); // mar
      g.fillStyle = "#e9c46a"; g.fillRect(x0, yb, x1 - x0, 40); // arena
      const NB = 40, hist = Array(NB).fill(0); cons.forEach((x) => hist[Math.min(NB - 1, Math.floor(x * NB))]++);
      const mx = Math.max(...hist), bw = (x1 - x0) / NB;
      hist.forEach((h, b) => { const cx = (b + 0.5) / NB, o = pos.length ? owner(cx, pos) : -1, bh = (h / mx) * (yb - 120);
        g.fillStyle = o < 0 ? "#4b587c" : COLS[o]; g.globalAlpha = 0.85; g.fillRect(x0 + b * bw + 1, yb - bh, bw - 2, bh); g.globalAlpha = 1; });
      g.fillStyle = "#9fb0d6"; g.font = "16px system-ui"; g.fillText("toca la arena para colocar un carrito", W / 2, yb + 26);
      g.strokeStyle = "#ffffff55"; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(X(0.5), 70); g.lineTo(X(0.5), yb); g.stroke(); g.setLineDash([]);
      carts.forEach((c, i) => { const x = X(c.p); g.fillStyle = COLS[i]; g.strokeStyle = "#000"; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x, yb - 6); g.lineTo(x - 16, yb - 38); g.lineTo(x + 16, yb - 38); g.closePath(); g.fill(); g.stroke();
        g.font = "bold 22px system-ui"; g.fillText(String.fromCharCode(65 + i), x, yb - 46); });
    } else {
      const cx = W / 2, cy = H / 2 + 10, R = Math.min(W, H) * 0.36, A = (v) => v * 2 * Math.PI - Math.PI / 2;
      g.strokeStyle = "#e9c46a"; g.lineWidth = 26; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
      cons.forEach((x, k) => { const o = pos.length ? owner(x, pos) : -1, r = R - 34 - (k % 9) * 7, a = A(x);
        g.fillStyle = o < 0 ? "#4b587c" : COLS[o]; g.fillRect(cx + r * Math.cos(a) - 2, cy + r * Math.sin(a) - 2, 4, 4); });
      carts.forEach((c, i) => { const a = A(c.p), x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
        g.fillStyle = COLS[i]; g.strokeStyle = "#000"; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill(); g.stroke();
        g.fillStyle = "#fff"; g.font = "bold 22px system-ui"; g.fillText(String.fromCharCode(65 + i), cx + (R + 40) * Math.cos(a), cy + (R + 40) * Math.sin(a) + 8); });
      g.fillStyle = "#9fb0d6"; g.font = "16px system-ui"; g.fillText("toca el paseo circular", cx, cy + 6);
    }
    const s = shares(pos);
    $("#sh4").innerHTML = carts.map((c, i) => `<div style="width:${(100 * s[i]) / NC}%;background:${COLS[i]}">${String.fromCharCode(65 + i)} ${Math.round((100 * s[i]) / NC)}%</div>`).join("");
    $("#st4").innerHTML = carts.length < 2 ? "Añade al menos <b>2 carritos</b> tocando el dibujo." :
      `Paso ${steps} · ${stable ? "<b style='color:#3ddc97'>Equilibrio: ningún carrito gana moviéndose</b>" : "los carritos buscan más clientes…"}` +
      (mode === "h" && carts.length === 2 ? " · Óptimo social: ¼ y ¾" : "") +
      (mode === "s" && stable ? " · En Salop, sin precios, cualquier punto entre tus dos vecinos da la misma cuota." : "");
  }
  const stop = () => { clearInterval(timer); timer = null; $("#b4play").textContent = "▶ Play"; };
  $("#b4play").onclick = () => { if (timer) return stop(); $("#b4play").textContent = "⏸ Pausa";
    timer = setInterval(() => { const m = step(); draw(); if (!m && carts.length >= 2) stop(); }, 90); };
  $("#b4step").onclick = () => { step(); draw(); };
  $("#b4clear").onclick = () => { stop(); carts = []; steps = 0; hist = []; stable = false; draw(); };
  $$("#g4mode button").forEach((b) => (b.onclick = () => { $$("#g4mode button").forEach((x) => x.classList.toggle("on", x === b)); mode = b.dataset.m; stop(); carts = []; steps = 0; hist = []; stable = false; seed(); draw(); }));
  $("#s4dist").onchange = (e) => { dist = e.target.value; sample(); steps = 0; hist = []; stable = false; draw(); };
  cv.addEventListener("pointerdown", (e) => {
    const r = cv.getBoundingClientRect(), x = ((e.clientX - r.left) * W) / r.width, y = ((e.clientY - r.top) * H) / r.height;
    if (carts.length >= 8) return;
    let p;
    if (mode === "h") p = Math.min(1, Math.max(0, (x - 40) / (W - 80)));
    else { const a = Math.atan2(y - (H / 2 + 10), x - W / 2) + Math.PI / 2; p = ((a / (2 * Math.PI)) % 1 + 1) % 1; }
    carts.push({ p: Math.round(p * 100) / 100 }); steps = 0; hist = []; stable = false; draw();
  });
  function seed() { carts = mode === "h" ? [{ p: 0.05 }, { p: 0.7 }] : [{ p: 0 }, { p: 0.1 }, { p: 0.5 }]; }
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
simInits.p6 = async () => {
  await load("assets/p6_metasistema/metasistema.js");
  const F = window.META.figuras, gf = F.find((f) => /EBITDA/.test(f.spec.titulo)).spec, roa = F.find((f) => /ROA/.test(f.spec.titulo)).spec;
  const NAMES = ["Escenario Base", "Escenario Adverso", "Escenario Favorable"], G0 = 2.8;
  function extend(serie, to, sens, g) {
    const out = serie.slice(); let slope = serie.at(-1) - serie.at(-2);
    for (let y = 2028; y <= to; y++) { slope *= 0.6; out.push(out.at(-1) + slope); }
    return out.map((v, i) => (i === 0 ? v : v + (sens * (g - G0) * Math.min(i, 4)) / 3));
  }
  const run = () => {
    let pa = +$("#s6pa").value, pf = +$("#s6pf").value;
    if (pa + pf > 100) { pf = 100 - pa; $("#s6pf").value = pf; $("#o6pf").textContent = pf + " %"; }
    const pb = 100 - pa - pf, w = [pb, pa, pf].map((x) => x / 100), g = +$("#s6g").value, h = +$("#s6h").value;
    $("#o6pb").textContent = pb + " %";
    const lab = []; for (let y = 2024; y <= h; y++) lab.push(String(y));
    const mk = (spec, sens) => NAMES.map((n) => extend(spec.series[n], h, sens, g).slice(0, lab.length));
    const R = mk(roa, 0.3), Q = mk(gf, -1.0);
    const exp = (S) => S[0].map((_, i) => S.reduce((a, s, k) => a + w[k] * s[i], 0));
    const eR = exp(R), eQ = exp(Q);
    const cs = [COL.mut, COL.bad, COL.ok];
    chart($("#c6roa"), { labels: lab, series: [...R.map((s, k) => ({ name: NAMES[k].replace("Escenario ", ""), color: cs[k], data: s, width: 1.5, dash: [5, 4] })), { name: "Esperado", color: COL.acc, data: eR, width: 3.5 }] });
    chart($("#c6gf"), { labels: lab, series: [...Q.map((s, k) => ({ name: NAMES[k].replace("Escenario ", ""), color: cs[k], data: s, width: 1.5, dash: [5, 4] })), { name: "Esperado", color: COL.acc, data: eQ, width: 3.5 }] });
    const pRisk = Q.reduce((a, s, k) => a + (s.at(-1) > 20 ? w[k] : 0), 0) * 100, q = eQ.at(-1);
    kpis($("#k6sim"), [
      [fmt(eR.at(-1), 2) + " %", "ROA esperado en " + h],
      [fmt(q, 1) + " %", "Gastos financieros / EBITDA en " + h],
      [fmt(pRisk, 0) + " %", "Probabilidad de ratio > 20 % (tensión financiera)"],
      [`<span class="pill ${q < 15 ? "ok" : q < 20 ? "mid" : "bad"}">${q < 15 ? "Holgado" : q < 20 ? "Vigilar" : "Riesgo"}</span>`, "Semáforo del comité de riesgos"],
    ]);
  };
  sliders([["s6g", "o6g", (v) => fmt(v, 1) + " %"], ["s6h", "o6h", String], ["s6pa", "o6pa", (v) => v + " %"], ["s6pf", "o6pf", (v) => v + " %"]], run);
  $("#b6reset").onclick = () => { [["s6g", 2.8], ["s6h", 2030], ["s6pa", 25], ["s6pf", 25]].forEach(([id, v]) => { $("#" + id).value = v; $("#" + id).dispatchEvent(new Event("input")); }); };
  run(); onResize(run);
};

route();
