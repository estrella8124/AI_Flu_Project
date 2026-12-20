/* TokenDiet + Contador de tokens para Gemini · motor genérico (sin DOM ni red)
   ==========================================================================
   Ingeniería genérica de compresión para enviar a Gemini cualquier CSV, Excel, JSON o texto de cualquier carrera
   gastando el mínimo de tokens sin perder información:
   - Tablas: detección de la cabecera real, números y fechas guardados como texto, decimales, leyenda de textos
     repetidos, columnas constantes en una nota, filas duplicadas, y por tabla: elegir/quitar columnas, filtrar por
     cualquier columna/valor, ordenar y limitar filas (primeras o al azar).
   - Documentos: cabeceras, pies y números de página repetidos fuera, líneas partidas unidas, modo ultra-compacto.
   - Partes que caben en tu plan de Gemini (cada parte repite cabecera, notas y leyendas), resumen estadístico exacto
     sobre el 100 % de las filas, ranking de lo que más ocupa y mensajes listos para copiar (Método A: todas las partes
     en un chat · Método B: parte por parte con conteos y sumas) o para un cuaderno (fuentes).
   Todo se calcula en el dispositivo. Se usa en la web (window.TokenDiet) y en Node (tests_stand/tokendiet.test.cjs). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.TokenDiet = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  /* ============================================================ formato y utilidades */
  const fmtInt = (n) => { const r = Math.round(Number(n) || 0); return (r < 0 ? "-" : "") + String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); };
  function fmtTokens(n) {
    n = Number(n) || 0;
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace(".", ",") + " M";
    if (n >= 1e4) return Math.round(n / 1e3) + " mil";
    if (n >= 1e3) return (n / 1e3).toFixed(1).replace(".", ",") + " mil";
    return String(Math.round(n));
  }
  const fmtKB = (bytes) => (bytes < 1024 ? bytes + " B" : bytes < 1048576 ? (bytes / 1024).toFixed(1).replace(".", ",") + " KB" : (bytes / 1048576).toFixed(1).replace(".", ",") + " MB");
  const plural = (n, uno, varios) => `${fmtInt(n)} ${n === 1 ? uno : varios}`;
  const forma = (filas, cols) => `${plural(filas, "fila", "filas")} × ${plural(cols, "columna", "columnas")}`;
  const plano = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  // conserva los signos con significado (+3 frente a -3, 5 % frente a 5, 10 € o #etiqueta)
  const paraBuscar = (s) => plano(s).replace(/[^\p{L}\p{N}\s+\-%€#]/gu, " ").replace(/\s+/g, " ").trim();
  const bytesUtf8 = (s) => new TextEncoder().encode(String(s)).length;
  const corto = (s, n = 40) => (s.length <= n ? s : s.slice(0, n - 1) + "…");
  function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function mediana(a) { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : NaN; }

  /* ============================================================ planes de Gemini */
  // Memoria (ventana de contexto) publicada para la app de Gemini y tamaño recomendado por parte (deja sitio a tu
  // pregunta, la respuesta y el historial). fuentes: fuentes por cuaderno, aproximado según el plan.
  const PLANES = {
    gratis: { etiqueta: "Gemini gratis · 32 mil", contexto: 32000, parte: 20000, fuentes: 50,
      ayuda: "La memoria del chat es pequeña: casi siempre necesitarás el resumen estadístico, quitar columnas o una muestra." },
    plus: { etiqueta: "Google AI Plus · 128 mil", contexto: 128000, parte: 80000, fuentes: 100, ayuda: "" },
    pro: { etiqueta: "Google AI Pro / Ultra · 1 M", contexto: 1000000, parte: 250000, fuentes: 300, ayuda: "" },
    studio: { etiqueta: "Google AI Studio / API · 1 M", contexto: 1000000, parte: 500000, fuentes: 0, ayuda: "" },
    personalizado: { etiqueta: "Personalizado", contexto: 128000, parte: 60000, fuentes: 50, ayuda: "" },
  };
  const PARTE_CUADERNO = 200000;           // tamaño por parte cuando se suben como fuentes de un cuaderno
  const COMODIDAD_CUADERNO = 1000000;      // por encima, Gemini no siempre revisa todas las filas de las fuentes
  // Reglas multimodales documentadas por Google (por página de PDF, tesela de imagen y segundo de vídeo/audio)
  const MULTIMEDIA = { pagina_pdf: 258, tesela: 258, video_s: 263, audio_s: 32 };

  /* ============================================================ estimación local de tokens */
  // Google no publica el tokenizador de Gemini para usarlo en local. Heurística calibrada para Gemini (SentencePiece):
  // ~4,2 letras por token, cada dígito es un token, signos ~0,8, saltos de línea ~0,6, CJK y emojis ~1 por carácter.
  // MARGEN: se redondea hacia arriba (mejor que sobre sitio a que Gemini falle). El recuento exacto lo da countTokens.
  const MARGEN = 1.10;
  function tokensBrutos(texto) {
    if (!texto) return 0;
    const len = texto.length, MUESTRA = 400000;
    let s = texto;
    if (len > MUESTRA) {                              // textos enormes: 4 ventanas repartidas y extrapolación
      const tr = MUESTRA / 4;
      s = "";
      for (let i = 0; i < 4; i++) { const ini = Math.floor((len - tr) * (i / 3)); s += texto.slice(ini, ini + tr); }
    }
    let letras = 0, digitos = 0, signos = 0, espacios = 0, saltos = 0, anchos = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if ((c >= 65 && c <= 90) || (c >= 97 && c <= 122) || (c >= 192 && c <= 591)) letras++;
      else if (c >= 48 && c <= 57) digitos++;
      else if (c === 32 || c === 9) espacios++;
      else if (c === 10 || c === 13) saltos++;
      else if (c >= 0x2e80 || (c >= 0xd800 && c <= 0xdbff)) anchos++;
      else signos++;
    }
    const t = letras / 4.2 + digitos + signos * 0.8 + saltos * 0.6 + espacios * 0.03 + anchos;
    return Math.max(1, t * (len / s.length));
  }
  const estimarTokens = (texto) => (texto ? Math.ceil(tokensBrutos(texto) * MARGEN) : 0);
  const tokensPorCaracter = (texto) => (texto ? estimarTokens(texto) / texto.length : 0.3);

  /* ============================================================ codificación */
  // Doble codificación típica (UTF-8 leído como Windows-1252): «CÃ³digo» -> «Código»
  const MOJIBAKE = /Ã[¡©­³º±‘‰“”œŸ¼]|Â[¿¡ºª]|â‚¬/g;
  const A_CP1252 = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88,
    0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94,
    0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
  function repararMojibake(t) {
    if (!t || !/[ÃÂâ]/.test(t)) return t;
    const antes = (t.match(MOJIBAKE) || []).length;
    if (!antes) return t;
    const bytes = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i), b = c <= 0xff ? c : A_CP1252[c];
      if (b === undefined) return t;
      bytes[i] = b;
    }
    let r;
    try { r = new TextDecoder("utf-8", { fatal: true }).decode(bytes); } catch (e) { return t; }
    return (r.match(MOJIBAKE) || []).length < antes ? r : t;
  }
  /* Bytes -> texto: UTF-8 (sin BOM) y, si no es UTF-8 válido, Windows-1252 (Excel español) */
  function decodificar(bytes) {
    const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    try { return { texto: repararMojibake(new TextDecoder("utf-8", { fatal: true }).decode(u8).replace(/^﻿/, "")), codificacion: "UTF-8" }; }
    catch (e) { return { texto: repararMojibake(new TextDecoder("windows-1252").decode(u8)), codificacion: "Windows-1252" }; }
  }

  /* ============================================================ fechas sin zona horaria */
  class Fecha {
    constructor(y, m, d, h = 0, mi = 0, s = 0) { Object.assign(this, { y, m, d, h, mi, s }); }
    static desdeDate(dt) {      // SheetJS (cellDates): hora local; se redondea al segundo
      const t = new Date(dt.getTime() + 500);
      return new Fecha(t.getFullYear(), t.getMonth() + 1, t.getDate(), t.getHours(), t.getMinutes(), t.getSeconds());
    }
    get medianoche() { return !this.h && !this.mi && !this.s; }
    clave() { return ((((this.y * 100 + this.m) * 100 + this.d) * 100 + this.h) * 100 + this.mi) * 100 + this.s; }
    texto() {
      const p = (n) => String(n).padStart(2, "0"), dia = `${String(this.y).padStart(4, "0")}-${p(this.m)}-${p(this.d)}`;
      if (this.medianoche) return dia;
      return this.s ? `${dia} ${p(this.h)}:${p(this.mi)}:${p(this.s)}` : `${dia} ${p(this.h)}:${p(this.mi)}`;
    }
  }
  const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?)?$/;
  const DMA = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?: (\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
  function leerFecha(s) {
    let m = ISO.exec(s), y, mo, d, h, mi, se;
    if (m) [y, mo, d, h, mi, se] = [m[1], m[2], m[3], m[4], m[5], m[6]].map((x) => +(x || 0));
    else if ((m = DMA.exec(s))) [d, mo, y, h, mi, se] = [m[1], m[2], m[3], m[4], m[5], m[6]].map((x) => +(x || 0));
    else return null;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (mo < 1 || mo > 12 || dt.getUTCDate() !== d || h > 23 || mi > 59 || se > 59) return null;
    return new Fecha(y, mo, d, h, mi, se);
  }

  /* ============================================================ CSV */
  function contarFuera(linea, sep) { let n = 0, q = false; for (const c of linea) { if (c === '"') q = !q; else if (c === sep && !q) n++; } return n; }
  /* Separador: el que da el mismo nº de campos en casi todas las líneas. Si varios son coherentes, prioridad
     tabulador > punto y coma > coma > barra (un CSV español con «;» lleva comas decimales dentro de los números). */
  function detectarSeparador(texto) {
    const lineas = String(texto).split(/\r?\n/).filter((l) => l.trim()).slice(0, 50);
    const stats = [];
    for (const sep of ["\t", ";", ",", "|"]) {
      const cuentas = lineas.map((l) => contarFuera(l, sep)), frec = new Map();
      for (const c of cuentas) if (c > 0) frec.set(c, (frec.get(c) || 0) + 1);
      if (!frec.size) continue;
      const [moda, veces] = [...frec.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0];
      stats.push({ sep, moda, coherencia: veces / cuentas.length });
    }
    const buenos = stats.filter((x) => x.coherencia >= 0.9);
    if (buenos.length) return buenos[0].sep;
    stats.sort((a, b) => b.coherencia - a.coherencia || b.moda - a.moda);
    return stats.length ? stats[0].sep : ",";
  }
  /* CSV con comillas (RFC 4180): devuelve filas de textos */
  function leerCsv(texto, sep = ",") {
    const filas = [], n = texto.length;
    let fila = [], i = 0;
    const hastaFin = (j) => { let k = j; while (k < n && texto[k] !== sep && texto[k] !== "\n" && texto[k] !== "\r") k++; return k; };
    while (i < n) {
      if (texto[i] === '"') {
        let j = i + 1, campo = "";
        for (;;) {
          const k = texto.indexOf('"', j);
          if (k < 0) { campo += texto.slice(j); j = n; break; }
          campo += texto.slice(j, k);
          if (texto[k + 1] === '"') { campo += '"'; j = k + 2; continue; }
          j = k + 1; break;
        }
        const fin = hastaFin(j);
        fila.push(campo + texto.slice(j, fin)); i = fin;
      } else { const fin = hastaFin(i); fila.push(texto.slice(i, fin)); i = fin; }
      if (i >= n) break;
      if (texto[i] === sep) { i++; if (i === n) fila.push(""); continue; }
      filas.push(fila); fila = [];
      i += texto[i] === "\r" && texto[i + 1] === "\n" ? 2 : 1;
    }
    if (fila.length) filas.push(fila);
    const ancho = filas.reduce((a, f) => Math.max(a, f.length), 0);
    for (const f of filas) while (f.length < ancho) f.push("");
    return filas;
  }
  function campoCsv(v, sep = ",") {
    const s = String(v);
    return s === "" || !(s.includes(sep) || s.includes('"') || s.includes("\n") || s.includes("\r") || s !== s.trim()) ? s : '"' + s.replace(/"/g, '""') + '"';
  }
  const lineaCsv = (valores) => valores.map((v) => campoCsv(v)).join(",");

  /* ============================================================ celdas */
  const esVacio = (v) => v === null || v === undefined || (typeof v === "number" && Number.isNaN(v)) || (typeof v === "string" && v.trim() === "");
  function redondear(v, dec) { const r = Number(Math.round(Number(v + "e" + dec)) + "e-" + dec); return Number.isFinite(r) ? r : Math.round(v * 10 ** dec) / 10 ** dec; }
  /* Número con los mínimos caracteres: dec = null -> 15 cifras significativas (lo que enseña Excel: quita el ruido
     124.89999999999999 -> 124.9); dec = N -> N decimales sin ceros finales. Un valor pequeño que el redondeo dejaría
     en 0 (p. ej. un p-valor 0.00003) conserva 3 cifras significativas. */
  function fmtNumero(v, dec) {
    if (!Number.isFinite(v)) return Number.isNaN(v) ? "" : v > 0 ? "inf" : "-inf";
    if (v === 0) return "0";
    if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v);
    let t;
    if (dec === null || dec === undefined) t = String(Number(v.toPrecision(15)));
    else {
      const r = redondear(v, dec);
      if (r === 0) return String(Number(v.toPrecision(3)));
      t = r.toFixed(dec);
      if (t.includes(".")) t = t.replace(/0+$/, "").replace(/\.$/, "");
    }
    return t === "-0" || t === "" ? "0" : t;
  }
  function fmtCelda(v, dec) {
    if (esVacio(v)) return "";
    if (typeof v === "number") return fmtNumero(v, dec);
    if (typeof v === "boolean") return v ? "true" : "false";
    if (v instanceof Fecha) return v.texto();
    if (typeof v === "object") return JSON.stringify(v);
    return repararMojibake(String(v).replace(/\s+/g, " ").trim());
  }
  /* Texto «crudo» de una celda para medir el ANTES (exportar la hoja tal cual) */
  const crudoCelda = (v) => (esVacio(v) ? "" : v instanceof Fecha ? v.texto() : typeof v === "object" ? JSON.stringify(v) : String(v));

  /* ============================================================ tablas */
  // sin ceros a la izquierda: «00123» sigue siendo un código; notación científica opcional (1.2e-06)
  const NUM = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;
  const NUM_COMA = /^-?(?:0|[1-9]\d*)(?:,\d+)?(?:[eE][+-]?\d+)?$/;
  const MILES_ES = /^-?[1-9]\d{0,2}(?:\.\d{3})+$/;          // entero con miles a la española: 1.234 o 12.345.678
  const NUM_MILES = /^-?[1-9]\d{0,2}(?:\.\d{3})+(?:,\d+)?$/;
  const esTextoPuro = (v) => typeof v === "string" && !NUM.test(v) && !NUM_COMA.test(v) && !leerFecha(v);

  /* Cabecera real aunque haya títulos encima: [posición de la cabecera o null, posición donde empiezan los datos] */
  function detectarCabecera(rejilla) {
    const n = rejilla.length;
    if (!n) return [null, 0];
    const llenas = rejilla.map((f) => f.reduce((a, v) => a + (esVacio(v) ? 0 : 1), 0));
    for (let pos = 0; pos < Math.min(n, 30); pos++) {
      if (!llenas[pos]) continue;
      const sig = llenas.slice(pos + 1, pos + 21), tipico = sig.length ? mediana(sig) : llenas[pos];
      if (llenas[pos] < Math.max(1, 0.8 * tipico)) continue;          // fila demasiado vacía: título o comentario
      const valores = rejilla[pos].filter((v) => !esVacio(v));
      if (n > 1 && valores.filter(esTextoPuro).length >= 0.8 * valores.length) return [pos, pos + 1];
      return [null, pos];
    }
    return [null, 0];
  }
  function nombresColumnas(valores) {
    const vistos = new Map();
    return valores.map((v, i) => {
      let nombre = esVacio(v) ? "" : fmtCelda(v, null);
      if (!nombre) nombre = `col_${i + 1}`;
      const k = (vistos.get(nombre) || 0) + 1;
      vistos.set(nombre, k);
      return k === 1 ? nombre : `${nombre}_${k}`;
    });
  }
  /* Números y fechas guardados como texto -> valores reales (toda la columna o nada) */
  function convertirTexto(valores, comaDecimal) {
    const textos = valores.filter((v) => !esVacio(v));
    if (!textos.length || !textos.every((v) => typeof v === "string" || typeof v === "number")) return null;
    const soloTexto = textos.filter((v) => typeof v === "string");
    if (!soloTexto.length) return null;
    if (soloTexto.length === textos.length) {
      const fechas = soloTexto.map(leerFecha);
      if (fechas.every(Boolean)) { let i = 0; return valores.map((v) => (esVacio(v) ? null : fechas[i++])); }
    }
    const conComa = comaDecimal && soloTexto.some((s) => s.includes(","));
    // separador «;» o tabulador (Excel en español) sin comas: si TODOS los valores con punto tienen forma de miles,
    // el punto es de miles (1.234 = mil doscientos treinta y cuatro), nunca un decimal que divida entre 1.000
    const conPunto = soloTexto.filter((s) => s.includes("."));
    const milesSinComa = comaDecimal && !conComa && conPunto.length > 0 && conPunto.every((s) => MILES_ES.test(s));
    const aNumero = (s) => {
      if (conComa) {
        if (NUM_COMA.test(s)) return +s.replace(",", ".");
        if (NUM_MILES.test(s)) return +s.replace(/\./g, "").replace(",", ".");
        return null;
      }
      if (milesSinComa && MILES_ES.test(s)) return +s.replace(/\./g, "");
      if (!NUM.test(s)) return null;
      if (!s.includes(".") && s.replace(/[eE].*$/, "").replace("-", "").length > 15) return null;   // IBAN, códigos largos: perderían precisión
      return +s;
    };
    const out = [];
    for (const v of valores) {
      if (esVacio(v)) { out.push(null); continue; }
      if (typeof v === "number") { out.push(v); continue; }
      const n = aNumero(v);
      if (n === null || !Number.isFinite(n)) return null;
      out.push(n);
    }
    return out;
  }
  function tipoColumna(valores) {
    const v = valores.filter((x) => !esVacio(x));
    if (!v.length) return "vacia";
    if (v.every((x) => typeof x === "number")) return "numero";
    if (v.every((x) => x instanceof Fecha)) return "fecha";
    if (v.every((x) => typeof x === "boolean")) return "bool";
    return "texto";
  }
  /* «Antes»: tokens de exportar la hoja tal cual a CSV (muestra repartida si es muy grande) */
  function lineaBase(rejilla) {
    const n = rejilla.length;
    if (!n) return { tokens: 0, vista: "" };
    const linea = (f) => lineaCsv(f.map(crudoCelda));
    const vista = rejilla.slice(0, 40).map(linea).join("\n");
    if (n <= 5000) return { tokens: estimarTokens(rejilla.map(linea).join("\n")), vista };
    const idx = [...new Set(Array.from({ length: 3000 }, (_, i) => Math.round((i * (n - 1)) / 2999)))];
    return { tokens: Math.round((estimarTokens(idx.map((i) => linea(rejilla[i])).join("\n")) * n) / idx.length), vista };
  }

  /* Rejilla (filas de celdas: texto, número, booleano, Fecha o null) -> tabla limpia y tipada */
  function tablaDesdeRejilla(hoja, rejilla, { detectar = true, comaDecimal = false } = {}) {
    const filasOriginales = rejilla.length, colsOriginales = rejilla.reduce((a, f) => Math.max(a, f.length), 0);
    const base = lineaBase(rejilla);
    let g = rejilla.map((f) => Array.from({ length: colsOriginales }, (_, j) => {
      const v = f[j];
      if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : Fecha.desdeDate(v);
      if (typeof v === "string") { const s = v.replace(/\s+/g, " ").trim(); return s === "" ? null : s; }
      return esVacio(v) ? null : v;
    }));
    g = g.filter((f) => f.some((v) => v !== null));
    let usadas = Array.from({ length: colsOriginales }, (_, j) => g.some((f) => f[j] !== null));
    g = g.map((f) => f.filter((_, j) => usadas[j]));
    const notas = [], info = [];
    const vacia = { hoja, columnas: [], filas: [], tipos: [], notas, info, filasOriginales, colsOriginales, tokensBase: base.tokens, vistaBase: base.vista };
    if (!g.length || !g[0].length) return vacia;
    let columnas, datos;
    if (detectar) {
      const [cab, inicio] = detectarCabecera(g);
      if (inicio > 0) {
        const textos = g.slice(0, cab === null ? inicio : cab).map((f) => f.filter((v) => v !== null).map((v) => fmtCelda(v, null)).join(" ")).filter(Boolean);
        if (textos.length) notas.push("Texto encima de la tabla: " + textos.join(" / "));
      }
      columnas = cab === null ? g[0].map((_, j) => `col_${j + 1}`) : nombresColumnas(g[cab]);
      datos = g.slice(inicio);
    } else { columnas = nombresColumnas(g[0]); datos = g.slice(1); }
    datos = datos.filter((f) => f.some((v) => v !== null));
    usadas = columnas.map((_, j) => datos.some((f) => f[j] !== null));
    columnas = columnas.filter((_, j) => usadas[j]);
    datos = datos.map((f) => f.filter((_, j) => usadas[j]));
    // números y fechas guardados como texto
    for (let j = 0; j < columnas.length; j++) {
      const conv = convertirTexto(datos.map((f) => f[j]), comaDecimal);
      if (conv) datos.forEach((f, i) => { f[j] = conv[i]; });
    }
    // columnas sin nombre que solo numeran las filas (1, 2, 3…)
    const numeracion = [];
    columnas.forEach((c, j) => {
      if (!/^col_\d+$/.test(c) || datos.length < 3) return;
      const v = datos.map((f) => f[j]);
      if (v.every((x, i) => typeof x === "number" && x === v[0] + i)) numeracion.push(j);
    });
    if (numeracion.length) {
      columnas = columnas.filter((_, j) => !numeracion.includes(j));
      datos = datos.map((f) => f.filter((_, j) => !numeracion.includes(j)));
      info.push("Se quitó la columna de numeración de filas (1, 2, 3…): no aporta información.");
    }
    return { ...vacia, columnas, filas: datos, tipos: columnas.map((_, j) => tipoColumna(datos.map((f) => f[j]))) };
  }

  /* ---------- JSON -> tablas (lista de objetos, objeto con colecciones o anidado) */
  // sin prototipo («constructor», «__proto__» son columnas normales) y sin pisar datos si coexisten "a.b" y {a: {b}}
  function aplanar(obj, pref = "", out = Object.create(null)) {
    for (const [k, v] of Object.entries(obj)) {
      const clave = pref ? `${pref}.${k}` : k;
      if (v && typeof v === "object" && !Array.isArray(v)) { aplanar(v, clave, out); continue; }
      let libre = clave;
      for (let i = 2; Object.hasOwn(out, libre); i++) libre = `${clave}_${i}`;
      out[libre] = Array.isArray(v) ? (v.length ? JSON.stringify(v) : null) : v;
    }
    return out;
  }
  function rejillaObjetos(lista) {
    const filas = lista.map((o) => aplanar(o)), cols = [];
    for (const f of filas) for (const k of Object.keys(f)) if (!cols.includes(k)) cols.push(k);
    return [cols, ...filas.map((f) => cols.map((c) => (Object.hasOwn(f, c) ? f[c] : null)))];
  }
  const sonObjetos = (v) => Array.isArray(v) && v.length && v.every((x) => x && typeof x === "object" && !Array.isArray(x));
  function rejillasJson(valor) {
    if (Array.isArray(valor)) return valor.length ? [["", sonObjetos(valor) ? rejillaObjetos(valor) : [["valor"], ...valor.map((v) => [v && typeof v === "object" ? JSON.stringify(v) : v])]]] : [];
    if (valor && typeof valor === "object") {
      const colecciones = Object.keys(valor).filter((k) => sonObjetos(valor[k])), escalares = Object.keys(valor).filter((k) => !colecciones.includes(k));
      if (colecciones.length === 1 && !escalares.length) return [["", rejillaObjetos(valor[colecciones[0]])]];
      if (colecciones.length) {
        const out = escalares.length ? [["METADATOS", rejillaObjetos([Object.fromEntries(escalares.map((k) => [k, valor[k]]))])]] : [];
        return out.concat(colecciones.map((k) => [k, rejillaObjetos(valor[k])]));
      }
      return [["", rejillaObjetos([valor])]];
    }
    return [["", [["valor"], [valor]]]];
  }
  /* Texto JSON (o JSON Lines) -> tablas; el ANTES es el propio JSON */
  function tablasJson(texto) {
    let valor;
    try { valor = JSON.parse(texto); } catch (e) {
      valor = String(texto).split(/\r?\n/).filter((l) => l.trim()).map((l) => JSON.parse(l));   // JSON Lines
    }
    const tablas = rejillasJson(valor).map(([nombre, rej]) => tablaDesdeRejilla(nombre, rej, { detectar: false }));
    const total = estimarTokens(texto);
    tablas.forEach((t, i) => { t.tokensBase = Math.round(total / tablas.length); t.vistaBase = i === 0 ? String(texto).slice(0, 4000) : ""; });
    return tablas;
  }
  /* Texto CSV/TSV (o pegado desde Excel) -> tabla */
  function tablaCsv(texto, sep) {
    const s = sep || detectarSeparador(texto);
    return tablaDesdeRejilla("", leerCsv(texto, s), { comaDecimal: s !== "," });
  }
  /* ¿Parece una tabla pegada (TSV de Excel o CSV)? */
  function pareceTabla(texto) {
    const lineas = String(texto).split(/\r?\n/).filter((l) => l.trim());
    if (lineas.length < 3) return false;
    const sep = detectarSeparador(texto), cuentas = lineas.slice(0, 50).map((l) => contarFuera(l, sep));
    const moda = mediana(cuentas);
    return moda >= 1 && cuentas.filter((c) => c === moda).length / cuentas.length >= 0.9 && (sep !== "," || lineas.every((l) => l.length < 2000));
  }

  /* ============================================================ filtros genéricos por columna */
  const FILTROS = {
    uno_de: "es uno de", ninguno_de: "no es ninguno de", contiene: "contiene", no_contiene: "no contiene", empieza: "empieza por", entre: "entre",
  };
  const valoresFiltro = (txt) => String(txt || "").split(/[\n;,]/).map((x) => x.trim()).filter(Boolean);
  function describirFiltro(f) {
    const col = `«${f.columna}»`;
    if (f.tipo === "entre") {
      const d = f.desde !== "" && f.desde != null, h = f.hasta !== "" && f.hasta != null;
      const t = d && h ? `${col} entre ${f.desde} y ${f.hasta}` : d ? `${col} de ${f.desde} o más` : `${col} de ${f.hasta} o menos`;
      return t + (f.conVacias ? " (o sin dato)" : "");
    }
    const vals = valoresFiltro(f.valores), vistos = vals.slice(0, 12).join(", ") + (vals.length > 12 ? ` y ${vals.length - 12} más` : "");
    return `${col} ${FILTROS[f.tipo] || f.tipo}: ${vistos}` + (f.conVacias ? " (o sin dato)" : "");
  }
  const filtroActivo = (f) => (f.tipo === "entre" ? (f.desde !== "" && f.desde != null) || (f.hasta !== "" && f.hasta != null) : valoresFiltro(f.valores).length > 0);
  /* true en las filas que cumplen el filtro */
  function cumpleFiltro(valor, f) {
    const vacio = esVacio(valor);
    if (vacio) return !!f.conVacias;
    if (f.tipo === "entre") {
      let x = valor;
      if (x instanceof Fecha) {
        const a = f.desde ? leerFecha(String(f.desde)) : null, b = f.hasta ? leerFecha(String(f.hasta)) : null;
        if (a && x.clave() < a.clave()) return false;
        if (b && x.clave() > new Fecha(b.y, b.m, b.d, 23, 59, 59).clave()) return false;
        return true;
      }
      if (typeof x !== "number") { const s = String(x).replace(",", "."); x = NUM.test(s) ? +s : NaN; }   // admite 1.2e-06
      if (Number.isNaN(x)) return false;
      const d = parseFloat(String(f.desde).replace(",", ".")), h = parseFloat(String(f.hasta).replace(",", "."));
      return !(Number.isFinite(d) && x < d) && !(Number.isFinite(h) && x > h);
    }
    // f.literal: el texto entero es un valor real de la columna (aunque lleve comas) -> un solo valor
    const t = paraBuscar(fmtCelda(valor, null)), buscados = (f.literal ? [String(f.valores || "").trim()] : valoresFiltro(f.valores)).map(paraBuscar).filter(Boolean);
    let acierto;
    if (f.tipo === "uno_de" || f.tipo === "ninguno_de") acierto = buscados.includes(t);
    else if (f.tipo === "empieza") acierto = buscados.some((b) => t.startsWith(b));
    else acierto = buscados.some((b) => t.includes(b));
    return f.tipo === "ninguno_de" || f.tipo === "no_contiene" ? !acierto : acierto;
  }
  function comparar(a, b) {
    const va = esVacio(a), vb = esVacio(b);
    if (va || vb) return va && vb ? 0 : va ? 1 : -1;               // sin dato al final
    if (typeof a === "number" && typeof b === "number") return a - b;
    if (a instanceof Fecha && b instanceof Fecha) return a.clave() - b.clave();
    return fmtCelda(a, null).localeCompare(fmtCelda(b, null), "es", { numeric: true, sensitivity: "base" });
  }

  /* ============================================================ bloque optimizado (tabla en texto) */
  const MAX_LEYENDA = 300;
  /* Sustituye textos muy repetidos (categorías) por números cortos con leyenda, solo si el ahorro neto compensa */
  function codificarRepetidos(columnas, filas, elegibles) {
    const leyendas = Object.create(null);
    columnas.forEach((col, j) => {
      if (!elegibles.has(col)) return;
      const cuenta = new Map();
      let noVacias = 0;
      for (const f of filas) if (f[j] !== "") { noVacias++; cuenta.set(f[j], (cuenta.get(f[j]) || 0) + 1); }
      const k = cuenta.size;
      if (!noVacias || k < 2 || k > MAX_LEYENDA || k > 0.3 * noVacias) return;
      const orden = [...cuenta.entries()].sort((a, b) => b[1] - a[1]);
      if (orden.every(([v]) => NUM.test(v))) return;
      let original = 0, ahorro = 0, coste = 15 + 2 * k;
      orden.forEach(([v, n], i) => {
        const tv = tokensBrutos(v), tc = tokensBrutos(String(i + 1));
        original += tv * n; ahorro += (tv - tc) * n; coste += tv + tc;
      });
      if (ahorro - coste < Math.max(150, 0.25 * original)) return;
      const mapa = new Map(orden.map(([v], i) => [v, String(i + 1)]));
      for (const f of filas) if (f[j] !== "") f[j] = mapa.get(f[j]);
      leyendas[col] = Object.assign(Object.create(null), Object.fromEntries(mapa));
    });
    return leyendas;
  }

  /* Aplica la selección del usuario y las opciones de compresión a una tabla. Devuelve el bloque y la tabla tipada
     (todas las filas tras filtros y duplicados, antes de muestrear) para el resumen estadístico.
     seleccion: {incluir, excluidas[], filtros[{columna, tipo, valores, desde, hasta, conVacias}], ordenarPor, desc, maxFilas, elegir}
     opciones: {decimales, formato: "txt"|"csv", constantes, leyendas, duplicados} */
  function construirBloque(tabla, fuente, seleccion = {}, opciones = {}) {
    const sel = { incluir: true, excluidas: [], filtros: [], ordenarPor: "", desc: true, maxFilas: 0, elegir: "primeras", ...seleccion };
    const op = { decimales: 4, formato: "txt", constantes: true, leyendas: true, duplicados: false, ...opciones };
    if (!tabla.columnas.length || !tabla.filas.length || !sel.incluir) return null;
    const notas = [...tabla.notas], estadisticas = { filtros: [] };
    let cols = tabla.columnas.map((c, j) => ({ c, j, tipo: tabla.tipos[j] })).filter((x) => !sel.excluidas.includes(x.c));
    if (!cols.length) return null;
    let filas = tabla.filas;
    // 1) filtros por columna (se cumplen todos a la vez)
    for (const f of sel.filtros || []) {
      const col = tabla.columnas.indexOf(f.columna);
      if (col < 0 || !filtroActivo(f) || !filas.length) continue;
      const antes = filas.length;
      let fx = f;
      if ((f.tipo === "uno_de" || f.tipo === "ninguno_de") && /[\n;,]/.test(String(f.valores || ""))) {
        const entero = paraBuscar(String(f.valores).trim());
        if (entero && tabla.filas.some((fila) => !esVacio(fila[col]) && paraBuscar(fmtCelda(fila[col], null)) === entero)) fx = { ...f, literal: true };
      }
      filas = filas.filter((fila) => cumpleFiltro(fila[col], fx));
      estadisticas.filtros.push([describirFiltro(f), antes - filas.length]);
    }
    if (estadisticas.filtros.length) notas.push("Filtros aplicados (la tabla solo tiene las filas que cumplen todos): " + estadisticas.filtros.map((x) => x[0]).join("; ") + ".");
    if (!filas.length) return null;
    // 2) orden
    const jOrden = tabla.columnas.indexOf(sel.ordenarPor);
    if (jOrden >= 0) {
      filas = filas.map((f, i) => [f, i]).sort((a, b) => { const c = comparar(a[0][jOrden], b[0][jOrden]); return (sel.desc && !esVacio(a[0][jOrden]) && !esVacio(b[0][jOrden]) ? -c : c) || a[1] - b[1]; }).map((x) => x[0]);
      notas.push(`Filas ordenadas por «${sel.ordenarPor}» ${sel.desc ? "de mayor a menor" : "de menor a mayor"}.`);
    }
    // 2b) duplicados exactos sobre las filas ORIGINALES completas (todas las columnas, precisión original), antes de
    //     quitar columnas o redondear: nunca se fusionan registros distintos ni se falsea el resumen estadístico
    if (op.duplicados) {
      const vistos = new Set(), quedan = [];
      const clave = (fila) => fila.map((v) => (esVacio(v) ? "" : (v instanceof Fecha ? "f" : typeof v) + ":" + crudoCelda(v))).join("\u0001");
      for (const fila of filas) { const k = clave(fila); if (!vistos.has(k)) { vistos.add(k); quedan.push(fila); } }
      const n = filas.length - quedan.length;
      if (n) { filas = quedan; notas.push(`Se eliminaron ${fmtInt(n)} filas duplicadas exactas.`); }
    }
    // 3) fechas que son siempre el mismo día del año -> solo el año
    const soloAnio = new Map();
    for (const x of cols) {
      if (x.tipo !== "fecha") continue;
      const v = filas.map((f) => f[x.j]).filter((d) => d instanceof Fecha);
      if (v.length >= 2 && v.every((d) => d.medianoche && d.m === v[0].m && d.d === v[0].d)) soloAnio.set(x.j, `${String(v[0].d).padStart(2, "0")}/${String(v[0].m).padStart(2, "0")}`);
    }
    for (const [j, dia] of soloAnio) notas.push(`En «${tabla.columnas[j]}» solo se indica el año (todas las fechas son del ${dia}).`);
    // 4) a texto compacto
    let texto = filas.map((f) => cols.map((x) => (soloAnio.has(x.j) && f[x.j] instanceof Fecha ? String(f[x.j].y) : fmtCelda(f[x.j], op.decimales))));
    let tipadas = filas;
    const llenas = texto.map((f) => f.some((v) => v !== ""));
    texto = texto.filter((_, i) => llenas[i]); tipadas = tipadas.filter((_, i) => llenas[i]);
    const conDato = cols.map((_, k) => texto.some((f) => f[k] !== ""));
    cols = cols.filter((_, k) => conDato[k]); texto = texto.map((f) => f.filter((_, k) => conDato[k]));
    if (!texto.length || !cols.length) return null;
    const tipada = { columnas: cols.map((x) => x.c), tipos: cols.map((x) => x.tipo), filas: tipadas.map((f) => cols.map((x) => f[x.j])) };
    const filasCompletas = texto.length;
    let nombres = cols.map((x) => x.c);
    // 6) columnas constantes -> nota (solo .txt, con ≥ 10 filas y más de una columna)
    const constantes = Object.create(null);     // sin prototipo: una columna «constructor» es una columna más
    if (op.formato === "txt" && op.constantes && filasCompletas >= 10 && nombres.length > 1) {
      nombres.forEach((c, k) => { const v = texto[0][k]; if (v !== "" && texto.every((f) => f[k] === v)) constantes[c] = v; });
      const ks = Object.keys(constantes);
      if (ks.length >= nombres.length) delete constantes[ks[ks.length - 1]];
      const fuera = nombres.map((c) => Object.hasOwn(constantes, c));
      if (fuera.some(Boolean)) { texto = texto.map((f) => f.filter((_, k) => !fuera[k])); nombres = nombres.filter((_, k) => !fuera[k]); }
    }
    // 7) textos repetidos -> leyenda (solo .txt, con ≥ 30 filas, solo columnas de texto)
    let leyendas = Object.create(null);
    if (op.formato === "txt" && op.leyendas && filasCompletas >= 30) {
      const tipoDe = new Map(cols.map((x) => [x.c, x.tipo]));
      leyendas = codificarRepetidos(nombres, texto, new Set(nombres.filter((c) => tipoDe.get(c) === "texto")));
    }
    // 8) peso de cada columna (qué ocupa más)
    const largo = nombres.map((_, k) => texto.reduce((a, f) => a + f[k].length, 0) + filasCompletas), total = largo.reduce((a, b) => a + b, 0) || 1;
    const pesos = nombres.map((c, k) => [c, largo[k] / total]).sort((a, b) => b[1] - a[1]);
    // 9) máximo de filas: las primeras (según el orden) o una muestra aleatoria en su orden original
    if (sel.maxFilas && filasCompletas > sel.maxFilas) {
      if (sel.elegir === "azar") {
        const rnd = mulberry32(42), idx = texto.map((_, i) => i);
        for (let i = idx.length - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [idx[i], idx[k]] = [idx[k], idx[i]]; }
        const elegidas = idx.slice(0, sel.maxFilas).sort((a, b) => a - b);
        texto = elegidas.map((i) => texto[i]);
        notas.push(`MUESTRA ALEATORIA: ${fmtInt(sel.maxFilas)} filas de ${fmtInt(filasCompletas)} (elegidas al azar, en su orden original). Los totales y conteos no son los del conjunto completo; para cifras exactas usa el resumen estadístico.`);
      } else {
        texto = texto.slice(0, sel.maxFilas);
        notas.push(`SELECCIÓN PARCIAL: solo las ${fmtInt(sel.maxFilas)} primeras filas${jOrden >= 0 ? ` según el orden por «${sel.ordenarPor}»` : ""} de ${fmtInt(filasCompletas)}. Los totales y conteos no son los del conjunto completo; para cifras exactas usa el resumen estadístico.`);
      }
    }
    return { fuente, hoja: tabla.hoja, columnas: nombres, filas: texto, notas, filasCompletas, constantes, leyendas, pesos, estadisticas, tipada };
  }

  /* ---------- representación de un bloque */
  const etiquetaBloque = (b) => (b.hoja ? `hoja «${b.hoja}»` : "tabla");
  const Etiqueta = (b) => { const e = etiquetaBloque(b); return e[0].toUpperCase() + e.slice(1); };
  const cabeceraCsv = (b) => lineaCsv(b.columnas);
  function lineasBloque(b) { if (!b._lineas) b._lineas = b.filas.map(lineaCsv); return b._lineas; }
  function notasBloque(b) {
    const out = b.notas.map((n) => `Nota: ${n}`);
    const cs = Object.entries(b.constantes);
    if (cs.length) out.push("Columnas con el mismo valor en todas las filas (no se repiten en la tabla): " + cs.map(([k, v]) => `${k} = ${v}`).join("; "));
    for (const [col, mapa] of Object.entries(b.leyendas)) out.push(`Leyenda de «${col}» (en la tabla aparece el número): ` + Object.entries(mapa).map(([v, c]) => `${c}=${v}`).join(" | "));
    return out;
  }
  function describirRango(b, ini, fin) {
    const n = b.filas.length;
    return ini === 0 && fin >= n ? `${etiquetaBloque(b)}: ${plural(n, "fila", "filas")} (completa)` : `${etiquetaBloque(b)}: filas ${fmtInt(ini + 1)}–${fmtInt(fin)} de ${fmtInt(n)}`;
  }
  /* Título + notas + cabecera de columnas (lo que se repite en cada parte) */
  function cabezaBloque(b, formato, rango) {
    if (formato === "csv") return cabeceraCsv(b);
    const n = b.filas.length, c = b.columnas.length;
    const tramo = !rango || (rango[0] <= 1 && rango[1] >= n) ? forma(n, c) : `filas ${fmtInt(rango[0])}–${fmtInt(rango[1])} de ${fmtInt(n)} · ${c} columnas`;
    return [`### ${b.fuente} · ${etiquetaBloque(b)} · ${tramo}`, ...notasBloque(b), cabeceraCsv(b)].join("\n");
  }
  function renderBloque(b, formato) { const cuerpo = lineasBloque(b).join("\n"); return cuerpo ? `${cabezaBloque(b, formato)}\n${cuerpo}` : cabezaBloque(b, formato); }
  function tokensPorCaracterBloque(b) {
    if (b._ratio == null) {
      const l = lineasBloque(b);
      const muestra = l.length > 4000 ? [...new Set(Array.from({ length: 4000 }, (_, i) => Math.round((i * (l.length - 1)) / 3999)))].map((i) => l[i]).join("\n") : l.join("\n");
      b._ratio = muestra ? tokensPorCaracter(muestra) : 0.3;
    }
    return b._ratio;
  }

  /* ============================================================ resumen estadístico exacto */
  function statNum(v) {
    if (!Number.isFinite(v)) return "–";
    if (Number.isInteger(v) && Math.abs(v) < 1e15) return String(v);
    const a = Math.abs(v);
    if (a >= 1000) return v.toFixed(2);
    if (a >= 1) return v.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
    return String(Number(v.toPrecision(4)));
  }
  function cuantil(ordenados, q) {          // interpolación lineal (la de pandas)
    const pos = (ordenados.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return ordenados[lo] + (ordenados[hi] - ordenados[lo]) * (pos - lo);
  }
  function distribucion(textos, n, top = 6) {
    const cuenta = new Map();
    for (const t of textos) cuenta.set(t, (cuenta.get(t) || 0) + 1);
    const orden = [...cuenta.entries()].sort((a, b) => b[1] - a[1]), items = orden.slice(0, top).map(([v, c]) => `${corto(v) || "(vacío)"} (${Math.round((c / n) * 100)}%)`);
    if (orden.length > top) items.push(`+${fmtInt(orden.length - top)} más`);
    return items.join(" · ");
  }
  function perfilColumna(nombre, valores) {
    const n = valores.length, validos = valores.filter((v) => !esVacio(v)), nv = validos.length;
    const faltan = n ? (1 - nv / n) * 100 : 0, textos = validos.map((v) => fmtCelda(v, null)), distintos = new Set(textos).size;
    let tipo = "texto", resumen = "";
    if (!nv) { tipo = "vacía"; resumen = "sin datos"; }
    else if (validos.every((v) => typeof v === "boolean")) { tipo = "sí/no"; resumen = distribucion(textos, nv); }
    else if (validos.every((v) => v instanceof Fecha)) {
      tipo = "fecha";
      const o = [...validos].sort((a, b) => a.clave() - b.clave());
      resumen = `de ${o[0].texto()} a ${o[o.length - 1].texto()}`;
    } else {
      const nums = validos.filter((v) => typeof v === "number");
      if (nums.length && nums.length >= 0.95 * nv) {
        const o = [...nums].sort((a, b) => a - b), m = o.reduce((a, b) => a + b, 0) / o.length;
        const sd = o.length > 1 ? Math.sqrt(o.reduce((a, x) => a + (x - m) ** 2, 0) / (o.length - 1)) : NaN;
        tipo = o.every(Number.isInteger) ? "entero" : "número";
        const dn = new Set(o).size;
        resumen = dn <= 10 && o.length >= 3 * dn ? `media ${statNum(m)} · valores: ${distribucion(o.map(String), o.length, 10)}`
          : `mín ${statNum(o[0])} · Q1 ${statNum(cuantil(o, 0.25))} · mediana ${statNum(cuantil(o, 0.5))} · media ${statNum(m)} · Q3 ${statNum(cuantil(o, 0.75))} · máx ${statNum(o[o.length - 1])} · desv. típ. ${statNum(sd)}`;
        if (nums.length < nv) resumen += ` · ${fmtInt(nv - nums.length)} valores no numéricos`;
      } else {
        if (distintos >= 0.9 * nv && nv > 20) resumen = `${distintos === nv ? "todos distintos" : "casi todos distintos"} (posible identificador o texto libre); ej.: ${textos.slice(0, 3).map((t) => corto(t, 25)).join(", ")}`;
        else resumen = distribucion(textos, nv);
        const media = textos.reduce((a, t) => a + t.length, 0) / nv;
        if (media >= 60) resumen += ` · longitud media ${Math.round(media)} caracteres`;
      }
    }
    const vacios = faltan === 0 ? "0%" : faltan < 10 ? `${faltan.toFixed(1)}%` : `${Math.round(faltan)}%`;
    return { columna: nombre, tipo, vacios, distintos, resumen };
  }
  const celdaMd = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");
  /* Resumen en Markdown calculado sobre TODAS las filas (tras filtros): cifras exactas, no estimadas por la IA */
  function resumenEstadistico(fuente, bloques, decimales) {
    const md = [`# Resumen estadístico de «${fuente}»`, "",
      "Calculado en tu navegador sobre TODAS las filas (tras los filtros): las cifras son exactas, no estimadas por la IA. " +
      "Sirve para que Gemini entienda la estructura de los datos y para citar valores exactos."];
    const tablas = [];
    for (const b of bloques) {
      const t = b.tipada;
      if (!t.filas.length) continue;
      const filas = t.columnas.map((c, j) => perfilColumna(c, t.filas.map((f) => f[j])));
      tablas.push({ etiqueta: Etiqueta(b), forma: forma(t.filas.length, t.columnas.length), filas });
      md.push("", `## ${Etiqueta(b)} · ${forma(t.filas.length, t.columnas.length)}`);
      for (const n of b.notas.filter((x) => !/^(MUESTRA ALEATORIA|SELECCIÓN PARCIAL)/.test(x))) md.push(`- ${n}`);
      md.push("", "| Columna | Tipo | Vacíos | Distintos | Resumen |", "|---|---|---|---|---|");
      for (const p of filas) md.push(`| ${celdaMd(p.columna)} | ${p.tipo} | ${p.vacios} | ${p.distintos} | ${celdaMd(p.resumen)} |`);
      md.push("", "Primeras 5 filas:", "```csv", lineaCsv(t.columnas), ...t.filas.slice(0, 5).map((f) => lineaCsv(f.map((v) => fmtCelda(v, decimales)))), "```");
    }
    return { markdown: md.join("\n").trim() + "\n", tablas };
  }

  /* ============================================================ documentos */
  const PAGINA = [
    /^\s*[-–—|]*\s*(?:p[áa]g(?:ina)?s?\.?|page)\s*\d+(?:\s*(?:de|of|\/|-)\s*\d+)?\s*[-–—|]*\s*$/i,
    /^\s*[-–—[(]?\s*\d+\s*(?:(?:\/|de|of)\s*\d+)\s*[-–—\])]?\s*$/i,
    /^\s*[-–—]\s*\d+\s*[-–—]\s*$/,
  ];
  function esNumeroPagina(linea, borde) {
    const s = linea.trim();
    if (!s) return false;
    if (PAGINA.some((p) => p.test(s))) return true;
    return borde && /^[[(\-–—]?\s*\d{1,4}\s*[\])\-–—]?$/.test(s);
  }
  const plantillaLinea = (l) => l.trim().replace(/\s+/g, " ").replace(/\d+/g, "#").toLowerCase();
  /* Quita cabeceras/pies que se repiten en más del 40 % de las páginas y la numeración de página */
  function limpiarPaginas(paginas, quitar = true) {
    const n = paginas.length;
    if (!n) return { texto: "", quitadas: 0 };
    if (!quitar) return { texto: paginas.join("\n\n"), quitadas: 0 };
    const exactas = new Map(), bordes = new Map(), partidas = [];
    for (const p of paginas) {
      const lineas = String(p).split(/\r?\n/).map((l) => l.replace(/\s+$/, ""));
      partidas.push(lineas);
      const llenas = lineas.map((l) => l.trim()).filter(Boolean);
      for (const l of new Set(llenas)) exactas.set(l, (exactas.get(l) || 0) + 1);
      for (const t of new Set([...llenas.slice(0, 1), ...llenas.slice(-1)].filter((l) => l.length >= 3 && l.length <= 90).map(plantillaLinea))) bordes.set(t, (bordes.get(t) || 0) + 1);
    }
    const umbral = Math.max(2, Math.floor(n * 0.4) + 1);
    const repExactas = n >= 2 ? new Set([...exactas].filter(([, c]) => c >= umbral).map(([l]) => l)) : new Set();
    const repBordes = n >= 2 ? new Set([...bordes].filter(([, c]) => c >= umbral).map(([l]) => l)) : new Set();
    let quitadas = 0;
    const limpias = [];
    for (const lineas of partidas) {
      const llenas = lineas.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0);
      const borde = new Set([...llenas.slice(0, 2), ...llenas.slice(-2)]), estricto = new Set([...llenas.slice(0, 1), ...llenas.slice(-1)]);
      const quedan = [];
      lineas.forEach((l, i) => {
        const s = l.trim();
        if (!s) { quedan.push(""); return; }
        if (esNumeroPagina(s, borde.has(i)) || repExactas.has(s) || (estricto.has(i) && s.length <= 90 && repBordes.has(plantillaLinea(s)))) { quitadas++; return; }
        quedan.push(s);
      });
      const t = quedan.join("\n").trim();
      if (t) limpias.push(t);
    }
    return { texto: limpias.join("\n\n"), quitadas };
  }
  /* Texto sin páginas: numeración de página suelta y líneas idénticas consecutivas (pegados de PDF, actas…) */
  function limpiarRepeticiones(texto) {
    let quitadas = 0, anterior = null;
    const out = [];
    for (const l of String(texto).split("\n")) {
      const s = l.trim();
      if (s && (esNumeroPagina(s, false) || s === anterior)) { quitadas++; continue; }
      out.push(l);
      if (s) anterior = s;
    }
    return { texto: out.join("\n"), quitadas };
  }
  // Sin tocar versiones ni IP (1.2.3): no puede seguir otra «.dígito»; un punto final de frase sí se admite
  const NUM_EN_TEXTO = /(?<![\w.])(-?\d+\.\d{3,})(?!\w|\.\d)/g;
  /* Números con exceso de precisión dentro del texto (0.3333333333) */
  // no toca enteros con miles a la española (1.234 · 12.345.678) y solo redondea si hay MÁS decimales que los pedidos
  function limpiarFlotantes(texto, dec) {
    return String(texto).replace(NUM_EN_TEXTO, (m) => {
      if (MILES_ES.test(m)) return m;
      const decs = m.split(".")[1].length;
      if (dec === null || dec === undefined ? decs < 8 : decs <= dec) return m;
      return fmtNumero(parseFloat(m), dec);
    });
  }
  /* Celda numérica de una tabla Markdown: igual criterio que limpiarFlotantes */
  function celdaMarkdown(s, dec) {
    if (!NUM.test(s) || MILES_ES.test(s) || /[eE]/.test(s)) return s;
    const decs = s.includes(".") ? s.split(".")[1].length : 0;
    if (dec !== null && dec !== undefined && decs <= dec) return s;
    return fmtNumero(+s, dec);
  }
  const estructural = (l) => !l || /^(?:#{1,6}\s|\|.*\|?$|>+\s|```|---+|===+|\*\*\*+)/.test(l) || /^(?:[-*•◦▪▸]\s+|\d+[.)]\s+|[a-zA-Z][.)]\s+)/.test(l) || (l.split(",").length > 2 && !l.split(",")[0].includes(" "));
  /* Une saltos de línea artificiales dentro de un párrafo (típicos de PDF) */
  function unirLineasPartidas(texto) {
    const out = [];
    for (const linea of texto.split("\n")) {
      const s = linea.trim();
      if (!s) { out.push(""); continue; }
      if (!out.length || out[out.length - 1] === "") { out.push(s); continue; }
      const prev = out[out.length - 1];
      if (estructural(prev) || estructural(s)) { out.push(s); continue; }
      if (!/[.:;!?…"»)\]]$/.test(prev) || /^[a-záéíóúñü0-9,;([$€%]/.test(s)) out[out.length - 1] = `${prev} ${s}`;
      else out.push(s);
    }
    return out.join("\n");
  }
  function normalizarDocumento(texto, { ultra = false, decimales = 4, unir = true } = {}) {
    if (!texto) return "";
    let s = String(texto).replace(/\r\n?/g, "\n").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, "").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n");
    if (unir) s = unirLineasPartidas(s.replace(/([a-záéíóúñüA-ZÁÉÍÓÚÑÜ]{2,})-\n([a-záéíóúñü]{2,})/g, "$1$2"));
    s = limpiarFlotantes(s, decimales);
    s = ultra ? s.replace(/\n{2,}/g, "\n") : s.replace(/\n{3,}/g, "\n\n");
    return s.trim();
  }
  /* Tablas Markdown con espacios de relleno -> compactas (o CSV en modo ultra) */
  function compactarTablasMarkdown(texto, { ultra = false, decimales = 4 } = {}) {
    const out = [];
    let buf = [];
    const volcar = () => {
      if (!buf.length) return;
      const datos = buf.filter((fila) => !fila.every((c) => c === "" || /^[:\- ]+$/.test(c)));
      if (datos.length) {
        const ancho = Math.max(...datos.map((f) => f.length)), norm = datos.map((f) => [...f, ...Array(ancho - f.length).fill("")]);
        const celdas = norm.map((f) => f.map((c) => { const s = c.replace(/\s+/g, " ").trim(); return celdaMarkdown(s, decimales); }));
        out.push(ultra ? celdas.map(lineaCsv).join("\n")
          : [`|${celdas[0].join("|")}|`, `|${celdas[0].map(() => "---").join("|")}|`, ...celdas.slice(1).map((f) => `|${f.join("|")}|`)].join("\n"));
      }
      buf = [];
    };
    for (const linea of String(texto).split("\n")) {
      const s = linea.trim();
      if (s.startsWith("|") && s.endsWith("|") && (s.match(/\|/g) || []).length >= 2) buf.push(s.slice(1, -1).split("|").map((c) => c.trim()));
      else { volcar(); out.push(linea); }
    }
    volcar();
    return out.join("\n");
  }

  /* ============================================================ resultados */
  const raizNombre = (nombre) => String(nombre).replace(/\.[^.]+$/, "") || "datos";
  const nombreSeguro = (s) => String(s).replace(/[^\p{L}\p{N}_-]+/gu, "_").replace(/^_+|_+$/g, "") || "hoja";
  /* Tablas de un archivo -> resultado optimizado */
  function optimizarTablas(nombre, tablas, config = {}, selecciones = {}, descripcion = "Tabla compacta") {
    const op = { decimales: 4, formato: "txt", constantes: true, leyendas: true, duplicados: false, ...config };
    const bloques = [];
    for (const t of tablas) { const b = construirBloque(t, nombre, (selecciones && Object.hasOwn(selecciones, t.hoja) && selecciones[t.hoja]) || {}, op); if (b) bloques.push(b); }
    const raiz = raizNombre(nombre);
    let archivos;
    if (op.formato === "csv") {
      archivos = bloques.map((b) => [bloques.length > 1 ? `${raiz}_${nombreSeguro(b.hoja || "tabla")}_gemini.csv` : `${raiz}_gemini.csv`, [cabeceraCsv(b), ...lineasBloque(b)].join("\n")]);
    } else archivos = [[`${raiz}_gemini.txt`, bloques.map((b) => renderBloque(b, "txt")).join("\n\n")]];
    const optimizado = archivos.map(([, c]) => c).join("\n\n");
    const avisos = tablas.flatMap((t) => t.info);
    for (const b of bloques) {
      if (b.notas.some((n) => n.startsWith("MUESTRA ALEATORIA"))) avisos.push(`${Etiqueta(b)}: se envía una muestra aleatoria de ${fmtInt(b.filas.length)} filas de ${fmtInt(b.filasCompletas)}.`);
      if (b.notas.some((n) => n.startsWith("SELECCIÓN PARCIAL"))) avisos.push(`${Etiqueta(b)}: se envían solo las ${fmtInt(b.filas.length)} primeras filas de ${fmtInt(b.filasCompletas)}.`);
    }
    const vacias = tablas.filter((t) => !t.columnas.length && t.hoja).map((t) => `«${t.hoja}»`);
    if (vacias.length) avisos.push("Hojas vacías ignoradas: " + vacias.join(", "));
    const resumen = bloques.length ? resumenEstadistico(nombre, bloques, op.decimales) : { markdown: "", tablas: [] };
    const vista = tablas.slice(0, 3).filter((t) => t.vistaBase).map((t) => (t.hoja ? `=== HOJA: ${t.hoja} ===\n` : "") + t.vistaBase).join("\n\n");
    return {
      nombre, esTabla: true, descripcion, formato: op.formato, textoOptimizado: optimizado, archivos, vistaAntes: vista,
      tokensAntes: tablas.reduce((a, t) => a + t.tokensBase, 0), tokensDespues: estimarTokens(optimizado),
      bytesDespues: bytesUtf8(optimizado), bloques, resumenMd: resumen.markdown, resumenTablas: resumen.tablas, resumenTokens: estimarTokens(resumen.markdown), avisos,
      metadata: { hojas: tablas.length, hojasConDatos: bloques.length, filasAntes: tablas.reduce((a, t) => a + t.filasOriginales, 0),
        filasDespues: bloques.reduce((a, b) => a + b.filas.length, 0), filtros: bloques.flatMap((b) => b.estadisticas.filtros.map(([d, q]) => [Etiqueta(b), d, q])) },
    };
  }
  /* Documento (texto, Markdown, PDF por páginas, Word/HTML ya pasados a texto) -> resultado optimizado.
     codigo = true (código fuente, notebooks): la sangría importa, así que solo se quitan espacios finales y líneas en
     blanco de sobra (ni se unen líneas ni se quitan repeticiones: dos «}» seguidas son código válido). */
  function optimizarDocumento(nombre, { texto = "", paginas = null, crudo = null, descripcion = "Texto → Markdown", tokensExtraAntes = 0, unir = null, codigo = false } = {}, config = {}) {
    const op = { decimales: 4, ultra: false, quitarRepetidas: true, ...config };
    let base, quitadas = 0;
    if (codigo) base = String(texto);
    else if (paginas) ({ texto: base, quitadas } = limpiarPaginas(paginas, op.quitarRepetidas));
    else if (op.quitarRepetidas && String(texto).includes("\f")) ({ texto: base, quitadas } = limpiarPaginas(String(texto).split("\f"), true));
    else if (op.quitarRepetidas) ({ texto: base, quitadas } = limpiarRepeticiones(texto));
    else base = String(texto);
    const ext = (/\.[^.]+$/.exec(nombre) || [""])[0].toLowerCase();
    const optimizado = codigo ? base.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, op.ultra ? "\n" : "\n\n").trim()
      : normalizarDocumento(compactarTablasMarkdown(base, op), { ultra: op.ultra, decimales: op.decimales, unir: unir ?? (paginas !== null || ext === ".txt" || op.ultra) });
    const original = crudo ?? (paginas ? paginas.join("\n\n") : String(texto));
    const avisos = [];
    if (paginas && paginas.length && optimizado.length < 50 * paginas.length) avisos.push("Este PDF apenas tiene texto seleccionable (¿es un escaneo?). Gemini lo leerá mejor si subes el PDF original.");
    return {
      nombre, esTabla: false, descripcion, formato: "txt", textoOptimizado: optimizado, archivos: [[`${raizNombre(nombre)}_gemini.md`, optimizado]],
      vistaAntes: original.slice(0, 8000), tokensAntes: estimarTokens(original) + tokensExtraAntes, tokensDespues: estimarTokens(optimizado),
      bytesDespues: bytesUtf8(optimizado), bloques: [], resumenMd: "", resumenTablas: [], resumenTokens: 0, avisos,
      metadata: { paginas: paginas ? paginas.length : null, lineasQuitadas: quitadas },
    };
  }
  const ahorroPct = (r) => (r.tokensAntes ? Math.max(0, ((r.tokensAntes - r.tokensDespues) / r.tokensAntes) * 100) : 0);
  /* Qué ocupa más: columnas (tablas) o secciones (documentos) con sus tokens aproximados */
  function queOcupaMas(r, max = 12) {
    if (r.esTabla) {
      const chars = r.bloques.map((b) => lineasBloque(b).reduce((a, l) => a + l.length + 1, 0)), total = Math.max(1, chars.reduce((a, b) => a + b, 0));
      return r.bloques.flatMap((b, i) => b.pesos.map(([c, w]) => ({ etiqueta: r.bloques.length > 1 ? `${b.hoja || "tabla"} · ${c}` : c, peso: w, tokens: Math.round((r.tokensDespues * chars[i] / total) * w) })))
        .sort((a, b) => b.tokens - a.tokens).slice(0, max);
    }
    const secciones = [];
    let actual = { etiqueta: "Inicio del documento", texto: "" };
    for (const linea of r.textoOptimizado.split("\n")) {
      if (/^#{1,6}\s/.test(linea)) { if (actual.texto.trim()) secciones.push(actual); actual = { etiqueta: linea.replace(/^#+\s*/, ""), texto: "" }; }
      else actual.texto += linea + "\n";
    }
    if (actual.texto.trim()) secciones.push(actual);
    let lista = secciones;
    if (secciones.length < 2) {           // sin títulos: bloques de párrafos de ~1.500 caracteres
      lista = [];
      let buf = "", k = 1;
      for (const p of r.textoOptimizado.split(/\n{1,2}/)) {
        buf += p + "\n";
        if (buf.length >= 1500) { lista.push({ etiqueta: `Bloque ${k++}: «${corto(buf.trim(), 50)}»`, texto: buf }); buf = ""; }
      }
      if (buf.trim()) lista.push({ etiqueta: `Bloque ${k}: «${corto(buf.trim(), 50)}»`, texto: buf });
    }
    const tot = Math.max(1, lista.reduce((a, s) => a + estimarTokens(s.texto), 0));
    return lista.map((s) => { const t = estimarTokens(s.texto); return { etiqueta: corto(s.etiqueta, 70), peso: t / tot, tokens: t }; }).sort((a, b) => b.tokens - a.tokens).slice(0, max);
  }

  /* ============================================================ división en partes */
  const PREAMBULO_TOKENS = 40;
  const nombreParte = (raiz, i, total, ext, extra = "") => { const w = Math.max(2, String(total).length); return `${raiz}${extra ? "_" + extra : ""}_parte${String(i).padStart(w, "0")}de${String(total).padStart(w, "0")}${ext}`; };
  function planTablas(bloques, presupuesto, empaquetar, sobrecoste) {
    const partes = [];
    let actual = [], usado = sobrecoste;
    bloques.forEach((b, bi) => {
      const lineas = lineasBloque(b), n = lineas.length;
      if (!n) return;
      const cabeza = estimarTokens(cabezaBloque(b, "txt", [1, n])) + 25, ratio = tokensPorCaracterBloque(b);
      const acum = [0];
      for (const l of lineas) acum.push(acum[acum.length - 1] + l.length + 1);
      let i = 0;
      while (i < n) {
        const maxChars = Math.max(0, presupuesto - usado - cabeza) / ratio;
        let lo = i, hi = n;                                   // mayor k con acum[k] - acum[i] <= maxChars
        while (lo < hi) { const m = (lo + hi + 1) >> 1; if (acum[m] - acum[i] <= maxChars) lo = m; else hi = m - 1; }
        let k = lo;
        if (k <= i) {
          if (actual.length) { partes.push(actual); actual = []; usado = sobrecoste; continue; }
          k = i + 1;                                          // una fila gigantesca va sola en su parte
        }
        actual.push([bi, i, k]);
        usado += cabeza + (acum[k] - acum[i]) * ratio;
        i = k;
        if (i < n || !empaquetar) { partes.push(actual); actual = []; usado = sobrecoste; }
      }
    });
    if (actual.length) partes.push(actual);
    return partes;
  }
  /* Tablas -> partes de como máximo `presupuesto` tokens. Cada parte repite cabecera, notas y leyendas.
     .txt: varias tablas pequeñas pueden compartir parte · .csv: cada parte es un CSV válido de una sola tabla. */
  function dividirTablas(bloques, fuente, presupuesto, formato, preambulo = "") {
    bloques = bloques.filter((b) => b.filas.length);
    if (!bloques.length) return [];
    if (formato === "csv") preambulo = "";
    const raiz = raizNombre(fuente), sobrecoste = PREAMBULO_TOKENS + estimarTokens(preambulo);
    let efectivo = presupuesto, partes = [];
    for (let intento = 0; intento < 5; intento++) {
      const plan = planTablas(bloques, efectivo, formato === "txt", sobrecoste);
      partes = plan.map((segs, idx) => {
        const piezas = [], desc = [];
        if (formato === "txt") { piezas.push(`[Parte ${idx + 1} de ${plan.length} · ${fuente}]`); if (preambulo) piezas.push(`[${preambulo}]`); }
        for (const [bi, ini, fin] of segs) {
          const b = bloques[bi];
          desc.push(describirRango(b, ini, fin));
          piezas.push(formato === "txt" ? cabezaBloque(b, "txt", [ini + 1, fin]) : cabeceraCsv(b), lineasBloque(b).slice(ini, fin).join("\n"));
        }
        let texto = piezas.join("\n");
        if (formato === "txt") texto = texto.replace(/\n### /g, "\n\n### ");
        const extra = formato === "csv" && bloques.length > 1 ? nombreSeguro(bloques[segs[0][0]].hoja || "tabla") : "";
        return { indice: idx + 1, total: plan.length, nombreArchivo: nombreParte(raiz, idx + 1, plan.length, formato === "csv" ? ".csv" : ".txt", extra), texto, tokens: estimarTokens(texto), descripcion: desc.join("; ") };
      });
      const peor = Math.max(...partes.map((p) => p.tokens));
      if (peor <= presupuesto * 1.02 || plan.every((segs) => segs.every(([, a, b]) => b - a <= 1))) break;
      efectivo = Math.floor(efectivo * Math.min(0.95, presupuesto / peor));
    }
    return partes;
  }
  /* Documento -> partes por párrafos (y, si hace falta, por líneas o caracteres) */
  function dividirTexto(texto, fuente, presupuesto, ext = ".md", preambulo = "") {
    if (!texto) return [];
    const raiz = raizNombre(fuente);
    const util = Math.max(200, Math.floor((presupuesto - PREAMBULO_TOKENS - estimarTokens(preambulo)) * 0.97));
    // coste REAL de cada párrafo con estimarTokens (no una media por carácter): un párrafo de cifras o CJK pesa mucho más
    const piezas = [];
    const meter = (s, nivel) => {
      if (estimarTokens(s) <= util) { piezas.push(s); return; }
      if (nivel === 0 && s.includes("\n")) { for (const l of s.split("\n")) meter(l, 1); return; }
      if (s.length <= 1) { piezas.push(s); return; }
      let m = Math.floor(s.length / 2);
      const c = s.charCodeAt(m);
      if (c >= 0xdc00 && c <= 0xdfff) m++;                          // no partir un emoji (par sustituto)
      const corte = s.lastIndexOf(" ", m);
      if (corte > s.length / 4) m = corte + 1;                         // mejor entre palabras
      meter(s.slice(0, m), 2); meter(s.slice(m), 2);
    };
    for (const p of texto.split("\n\n")) meter(p, 0);
    let grupos = [];
    let actual = [], usado = 0;
    for (const p of piezas) {
      const coste = estimarTokens(p) + 1;
      if (actual.length && usado + coste > util) { grupos.push(actual); actual = []; usado = 0; }
      actual.push(p); usado += coste;
    }
    if (actual.length) grupos.push(actual);
    // comprobación final: ningún grupo puede pasar del presupuesto útil (si pasa, se parte en dos)
    for (let cambio = true; cambio;) {
      cambio = false;
      grupos = grupos.flatMap((g) => {
        if (g.length < 2 || estimarTokens(g.join("\n\n")) <= util) return [g];
        cambio = true;
        return [g.slice(0, g.length >> 1), g.slice(g.length >> 1)];
      });
    }
    return grupos.map((g, i) => {
      const cab = `[Parte ${i + 1} de ${grupos.length} · ${fuente}]` + (preambulo ? `\n[${preambulo}]` : ""), t = `${cab}\n\n${g.join("\n\n")}`;
      return { indice: i + 1, total: grupos.length, nombreArchivo: nombreParte(raiz, i + 1, grupos.length, ext), texto: t, tokens: estimarTokens(t), descripcion: `bloque ${i + 1} del documento` };
    });
  }
  /* Partes de un resultado (vacío si cabe entero en una parte) */
  function partesDe(r, presupuesto, preambulo = "") {
    if (r.tokensDespues <= presupuesto) return [];
    if (r.esTabla) return dividirTablas(r.bloques, r.nombre, presupuesto, r.formato, preambulo);
    return dividirTexto(r.textoOptimizado, r.nombre, presupuesto, ".md", preambulo);
  }

  /* ============================================================ mensajes para Gemini (Métodos A y B, cuaderno) */
  const ESCRIBE = "[ESCRIBE AQUÍ LO QUE NECESITAS]";
  const ARCHIVO_CONTEXTO = "00_contexto_para_gemini.md", ARCHIVO_LEEME = "LEEME_como_enviar_a_Gemini.txt";
  const unir = (...frases) => frases.filter((f) => f && f.trim()).map((f) => f.trim()).join(" ");
  const peticionDe = (ctx) => (String(ctx.peticion || "").trim() ? String(ctx.peticion).trim().replace(/\s+/g, " ") : ESCRIBE);
  const frasesContexto = (ctx) => { const t = String(ctx.contexto || "").replace(/\s+/g, " ").trim(); return t ? `Contexto: ${t}` : ""; };
  /* Línea de contexto que se repite al principio de cada parte */
  function preambuloDe(ctx, max = 700) {
    const bits = [];
    if (String(ctx.peticion || "").trim()) bits.push("Objetivo: " + String(ctx.peticion).replace(/\s+/g, " ").trim());
    if (String(ctx.contexto || "").trim()) bits.push(frasesContexto(ctx));
    const t = bits.join(" · ");
    return t.length > max ? t.slice(0, max - 1).trim() + "…" : t;
  }
  function estadoAjuste(total, maxParte, memoria) {
    const cabe = total <= memoria && total <= maxParte;
    return cabe ? "single" : total <= memoria * 0.8 ? "parts" : "overflow";
  }
  const estadoCuaderno = (fuentes, limite, total) => (limite && fuentes > limite ? "too_many_sources" : total > COMODIDAD_CUADERNO ? "large" : "ok");
  /* Mensajes listos para copiar: single, first, last, partial (chat) y notebook, notebook_partial (cuaderno) */
  function mensajes(fuente, n, esTabla, ctx = {}, patron = "", conResumen = false) {
    const pista = esTabla ? "Las notas y leyendas que hay encima de cada tabla explican los códigos y las columnas que tienen el mismo valor en todas las filas." : "";
    const propio = "Si para responder usas conocimiento que no está en los datos, indícalo expresamente.";
    const pet = `Mi petición es: ${peticionDe(ctx)}`, contexto = frasesContexto(ctx);
    const pat = patron || `${raizNombre(fuente)}_parteXXde${String(n).padStart(2, "0")}`;
    const extra = conResumen ? `además del resumen estadístico y la ficha «${ARCHIVO_CONTEXTO}»` : `además de la ficha «${ARCHIVO_CONTEXTO}»`;
    const fuentes = n > 1 ? `«${fuente}» dividido en ${n} partes (fuentes «${pat}»)` : `«${fuente}»`;
    return {
      single: unir(`El archivo adjunto contiene los datos completos de «${fuente}».`, pista, contexto, "Usa únicamente estos datos y, si algo no aparece en ellos, dímelo.", propio, pet),
      first: unir(`Te voy a enviar los datos de «${fuente}» divididos en ${n} partes.`, esTabla ? "Cada parte repite la fila de cabecera y las notas necesarias para entenderla." : "",
        contexto, `No analices nada todavía: después de cada parte responde solo «Recibida parte X de ${n}».`, `Cuando tengas las ${n} partes te diré qué necesito.`),
      last: unir(`Ya tienes las ${n} partes.`, pista, "Usa únicamente estos datos y, si algo no aparece, dímelo.", propio, pet),
      partial: unir(`Esta es la parte X de ${n} de «${fuente}».`, contexto, pet, `Hazlo usando SOLO ${esTabla ? "las filas" : "el texto"} de esta parte.`,
        "Si el resultado son cifras, dámelas como conteos y sumas (no solo medias o porcentajes) para poder combinar después todas las partes."),
      notebook: unir(`En las fuentes de este cuaderno tienes ${fuentes}, ${extra}.`, pista, contexto,
        n > 1 ? "Revisa TODAS las partes, no solo las primeras, e indica de qué parte sale cada dato." : "", propio, pet),
      notebook_partial: unir(n > 1 ? `Mira SOLO la fuente «${pat}» (parte X de ${n}).` : `Mira la fuente «${fuente}».`, pet,
        "Al terminar, resume lo que hayas encontrado en una lista corta (elemento y motivo). Cuando hayamos revisado todas las partes te pediré la conclusión final."),
    };
  }
  const combinarB = "Al final, pega en un chat nuevo todos los resultados parciales y pide que los combine sumando los conteos y las sumas.";
  /* Ficha de contexto para el primer mensaje o la primera fuente del cuaderno. datos = [[nombre, descripción, archivos]] */
  function fichaContexto(ctx, datos) {
    const l = ["# Contexto para Gemini", ""];
    if (String(ctx.peticion || "").trim()) l.push("## Qué necesito", "", String(ctx.peticion).trim(), "");
    if (String(ctx.contexto || "").trim()) l.push("## Contexto", "", String(ctx.contexto).trim(), "");
    l.push("## Datos disponibles", "");
    for (const [nombre, descripcion, archivos] of datos) {
      l.push(`- **${nombre}**: ${descripcion}`);
      if (archivos.length) l.push(`  - Archivos: ${(archivos.length <= 12 ? archivos : [...archivos.slice(0, 3), "…", ...archivos.slice(-2)]).join(", ")}`);
    }
    l.push("", "## Cómo trabajar con estos datos", "",
      "- Las partes son trozos del mismo archivo; cada una repite la cabecera, las notas y las leyendas.",
      "- Revisa todas las partes antes de responder e indica de qué parte sale cada dato.",
      "- Los datos son la fuente de verdad. Si usas conocimiento propio, dilo explícitamente.",
      "- Para cifras exactas (totales, medias) usa el resumen estadístico, calculado sobre todas las filas.");
    return l.join("\n").trim() + "\n";
  }
  function descripcionDatos(r, partes) {
    let d;
    if (r.esTabla) {
      d = r.bloques.map((b) => `${etiquetaBloque(b)}: ${fmtInt(b.filas.length)} filas; columnas: ${[...b.columnas, ...Object.keys(b.constantes)].join(", ")}`).join("; ") + ".";
      const notas = r.bloques.flatMap((b) => b.notas).slice(0, 6);
      if (notas.length) d += " Notas: " + notas.join(" ");
    } else d = `Documento (${r.descripcion}), ~${fmtTokens(r.tokensDespues)} tokens.`;
    if (partes.length) d += ` Dividido en ${partes.length} partes.`;
    const archivos = partes.length ? partes.map((p) => p.nombreArchivo) : r.archivos.map(([n]) => n);
    if (r.resumenMd) archivos.push(`${raizNombre(r.nombre)}_resumen.md`);
    return [r.nombre, d, archivos];
  }
  /* LEEME con los mensajes listos para copiar (va dentro del .zip) */
  function instrucciones(r, partes, ajustes, ctx = {}) {
    const n = partes.length || 1, total = r.tokensDespues, cuaderno = !!ajustes.cuaderno;
    const patron = partes.length ? partes[0].nombreArchivo.replace("parte01", "parteXX").replace("parte001", "parteXXX") : "";
    const resumen = r.resumenMd ? `${raizNombre(r.nombre)}_resumen.md` : "";
    const m = mensajes(r.nombre, n, r.esTabla, ctx, patron, !!resumen), raya = "-".repeat(60), o = [];
    o.push(`CÓMO ENVIAR «${r.nombre}» A ${cuaderno ? "UN CUADERNO DE GEMINI" : "GEMINI"}`);
    o.push("=".repeat(Math.min(80, o[0].length)));
    o.push(`Tamaño optimizado: ~${fmtInt(total)} tokens · ${cuaderno ? `Partes: ${n}` : `Memoria de tu plan: ~${fmtInt(ajustes.contexto)} tokens`} · Máximo por parte: ~${fmtInt(ajustes.parte)} tokens`);
    if (r.avisos.length) o.push("", ...r.avisos.map((a) => `• ${a}`));
    o.push("");
    if (cuaderno) {
      o.push("1) Añade estos archivos como FUENTES de tu cuaderno:", `   · ${ARCHIVO_CONTEXTO}  (objetivo y contexto)`);
      if (resumen) o.push(`   · ${resumen}  (~${fmtInt(r.resumenTokens)} tokens, cifras exactas de todas las filas)`);
      if (partes.length) partes.forEach((p) => o.push(`   · ${p.nombreArchivo}  (~${fmtInt(p.tokens)} tokens) → ${p.descripcion}`));
      else r.archivos.forEach(([a]) => o.push(`   · ${a}`));
      const nf = (partes.length || r.archivos.length) + 1 + (resumen ? 1 : 0);
      if (ajustes.fuentes) {
        o.push(`   Total: ${nf} fuentes (tu plan permite unas ${ajustes.fuentes} por cuaderno).`);
        if (nf > ajustes.fuentes) o.push("   ⚠️ Son demasiadas fuentes: sube «Tamaño máximo de cada parte» o reduce filas y columnas.");
      }
      o.push("   Si ya tenías versiones anteriores de estos archivos en el cuaderno, bórralas para que Gemini", "   no mezcle datos viejos con los nuevos.", "",
        "2) En el chat del cuaderno escribe:", raya, m.notebook, raya);
      if (n > 1) o.push("", "3) Si ves que se salta partes o se queda corto, ve parte por parte:", raya, m.notebook_partial, raya);
      o.push("", "CONSEJOS PARA CUADERNOS", "• Con fuentes muy grandes Gemini no siempre revisa todas las filas en cada respuesta. Cuantas menos filas, más fiable: filtra, quita columnas que no necesites, ordena y quédate con las primeras.");
    } else if (estadoAjuste(total, ajustes.parte, ajustes.contexto) === "single") {
      o.push(`✅ Cabe en un solo mensaje. Adjunta ${r.archivos.length === 1 ? r.archivos[0][0] : "los archivos generados"} y escribe tu petición, por ejemplo:`, "", raya, m.single, raya);
    } else {
      if (estadoAjuste(total, ajustes.parte, ajustes.contexto) === "overflow") {
        o.push("⚠️ AVISO: el total supera la memoria de tu plan. Aunque envíes las partes, Gemini irá olvidando las primeras. Lo más eficaz es:");
        if (resumen) o.push(`   1. Enviar primero el RESUMEN ESTADÍSTICO (${resumen}, ~${fmtInt(r.resumenTokens)} tokens): cifras exactas de TODAS las filas.`);
        o.push("   2. Reducir los datos: quitar columnas que no necesites, filtrar, usar una muestra de filas o activar «Codificar textos repetidos».",
          "   3. Si de verdad necesitas recorrer todas las filas, usar el MÉTODO B (parte por parte, con resultados parciales que luego se combinan).", "");
      }
      o.push(`MÉTODO A — Enviar las ${n} partes en el mismo chat`, "", "1) Primer mensaje (cópialo tal cual):", raya, m.first, raya, "",
        "2) Después, un mensaje por cada parte: adjunta el archivo y escribe «Parte X de N».");
      partes.forEach((p) => o.push(`   · ${p.nombreArchivo}  (~${fmtInt(p.tokens)} tokens) → ${p.descripcion}`));
      o.push("", "3) Último mensaje:", raya, m.last, raya, "", "MÉTODO B — Parte por parte (cuando no cabe todo o Gemini se pierde)",
        "Abre un chat por parte (o usa el mismo) y en cada una escribe:", raya, m.partial, raya, combinarB);
    }
    o.push("", "CONSEJOS");
    if (!cuaderno) o.push(`• En el .zip tienes «${ARCHIVO_CONTEXTO}» con tu petición y el contexto: puedes adjuntarlo en el primer mensaje.`);
    o.push("• Si Gemini da error al subir una parte, baja «Tamaño máximo de cada parte» y vuelve a descargar.");
    if (r.esTabla) o.push("• Para cifras exactas (medias, totales, porcentajes) sobre miles de filas, no te fíes de lo que la IA «lee»: usa el resumen estadístico o pide a Gemini que haga el cálculo con código.");
    o.push("• Los tokens son una estimación local con margen de seguridad; el recuento exacto lo da Gemini (countTokens).");
    return o.join("\n");
  }
  /* Archivos del .zip de un resultado: ficha de contexto + partes (o archivo completo) + resumen + LEEME */
  function archivosParaEnviar(r, partes, ajustes, ctx = {}, carpeta = "", conFicha = true) {
    const pre = carpeta ? carpeta + "/" : "", out = [];
    if (conFicha) out.push([pre + ARCHIVO_CONTEXTO, fichaContexto(ctx, [descripcionDatos(r, partes)])]);
    if (partes.length) out.push(...partes.map((p) => [pre + p.nombreArchivo, p.texto]));
    else out.push(...r.archivos.map(([n, c]) => [pre + n, c]));
    if (r.resumenMd) out.push([pre + `${raizNombre(r.nombre)}_resumen.md`, r.resumenMd]);
    out.push([pre + ARCHIVO_LEEME, instrucciones(r, partes, ajustes, ctx)]);
    return out;
  }

  /* ============================================================ .zip sin dependencias (respaldo si JSZip no carga) */
  const TABLA_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(bytes) { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = TABLA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
  /* Nombres repetidos -> nombre_2.ext (como en el .zip de TokenDiet) */
  function nombresUnicos(archivos) {
    const usados = new Map();
    return archivos.map(([nombre, c]) => {
      const k = (usados.get(nombre) || 0) + 1;
      usados.set(nombre, k);
      return [k === 1 ? nombre : nombre.replace(/(\.[^./]+)?$/, (ext) => `_${k}${ext || ""}`), c];
    });
  }
  /* ZIP «store» (sin compresión) en UTF-8: suficiente para textos y válido en cualquier sistema */
  function zipAlmacen(archivos, fecha = new Date(2026, 0, 1)) {
    const enc = new TextEncoder(), locales = [], centrales = [];
    let offset = 0;
    const dosT = ((fecha.getHours() << 11) | (fecha.getMinutes() << 5) | (fecha.getSeconds() >> 1)) & 0xffff;
    const dosD = (((fecha.getFullYear() - 1980) << 9) | ((fecha.getMonth() + 1) << 5) | fecha.getDate()) & 0xffff;
    for (const [nombre, contenido] of nombresUnicos(archivos)) {
      const n = enc.encode(nombre), d = typeof contenido === "string" ? enc.encode(contenido) : contenido, crc = crc32(d);
      const lh = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, dosT, 2], [12, dosD, 2], [14, crc, 4], [18, d.length, 4], [22, d.length, 4], [26, n.length, 2], [28, 0, 2]]
        .forEach(([o, v, t]) => (t === 4 ? lh.setUint32(o, v, true) : lh.setUint16(o, v, true)));
      const ch = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, dosT, 2], [14, dosD, 2], [16, crc, 4], [20, d.length, 4], [24, d.length, 4],
        [28, n.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, offset, 4]].forEach(([o, v, t]) => (t === 4 ? ch.setUint32(o, v, true) : ch.setUint16(o, v, true)));
      locales.push(new Uint8Array(lh.buffer), n, d);
      centrales.push(new Uint8Array(ch.buffer), n);
      offset += 30 + n.length + d.length;
    }
    const tamCentral = centrales.reduce((a, b) => a + b.length, 0), fin = new DataView(new ArrayBuffer(22)), nArch = centrales.length / 2;
    [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, nArch, 2], [10, nArch, 2], [12, tamCentral, 4], [16, offset, 4], [20, 0, 2]].forEach(([o, v, t]) => (t === 4 ? fin.setUint32(o, v, true) : fin.setUint16(o, v, true)));
    const piezas = [...locales, ...centrales, new Uint8Array(fin.buffer)], out = new Uint8Array(piezas.reduce((a, b) => a + b.length, 0));
    let p = 0;
    for (const x of piezas) { out.set(x, p); p += x.length; }
    return out;
  }

  return {
    // formato y planes
    fmtInt, fmtTokens, fmtKB, plano, PLANES, PARTE_CUADERNO, COMODIDAD_CUADERNO, MULTIMEDIA,
    // tokens y texto
    MARGEN, tokensBrutos, estimarTokens, tokensPorCaracter, repararMojibake, decodificar, bytesUtf8,
    // tablas
    Fecha, leerFecha, detectarSeparador, leerCsv, lineaCsv, fmtNumero, fmtCelda, detectarCabecera, tablaDesdeRejilla, tablasJson, tablaCsv, pareceTabla,
    FILTROS, describirFiltro, cumpleFiltro, construirBloque, renderBloque, cabezaBloque, notasBloque, resumenEstadistico, perfilColumna, cuantil,
    // documentos
    limpiarPaginas, limpiarRepeticiones, normalizarDocumento, compactarTablasMarkdown, limpiarFlotantes,
    // resultados, partes y mensajes
    optimizarTablas, optimizarDocumento, ahorroPct, queOcupaMas, dividirTablas, dividirTexto, partesDe, preambuloDe, estadoAjuste, estadoCuaderno,
    mensajes, fichaContexto, instrucciones, archivosParaEnviar, descripcionDatos, ESCRIBE, ARCHIVO_CONTEXTO, ARCHIVO_LEEME, raizNombre,
    // zip
    crc32, zipAlmacen, nombresUnicos,
  };
});
