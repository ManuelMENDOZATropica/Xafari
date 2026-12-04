# Contrato API — rama fix/auditoria-2026-11

Acordado antes de corregir la auditoría del 27 nov 2026 (ver ../AUDITORIA-2026-11-27.md fuera del repo).
Backend y frontend deben cumplir esto. Si algo no cuadra, se ajusta AQUÍ primero.

## 1. Autenticación
- Header `Authorization: Bearer <jwt>` en toda petición, salvo las públicas:
  - `POST /login`, `POST /users` (registro), `GET /health`
  - Catálogo de solo lectura: `GET /houses*`, `GET /activities*`, `GET /xecretos*`, `GET /xelfies*`, `GET /xperiencias*`, `GET /events*`, `GET /achievements*`
  - `GET /leaderboard`
- Token ausente/ inválido/ expirado → `401 {error}`. El frontend, ante 401, cierra sesión y manda a `/login` conservando la ruta de origen.
- JWT: payload `{id, role, tv}` (tv = tokenVersion; cambia al cambiar contraseña → tokens viejos dan 401). Expira en 7 días.
- En producción el server no arranca sin `JWT_SECRET` ni `QR_SECRET` (ni `DATABASE_URL`).
- `POST /users` (registro) responde `201 {token, user}`; `POST /login` `200 {token, user}` (los campos de `user` también van en la raíz por compatibilidad). Email sin distinguir mayúsculas. Password ≥ 8.
- Swagger (`/docs`) solo fuera de producción.

## 2. Dueño
- El usuario actuante SIEMPRE sale del token. Cualquier `userId` en el body se ignora.
- Rutas con `:userId` o `/users/:id` de usuario: si no coincide con el token → `403`.
- `GET /users/:id` (solo el propio; un `admin` puede ver cualquiera) y `GET /user` (alias del propio). `DELETE /user` borra la cuenta propia. La respuesta nunca incluye `password`, `tokenVersion` ni `role` de otros.
- `PUT /user` (perfil propio; `PUT /users/:id` igual con chequeo de dueño): solo `name`, `lastname`, `pronouns`, `avatar`, `birthdate`, `reservationNumber`. Cualquier otro campo (`email`, `password`, `casa`, `role`…) se IGNORA en silencio (no da 400), así el front puede mandar el objeto `user` completo. Responde `{user}` con el usuario completo.
- `avatar` (en `PUT /user` y en el registro): `{bodyOptions: 0|1, faceOptions: 0..22, partes?: {piel, rasgos, cabello: 1..23, accesorios: null|4|20, sombrero: true|false|1..23, expresion?: null|1..14}}`. Cada parte es el número de cara de donde sale esa capa (`/avatares/capas/cara-N/`); `sombrero: true` = el sombrero recortado para el cabello elegido. Sin `partes` el front lo deriva de `faceOptions` (avatares viejos, se ven igual). Se guardan solo esas claves (las demás se descartan); un valor fuera de rango o de otro tipo → `400`. `accesorios` y `sombrero` omitidos = `null` y `true`.
- `PUT /user/password` `{currentPassword, newPassword}` (newPassword ≥ 8). Hashea, sube tokenVersion y devuelve un token nuevo `{token}`.

## 3. Roles
- `User.role` ∈ `user|admin`, default `user`, nunca asignable desde el body.
- POST/PUT/DELETE de catálogo (casas, actividades, xecretos, xelfies, xperiencias, eventos, logros) → solo `admin` (403 si no).

