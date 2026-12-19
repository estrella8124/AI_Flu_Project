/* AI Flu Project · #p2 · Financiación de la UAH: cuello de botella de Leontief y brecha salarial de Becker (sin DOM)
   ======================================================================================================
   1) Capital útil 2026–2031 (dinámica del informe): K_t = K_{t−1} + I_t − δ·K_{t−1}, con K_2025 implícito = D_2026 / δ.
   2) Producción educativa de Leontief (factores complementarios, sin sustitución):
        ΔY = min(α·ΔK, β·ΔI_doc, γ·ΔD_eval)
      ΔK en puntos porcentuales de capital útil 2031 frente a 2025; ΔI_doc = puntos de créditos con Python/datos/IA sobre
      el 15 % actual; ΔD_eval = puntos de exigencia evaluadora sobre el 35 actual. ΔY en €/año de productividad del egresado.
   3) Becker (formación general): el salario inicial es w₀ = VPMgL − C_train. La empresa descuenta lo que le cuesta
      adiestrar al egresado; en 2026 un egresado ADE-UAH (30.450 €) cobra 6.350 € menos que uno de la UC3M (36.800 €).
      Cada euro de productividad que la universidad aporta (ΔY) es un euro menos de C_train y uno más de salario.
   Calibración (para reproducir el informe): α hace que el plan de inversión del informe baste para cerrar toda la brecha;
   β = 118 €/punto y γ = 128,75 €/punto reproducen el Escenario 1 (33.400 €: +25 y +25 puntos) y el Escenario 2
   (35.600 €: +45 y +40 puntos), con distinto factor limitante en cada uno.
   Web: window.SIM_UAH · Node: module.exports (tests_stand/proyectos.test.cjs). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.SIM_UAH = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";
  const DATOS = {
    I0: 26.92, D0: 15.73, delta0: 0.085,                // dinamica_capital_depreciacion_uah (2026)
    plan: [26.92, 31, 34, 35, 35, 35],                    // inversión Cap. 6 del informe 2026–2031 (M€)
    salarioUAH: 30450, salarioUC3M: 36800,                 // base media de cotización a 4 años (ADE)
    escenario1: 33400, escenario2: 35600,                  // reformas del informe (presupuesto constante / contrato-programa)
    base: { relevancia: 15, exigencia: 35 },
  };
  const K0 = DATOS.D0 / DATOS.delta0;                      // capital implícito a cierre de 2025 (≈ 185 M€)
  const ANIOS = [2026, 2027, 2028, 2029, 2030, 2031];
  const BRECHA = DATOS.salarioUC3M - DATOS.salarioUAH;     // 6.350 €
  /* Capital útil año a año. inversion: M€/año desde 2027 (2026 es el dato real) o la serie del plan */
  function capitalUtil({ inversion = null, delta = 0.085, mantenimiento = 0.06 } = {}) {
    let K = K0, acum = 0;
    return ANIOS.map((anio, i) => {
      const I = i === 0 ? DATOS.I0 : inversion === null ? DATOS.plan[i] : inversion, D = delta * K;
      acum += I; K = K + I - D;
      return { anio, K, I, D, mantenimiento: mantenimiento * acum, rigido: D + mantenimiento * acum };
    });
  }
  const dK = (serie) => ((serie[serie.length - 1].K - K0) / K0) * 100;
  const DK_PLAN = dK(capitalUtil());                        // ≈ +45,9 puntos con el plan del informe
  const COEF = { alfa: BRECHA / DK_PLAN, beta: 118, gamma: 128.75 };
  /* Leontief: los tres «techos» y el factor limitante (el menor) */
  function leontief({ dCapital, relevancia, exigencia }) {
    const techos = { capital: COEF.alfa * dCapital, curricular: COEF.beta * (relevancia - DATOS.base.relevancia), evaluacion: COEF.gamma * (exigencia - DATOS.base.exigencia) };
    const limitante = Object.keys(techos).reduce((a, b) => (techos[b] < techos[a] ? b : a));
    return { techos, limitante, dY: techos[limitante] };
  }
  /* Becker: ΔY reduce el coste de adiestramiento que descuenta la empresa y acorta la brecha con la UC3M */
  function becker(dY) {
    // ΔY ≤ BRECHA: con C_train extra = 0 € la UAH iguala a la UC3M, nunca la supera (el modelo no da para más)
    const d = Math.min(dY, BRECHA), salario = DATOS.salarioUAH + d, brecha = DATOS.salarioUC3M - salario;
    return { salario, brecha, cTrainExtra: Math.max(0, BRECHA - d), cierrePct: (100 * d) / BRECHA };
  }
  const ESCENARIOS = {
    // inversion: null = senda EXACTA del informe (26,92 · 31 · 34 · 35 · 35 · 35 M€)
    inercia: { etiqueta: "Inercia", inversion: null, delta: 8.5, mantenimiento: 6, relevancia: 15, exigencia: 35, ayuda: "Plan de inversión del informe sin reformar ni el currículo ni la evaluación." },
    ladrillo: { etiqueta: "Solo ladrillo", inversion: 70, delta: 8.5, mantenimiento: 6, relevancia: 15, exigencia: 35, ayuda: "Duplicar el Capítulo 6 sin tocar lo que se enseña ni cómo se evalúa." },
    integral: { etiqueta: "Reforma integral", inversion: null, delta: 8.5, mantenimiento: 6, relevancia: 60, exigencia: 75, ayuda: "Plan de inversión + currículo con Python, datos e IA + evaluación exigente (Escenario 2 del informe)." },
  };
  /* Todo el modelo a la vez (lo que pinta la web) */
  function modelo({ inversion = null, delta, mantenimiento, relevancia, exigencia }) {
    const serie = capitalUtil({ inversion, delta: delta / 100, mantenimiento: mantenimiento / 100 }), plan = capitalUtil({ delta: delta / 100, mantenimiento: mantenimiento / 100 });
    const L = leontief({ dCapital: dK(serie), relevancia, exigencia });
    return { serie, plan, dCapital: dK(serie), ...L, ...becker(L.dY) };
  }
  return { DATOS, K0, ANIOS, BRECHA, COEF, DK_PLAN, capitalUtil, dK, leontief, becker, ESCENARIOS, modelo };
});
