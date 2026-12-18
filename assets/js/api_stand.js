/* AI Flu Project · destino del servidor del stand (validación centralizada con new URL()).
   Orden: destino fijado en esta pestaña desde #config  >  modo autónomo elegido en #config (esta sesión)
          >  ?api= de la URL  >  enlace de esta sesión (sessionStorage)  >  guardado en este móvil (localStorage)
          >  constante API_STAND_URL de index.html  >  DEFAULT_API_STAND de index.html (Worker 24/7)  >  modo autónomo ("").
   Con DEFAULT_API_STAND rellena la web funciona nada más abrirse, sin tocar #config ni pegar ?api=.
   Reglas:
   - ?api= (enlaces y QR que circulan): SOLO el Worker institucional exacto (OFICIAL, abajo) y, con la web abierta en
     este mismo equipo, orígenes locales. Se guarda el ORIGEN, sin ruta ni parámetros.
   - #config (lo escribe el responsable del stand): cualquier https:// (túneles *.trycloudflare.com, otros *.workers.dev…).
     Modo --lan: si la página se abrió por http:// desde una IP privada RFC 1918, también http:// del MISMO hostname.
   - Remotos: solo https://. http://localhost:* y http://127.0.0.1:* solo si la web está abierta en este mismo equipo.
   - Si el destino en uso no es el Worker institucional ni local, se muestra un aviso visible con su dominio (#api-aviso).
   - ?api= funciona aunque el almacenamiento del móvil esté bloqueado (guardarlo es opcional).
   Sin dependencias; también se carga en Node para los tests (tests_stand/*.test.*). */
