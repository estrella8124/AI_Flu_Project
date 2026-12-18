/* AI Flu Project · destino del servidor del stand (validación centralizada con new URL()).
   Orden: destino fijado en esta pestaña desde #config  >  ?api= de la URL  >  enlace de esta sesión (sessionStorage)
          >  guardado en este móvil (localStorage)  >  constante API_STAND_URL de index.html
          >  DEFAULT_API_STAND de index.html (Worker 24/7 «Edición Universidad»)  >  modo autónomo ("").
   Con DEFAULT_API_STAND rellena la web funciona nada más abrirse, sin tocar #config ni pegar ?api=.
   Reglas:
   - Remotos: solo https://. http://localhost:* y http://127.0.0.1:* solo si la web está abierta en este mismo equipo.
   - ?api= (enlaces y QR que circulan): solo túneles https://*.trycloudflare.com y Workers https://*.workers.dev
     (u orígenes locales en local); se guarda el ORIGEN, sin ruta ni parámetros.
   - #config (lo escribe el responsable del stand): cualquier https://.
   - ?api= funciona aunque el almacenamiento del móvil esté bloqueado (guardarlo es opcional).
   Sin dependencias; también se carga en Node para los tests (tests_stand/frontend.test.cjs). */
(function (root) {
  "use strict";
  const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const ETIQ = "[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
  const TUNEL = new RegExp(`^(?:${ETIQ}\\.trycloudflare\\.com|(?:${ETIQ}\\.){1,2}workers\\.dev)$`);   // túnel o Worker
  const CLAVE = "aiflu_api";

  function entornoLocal(loc) {
    loc = loc || (typeof location !== "undefined" ? location : null);
    if (!loc) return false;
    return loc.protocol === "file:" || HOSTS_LOCALES.has(String(loc.hostname || "").toLowerCase());
  }

  /* validarApi(valor, {modo: "param" | "manual", local}) -> {ok: true, url, local} | {ok: false, motivo} */
  function validarApi(valor, { modo = "manual", local = entornoLocal() } = {}) {
    const txt = String(valor == null ? "" : valor).trim();
    if (!txt) return { ok: false, motivo: "URL vacía" };
    if (txt.length > 300 || /[\s"'<>\\`]/.test(txt)) return { ok: false, motivo: "La URL contiene caracteres no válidos" };
    let u;
    try { u = new URL(txt); } catch (e) { return { ok: false, motivo: "URL no válida" }; }
    if (u.username || u.password) return { ok: false, motivo: "La URL no puede llevar usuario ni contraseña" };
    if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, motivo: "La URL debe empezar por https://" };
    const host = u.hostname.toLowerCase(), esLocal = HOSTS_LOCALES.has(host);
    if (esLocal && !local) return { ok: false, motivo: "http://localhost y 127.0.0.1 solo valen con la web abierta en este mismo equipo" };
    if (!esLocal && u.protocol !== "https:") return { ok: false, motivo: "La URL debe empezar por https://" };
    if (modo === "param" && !esLocal && !TUNEL.test(host)) return { ok: false, motivo: "?api= solo admite https://….trycloudflare.com o https://….workers.dev" };
    const url = modo === "param" ? u.origin : (u.origin + u.pathname).replace(/\/+$/, "");
    return { ok: true, url, local: esLocal };
  }

  /* ---------- estado (navegador) ---------- */
  let memoria = null;                     // {url, origen} fijado desde #config en esta pestaña ("" = modo autónomo)
  const leer = (alm) => { try { return root[alm].getItem(CLAVE) || ""; } catch (e) { return ""; } };
  const constante = () => (typeof API_STAND_URL !== "undefined" ? API_STAND_URL : root.API_STAND_URL) || "";  // eslint-disable-line no-undef
  const porDefecto = () => (typeof DEFAULT_API_STAND !== "undefined" ? DEFAULT_API_STAND : root.DEFAULT_API_STAND) || "";  // eslint-disable-line no-undef
  /* URL fija de la web: API_STAND_URL (heredada) y, si está vacía, DEFAULT_API_STAND (Worker desplegado) */
  function fija() {
    const c = validarApi(constante(), { modo: "manual" });
    if (c.ok) return { url: c.url, origen: "constante API_STAND_URL" };
    const d = validarApi(porDefecto(), { modo: "manual" });
    if (d.ok) return { url: d.url, origen: "URL por defecto (DEFAULT_API_STAND)" };
    return { url: "", origen: "ninguna (modo autónomo)" };
  }

  function apiStandInfo() {
    if (memoria) return memoria;
    const q = typeof location !== "undefined" ? new URLSearchParams(location.search).get("api") : null;
    if (q) {
      const v = validarApi(q, { modo: "param" });
      if (v.ok) {
        try { root.sessionStorage.setItem(CLAVE, v.url); } catch (e) { /* almacenamiento bloqueado: el parámetro sigue valiendo */ }
        return { url: v.url, origen: "parámetro ?api=" };
      }
    }
    const s = validarApi(leer("sessionStorage"), { modo: "param" });
    if (s.ok) return { url: s.url, origen: "enlace de esta sesión" };
    const l = validarApi(leer("localStorage"), { modo: "manual" });
    if (l.ok) return { url: l.url, origen: "guardada en este móvil" };
    return fija();
  }
  const apiStand = () => apiStandInfo().url;

  /* Quita ?api= de la barra de direcciones (recargar no vuelve a imponerlo) */
  function quitarParamApi() {
    try {
      const u = new URL(location.href);
      if (!u.searchParams.has("api")) return;
      u.searchParams.delete("api");
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    } catch (e) { /* nada */ }
  }
  /* #config · Guardar: valida, fija el destino en memoria YA y lo intenta guardar en el móvil */
  function guardarApiStand(valor) {
    const v = validarApi(valor, { modo: "manual" });
    if (!v.ok) return v;
    let guardada = true;
    try { root.localStorage.setItem(CLAVE, v.url); } catch (e) { guardada = false; }
    try { root.sessionStorage.removeItem(CLAVE); } catch (e) { /* nada */ }
    quitarParamApi();
    memoria = { url: v.url, origen: guardada ? "guardada en este móvil" : "solo esta pestaña (almacenamiento bloqueado)" };
    return { ok: true, url: v.url, guardada };
  }
  /* #config · Borrar: olvida todo lo guardado; queda la URL fija (API_STAND_URL / DEFAULT_API_STAND) o el modo autónomo */
  function borrarApiStand() {
    try { root.localStorage.removeItem(CLAVE); } catch (e) { /* nada */ }
    try { root.sessionStorage.removeItem(CLAVE); } catch (e) { /* nada */ }
    quitarParamApi();
    memoria = fija();
    return memoria;
  }

  const API = { validarApi, entornoLocal, apiStand, apiStandInfo, guardarApiStand, borrarApiStand, quitarParamApi };
  if (typeof module !== "undefined" && module.exports) { module.exports = API; return; }
  Object.assign(root, API);
})(typeof window !== "undefined" ? window : globalThis);