## 4. Completar actividades
- Endpoint que usa el frontend: `POST /user-activities` body `{activityId, code?}` (userId del token). Respuesta 201 `{userActivity}`; si ya estaba completada → `200` idempotente (no duplica, no da error).
- `completedAt` lo pone el servidor. No se puede editar desde clientes.
- Solo `Xecreto` (placas con QR físico) exige `code` válido; si falta o es inválido → `403 {error:"invalid_code"}`. **Cambio:** las Xperiencias no tienen QR físico (son la trivia de `XperienciasXtop`), así que en vez de `code` exigen `answer` (`"a"|"b"|"c"`), que el servidor compara con la respuesta guardada (seed). Sin `answer` → `400 {error:"answer_required"}`; incorrecta → `400 {error:"wrong_answer", retryAfter:180}`. Checklist (`Event`) y `Xelfie` no exigen nada.
- Body: `{activityId, code?, answer?}`. Cualquier `userId`/`completedAt` se ignora.
- `GET /user-activities` (lista propia) y `GET /user-activities/:activityId`. Ya no hay PUT/DELETE de user-activities.
- `code = base64url(HMAC_SHA256(QR_SECRET, activityId)).slice(0, 16)`.
- Payload de TODO QR de actividad: `${PUBLIC_APP_URL}/q/<activityId>?k=<code>` (sirve con la cámara nativa del teléfono y con el escáner de la app, que extrae activityId y k de la URL).
- `PUBLIC_APP_URL` por defecto `https://xafari-phi.vercel.app` (el dominio `xafari.xcaret.com` no resuelve; se cambia cuando exista).
- Cooldown de Xperiencias: tras un `wrong_answer`, durante `XPERIENCIA_COOLDOWN_SECONDS` (180 s) cualquier intento → `429 {error:"cooldown", retryAfter}` (también en header `Retry-After`). El front puede seguir mostrando su contador, pero manda la respuesta al servidor y respeta el 429.
- `GET /xecretos` ya no devuelve `correctAnswer`. Si el front necesita validar una respuesta: `POST /xecretos/:id/check {clueId, answer}` → `{correct:boolean}` (requiere auth).
- Script `backend/scripts/generate-qrs.js` (`npm run generate-qrs -- --out <dir>`) genera los PNG (con QR_SECRET y PUBLIC_APP_URL del entorno y los ids de la base a la que apunte). **Cambio:** salen por defecto en `backend/qrcodes/` (gitignored), NO en `frontend/public/qrcodes/`: todo lo de `public/` se publica en Vercel y cualquiera podría bajar los PNG y canjear sin ir al parque. Los PNG viejos de `frontend/public/qrcodes/` (URL a `xafari.xcaret.com/xecreto/...`) ya no sirven y conviene borrarlos.
- Ruta del front `/q/:activityId?k=<code>`: debe hacer `POST /user-activities {activityId, code:k}` (tras login si hace falta).

## 5. Familia
- `POST /family-trees` `{name}` → `201`, crea con el usuario del token como admin (`adminId` del body se ignora). Si ya está en una familia → `409`.
- `POST /family-trees/:id/invite` (miembro) → `{inviteToken, expiresAt}` (JWT firmado, 24 h). El QR de la familia codifica `inviteToken` (no el id).
- `POST /family-trees/join` `{inviteToken}` → une al usuario del token (máx. 6, con lock; llena → `409`). Token inválido/expirado → `403 {error:"invalid_invite"}`. Si estaba en otra familia, sale de ella (con la misma regla de admin que `leave`). Ya no existe `POST /family-trees/:id/join`.
- `POST /family-trees/leave` (sin body) → saca al usuario del token; si era admin se reasigna admin al miembro más antiguo o se borra el árbol si queda vacío.
- `GET /family-trees/:id` solo para miembros (403 si no; un `admin` de la app también puede). Respuesta `{familyTree, ...familyTree}` con `{id, name, adminId, members:[ids], users:[{id, name, casa, avatar, activities:[{id,name,type,location,houseId,userActivity:{completedAt}}]}]}`; NO email, fecha de nacimiento, reservación ni rol.
- "Miembro más antiguo" = el usuario con `createdAt` más viejo (no se guarda la fecha de unión).
- `DELETE /family-trees/:id` solo admin del árbol.
- `PUT /family-trees/:id` solo admin, solo `{name}`.

## 6. Leaderboard
- `GET /leaderboard?periodo=hoy|mes|total` (`siempre` = `total`, otro valor → 400) sin ids de usuario: `[{nombre, casa, avatar, puntos, xperiencias, xecretos, xelfies, esYo?}]` (`esYo: true` solo en la fila propia si viene token). `puntos` = Xperiencias + Xecretos + Xelfies (el checklist no suma, como antes). Solo usuarios con ≥ 1 punto en el periodo. Límites de día/mes en `America/Cancun`. Máx. 50 filas.