(function (root) {
  "use strict";
  const OFICIAL = "https://aiflu-stand.aiflu-uah.workers.dev";      // Worker institucional («Edición Universidad»)
  const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const RFC1918 = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})$/;
  const CLAVE = "aiflu_api", CLAVE_AUTONOMO = "aiflu_autonomo";

  const pagina = () => (typeof location !== "undefined" ? location : null);
  function entornoLocal(loc) {
    loc = loc || pagina();
    if (!loc) return false;
    return loc.protocol === "file:" || HOSTS_LOCALES.has(String(loc.hostname || "").toLowerCase());
  }
  /* Página abierta por http:// desde una IP privada (servidor_stand.py --lan / servir_local.py en la red local) */
  function paginaLan(loc) {
    loc = loc || pagina();
    return !!loc && loc.protocol === "http:" && RFC1918.test(String(loc.hostname || ""));
  }
  const esOficial = (url) => { try { return new URL(url).origin === OFICIAL; } catch (e) { return false; } };

  /* validarApi(valor, {modo: "param" | "manual", local, lan, host}) -> {ok: true, url, local} | {ok: false, motivo} */
  function validarApi(valor, { modo = "manual", local = entornoLocal(), lan = paginaLan(), host = (pagina() || {}).hostname || "" } = {}) {
    const txt = String(valor == null ? "" : valor).trim();
    if (!txt) return { ok: false, motivo: "URL vacía" };
    if (txt.length > 300 || /[\s"'<>\\`]/.test(txt)) return { ok: false, motivo: "La URL contiene caracteres no válidos" };
    let u;
    try { u = new URL(txt); } catch (e) { return { ok: false, motivo: "URL no válida" }; }
    if (u.username || u.password) return { ok: false, motivo: "La URL no puede llevar usuario ni contraseña" };
    if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, motivo: "La URL debe empezar por https://" };
    const h = u.hostname.toLowerCase(), esLocal = HOSTS_LOCALES.has(h);
    if (esLocal && !local) return { ok: false, motivo: "http://localhost y 127.0.0.1 solo valen con la web abierta en este mismo equipo" };
    const mismaLan = modo === "manual" && lan && !esLocal && u.protocol === "http:" && h === String(host).toLowerCase() && RFC1918.test(h);
    if (!esLocal && u.protocol !== "https:" && !mismaLan) return { ok: false, motivo: "La URL debe empezar por https://" };
    if (modo === "param" && !esLocal && u.origin !== OFICIAL) return { ok: false, motivo: "?api= solo admite el servidor institucional del stand (" + OFICIAL + ")" };
    const url = modo === "param" ? u.origin : (u.origin + u.pathname).replace(/\/+$/, "");
    return { ok: true, url, local: esLocal };
  }

  /* ---------- estado (navegador) ---------- */
  let memoria = null;                     // {url, origen} fijado desde #config en esta pestaña ("" = modo autónomo)
  const leer = (alm, k = CLAVE) => { try { return root[alm].getItem(k) || ""; } catch (e) { return ""; } };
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
    if (leer("sessionStorage", CLAVE_AUTONOMO) === "1") return { url: "", origen: "modo autónomo (elegido en #config)" };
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

  /* Aviso visible si el servidor conectado no es el institucional (ni este mismo equipo) */
  function avisoServidor(info = apiStandInfo()) {
    if (!info.url) return { aviso: false, host: "" };
    let u; try { u = new URL(info.url); } catch (e) { return { aviso: false, host: "" }; }
    const aviso = u.origin !== OFICIAL && !HOSTS_LOCALES.has(u.hostname.toLowerCase());
    return { aviso, host: u.host };
  }
  function pintarAviso() {
    if (typeof document === "undefined") return;
    const el = document.getElementById("api-aviso");
    if (!el) return;
    const a = avisoServidor();
    el.hidden = !a.aviso;
    el.textContent = a.aviso ? "⚠️ Servidor no oficial: " + a.host : "";
    el.title = a.aviso ? "La IA de esta web está conectada a " + a.host + " (no es el servidor institucional del stand). Cámbialo en #config." : "";
  }

  /* Quita ?api= de la barra de direcciones (recargar no vuelve a imponerlo) */
  function quitarParamApi() {
    try {
      const u = new URL(location.href);
      if (!u.searchParams.has("api")) return;
      u.searchParams.delete("api");
      history.replaceState(history.state, "", u.pathname + u.search + u.hash);
    } catch (e) { /* nada */ }
  }
  const olvidarAutonomo = () => { try { root.sessionStorage.removeItem(CLAVE_AUTONOMO); } catch (e) { /* nada */ } };
  /* #config · Guardar: valida, fija el destino en memoria YA y lo intenta guardar en el móvil */
  function guardarApiStand(valor) {
    const v = validarApi(valor, { modo: "manual" });
    if (!v.ok) return v;
    let guardada = true;
    try { root.localStorage.setItem(CLAVE, v.url); } catch (e) { guardada = false; }
    try { root.sessionStorage.removeItem(CLAVE); } catch (e) { /* nada */ }
    olvidarAutonomo();
    quitarParamApi();
    memoria = { url: v.url, origen: guardada ? "guardada en este móvil" : "solo esta pestaña (almacenamiento bloqueado)" };
    pintarAviso();
    return { ok: true, url: v.url, guardada };
  }
  /* #config · Borrar: olvida todo lo guardado; vuelve la URL fija (DEFAULT_API_STAND = Worker institucional) */
  function borrarApiStand() {
    try { root.localStorage.removeItem(CLAVE); } catch (e) { /* nada */ }
    try { root.sessionStorage.removeItem(CLAVE); } catch (e) { /* nada */ }
    olvidarAutonomo();
    quitarParamApi();
    memoria = fija();
    pintarAviso();
    return memoria;
  }
  /* #config · «Usar modo autónomo (sin IA)»: solo cálculos deterministas en esta sesión (hasta cerrar la pestaña o Borrar) */
  function usarModoAutonomo() {
    try { root.sessionStorage.setItem(CLAVE_AUTONOMO, "1"); root.sessionStorage.removeItem(CLAVE); } catch (e) { /* vale en memoria */ }
    quitarParamApi();
    memoria = { url: "", origen: "modo autónomo (elegido en #config)" };
    pintarAviso();
    return memoria;
  }

  const API = { OFICIAL, validarApi, entornoLocal, paginaLan, esOficial, apiStand, apiStandInfo, avisoServidor, pintarAviso,
    guardarApiStand, borrarApiStand, usarModoAutonomo, quitarParamApi };
  if (typeof module !== "undefined" && module.exports) { module.exports = API; return; }
  Object.assign(root, API);
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", pintarAviso);
    else pintarAviso();
  }
})(typeof window !== "undefined" ? window : globalThis);
