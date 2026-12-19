/* AI Flu Project · #p1 · Analizador de discurso / titular financiero (respaldo determinista léxico, sin DOM ni red)
   Mismo contrato que POST /api/multimodal: {tema, cita_clave, cita_verificada, sentimiento (−1 dovish … +1 hawkish),
   tono, impacto_mercado, explicacion}. La cita clave es SIEMPRE una frase literal del texto. El sentimiento alimenta el
   Monte Carlo de Merton del proyecto: un mensaje restrictivo (hawkish) baja la rentabilidad esperada de la renta variable,
   sube la volatilidad y la frecuencia de saltos; uno expansivo (dovish), al revés.
   Web: window.SIM_MULTI · Node: module.exports (tests_stand/proyectos.test.cjs). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.SIM_MULTI = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";
  /* Ejemplos reales (traducciones de los comunicados oficiales; verificados el 18-12-2026) */
  const EJEMPLOS = [
    { id: "bce", etiqueta: "🇪🇺 BCE · 27-07-2023", fuente: "BCE, decisiones de política monetaria del 27-07-2023 (traducción)",
      texto: "El Consejo de Gobierno ha decidido hoy subir los tres tipos de interés oficiales del BCE en 25 puntos básicos. La inflación sigue bajando, pero se espera que siga siendo demasiado alta durante demasiado tiempo." },
    { id: "fed", etiqueta: "🇺🇸 Fed · 18-09-2024", fuente: "Reserva Federal, comunicado del FOMC del 18-09-2024 (traducción)",
      texto: "A la luz de los avances en la inflación y del balance de riesgos, el Comité decidió reducir el rango objetivo del tipo de los fondos federales en 1/2 punto porcentual, hasta el 4-3/4 a 5 por ciento." },
    { id: "resultados", etiqueta: "📊 Resultados del BCE 2023", fuente: "BCE, cuentas anuales de 2023, nota de prensa del 22-02-2024 (traducción)",
      texto: "El BCE registró en 2023 una pérdida de 1.266 millones de euros tras liberar 6.600 millones de su provisión para riesgos financieros. La subida de los tipos de interés para combatir la inflación encareció los intereses de sus pasivos a tipo variable." },
  ];
  const plano = (s) => String(s == null ? "" : s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  /* Léxico (español e inglés, sin tildes). Peso > 0 hawkish (restrictivo), < 0 dovish (expansivo), 0 informativo */
  const LEXICO = [
    [/\b(sub(e|en|ir|ida|imos|ira|iran)|elev(a|ar|acion)|aument(a|ar|o)|increment(a|ar|o))\b[^.;:]{0,40}?\b(tipos?|interes(es)?|rango objetivo)\b/g, 1.0, "subida de tipos"],
    [/\b(raise[sd]?|hike[sd]?|increase[sd]?)\b[^.;:]{0,40}?\b(rates?|target range)\b/g, 1.0, "subida de tipos"],
    [/\b(endurec\w*|restrictiv\w*|tensionamiento|tighten\w*)/g, 0.7, "política restrictiva"],
    [/demasiado alta|too high|inflacion (persistente|elevada)|presiones inflacionistas|inflationary pressures|sobrecalentamiento/g, 0.8, "inflación demasiado alta"],
    [/(combatir|luchar contra|frenar) la inflacion|fight(ing)? inflation/g, 0.6, "lucha contra la inflación"],
    [/reduccion del balance|quantitative tightening/g, 0.5, "reducción del balance"],
    [/\b(baj(a|an|ar|ada|amos|ara|aran)|reduc(e|en|ir|cion)|recort(a|an|ar|e)|rebaj(a|an|ar))\b[^.;:]{0,40}?\b(tipos?|interes(es)?|rango objetivo)\b/g, -1.0, "bajada de tipos"],
    [/\b(cut[s]?|lower(ed|s)?|reduce[sd]?)\b[^.;:]{0,40}?\b(rates?|target range)\b/g, -1.0, "bajada de tipos"],
    [/\b(estimulos?|acomodatici\w*|expansiv\w*|flexibiliz\w*|relajacion|easing|accommodative)\b/g, -0.7, "política expansiva"],
    [/avances en la inflacion|progress on inflation|inflacion (sigue bajando|se modera|a la baja|cede)|desinflacion|disinflation/g, -0.5, "inflación cediendo"],
    [/desaceleracion|recesion|debilidad|slowdown|recession|riesgos a la baja|downside risks/g, -0.6, "debilidad económica"],
    [/apoyo al (empleo|crecimiento)|apoyar (el empleo|la economia|el crecimiento)|support (the )?(economy|employment)/g, -0.4, "apoyo al crecimiento"],
    [/compras de activos|quantitative easing/g, -0.6, "compras de activos"],
    [/mant(ener|iene|endra|enemos|uvo) (los )?tipos|sin cambios|unchanged|hold rates/g, 0, "tipos sin cambios"],
  ];
  // «sin cambios» / «sin variación» no niegan la señal que viene detrás (describen un statu quo, no una negación)
  const NEGACION = /\b(no|sin(?!\s+(?:cambios?|variacion(?:es)?)\b)|not|without|nunca)\b[^.;:]{0,14}$/;
  const frasesDe = (t) => String(t).split(/(?<=[.!?;:])\s+|\n+/).map((f) => f.trim()).filter((f) => f.length >= 8);
  function puntuar(frase) {
    const p = plano(frase), senales = [];
    let total = 0;
    for (const [re, peso, etiqueta] of LEXICO) {
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(p))) {
        const neg = NEGACION.test(p.slice(Math.max(0, m.index - 20), m.index));
        const w = neg ? -0.5 * peso : peso;
        total += w;
        senales.push({ expresion: frase.slice(m.index, m.index + m[0].length), peso: Math.round(w * 100) / 100, etiqueta: neg ? `${etiqueta} (negada)` : etiqueta });
      }
    }
    return { total, senales };
  }
  const tonoDe = (s) => (s >= 0.25 ? "hawkish" : s <= -0.25 ? "dovish" : "neutral");
  function temaDe(p) {
    if (/tipos?|interes|rango objetivo|rates?/.test(p)) return /perdida|beneficio|provision|resultados|cuentas anuales/.test(p) ? "Resultados y tipos de interés" : "Decisión de tipos de interés";
    if (/perdida|beneficio|provision|resultados|ingresos/.test(p)) return "Resultados financieros";
    if (/inflacion|precios|ipc|inflation/.test(p)) return "Inflación";
    if (/empleo|paro|desempleo|employment|jobs/.test(p)) return "Mercado laboral";
    return "Mensaje financiero";
  }
  const IMPACTO = {
    hawkish: "Bolsa a la baja, rentabilidad de los bonos al alza y moneda más fuerte: el mercado descuenta tipos altos durante más tiempo.",
    dovish: "Bolsa al alza, rentabilidad de los bonos a la baja y moneda más débil: el mercado descuenta financiación más barata.",
    neutral: "Reacción contenida: el mensaje no cambia de forma clara las expectativas de tipos.",
  };
  /* Análisis determinista completo (respaldo del servidor) */
  function analizar(texto) {
    const t = String(texto || "").trim().slice(0, 600), frases = frasesDe(t);
    const puntuadas = (frases.length ? frases : [t]).map((f) => ({ frase: f, ...puntuar(f) }));
    const total = puntuadas.reduce((a, x) => a + x.total, 0), s = Math.round(Math.tanh(total / 2) * 100) / 100;
    let clave = puntuadas[0];
    for (const x of puntuadas) if (Math.abs(x.total) > Math.abs(clave.total)) clave = x;
    const senales = puntuadas.flatMap((x) => x.senales), tono = tonoDe(s);
    const lista = senales.slice(0, 3).map((x) => `«${x.expresion}» (${x.peso > 0 ? "+" : ""}${x.peso.toFixed(1).replace(".", ",")})`).join(", ");
    return { tema: temaDe(plano(t)), cita_clave: clave.frase.slice(0, 220), cita_verificada: true, sentimiento: s, tono, impacto_mercado: IMPACTO[tono],
      explicacion: senales.length ? `Señales léxicas: ${lista}. Suma ${total.toFixed(2).replace(".", ",")} → tanh(suma/2) = ${s.toFixed(2).replace(".", ",")}.` : "No hay expresiones de política monetaria reconocibles: tono neutral.",
      senales };
  }
  /* Sentimiento -> parámetros del Monte Carlo de Merton (μ y σ en tanto por uno; λ saltos al año) */
  const SENSIBILIDAD = { mu: 0.04, sigma: 0.15, lambda: 0.5 };
  function impactoMC(s, base) {
    const x = Math.max(-1, Math.min(1, Number(s) || 0));
    return { mu: base.mu - SENSIBILIDAD.mu * x, sig: base.sig * (1 + SENSIBILIDAD.sigma * Math.abs(x)), lam: base.lam * (1 + SENSIBILIDAD.lambda * Math.max(0, x)) };
  }
  /* Reacción inmediata orientativa ante una sorpresa de esa intensidad (puntos básicos y %) */
  const reaccion = (s) => ({ bonos_pb: Math.round(12 * s), bolsa_pct: Math.round(-12 * s) / 10, divisa_pct: Math.round(6 * s) / 10 });
  return { EJEMPLOS, LEXICO, analizar, puntuar, tonoDe, impactoMC, reaccion, SENSIBILIDAD };
});
