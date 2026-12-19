/* AI Flu Project · #p4 · ABM de Hotelling y Salop: extensiones del cuaderno (sin DOM)
   ==============================================================================
   - Elección del bañista con precio de reserva y calidad: u_i = v + q_i − p − t·d(x, x_i). Compra en el carrito que más
     utilidad le da, y SOLO si u ≥ 0: con un precio de reserva bajo el mercado deja de estar cubierto (clientes perdidos)
     y los carritos ya no tienen tanto incentivo a juntarse en el centro.
   - Métricas: cuota de cada carrito, clientes perdidos y distancia media que caminan los que compran.
   - Salop con costes fijos F (precio de equilibrio p = c + t/n, beneficio t/n² − F): libre entrada n* = √(t/F) frente al
     óptimo social n° = ½·√(t/F), que minimiza F·n + t/(4n); la diferencia de costes es la pérdida de bienestar.
   - Cournot con n empresas y demanda lineal P = v·(1 − Q/N): P = (v + n·c)/(n + 1), Q = N·n/(n + 1)·(1 − c/v).
   Web: window.SIM_ABM · Node: module.exports (tests_stand/proyectos.test.cjs). */
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === "object" && module.exports) module.exports = api;
  else raiz.SIM_ABM = api;
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";
  const distancia = (a, b, circular) => (circular ? Math.min(Math.abs(a - b), 1 - Math.abs(a - b)) : Math.abs(a - b));
  /* Carritos entre los que duda un bañista en x: los empatados EXACTAMENTE en utilidad y distancia ([] si no compra).
     Con dos carritos en el mismo sitio el bañista reparte su compra a partes iguales (simetría [2, 2], no [4, 0]). */
  function empatados(x, posiciones, { circular = false, v = Infinity, p = 0, t = 1, calidades = [] } = {}) {
    let umax = -Infinity, dmin = Infinity, lista = [];
    posiciones.forEach((pos, i) => {
      const d = distancia(x, pos, circular), u = (v === Infinity ? 0 : v) + (calidades[i] || 0) - p - t * d;
      if (u > umax + 1e-12 || (Math.abs(u - umax) <= 1e-12 && d < dmin - 1e-12)) { umax = u; dmin = d; lista = [i]; }
      else if (Math.abs(u - umax) <= 1e-12 && Math.abs(d - dmin) <= 1e-12) lista.push(i);
    });
    return v === Infinity || umax >= -1e-12 ? lista : [];
  }
  /* Carrito elegido por un bañista en x (−1 si no compra). opciones: {circular, v, p, t, calidades[]} */
  function eleccion(x, posiciones, opciones = {}, i = 0) {
    const l = empatados(x, posiciones, opciones);
    return l.length ? l[i % l.length] : -1;
  }
  /* Métricas del mercado para una población de bañistas */
  function mercado(consumidores, posiciones, opciones = {}) {
    const cuotas = posiciones.map(() => 0);
    let perdidos = 0, distTotal = 0;
    for (const x of consumidores) {
      const l = empatados(x, posiciones, opciones);
      if (!l.length) { perdidos++; continue; }
      for (const i of l) cuotas[i] += 1 / l.length;        // empate exacto: a partes iguales
      distTotal += distancia(x, posiciones[l[0]], !!opciones.circular);
    }
    const compran = consumidores.length - perdidos;
    return { cuotas, perdidos, perdidosPct: consumidores.length ? (100 * perdidos) / consumidores.length : 0, distanciaMedia: compran ? distTotal / compran : 0 };
  }
  const alcance = ({ v, p, t, calidades = [] }) => Math.max(0, (v + Math.max(0, ...calidades) - p) / t);
  /* Agrupar vecinos en el paseo, incluido el salto de 1 a 0. */
  function gruposSalop(posiciones) {
    const orden = posiciones.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
    const grupos = [];
    orden.forEach(({ p, i }, j) => {
      if (!j || p - orden[j - 1].p >= 0.015) grupos.push([]);
      grupos.at(-1).push(i);
    });
    if (grupos.length > 1 && 1 + orden[0].p - orden.at(-1).p < 0.015) grupos[0].push(...grupos.pop());
    return grupos.map((g) => g.sort((a, b) => a - b));
  }
  /* Salop con costes fijos: libre entrada frente a óptimo social */
  function salop({ t, F, c = 0 }) {
    const coste = (n) => n * F + t / (4 * n);                 // costes fijos + coste medio de transporte (mercado de tamaño 1)
    const nLibre = Math.sqrt(t / F), nOptimo = 0.5 * Math.sqrt(t / F);
    const entero = (x) => Math.max(1, Math.floor(x + 1e-9));  // en libre entrada solo entra quien no pierde dinero
    const nL = entero(nLibre), nO = [Math.max(1, Math.floor(nOptimo)), Math.ceil(nOptimo)].reduce((a, b) => (coste(b) < coste(a) ? b : a));
    return { nLibre, nOptimo, nL, nO, precio: c + t / nL, beneficio: t / (nL * nL) - F, costeLibre: coste(nL), costeOptimo: coste(nO), perdida: coste(nL) - coste(nO), coste };
  }
  /* Cournot con n empresas, demanda P = v·(1 − Q/N) y coste marginal c */
  function cournot({ n, v, c = 0, N = 1 }) {
    const precio = (v + n * c) / (n + 1), Q = Math.max(0, N * (n / (n + 1)) * (1 - c / v));
    return { precio, Q, qi: Q / n, beneficio: ((precio - c) * Q) / n, margen: precio - c };
  }
  return { distancia, empatados, eleccion, mercado, alcance, gruposSalop, salop, cournot };
});
