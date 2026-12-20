/* AI Flu Project · Experiencia 1 · «Tu futuro en 10 años» (#futuro)
   Monte Carlo real (1.000 trayectorias × 120 meses) con números aleatorios comunes para comparar con/sin máster,
   macro en vivo (BCE/Eurostat), comité de 3 agentes IA (servidor del stand o veredicto determinista) y Hoja de Ruta imprimible. */
(function (root) {
  "use strict";
  const NODE = typeof module !== "undefined" && module.exports;
  const C = NODE ? require("./core.js") : root.STAND;
  const { mulberry32, normal, cuota, cuantil, clamp, num, eur, pct } = C;

  /* Valores de partida ORIENTATIVOS (editables por el alumno): sueldo neto del primer empleo, crecimiento real anual,
     riesgo anual de perder el empleo y prima salarial del máster. */
  const RAMAS = {
    ade: { nombre: "ADE / Economía", sueldo: 1450, crec: 0.030, paro: 0.06, prima: 0.10 },
    ing: { nombre: "Ingeniería / Informática", sueldo: 1700, crec: 0.035, paro: 0.04, prima: 0.08 },
    der: { nombre: "Derecho", sueldo: 1350, crec: 0.030, paro: 0.06, prima: 0.15, nota: "El máster de acceso a la abogacía es habilitante." },
    med: { nombre: "Medicina / Salud", sueldo: 1800, crec: 0.025, paro: 0.02, prima: 0.05, nota: "En Medicina el primer sueldo es el de residente (MIR) con guardias." },
    edu: { nombre: "Educación / Humanidades", sueldo: 1250, crec: 0.020, paro: 0.08, prima: 0.12, nota: "Para dar clase en Secundaria el máster de profesorado es obligatorio." },
    otro: { nombre: "Otra rama (edita tu sueldo)", sueldo: 1300, crec: 0.025, paro: 0.07, prima: 0.08 },
  };
  const ZONAS = {
    alcala: { nombre: "Alcalá de Henares", hab: 420, solo: 850, m2: 2600, fm2: "orientativo (Alcalá)", falq: "habitación y piso según el rango 800–1.000 €/mes del cuaderno del curso" },
    centro: { nombre: "Madrid centro", hab: 650, solo: 1350, m2: 5414.5, fm2: "Ayto. de Madrid · distrito Centro (proyecto 3)", falq: "orientativo" },
    periferia: { nombre: "Madrid periferia", hab: 480, solo: 950, m2: 2333, fm2: "Ayto. de Madrid · mediana de 6 distritos del sur y este (proyecto 3)", falq: "orientativo" },
    familia: { nombre: "Casa familiar", hab: 420, solo: 850, m2: 2600, familia: true, aporte: 150, fm2: "Alcalá (orientativo) al emanciparte", falq: "aportas 150 €/mes en casa; al emanciparte, precios de Alcalá" },
  };
  const PERFILES = { cuenta: { nombre: "Cuenta bancaria", mu: null, sigma: 0.004 }, mixto: { nombre: "Mixto 50/50", mu: 0.045, sigma: 0.08 }, indexado: { nombre: "Fondo indexado global", mu: 0.07, sigma: 0.15 } };
  const VIVIENDA = { compartido: "Alquiler compartido", solo: "Alquiler solo", compra: "Compra con hipoteca" };
  const CISNES = { tipos: "+2 % tipos/Euríbor", paro: "6 meses de paro en el año 3", inflacion: "Inflación +5 %" };
  const GASTO_VIDA = 550, M2 = 70, ANIO0 = 2026, ENTRADA = 0.30;

  /* ======================= Monte Carlo (función pura) ======================= */
  function simular(p, m, { N = 1000, semilla = 2026, anios = 10 } = {}) {
    const MESES = anios * 12, z = p.zona, ra = p.rama, perf = PERFILES[p.inversion] || PERFILES.mixto;
    const pi0 = (m.inflacion ?? 3) / 100, hip = ((m.hipotecas ?? 3) + (p.cisnes.tipos ? 2 : 0)) / 100;
    const muCuenta = Math.max(0, ((m.deposito ?? 2.5) - 0.75) / 100) + (p.cisnes.tipos ? 0.01 : 0);
    const mu = perf.mu == null ? muCuenta : perf.mu, sg = perf.sigma, mm = mu / 12 - (sg * sg) / 24, sm = sg / Math.sqrt(12);
    const hpi0 = clamp((m.vivienda_precio ?? 6) / 100, -0.05, 0.12);
    const W = Array.from({ length: anios + 1 }, () => new Float64Array(N));
    const I = Array.from({ length: anios + 1 }, () => new Float64Array(N));   // ingresos acumulados (€ de hoy)
    const riesgoParo = ra.paro * (p.master ? 0.75 : 1);                        // el máster reduce el riesgo de paro
    const mesEntrada = [], mesCompra = [], mesEman = [], esfuerzos = [];
    // Esfuerzo de vivienda en el régimen ELEGIDO (alquiler compartido/solo o hipoteca), no en casa familiar
    const regimen = p.vivienda === "compra" ? "propietario" : "alquiler";
    let compraron = 0, emancipados = 0, alcanzaron = 0;
    for (let i = 0; i < N; i++) {
      const rnd = mulberry32(semilla * 7919 + i * 104729 + 17);   // generador propio por trayectoria (números comunes)
      let P = 1, S = p.sueldo, L = 0, inflAnual = pi0, hpiAnual = 0.03, precio = z.m2 * M2;
      let estado = z.familia ? "familia" : "alquiler";
      let R = z.familia ? z.aporte : p.vivienda === "solo" ? z.solo : z.hab, Rhab = z.hab, Rsolo = z.solo;
      let B = 0, pago = 0, Vh = 0, parado = 0, trabajados = 0, eMes = -1, cMes = -1, emMes = -1, esf = null, fP = 1, fH = 1, ingresos = 0, ultimoSueldo = 0;
      if (p.master) L -= p.costeMaster;
      W[0][i] = L;
      for (let t = 0; t < MESES; t++) {
        const y = Math.floor(t / 12);
        if (t % 12 === 0) {                                     // shocks anuales (siempre se sortean: alineación)
          const zI = normal(rnd), zS = normal(rnd), zH = normal(rnd);
          const prevInfl = inflAnual;
          inflAnual = Math.max(-0.01, 0.02 + (pi0 - 0.02) * Math.pow(0.55, y) + 0.008 * zI + (p.cisnes.inflacion && y <= 1 ? 0.05 : 0));
          hpiAnual = clamp(0.03 + (hpi0 - 0.03) * Math.pow(0.5, y) + 0.04 * zH - (p.cisnes.tipos && y <= 1 ? 0.03 : 0), -0.15, 0.2);
          fP = Math.pow(1 + inflAnual, 1 / 12); fH = Math.pow(1 + hpiAnual, 1 / 12);
          if (y > 0) {
            const indexa = p.cisnes.inflacion && y <= 2 ? 0.5 : 0.8;
            S *= 1 + indexa * prevInfl + clamp(ra.crec + 0.015 * zS, -0.05, 0.15);
            R *= 1 + prevInfl + 0.01; Rhab *= 1 + prevInfl + 0.01; Rsolo *= 1 + prevInfl + 0.01;
          }
        }
        const zR = normal(rnd), uP = rnd(), uD = rnd();          // 3 sorteos fijos por mes
        P *= fP;
        precio *= fH;
        if (Vh) Vh *= fH;
        // --- ingresos
        const estudiando = p.master && t < 12;
        const sueldo = S * (p.master && t >= 12 ? 1 + ra.prima : 1);
        let Y = 0, trabajando = false;
        if (!estudiando) {
          const forzado = p.cisnes.paro && t >= 24 && t < 30;
          if (parado === 0 && !forzado && uP < riesgoParo / 12) parado = 3 + Math.floor(uD * 7);
          if (forzado || parado > 0) {
            Y = trabajados >= 12 ? Math.min(0.7 * sueldo, 1350 * P) : 480 * P;
            if (parado > 0 && !forzado) parado--;
          } else { Y = sueldo; trabajados++; trabajando = true; }
        }
        ingresos += Y / P - (p.master && t === 0 ? p.costeMaster : 0);
        // --- vivienda
        const vida = GASTO_VIDA * P;
        let H = estado === "familia" ? z.aporte * P : estado === "propietario" ? pago + 90 * P : R;
        // primer mes trabajado ya en el régimen elegido (al emanciparse o al hipotecarse); sin sueldo no hay cociente
        if (esf == null && trabajando && Y > 0 && estado === regimen) esf = H / Y;
        if (trabajando && Y > 0) ultimoSueldo = Y;
        // --- ahorro
        const disponible = Y - H - vida, objetivo = (p.ahorroPct / 100) * Y;
        L += disponible >= objetivo ? objetivo : disponible;
        L = L > 0 ? L * Math.exp(mm + sm * zR) : L * (1 + 0.07 / 12);
        if (estado === "propietario") B = Math.max(0, B * (1 + hip / 12) - pago);
        // --- hitos
        const entrada = ENTRADA * precio;
        if (eMes < 0 && L >= entrada) { eMes = t + 1; alcanzaron++; }
        if (p.vivienda === "compra" && estado !== "propietario" && L >= entrada && Y > 0 && !estudiando) {
          L -= entrada; B = 0.8 * precio; pago = cuota(B, hip, 360); Vh = precio; estado = "propietario"; cMes = t + 1; compraron++;
          if (emMes < 0 && z.familia) { emMes = t + 1; emancipados++; }
        }
        if (estado === "familia" && p.vivienda !== "compra") {
          const objetivoR = p.vivienda === "solo" ? Rsolo : Rhab;
          if (Y > 0 && !estudiando && L >= 3 * (objetivoR + vida)) { estado = "alquiler"; R = objetivoR; emMes = t + 1; emancipados++; }
        }
        if ((t + 1) % 12 === 0) { W[(t + 1) / 12][i] = (L + (estado === "propietario" ? Vh - B : 0)) / P; I[(t + 1) / 12][i] = ingresos; }
      }
      if (eMes > 0) mesEntrada.push(eMes);
      if (cMes > 0) mesCompra.push(cMes);
      if (emMes > 0) mesEman.push(emMes);
      // Si en 10 años no llega al régimen elegido: lo que le costaría darlo con su último sueldo (cuota o alquiler de 2036)
      if (esf == null && ultimoSueldo > 0) {
        const Hobj = regimen === "propietario" ? cuota(0.8 * precio, hip, 360) + 90 * P : p.vivienda === "solo" ? Rsolo : Rhab;
        esf = Hobj / ultimoSueldo;
      }
      if (esf != null && isFinite(esf)) esfuerzos.push(esf);
    }
    const ord = W.map((a) => Array.from(a).sort((x, y) => x - y));
    const q = (pp) => ord.map((a) => cuantil(a, pp));
    const med = (a) => (a.length ? cuantil([...a].sort((x, y) => x - y), 0.5) : null);
    const ingresosP50 = I.map((a) => cuantil(Array.from(a).sort((x, y) => x - y), 0.5));
    return {
      N, anios, p10: q(0.1), p50: q(0.5), p90: q(0.9), ingresosP50,
      probNegativo: (100 * ord[anios].filter((v) => v < 0).length) / N,
      precioObjetivo: z.m2 * M2, entradaInicial: ENTRADA * z.m2 * M2,
      entrada: { prob: (100 * alcanzaron) / N, mes: med(mesEntrada) },
      compra: { prob: (100 * compraron) / N, mes: med(mesCompra) },
      emancipacion: { prob: (100 * emancipados) / N, mes: med(mesEman) },
      esfuerzo: med(esfuerzos),                  // null si en ninguna trayectoria hay sueldo
    };
  }
  const anioDeMes = (mes) => (mes == null ? null : ANIO0 + Math.ceil(mes / 12));
  const esfuerzoPct = (r) => r.esfuerzo == null ? null : Math.round(r.esfuerzo * 100);
  const probTexto = (prob) => pct(prob, Number.isInteger(prob) ? 0 : 1);
  function textoCompra(compra) {
    const condicion = compra.prob > 0 && Math.round(compra.prob) === 0 ? ". Fecha mediana solo en esos pocos casos de compra" : "";
    return `Compra de vivienda · ${probTexto(compra.prob)} de escenarios${condicion}`;
  }
  function analizar(p, m, opciones = {}) {
    const res = simular(p, m, opciones);
    const alt = simular({ ...p, master: !p.master }, m, opciones);
    const con = p.master ? res : alt, sin = p.master ? alt : res;
    let be = null, beIng = null;
    for (let y = 1; y <= res.anios; y++) if (con.p50[y] >= sin.p50[y]) { be = ANIO0 + y; break; }
    for (let y = 1; y <= res.anios; y++) if (con.ingresosP50[y] >= sin.ingresosP50[y]) { beIng = ANIO0 + y; break; }
    return { res, alt, master: { con: con.p50, sin: sin.p50, dif: con.p50.at(-1) - sin.p50.at(-1), breakEven: be,
      ingCon: con.ingresosP50.at(-1), ingSin: sin.ingresosP50.at(-1), breakEvenIngresos: beIng } };
  }
  /* Efecto de cada cisne negro no activado sobre el P50 a 10 años (300 trayectorias, mismas semillas) */
  function sensibilidades(p, m, opciones = {}) {
    const base = simular(p, m, { ...opciones, N: 300 }).p50.at(-1), sens = {};
    Object.keys(CISNES).forEach((k) => {
      if (!p.cisnes[k]) sens[k] = simular({ ...p, cisnes: { ...p.cisnes, [k]: true } }, m, { ...opciones, N: 300 }).p50.at(-1) - base;
    });
    return sens;
  }

  /* ======================= Comité determinista (respaldo sin IA) ======================= */
  function comite(p, a, m) {
    const r = a.res, P50 = r.p50.at(-1), P10 = r.p10.at(-1), P90 = r.p90.at(-1), esf = esfuerzoPct(r);
    const aE = anioDeMes(r.entrada.mes), edadE = r.entrada.mes ? p.edad + Math.ceil(r.entrada.mes / 12) : null;
    const deficit = P90 < 0 || (P50 < 0 && p.sueldo === 0);
    const ajuste = "Genera ingresos o reduce gastos para evitar acabar con patrimonio negativo.";
    const econ = {
      rol: "Economista Realista",
      titular: P50 > 40000 ? "Plan sólido si mantienes el ritmo" : P50 > 10000 ? "Plan viable, pero ajustado" : "Plan frágil: el colchón no llega",
      argumentos: [
        `En el escenario central (P50) llegas a 2036 con ${eur(P50)} de patrimonio en euros de hoy; en el pesimista (P10), ${eur(P10)}.`,
        esf == null ? "Sin sueldo no se puede medir el esfuerzo de vivienda: cualquier alquiler saldría de tus ahorros o de tu familia."
          : `${p.vivienda === "compra" ? "La hipoteca" : "El alquiler"} se lleva el ${num(esf, 0)} % de tu sueldo neto${esf > 35 ? ", por encima del 30–35 % que se considera prudente" : esf < 30 ? ", muy por debajo del 30 % prudente" : ", dentro del 30–35 % prudente"}.`,
        `Con la inflación española en el ${pct(m.inflacion, 1)} (Eurostat), lo que no sube tu sueldo lo pierde tu poder de compra.`,
      ],
      recomendacion: deficit ? ajuste : esf != null && esf > 35 ? "Reduce el gasto en vivienda (compartir o zona más barata): es lo que más acelera tu plan."
        : p.ahorroPct < 10 ? "Sube tu ahorro al 15 % del sueldo: es la palanca que más mueve tu patrimonio." : "Mantén el plan y revísalo cada año con tu sueldo real.",
    };
    const dif = a.master.dif, be = a.master.breakEven;
    const estr = {
      rol: "Estratega de Carrera e Inversión",
      titular: p.master ? (dif >= 0 ? "El máster se paga solo" : "El máster aún no compensa en 10 años") : (dif > 0 ? "Un máster te haría ganar más" : "Sin máster vas bien"),
      argumentos: [
        `Con máster (${eur(p.costeMaster)} y un año sin sueldo) tu patrimonio P50 a 10 años cambia ${dif >= 0 ? "+" : ""}${eur(dif)}; en ingresos acumulados, ${eur(a.master.ingCon - a.master.ingSin)}${a.master.breakEvenIngresos ? ` (los recuperas en ${a.master.breakEvenIngresos})` : " (no se recuperan antes de 2036)"}.`,
        `Ahorrando en «${PERFILES[p.inversion].nombre}», tu rango P10–P90 a 10 años va de ${eur(P10)} a ${eur(P90)}.`,
        !aE ? `En ninguno de tus 1.000 futuros reúnes la entrada de un piso (20 % + 10 % de gastos ≈ ${eur(r.entradaInicial)} hoy) antes de 2036.`
          : r.entrada.prob >= 50 ? `Reúnes la entrada de un piso (20 % + 10 % de gastos ≈ ${eur(r.entradaInicial)} hoy) en el ${probTexto(r.entrada.prob)} de tus futuros; la mitad de ellos, hacia ${aE} (con ${edadE} años).`
            : `Solo en el ${probTexto(r.entrada.prob)} de tus futuros reúnes la entrada (≈ ${eur(r.entradaInicial)} hoy) antes de 2036; en esos casos, hacia ${aE} (con ${edadE} años).`,
      ],
      recomendacion: p.inversion === "cuenta" && P50 > 5000 ? "Para un horizonte de 10 años, valora diversificar parte del ahorro en un fondo indexado de bajo coste."
        : p.master && dif < 0 ? "Busca un máster público o con becas: reduce el coste y adelanta el punto de equilibrio." : "Invierte en ti: idiomas y prácticas suben tu sueldo de entrada.",
    };
    const peor = Object.entries(a.sens || sensibilidades(p, m)).sort((x, y) => x[1] - y[1])[0];
    const emEdad = r.emancipacion.mes ? p.edad + Math.ceil(r.emancipacion.mes / 12) : null, media = m.emancipacion ?? 30.2;
    const dia = {
      rol: "Abogado del Diablo",
      titular: P90 < 0 ? `En la gran mayoría de las trayectorias (${probTexto(r.probNegativo)}) acabas con patrimonio negativo`
        : deficit ? `Sin ingresos, acabas con patrimonio negativo en el ${probTexto(r.probNegativo)} de las trayectorias`
        : r.probNegativo > 0 ? `El ${probTexto(r.probNegativo)} de las trayectorias acaba con patrimonio negativo`
          : r.entrada.prob < 50 ? "La entrada del piso es el gran obstáculo" : "Demasiado optimista ante un cisne negro",
      argumentos: [
        peor ? `Si llega el cisne «${CISNES[peor[0]]}», tu patrimonio central a 10 años varía ${peor[1] >= 0 ? "+" : ""}${eur(peor[1])}.` : "Ya has activado los tres cisnes negros: este es tu escenario de estrés.",
        p.zona.familia ? (emEdad ? `Te emanciparías hacia los ${emEdad} años; la media en España es de ${num(media, 1)} (Eurostat).` : `En 10 años no reúnes lo necesario para emanciparte (media española: ${num(media, 1)} años).`)
          : r.entrada.prob >= 90 ? `Reúnes la entrada antes de 2036 en el ${probTexto(r.entrada.prob)} de tus futuros.`
          : `Solo el ${probTexto(r.entrada.prob)} de tus futuros reúne la entrada antes de 2036: el resto sigue de alquiler.`,
        `Tu escenario pesimista (P10) es ${eur(P10)}: es el que debes poder soportar, no el central.`,
      ],
      recomendacion: deficit ? ajuste : `Antes de comprometerte con una hipoteca, ten un colchón de 6 meses de gastos (≈ ${eur(6 * (GASTO_VIDA + (p.vivienda === "solo" ? p.zona.solo : p.zona.hab)))}).`,
    };
    const consenso = deficit ? ajuste : P10 >= 0 && esf != null && esf <= 35 ? "Plan razonable: mantén el ahorro, vigila el gasto en vivienda y prepara un colchón para los cisnes negros."
      : "Plan arriesgado: baja el peso de la vivienda y construye un colchón antes de dar el siguiente paso.";
    return { agentes: [econ, estr, dia], consenso };
  }

  /* Cuerpo de POST /api/futuro (función pura). Ambos P50 van siempre con nombre inequívoco: con y sin máster. */
  function resumenIA(P, A, m, estadoMacro = "") {
    const r = A.res;
    return {
      perfil: { edad: P.edad, rama: P.rama.nombre, zona: P.zona.nombre, vivienda: VIVIENDA[P.vivienda], master: P.master, coste_master: P.costeMaster,
        ahorro_pct: P.ahorroPct, inversion: PERFILES[P.inversion].nombre, salario_neto: P.sueldo, cisnes: Object.keys(CISNES).filter((k) => P.cisnes[k]).map((k) => CISNES[k]) },
      resultados: { p10: Math.round(r.p10.at(-1)), p50: Math.round(r.p50.at(-1)), p90: Math.round(r.p90.at(-1)),
        p50_sin_master: Math.round(A.master.sin.at(-1)), p50_con_master: Math.round(A.master.con.at(-1)),
        anio_entrada: anioDeMes(r.entrada.mes), edad_entrada: r.entrada.mes ? P.edad + Math.ceil(r.entrada.mes / 12) : null, prob_entrada: r.entrada.prob,
        esfuerzo_vivienda_pct: esfuerzoPct(r),
        edad_emancipacion: P.zona.familia && r.emancipacion.mes ? P.edad + Math.ceil(r.emancipacion.mes / 12) : (P.zona.familia ? null : P.edad),
        break_even_master: A.master.breakEven, precio_objetivo: Math.round(r.precioObjetivo) },
      macro: { euribor: m.euribor, tipo_hipotecario: m.hipotecas, inflacion: m.inflacion, edad_media_emancipacion_es: m.emancipacion, estado: estadoMacro },
    };
  }
  /* Sueldo del campo: vacío = el de la rama; 0 es un valor válido (sin ingresos), no «vacío» */
  function sueldoDe(raw, ramaId) {
    const txt = String(raw == null ? "" : raw).trim(), n = Number(txt);
    return txt === "" || !Number.isFinite(n) ? RAMAS[ramaId].sueldo : clamp(n, 0, 10000);
  }

  const API = { RAMAS, ZONAS, PERFILES, VIVIENDA, CISNES, simular, analizar, sensibilidades, comite, anioDeMes, resumenIA, sueldoDe, textoCompra };
  if (NODE) { module.exports = API; return; }

  /* ======================= Interfaz ======================= */
  const $ = C.$, $$ = C.$$;
  let M = null, A = null, IA = null, estadoIA = "", P = null, retardo = null, retardoResize = null, cursorIdx = null;
  let nAuditoria = 0, auditando = false, motivoPendiente = "";   // revisión de la auditoría en curso (carreras)

  function leer() {
    const ramaId = $("#f-rama").value, zonaId = $("#f-zona").value;
    const cisnes = Object.fromEntries(Object.keys(CISNES).map((k) => [k, $(`#f-cisnes [data-cisne="${k}"]`).classList.contains("on")]));
    return {
      edad: clamp(+$("#f-edad").value || 21, 16, 40), ramaId, zonaId, rama: RAMAS[ramaId], zona: ZONAS[zonaId],
      sueldo: sueldoDe($("#f-sueldo").value, ramaId),
      vivienda: ($("#f-viv button.on") || {}).dataset?.v || "compartido",
      master: ($("#f-master button.on") || {}).dataset?.v === "si", costeMaster: +$("#f-coste").value,
      ahorroPct: +$("#f-ahorro").value, inversion: ($("#f-inv button.on") || {}).dataset?.v || "mixto", cisnes,
    };
  }
  function macroValores() { return Object.fromEntries(Object.entries(M || {}).map(([k, v]) => [k, v.valor])); }

  function dibujar(cursor = null) {
    if (!A) return { n: 11 };
    const r = A.res, et = r.p50.map((_, i) => String(ANIO0 + i));
    const alt = P.master ? A.master.sin : A.master.con;
    return C.lineas($("#f-fan"), {
      etiquetas: et, cero: true, yfmt: (v) => num(v / 1000) + "k", tfmt: (v) => eur(v), cursor,
      bandas: [{ lo: r.p10, hi: r.p90, color: "rgba(56,225,255,.20)" }],
      series: [
        { nombre: "P90", color: "#3ddc97", datos: r.p90, ancho: 1.4 },
        { nombre: "P50", color: "#ffd23f", datos: r.p50, ancho: 3.4 },
        { nombre: "P10", color: "#ff5d73", datos: r.p10, ancho: 1.4 },
        { nombre: P.master ? "P50 sin máster" : "P50 con máster", color: "#a78bfa", datos: alt, ancho: 2, guiones: [6, 5] },
      ],
    });
  }
  /* El comité visible (o el que está deliberando) deja de valer en cuanto cambia el plan o llegan datos macro */
  function invalidarComite(motivo) {
    if (!IA && !auditando) return;
    IA = null; estadoIA = ""; auditando = false;
    $("#f-agentes").innerHTML = "";
    $("#f-auditar").disabled = false;
    $("#f-ia-modo").textContent = motivo === "macro" ? "Han llegado datos nuevos del BCE/Eurostat: vuelve a pulsar «Auditar mi plan»."
      : "Has cambiado el plan: vuelve a pulsar «Auditar mi plan».";
  }
  function pintar(motivo = "plan") {
    P = leer();
    A = analizar(P, macroValores());
    const r = A.res, aE = anioDeMes(r.entrada.mes), esf = esfuerzoPct(r);
    dibujar(cursorIdx);
    const em = r.emancipacion.mes ? P.edad + Math.ceil(r.emancipacion.mes / 12) : null;
    const emMedia = (M && M.emancipacion && M.emancipacion.valor) || 30.2;
    const kp = [
      [eur(r.p50.at(-1)), "Patrimonio P50 en 2036 (€ de hoy)"],
      [`${num(r.p10.at(-1) / 1000, 0)}k – ${num(r.p90.at(-1) / 1000, 0)}k €`, "Rango P10 – P90 en 2036"],
      [aE ? `${aE} (${P.edad + Math.ceil(r.entrada.mes / 12)} años)` : "Después de 2036", `Entrada del piso (20 % + 10 %) · la reúne el ${probTexto(r.entrada.prob)} de escenarios`],
      esf == null ? ["—", "Esfuerzo de vivienda: sin sueldo no se puede calcular"]
        : [`<span class="pill ${esf <= 30 ? "ok" : esf <= 35 ? "mid" : "bad"}">${num(esf, 0)} %</span>`,
          `Esfuerzo de vivienda (${P.vivienda === "compra" ? "hipoteca" : "alquiler " + (P.vivienda === "solo" ? "solo" : "compartido")}, % del sueldo neto)`],
    ];
    if (P.zona.familia) kp.push([em ? `${em} años` : "No en 10 años", `Edad de emancipación (España: ${num(emMedia, 1)})`]);
    if (P.vivienda === "compra") kp.push([r.compra.mes ? String(anioDeMes(r.compra.mes)) : "No en 10 años", textoCompra(r.compra)]);
    $("#f-kpis").innerHTML = kp.map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join("");
    const con = A.master.con.at(-1), sin = A.master.sin.at(-1), mx = Math.max(Math.abs(con), Math.abs(sin), 1);
    $("#f-master-cmp").innerHTML = `<div class="s-comparativa"><b>🎓 Con o sin máster (P50 en 2036)</b>
      <div class="s-barra2"><span>Con máster</span><i style="width:${Math.max(3, (100 * Math.abs(con)) / mx)}%;background:#a78bfa"></i><span>${eur(con)}</span></div>
      <div class="s-barra2"><span>Sin máster</span><i style="width:${Math.max(3, (100 * Math.abs(sin)) / mx)}%;background:#38e1ff"></i><span>${eur(sin)}</span></div>
      <span class="small mut">Ingresos acumulados 2026–2036: ${eur(A.master.ingCon)} con máster vs ${eur(A.master.ingSin)} sin él. ${A.master.breakEven ? `En patrimonio, el máster (${eur(P.costeMaster)}) se recupera en ${A.master.breakEven}.` : A.master.breakEvenIngresos ? `En ingresos se recupera en ${A.master.breakEvenIngresos}; en patrimonio, después de 2036 (la subida de sueldo se ahorra solo en tu ${P.ahorroPct} %).` : "Con estos datos el máster no se recupera antes de 2036: su retorno llega a lo largo de toda la carrera."} Supuestos: prima salarial +${num(P.rama.prima * 100, 0)} % y un 25 % menos de riesgo de paro.</span></div>`;
    $("#f-fan-nota").textContent = `Patrimonio neto en euros de hoy · ${r.N === 1000 ? "1.000" : num(r.N)} trayectorias × 120 meses · toca el gráfico para ver cada año. Vivienda objetivo: ${M2} m² a ${eur(P.zona.m2)}/m² (${P.zona.fm2}).`;
    invalidarComite(motivo);      // A ha cambiado: cualquier comité anterior es de otro plan
  }
  /* Se usa también como manejador de eventos (recibe Event, valores de botones…): solo «macro» es especial.
     El aviso dice «macro» solo si en este lote no hubo también un cambio del alumno. */
  const programar = (motivo) => {
    const m = motivo === "macro" ? "macro" : "plan";
    if (m === "plan" || !motivoPendiente) motivoPendiente = m;
    clearTimeout(retardo);
    retardo = setTimeout(() => { const m = motivoPendiente; motivoPendiente = ""; pintar(m || "plan"); }, 60);
  };

  function cuerpoIA() {
    return resumenIA(P, A, macroValores(), C.estadoGlobal(Object.values(M).map((x) => x.estado)));
  }
  async function auditar() {
    const btn = $("#f-auditar"); btn.disabled = true;
    const fijo = { p: P, a: A }, yo = ++nAuditoria;
    const vigente = () => fijo.a === A && yo === nAuditoria;     // mismo plan y ninguna auditoría posterior
    try {
      const det = comite(P, A, macroValores()), cuerpo = cuerpoIA();
      IA = null; estadoIA = ""; auditando = true;
      $("#f-ia-modo").textContent = "";
      $("#f-agentes").innerHTML = `<p class="s-pensando">🤖 El comité está debatiendo tu plan…</p>`;
      const r = await C.iaPost("/api/futuro", cuerpo, {
        alTardar: (j) => {
          if (!j || !vigente()) return;
          IA = j.resultado; estadoIA = C.origenIA(j) + " · llegó después del veredicto rápido";
          C.tarjetasAgentes($("#f-agentes"), j.resultado.agentes, { consenso: j.resultado.consenso, origen: estadoIA });
        },
      });
      if (!vigente()) return;           // el plan cambió mientras se esperaba: no se pinta nada (tampoco el determinista)
      auditando = false;
      if (r.modo === "ia") { IA = r.j.resultado; estadoIA = C.origenIA(r.j); }
      else { IA = det; estadoIA = C.RESPALDO[r.modo] || C.RESPALDO.error; }
      C.tarjetasAgentes($("#f-agentes"), IA.agentes, { consenso: IA.consenso, origen: estadoIA });
    } finally {
      if (yo === nAuditoria) { auditando = false; btn.disabled = false; }
    }
  }

  function hojaDeRuta() {
    const r = A.res, m = M, hoy = new Date().toLocaleDateString("es-ES");
    const cv = document.createElement("canvas");
    const alt = P.master ? A.master.sin : A.master.con;
    C.lineas(cv, { ancho: 760, alto: 300, claro: true, etiquetas: r.p50.map((_, i) => String(ANIO0 + i)), cero: true, yfmt: (v) => num(v / 1000) + "k",
      bandas: [{ lo: r.p10, hi: r.p90, color: "rgba(0,120,200,.15)" }],
      series: [{ nombre: "P90", color: "#1a8f5a", datos: r.p90, ancho: 1.4 }, { nombre: "P50", color: "#c78a00", datos: r.p50, ancho: 3 },
        { nombre: "P10", color: "#c0283c", datos: r.p10, ancho: 1.4 }, { nombre: P.master ? "P50 sin máster" : "P50 con máster", color: "#6b46c1", datos: alt, ancho: 1.8, guiones: [6, 5] }] });
    const img = cv.toDataURL("image/png");
    const hitos = {};
    const marca = (mes, txt) => { if (mes) { const y = Math.ceil(mes / 12); (hitos[y] ||= []).push(txt); } };
    if (P.master) (hitos[1] ||= []).push("Fin del máster");
    if (P.cisnes.paro) (hitos[3] ||= []).push("Cisne negro: 6 meses de paro");
    marca(r.entrada.mes, "Reúnes la entrada del piso (mediana)");
    if (P.vivienda === "compra") marca(r.compra.mes, `Compra de vivienda (mediana solo entre quienes compran, el ${probTexto(r.compra.prob)} de los escenarios)`);
    if (P.zona.familia) marca(r.emancipacion.mes, "Te emancipas (mediana)");
    const filas = r.p50.map((v, y) => `<tr><td>${ANIO0 + y}</td><td class="n">${P.edad + y}</td><td class="n">${eur(r.p10[y])}</td><td class="n"><b>${eur(v)}</b></td><td class="n">${eur(r.p90[y])}</td><td>${(hitos[y] || []).join(" · ")}</td></tr>`).join("");
    const kp = [[eur(r.p50.at(-1)), "Patrimonio central (P50) en 2036"], [`${eur(r.p10.at(-1))} – ${eur(r.p90.at(-1))}`, "Rango P10 – P90"],
      [anioDeMes(r.entrada.mes) || "Después de 2036", `Entrada del piso (${probTexto(r.entrada.prob)} la logra)`], [r.esfuerzo == null ? "—" : pct(esfuerzoPct(r), 0), "Esfuerzo de vivienda (régimen elegido)"],
      [eur(A.master.dif), "Efecto del máster a 10 años"], [A.master.breakEven || "—", "Año en que el máster se recupera"]];
    const ag = IA ? `<h2>Comité de 3 agentes</h2>${IA.agentes.map((a) => `<div class="s-ag"><b>${C.escH(a.rol)}</b>${a.titular ? ` — ${C.escH(a.titular)}` : ""}<ul>${a.argumentos.map((x) => `<li>${C.escH(x)}</li>`).join("")}</ul>${a.recomendacion ? `<i>${C.escH(a.recomendacion)}</i>` : ""}</div>`).join("")}<p><b>Veredicto:</b> ${C.escH(IA.consenso || "")}</p><p class="s-sub">${estadoIA.replace(/<[^>]+>/g, "")}</p>` : "";
    const fuentes = Object.values(m).map((x) => `<tr><td>${C.escH(x.nombre)}</td><td class="n">${num(x.valor, 2)}</td><td>${C.escH(x.periodo || "")}</td><td>${C.escH(x.fuente)}</td><td>${C.ROTULO[x.estado]}${x.fecha ? " " + x.fecha : ""}</td></tr>`).join("");
    const cuerpo = `<h1>Mi Hoja de Ruta 2026–2036</h1><div class="s-sub">AI Flu Project · Análisis Económico con IA · Universidad de Alcalá · ${hoy}</div>
      <h2>Mi plan</h2><table><tr><td>Edad</td><td>${P.edad} años</td><td>Rama</td><td>${C.escH(P.rama.nombre)}</td></tr>
      <tr><td>Sueldo neto inicial</td><td>${eur(P.sueldo)}/mes</td><td>Dónde vivo</td><td>${C.escH(P.zona.nombre)}</td></tr>
      <tr><td>Vivienda</td><td>${VIVIENDA[P.vivienda]}</td><td>Máster</td><td>${P.master ? "Sí (" + eur(P.costeMaster) + ")" : "No"}</td></tr>
      <tr><td>Ahorro</td><td>${P.ahorroPct} % del sueldo</td><td>Inversión</td><td>${PERFILES[P.inversion].nombre}</td></tr>
      <tr><td>Cisnes negros</td><td colspan="3">${Object.keys(CISNES).filter((k) => P.cisnes[k]).map((k) => CISNES[k]).join(", ") || "ninguno"}</td></tr></table>
      <h2>Resultados (1.000 escenarios)</h2><div class="s-kp">${kp.map(([v, t]) => `<div><b>${v}</b>${t}</div>`).join("")}</div>
      <p><img src="${img}" alt="Abanico de patrimonio"></p>
      <h2>Año a año (patrimonio neto en euros de hoy)</h2><table><tr><th>Año</th><th>Edad</th><th>P10</th><th>P50</th><th>P90</th><th>Hitos</th></tr>${filas}</table>
      ${ag}<h2>Datos macro usados</h2><table><tr><th>Serie</th><th>Valor</th><th>Periodo</th><th>Fuente</th><th>Estado</th></tr>${fuentes}</table>
      <p class="s-av">Simulación educativa de Monte Carlo: no es asesoramiento financiero. Sueldos por rama, alquileres y precios de Alcalá son valores orientativos editables; Madrid usa el precio oficial del Ayuntamiento por distrito (proyecto 3). Vivienda objetivo: ${M2} m². Entrada = 20 % del precio + 10 % de gastos.</p>`;
    return cuerpo;
  }

  async function iniciar() {
    $("#f-rama").innerHTML = Object.entries(RAMAS).map(([k, r]) => `<option value="${k}">${r.nombre}</option>`).join("");
    $("#f-zona").innerHTML = Object.entries(ZONAS).map(([k, z]) => `<option value="${k}">${z.nombre}</option>`).join("");
    const ponRama = () => { const r = RAMAS[$("#f-rama").value]; $("#f-sueldo").value = r.sueldo; $("#f-rama-nota").textContent = `Valores orientativos editables: sueldo de ${eur(r.sueldo)}/mes, subida real del ${num(r.crec * 100, 1)} %/año, riesgo de paro del ${num(r.paro * 100, 0)} %/año y prima de máster del +${num(r.prima * 100, 0)} %. ${r.nota || ""}`; };
    ponRama();
    $("#f-rama").addEventListener("change", () => { ponRama(); programar(); });
    ["#f-zona", "#f-edad", "#f-sueldo"].forEach((s) => $(s).addEventListener("change", programar));
    $("#f-sueldo").addEventListener("input", programar);
    C.segmento($("#f-viv"), programar);
    C.segmento($("#f-inv"), programar);
    C.segmento($("#f-master"), (v) => { $("#f-coste-w").hidden = v !== "si"; programar(); });
    C.deslizadores([["f-coste", "o-fcoste", (v) => eur(v)], ["f-ahorro", "o-fahorro", (v) => v + " %"]], programar);
    $("#f-cisnes").addEventListener("click", (e) => { const b = e.target.closest("[data-cisne]"); if (!b) return; b.classList.toggle("on"); programar(); });
    C.interactivo($("#f-fan"), (i) => { cursorIdx = i; return dibujar(i); });
    $("#f-auditar").onclick = auditar;
    $("#f-pdf").onclick = () => C.imprimir("Hoja de Ruta 2026-2036 · AI Flu Project", hojaDeRuta());
    $("#f-html").onclick = (e) => { e.preventDefault(); C.descargar("hoja_de_ruta_2026_2036.html", C.hojaHTML("Mi Hoja de Ruta 2026–2036", hojaDeRuta())); };
    // temporizador propio: cerrar el teclado del móvil dispara resize y no debe cancelar el pintar() pendiente
    root.addEventListener("resize", () => { clearTimeout(retardoResize); retardoResize = setTimeout(() => dibujar(cursorIdx), 150); });
    // precios oficiales de Madrid del proyecto 3 (si cargan)
    C.cargar("assets/p3_vivienda/distritos.js").then(() => {
      const D = root.DIST; if (!D) return;
      const precio = (n) => D.renta[D.nombres.indexOf(n)]?.[1];
      if (precio("Centro")) ZONAS.centro.m2 = precio("Centro");
      const per = ["Villaverde", "Usera", "Puente de Vallecas", "Carabanchel", "Latina", "Villa de Vallecas"].map(precio).filter(Boolean);
      if (per.length) ZONAS.periferia.m2 = C.mediana(per);
      if (M) programar("plan");
    }).catch(() => {});
    // Se simula al instante con valores de partida y se actualiza serie a serie según responden BCE y Eurostat
    const CLAVES = ["euribor", "hipotecas", "deposito", "inflacion", "emancipacion", "vivienda_precio"];
    M = Object.fromEntries(CLAVES.map((k) => [k, { valor: C.DEFECTO[k], estado: "cargando", nombre: C.BCE[k] ? C.BCE[k].nombre : C.NOMBRE_MACRO[k], fuente: "" }]));
    const pintarMacro = () => { $("#f-macro").innerHTML = C.badgesMacro(M, { emancipacion: (v) => num(v, 1) + " años", vivienda_precio: (v) => (v >= 0 ? "+" : "") + pct(v, 1) }); };
    pintarMacro();
    pintar();
    await Promise.all(CLAVES.map((k) => C.datoMacro(k).then((v) => { M[k] = v; pintarMacro(); programar("macro"); })));
  }
  C.futuro = iniciar;
  Object.assign(C, { FUTURO: API, futuroHoja: () => hojaDeRuta() });
})(typeof window !== "undefined" ? window : globalThis);
