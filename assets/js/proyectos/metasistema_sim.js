/* AI Flu Project · #p6 · Simulador del Metasistema multiagente (motor determinista, sin DOM ni red)
   ==================================================================================================
   Reproduce el funcionamiento real de la firma de 4 niveles de la ejecución v6.0:
     1. Socio Director (top-down): objetivo, 2 hipótesis contrastables, normativa y reparto a Teoría, Cuantitativo y Riesgos.
     2. Analistas Junior: síntesis por área citando SOLO ids de las fuentes recuperadas (OpenAlex con DOI).
     3. Revisor Senior + Socio de Calidad/RRHH (bottom-up y controles duros): DOIs verificados vs. rechazados, rigor y
        estructura; si alguien falla, o si no hay memoria de la firma (v3), Acta de Despido y Contratación.
     4. Carta de opinión con doble auditoría: nota del Socio de Calidad frente a la del Co-Auditor independiente.
     5. Mini-matriz de trazabilidad (VERIFICADA / A REVISAR) y simulador de defensa ante el tribunal.
   La auditoría y el acta usan EXACTAMENTE la misma lógica que /api/metasistema (cloudflare_worker.js y servidor_stand.py):
   el test de paridad lo comprueba. Con los tres controles activos y un enfoque mixto reproduce la carta real de la v6.0
   (8,83 de la auditoría en la nube frente a 7,00 del co-auditor local: discrepancia de 1,83).
   Web: window.SIM_META · Node: module.exports (tests_stand/proyectos.test.cjs). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.SIM_META = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  const RAMAS = {
    uah_ade: { etiqueta: "UAH · Económicas y ADE", norma: "Normativa de Trabajos Fin de Grado de la Universidad de Alcalá", citas: "Normas APA 7.ª edición" },
    ingenieria_datos: { etiqueta: "Ingeniería / Datos", norma: "Principios FAIR de gestión de datos de investigación", citas: "Estilo de citas IEEE" },
    derecho_politicas: { etiqueta: "Derecho / Políticas", norma: "Cita de normas por su referencia BOE/DOUE y de jurisprudencia por su ECLI", citas: "Normas APA 7.ª edición o Chicago para la doctrina" },
    personalizado: { etiqueta: "Personalizado", norma: "Código de buenas prácticas en investigación de la universidad", citas: "Normas APA 7.ª edición" },
  };
  const ENFOQUES = {
    mixto: { etiqueta: "Mixto", metodo: "revisión de la literatura y series oficiales", propuesta: "se combinan la revisión de la literatura y series oficiales del INE, Eurostat o el BCE", penal: 1.83 },
    empirico: { etiqueta: "Empírico", metodo: "contraste econométrico con datos oficiales", propuesta: "se propone un contraste econométrico con series oficiales del INE, Eurostat o el BCE", penal: 0.6 },
    revision_sistematica: { etiqueta: "Revisión sistemática", metodo: "revisión sistemática con protocolo PRISMA", penal: 0.7 },
  };
  /* Temas rápidos: búsqueda en OpenAlex (inglés, donde está casi toda la literatura con DOI), hipótesis y norma del tema */
  const TEMAS = {
    vivienda: { titulo: "Vivienda en España 1945–2026", busqueda: "housing tenure Spain homeownership young adults affordability",
      norma: "Ley 12/2023, de 24 de mayo, por el derecho a la vivienda (BOE-A-2023-12203)",
      hipotesis: ["H1: la fiscalidad y el crédito hipotecario explican la transición del alquiler a la propiedad en España entre 1960 y 2007.",
        "H2: la pérdida de accesibilidad desde 2014 se asocia a la brecha entre el precio de la vivienda y los salarios reales."],
      pregunta: ["¿Cambian tus conclusiones con la Ley 12/2023 de vivienda?", "Separa el periodo anterior y el posterior a la ley y explica qué mecanismo (oferta, precio del alquiler) esperas que cambie y con qué datos lo verías."] },
    ia_banca: { titulo: "Impacto de la IA en banca europea", busqueda: "artificial intelligence machine learning banks Europe",
      norma: "Reglamento (UE) 2024/1689 de Inteligencia Artificial",
      hipotesis: ["H1: la adopción de inteligencia artificial reduce la ratio de eficiencia (costes sobre ingresos) de los bancos europeos.",
        "H2: el Reglamento europeo de IA eleva los costes de cumplimiento de los modelos de riesgo de crédito, clasificados como de alto riesgo."],
      pregunta: ["¿Cómo mides de forma objetiva la «adopción de IA» de un banco?", "Propón un indicador observable (inversión en tecnología, patentes, menciones en informes anuales) y justifica su validez y sus límites."] },
    energia_pymes: { titulo: "Transición energética y pymes", busqueda: "small and medium enterprises energy efficiency renewable energy transition",
      norma: "Directiva (UE) 2023/1791 relativa a la eficiencia energética",
      hipotesis: ["H1: las pymes con autoconsumo renovable reducen su intensidad energética más que las que no lo tienen.",
        "H2: el acceso a financiación verde condiciona la inversión de las pymes en eficiencia energética."],
      pregunta: ["¿Cómo separas el efecto del autoconsumo del de otras mejoras de eficiencia?", "Compara pymes parecidas antes y después (grupo de control) y controla por sector, tamaño y precio de la energía."] },
  };
  const PREGUNTA_RAMA = {
    uah_ade: ["¿Qué recomendación práctica de política económica se deriva de tus resultados?", "Conecta cada conclusión con una medida concreta, su coste aproximado y quién la aplicaría."],
    ingenieria_datos: ["¿Es reproducible tu análisis?", "Indica repositorio, versión de los datos, semillas y entorno: los principios FAIR te ayudan a demostrarlo."],
    derecho_politicas: ["¿Qué norma o sentencia podría desmontar tu tesis?", "Anticipa la objeción con la jurisprudencia o la doctrina contraria y explica por qué tu interpretación prevalece."],
    personalizado: ["¿Cuál es la aportación original de tu trabajo?", "Resume en una frase qué sabemos gracias a tu trabajo que antes no sabíamos y con qué evidencia."],
  };
  const plano = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  /* Tema rápido al que se parece un tema libre (para la búsqueda y el respaldo offline); null si ninguno */
  function temaClave(tema) {
    const t = plano(tema);
    if (/vivienda|alquiler|hipotec|inmobiliar|housing/.test(t)) return "vivienda";
    if (/\bia\b|inteligencia artificial|machine learning|banca|banco|fintech|credito/.test(t)) return "ia_banca";
    // «transición» o «eficiencia» a secas no bastan («Transición demográfica y pensiones» no es un tema de energía)
    if (/energ|renovable|\bpymes?\b|eficiencia energetica|transicion (energetica|ecologica|verde)|autoconsumo|clima|descarboniz/.test(t)) return "energia_pymes";
    return null;
  }
  const busquedaDe = (tema) => { const k = Object.keys(TEMAS).find((x) => TEMAS[x].titulo === String(tema).trim()); return k ? TEMAS[k].busqueda : String(tema).trim().slice(0, 150); };

  /* OpenAlex (/works) -> fuentes citables: solo con DOI e id seguro; verificada = recuperada en vivo */
  const ID_SEGURO = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,59}$/;
  const cortarCp = (s, n) => Array.from(String(s == null ? "" : s)).slice(0, n).join("");   // por puntos de código (sin partir emojis)
  function fuentesOpenAlex(json, { verificada = true, max = 8 } = {}) {
    const out = [];
    for (const w of (json && Array.isArray(json.results) ? json.results : [])) {
      const id = String(w.id || "").replace(/^https?:\/\/openalex\.org\//i, ""), doi = String(w.doi || "").replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
      if (!ID_SEGURO.test(id) || !/^10\.\d{4,9}\/\S{1,100}$/.test(doi) || !w.title) continue;
      out.push({ id, doi, titulo: cortarCp(String(w.title).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim(), 300), anio: Number.isInteger(w.publication_year) ? w.publication_year : null,
        revista: cortarCp(((w.primary_location || {}).source || {}).display_name || "", 200) || null, verificada, citas: Number.isInteger(w.cited_by_count) && w.cited_by_count >= 0 ? w.cited_by_count : null });
      if (out.length >= max) break;
    }
    return out;
  }

  /* ============================================================ auditoría y acta (idénticas al servidor) */
  const AREAS = [["teoria", "teor"], ["cuantitativo", "cuant"], ["riesgos", "riesg"]];
  const SUSTITUTOS = {
    teoria: { saliente: "groq · qwen/qwen3.8-27b", entrante: "nvidia · nemotron-3-ultra-550b-a55b" },
    cuantitativo: { saliente: "groq · qwen/qwen3.8-27b", entrante: "gemini · gemini-3.5-flash-lite" },
    riesgos: { saliente: "cloudflare · @cf/openai/gpt-oss-120b", entrante: "groq · openai/gpt-oss-20b" },
    revisor: { saliente: "mistral · mistral-small-latest", entrante: "nvidia · nemotron-3.5-super-vl-120b-a12b" },
  };
  const LECCIONES = {
    citas: "Cita solo obras y DOIs de la lista verificada en OpenAlex; si dudas de una referencia, elimínala o márcala como [SUPUESTO].",
    sin_cita: "No inventes cifras, autores ni fuentes: cada dato lleva su fuente oficial y año; lo no verificable se marca como [SUPUESTO] y se explica el método de estimación.",
    revisor: "No eleves al Director borradores con errores críticos: comprueba DOIs, coherencia de cifras y extensión antes de dictaminar ELEVAR.",
  };
  const ID_CITA = /^[A-Za-z0-9][A-Za-z0-9._:/()-]{0,79}$/;
  const nPalabras = (s) => String(s || "").split(/\s+/).filter(Boolean).length;
  function recortar(s, n) {
    s = String(s == null ? "" : s).replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
    if (Array.from(s).length <= n) return s;
    const cab = cortarCp(s, n), i = cab.lastIndexOf(" ");
    return (i >= 0 ? cab.slice(0, i) : cab).replace(/[,.;: ]+$/, "") + "…";
  }
  function resolverCita(c, porId, porDoi) {
    const s = String(c == null ? "" : c).trim();
    if (!s) return null;
    if (porId.has(s)) return s;
    const corto = s.replace(/^https?:\/\/openalex\.org\//i, "");
    if (porId.has(corto)) return corto;
    const doi = s.toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").replace(/^doi:\s*/, "");
    return porDoi.get(doi) || null;
  }
  const citaRechazada = (c) => { const s = String(c == null ? "" : c).trim().slice(0, 80); return ID_CITA.test(s) ? s : "(cita no válida)"; };
  /* Anti-alucinación en PROSA (idéntica a limpiarProsa del servidor): DOIs e ids/URL de OpenAlex en textos libres que no
     resuelven contra las fuentes -> [cita bloqueada] y cuentan como rechazadas */
  const CITA_BLOQUEADA = "[cita bloqueada]";
  const RE_REF_PROSA = /(?:https?:\/\/(?:dx\.)?doi\.org\/|\b[Dd][Oo][Ii]:\s*)?\b10\.\d{4,9}\/[^\s"'<>«»“”]+|(?:https?:\/\/(?:api\.)?openalex\.org\/(?:works\/)?)?\bW\d{4,}\b/g;
  function limpiarProsa(texto, porId, porDoi, rechazadas) {
    let n = 0;
    const t = String(texto == null ? "" : texto).replace(RE_REF_PROSA, (m) => {
      const cola = (m.match(/[.,;:)\]]+$/) || [""])[0];
      const ref = cola ? m.slice(0, -cola.length) : m;
      const w = /\bW\d{4,}$/.exec(ref);
      if (resolverCita(ref, porId, porDoi) || (w && !/10\.\d{4,9}\//.test(ref) && porId.has(w[0]))) return m;
      rechazadas.push(citaRechazada(ref)); n++;
      return CITA_BLOQUEADA + cola;
    });
    return { texto: t, n };
  }
  function auditar(entrada, direccion, analistas, hallazgos, rechazadas) {
    const porId = new Map(entrada.fuentes.map((f) => [f.id, f]));
    const citadas = [...new Set([...analistas.flatMap((a) => a.citas), ...hallazgos.map((h) => h.fuente).filter(Boolean)])];
    const verificadas = citadas.filter((id) => porId.get(id).verificada);
    const noVerificadas = citadas.filter((id) => !porId.get(id).verificada);
    const hayFuentes = entrada.fuentes.length > 0;
    const areasSinCita = hayFuentes ? analistas.filter((a) => !a.citas.length).map((a) => a.area) : [];
    const estructuraOk = !!direccion.objetivo && direccion.hipotesis.length === 2 && analistas.length === 3 && analistas.every((a) => nPalabras(a.sintesis) >= 8);
    const total = verificadas.length + noVerificadas.length + rechazadas.length;
    const ratio = total ? verificadas.length / total : 0;
    const cobertura = hayFuentes ? (3 - areasSinCita.length) / 3 : 0;
    const rigor = Math.floor(10 * (0.5 * ratio + 0.3 * (estructuraOk ? 1 : 0) + 0.2 * cobertura) * 10 + 0.5) / 10;
    const control = rechazadas.length || areasSinCita.length ? "con incidencias" : noVerificadas.length || !hayFuentes ? "sin verificar" : "superado";
    return { verificadas, no_verificadas: noVerificadas, rechazadas: [...new Set(rechazadas)].slice(0, 8), citas_inventadas_bloqueadas: rechazadas.length,
      areas_sin_cita: areasSinCita, estructura_ok: estructuraOk, rigor, control_duro: control };
  }
  function acta(entrada, auditoria, inventadasPorArea) {
    const area = AREAS.map(([a]) => a).find((a) => inventadasPorArea[a] > 0 || auditoria.areas_sin_cita.includes(a));
    if (area) {
      const n = inventadasPorArea[area];
      return { agente: `Analista_Junior_${area}`, origen: "control_duro",
        motivo: n > 0 ? `Citó ${n} referencia(s) fuera de la lista verificada: el control duro las bloqueó antes de llegar al Director.`
          : "Entregó su síntesis sin ninguna cita de la lista de fuentes verificadas.",
        saliente: SUSTITUTOS[area].saliente, entrante: SUSTITUTOS[area].entrante, leccion: n > 0 ? LECCIONES.citas : LECCIONES.sin_cita };
    }
    if (auditoria.citas_inventadas_bloqueadas > 0) {
      return { agente: "Revisor_Senior", origen: "control_duro", motivo: "Elevó hallazgos con fuentes que no están en la lista verificada.",
        saliente: SUSTITUTOS.revisor.saliente, entrante: SUSTITUTOS.revisor.entrante, leccion: LECCIONES.revisor };
    }
    if (!entrada.memoria_activa) {
      return { agente: "Analista_Junior_teoria", origen: "sin_memoria",
        motivo: "Sin la memoria de la firma repite el error más frecuente de encargos anteriores (9 incidencias por citas no verificadas en teoría), como en la v3.",
        saliente: SUSTITUTOS.teoria.saliente, entrante: SUSTITUTOS.teoria.entrante, leccion: LECCIONES.citas };
    }
    return null;
  }
  /* Borrador de la firma (lo que redactan los agentes) -> resultado auditado. Con el control duro activo es el mismo
     proceso que VALIDAR.metasistema del servidor. Sin control duro (simulación) las citas que no están en la lista NO se
     detectan: llegan a la entrega como «no detectadas» (es justo el riesgo que el control evita). */
  function auditarBorrador(b, entrada, { controlDuro = true } = {}) {
    const porId = new Map(entrada.fuentes.map((f) => [f.id, f]));
    const porDoi = new Map(entrada.fuentes.filter((f) => f.doi).map((f) => [String(f.doi).toLowerCase(), f.id]));
    const rechazadas = [], noDetectadas = [], porArea = { teoria: 0, cuantitativo: 0, riesgos: 0 };
    const limpia = (s) => (controlDuro ? limpiarProsa(s, porId, porDoi, rechazadas) : { texto: s, n: 0 });
    const prosa = (s) => limpia(s).texto;
    const direccion = { objetivo: prosa(recortar(b.direccion.objetivo, 320)), hipotesis: b.direccion.hipotesis.map((h) => prosa(recortar(h, 260))).slice(0, 2),
      normativa: b.direccion.normativa.map((n) => prosa(recortar(n, 160))).slice(0, 3), reparto: Object.fromEntries(AREAS.map(([a]) => [a, prosa(recortar(b.direccion.reparto[a], 220))])) };
    const analistas = b.analistas.map((x) => {
      const citas = [], sinVerificar = [];
      for (const c of x.citas.slice(0, 8)) {
        const id = resolverCita(c, porId, porDoi);
        if (id) { if (!citas.includes(id)) citas.push(id); }
        else if (controlDuro) { rechazadas.push(citaRechazada(c)); porArea[x.area]++; }
        else { noDetectadas.push(citaRechazada(c)); sinVerificar.push(citaRechazada(c)); }
      }
      const s = limpia(recortar(x.sintesis, 420));
      porArea[x.area] += s.n;
      return { area: x.area, sintesis: s.texto, citas: citas.slice(0, 4), ...(sinVerificar.length ? { no_detectadas: sinVerificar } : {}) };
    });
    const matriz = b.hallazgos.map((h) => {
      let fuente = null, noDet = false;
      if (h.fuente) { fuente = resolverCita(h.fuente, porId, porDoi); if (!fuente) { if (controlDuro) rechazadas.push(citaRechazada(h.fuente)); else { noDetectadas.push(citaRechazada(h.fuente)); noDet = true; } } }
      return { texto: prosa(recortar(h.texto, 240)), fuente, estado: fuente && porId.get(fuente).verificada ? "VERIFICADA" : "A REVISAR", ...(noDet ? { fuente_no_verificable: citaRechazada(h.fuente) } : {}) };
    });
    const auditoria = auditar(entrada, direccion, analistas, matriz, rechazadas);
    if (!controlDuro) { auditoria.no_detectadas = [...new Set(noDetectadas)]; auditoria.control_duro = "desactivado"; }
    return { direccion, analistas, auditoria, acta: acta(entrada, auditoria, porArea), matriz };
  }

  /* ============================================================ simulación determinista completa */
  const CITA_INVENTADA = "10.9999/cita-inventada.2021";      // simulación de alucinación (prefijo DOI de pruebas)
  const corto = (t, n = 70) => recortar(t, n);
  function borrador(cfg) {
    // Hipótesis, norma y pregunta de tribunal específicas solo para los 3 temas rápidos; para un tema libre, genéricas
    const temaT = TEMAS[Object.keys(TEMAS).find((x) => TEMAS[x].titulo === String(cfg.tema).trim())] || null;
    const R = RAMAS[cfg.rama], E = ENFOQUES[cfg.enfoque], F = cfg.fuentes, tema = recortar(cfg.tema, 120);
    const hipotesis = temaT ? temaT.hipotesis : [`H1: los factores económicos explican una parte significativa de la variación observada en «${tema}».`,
      `H2: el marco normativo vigente modifica los incentivos de los agentes implicados en «${tema}».`];
    const normativa = [...(temaT ? [temaT.norma] : []), R.norma, R.citas].slice(0, 3);
    const anios = F.map((f) => f.anio).filter(Number.isInteger), a1 = anios.length ? Math.min(...anios) : null, a2 = anios.length ? Math.max(...anios) : null;
    const f = (i) => F[i % Math.max(1, F.length)];
    const ref = (i) => (F.length ? `«${corto(f(i).titulo)}» (${f(i).anio || "s.f."})` : "");
    // Sin memoria de la firma, el analista de teoría repite el error más frecuente: citar una referencia que no está en la lista
    const errorRecurrente = !cfg.memoria_activa && F.length > 0;
    const analistas = [
      { area: "teoria", sintesis: F.length ? `El estado de la cuestión parte de ${F.length} trabajos con DOI (${a1}–${a2}); ${ref(0)} y ${ref(1)} sirven de marco para formular H1 y H2.`
        : "Sin fuentes verificables: el marco teórico queda pendiente de una búsqueda bibliográfica con DOI.", citas: F.length ? [f(0).id, f(1).id, ...(errorRecurrente ? [CITA_INVENTADA] : [])] : [] },
      { area: "cuantitativo", sintesis: cfg.enfoque === "revision_sistematica"
        ? `La síntesis cuantitativa agrega los resultados de los estudios incluidos con una ${E.metodo}; ${ref(2) || "la búsqueda"} fija los criterios de calidad.`
        : `Para contrastar H1 y H2 ${E.propuesta}; ${ref(2) || "la literatura"} orienta la especificación y los controles.`,
        citas: F.length ? [f(2).id] : [] },
      { area: "riesgos", sintesis: `Riesgos: sesgo de publicación (solo trabajos con DOI indexados), cambios metodológicos en las series y posible causalidad inversa${F.length ? `; ${ref(3)} se usa como contraste` : ""}.`,
        citas: F.length ? [f(3).id] : [] },
    ];
    const hallazgos = [
      { texto: F.length ? `La literatura recuperada abarca de ${a1} a ${a2} y procede de revistas indexadas.` : "No se han recuperado fuentes con DOI para este tema.", fuente: F.length ? f(0).id : null },
      { texto: F.length ? `${ref(1)} aporta el marco para H1.` : "H1 queda sin marco bibliográfico verificable.", fuente: F.length ? f(1).id : null },
      { texto: "H1 necesita series oficiales que aún no se han descargado ni citado con su código.", fuente: null },
      { texto: F.length ? `${ref(2)} orienta las variables de control.` : "Las variables de control no tienen referencia que las justifique.", fuente: F.length ? f(2).id : null },
      ...(errorRecurrente ? [{ texto: "Dato atribuido a una referencia que no está en la lista de fuentes.", fuente: CITA_INVENTADA }] : []),
    ];
    const pregTema = temaT ? temaT.pregunta : PREGUNTA_RAMA[cfg.rama];
    const tribunal = [
      cfg.enfoque === "revision_sistematica"
        ? { pregunta: "¿Qué criterios de inclusión y exclusión aplicaste y por qué?", pista: "Enseña el diagrama PRISMA (búsqueda, cribado, elegibilidad e inclusión) con números y justifica cada criterio." }
        : { pregunta: "¿Cómo distingues correlación de causalidad al contrastar H1?", pista: "Explica tu estrategia de identificación (controles, diferencias en diferencias o variables instrumentales) y reconoce sus límites." },
      { pregunta: `¿Por qué tus ${F.length || "pocas"} referencias bastan y no hay sesgo de selección?`, pista: "Describe la búsqueda en OpenAlex (términos, filtros, años), los criterios de selección y cómo verificaste cada DOI." },
      { pregunta: pregTema[0], pista: pregTema[1] },
    ];
    return {
      direccion: { objetivo: `Explicar «${tema}» con un enfoque ${E.etiqueta.toLowerCase()} (${E.metodo}) y llegar a conclusiones contrastables y trazables.`, hipotesis, normativa,
        reparto: { teoria: "Marco teórico y estado de la cuestión con las fuentes verificadas.", cuantitativo: cfg.enfoque === "revision_sistematica" ? "Síntesis cuantitativa de los estudios incluidos." : "Datos oficiales y contraste de H1 y H2.",
          riesgos: "Limitaciones, sesgos y validez externa de los resultados." } },
      analistas, hallazgos, tribunal,
    };
  }
  /* Notas de la carta de opinión. Con memoria, control duro, doble auditoría y enfoque mixto reproduce la v6.0 real:
     Socio de Calidad 6 + 2 (todas las citas verificadas) + 0,5 (estructura) + 0,33 (memoria) = 8,83;
     Co-Auditor independiente 8,83 − 1,00 (integración cuali-cuanti sin detallar) − 0,83 (sin modelo econométrico) = 7,00. */
  const red2 = (x) => Math.floor(Math.max(0, Math.min(10, x)) * 100 + 0.5) / 100;
  function carta(cfg, a) {
    const total = a.auditoria.verificadas.length + a.auditoria.no_verificadas.length + a.auditoria.rechazadas.length + (a.auditoria.no_detectadas || []).length;
    const ratio = total ? a.auditoria.verificadas.length / total : 0, noDet = (a.auditoria.no_detectadas || []).length;
    const socio = red2(6 + 2 * ratio + (a.auditoria.estructura_ok ? 0.5 : 0) + (cfg.memoria_activa ? 0.33 : 0) - (a.auditoria.rechazadas.length ? 0.5 : 0));
    const E = ENFOQUES[cfg.enfoque], hayFuentes = cfg.fuentes.length > 0;
    const co = cfg.doble_auditoria ? red2(socio - E.penal - (noDet ? 1.2 : 0) - (hayFuentes ? 0 : 1)) : null;
    const obs = [];
    if (noDet) obs.push(`El co-auditor detecta ${noDet} cita(s) no verificable(s) (${a.auditoria.no_detectadas[0]}) que el control interno dejó pasar.`);
    if (!hayFuentes) obs.push("Sin fuentes verificables el trabajo no puede sostener sus afirmaciones: hace falta una búsqueda con DOI.");
    if (cfg.enfoque === "mixto") obs.push("No se incluye un modelo econométrico explícito: la H1 queda sin prueba numérica.", "El enfoque mixto no detalla cómo se integran los datos cualitativos y los cuantitativos.");
    else if (cfg.enfoque === "empirico") obs.push("Faltan pruebas de robustez (otras especificaciones y periodos) para sostener la H1.", "La identificación causal depende de variables de control que deben justificarse.");
    else obs.push("No se documenta el protocolo PRISMA (búsqueda, cribado e inclusión) con su diagrama de flujo.", "Falta valorar la calidad y el riesgo de sesgo de los estudios incluidos.");
    if (!cfg.doble_auditoria) {
      const trazable = a.auditoria.control_duro === "superado" && a.auditoria.estructura_ok && ratio === 1;
      const balance = !hayFuentes ? "Sin fuentes verificables el trabajo no puede sostener sus afirmaciones: hace falta una búsqueda con DOI."
        : trazable ? "Estructura completa y citas trazables a la lista de fuentes."
        : a.auditoria.control_duro === "desactivado" ? "Control duro desactivado. Revisa las citas antes de entregar."
        : "Queda pendiente revisar la estructura o verificar las fuentes citadas.";
      obs.splice(0, obs.length, balance,
        "Sin segunda opinión independiente: la nota no se contrasta con otro auditor.");
    }
    return { nota_socio: socio, nota_coauditor: co, discrepancia: co === null ? null : red2(Math.abs(socio - co)), observaciones: obs.slice(0, 3) };
  }
  /* Encargo completo. cfg: {tema, rama, enfoque, memoria_activa, control_dois, doble_auditoria, fuentes} */
  function simular(cfg) {
    const c = { ...cfg, fuentes: cfg.fuentes || [] };
    const entrada = { tema: c.tema, rama: c.rama, enfoque: c.enfoque, memoria_activa: !!c.memoria_activa, doble_auditoria: !!c.doble_auditoria, fuentes: c.fuentes };
    // carta y tribunal son plantillas propias (sin DOIs): la limpieza de prosa se aplica en auditarBorrador
    const b = borrador(c), r = auditarBorrador(b, entrada, { controlDuro: c.control_dois !== false });
    return { ...r, carta: carta(c, r), tribunal: b.tribunal };
  }
  /* Cuerpo estricto para POST /api/metasistema (sin campos extra) */
  function cuerpoApi(cfg) {
    return { tema: String(cfg.tema).trim().slice(0, 200), rama: cfg.rama, enfoque: cfg.enfoque, memoria_activa: !!cfg.memoria_activa, doble_auditoria: !!cfg.doble_auditoria,
      fuentes: (cfg.fuentes || []).slice(0, 12).map((f) => ({ id: f.id, ...(f.doi ? { doi: f.doi } : {}), titulo: cortarCp(f.titulo, 300), ...(Number.isInteger(f.anio) ? { anio: f.anio } : {}),
        ...(f.revista ? { revista: cortarCp(f.revista, 200) } : {}), verificada: !!f.verificada })) };
  }
  /* Autoevaluación de la defensa: 2 puntos si la defendiste, 1 a medias, 0 si te pilló */
  function evaluarDefensa(respuestas) {
    const p = respuestas.reduce((s, r) => s + (r === "bien" ? 2 : r === "medias" ? 1 : 0), 0), max = 2 * respuestas.length;
    return { puntos: p, max, veredicto: p >= max - 1 ? "Defensa sólida: el tribunal ve dominio del trabajo." : p >= max / 2 ? "Defensa aceptable: repasa las pistas de las preguntas flojas." : "Prepárate más: ensaya las respuestas con las pistas en voz alta." };
  }

  return { RAMAS, ENFOQUES, TEMAS, AREAS, SUSTITUTOS, LECCIONES, CITA_INVENTADA, temaClave, busquedaDe, fuentesOpenAlex, resolverCita, limpiarProsa, auditar, acta, auditarBorrador, borrador, carta, simular, cuerpoApi, evaluarDefensa };
});