## 7. Errores
- Formato `{error: string, details?: []}`. 400 validación, 401, 403, 404, 409 duplicado, 429, 500 sin detalles internos.
- Ids no-UUID → 400.
- Rate limit general 429 (1000 req/15 min por IP), login 10/15 min por IP+email, registro 30/h por IP.

## 8. Rutas eliminadas (forma canónica)
- Alias en singular (`/house`, `/xecreto`, `/xelfie`, `/xperiencia`, `/event`, `/achievement`, `/activity`, `/familyTree`, `/user-activity`, `/user-xelfie`, `/user-preference`): solo queda el plural. `/user` se queda como alias del usuario del token.
- Updates por `POST /:id` → ahora `PUT /:id`.
- Rutas anidadas `/users/:userId/activity|xelfie|achievement` y `/user-avatar` (el avatar va por `PUT /user`).
- Logros de usuario: `GET /user-achievements` (propios); otorgar/editar/quitar solo admin en `/user-achievements/:userId[/:achievementId]`.
- `user-xelfies`: `POST {xelfieId, xelfieUrl}`, `PUT|DELETE /user-xelfies/:xelfieId`.
- `user-preferences`: `POST {activityId, rating 1–5, comment?, isFavorite?}` hace upsert (201 creada / 200 actualizada); `PUT|DELETE /user-preferences/:id` solo las propias.

## 9. Notas del frontend (27 nov)
- **Registro de menores:** si la fecha de nacimiento da < 18 años, el front exige una casilla de consentimiento del padre/madre/tutor y envía `parentalConsent: true` en `POST /users`. **Backend (hecho):** edad calculada con la fecha de hoy en `America/Cancun`; menor sin `parentalConsent === true` → `400 {error:"parental_consent_required"}`; `parentalConsent` no booleano → 400 de validación. Con consentimiento se guarda `users.parentalConsentAt` (hora del servidor; migración `20261127-03-parental-consent`). Mayores: el campo se ignora. `parentalConsentAt` no se devuelve en ninguna respuesta ni se puede editar.
- `birthdate` se envía como `YYYY-MM-DD` (validada en el front: días por mes, no futura).
- `POST /user-activities`: Xperiencias mandan siempre `answer` (también las incorrectas, para que el servidor aplique el cooldown); Xecretos mandan `code` (del QR). Sin red, el front encola en `localStorage` (`xafari:pendingActivities`, por usuario) y reintenta al volver la conexión; 4xx se descarta y se re-sincroniza con `GET /user`.
- El front usa `GET /user` (no `/users/:id`) para el progreso y `GET /family-trees/:id` para la familia.
- QR de familia: el canvas codifica el `inviteToken` tal cual; el escáner también acepta una URL con `?invite=<token>`.
- Leaderboard: el front manda `periodo=hoy|mes|total` y marca la fila con `esYo`.

## 10. Guardianes: modos `xecreto`, `puntos` y `curva`
Detrás de un interruptor. Config en `backend/config/guardianes.js`; modo por env `GUARDIANES_MODO=xecreto|puntos|curva` (default del código `xecreto`; cualquier otro valor = `xecreto`). Se lee en cada petición.

- **Modo `curva` (ACORDADO con el cliente, 4 dic 2026; recomendado):** progreso global por puntos acumulados, ver §10.1. Activarlo con `GUARDIANES_MODO=curva` cuando se decida (el código sigue con default `xecreto`).
- **Modo `xecreto` (default del código, producción hoy):** escanear el QR de un Xecreto despierta a su Guardián.
- **Modo `puntos` (contrapropuesta, 2 dic 2026):** el Xecreto de un Guardián solo se registra cuando el Guardián juntó sus puntos (reglas abajo).

