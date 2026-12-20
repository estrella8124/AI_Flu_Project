**[Abrir la web pública de AI Flu Project](https://estrella8124.github.io/AI_Flu_Project/)**

# AI Flu Project · Análisis Económico con IA (UAH)

Web móvil, pantallas en bucle, servidor del stand y exportación para presentar en la facultad **3 experiencias en vivo** para estudiantes de cualquier carrera y **6 proyectos reales** de la asignatura.

## Paquete de entrega

- **`1_Pantallas_UAH/`** contiene los materiales para proyectar en la facultad. El MP4 de una hora reproduce 36 ciclos de 100 segundos. También puedes abrir el HTML autónomo sin conexión, usar el PowerPoint o proyectar los PNG. Para visitar la web pública desde los QR, el móvil necesita conexión.
- **`2_Proyecto_y_Evaluacion/`** reúne la web, los simuladores, las demos, el código del servidor y del Worker, la documentación y las pruebas para evaluar el proyecto.

Por seguridad, el ZIP excluye `.env_stand` y `wrangler.toml`, que contienen configuración privada del entorno local y de Cloudflare. La plantilla `.env_stand.example` permite preparar el servidor sin distribuir claves.

## Qué hay en la carpeta

| Archivo | Qué es |
|---|---|
| `index.html` | Web móvil (GitHub Pages). Portada: **En vivo · Pruébalo con tu caso** (`#futuro`, `#radar-tfg`, `#negocio`) → **6 proyectos reales** (`#p1`…`#p6`, `#p3/sim` abre el simulador) → **Más proyectos del curso**. |
| `assets/js/stand/` | Código de las experiencias en vivo (`core.js`, `futuro.js`, `radar.js`, `negocio.js`), cargado solo al entrar en cada una. |
| `assets/js/proyectos/` | Simuladores de los proyectos reales, cargados al abrir cada simulador y testables en Node: `multimodal_sim.js` (`#p1`), `uah_sim.js` (`#p2`), `vivienda_sim.js` (`#p3`), `abm_sim.js` (`#p4`) y `metasistema_sim.js` (`#p6`). Estilos en `assets/css/proyectos.css`; artículos reales de respaldo del `#p6` en `assets/p6_metasistema/fuentes_offline.js`. |
| `demos/contador-tokens/` | **TokenDiet + Contador de Tokens para Gemini**: prepara tablas y documentos para Gemini **100 % en el navegador** y mide los tokens exactos con `/api/tokens`. El motor (`tokendiet.js`) no usa DOM ni red y se prueba en Node. |
| `demos/scientia.html` | Laboratorio de cienciometría Scientia · RefLab. |
| `demos/aula-arcade.html` | Aula Arcade reúne los 20 juegos de la clase. |
| `export/` | Diez capturas de 1920 × 1080 en `pantallas_png/`, presentación PowerPoint, vídeos de 100 segundos y una hora, y HTML autónomo con imágenes y QR integrados. |
| `assets/stand/offline_snapshot.js` | «Referencia offline»: último respaldo de todas las fuentes (se regenera con `tools/preparar_stand_offline.py`). |
| `pantallas.html` | Bucle 1920×1080: **10 diapositivas de 10 s** (portada, 3 experiencias en vivo y 6 proyectos), máx. 15 palabras y QR reales. Teclas ← → y `f`. |
| `exportar_pantallas.py` | Genera `export/pantallas_png/*.png`, `export/AI_Flu_Pantallas.pptx` y `.mp4` en una carpeta temporal, comprueba las 15 palabras y **lee los 10 QR** (obligatorio: sin lector `zxing-cpp` o con un QR fallido aborta). Solo si todo pasa sustituye lo que hay en `export/`. |
| `servidor_stand.py` | Servidor del stand (FastAPI, plan B local): proxies con caché, agentes IA (caché de 6 h, coalescing, enfriamiento, hasta 5 claves de Gemini y LM Studio), `/api/tokens`, `/api/multimodal`, `/api/metasistema` y `/api/health`, con los mismos contratos que el Worker. Con `--lan`, los móviles de la red local pueden usarlo por `http://`. |
| `Arrancar_Stand_Sobremesa.bat` | Arranca el servidor del stand (puerto 8088) y muestra el comando del túnel. |
| `Arrancar_Modo_Local_Portatil.bat` | Sirve la web y las pantallas en local (sin depender del Wi-Fi). |
| `.env_stand.example` | Plantilla de claves **desechables** del stand (copiar como `.env_stand`). |
| `tests_stand/` | Tests del servidor (pytest) y del frontend (`node --test`). |
| `tools/` | `preparar_assets.py` (recursos de los 6 proyectos; paso `p6v6`), `preparar_stand_offline.py` (conserva el último dato válido de cada fuente y escribe de forma atómica), `capturar_estrellas.py`, `servir_local.py`. |
| `cloudflare_worker.js` | El Worker institucional ofrece las mismas rutas, con ocho proveedores de IA, Workers AI de respaldo, caché y límites. La web lo usa por defecto. Consulta la [guía de despliegue](DESPLIEGUE_CLOUDFLARE.md) para configurar tu propia instancia. |

Proyectos reales (`#p1`…`#p6`): dashboard multimodal, financiación de la UAH, vivienda espacial en Madrid, ABM Hotelling/Salop, videojuegos con IA (**Aula Arcade**, 20 juegos de la clase) y **Metasistema multiagente**.

## Los 6 proyectos reales: qué se puede tocar

Cada proyecto conserva sus gráficos y resultados y añade un simulador fiel a su modelo (botón «Simula tú mismo» o `#pN/sim`):

- **`#p1` · Dashboard multimodal.** Monte Carlo de Merton (difusión con saltos) y, nuevo, el **Analizador de Discurso / Titular Financiero en Vivo**: 3 textos reales (BCE 27-07-2023, Fed 18-09-2024 y resultados anuales del BCE de 2023) o tu propio titular (≤ 600 caracteres). `/api/multimodal` devuelve tema, **cita clave literal** (verificada en el texto), sentimiento de −1 (dovish) a +1 (hawkish), impacto y explicación; sin IA en 6 s responde un analizador léxico local. El sentimiento se aplica al Monte Carlo (μ, σ y frecuencia de saltos) con la mediana «sin titular» superpuesta para comparar.
- **`#p2` · Financiación de la UAH.** Sliders del Capítulo 6, la depreciación δ y el mantenimiento, más el **cuello de botella de Leontief** `ΔY = min(α·ΔK, β·ΔI_doc, γ·ΔD_eval)` (Relevancia Curricular en Python/Datos/IA y Exigencia Evaluadora) con el factor limitante explicado, la **brecha salarial de Becker** (ADE-UAH 30.450 € frente a UC3M 36.800 €, coste de reentrenamiento `C_train`), el capital útil 2026–2031 y escenarios rápidos *Inercia*, *Solo ladrillo* y *Reforma integral*. Calibrado con las cifras del informe (Escenario 1 → 33.400 €, Escenario 2 → 35.600 €).
- **`#p3` · Vivienda en Madrid.** Mapa de 21 distritos, filtros y dictamen IA en 6 s, más el **Tasador Hedónico Rápido: ¿está caro o barato?**: regresión hedónica (MCO en logaritmos sobre las 6.141 ofertas reales, R² ≈ 0,86) que da el precio justo con intervalo, la desviación del precio pedido (*Infravalorado / En precio / Sobrevalorado* con |z| > 1) y su posición en el distrito; la tasación se puede mandar al dictamen IA (`tasacion` en `/api/vivienda`).
- **`#p4` · ABM Hotelling / Salop.** Playa y círculo con **precio de reserva** (el mercado no siempre se cubre), diferenciación por **calidad**, coste de transporte, métricas en vivo (cuotas, clientes perdidos, distancia media caminada), **Salop con costes fijos** (número de empresas con libre entrada √(t/F) frente al óptimo social ½·√(t/F) y pérdida de bienestar) y tarjeta comparativa con **Cournot**.
- **`#p5` · Videojuegos con IA.** Presentación móvil de **Aula Arcade** (20 juegos hechos con IA por la clase, por categorías) con acceso directo a `demos/aula-arcade.html`.
- **`#p6` · Metasistema multiagente.** «📊 Nuestros resultados» recoge la ejecución v6.0 con 11 agentes, 6 modelos LLM y un coauditor local independiente. En el simulador puedes elegir tema, universidad o rama y enfoque, y activar la memoria de la firma, el control de DOI con OpenAlex y el Co-Auditor. «Lanzar encargo multiagente» muestra la dirección del trabajo, el análisis, la revisión, el acta de contratación y despido, la carta de opinión, la trazabilidad de las fuentes y el tribunal. La IA genera las notas del Socio y del Co-Auditor en una misma respuesta didáctica. `/api/metasistema` verifica las citas contra la lista de fuentes. Si la IA tarda más de 6 segundos, el respaldo calcula las notas por fórmula hasta que llegue la respuesta.

## TokenDiet + Contador de Tokens para Gemini

`demos/contador-tokens/` (enlazado desde la portada) prepara datos para pegarlos en Gemini sin que salgan del navegador:

- **Entrada:** `.csv`/`.tsv`, `.xlsx`/`.xls` (SheetJS), `.json`/JSON Lines, `.txt`/`.md`, `.pdf` (PDF.js), `.docx`, HTML, notebooks, código o texto/celdas pegados. Las librerías se cargan desde CDN con **versión fija y SRI**, solo cuando hacen falta.
- **Configuración fiel a TokenDiet:** plan de Gemini (Gratis 32K, Pro/Plus, AI Studio 1M, Cuaderno/NotebookLM) y destino (chat o cuaderno), máximo de tokens por parte editable, salida `.txt` compacta o `.csv` pura; compresión de tablas (decimales, leyenda de textos repetidos, columnas constantes como nota, filas duplicadas, selección de columnas, filtro genérico por columna/valor y orden por tabla) y de documentos (ultra-compacto, líneas y cabeceras repetidas).
- **«Tu petición» y «Contexto»** empiezan vacíos y se guardan en el `localStorage` del visitante hasta que pulsa «Limpiar». La medición exacta también envía estos campos al stand y a Google o, si usas tu propia clave, directamente a Google.
- **Resultados en 4 pestañas:** cómo enviarlo a Gemini (con el aviso de memoria del plan, tabla de partes y mensajes Método A/B copiables), Antes/Después, resumen estadístico exacto (sobre el 100 % de las filas) y «Qué ocupa más». Descargas: optimizado completo, resumen y `.zip` con todas las partes e instrucciones.
- **Tokens.** La estimación local incluye un margen de seguridad. El botón **«Medir tokens exactos con Gemini»** usa `POST /api/tokens` del stand y calibra una muestra cuando el texto supera el límite de la petición. Para medir textos más grandes directamente con Google, abre «Usar mi propia clave de Google AI Studio». La clave solo permanece en la memoria de la pestaña.

## Rutas del backend (Worker y `servidor_stand.py`)

| Ruta | Entrada → salida |
|---|---|
| `POST /api/futuro`, `/api/radar-tfg`, `/api/negocio` | Experiencias en vivo (Bloque 1). |
| `POST /api/vivienda` | `{datos}` del distrito (y, opcional, `tasacion` cerrada del tasador) → `{texto}`. |
| `POST /api/multimodal` | `{texto}` (10–600 caracteres) → `{tema, cita_clave, cita_verificada, sentimiento, tono, impacto_mercado, explicacion}`. |
| `POST /api/metasistema` | `{tema, rama, enfoque, memoria_activa, doble_auditoria, fuentes[≤ 12]}` → dirección, analistas, auditoría, acta, carta, matriz y tribunal. Auditoría, rigor y acta los calcula el servidor. |
| `POST /api/tokens` | `{texto (≤ 64.000), modelo?}` → `{ok, tokens, modelo}` con `countTokens` de Gemini (gratuito), caché por hash del texto exacto. |
| `GET /api/health` | Proveedores disponibles, caché y `tokens_exactos` (sin secretos). |

Todas las rutas IA: solo `Content-Type: application/json` (`415`), cuerpo ≤ 64 KB (`413`), esquema estricto (`422`), caché, límites por IP y cascada de 8 proveedores; la web siempre tiene respaldo determinista en ≤ 6 s.

## Las 3 experiencias en vivo

- **🔮 `#futuro` · Tu futuro en 10 años.** Monte Carlo real (1.000 trayectorias × 120 meses) con tu rama, zona, máster, vivienda, ahorro e inversión, y 3 cisnes negros. Datos en vivo del **BCE** (Euríbor, hipotecas, depósito) y **Eurostat** (IPCA, edad de emancipación, precio de la vivienda) con badge *En vivo / Parcial / Referencia offline*. Comité de 3 agentes IA y **Hoja de Ruta 2026–2036** imprimible (PDF desde el móvil) o en HTML.
- **🔭 `#radar-tfg` · Radar de TFGs en 30 segundos.** OpenAlex + OpenAIRE (artículos y preprints con DOI, fuente y fecha; citas solo «según OpenAlex»), leyes vigentes del **BOE** con su `BOE-A-…`, 2–3 series oficiales (Eurostat / Banco Mundial), grafo táctil, publicaciones por año, 3 preguntas de investigación basadas solo en las fuentes, **APA 7** y **referencias.bib**.
- **🏪 `#negocio` · ¿Sobreviviría tu negocio aquí?** Mapa Leaflet + OpenStreetMap (Alcalá/Madrid/buscador): pincha una esquina y **Overpass** cuenta los competidores reales en 500 m (Índice de Saturación Local, densidad), tipo de préstamos a empresas del BCE, distrito de Madrid del proyecto 3, punto muerto, posición neta a 24 meses (caja − deuda pendiente: el plazo de recuperación se mide sobre la **inversión total**, así que financiar el 90 % no lo acorta), shocks, **jurado Shark Tank** y **Ficha de Viabilidad** imprimible. Si Overpass tarda más de 8 s y el punto está a ≤ 250 m de uno de la referencia offline, se muestra esa referencia con aviso y se actualiza sola si llega la respuesta en vivo. Una respuesta de Overpass con `remark` o sin `out count` se descarta (nunca se lee como «0 competidores»).

Cada agente IA responde en ≤ 6 s con un **respaldo determinista** calculado con tus números; si la IA del stand responde después, sustituye el resultado y lo indica (también el dictamen de `#p3`, el analizador de `#p1` y el encargo de `#p6`). Si el servidor responde `429` (mucha gente a la vez) se avisa con un mensaje propio. En `#radar-tfg`, publicaciones y BOE se pintan en cuanto llegan y las series oficiales se completan en paralelo (corte de 8 s hacia la referencia offline).

## Día del evento (paso a paso)

1. **LM Studio** (respaldo local de la IA): abre LM Studio, activa su servidor en el puerto **1235** y precarga el modelo con contexto 8192 para no saturar la VRAM:
   ```
   lms load ministral-3-14b-instruct-2512 --context-length 8192
   ```
   El servidor **no** carga modelos por su cuenta (salvo `LMSTUDIO_JIT=1`); sin modelo cargado usa la nube o el respaldo determinista.
2. **Claves (opcional):** copia `.env_stand.example` como `.env_stand` y pon solo claves **desechables** (hasta 5 de Gemini, Groq, Mistral u OpenRouter). Orden por defecto: gemini → groq → mistral → openrouter → lmstudio.
3. **Servidor:** doble clic en `Arrancar_Stand_Sobremesa.bat`. Crea `.venv_stand`, instala `requirements_stand.txt` la primera vez, ofrece precargar el modelo y arranca en **http://127.0.0.1:8088** (si el 8088 está ocupado usa el siguiente libre y lo indica). Precalienta la caché de BCE, Eurostat y Overpass cada 14 minutos.
4. **Túnel público** (otra ventana; instálalo una vez con `winget install --id Cloudflare.cloudflared -e`):
   ```
   cloudflared tunnel --url http://127.0.0.1:8088
   ```
5. **Conectar la web al túnel en 5 segundos** (sin volver a publicar en GitHub Pages): toca **5 veces el logo** de la web o abre `…/index.html#config`, pega la URL `https://xxxx.trycloudflare.com`, pulsa **Probar** y **Guardar**. En `#config`, **Borrar** vuelve al Worker institucional (`DEFAULT_API_STAND`) y **Usar modo autónomo (sin IA)** deja la sesión solo con cálculos deterministas. Mientras la web use un servidor que no sea el institucional, la cabecera muestra un aviso con su dominio.
   - `?api=` en la URL de la web **solo** admite el Worker institucional exacto (`https://aiflu-stand.aiflu-uah.workers.dev`) y, con la web abierta en el mismo equipo, orígenes locales: los túneles y otros Workers se configuran a mano en `#config`.
   - `pantallas.html?api=…` y `exportar_pantallas.py --api …` aceptan `https://*.trycloudflare.com` y `https://*.workers.dev` para los QR, pero el móvil solo aplicará el `?api=` si es el Worker institucional.
6. **Sin Wi-Fi fiable:** `Arrancar_Modo_Local_Portatil.bat` sirve la carpeta en `http://127.0.0.1:8080` (o el siguiente puerto libre), abre `pantallas.html` e `index.html` y, si detecta el servidor del stand, le añade `?api=`. Con `--lan` los móviles de la misma red (p. ej. el hotspot del portátil) pueden entrar; arranca también `python servidor_stand.py --lan` (escucha en la red local y admite orígenes `http://` de IP privadas) y, en `#config` del móvil, pon `http://<IP del portátil>:8088` (solo se admite `http://` del mismo equipo desde el que se abrió la web). Solo sirve una lista blanca (`/`, `index.html`, `pantallas.html`, `assets/` y `demos/`): `.env_stand`, archivos ocultos, scripts y listados de carpetas devuelven 403/404. Sin Internet, las experiencias usan la **Referencia offline**.

Comprobación rápida: `http://127.0.0.1:8088/api/health` indica qué proveedores de IA están activos y si LM Studio tiene un modelo cargado.

## Publicar en GitHub Pages

1. Crea un repositorio (p. ej. `AI_Flu_Project`) y sube **el contenido** de esta carpeta, con `index.html` en la raíz. El `.gitignore` deja fuera `.env_stand`, `.venv_stand/` y temporales.
2. Settings → Pages → *Deploy from a branch* → `main` / `(root)`.
3. La web quedará en `https://estrella8124.github.io/AI_Flu_Project/` (es la `BASE_URL` de `pantallas.html`).
4. Regenera las pantallas con los QR definitivos (no hace falta editar nada):
   ```
   .venv_stand\Scripts\python exportar_pantallas.py --base-url https://estrella8124.github.io/AI_Flu_Project/
   ```
   Los QR apuntan siempre a la web publicada (Worker institucional). Para conectar los móviles a otro servidor (p. ej. un túnel), configúralo en cada móvil desde `#config` (5 toques en el logo): un `?api=` de un túnel en el QR se ignora.

## Mantenimiento

- Referencia offline (la víspera, con Internet): `.venv_stand\Scripts\python tools/preparar_stand_offline.py`
- Capturas reales de las 3 experiencias para las pantallas: `.venv_stand\Scripts\python tools/capturar_estrellas.py`
- Métricas del proyecto 6 desde la ejecución final v6.0 del Metasistema: `py -3.14 tools/preparar_assets.py p6v6`

## Tests

```
.venv_stand\Scripts\python -m pytest tests_stand -v          (servidor: APIs reales, timeouts, IA simulada y real)
.venv_stand\Scripts\python -m pytest tests_stand -m "not red and not lmstudio"   (sin Internet ni LM Studio)
node --test tests_stand/frontend.test.cjs                    (Monte Carlo, parsers, APA, BibTeX, punto muerto, XSS, payback)
node --test tests_stand/proyectos.test.cjs                   (simuladores #p1–#p6: Leontief/Becker, tasador, Salop, Cournot, respaldo del #p6)
node --test tests_stand/tokendiet.test.cjs                   (motor de TokenDiet: tablas, documentos, partes, resumen exacto, .zip)
node --test tests_stand/antifugas.test.cjs                   (ningún archivo publicable contiene términos privados; gemelo en pytest)
node --test                                                  (todo lo anterior + Worker de Cloudflare con red simulada)
npx wrangler deploy --dry-run                                (comprueba que el Worker empaqueta, sin desplegar)
```

`tests_stand/cuerpos_radar_offline.cjs` genera con `radar.js` los cuerpos reales de los 4 ejemplos del Radar; lo usan los tests del Worker y de `servidor_stand.py` para comprobar que ninguno da `422`.

## Seguridad

- El servidor lee las claves **solo** de `AI_Flu_Project/.env_stand` (parser propio de ruta fija; ni variables de entorno ni otros `.env`). Ninguna respuesta incluye claves y `/api/health` solo dice qué proveedor está configurado.
- Ninguna clave de API está incluida en la web ni en el repositorio (`tests_stand` lo comprueba).
- CORS: el Worker solo admite `https://estrella8124.github.io` (localhost con `MODO_DEV=1` o `CORS_ORIGINS`); `servidor_stand.py` admite además `http://localhost:*` y `http://127.0.0.1:*` (y con `--lan` las IP privadas por `http://`). Sin credenciales.
- Rutas IA solo con `Content-Type: application/json` (`415` si no): un `text/plain` sería una petición CORS simple sin preflight. `/api/vivienda` solo acepta `{datos}` estructurados y validados; el antiguo `prompt` libre se rechaza (`422`): el backend no es un relé abierto de LLM.
- Tamaños en **bytes reales** leídos en streaming: 64 KB por petición (también con `Transfer-Encoding: chunked`, sin fiarse solo de `Content-Length`) y 6 MB por respuesta de un origen; se corta en cuanto se supera.
- Límites por IP pensados para el NAT del Wi-Fi universitario: IA 90/min por IP y 120/min en total; proxies 300/min por IP para aciertos de caché y 60/min solo para fallos de caché (los que salen a Internet). Peticiones idénticas simultáneas comparten una sola descarga o llamada a la IA. En `servidor_stand.py`, `cf-connecting-ip` solo se cree si la conexión llega de `127.0.0.1`/`::1` (cloudflared en el mismo equipo).
- Overpass solo acepta JSON `{lat, lon, radio (50–1000 m), categoria}` con la lista blanca de categorías de `#negocio`: la consulta Overpass QL se construye en el servidor.
- Web: las citas de OpenAlex solo se muestran si son enteros válidos y todo se escapa; los enlaces de OpenAlex, OpenAIRE y BOE pasan por `urlSegura()` (solo `http:`/`https:`). La caché local separa backends y versiones de esquema.
- `demos/scientia.html` carga Chart.js 4.6.3 y vis-network 10.1.7 con versión fija y `integrity` (SRI).
- TokenDiet optimiza los archivos en el navegador. Usa SheetJS 0.20.3, JSZip 3.10.2, PDF.js 3.11.174 y mammoth 1.13.1 con versión fija y SRI. Verifica el worker de PDF.js con SHA-384 y usa `isEvalSupported: false`. La medición exacta envía el texto optimizado o una muestra, junto con la petición y el contexto, a través de `/api/tokens`. Con clave propia, Google recibe directamente los datos que pides medir, incluidos los archivos multimedia seleccionados.
- `/api/multimodal`: el texto del usuario se trata como dato entre delimitadores; la cita clave solo se acepta si está literalmente en el texto. `/api/metasistema`: las citas que no están en la lista de fuentes se eliminan y se informan; solo se enlazan DOI con la forma `10.xxxx/…` (hacia `doi.org`). Todo lo que llega de la IA o de OpenAlex se escapa antes de pintarse.
- Test anti-fugas (`antifugas.test.cjs` + `test_antifugas.py`): revisa la web, el contador, los JS/CSS, el Worker, el servidor y la documentación contra una lista de términos privados guardada solo como huellas SHA-256.
- LM Studio: el plazo se fija antes de esperar turno en la cola; si quedan menos de 8 s útiles responde 503 al momento (la web ya mostró su respaldo a los 6 s).
- Tamaños máximos de petición y proxies con lista blanca de parámetros.
- TLS verificado con el almacén de certificados de Windows (`truststore`), también en redes con inspección HTTPS.
- Las herramientas son educativas: no constituyen asesoramiento financiero.
