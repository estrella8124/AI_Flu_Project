/* AI Flu Project · Experiencia 3 · «¿Sobreviviría tu negocio aquí?» (#negocio)
   Leaflet + OpenStreetMap: el alumno pincha una esquina real; Overpass cuenta los competidores en 500 m (una sola consulta
   por punto, idéntica a la del servidor y la instantánea offline), Índice de Saturación Local, tipo del BCE para la financiación,
   distrito de Madrid (dataset del proyecto 3), punto muerto, flujo de caja a 24 meses y jurado Shark Tank de 3 agentes IA. */
(function (root) {
  "use strict";
  const NODE = typeof module !== "undefined" && module.exports;
  const C = NODE ? require("./core.js") : root.STAND;
  const { escH, num, eur, pct, clamp, haversine, cuota } = C;

  /* Valores de partida orientativos por categoría (todos ajustables con los deslizadores).
     base = clientes/día (o socios) de un local medio sin competencia cercana; cap = capacidad máxima; umbral = [medio, alto] competidores en 500 m. */
  const CATS = {
    cafeteria: { nombre: "Cafetería de especialidad", emoji: "☕", plural: "cafeterías", inversion: 60000, alq: [1200, 2400], ticket: 6, cv: 30, personal: 3400, sumin: 700, base: 170, cap: 450, umbral: [6, 15],
      match: (t) => t.amenity === "cafe" },
    hamburgueseria: { nombre: "Hamburguesería", emoji: "🍔", plural: "hamburgueserías", inversion: 90000, alq: [1800, 3200], ticket: 13, cv: 35, personal: 6800, sumin: 1100, base: 130, cap: 350, umbral: [3, 7],
      match: (t) => (t.amenity === "fast_food" || t.amenity === "restaurant") && (/burger|hamburg/i.test(t.cuisine || "") || /burger|hamburgues/i.test(t.name || "")) },
    gimnasio: { nombre: "Gimnasio", emoji: "🏋️", plural: "gimnasios", suscripcion: true, unidad: "socios", inversion: 150000, alq: [3000, 5500], ticket: 35, cv: 10, personal: 7000, sumin: 1500, base: 420, cap: 1200, umbral: [2, 4],
      match: (t) => t.leisure === "fitness_centre" || (t.leisure === "sports_centre" && /fitness|gym|multi/i.test(t.sport || "")) },
    academia: { nombre: "Academia", emoji: "📚", plural: "academias", suscripcion: true, unidad: "alumnos", inversion: 25000, alq: [900, 1800], ticket: 90, cv: 8, personal: 4500, sumin: 350, base: 95, cap: 260, umbral: [3, 7],
      match: (t) => /^(language_school|training|music_school|driving_school|prep_school)$/.test(t.amenity || "") },
    peluqueria: { nombre: "Peluquería", emoji: "💇", plural: "peluquerías", inversion: 30000, alq: [800, 1600], ticket: 18, cv: 15, personal: 3600, sumin: 450, base: 26, cap: 45, umbral: [5, 11],
      match: (t) => t.shop === "hairdresser" },
    lavanderia: { nombre: "Lavandería autoservicio", emoji: "🧺", plural: "lavanderías", inversion: 45000, alq: [700, 1400], ticket: 7, cv: 25, personal: 0, sumin: 900, base: 45, cap: 140, umbral: [2, 4],
      match: (t) => t.shop === "laundry" || t.shop === "dry_cleaning" },
    bar: { nombre: "Bar de tapas", emoji: "🍷", plural: "bares", inversion: 70000, alq: [1500, 2800], ticket: 12, cv: 33, personal: 6000, sumin: 900, base: 140, cap: 400, umbral: [10, 26],
      match: (t) => t.amenity === "bar" || t.amenity === "pub" || (t.amenity === "restaurant" && /tapas/i.test(t.cuisine || "")) },
    ropa: { nombre: "Tienda de ropa", emoji: "👗", plural: "tiendas de ropa", inversion: 50000, alq: [1300, 3000], ticket: 35, cv: 50, personal: 3400, sumin: 400, base: 45, cap: 220, umbral: [6, 16],
      match: (t) => /^(clothes|boutique|fashion)$/.test(t.shop || "") },
    otro: { nombre: "Otro (comercio general)", emoji: "🏬", plural: "comercios", inversion: 40000, alq: [1000, 2000], ticket: 20, cv: 40, personal: 3400, sumin: 500, base: 60, cap: 250, umbral: [60, 160],
      usarTotal: true, match: () => false },
  };
  const DIAS = 26, RADIO = 500, OTROS_FIJOS = 250;
  const ALCALA = [40.4818, -3.3643], MADRID = [40.4169, -3.7035];
  const ESPEJOS = ["https://overpass-api.de/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];

  /* ======================= funciones puras ======================= */
  function consultaOverpass(lat, lon, r = RADIO) {         // idéntica a tools/preparar_stand_offline.py
    const a = `around:${r},${lat.toFixed(4)},${lon.toFixed(4)}`;
    return "[out:json][timeout:25];(" +
      `nwr(${a})["amenity"~"^(cafe|bar|pub|fast_food|language_school|training|music_school|driving_school|prep_school)$"];` +
      `nwr(${a})["amenity"="restaurant"]["cuisine"~"burger|tapas"];` +
      `nwr(${a})["shop"~"^(hairdresser|laundry|dry_cleaning|clothes|boutique|fashion)$"];` +
      `nwr(${a})["leisure"~"^(fitness_centre|sports_centre)$"];` +
      ")->.c;.c out center tags;" +
      `(nwr(${a})["shop"];nwr(${a})["amenity"~"^(cafe|bar|pub|fast_food|restaurant|ice_cream|bank|pharmacy)$"];)->.t;.t out count;`;
  }
  /* Cuerpo de /api/proxy/overpass del servidor del stand: JSON estructurado (el servidor construye la consulta Overpass QL
     y solo admite estas categorías). La consulta directa a Overpass queda como respaldo sin servidor. */
  function peticionOverpass(lat, lon, catId, radio = RADIO) {
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("coordenadas no válidas");
    return { lat: +(+lat).toFixed(5), lon: +(+lon).toFixed(5), radio: clamp(Math.round(radio), 50, 1000), categoria: CATS[catId] ? catId : "otro" };
  }
  /* Respuesta de Overpass utilizable: con «remark» (error o timeout parcial de OSM) o sin el elemento de «out count» está
     incompleta y NUNCA puede leerse como «0 competidores» (misma regla que el Worker y servidor_stand.py). */
  function validarOverpass(d) {
    if (!d || typeof d !== "object" || !Array.isArray(d.elements)) throw new Error("respuesta de Overpass no válida");
    if (d.remark != null && String(d.remark).trim()) throw new Error("Overpass devolvió un error parcial (remark)");
    if (!d.elements.some((e) => e && e.type === "count")) throw new Error("respuesta de Overpass incompleta (sin out count)");
    return d;
  }
  function procesar(json, lat, lon, catId) {
    const els = (json && json.elements) || [], cuenta = els.find((e) => e.type === "count");
    const lugares = els.filter((e) => e.type !== "count").map((e) => ({ nombre: (e.tags && (e.tags.name || e.tags.brand)) || "(sin nombre en OSM)",
      lat: e.lat ?? (e.center && e.center.lat), lon: e.lon ?? (e.center && e.center.lon), tags: e.tags || {} })).filter((x) => x.lat != null);
    const total = cuenta ? +cuenta.tags.total : lugares.length, cat = CATS[catId];
    const comp = cat.usarTotal ? [] : lugares.filter((x) => cat.match(x.tags)).map((x) => ({ ...x, d: Math.round(haversine(lat, lon, x.lat, x.lon)) })).filter((x) => x.d <= RADIO + 20).sort((a, b) => a.d - b.d);
    const n = cat.usarTotal ? total : comp.length;
    return { comp, n, total, lugares: lugares.length };
  }
  function saturacion(catId, n, total) {
    const [m, a] = CATS[catId].umbral, nivel = n >= a ? "alto" : n >= m ? "medio" : "bajo";
    const posicion = clamp(n < m ? (n / m) * 0.33 : n < a ? 0.33 + ((n - m) / (a - m)) * 0.33 : 0.66 + Math.min(1, (n - a) / a) * 0.34, 0, 1);
    return { nivel, posicion, densidad: n / (Math.PI * (RADIO / 1000) ** 2), cuota: total ? (100 * n) / total : null, umbral: [m, a] };
  }
  function demandaSugerida(catId, n, total) {
    const c = CATS[catId], fAct = clamp(Math.sqrt((total || 60) / 120), 0.6, 1.8);
    return Math.max(1, Math.round((c.base * fAct) / (1 + 0.12 * (c.usarTotal ? 0 : n))));
  }
  /* Flujo a 24 meses. La recuperación se mide sobre la INVERSIÓN TOTAL: posición neta = caja acumulada (tras aportar el
     capital propio) − principal pendiente del préstamo. Así financiar el 90 % no acorta artificialmente el plazo (antes se
     comparaba solo con el capital propio y la deuda «desaparecía»): con préstamo se recupera igual o más tarde (intereses). */
  function economia(e, sh = {}) {
    const alquiler = e.alquiler * (sh.alquiler ? 1.2 : 1), sumin = e.suministros * (sh.suministros ? 1.4 : 1);
    const tasa = (e.tipo || 3.8) / 100, prestamo = (e.inversion * e.finPct) / 100, cuotaP = cuota(prestamo, tasa, 60);
    const fijos = alquiler + e.personal + sumin + cuotaP + OTROS_FIJOS, margenU = e.ticket * (1 - e.cv / 100);
    const pmMes = margenU > 0 ? fijos / margenU : Infinity, pmDia = e.suscripcion ? null : pmMes / DIAS;
    const demandaMes = e.suscripcion ? e.clientes : e.clientes * DIAS;
    const i = tasa / 12;
    const deudaTras = (m) => {                 // principal pendiente tras m cuotas (préstamo francés a 60 meses)
      if (prestamo <= 0 || m >= 60) return 0;
      if (i <= 0) return Math.max(0, prestamo - cuotaP * m);
      const f = Math.pow(1 + i, m);
      return Math.max(0, prestamo * f - (cuotaP * (f - 1)) / i);
    };
    const flujo = [], caja = []; let acum = -(e.inversion - prestamo), rec = null;
    for (let m = 1; m <= 24; m++) {
      const mes = ((m - 1) % 12) + 1, rampa = Math.min(1, 0.55 + (0.45 * (m - 1)) / 5);
      const est = sh.verano && (mes === 7 || mes === 8 || mes === 9) ? 0.65 : 1;
      acum += demandaMes * rampa * est * margenU - fijos;
      caja.push(acum);
      const neto = acum - deudaTras(m);
      flujo.push(neto);
      if (rec == null && neto >= 0) rec = m;
    }
    // El margen usa el umbral continuo. Para cubrir costes hacen falta unidades completas.
    const margenSeg = demandaMes > 0 ? (demandaMes - pmMes) / demandaMes : null;
    return { alquiler, sumin, prestamo, cuotaP, fijos, margenU, pmMes, pmDia, demandaMes, margenSeg, beneficioMes: demandaMes * margenU - fijos,
      pmMesEntero: Math.ceil(pmMes), pmDiaEntero: e.suscripcion ? null : Math.ceil(pmDia),
      flujo, caja, meses: rec, propio: e.inversion - prestamo, inversion: e.inversion, deudaFinal: deudaTras(24) };
  }
  function jurado(d) {
    const { cat, eco, estres, sat, comp, n, lugar } = d, c = CATS[cat], u = c.suscripcion ? c.unidad : "clientes al día";
    const cerca = comp[0], pm = c.suscripcion ? eco.pmMesEntero : eco.pmDiaEntero, dem = c.suscripcion ? eco.demandaMes : eco.demandaMes / DIAS;
    const vInv = eco.meses != null && eco.meses <= 18 && eco.margenSeg >= 0.2;
    const inversora = { rol: "Inversora Financiera", voto: vInv ? "INVIERTO" : "NO INVIERTO", argumentos: [
      eco.meses ? `Recuperas la inversión total (${eur(eco.inversion)}, préstamo incluido) en ${eco.meses} meses${eco.meses > 18 ? ": demasiado lento para mí" : ""}.` : `Con estos números no recuperas la inversión total (${eur(eco.inversion)}, préstamo incluido) en 24 meses.`,
      `Tu margen de seguridad es del ${pct(eco.margenSeg * 100)}. Busco al menos un 20 %.`,
      `El préstamo al ${pct(d.tipo, 2)} (BCE, empresas) te cuesta ${eur(eco.cuotaP)}/mes durante 5 años.`] };
    const capOk = pm <= c.cap * 0.55, vOp = capOk && !(cerca && cerca.d < 60 && sat.nivel !== "bajo");
    const operaciones = { rol: "Director de Operaciones", voto: vOp ? "INVIERTO" : "NO INVIERTO", argumentos: [
      c.suscripcion ? `Necesitas ${num(pm, 0)} ${c.unidad} activos para cubrir costes; un local así admite unos ${num(c.cap)}.`
        : `Necesitas ${num(pm, 0)} clientes al día (${num(pm / 11, 0)} por hora en 11 h); la capacidad típica es de ${num(c.cap)}.`,
      c.usarTotal ? `El recuento incluye ${n} comercios en ${RADIO} m, sin distinguir competidores directos.`
        : cerca ? `Tu competidor más cercano, «${cerca.nombre}», está a ${cerca.d} m${cerca.d < 120 ? ": te lo vas a encontrar en cada esquina" : ""}.` : `No hay ${c.plural} en ${RADIO} m: tendrás que crear el hábito de venir.`,
      `Estimamos ${num(dem, 0)} ${u} en ${lugar}; ajústalo si conoces la calle.`] };
    const vRi = sat.nivel !== "alto" && estres.meses != null;
    const riesgos = { rol: "Auditor de Riesgos", voto: vRi ? "INVIERTO" : "NO INVIERTO", argumentos: [
      c.usarTotal ? `Hay ${n} comercios en ${RADIO} m: zona ${sat.nivel === "alto" ? "muy comercial y competida" : "con margen"}.`
        : `Índice de saturación ${sat.nivel.toUpperCase()}: ${n} ${c.plural} en ${RADIO} m (alto a partir de ${sat.umbral[1]}).`,
      estres.meses ? `Con alquiler +20 %, verano −35 % y suministros al alza aún recuperas en ${estres.meses} meses.` : "Con alquiler +20 %, verano −35 % y suministros al alza no recuperas la inversión en 24 meses.",
      `Tras pagar la cuota, tu flujo de caja mensual sería de ${eur(eco.beneficioMes)} antes de impuestos.`] };
    const si = [inversora, operaciones, riesgos].filter((x) => x.voto === "INVIERTO").length;
    return { jurado: [inversora, operaciones, riesgos], veredicto: si >= 2 ? `${si} de 3 votos a favor: el jurado invierte, vigilando los riesgos señalados.` : `${si} de 3 votos a favor: el jurado no invierte con estos números. Prueba otra calle o ajusta costes.` };
  }
  /* Distrito de Madrid: proyección de assets/p3_vivienda/distritos.js (viewBox 1000×1175) + punto en polígono */
  const PROY = { lon0: -3.887647, lat1: 40.644445, kx: 0.7606456831706611, s: 3546.2873399140863 };
  function anillosDistritos(DIST) {
    return DIST.paths.map((d) => (d.match(/M[^Z]+Z/g) || []).map((seg) => seg.slice(1, -1).split("L").map((p) => p.trim().split(/\s+/).map(Number))));
  }
  function dentro(x, y, anillo) {
    let ok = false;
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [xi, yi] = anillo[i], [xj, yj] = anillo[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ok = !ok;
    }
    return ok;
  }
  function distritoMadrid(lat, lon, DIST, anillos) {
    const x = (lon - PROY.lon0) * PROY.kx * PROY.s, y = (PROY.lat1 - lat) * PROY.s;
    if (x < 0 || y < 0 || x > DIST.w || y > DIST.h) return null;
    const i = anillos.findIndex((rs) => rs.some((r) => dentro(x, y, r)));
    return i < 0 ? null : { nombre: DIST.nombres[i], renta: DIST.renta[i][0], precio_m2: DIST.renta[i][1] };
  }

  const API = { CATS, consultaOverpass, peticionOverpass, validarOverpass, procesar, saturacion, demandaSugerida, economia, jurado, anillosDistritos, distritoMadrid, DIAS, RADIO,
    TIEMPO_OVERPASS_MS: 22000, ESPERA_OFFLINE_MS: 8000, RADIO_OFFLINE_M: 250 };
  if (NODE) { module.exports = API; return; }

  /* ======================= Interfaz ======================= */
  const $ = C.$, $$ = C.$$;
  /* S.rev: revisión de TODO lo que entra en el veredicto (ubicación, categoría, costes, demanda, shocks, tipo del BCE).
     Cada cambio la sube e invalida el jurado; las respuestas y la ficha solo valen para su revisión. */
  const S = { lat: null, lon: null, cat: "cafeteria", ov: null, res: null, lugar: {}, shocks: {}, tipo: null, ia: null, iaRev: -1, iaOrigen: "", consulta: 0, rev: 0, ajuste: null };
  let mapa = null, capa = null, DIST = null, ANILLOS = null, OFF = null;
  let dibujarFlujo = null;              // último gráfico #n-flujo (se redibuja al girar el móvil o mostrar la vista)

  function invalidar(motivo = "") {
    S.rev++;
    const habia = S.ia || $("#n-agentes").innerHTML;
    S.ia = null; S.iaRev = -1; S.iaOrigen = "";
    if (habia) {
      $("#n-agentes").innerHTML = "";
      $("#n-ia-modo").textContent = motivo ? `Has cambiado ${motivo}: vuelve a pulsar «Pasar por el Jurado».` : "";
    }
    $("#n-jurado").disabled = !S.res;
  }
  function botones(activos) { $("#n-jurado").disabled = !activos; $("#n-pdf").disabled = !activos; }
  function dibujarPunto(lat, lon, centrar) {
    if (!mapa) return;
    capa.clearLayers();
    const circulo = root.L.circle([lat, lon], { radius: RADIO, color: "#38e1ff", weight: 2, dashArray: "6 6", fillOpacity: 0.05 }).addTo(capa);
    root.L.circleMarker([lat, lon], { radius: 9, color: "#000", weight: 2, fillColor: "#ffd23f", fillOpacity: 1 }).addTo(capa);
    mapa.fitBounds(circulo.getBounds(), { padding: [10, 10], animate: !centrar });   // siempre se ve el radio completo de 500 m
  }

  function cargarLeaflet() {
    const fuentes = [["https://unpkg.com/leaflet@1.9.4/dist/", "unpkg"], ["https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/", "jsdelivr"]];
    const SRI = { css: "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=", js: "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=" };
    const una = (base) => new Promise((ok, ko) => {
      const css = document.createElement("link"); css.rel = "stylesheet"; css.href = base + "leaflet.css"; css.integrity = SRI.css; css.crossOrigin = "anonymous"; document.head.appendChild(css);
      const s = document.createElement("script"); s.src = base + "leaflet.js"; s.integrity = SRI.js; s.crossOrigin = "anonymous";
      const t = setTimeout(() => ko(new Error("Leaflet tarda demasiado")), 9000);
      s.onload = () => { clearTimeout(t); root.L ? ok() : ko(new Error("Leaflet no disponible")); };
      s.onerror = () => { clearTimeout(t); css.remove(); ko(new Error("No se pudo cargar Leaflet de " + base)); };
      document.head.appendChild(s);
    });
    if (root.L) return Promise.resolve();
    return una(fuentes[0][0]).catch(() => una(fuentes[1][0]));
  }
  function crearMapa() {
    mapa = root.L.map("n-mapa", { zoomControl: true, attributionControl: true }).setView(ALCALA, 16);
    root.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© colaboradores de OpenStreetMap" }).addTo(mapa);
    capa = root.L.layerGroup().addTo(mapa);
    mapa.on("click", (e) => analizar(e.latlng.lat, e.latlng.lng));
  }
  function esquema(res, w = 320, claro = false) {      // vista en SVG (sin mapa) y para la ficha imprimible
    const h = w, cx = w / 2, cy = h / 2, R = w * 0.44, esc = R / RADIO, mx = 111320 * Math.cos((S.lat * Math.PI) / 180), my = 110540;
    const fondo = claro ? "#fff" : "#0a1020", tx = claro ? "#111" : "#eef2ff";
    const pts = res.comp.map((c, i) => { const x = cx + (c.lon - S.lon) * mx * esc, y = cy - (c.lat - S.lat) * my * esc;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="${c.d < 150 ? "#ff3b55" : c.d < 300 ? "#ff9f1c" : "#e6c229"}" stroke="#000" stroke-width=".8"/>` +
        (i < 6 ? `<text x="${(x + 7).toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="10" fill="${tx}">${escH(c.nombre.slice(0, 22))}</text>` : ""); }).join("");
    return `<svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px;background:${fondo};border-radius:10px" role="img" aria-label="Competidores en ${RADIO} m">
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#38a8ff" stroke-dasharray="6 5" stroke-width="2"/>
      <circle cx="${cx}" cy="${cy}" r="${R / 2}" fill="none" stroke="#38a8ff" stroke-opacity=".4" stroke-dasharray="3 5"/>
      ${pts}<circle cx="${cx}" cy="${cy}" r="8" fill="#ffd23f" stroke="#000" stroke-width="2"/>
      <text x="${cx}" y="${h - 6}" text-anchor="middle" font-size="11" fill="${tx}">Radio ${RADIO} m · anillo interior ${RADIO / 2} m</text></svg>`;
  }

  /* Overpass en vivo: caché local -> proxy del stand (22 s) -> espejos públicos directos. Lanza error si nada responde. */
  async function overpassVivo(lat, lon, catId) {
    const q = consultaOverpass(lat, lon), clave = "ovp:" + lat.toFixed(4) + "," + lon.toFixed(4);
    const c = C.cache.get(clave);
    if (c) return { datos: c.v, estado: "cache", origen: c.o || "", consultado: new Date(c.t) };
    const api = C.apiBase(), t0 = performance.now(), cuerpo = () => new URLSearchParams({ data: q });
    let directo = !api, ultimo = null;
    if (api) {      // servidor del stand: solo JSON estructurado {lat, lon, radio, categoria}
      try {
        const d = validarOverpass(await C.pedir(api + "/api/proxy/overpass", { metodo: "POST", cuerpo: JSON.stringify(peticionOverpass(lat, lon, catId)),
          cabeceras: { "Content-Type": "application/json" }, timeout: API.TIEMPO_OVERPASS_MS }));
        C.cache.set(clave, d, "stand"); return { datos: d, estado: "vivo", origen: "stand", consultado: new Date() };
      } catch (e) { ultimo = e; directo = performance.now() - t0 < 5000; }          // el servidor no responde: se prueba directo
    }
    if (directo) {
      const intento = async (url) => {
        for (let k = 0; k < 2; k++) {
          const t1 = performance.now();
          try { return validarOverpass(await C.pedir(url, { metodo: "POST", cuerpo: cuerpo(), timeout: API.TIEMPO_OVERPASS_MS })); }
          catch (e) { if (k === 0 && performance.now() - t1 < 4000) { await new Promise((r) => setTimeout(r, 1800)); continue; } throw e; }
        }
        throw new Error("espejo saturado");
      };
      try { const d = await Promise.any(ESPEJOS.map(intento)); C.cache.set(clave, d, "directo"); return { datos: d, estado: "vivo", origen: "directo", consultado: new Date() }; }
      catch (e) { ultimo = e; }
    }
    throw ultimo || new Error("Overpass no responde");
  }
  /* Punto precargado de la referencia offline a ≤ 250 m (o null) */
  async function refOffline(lat, lon) {
    OFF = OFF || (await C.offline());
    const p = OFF && OFF.negocio && OFF.negocio.puntos.map((x) => ({ ...x, d: haversine(lat, lon, x.lat, x.lon) })).sort((a, b) => a.d - b.d)[0];
    return p && p.d <= API.RADIO_OFFLINE_M ? { datos: p, estado: "offline", origen: p.nombre, consultado: new Date(p.consultado.replace(" ", "T")), ajuste: p } : null;
  }
  /* Si hay referencia offline cercana y Overpass tarda más de 8 s, se muestra ya la referencia (provisional) y la respuesta
     en vivo, si llega, la sustituye (tardio). Sin referencia cercana se espera a Overpass (hasta 22 s por intento). */
  async function overpass(lat, lon, catId) {
    const noVivo = "Overpass (OpenStreetMap) no responde ahora mismo y este punto no está en la referencia offline";
    if (C.OPC.offline) { const off = await refOffline(lat, lon).catch(() => null); if (off) return off; throw new Error(noVivo); }
    const vivo = overpassVivo(lat, lon, catId);
    vivo.catch(() => {});
    const off = await refOffline(lat, lon).catch(() => null);
    if (!off) { try { return await vivo; } catch (e) { throw new Error(noVivo); } }
    let tc;
    const r = await Promise.race([vivo.then((v) => ({ v }), (e) => ({ e })), new Promise((ok) => { tc = setTimeout(() => ok({ lento: true }), API.ESPERA_OFFLINE_MS); })]);
    clearTimeout(tc);
    if (r.v) return r.v;
    if (r.e) return off;
    return { ...off, provisional: true, tardio: vivo };
  }
  async function lugarDe(lat, lon) {
    const out = { municipio: "", distrito: "", direccion: "", precio_m2: null, renta_hogar: null, madrid: false };
    if (DIST) { const d = distritoMadrid(lat, lon, DIST, ANILLOS); if (d) Object.assign(out, { municipio: "Madrid", distrito: d.nombre, precio_m2: d.precio_m2, renta_hogar: d.renta, madrid: true }); }
    if (!out.municipio && lat > 40.45 && lat < 40.53 && lon > -3.43 && lon < -3.30) out.municipio = "Alcalá de Henares";
    if (!C.OPC.offline) {
      try {
        const j = await C.pedir(`https://nominatim.openstreetmap.org/reverse?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&format=json&zoom=17&accept-language=es`, { timeout: 4000 });
        const a = j.address || {};
        out.direccion = [a.road || a.pedestrian || a.square || a.footway, a.house_number].filter(Boolean).join(" ");
        out.municipio = out.municipio || a.city || a.town || a.village || "";
      } catch (e) { /* sin dirección */ }
    }
    return out;
  }

  function leerEco() {
    const c = CATS[S.cat];
    return { inversion: +$("#n-inv").value, alquiler: +$("#n-alq").value, ticket: +$("#n-tic").value, clientes: +$("#n-cli").value, cv: +$("#n-cv").value,
      personal: +$("#n-per").value, suministros: +$("#n-sum").value, finPct: +$("#n-fin").value, tipo: S.tipo ? S.tipo.valor : 3.8, suscripcion: !!c.suscripcion };
  }
  function valoresPorDefecto() {
    const c = CATS[S.cat], madrid = !!S.lugar.madrid;
    let alq = c.alq[madrid ? 1 : 0];
    if (madrid && S.lugar.precio_m2) alq = Math.round((alq * clamp(S.lugar.precio_m2 / 3800, 0.7, 1.6)) / 50) * 50;
    const sugerida = S.res ? demandaSugerida(S.cat, S.res.n, S.res.total) : c.base;
    [["n-inv", c.inversion], ["n-alq", alq], ["n-tic", c.ticket], ["n-cli", sugerida], ["n-cv", c.cv], ["n-per", c.personal], ["n-sum", c.sumin], ["n-fin", 60]].forEach(([id, v]) => C.fijar(id, v));
    $("#n-tic-etq").textContent = c.suscripcion ? "Cuota mensual" : "Ticket medio";
    $("#n-cli-etq").textContent = c.suscripcion ? `${c.unidad[0].toUpperCase() + c.unidad.slice(1)} activos esperados` : "Clientes esperados al día";
  }

  async function analizar(lat, lon, { centrar = false } = {}) {
    const yo = ++S.consulta;
    // punto nuevo: los datos del anterior dejan de valer YA (jurado y ficha deshabilitados hasta tener los nuevos)
    S.lat = lat; S.lon = lon; S.ov = null; S.res = null; S.eco = null; S.sat = null; S.estres = null; S.ajuste = null; S.lugar = {};
    invalidar(); botones(false);
    $("#n-ia-modo").textContent = "";
    ["#n-sat", "#n-kpis", "#n-lista"].forEach((id) => { $(id).innerHTML = ""; });
    dibujarFlujo = null; const cv = $("#n-flujo"); if (cv && cv.getContext) cv.getContext("2d").clearRect(0, 0, cv.width, cv.height);
    dibujarPunto(lat, lon, centrar);
    $("#n-estado").innerHTML = C.badge("cargando", "Consultando OpenStreetMap (Overpass): suele tardar 5–30 s…") + (S.tipo ? "" : C.badge("cargando", "BCE…"));
    const [ov, lugar] = await Promise.all([overpass(lat, lon, S.cat).catch((e) => ({ error: e })), lugarDe(lat, lon)]);
    if (yo !== S.consulta) return;
    if (ov.error) {
      S.lugar = lugar;
      $("#n-estado").innerHTML = C.badge("error", ov.error.message) + `<button class="s-chip" id="n-reintentar">↻ Reintentar</button>`;
      $("#n-reintentar").onclick = () => analizar(lat, lon);
      return;
    }
    if (ov.ajuste) {
      // Respaldo offline por cercanía (≤ 250 m): marcador, círculo, coordenadas, dirección y distrito pasan JUNTOS al punto de referencia
      const a = ov.ajuste, d = Math.round(a.d);
      const l2 = d > 0 ? await lugarDe(a.lat, a.lon) : lugar;
      if (yo !== S.consulta) return;
      S.lat = a.lat; S.lon = a.lon;
      S.lugar = { ...l2, direccion: l2.direccion || a.nombre, municipio: l2.municipio || a.municipio || "" };
      S.ajuste = { d, nombre: a.nombre };
      if (d > 0) dibujarPunto(a.lat, a.lon, true);
    } else S.lugar = lugar;
    S.ov = ov;
    calcular(true);
    if (ov.tardio) {       // Overpass tardaba > 8 s: si llega la respuesta en vivo, sustituye a la referencia offline
      ov.tardio.then((vivo) => {
        if (yo !== S.consulta || S.ov !== ov) return;
        S.lat = lat; S.lon = lon; S.lugar = lugar; S.ajuste = null; S.ov = vivo;
        if (ov.ajuste && Math.round(ov.ajuste.d) > 0) dibujarPunto(lat, lon, true);
        calcular(false, "los datos: ya ha llegado OpenStreetMap en vivo");
      }, () => {
        if (yo !== S.consulta || S.ov !== ov) return;
        S.ov = { ...ov, provisional: false, tardio: null };
        calcular(false, "");
      });
    }
  }
  function calcular(nuevoPunto = false, motivo = "los números") {
    if (!S.ov) return;
    invalidar(nuevoPunto ? "" : motivo);    // cualquier recálculo cambia lo que el jurado tendría que juzgar
    S.res = procesar(S.ov.datos, S.lat, S.lon, S.cat);
    if (nuevoPunto) valoresPorDefecto();
    const c = CATS[S.cat], res = S.res, sat = saturacion(S.cat, res.n, res.total);
    const eco = economia(leerEco(), S.shocks), estres = economia(leerEco(), { alquiler: true, verano: true, suministros: true });
    S.eco = eco; S.sat = sat; S.estres = estres;
    if (mapa) {
      capa.eachLayer((l) => { if (l.options && l.options.className === "s-comp") capa.removeLayer(l); });
      res.comp.forEach((x) => {
        root.L.circle([x.lat, x.lon], { radius: 70, stroke: false, fillColor: "#ff3b55", fillOpacity: 0.13, className: "s-comp", interactive: false }).addTo(capa);
        root.L.circleMarker([x.lat, x.lon], { radius: 6, color: "#000", weight: 1, fillColor: x.d < 150 ? "#ff3b55" : x.d < 300 ? "#ff9f1c" : "#e6c229", fillOpacity: 1, className: "s-comp" })
          .bindPopup(`<b>${escH(x.nombre)}</b><br>${escH(c.nombre)} · a ${x.d} m`).addTo(capa);
      });
    } else $("#n-mapa").innerHTML = esquema(res, 360);
    const ov = S.ov, lugarTxt = [S.lugar.direccion, S.lugar.distrito ? "distrito " + S.lugar.distrito : "", S.lugar.municipio].filter(Boolean).join(", ") || `${S.lat.toFixed(4)}, ${S.lon.toFixed(4)}`;
    $("#n-estado").innerHTML = C.badge(ov.estado, `OpenStreetMap: ${res.lugares} locales · ${C.ROTULO[ov.estado]}${ov.estado === "offline" ? " (" + escH(ov.origen) + ", " + ov.consultado.toLocaleDateString("es-ES") + ")" : ""}`) +
      (S.tipo ? C.badge(S.tipo.estado, `BCE préstamos a empresas: ${pct(S.tipo.valor, 2)} · ${C.periodoBonito(S.tipo.periodo)}`) : "") +
      (S.lugar.madrid ? C.badge("vivo", `${S.lugar.distrito}: ${eur(S.lugar.precio_m2)}/m² · renta ${eur(S.lugar.renta_hogar)} (proyecto 3)`) : "") +
      C.badge("vivo", "📍 " + lugarTxt) +
      (S.ajuste && S.ajuste.d > 0 ? C.badge("offline", `📍 Ajustado ${S.ajuste.d} m al punto de referencia offline «${S.ajuste.nombre}»`) : "") +
      (ov.provisional ? C.badge("cargando", "OpenStreetMap tarda más de 8 s: ves la referencia offline; se actualizará sola si llega la respuesta en vivo") : "");
    $("#n-sat").innerHTML = `<div class="s-saturacion"><b>Índice de Saturación Local: <span class="pill ${sat.nivel === "bajo" ? "ok" : sat.nivel === "medio" ? "mid" : "bad"}">${sat.nivel.toUpperCase()}</span></b>
      <div class="s-medidor"><i style="left:${(sat.posicion * 100).toFixed(1)}%"></i></div>
      <span class="small">${c.usarTotal ? `${res.total} comercios y locales de hostelería` : `${res.n} ${c.plural}`} en ${RADIO} m (≈ ${num(sat.densidad, 0)}/km²)${!c.usarTotal && res.total ? ` · ${num(sat.cuota, 0)} % de los ${res.total} comercios y locales del entorno` : ""}. Umbrales orientativos: medio ≥ ${sat.umbral[0]}, alto ≥ ${sat.umbral[1]}.</span></div>`;
    const pm = c.suscripcion ? `${num(eco.pmMesEntero)} ${c.unidad}` : `${num(eco.pmDiaEntero)} clientes/día`;
    const pmSub = c.suscripcion ? `≈ ${num(eco.pmMesEntero * (S.cat === "gimnasio" ? 0.45 : 0.3), 0)} visitas al día` : `${num(eco.pmMesEntero)} al mes`;
    $("#n-kpis").innerHTML = [
      [pm, `Punto muerto (${pmSub})`],
      [`<span class="pill ${eco.margenSeg >= 0.2 ? "ok" : eco.margenSeg >= 0 ? "mid" : "bad"}">${pct(eco.margenSeg * 100)}</span>`, "Margen de seguridad sobre la demanda"],
      [eco.meses ? `${eco.meses} meses` : "> 24 meses", `Recuperas la inversión total (${eur(eco.inversion)}, préstamo incluido)`],
      [eur(eco.fijos), `Costes fijos/mes (préstamo ${eur(eco.cuotaP)} al ${pct(S.tipo ? S.tipo.valor : 3.8, 2)})`],
      [eur(eco.beneficioMes), "Flujo de caja mensual (tras cuota)"],
    ].map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join("");
    const etiquetas = eco.flujo.map((_, i) => "m" + (i + 1));
    dibujarFlujo = () => C.lineas($("#n-flujo"), { etiquetas, cero: true, yfmt: (v) => num(v / 1000) + "k", series: [
      { nombre: "Posición neta (caja − deuda)", color: "#ffd23f", datos: eco.flujo, ancho: 3 },
      { nombre: "Con los 3 shocks", color: "#ff5d73", datos: estres.flujo, ancho: 1.6, guiones: [6, 4] }] });
    dibujarFlujo();
    $("#n-lista").innerHTML = c.usarTotal ? `<li>Para «otro» contamos todos los comercios del entorno (${res.total}).</li>`
      : res.comp.slice(0, 12).map((x) => `<li>${escH(x.nombre)} · <b>${x.d} m</b></li>`).join("") || `<li>Ningún ${escH(c.nombre.toLowerCase())} en ${RADIO} m según OpenStreetMap.</li>`;
    botones(true);
  }

  async function pasarJurado() {
    if (!S.res || !S.eco) { $("#n-ia-modo").textContent = "Primero pincha un punto del mapa."; return; }
    const btn = $("#n-jurado"); btn.disabled = true;
    const yo = S.rev, vigente = () => yo === S.rev;
    try {
      const c = CATS[S.cat], lugarTxt = [S.lugar.direccion, S.lugar.municipio].filter(Boolean).join(", ") || "este punto";
      const det = jurado({ cat: S.cat, eco: S.eco, estres: S.estres, sat: S.sat, comp: S.res.comp, n: S.res.n, lugar: lugarTxt, tipo: S.tipo ? S.tipo.valor : 3.8 });
      const cuerpo = { negocio: c.nombre, ubicacion: { lat: S.lat, lon: S.lon, municipio: S.lugar.municipio || null, distrito: S.lugar.distrito || null, direccion: S.lugar.direccion || null,
          precio_m2: S.lugar.precio_m2, renta_hogar: S.lugar.renta_hogar },
        competidores: { n: S.res.n, indice: S.sat.nivel, radio_m: RADIO, actividad_total: S.res.total, cercanos: S.res.comp.slice(0, 8).map((x) => ({ nombre: x.nombre.slice(0, 110), distancia_m: x.d })) },
        economia: { inversion: Math.round(+$("#n-inv").value), alquiler: Math.round(S.eco.alquiler), ticket: +$("#n-tic").value, unidad: c.suscripcion ? c.unidad + "/mes" : "clientes/día",
          punto_muerto_dia: S.eco.pmDiaEntero, punto_muerto_mes: S.eco.pmMesEntero, clientes_esperados_dia: c.suscripcion ? null : +$("#n-cli").value,
          margen_seguridad: S.eco.margenSeg == null ? null : +S.eco.margenSeg.toFixed(4), meses_recuperacion: S.eco.meses, tipo_bce: S.tipo ? S.tipo.valor : null, costes_fijos_mes: Math.round(S.eco.fijos),
          capital_propio: Math.round(S.eco.propio), prestamo: Math.round(S.eco.prestamo), beneficio_mes: Math.round(S.eco.beneficioMes),
          clientes_esperados_mes: c.suscripcion ? +$("#n-cli").value : null },
        shocks: Object.keys(S.shocks).filter((k) => S.shocks[k]).map((k) => $(`#n-shocks [data-shock="${k}"]`).textContent) };
      $("#n-ia-modo").textContent = "";
      $("#n-agentes").innerHTML = `<p class="s-pensando">🦈 El jurado está deliberando…</p>`;
      const pintar = (res, origen) => { S.ia = res; S.iaRev = yo; S.iaOrigen = origen; C.tarjetasAgentes($("#n-agentes"), res.jurado, { votos: true, consenso: res.veredicto, origen }); };
      const r = await C.iaPost("/api/negocio", cuerpo, { alTardar: (j) => { if (j && vigente()) pintar(j.resultado, C.origenIA(j) + " · llegó después del veredicto rápido"); } });
      if (!vigente()) return;           // algo cambió mientras deliberaba: ese veredicto ya no es de este negocio
      if (r.modo === "ia") pintar(r.j.resultado, C.origenIA(r.j));
      else pintar(det, (C.RESPALDO[r.modo] || C.RESPALDO.error) + " Votos calculados con los datos reales de esta calle.");
    } finally {
      btn.disabled = !S.res;
    }
  }

  function ficha() {
    const c = CATS[S.cat], e = S.eco, hoy = new Date().toLocaleDateString("es-ES");
    const ia = S.ia && S.iaRev === S.rev ? S.ia : null;      // solo el jurado de ESTOS datos
    const cv = document.createElement("canvas");
    C.lineas(cv, { ancho: 700, alto: 260, claro: true, etiquetas: e.flujo.map((_, i) => "m" + (i + 1)), cero: true, yfmt: (v) => num(v / 1000) + "k",
      series: [{ nombre: "Posición neta (caja − deuda)", color: "#b07800", datos: e.flujo, ancho: 3 }, { nombre: "Con los 3 shocks", color: "#c0283c", datos: S.estres.flujo, ancho: 1.6, guiones: [6, 4] }] });
    const lugar = [S.lugar.direccion, S.lugar.distrito ? "distrito " + S.lugar.distrito : "", S.lugar.municipio].filter(Boolean).join(", ");
    const jur = ia ? `<h2>Jurado Shark Tank</h2>${ia.jurado.map((m) => `<div class="s-ag"><b>${escH(m.rol)}: ${escH(m.voto)}</b><ul>${m.argumentos.map((a) => `<li>${escH(a)}</li>`).join("")}</ul></div>`).join("")}<p><b>Veredicto:</b> ${escH(ia.veredicto)}</p><p class="s-sub">${escH(S.iaOrigen.replace(/<[^>]+>/g, ""))}</p>` : "";
    return `<h1>Ficha de Viabilidad · ${escH(c.nombre)}</h1><div class="s-sub">${escH(lugar || "")} (${S.lat.toFixed(5)}, ${S.lon.toFixed(5)}) · AI Flu Project · UAH · ${hoy}</div>
      <h2>Competencia real en ${RADIO} m (OpenStreetMap)</h2><div style="display:flex;gap:12px;align-items:flex-start;flex-wrap:wrap">${esquema(S.res, 300, true)}
      <div style="flex:1;min-width:220px"><p><b>Índice de Saturación Local: ${S.sat.nivel.toUpperCase()}</b> · ${c.usarTotal ? S.res.total + " comercios" : S.res.n + " " + c.plural} en ${RADIO} m.</p>
      <table><tr><th>Competidor</th><th class="n">Distancia</th></tr>${S.res.comp.slice(0, 10).map((x) => `<tr><td>${escH(x.nombre)}</td><td class="n">${x.d} m</td></tr>`).join("") || `<tr><td colspan="2">${c.usarTotal ? "Sin desglose de competidores directos" : "Sin competidores directos"}</td></tr>`}</table></div></div>
      <h2>Números</h2><div class="s-kp">
        <div><b>${c.suscripcion ? num(e.pmMesEntero) + " " + c.unidad : num(e.pmDiaEntero) + " clientes/día"}</b>Punto muerto</div>
        <div><b>${pct(e.margenSeg * 100)}</b>Margen de seguridad</div><div><b>${e.meses ? e.meses + " meses" : "> 24 meses"}</b>Recuperación de la inversión</div>
        <div><b>${eur(e.fijos)}</b>Costes fijos al mes</div><div><b>${eur(e.cuotaP)}</b>Cuota del préstamo (${pct(S.tipo ? S.tipo.valor : 3.8, 2)} BCE)</div><div><b>${eur(e.beneficioMes)}</b>Flujo de caja mensual (tras cuota)</div></div>
      <p><img src="${cv.toDataURL("image/png")}" alt="Posición neta (caja menos deuda) a 24 meses"></p>
      <table><tr><td>Inversión inicial</td><td class="n">${eur(+$("#n-inv").value)}</td><td>Alquiler</td><td class="n">${eur(e.alquiler)}/mes</td></tr>
      <tr><td>${c.suscripcion ? "Cuota mensual" : "Ticket medio"}</td><td class="n">${eur(+$("#n-tic").value, 2)}</td><td>Demanda estimada</td><td class="n">${num(+$("#n-cli").value)} ${c.suscripcion ? c.unidad : "clientes/día"}</td></tr>
      <tr><td>Shocks activos</td><td colspan="3">${Object.keys(S.shocks).filter((k) => S.shocks[k]).map((k) => $(`#n-shocks [data-shock="${k}"]`).textContent).join(", ") || "ninguno"}</td></tr></table>
      ${jur}<p class="s-av">Fuentes: © colaboradores de OpenStreetMap (Overpass API, ${S.ov.consultado.toLocaleDateString("es-ES")}, ${C.ROTULO[S.ov.estado]}); BCE, tipo de nuevos préstamos a empresas ≤ 1 M€ en España (${S.tipo ? C.periodoBonito(S.tipo.periodo) : "valor por defecto"})${S.lugar.madrid ? "; Ayuntamiento de Madrid e INE por distrito (proyecto 3)" : ""}. Demanda, costes y umbrales son estimaciones orientativas. Herramienta educativa: no es asesoramiento financiero.</p>`;
  }

  async function iniciar() {
    $("#n-cat").innerHTML = Object.entries(CATS).map(([k, c]) => `<option value="${k}">${c.emoji} ${c.nombre}</option>`).join("");
    C.deslizadores([["n-inv", "o-ninv", (v) => eur(v)], ["n-alq", "o-nalq", (v) => eur(v) + "/mes"], ["n-tic", "o-ntic", (v) => eur(v, v % 1 ? 2 : 0)],
      ["n-cli", "o-ncli", (v) => num(v)], ["n-cv", "o-ncv", (v) => v + " %"], ["n-per", "o-nper", (v) => eur(v)], ["n-sum", "o-nsum", (v) => eur(v)], ["n-fin", "o-nfin", (v) => v + " %"]], () => calcular(false));
    valoresPorDefecto();
    botones(false);                    // hasta tener datos de un punto
    $("#n-cat").addEventListener("change", () => { S.cat = $("#n-cat").value; invalidar("la categoría"); if (S.ov) calcular(true); else valoresPorDefecto(); });
    $("#n-shocks").addEventListener("click", (e) => { const b = e.target.closest("[data-shock]"); if (!b) return; b.classList.toggle("on"); S.shocks[b.dataset.shock] = b.classList.contains("on"); invalidar("los shocks"); calcular(false); });
    $("#n-jurado").onclick = pasarJurado;
    let retardoResize;
    root.addEventListener("resize", () => {
      clearTimeout(retardoResize);
      retardoResize = setTimeout(() => { if (dibujarFlujo) dibujarFlujo(); mapa?.invalidateSize(); }, 150);
    });
    $("#n-pdf").onclick = () => { if (!S.res || !S.eco || !S.ov) { $("#n-ia-modo").textContent = "Primero pincha un punto del mapa."; return; } C.imprimir("Ficha de Viabilidad · AI Flu Project", ficha()); };
    $("#n-alcala").onclick = () => (mapa ? mapa.setView(ALCALA, 16) : analizar(...ALCALA));
    $("#n-madrid").onclick = () => (mapa ? mapa.setView(MADRID, 15) : analizar(...MADRID));
    $("#n-buscar-f").addEventListener("submit", async (e) => {
      e.preventDefault();
      const q = $("#n-buscar").value.trim(); if (q.length < 3) return;
      $("#n-sugerencias").innerHTML = `<span class="small mut">Buscando…</span>`;
      try {
        const r = await C.pedir(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=json&limit=5&countrycodes=es&viewbox=-3.95,40.65,-3.25,40.30&bounded=0&accept-language=es`, { timeout: 7000 });
        $("#n-sugerencias").innerHTML = r.map((x, i) => `<button data-i="${i}">${escH(x.display_name.split(",").slice(0, 3).join(","))}</button>`).join("") || `<span class="small mut">Sin resultados.</span>`;
        $$("#n-sugerencias button").forEach((b) => (b.onclick = () => { const x = r[+b.dataset.i]; $("#n-sugerencias").innerHTML = ""; analizar(+x.lat, +x.lon, { centrar: true }); }));
      } catch (err) { $("#n-sugerencias").innerHTML = `<span class="small mut">El buscador no responde: pincha directamente en el mapa.</span>`; }
    });
    C.cargar("assets/p3_vivienda/distritos.js").then(() => { DIST = root.DIST; ANILLOS = DIST ? anillosDistritos(DIST) : null; }).catch(() => {});
    C.macro(["empresas"]).then((m) => { S.tipo = m.empresas; if (S.ov) { invalidar("el tipo del BCE (acaba de llegar)"); calcular(false); } });
    // puntos rápidos (funcionan en vivo y, sin conexión, con la referencia offline)
    const puntos = [["Pza. Cervantes (Alcalá)", 40.4828, -3.3644], ["C/ Libreros (Alcalá)", 40.4836, -3.3666], ["Puerta del Sol", 40.4169, -3.7039], ["Argüelles", 40.4287, -3.7148], ["Lavapiés", 40.4088, -3.7011]];
    const pres = $("#n-presets"); pres.hidden = false;
    pres.innerHTML = puntos.map(([n, la, lo]) => `<button data-la="${la}" data-lo="${lo}">📍 ${escH(n)}</button>`).join("");
    pres.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) analizar(+b.dataset.la, +b.dataset.lo, { centrar: true }); });
    try { await cargarLeaflet(); crearMapa(); }
    catch (e) { $("#n-mapa").innerHTML = `<p class="note" style="margin:12px">🗺️ Sin mapa (no se pudo cargar Leaflet: ${escH(e.message)}). Usa los puntos rápidos de abajo.</p>`; }
    if (C.OPC.demo) analizar(puntos[0][1], puntos[0][2], { centrar: true });
  }
  C.negocio = iniciar;
  Object.assign(C, { NEGOCIO: API });
})(typeof window !== "undefined" ? window : globalThis);