### 10.1 Modo `curva` (la del cliente)
- **Puntos por experiencia según su valor:** 3 mayor valor (Hospedaje en casas), 2 estándar (Xperiencias, XP Restaurantes, Parques/Tours, Xelfies XP, Xelfies-Flores), 1 menor valor (XP Farming). Eventos especiales y Xecretos **no suman ni bloquean**. Son los mismos defaults por categoría de abajo; `activities.points` (si se cargó) manda sobre la categoría, salvo Xecreto/Especial (siempre 0). Alias aceptados en `category`: `XP Restaurantes`, `XP Farming`, `Xelfies XP`, `Xelfies-Flores`, `Hospedaje en casas`, `Eventos especiales`.
- **Hospedaje:** 3 puntos si `user.casa` corresponde a una casa (igual que en modo puntos).
- **Progreso GLOBAL** (no por casa): puntos = suma de los puntos efectivos de las actividades completadas + Hospedaje. Umbrales acumulados para despertar a los Guardianes 1→10: **5, 12, 22, 35, 52, 72, 96, 126, 165, 210** (4 pts → 0 Guardianes; 5 → 1; 209 → 9; 210 → 10).
- **Orden:** `xecreto1..xecreto10` (Mono, Rana, Jaguar…), editable.
- **`requiereXecreto`** (default `false`): el Guardián despierta al alcanzar su umbral; escanear un Xecreto lo registra normal (colección) pero no despierta nada. Con `true`: al alcanzar el umbral queda `agrietado` y despierta al escanear su Xecreto; antes del umbral el escaneo da `409 {error:"guardian_dormido", faltan:<umbral − puntos>, faltanPropios:0}` y no se registra. Con `true`, un Xecreto escaneado antes de cambiar de modo cuenta como despierto.
- **Configuración sin tocar código** (env, se lee en cada petición; valor inválido → default y un aviso en log):
  - `GUARDIANES_UMBRALES=5,12,22,35,52,72,96,126,165,210` (o JSON `[…]`; 10 enteros > 0 crecientes).
  - `GUARDIANES_PUNTOS={"Hospedaje":3,"Farming":1}` (o `Hospedaje:3,Farming:1`; se mezcla con los defaults; 0–10). También afecta los `points` efectivos de `GET /activities` y al modo `puntos`.
  - `GUARDIANES_ORDEN=xecreto1,…,xecreto10` (permutación completa).
  - `GUARDIANES_REQUIERE_XECRETO=true|false`.
  - Defaults en `backend/config/guardianes.js` (`CURVA`, `PUNTOS_POR_CATEGORIA`).
- **`GET /user/guardianes`** (modo curva) → `{modo:"curva", despiertos, total:10, puntos, siguienteUmbral (null si ya están todos), faltanParaSiguiente (0 al final), requiereXecreto, guardianes:[{key, nombre, estado:petrificado|agrietado|despierto, umbral, casa, elemento, activityId}]}` en el orden de la curva. Sin campos de reparto ni sugerencia.
- **Front (presentación del cliente):** nunca tabla de puntos. Trophy Board: "8 de 10 Guardianes encontrados" + "39 puntos para despertar al siguiente Guardián" (al final: "¡Despertaste a todos los Guardianes!"). Por tarjeta: "Ya despertó" / "Es el siguiente en despertar" / "Sigue explorando para despertarlo" / (agrietado) "Sigue la pista de su Xecreto". Tutorial: `tutorial.xecretosTextoCurva` (o `xecretosTextoCurvaXecreto` si `requiereXecreto`). Estrellas por experiencia (★★★ Gran descubrimiento / ★★ Descubrimiento / ★ Hallazgo) en Xperiencias y Xelfies, igual que en modo puntos.
- **Límite del catálogo actual (seed):** ~93 puntos en total → con todo completado llega a 7 Guardianes (umbral 96 = 8.º). El inventario real (132 experiencias con categoría) debe dar ≥ 210.

### 10.2 Modo `puntos` (contrapropuesta)

**Datos.** `activities.category` (string) y `activities.points` (int ≥ 0), opcionales (migración `20261202-01-guardianes-puntos`). Si son null se deducen: `Xperiencia→Xperiencia`, `Event→Restaurante` (checklist gastronómico), `Xelfie→Xelfie`, `Xecreto→Xecreto`; puntos = los de la categoría. Categorías y puntos por defecto: Hospedaje 3, Xperiencia 2, Restaurante 2, Xelfie 2, Parque 2 (alias `Tour`, `Parque/Tour`), Farming 1, Xecreto 0, Especial 0. **Xecreto y Especial nunca suman**, aunque traigan `points`. Admin puede mandar `category`/`points` (0–10, o null) en POST/PUT de `/xelfies`, `/xperiencias`, `/events`, `/xecretos`; categoría desconocida → 400. El seed llena `category`/`points` solo donde están vacíos (no pisa lo cargado). Cuando llegue el inventario real basta con cargar casa (`houseId`), `category` y, si difiere, `points`.

