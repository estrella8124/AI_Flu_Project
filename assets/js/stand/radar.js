/* AI Flu Project · Experiencia 2 · «Radar de TFGs en 30 segundos» (#radar-tfg)
   OpenAlex + OpenAIRE (artículos y preprints con DOI), BOE (legislación consolidada vigente) y series oficiales
   (Eurostat / Banco Mundial). Rigor: cada registro con su fuente y fecha; las citas solo «según OpenAlex».
   Grafo táctil en canvas, 3 preguntas de investigación (IA del stand o plantillas deterministas), APA 7 y BibTeX. */
(function (root) {
  "use strict";
  const NODE = typeof module !== "undefined" && module.exports;
  const C = NODE ? require("./core.js") : root.STAND;
  const { escH, plano, num } = C;

  const EU = "es|pt|fr|it|de|nl|be|at|ie|fi|se|dk|pl|cz|gr|hu|ro|bg|hr|si|sk|lt|lv|ee|lu|mt|cy";
  const HISP = new Set(["ES", "MX", "AR", "CO", "CL", "PE", "VE", "EC", "GT", "CU", "BO", "DO", "HN", "PY", "SV", "NI", "CR", "PA", "UY", "PR"]);
  const STOP = new Set(("a al algo algun alguna algunas algunos ante antes aqui asi como con contra cual cuales cuando de del desde donde durante e el ella ellas " +
    "ellos en entre era es esa ese eso esta este esto estos estas fue ha hacia hasta la las le les lo los mas me mi mis mucho muy nada ni no nos o os otra otro " +
    "otros otras para pero poco por porque que quien se ser si sin sobre su sus tambien tan te tiene todo toda todos tu tus un una uno unos unas y ya " +
    "the of and in on for to with an by from at as is are its their this that into how what why").split(" "));
  const GENERICOS = new Set(("analisis estudio estudios efecto efectos impacto impactos evolucion caso casos papel factores determinantes relacion relaciones modelo " +
    "modelos sistema sistemas crisis actual actuales propuesta propuestas nuevo nueva nuevos nuevas politica politicas gestion regulacion regulaciones marco " +
    "aplicacion aplicaciones uso usos sector sectores desarrollo influencia perspectiva perspectivas tendencias retos trabajo final grado tfg").split(" "));
  const LUGARES = new Set("espana espanol espanola espanoles espanolas spain spanish ue europa europea europeo europeas europeos union european madrid alcala henares".split(" "));
  const GLOSARIO = {
    vivienda: "housing", viviendas: "housing", joven: "young people", jovenes: "young people", juventud: "youth", alquiler: "rental", alquileres: "rents",
    hipoteca: "mortgage", hipotecas: "mortgages", emancipacion: "leaving home", ia: "artificial intelligence", inteligencia: "intelligence",
    artificial: "artificial", diagnostico: "diagnosis", medico: "medical", medica: "medical", medicina: "medicine", salud: "health", sanitario: "healthcare",
    sanitaria: "healthcare", criptoactivos: "crypto-assets", criptomonedas: "cryptocurrencies", cripto: "crypto", energias: "energy", energia: "energy",
    renovables: "renewable", renovable: "renewable", climatico: "climate change", clima: "climate", educacion: "education", empleo: "employment",
    desempleo: "unemployment", paro: "unemployment", turismo: "tourism", pobreza: "poverty", desigualdad: "inequality", migracion: "migration",
    inflacion: "inflation", banca: "banking", bancos: "banks", finanzas: "finance", financiera: "financial", empresas: "firms", pymes: "SMEs",
    digital: "digital", digitalizacion: "digitalization", sostenibilidad: "sustainability", agua: "water", transporte: "transport", movilidad: "mobility",
    consumo: "consumption", comercio: "trade", universidad: "university", universidades: "universities", estudiantes: "students", mujer: "women",
    mujeres: "women", genero: "gender", envejecimiento: "ageing", pensiones: "pensions", deporte: "sport", musica: "music", privacidad: "privacy",
    datos: "data", redes: "networks", sociales: "social", publicidad: "advertising", marketing: "marketing", psicologia: "psychology",
    ansiedad: "anxiety", nutricion: "nutrition", obesidad: "obesity", cancer: "cancer", vacunas: "vaccines", agricultura: "agriculture",
    alimentacion: "food", mercado: "market", mercados: "markets", precios: "prices", salarios: "wages", startups: "startups", emprendimiento: "entrepreneurship",
  };
  const BOE_SIN = {
    ia: ['"inteligencia artificial"'], inteligencia: ['"inteligencia artificial"'], artificial: ['"inteligencia artificial"'],
    criptoactivos: ["criptoactivos", '"mercados de valores"'], criptomonedas: ["criptoactivos", '"mercados de valores"'], cripto: ["criptoactivos", '"mercados de valores"'],
    renovables: ["renovables", '"energías renovables"'], renovable: ["renovables", '"energías renovables"'], energias: ["energía", "energías"], energia: ["energía"],
    joven: ["joven", "jóvenes", "juventud"], jovenes: ["joven", "jóvenes", "juventud"], juventud: ["joven", "jóvenes", "juventud"],
    diagnostico: ["diagnóstico"], medico: ["sanitario", "sanitaria", "salud"], medica: ["sanitario", "sanitaria", "salud"], salud: ["salud", "sanitario"],
    alquiler: ["alquiler", "arrendamientos"], universidad: ["universidades", "universitario"], educacion: ["educación", "educativo"],
    turismo: ["turismo", "turístico"], climatico: ['"cambio climático"'], clima: ['"cambio climático"'], datos: ['"protección de datos"'], privacidad: ['"protección de datos"'],
  };
  const EJEMPLOS = [
    { id: "vivienda", tema: "Vivienda joven en España", ambito: "es_ue" },
    { id: "ia_medica", tema: "IA en diagnóstico médico", ambito: "global" },
    { id: "cripto", tema: "Regulación de criptoactivos UE", ambito: "es_ue" },
    { id: "renovables", tema: "Energías renovables", ambito: "es_ue" },
  ];
  const SERIES = {
    "es:prc_hpi_a": { tipo: "eurostat", ds: "prc_hpi_a", pref: { purchase: "TOTAL", unit: "RCH_A_AVG" }, nombre: "Precio de la vivienda (variación anual)", unidad: "%" },
    "es:ilc_lvho07a": { tipo: "eurostat", ds: "ilc_lvho07a", pref: { unit: "PC", rskpovth: "TOTAL", age: "TOTAL", sex: "T" }, nombre: "Sobrecarga del coste de la vivienda", unidad: "% población" },
    "es:yth_demo_030": { tipo: "eurostat", ds: "yth_demo_030", pref: { unit: "AVG", sex: "T" }, nombre: "Edad media de emancipación", unidad: "años" },
    "es:une_rt_a_y": { tipo: "eurostat", ds: "une_rt_a", pref: { age: "Y15-24", sex: "T", unit: "PC_ACT" }, nombre: "Paro juvenil (15–24 años)", unidad: "%" },
    "es:une_rt_a": { tipo: "eurostat", ds: "une_rt_a", pref: { age: "Y15-74", sex: "T", unit: "PC_ACT" }, nombre: "Tasa de paro (15–74 años)", unidad: "%" },
    "es:isoc_eb_ai": { tipo: "eurostat", ds: "isoc_eb_ai", pref: { indic_is: "E_AI_TANY", size_emp: "GE10", unit: "PC_ENT" }, nombre: "Empresas (≥10 empleados) que usan IA", unidad: "%" },
    "es:nrg_ind_ren": { tipo: "eurostat", ds: "nrg_ind_ren", pref: { nrg_bal: "REN", unit: "PC" }, nombre: "Cuota de energías renovables", unidad: "% consumo final" },
    "es:edat_lfse_03": { tipo: "eurostat", ds: "edat_lfse_03", pref: { isced11: "ED5-8", age: "Y25-34", sex: "T", unit: "PC" }, nombre: "Personas de 25–34 años con estudios superiores", unidad: "%" },
    "es:prc_hicp_minr": { tipo: "eurostat", ds: "prc_hicp_minr", pref: { unit: "RCH_A", coicop18: "TOTAL" }, nombre: "Inflación IPCA (tasa anual)", unidad: "%" },
    "wb:SH.XPD.CHEX.GD.ZS": { tipo: "wb", nombre: "Gasto sanitario corriente", unidad: "% PIB" },
    "wb:SP.DYN.LE00.IN": { tipo: "wb", nombre: "Esperanza de vida al nacer", unidad: "años" },
    "wb:IT.NET.USER.ZS": { tipo: "wb", nombre: "Usuarios de Internet", unidad: "% población" },
    "wb:EG.FEC.RNEW.ZS": { tipo: "wb", nombre: "Consumo de energía renovable", unidad: "% del total" },
    "wb:FP.CPI.TOTL.ZG": { tipo: "wb", nombre: "Inflación (precios al consumo)", unidad: "%" },
    "wb:NY.GDP.MKTP.KD.ZG": { tipo: "wb", nombre: "Crecimiento del PIB real", unidad: "%" },
  };
  const TEMAS_SERIES = [
    [["vivienda", "alquiler", "hipotec", "inmobili", "emancip", "housing", "piso"], ["es:prc_hpi_a", "es:ilc_lvho07a", "es:yth_demo_030"]],
    [["joven", "juvenil", "juventud", "empleo", "paro", "desempleo", "trabaj", "laboral", "youth"], ["es:une_rt_a_y", "es:yth_demo_030", "es:une_rt_a"]],
    [["salud", "medic", "sanit", "hospital", "diagnost", "clinic", "enferm", "health", "pacient"], ["wb:SH.XPD.CHEX.GD.ZS", "wb:SP.DYN.LE00.IN"]],
    [["ia", "inteligencia", "algoritm", "digital", "tecnolog", "machine", "artificial", "datos"], ["es:isoc_eb_ai", "wb:IT.NET.USER.ZS"]],
    [["energ", "renovable", "solar", "eolic", "clima", "emision", "carbon", "sostenib"], ["es:nrg_ind_ren", "wb:EG.FEC.RNEW.ZS"]],
    [["cripto", "bitcoin", "blockchain", "financ", "banc", "monetar", "inflaci", "inversion", "bolsa", "mica", "valores"], ["es:prc_hicp_minr", "wb:FP.CPI.TOTL.ZG"]],
    [["educa", "universi", "escuela", "estudiant", "ensen", "formacion", "alumn"], ["es:edat_lfse_03", "es:une_rt_a_y"]],
  ];
  const SERIES_DEFECTO = ["wb:NY.GDP.MKTP.KD.ZG", "es:prc_hicp_minr", "es:une_rt_a"];
  const ETQ = { art: "Artículo publicado", pre: "Preprint / Working paper", ley: "Ley BOE", otro: "Otro (libro, tesis…)" };
  const RANGOS = ["ley organica", "ley", "real decreto-ley", "real decreto legislativo", "real decreto", "decreto-ley", "orden", "resolucion"];

  /* ======================= funciones puras ======================= */
  function tokens(tema) { return plano(tema).match(/[a-z0-9]+/g) || []; }
  function palabrasClave(tema) {
    const out = [];
    for (const t of tokens(tema)) if ((t.length >= 4 || t === "ia") && !STOP.has(t) && !LUGARES.has(t) && !out.includes(t)) out.push(t);
    return out;
  }
  function nucleares(tema) { const k = palabrasClave(tema), n = k.filter((t) => !GENERICOS.has(t)); return (n.length ? n : k).slice(0, 4); }
  function originales(tema) { const m = {}; (String(tema).match(/[\p{L}\p{N}]+/gu) || []).forEach((w) => { m[plano(w)] = w.toLowerCase(); }); return m; }
  function aIngles(tema) {
    const nuc = nucleares(tema), en = nuc.map((k) => GLOSARIO[k]).filter(Boolean);
    if (!en.length || en.length < Math.ceil(nuc.length / 2)) return null;
    return [...new Set(en.join(" ").split(" "))].join(" ");
  }
  function consultaBOE(tema, modo = "y") {
    const ori = originales(tema), nuc = nucleares(tema).slice(0, 3);
    if (!nuc.length) return null;
    const grupos = [...new Set(nuc.map((k) => {
      const s = [...new Set(BOE_SIN[k] || [ori[k] || k])];
      return "(" + s.map((x) => "titulo:" + x).join(" or ") + ")";
    }))];
    const q = modo === "y" && grupos.length > 1 ? grupos.join(" and ") : grupos.join(" or ");
    return JSON.stringify({ query: { query_string: { query: q } }, sort: [{ fecha_publicacion: "desc" }] });
  }
  function seriesParaTema(tema, max = 3) {
    const t = " " + tokens(tema).join(" ") + " ", ids = [];
    TEMAS_SERIES.forEach(([claves, series]) => {
      if (claves.some((c) => (c.length <= 3 ? t.includes(" " + c + " ") : t.includes(c)))) series.forEach((s) => ids.includes(s) || ids.push(s));
    });
    return (ids.length ? ids : SERIES_DEFECTO).slice(0, max);
  }
  const lista = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
  const txt = (x) => (x && typeof x === "object" ? (Array.isArray(x) ? txt(x[0]) : String(x.$ ?? x.content ?? "")) : String(x ?? "")).trim();
  /* Solo http(s) absolutas: nada de javascript:, data: ni rutas relativas en los <a href> que pinta la web */
  function urlSegura(u) {
    if (u == null || typeof u === "object") return "";
    try { const x = new URL(String(u).trim()); return x.protocol === "https:" || x.protocol === "http:" ? x.href : ""; } catch (e) { return ""; }
  }
  const citasValidas = (c) => (Number.isSafeInteger(c) && c >= 0 ? c : null);
  const doiLimpio = (d) => String(d || "").trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "").toLowerCase();

  function parseOpenAlex(j, consultado, prefijo = "OA") {
    return lista(j && j.results).filter((w) => w && typeof w === "object").map((w, i) => {
      const doi = doiLimpio(w.doi), loc = w.primary_location || {}, src = loc.source || {};
      const autores = lista(w.authorships).map((a) => a && a.author && a.author.display_name).filter(Boolean);
      const paises = lista(w.authorships).flatMap((a) => lista(a && a.institutions).map((x) => x && x.country_code)).filter(Boolean);
      const pre = w.type === "preprint" || src.type === "repository" || loc.version === "submittedVersion";
      const etiqueta = pre ? "pre" : w.type === "article" || w.type === "review" ? "art" : "otro";
      const conceptos = [...lista(w.keywords).map((k) => k && k.display_name), ...lista(w.topics).map((t) => t && t.display_name)].filter(Boolean);
      return { id: prefijo + (i + 1), fuente: "OpenAlex", consultado, etiqueta, tipo: ETQ[etiqueta], titulo: String(w.display_name || "(sin título)").replace(/<[^>]+>/g, ""),
        autores, anio: w.publication_year || null, revista: src.display_name || (pre ? "Repositorio" : ""), doi,
        url: doi ? "https://doi.org/" + doi : urlSegura(loc.landing_page_url) || urlSegura(w.id), citas: citasValidas(w.cited_by_count),
        conceptos: [...new Set(conceptos)].slice(0, 6), hispano: paises.some((c) => HISP.has(c)) };
    }).filter((r) => r.doi || r.url);     // sin DOI ni URL válida no se puede citar ni enlazar: se descarta
  }
  /* hispano (APA 7 / BibTeX con dos apellidos) solo en el ámbito España/UE: en Global hay apellidos internacionales */
  function parseOpenAIRE(j, consultado, ambito = "es_ue") {
    const out = [];
    lista(j && j.response && j.response.results && j.response.results.result).forEach((r) => {
      const meta = (r && r.metadata && r.metadata["oaf:entity"] && r.metadata["oaf:entity"]["oaf:result"]) || {};
      const titulos = lista(meta.title), principal = titulos.find((t) => t && t["@classid"] === "main title") || titulos[0];
      const titulo = txt(principal).replace(/\s+/g, " ").replace(/<[^>]+>/g, "");
      const inst = lista(meta.children && meta.children.instance).filter((x) => x && typeof x === "object");
      const pids = lista(meta.pid).concat(inst.flatMap((x) => lista(x.pid).concat(lista(x.alternateidentifier))));
      const pd = pids.find((x) => x && typeof x === "object" && String(x["@classid"] || "").toLowerCase() === "doi" && x.$);
      const doi = pd ? doiLimpio(pd.$) : "";
      let url = "";
      for (const x of inst) { for (const w of lista(x.webresource)) { url = urlSegura(txt(w && typeof w === "object" ? w.url : w)); if (url) break; } if (url) break; }
      if (!titulo || !(doi || url)) return;
      const autores = lista(meta.creator).filter(Boolean).sort((a, b) => (+(a["@rank"]) || 99) - (+(b["@rank"]) || 99))
        .map((c) => (typeof c === "object" ? [c["@name"], c["@surname"]].filter(Boolean).join(" ") || txt(c) : String(c))).filter(Boolean);
      const fecha = txt(meta.dateofacceptance) || txt((inst.find((x) => x.dateofacceptance) || {}).dateofacceptance);
      const tipoInst = inst.map((x) => (x.instancetype && x.instancetype["@classname"]) || "").find(Boolean) || "";
      const revista = txt(meta.journal) || txt(meta.publisher) || "";
      const etiqueta = /preprint|working|report|conference|informe/i.test(tipoInst) ? "pre" : /article|artículo/i.test(tipoInst) ? (revista ? "art" : "pre") : /thesis|tesis/i.test(tipoInst) ? "otro" : revista ? "art" : "otro";
      out.push({ id: "AIRE" + (out.length + 1), fuente: "OpenAIRE", consultado, etiqueta, tipo: ETQ[etiqueta] + (etiqueta === "otro" && tipoInst ? ` (${tipoInst})` : ""),
        titulo, autores, anio: parseInt(fecha, 10) || null, revista, doi, url: url || (doi ? "https://doi.org/" + doi : ""), citas: null,
        conceptos: lista(meta.subject).map(txt).filter((s) => s && s.length < 60 && !/^\d/.test(s) && !/^(info:|ddc|jel|fos)/i.test(s)).slice(0, 6), hispano: ambito === "es_ue" });
    });
    return out;
  }
  function parseBOE(j, consultado) {
    const vistos = new Set();
    return lista(j && j.data).filter((f) => f && /^BOE-A-\d{4}-\d+$/.test(f.identificador || "") && f.vigencia_agotada !== "S" && !vistos.has(f.identificador) && vistos.add(f.identificador)).map((f) => ({
      id: f.identificador, fuente: "BOE", consultado, etiqueta: "ley", tipo: ETQ.ley, titulo: String(f.titulo || "").replace(/\.$/, ""),
      rango: (f.rango && f.rango.texto) || "", departamento: (f.departamento && f.departamento.texto) || "", ambito: (f.ambito && f.ambito.texto) || "",
      anio: parseInt(String(f.fecha_disposicion || f.fecha_publicacion || "").slice(0, 4), 10) || null, numero: f.diario_numero || "",
      url: urlSegura(f.url_html_consolidada) || `https://www.boe.es/buscar/act.php?id=${f.identificador}`, eli: urlSegura(f.url_eli), citas: null }));
  }
  function puntuarLeyes(leyes, tema, max = 6) {
    const nuc = nucleares(tema);
    const cubre = (titulo, k) => { const t = plano(titulo); return t.includes(k.slice(0, Math.max(4, k.length - 2))) || (BOE_SIN[k] || []).some((s) => t.includes(plano(s.replace(/"/g, "")).slice(0, 6))); };
    const rango = (l) => { const r = plano(l.rango || l.titulo); const i = RANGOS.findIndex((x) => r.startsWith(x)); return i < 0 ? RANGOS.length : i; };
    return leyes.map((l) => ({ ...l, coincidencias: nuc.filter((k) => cubre(l.titulo, k)).length })).filter((l) => l.coincidencias > 0)
      .sort((a, b) => b.coincidencias - a.coincidencias || (plano(a.ambito) === "estatal" ? 0 : 1) - (plano(b.ambito) === "estatal" ? 0 : 1) || rango(a) - rango(b) || (b.anio || 0) - (a.anio || 0))
      .slice(0, max);
  }
  function fusionar(oa, aire, maxOA = 10, maxAIRE = 6) {
    const porDoi = new Map(), out = [];
    oa.slice(0, maxOA).forEach((r) => { out.push(r); if (r.doi) porDoi.set(r.doi, r); });
    let n = 0;
    for (const r of aire) {
      if (r.doi && porDoi.has(r.doi)) { const o = porDoi.get(r.doi); o.tambienEn = "OpenAIRE"; continue; }   // mismo DOI: se queda el de OpenAlex (sin sumar citas)
      if (n++ < maxAIRE) out.push(r);
    }
    return out;
  }
  function porAnio(j, desde = 2000, hasta = 2026) {
    const m = {};
    lista(j && j.group_by).forEach((g) => { const y = parseInt(g.key, 10); if (y >= desde && y <= hasta) m[y] = g.count; });
    const anios = []; for (let y = desde; y <= hasta; y++) anios.push(y);
    return { anios, valores: anios.map((y) => m[y] || 0) };
  }
  function conceptosTop(regs, tema, max = 6) {
    const cuenta = new Map(), nuc = new Set(nucleares(tema));
    regs.forEach((r) => (r.conceptos || []).forEach((c) => { const k = c.trim(); if (k && !nuc.has(plano(k))) cuenta.set(k, (cuenta.get(k) || 0) + 1); }));
    return [...cuenta.entries()].sort((a, b) => b[1] - a[1]).slice(0, max).map(([nombre, n]) => ({ nombre, n }));
  }

  /* ---------- APA 7 ---------- */
  const PARTICULAS = new Set(["de", "del", "la", "las", "los", "van", "von", "da", "di", "du", "le", "y"]);
  function partirNombre(nombre, hispano) {
    const n = String(nombre || "").trim().replace(/\s+/g, " ");
    if (n.includes(",")) { const [ap, nom] = n.split(","); return { apellidos: ap.trim(), nombre: (nom || "").trim() }; }
    const t = n.split(" ");
    if (t.length === 1) return { apellidos: t[0], nombre: "" };
    let falta = hispano && t.length >= 3 ? 2 : 1, k = t.length;   // hispanos: dos apellidos (las partículas no cuentan)
    while (k > 1 && falta > 0) {
      const w = t[k - 1];
      if (/^[A-ZÁÉÍÓÚÑ]\.?$/.test(w)) break;                       // una inicial pertenece al nombre
      k--;
      if (!PARTICULAS.has(w.toLowerCase())) falta--;
    }
    while (k > 1 && PARTICULAS.has(t[k - 1].toLowerCase())) k--;
    return { apellidos: t.slice(k).join(" "), nombre: t.slice(0, k).join(" ") };
  }
  const iniciales = (n) => n.split(/[\s]+/).filter(Boolean).map((p) => p.split("-").map((q) => q.replace(/\./g, "")[0].toUpperCase() + ".").join("-")).join(" ");
  function autoresAPA(autores, hispano) {
    const a = autores.map((x) => { const p = partirNombre(x, hispano); return p.nombre ? `${p.apellidos}, ${iniciales(p.nombre)}` : p.apellidos; });
    if (!a.length) return "";
    if (a.length === 1) return a[0];
    if (a.length <= 20) return a.slice(0, -1).join(", ") + ", & " + a.at(-1);
    return a.slice(0, 19).join(", ") + ", … " + a.at(-1);
  }
  function apa(r, hoy = new Date()) {
    if (r.etiqueta === "ley") return `${r.departamento || "España"}. (${r.anio || "s.f."}). ${r.titulo}. Boletín Oficial del Estado${r.numero ? `, ${r.numero}` : ""}. ${r.eli || r.url}`;
    if (r.serie) return `${r.fuenteNombre}. (${hoy.getFullYear()}). ${r.nombre} (${r.codigo}) [Conjunto de datos]. ${r.url}`;
    const aut = autoresAPA(r.autores || [], r.hispano), enlace = r.doi ? "https://doi.org/" + r.doi : r.url;
    const titulo = `${r.titulo}${r.etiqueta === "pre" ? " [Preprint]" : ""}.`;
    return (aut ? `${aut} (${r.anio || "s.f."}). ${titulo}` : `${titulo} (${r.anio || "s.f."}).`) + (r.revista ? ` ${r.revista}.` : "") + ` ${enlace}`;
  }

  /* ---------- BibTeX ---------- */
  const ascii = (s) => plano(s).replace(/[^a-z0-9]/g, "");
  const escBib = (s) => String(s ?? "").replace(/\\/g, "\\textbackslash{}").replace(/([{}&%$#_])/g, "\\$1").replace(/~/g, "\\textasciitilde{}").replace(/\^/g, "\\textasciicircum{}");
  function bibtex(registros, series = [], hoy = new Date()) {
    const fecha = hoy.toISOString().slice(0, 10), usadas = new Set(), out = [];
    const clave = (base) => { const b = (base || "ref").slice(0, 40); let k = b, i = 0; while (usadas.has(k)) k = b + String.fromCharCode(97 + i++); usadas.add(k); return k; };
    const autoresBib = (lst, hispano) => lst.map((x) => { const p = partirNombre(x, hispano); return p.nombre ? `${escBib(p.apellidos)}, ${escBib(p.nombre)}` : `{${escBib(p.apellidos)}}`; }).join(" and ");
    const campos = (o) => Object.entries(o).filter(([, v]) => v !== "" && v != null).map(([k, v]) => `  ${k} = {${v}}`).join(",\n");
    for (const r of registros) {
      if (r.etiqueta === "ley") {
        out.push(`@misc{${clave(r.id.replace(/-/g, "_"))},\n${campos({ author: `{${escBib(r.departamento || "España")}}`, title: `{${escBib(r.titulo)}}`,
          howpublished: `Boletín Oficial del Estado${r.numero ? ", núm. " + escBib(r.numero) : ""}`, year: r.anio || "", url: r.eli || r.url,
          note: `${escBib(r.id)}. Legislación consolidada vigente. Consultado el ${fecha}` })}\n}`);
        continue;
      }
      const p1 = partirNombre((r.autores || [])[0] || "anon", r.hispano);
      const k = clave(ascii(p1.apellidos.split(" ")[0]) + (r.anio || "sf") + ascii((r.titulo.split(/\s+/).find((w) => w.length > 3) || "")));
      const comun = { author: autoresBib(r.autores || [], r.hispano), title: `{${escBib(r.titulo)}}`, year: r.anio || "", doi: r.doi || "", url: r.doi ? "https://doi.org/" + r.doi : r.url,
        note: `Fuente: ${r.fuente}${r.tambienEn ? " (también en " + r.tambienEn + ")" : ""}. Consultado el ${fecha}${r.citas != null && r.fuente === "OpenAlex" ? `. Citas según OpenAlex: ${r.citas}` : ""}` };
      if (r.etiqueta === "art") out.push(`@article{${k},\n${campos({ ...comun, journal: escBib(r.revista || "") })}\n}`);
      else out.push(`@misc{${k},\n${campos({ ...comun, howpublished: escBib(r.etiqueta === "pre" ? "Preprint / Working paper" + (r.revista ? " · " + r.revista : "") : r.tipo) })}\n}`);
    }
    for (const s of series) {
      out.push(`@misc{${clave(ascii(s.fuenteNombre) + "_" + ascii(s.codigo))},\n${campos({ author: `{${escBib(s.fuenteNombre)}}`, title: `{${escBib(s.nombre)}}`,
        year: hoy.getFullYear(), url: s.url, note: `Conjunto de datos ${escBib(s.codigo)}. Consultado el ${fecha}${s.es ? `. Último valor (España): ${s.es.valor} en ${s.es.periodo}` : ""}` })}\n}`);
    }
    return `% Referencias generadas por el Radar de TFGs · AI Flu Project (UAH) · ${fecha}\n% Codificación: UTF-8. Importable en Zotero, Mendeley y JabRef.\n\n` + out.join("\n\n") + "\n";
  }

  /* ---------- ficha HTML de un registro (todo escapado; enlaces solo http/https) ---------- */
  const fecha = (d) => (d instanceof Date ? d : new Date(d)).toLocaleDateString("es-ES");
  function ficha(r) {
    const cl = { art: "art", pre: "pre", ley: "ley", otro: "otro" }[r.etiqueta] || "otro";
    const meta = r.etiqueta === "ley"
      ? `${escH(r.id)} · ${escH(r.rango)} · ${escH(r.departamento)} · ${escH(r.anio || "")}`
      : `${escH((r.autores || []).slice(0, 3).join(", "))}${(r.autores || []).length > 3 ? " et al." : ""} · ${escH(r.anio || "s.f.")}${r.revista ? " · <i>" + escH(r.revista) + "</i>" : ""}`;
    const url = urlSegura(r.url);
    const enlace = r.doi ? `<a href="https://doi.org/${escH(r.doi)}" target="_blank" rel="noopener">DOI ${escH(r.doi)} ↗</a>`
      : url ? `<a href="${escH(url)}" target="_blank" rel="noopener">Enlace oficial ↗</a>` : "";
    const citas = r.fuente === "OpenAlex" && citasValidas(r.citas) != null ? ` · Citas según OpenAlex: <b>${escH(r.citas)}</b>` : r.fuente === "OpenAIRE" ? " · Citas: no disponibles en OpenAIRE" : "";
    return `<div class="s-ref-item"><span class="s-etiqueta ${cl}">${escH(r.tipo)}</span><span class="s-tit">${escH(r.titulo)}</span>
      <div class="s-meta">${meta}</div><div class="s-meta">${enlace}${enlace ? " · " : ""}Fuente: ${escH(r.fuente)}${r.tambienEn ? " (también en " + escH(r.tambienEn) + ")" : ""} · consultado ${escH(fecha(r.consultado))}${citas}</div></div>`;
  }

  /* ---------- preguntas deterministas (solo con fuentes recuperadas) ---------- */
  function nombreNorma(titulo) {
    const m = /^(Ley Orgánica|Ley|Real Decreto-ley|Real Decreto Legislativo|Real Decreto|Decreto-ley|Decreto|Orden|Resolución)\s+[\w./-]+/i.exec(titulo || "");
    if (!m) return "la normativa vigente";
    return (/^(Ley|Orden|Resolución)/i.test(m[1]) ? "la " : "el ") + m[0];
  }
  function preguntasDeterministas(tema, regs, leyes, series, ambito) {
    const arts = regs.filter((r) => r.etiqueta !== "ley"), t = tema.trim().replace(/\.$/, "");
    const lugar = tokens(tema).some((x) => LUGARES.has(x)) ? "" : ambito === "global" ? " a escala internacional" : " en España y la UE";
    const anios = arts.map((r) => r.anio).filter(Boolean), rango = anios.length ? ` de ${Math.min(...anios)}–${Math.max(...anios)}` : " reciente";
    const P = [];
    if (leyes[0]) P.push({ pregunta: `¿Qué efectos ha tenido ${nombreNorma(leyes[0].titulo)} sobre «${t}»?`, enfoque: "Evaluación de una política pública: comparación antes y después de su entrada en vigor.",
      metodo: `Análisis normativo del BOE (${leyes[0].id}) y contraste con la evidencia empírica recuperada.`, fuentes: [leyes[0].id, arts[0] && arts[0].id].filter(Boolean) });
    const s = series.find((x) => x.es);
    if (s) P.push({ pregunta: `¿Cómo ha evolucionado «${s.nombre.toLowerCase()}» en España frente a ${s.refNombre === "UE-27" ? "la UE-27" : "la media mundial"} y qué relación guarda con «${t}»?`,
      enfoque: "Análisis cuantitativo descriptivo y correlacional con datos oficiales.", metodo: `Series temporales de ${s.fuenteNombre} (${s.codigo}), último dato ${s.es.periodo}.`,
      fuentes: [s.id, arts[1] && arts[1].id].filter(Boolean) });
    if (arts.length) P.push({ pregunta: `¿Qué factores explican «${t}»${lugar} según la literatura${rango}?`,
      enfoque: "Estado de la cuestión y modelo conceptual propio.", metodo: `Revisión sistemática (protocolo PRISMA) a partir de las ${arts.length} fuentes recuperadas.`, fuentes: arts.slice(0, 3).map((r) => r.id) });
    if (P.length < 3 && arts.length > 3) P.push({ pregunta: `¿Coinciden los artículos publicados y los preprints más recientes sobre «${t}»?`, enfoque: "Comparación de resultados entre literatura revisada por pares y working papers.",
      metodo: "Análisis de contenido comparado de los registros etiquetados.", fuentes: arts.slice(3, 5).map((r) => r.id) });
    if (P.length < 3 && arts.length) P.push({ pregunta: `¿Qué propuestas de mejora sobre «${t}» se derivan de la evidencia disponible?`, enfoque: "Estudio de caso aplicado a un entorno cercano (UAH, Alcalá o Madrid).",
      metodo: "Caso de estudio con entrevistas o encuesta propia.", fuentes: arts.slice(0, 2).map((r) => r.id) });
    return P.filter((p) => p.fuentes.length).slice(0, 3);
  }

  /* Cuerpo de POST /api/radar-tfg con los recortes de ESQ.radar (Worker) y RadarIn (servidor_stand.py): un tipo largo de
     OpenAIRE como «Otro (libro, tesis…) (Bachelor thesis)» ya no provoca un 422 */
  const corte = (s, n) => String(s ?? "").slice(0, n);
  function cuerpoRadar(R) {
    return { tema: corte(R.tema, 200), ambito: corte(R.ambito, 20),
      fuentes: R.regs.slice(0, 16).map((r) => ({ id: corte(r.id, 40), tipo: corte(r.tipo, 40), titulo: corte(r.titulo, 380), anio: Number.isInteger(r.anio) ? r.anio : null,
        revista: corte(r.revista, 190), fuente: corte(r.fuente, 30), ...(/^10\.\d{4,9}\/\S{1,100}$/.test(r.doi) ? { doi: r.doi } : {}) })),
      leyes: R.leyes.slice(0, 6).map((l) => ({ id: corte(l.id, 40), titulo: corte(l.titulo, 480), anio: Number.isInteger(l.anio) ? l.anio : null })),
      series: R.series.filter((s) => s.es).slice(0, 6).map((s) => ({ id: corte(s.id, 60), nombre: corte(s.nombre, 200), valor: Number.isFinite(s.es.valor) ? s.es.valor : null,
        periodo: corte(s.es.periodo, 20), fuente: corte(s.fuenteNombre, 40) })) };
  }
  /* Ejemplo de la referencia offline para un tema: exacto o, si falla la red, por palabras clave (raíz de 5 letras) */
  function ejemploDe(tema) {
    const exacto = EJEMPLOS.find((e) => plano(e.tema) === plano(tema));
    if (exacto) return exacto;
    const raices = (x) => new Set(nucleares(x).map((k) => k.slice(0, 5)));
    const mio = raices(tema);
    let mejor = null, max = 0;
    for (const e of EJEMPLOS) {
      const n = [...raices(e.tema)].filter((k) => mio.has(k)).length;
      if (n > max) { max = n; mejor = e; }
    }
    return mejor;
  }

  const API = { EJEMPLOS, SERIES, ETQ, palabrasClave, nucleares, aIngles, consultaBOE, seriesParaTema, parseOpenAlex, parseOpenAIRE, parseBOE, puntuarLeyes,
    fusionar, porAnio, conceptosTop, partirNombre, autoresAPA, apa, bibtex, preguntasDeterministas, nombreNorma, urlSegura, cuerpoRadar, ejemploDe, ficha };
  if (NODE) { module.exports = API; return; }

  /* ======================= Interfaz ======================= */
  const $ = C.$, $$ = C.$$;
  let R = null, consultaActual = 0;

  const urlOA = (params) => [`/api/proxy/openalex/works?${params}`, `https://api.openalex.org/works?${params}`];
  async function openalex(busqueda, ambito, extra) {
    const filtro = "has_doi:true,type:article|preprint|review" + (ambito === "es_ue" ? ",authorships.institutions.country_code:" + EU : "");
    const params = `search=${encodeURIComponent(busqueda)}&filter=${encodeURIComponent(filtro)}&${extra}`;
    const [proxy, directo] = urlOA(params);
    return C.fuente({ clave: "oa:" + params, proxy, directo, opciones: { timeout: 10000 } });
  }
  async function openaire(kw, ambito) {
    const params = `keywords=${encodeURIComponent(kw)}&format=json&size=10${ambito === "es_ue" ? "&country=ES" : ""}`;
    return C.fuente({ clave: "aire:" + params, proxy: `/api/proxy/openaire/publications?${params}`, directo: `https://api.openaire.eu/search/publications?${params}`, opciones: { timeout: 10000 } });
  }
  async function boe(q) {
    const params = `query=${encodeURIComponent(q)}&limit=50`;
    return C.fuente({ clave: "boe:" + q, proxy: `/api/proxy/boe?${params}`, directo: `https://www.boe.es/datosabiertos/api/legislacion-consolidada?${params}`,
      opciones: { timeout: 9000, cabeceras: { Accept: "application/json" } } });
  }
  async function serieOficial(id) {
    const s = SERIES[id], codigo = id.split(":")[1], base = baseSerie(id);
    try {
      if (s.tipo === "eurostat") {
        const r = await C.eurostat(s.ds, s.pref, ["ES", "EU27_2020"], 6);
        if (!r.porGeo.ES) throw new Error("sin dato de España");
        return { ...base, es: C.ultimo(r.porGeo.ES), ref: C.ultimo(r.porGeo.EU27_2020), refNombre: "UE-27", estado: r.estado };
      }
      const q = "format=json&date=2014:2026&per_page=100";
      const r = await C.fuente({ clave: "wb:" + codigo, proxy: `/api/proxy/worldbank/ESP;WLD/${codigo}?${q}`, directo: `https://api.worldbank.org/v2/country/ESP;WLD/indicator/${codigo}?${q}`,
        opciones: { timeout: 9000 }, validar: (d) => { if (!Array.isArray(d) || !Array.isArray(d[1])) throw new Error("Banco Mundial sin datos"); } });
      const por = {};
      r.datos[1].forEach((f) => { if (f.value != null) (por[f.countryiso3code] ||= {})[f.date] = f.value; });
      if (!por.ESP) throw new Error("sin dato de España");
      return { ...base, es: C.ultimo(por.ESP), ref: C.ultimo(por.WLD), refNombre: "Mundo", estado: r.estado };
    } catch (e) {
      return serieOffline(id, base);
    }
  }
  function baseSerie(id) {
    const s = SERIES[id], codigo = id.split(":")[1];
    return { id, codigo, nombre: s.nombre, unidad: s.unidad, serie: true, fuenteNombre: s.tipo === "wb" ? "Banco Mundial" : "Eurostat",
      url: s.tipo === "wb" ? `https://data.worldbank.org/indicator/${codigo}?locations=ES` : `https://ec.europa.eu/eurostat/databrowser/view/${s.ds}/default/table` };
  }
  async function serieOffline(id, base = baseSerie(id)) {
    const off = await C.offline(), o = off && off.series && off.series[id];
    if (o && o.es) return { ...base, es: o.es, ref: o.ue || o.mundo, refNombre: o.ue ? "UE-27" : "Mundo", estado: "offline", fecha: C.fechaOffline(off) };
    return { ...base, es: null, estado: "error" };
  }
  /* Serie con corte de 8 s: si la fuente oficial (Banco Mundial suele tardar) no ha respondido, se usa la referencia offline
     y, si después llega el dato en vivo, alLlegar() lo sustituye */
  const CORTE_SERIES_MS = 8000;
  function serieConCorte(id, alLlegar) {
    const vivo = serieOficial(id);
    let tc;
    const corte = new Promise((ok) => { tc = setTimeout(() => ok(null), CORTE_SERIES_MS); });
    return Promise.race([vivo, corte]).then((r) => {
      clearTimeout(tc);
      if (r) return r;
      vivo.then((v) => { if (v && v.estado !== "error" && v.estado !== "offline") alLlegar(v); }, () => {});
      return serieOffline(id);
    });
  }

  async function analizar() {
    const tema = $("#r-tema").value.trim(), ambito = ($("#r-ambito button.on") || {}).dataset?.v || "es_ue";
    if (tema.length < 3) { $("#r-estado").innerHTML = C.badge("error", "Escribe un tema de al menos 3 letras"); return; }
    const yo = ++consultaActual, t0 = performance.now(), hoy = new Date();
    $("#r-go").disabled = true;
    $("#r-estado").innerHTML = ["OpenAlex", "OpenAIRE", "BOE", "Series oficiales"].map((f) => C.badge("cargando", f + "…")).join("");
    const en = aIngles(tema), principal = ambito === "global" && en ? en : tema;
    const kwAire = ambito === "global" && en ? en : nucleares(tema).join(" ") || tema;
    const sel = "select=id,doi,display_name,publication_year,type,authorships,primary_location,cited_by_count,keywords,topics";
    // Las series (Banco Mundial puede tardar mucho) van aparte: no retrasan publicaciones ni BOE
    const idsSeries = seriesParaTema(tema);
    const tardias = {};                   // datos en vivo que llegan tras el corte, antes de que exista R de esta consulta
    const actualizarSerie = (v) => {
      if (yo !== consultaActual) return;
      if (!R || R.yo !== yo) { tardias[v.id] = v; return; }
      const i = R.series.findIndex((x) => x.id === v.id);
      if (i < 0) return;
      R.series[i] = v; G = null; pintarSeries(); pintarKpis(); dibujarGrafo();
    };
    const seriesP = Promise.all(idsSeries.map((id) => serieConCorte(id, actualizarSerie)));
    const tareas = {
      oa: openalex(principal, ambito, `per-page=12&${sel}`),
      oa2: ambito === "es_ue" && en ? openalex(en, ambito, `per-page=8&${sel}`) : Promise.resolve(null),
      anios: openalex(principal, ambito, "group_by=publication_year"),
      aire: openaire(kwAire, ambito),
      boe: (async () => {
        const q1 = consultaBOE(tema, "y"); if (!q1) return null;
        const r1 = await boe(q1);
        if (parseBOE(r1.datos, hoy).length >= 2 || nucleares(tema).length < 2) return r1;
        const r2 = await boe(consultaBOE(tema, "o"));
        return { ...r2, datos: { data: [...lista(r1.datos && r1.datos.data), ...lista(r2.datos && r2.datos.data)] } };
      })(),
    };
    const claves = Object.keys(tareas), res = await Promise.allSettled(Object.values(tareas));
    if (yo !== consultaActual) return;
    const ok = Object.fromEntries(claves.map((k, i) => [k, res[i].status === "fulfilled" ? res[i].value : null]));
    const err = Object.fromEntries(claves.map((k, i) => [k, res[i].status === "rejected" ? res[i].reason : null]));
    // respaldo offline para los ejemplos (por coincidencia exacta o por palabras clave si falló la red)
    const ej = ejemploDe(tema), off = ej && ["oa", "anios", "aire", "boe"].some((k) => !ok[k]) ? await C.offline() : null, snap = off && off.radar && off.radar[ej.id];
    if (yo !== consultaActual) return;
    const usar = (k, campo) => { if (ok[k] || !snap || !snap[campo]) return; ok[k] = { datos: snap[campo], estado: "offline", consultado: new Date(snap.consultado.replace(" ", "T")) }; };
    usar("oa", "openalex"); usar("anios", "por_anio"); usar("aire", "openaire"); usar("boe", "boe");
    const otroTema = snap && plano(ej.tema) !== plano(tema) && Object.values(ok).some((v) => v?.estado === "offline");
    const aviso = otroTema ? `<strong role="status">⚠️ Los datos bibliográficos y legales de respaldo muestran un ejemplo ilustrativo de otro tema («${escH(ej.tema)}») por coincidencia parcial de palabras.</strong>` : "";
    const fechaDe = (x) => (x && x.consultado ? x.consultado : hoy);
    const oa = ok.oa ? parseOpenAlex(ok.oa.datos, fechaDe(ok.oa)) : [];
    const oa2 = ok.oa2 ? parseOpenAlex(ok.oa2.datos, fechaDe(ok.oa2), "OAen") : [];
    const vistos = new Set(oa.map((r) => r.doi));
    const oaTodos = [...oa, ...oa2.filter((r) => r.doi && !vistos.has(r.doi))];
    const aire = ok.aire ? parseOpenAIRE(ok.aire.datos, fechaDe(ok.aire), ambito) : [];
    const regs = fusionar(oaTodos, aire, 10, 6);
    regs.forEach((r, i) => { if (r.fuente === "OpenAlex") r.id = "OA" + (i + 1); });
    const leyes = ok.boe ? puntuarLeyes(parseBOE(ok.boe.datos, fechaDe(ok.boe)), tema) : [];
    const anios = ok.anios ? porAnio(ok.anios.datos) : null;
    // publicaciones y BOE ya: las series se pintan como «cargando» y se completan en paralelo (corte de 8 s a offline)
    const series = idsSeries.map((id) => ({ ...baseSerie(id), es: null, estado: "cargando" }));
    R = { yo, tema, ambito, regs, leyes, series, anios, temaAnios: otroTema && ok.anios?.estado === "offline" ? ej.tema : tema,
      hoy, fuentes: ok, ms: performance.now() - t0, preguntas: null, origenPreguntas: "" };
    G = null; $("#r-ficha").hidden = true;
    const est = (k, nombre, n) => ok[k] ? C.badge(ok[k].estado, `${nombre}: ${n}${ok[k].estado === "offline" ? " · ref. offline " + C.fechaOffline(off) : ""}`) : C.badge("error", `${nombre}: sin respuesta (${(err[k] && err[k].message) || "error"})`);
    const estados = () => aviso + est("oa", "OpenAlex", oaTodos.length) + est("aire", "OpenAIRE", aire.length) + est("boe", "BOE", leyes.length) +
      R.series.map((s) => C.badge(s.estado === "error" ? "error" : s.estado, `${s.fuenteNombre}: ${s.codigo}`)).join("") + C.badge("vivo", `⏱ ${num(R.ms / 1000, 1)} s`);
    $("#r-estado").innerHTML = estados();
    $("#r-go").disabled = false;
    pintar();
    const listas = await seriesP;
    if (yo !== consultaActual) return;
    listas.forEach((v) => { const i = R.series.findIndex((x) => x.id === v.id); if (i >= 0 && R.series[i].estado === "cargando") R.series[i] = tardias[v.id] || v; });
    G = null; pintarSeries(); pintarKpis(); dibujarGrafo();
    $("#r-estado").innerHTML = estados();
    preguntas();
  }

  function pintarKpis() {
    const { regs, leyes, series, anios } = R;
    const nArt = regs.filter((r) => r.etiqueta === "art").length, nPre = regs.filter((r) => r.etiqueta === "pre").length;
    const cargando = series.some((s) => s.estado === "cargando");
    $("#r-kpis").innerHTML = [[nArt, "Artículos publicados"], [nPre, "Preprints / working papers"], [leyes.length, "Leyes BOE vigentes"],
      [cargando ? "⏳" : series.filter((s) => s.es).length, "Series oficiales"],
      [anios ? num(anios.valores.reduce((a, b) => a + b, 0)) : "—", "Obras en OpenAlex (2000–2026)"]].map(([v, t]) => `<div class="kpi"><b>${v}</b><span>${t}</span></div>`).join("");
  }
  function pintarSeries() {
    $("#r-series").innerHTML = R.series.map((s) => `<div class="s-serie"><span class="small mut">${escH(s.fuenteNombre)} · ${escH(s.codigo)}</span><br>${escH(s.nombre)}
      <b>${s.es ? num(s.es.valor, s.es.valor < 100 ? 1 : 0) + " " + escH(s.unidad) : s.estado === "cargando" ? "⏳" : "—"}</b>
      <span class="small">España${s.es ? " · " + escH(s.es.periodo) : ""}${s.ref ? ` · ${escH(s.refNombre)}: ${num(s.ref.valor, 1)}` : ""}</span><br>
      ${C.badge(s.estado === "error" ? "error" : s.estado, C.ROTULO[s.estado] || s.estado)} <a href="${escH(s.url)}" target="_blank" rel="noopener">ver serie ↗</a></div>`).join("") || `<p class="mut">Sin series sugeridas.</p>`;
  }
  function dibujarAnios() {
    const anios = R && R.anios;
    const cv = $("#r-anios");
    cv.hidden = !anios;
    if (!anios) { cv.getContext("2d").clearRect(0, 0, cv.width, cv.height); return; }
    C.barras(cv, { etiquetas: anios.anios.map(String), valores: anios.valores, resaltar: (i) => anios.anios[i] >= 2024 });
  }
  function pintar() {
    const { regs, leyes, anios } = R;
    $("#r-res").hidden = false;
    pintarKpis();
    dibujarGrafo();
    dibujarAnios();
    if (anios) {
      $("#r-anios-nota").textContent = `Fuente: OpenAlex · obras sobre «${R.temaAnios}» por año de publicación · consultado ${fecha(R.fuentes.anios.consultado)}${R.fuentes.anios.estado === "offline" ? " (referencia offline)" : ""}.`;
    } else { $("#r-anios-nota").textContent = "OpenAlex no respondió: sin recuento por años."; }
    $("#r-lista").innerHTML = [...regs, ...leyes].map(ficha).join("") || `<p class="mut">No se encontraron fuentes. Prueba con otras palabras o con el ámbito Global.</p>`;
    pintarSeries();
  }

  /* ---------- grafo táctil ---------- */
  let G = null;
  function construirGrafo() {
    const { tema, regs, leyes, series } = R, con = conceptosTop(regs, tema, 6);
    const nodos = [{ id: "tema", tipo: "tema", etiqueta: tema, x: 0.5, y: 0.5, fijo: true }], aristas = [];
    con.forEach((c, i) => { const a = (i / Math.max(1, con.length)) * Math.PI * 2; nodos.push({ id: "c" + i, tipo: "concepto", etiqueta: c.nombre, n: c.n, x: 0.5 + 0.22 * Math.cos(a), y: 0.5 + 0.22 * Math.sin(a) }); aristas.push(["tema", "c" + i]); });
    regs.slice(0, 14).forEach((r, i) => {
      const a = i * 2.39996; nodos.push({ id: r.id, tipo: r.etiqueta === "pre" ? "pre" : "art", etiqueta: r.titulo, reg: r, x: 0.5 + 0.38 * Math.cos(a), y: 0.5 + 0.38 * Math.sin(a) });
      const enlaces = con.map((c, k) => ((r.conceptos || []).some((x) => x === c.nombre) ? "c" + k : null)).filter(Boolean);
      (enlaces.length ? enlaces : ["tema"]).forEach((d) => aristas.push([d, r.id]));
    });
    leyes.slice(0, 5).forEach((l, i) => { nodos.push({ id: l.id, tipo: "ley", etiqueta: l.titulo, reg: l, x: 0.15 + 0.7 * (i / 4 || 0), y: 0.92 }); aristas.push(["tema", l.id]); });
    series.filter((s) => s.es).forEach((s, i) => { nodos.push({ id: s.id, tipo: "serie", etiqueta: s.nombre, reg: s, x: 0.08 + 0.84 * (i / 2 || 0), y: 0.08 }); aristas.push(["tema", s.id]); });
    const idx = new Map(nodos.map((n, i) => [n.id, i])), E = aristas.map(([a, b]) => [idx.get(a), idx.get(b)]).filter(([a, b]) => a != null && b != null);
    for (let it = 0; it < 320; it++) {                       // disposición por fuerzas (sin librerías)
      const f = nodos.map(() => [0, 0]);
      for (let i = 0; i < nodos.length; i++) for (let j = i + 1; j < nodos.length; j++) {
        let dx = nodos[i].x - nodos[j].x, dy = nodos[i].y - nodos[j].y, d2 = dx * dx + dy * dy + 1e-4;
        const k = 0.0009 / d2; f[i][0] += dx * k; f[i][1] += dy * k; f[j][0] -= dx * k; f[j][1] -= dy * k;
      }
      E.forEach(([a, b]) => { const dx = nodos[b].x - nodos[a].x, dy = nodos[b].y - nodos[a].y, d = Math.hypot(dx, dy) + 1e-6, k = (d - 0.17) * 0.06; f[a][0] += (dx / d) * k; f[a][1] += (dy / d) * k; f[b][0] -= (dx / d) * k; f[b][1] -= (dy / d) * k; });
      nodos.forEach((n, i) => { if (n.fijo) return; f[i][0] += (0.5 - n.x) * 0.004; f[i][1] += (0.5 - n.y) * 0.004; n.x = C.clamp(n.x + C.clamp(f[i][0], -0.02, 0.02), 0.05, 0.95); n.y = C.clamp(n.y + C.clamp(f[i][1], -0.02, 0.02), 0.06, 0.94); });
    }
    G = { nodos, E, sel: null };
  }
  const COL = { tema: "#ffd23f", concepto: "#a78bfa", art: "#38e1ff", pre: "#ff8fd8", ley: "#ffb020", serie: "#3ddc97" };
  const corta = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
  function dibujarGrafo() {
    if (!G) construirGrafo();
    const cv = $("#r-grafo"), lz = C.lienzo(cv);
    if (!lz) return;                                  // oculto: se redibuja en el próximo «resize»
    const { g, W, H } = lz, P = (n) => [n.x * W, n.y * H];
    g.lineWidth = 1;
    G.E.forEach(([a, b]) => { const [x1, y1] = P(G.nodos[a]), [x2, y2] = P(G.nodos[b]); const on = G.sel != null && (a === G.sel || b === G.sel); g.strokeStyle = on ? "rgba(255,255,255,.75)" : "rgba(159,176,214,.22)"; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); });
    G.nodos.forEach((n, i) => {
      const [x, y] = P(n), r = radio(n), sel = i === G.sel;
      g.fillStyle = COL[n.tipo]; g.strokeStyle = sel ? "#fff" : "#070a14"; g.lineWidth = sel ? 3 : 1.5; g.beginPath();
      if (n.tipo === "ley") g.rect(x - r, y - r, 2 * r, 2 * r);
      else if (n.tipo === "serie") { g.moveTo(x, y - r - 2); g.lineTo(x + r + 2, y); g.lineTo(x, y + r + 2); g.lineTo(x - r - 2, y); g.closePath(); }
      else g.arc(x, y, r, 0, 7);
      g.fill(); g.stroke();
      if (n.tipo === "tema" || n.tipo === "concepto" || sel) {
        g.font = n.tipo === "tema" ? "bold 14px system-ui" : "12px system-ui"; g.textAlign = "center";
        const t = corta(n.etiqueta, n.tipo === "tema" ? 34 : 26), w = g.measureText(t).width;
        const lx = C.clamp(x, w / 2 + 6, W - w / 2 - 6), ly = y + r + 20 > H ? y - r - 20 : y + r + 3;   // la etiqueta no se sale del lienzo
        g.fillStyle = "rgba(7,10,20,.78)"; g.fillRect(lx - w / 2 - 4, ly, w + 8, 17);
        g.fillStyle = "#eef2ff"; g.fillText(t, lx, ly + 13);
      } else if (n.tipo === "ley") { g.font = "bold 10px system-ui"; g.fillStyle = "#221a00"; g.textAlign = "center"; g.fillText("§", x, y + 4); }
    });
    $("#r-leyenda").innerHTML = [["tema", "Tu tema"], ["concepto", "Concepto clave"], ["art", "Artículo publicado"], ["pre", "Preprint / WP"], ["ley", "Ley BOE", "cuad"], ["serie", "Serie oficial", "rombo"]]
      .map(([k, t, f]) => `<span><i class="${f || ""}" style="background:${COL[k]}"></i>${t}</span>`).join("");
  }
  const radio = (n) => (n.tipo === "tema" ? 22 : n.tipo === "concepto" ? 10 + Math.min(8, 2 * (n.n || 1)) : 8);
  function tocarGrafo(e) {
    if (!G) return;
    const cv = $("#r-grafo"), r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    let mejor = null, dm = 1e9;
    G.nodos.forEach((n, i) => { const d = Math.hypot(n.x * r.width - x, n.y * r.height - y); if (d < radio(n) + 12 && d < dm) { dm = d; mejor = i; } });
    G.sel = mejor; dibujarGrafo();
    const f = $("#r-ficha");
    if (mejor == null) { f.hidden = true; return; }
    const n = G.nodos[mejor];
    let html = `<button class="s-cerrar" aria-label="Cerrar">×</button>`;
    if (n.tipo === "tema") html += `<b>${escH(R.tema)}</b><br>${R.regs.length} fuentes académicas, ${R.leyes.length} leyes BOE y ${R.series.length} series oficiales recuperadas en ${num(R.ms / 1000, 1)} s.`;
    else if (n.tipo === "concepto") {
      const rel = R.regs.filter((r2) => (r2.conceptos || []).includes(n.etiqueta));
      html += `<b>Concepto: ${escH(n.etiqueta)}</b><br>Aparece en ${rel.length} fuente(s):<ul>${rel.slice(0, 5).map((r2) => `<li>${escH(corta(r2.titulo, 90))} (${r2.anio || "s.f."})</li>`).join("")}</ul>`;
    } else if (n.tipo === "serie") {
      const s = n.reg; html += `<span class="s-etiqueta" style="background:#3ddc97;color:#002">Serie oficial</span><b>${escH(s.nombre)}</b><br>${escH(s.fuenteNombre)} (${escH(s.codigo)}): España ${num(s.es.valor, 1)} ${escH(s.unidad)} en ${escH(s.es.periodo)}${s.ref ? `; ${escH(s.refNombre)} ${num(s.ref.valor, 1)}` : ""}.<br><a href="${escH(s.url)}" target="_blank" rel="noopener">Ver la serie ↗</a>`;
    } else html += ficha(n.reg);
    f.innerHTML = html; f.hidden = false;
    $(".s-cerrar", f).onclick = (ev) => { ev.stopPropagation(); f.hidden = true; G.sel = null; dibujarGrafo(); };
  }

  /* ---------- preguntas de investigación ---------- */
  async function preguntas() {
    const yo = consultaActual, det = preguntasDeterministas(R.tema, R.regs, R.leyes, R.series, R.ambito);
    const pintarP = (lst, origen) => {
      const todos = new Map([...R.regs, ...R.leyes, ...R.series].map((x) => [x.id, x]));
      $("#r-preguntas").innerHTML = lst.map((p, i) => `<div class="s-pregunta"><b>${i + 1}. ${escH(p.pregunta)}</b><div class="small">🎯 ${escH(p.enfoque)}</div><div class="small">🛠 ${escH(p.metodo)}</div>
        <div>${p.fuentes.map((id) => { const x = todos.get(id); return `<span class="s-ref" title="${escH(x ? x.titulo || x.nombre : id)}">${escH(id)}${x && x.anio ? " · " + x.anio : ""}</span>`; }).join("")}</div></div>`).join("") || `<p class="mut">No hay fuentes suficientes para proponer preguntas: prueba otro tema.</p>`;
      $("#r-ia-modo").innerHTML = origen;
      R.preguntas = lst; R.origenPreguntas = origen;
    };
    if (!det.length) { pintarP([], ""); return; }
    $("#r-preguntas").innerHTML = `<p class="s-pensando">🤖 Proponiendo preguntas a partir de tus fuentes…</p>`;
    const cuerpo = cuerpoRadar(R);
    const completar = (ia) => { const extra = det.filter((d) => !ia.some((p) => p.pregunta === d.pregunta)); return [...ia, ...extra].slice(0, 3); };
    const r = await C.iaPost("/api/radar-tfg", cuerpo, { alTardar: (j) => { if (j && yo === consultaActual) pintarP(completar(j.resultado.preguntas), C.origenIA(j) + " · basado solo en las fuentes recuperadas"); } });
    if (yo !== consultaActual) return;
    if (r.modo === "ia") pintarP(completar(r.j.resultado.preguntas), C.origenIA(r.j) + " · basado solo en las fuentes recuperadas");
    else pintarP(det, (C.RESPALDO[r.modo] || C.RESPALDO.error) + " Preguntas construidas solo con las fuentes recuperadas.");
  }

  async function iniciar() {
    $("#r-ejemplos").innerHTML = EJEMPLOS.map((e) => `<button class="s-chip" data-ej="${e.id}">${escH(e.tema)}</button>`).join("");
    C.segmento($("#r-ambito"), () => {});
    $("#r-ejemplos").addEventListener("click", (e) => {
      const b = e.target.closest("[data-ej]"); if (!b) return;
      const ej = EJEMPLOS.find((x) => x.id === b.dataset.ej);
      $("#r-tema").value = ej.tema;
      $$("#r-ambito button").forEach((x) => x.classList.toggle("on", x.dataset.v === ej.ambito));
      analizar();
    });
    $("#r-go").onclick = analizar;
    $("#r-tema").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); analizar(); } });
    $("#r-grafo").addEventListener("pointerdown", tocarGrafo);
    $("#r-apa").onclick = async () => {
      if (!R) return;
      const txtAPA = [...R.regs, ...R.leyes, ...R.series.filter((s) => s.es)].map((r) => apa(r, R.hoy)).sort((a, b) => a.localeCompare(b, "es")).join("\n\n");
      const ok = await C.copiar(txtAPA);
      C.aviso($("#r-ia-modo"), ok ? "✅ Referencias en APA 7 copiadas al portapapeles." : "No se pudo copiar: mantén pulsado para copiar manualmente.");
    };
    $("#r-bib").onclick = () => { if (R) C.descargar("referencias.bib", bibtex([...R.regs, ...R.leyes], R.series.filter((s) => s.es), R.hoy), "application/x-bibtex;charset=utf-8"); };
    let retardoResize;
    root.addEventListener("resize", () => {
      if (G) dibujarGrafo();
      clearTimeout(retardoResize); retardoResize = setTimeout(dibujarAnios, 150);   // #r-anios también (móvil girado)
    });
    if (C.OPC.demo && !R) { $("#r-tema").value = EJEMPLOS[0].tema; analizar(); }
  }
  C.radar = iniciar;
  Object.assign(C, { RADAR: API });
})(typeof window !== "undefined" ? window : globalThis);
