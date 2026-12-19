/* AI Flu Project · #p3 · Tasador hedónico rápido con las 6.141 viviendas reales de Madrid (sin DOM ni red)
   ======================================================================================================
   Modelo hedónico MCO, como en el cuaderno (que lo estimaba con errores HC1 y marcaba oportunidades y sobrevaloradas
   con |z| > 1 en su mapa de valoración):
     ln(precio) = β0 + β1·ln(m²) + β2·habitaciones + β3·distancia al metro (km) + β4·antigüedad + β5·antigüedad² + Σ δ_d·distrito_d + ε
   El precio «justo» corrige el sesgo de retransformación con el factor de Duan (media de exp(residuo)).
   Veredicto con el residuo estandarizado z = (ln precio pedido − ln precio estimado)/σ:
     z < −1 Infravalorado · |z| ≤ 1 En precio · z > 1 Sobrevalorado. Y su posición en el distrito (percentil de €/m²).
   Web: window.SIM_VIV · Node: module.exports (tests_stand/proyectos.test.cjs). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.SIM_VIV = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";
  const ANIO_REF = 2026;
  // filas de assets/p3_vivienda/viviendas.js: [distrito, x, y, m2, habitaciones, precio, metro_km, año]
  const C = { d: 0, m2: 3, hab: 4, precio: 5, metro: 6, anio: 7 };
  /* Variables explicativas de una vivienda (el distrito 0 es la referencia) */
  function regresores(v, nD) {
    const edad = Math.max(0, ANIO_REF - v.anio) / 100;
    const x = [1, Math.log(v.m2), v.hab, v.metro, edad, edad * edad];
    for (let d = 1; d < nD; d++) x.push(v.d === d ? 1 : 0);
    return x;
  }
  /* Resuelve A·b = c (simétrica definida positiva) por Cholesky */
  function cholesky(A, c) {
    const n = A.length, L = A.map(() => new Float64Array(n));
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
      let s = A[i][j];
      for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
      if (i === j) { if (s <= 1e-12) throw new Error("matriz singular"); L[i][i] = Math.sqrt(s); } else L[i][j] = s / L[j][j];
    }
    const y = new Float64Array(n), b = new Float64Array(n);
    for (let i = 0; i < n; i++) { let s = c[i]; for (let k = 0; k < i; k++) s -= L[i][k] * y[k]; y[i] = s / L[i][i]; }
    for (let i = n - 1; i >= 0; i--) { let s = y[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * b[k]; b[i] = s / L[i][i]; }
    return Array.from(b);
  }
  /* MCO sobre las filas reales: coeficientes, σ, R², factor de Duan y €/m² ordenados por distrito */
  function ajustar(filas, nD) {
    const viv = filas.filter((f) => f[C.precio] > 0 && f[C.m2] > 0).map((f) => ({ d: f[C.d], m2: f[C.m2], hab: f[C.hab], metro: f[C.metro], anio: f[C.anio], precio: f[C.precio] }));
    const k = 6 + nD - 1, XtX = Array.from({ length: k }, () => new Float64Array(k)), Xty = new Float64Array(k);
    const X = viv.map((v) => regresores(v, nD)), y = viv.map((v) => Math.log(v.precio));
    X.forEach((x, i) => { for (let a = 0; a < k; a++) { Xty[a] += x[a] * y[i]; for (let b = 0; b <= a; b++) XtX[a][b] += x[a] * x[b]; } });
    for (let a = 0; a < k; a++) for (let b = a + 1; b < k; b++) XtX[a][b] = XtX[b][a];
    const beta = cholesky(XtX, Xty);
    const pred = X.map((x) => x.reduce((s, xi, j) => s + xi * beta[j], 0)), res = y.map((v, i) => v - pred[i]);
    const ssr = res.reduce((s, e) => s + e * e, 0), my = y.reduce((s, v) => s + v, 0) / y.length, sst = y.reduce((s, v) => s + (v - my) ** 2, 0);
    const eurm2 = Array.from({ length: nD }, () => []);
    viv.forEach((v) => eurm2[v.d].push(v.precio / v.m2));
    eurm2.forEach((l) => l.sort((a, b) => a - b));
    return { beta, n: viv.length, k, sigma: Math.sqrt(ssr / (viv.length - k)), r2: 1 - ssr / sst, duan: res.reduce((s, e) => s + Math.exp(e), 0) / res.length, nD, eurm2 };
  }
  const lnEstimado = (M, v) => regresores(v, M.nD).reduce((s, xi, j) => s + xi * M.beta[j], 0);
  const VEREDICTOS = ["Infravalorado", "En precio", "Sobrevalorado"];
  /* Tasación de una vivienda concreta y su precio pedido */
  function tasar(M, v) {
    const ln = lnEstimado(M, v), justo = Math.exp(ln) * M.duan, z = (Math.log(v.precio) - ln) / M.sigma;
    const lista = M.eurm2[v.d] || [], pm2 = v.precio / v.m2;
    let menores = 0;
    for (const x of lista) if (x < pm2) menores++;
    return { justo, desviacionPct: (100 * (v.precio - justo)) / justo, z, veredicto: z < -1 ? VEREDICTOS[0] : z > 1 ? VEREDICTOS[2] : VEREDICTOS[1],
      percentil: lista.length ? (100 * menores) / lista.length : null, eurm2: pm2, eurm2Mediano: lista.length ? lista[Math.floor(lista.length / 2)] : null, ofertas: lista.length,
      // intervalo coherente con el veredicto: un precio pedido dentro de exp(ln p̂ ± σ) tiene |z| ≤ 1 («En precio»)
      intervalo: [Math.exp(ln - M.sigma), Math.exp(ln + M.sigma)] };
  }
  /* Vivienda típica de un distrito (medianas reales) para rellenar el formulario */
  function tipica(filas, d) {
    const f = filas.filter((x) => x[C.d] === d), med = (j) => { const s = f.map((x) => x[j]).sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
    return f.length ? { d, m2: med(C.m2), hab: med(C.hab), metro: med(C.metro), anio: med(C.anio), precio: med(C.precio) } : null;
  }
  /* Cuerpo «tasacion» para /api/vivienda (esquema cerrado del servidor) */
  const r2 = (x) => Math.round(x * 100) / 100;
  const acotar = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  /* Cotas = las del esquema cerrado del servidor (desviación −100…100.000 %, z −50…50): una tasación extrema se satura en
     vez de provocar un 422 */
  const COTAS = { desviacion_pct: [-100, 100_000], z: [-50, 50] };
  function cuerpoTasacion(distrito, v, t, M) {
    // Conservar el lado del umbral ±1 al mostrar y enviar z con dos decimales.
    let z = r2(acotar(t.z, ...COTAS.z));
    if (Math.abs(t.z) > 1 && Math.abs(z) === 1) z = Math.sign(t.z) * 1.01;
    return { distrito, m2: r2(v.m2), habitaciones: Math.round(v.hab), metro_km: r2(v.metro), anio: Math.round(v.anio), precio_pedido: Math.round(v.precio),
      precio_justo: Math.round(t.justo), desviacion_pct: r2(acotar(t.desviacionPct, ...COTAS.desviacion_pct)), z, veredicto: t.veredicto, percentil_distrito: t.percentil === null ? 0 : r2(t.percentil), r2: r2(M.r2) };
  }
  return { ANIO_REF, regresores, cholesky, ajustar, lnEstimado, tasar, tipica, cuerpoTasacion, VEREDICTOS, COTAS };
});