**Reglas (modo puntos).**
1. Cada Guardián pide `PUNTOS_POR_GUARDIAN` = 10.
2. Al menos `MIN_PROPIOS` = 4 deben ser de su casa. **Mínimo efectivo** = `min(4, puntos propios que su casa puede dar)`, donde "puede dar" = suma por categoría de los puntos de las actividades activas de esa casa, cada categoría topada a 4, + Hospedaje si es la casa del huésped. Con el catálogo actual Agua, Fuego, Eclipse y Luna solo ofrecen 1 Xperiencia (2 pts) → su mínimo efectivo es 2 (o 4 para quien se hospeda en esa casa).
3. Tope `MAX_POR_CATEGORIA` = 4 puntos de una misma categoría por Guardián (propios + ajenos).
4. Hospedaje: el huésped recibe 3 puntos propios (categoría Hospedaje) para el Guardián de su `user.casa` (se acepta `"fuego"`, `"Casa Fuego"`, sin acentos/mayúsculas). No hay actividad que marcar.
5. Un punto cuenta para un solo Guardián. Los puntos son unidades: una actividad de 2 puede repartirse 1 y 1.
6. Reparto determinista: (a) cada casa llena a su Guardián con sus puntos propios (tope por categoría, máx. 10); (b) el excedente y los puntos de actividades sin casa van a una bolsa que conserva la categoría; (c) la bolsa se reparte punto por punto al Guardián con más puntos (más cerca de completarse) que aún acepte ajenos (máx. `10 − mínimo efectivo`) y tenga cupo en alguna categoría de la bolsa; empate → orden xecreto1..xecreto10. De la bolsa se toma primero la categoría con más puntos (empate → orden de categorías del config). Puntos que nadie puede recibir se pierden.
7. Estados: `petrificado` (faltan puntos o faltan propios), `agrietado` (10 puntos con su mínimo propio, sin escanear), `despierto` (su Xecreto está registrado; también los escaneados antes de cambiar de modo).
8. `POST /user-activities` con un Xecreto de Guardián `petrificado` → `409 {error:"guardian_dormido", faltan, faltanPropios}` y NO se registra; el QR sigue valiendo cuando junte los puntos. Orden de validaciones: 404/inactiva → `invalid_code` (403) → ya completada (200 idempotente) → 409.

**Límite del catálogo actual (seed):** 17 Xperiencias (34 pts) + 20 platillos de Casa Tierra (40) + 8 Xelfies de Casa Viento (16) + Hospedaje 3 = 93 puntos, en solo 3 categorías. Aun completando todo, un huésped llega a **7 de 10** Guardianes agrietados (Eclipse, Luna y a veces Fuego/Agua se quedan cortos). Se arregla con el inventario real (casa/categoría/puntos de las 132 experiencias).

**`GET /user/guardianes`** (auth) → `{modo, despiertos, total:10, guardianes:[{key:"xecreto1", nombre, casa, elemento, activityId, estado, puntos, propios, minimoPropios, faltan, faltanPropios, sugerencia}]}`.
- `sugerencia` son datos, no frases (el front arma el texto con i18n): `{tipo:"casa", casa, elemento, puntos:faltanPropios}` | `{tipo:"puntos", puntos:faltan}` | `{tipo:"xecreto"}` (ya agrietado, o petrificado en modo xecreto) | `null` (despierto).
- Modo xecreto: `estado` ∈ `petrificado|despierto`; `puntos`, `propios`, `minimoPropios`, `faltan`, `faltanPropios` = null.

**`GET /activities`** (y los subtipos) exponen `category` y `points` **efectivos**. El front pinta estrellas solo en modos puntos y curva: ★★★ Gran descubrimiento (≥3), ★★ Descubrimiento (2), ★ Hallazgo (1); 0 = sin estrellas.

**Frontend.** Trophy Board en el Árbol de la Vida (submenú Árbol → "Guardianes"): petrificado = piedra gris, agrietado = grietas y color parcial, despierto = color. Texto por Guardián: "Te faltan N puntos" / "Te faltan N puntos de Casa X" / "Sigue la pista de su Xecreto". Nunca muestra tablas ni totales de puntos. El 409 se explica en `/q/:activityId` y en el escáner. Sin red, un Xecreto encolado que luego da 409 se descarta y se re-sincroniza (como cualquier 4xx).

## 11. Panel admin: textos, assets, actividades, roles e historial (4 dic 2026)
Panel en el front: `/admin` (lazy; sin sesión → `/login` y regresa; sin rol admin → 404). Migración `20261204-01-admin-cms` (tablas `content_overrides`, `asset_overrides`, `audit_log`).

**Primer admin:** `cd backend && npm run make-admin -- correo@x.com` (contra la base de `DATABASE_URL`; la persona debe estar registrada). `--quitar` lo regresa a `user`. Después se gestionan desde el panel (Administradores).

**Públicos (sin auth; `Cache-Control: public, max-age≤15, s-maxage=OVERRIDES_CACHE_SECONDS (30), stale-while-revalidate=120`).** El front los pide sin token para que el CDN los cachee:
- `GET /content/overrides?lang=es|en|pt` → `{"<archivo>:<ruta.de.clave>": "texto"}`. `archivo` = nombre del JSON en `frontend/src/locales/<lang>/` (global, login, home, register, avatar, xecretos, experiencias, checklist, intro, legal, guardianes); la ruta se aplica dentro del namespace i18next `translation` (los JSON se mezclan con spread superficial en `index.js`). Segmentos numéricos = índices de arreglo. `lang` inválido → 400.
- `GET /assets/overrides` → `{"/ruta/original/en/public.webp": "https://….public.blob.vercel-storage.com/…"}` (S3: `${ASSETS_PUBLIC_BASE_URL}/xafari/…`; en local: `/uploads/…`). Las URLs de Blob y S3 son absolutas: funcionan aunque el front esté en otro dominio que la API.
- `GET /uploads/<archivo>` solo con `STORAGE_DRIVER=local` (dev/tests): estático, `nosniff`, `CSP: default-src 'none'; sandbox`.

**Admin (`/admin/*`):** token + `role=admin` (401/403); rate limit por usuario `ADMIN_RATE_LIMIT_MAX`/15 min (600) y subidas `ADMIN_UPLOAD_LIMIT_MAX`/h (120). TODO cambio queda en `audit_log` (también POST/PUT/DELETE de `/xperiencias`, `/xecretos`, `/xelfies`, `/events`, `/houses`, `/achievements`).
- `GET /admin/me` → `{id, role, storage:"s3"|"blob"|"local", limits:{imageBytes, audioBytes}, langs, namespaces}`.
- Textos: `GET /admin/content[?lang]` → `[{lang, key, value, updatedBy(email), updatedAt}]`. `PUT /admin/content {lang, key, value}` crea/edita (value string 1–10000; key `archivo:ruta`, archivo de la lista, segmentos `[A-Za-z0-9_-]`, sin `__proto__/prototype/constructor`). Mismo valor → no-op. `DELETE /admin/content?lang&key` restaura el original (404 si ya lo era).
- Assets: `GET /admin/assets` → `[{path, url, contentType, bytes, width, height, updatedBy, updatedAt}]`. `POST /admin/assets` multipart `path` + `file` → `201 {asset}`. `DELETE /admin/assets?path` restaura el original.
  - `path`: ruta de `public/` con extensión png/jpg/jpeg/webp/svg (imagen) o mp3/m4a (audio); nada de `..`, `//`, `/fonts/`, `/assets/`, `/uploads/` → 400.
  - Imagen (máx. `ADMIN_UPLOAD_IMAGE_MAX_MB` = 8): sharp verifica que sea PNG/JPEG/WebP real (≤ 50 Mpx) y la re-codifica a **WebP** (conserva alfa, quita EXIF). Otro formato o archivo corrupto → 400.
  - **SVG:** se rechaza (400 `svg_no_permitido: …`) si trae DOCTYPE/ENTITY, `<script>`, `foreignObject`, iframe/embed/object/audio/video, `<use>` externo, atributos `on*`, `javascript:`, `href` que no sea `#…` o `data:image/(png|jpeg|webp|gif);base64`, `url()` externas o `@import`. Si pasa, **se rasteriza a WebP** (~2× su tamaño nominal, 512–2048 px). Nunca se publica un SVG subido.
  - Audio (máx. `ADMIN_UPLOAD_AUDIO_MAX_MB` = 5): firma de bytes MP3 (ID3/frame sync) o M4A (`ftyp`). Se guarda tal cual.
  - Más grande que el límite → 413. **Ojo Vercel:** las funciones aceptan cuerpos de ~4.5 MB; el panel re-comprime en el navegador las imágenes > 4 MB (WebP) antes de subirlas. Audios > 4.5 MB no pasan en Vercel.
  - Almacenamiento (`STORAGE_DRIVER`, ver `backend/.env.example`): `s3` → `PutObject` en `S3_BUCKET` con llave `${S3_PREFIX}<nombre>-<16 hex>.webp`, `Content-Type` y `Cache-Control: public, max-age=31536000, immutable`; URL `${ASSETS_PUBLIC_BASE_URL}/<llave>`; credenciales del rol (sin llaves en el código); si S3 falla → 502 y no se guarda el reemplazo. `vercel-blob` (default si hay `BLOB_READ_WRITE_TOKEN`) → Vercel Blob público (`xafari/<nombre>-<sufijo aleatorio>.webp`, `cacheControlMaxAge` 1 año). `local` (default sin token) → `UPLOADS_DIR` (default `backend/uploads/`, gitignored); en producción, sin pedirlo explícitamente → 503. En todos la URL cambia en cada subida (no hay caché vieja) y los archivos viejos no se borran (el historial puede volver a ellos).
- Actividades: `GET /admin/activities` → `[{id(activityId), subtypeId, type, name, description, location, isActive, minAge, maxAge, houseId, category, points (crudos; null = automático), effectiveCategory, effectivePoints, house, correctAnswer/isValidable (Xperiencia), clues:[{text, correctAnswer}] (Xecreto), startDate/endDate (Event)}]`. `GET /admin/activities/:id`. `POST /admin/activities {type, …}` → 201. `PUT /admin/activities/:id {…}` (mismas validaciones que el catálogo; `clues` reemplaza todas las pistas). La pregunta y las opciones de cada Xperiencia son textos de i18n (`experiencias:q_*`, `experiencias:options.q_*.A|B|C`): se editan en Textos.
- Administradores: `GET /admin/users?q=<parte del correo ≥ 2>` o `?role=admin` → `[{id, name, lastname, email, role, createdAt}]` (máx. 25). `PUT /admin/users/:id/role {role:"user"|"admin"}`. Nunca deja 0 admins → `409 {error:"last_admin: …"}`. El rol se lee de la base en cada petición: el cambio vale al instante, sin nuevo token.
- Historial: `GET /admin/history?page&pageSize(≤100)&entity=content|asset|activity|role|house|achievement&q` → `{items:[{id, action, entity, entityKey, before, after, revertOf, createdAt, actor:{id,email,name}|null, revertible}], total, page, pageSize}`. `action` ∈ `create|update|restore|delete|revert|role|role-cli`. `entityKey`: `"<lang>|<key>"` (texto), ruta (asset), activityId, userId (rol).
- `POST /admin/history/:id/revert` → regresa la entidad a `before` de esa entrada y registra un `revert` con `revertOf`. Texto/asset: `before` null = original. Actividad: edición → estado anterior; creación → se desactiva; borrado → no revertible (400 `not_revertible`). Rol: respeta la regla del último admin (409).

**Front.** Al arrancar pide `/assets/overrides` y `/content/overrides?lang=<activo>` (sin bloquear; caché en `localStorage` para no parpadear; al cambiar idioma pide el nuevo). Toda ruta de `public/` pasa por `asset("/ruta")` (`src/lib/assets.js`). `src/data/assetsManifest.json` lo genera `npm run assets-manifest` (corre en `prebuild`). CSP (`frontend/vercel.json`): `https://*.public.blob.vercel-storage.com` en `img-src`, `media-src` y `connect-src`. En AWS la CSP va en la Response Headers Policy de CloudFront con el dominio de `ASSETS_PUBLIC_BASE_URL` en esas tres directivas y el de la API en `connect-src` (`npm run aws-headers`, ver ENTREGA-TI §8.6).
