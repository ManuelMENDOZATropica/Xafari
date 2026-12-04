# Xafari — backend

API REST de Xafari: Express 4 + Sequelize 6. En desarrollo usa SQLite; en producción, Postgres.
El acuerdo entre front y back está en [`../docs/CONTRATO-API.md`](../docs/CONTRATO-API.md) y la especificación en [`api/openapi.yaml`](api/openapi.yaml) (Swagger en `/docs` fuera de producción).

## Correr en local

```bash
cd backend
npm install
npm run dev          # http://localhost:3000, SQLite en database.sqlite
npm test             # Jest + Supertest con SQLite en memoria
```

No hace falta `.env` para desarrollo: sin `DATABASE_URL` usa SQLite y `JWT_SECRET`/`QR_SECRET` toman valores de desarrollo. Copia [`.env.example`](.env.example) a `.env` si quieres cambiar algo.

Al arrancar en SQLite se crean las tablas que falten (`sync()` sin `alter`) y se corre el seed. Si cambian los modelos, borra `database.sqlite` y vuelve a arrancar.

Para dar rol de admin a un usuario (local):

```bash
sqlite3 database.sqlite "UPDATE users SET role='admin' WHERE email='tu@correo.com';"
```

En Postgres es la misma sentencia con `psql`. El rol no se puede asignar desde la API.

## Variables de entorno

| Variable | Obligatoria en prod | Para qué |
|---|---|---|
| `DATABASE_URL` | sí | Postgres. En desarrollo, si existe, se usa en vez de SQLite. |
| `JWT_SECRET` | sí | Firma sesiones e invitaciones de familia. |
| `QR_SECRET` | sí | Firma los códigos de los QR impresos. Si cambia, hay que reimprimir. |
| `PUBLIC_APP_URL` | recomendado | URL del front que va dentro de los QR. Por defecto `https://xafari-phi.vercel.app`. |
| `CORS_ORIGINS` | recomendado | Orígenes permitidos separados por coma. Por defecto en prod: `https://xafari-phi.vercel.app`. (`FRONTEND_URL` se sigue aceptando.) |
| `DB_SSL` / `DB_SSL_CA` | no | `DB_SSL=false` sin SSL; `DB_SSL_CA` (ruta o PEM) verifica el certificado. Sin ninguna: SSL sin verificar (comportamiento histórico en Render). |
| `TRUST_PROXY` | no | Saltos de proxy delante (Render y ALB = 1, valor por defecto). |
| `STORAGE_DRIVER` | para /admin | `s3` \| `vercel-blob` \| `local`. Sin definir: Vercel Blob si hay `BLOB_READ_WRITE_TOKEN`, disco si no (en producción, 503). |
| `S3_BUCKET`, `S3_REGION`, `S3_PREFIX` | con `s3` | Bucket, región (o `AWS_REGION`) y carpeta (`xafari/`) de las subidas. Credenciales: cadena por defecto del SDK (rol de la task). |
| `ASSETS_PUBLIC_BASE_URL` | con `s3` | URL pública de los archivos (CloudFront). Debe estar en la CSP del front. |
| `BLOB_READ_WRITE_TOKEN` | con `vercel-blob` | Token del almacén de Vercel Blob. |
| `RUN_MIGRATIONS_ON_START` | no | `false` = no corre migraciones ni seed al arrancar (ECS con varias tasks). Default `true`. |
| `KEEP_ALIVE_TIMEOUT_MS`, `SHUTDOWN_TIMEOUT_MS` | no | Keep-alive (65 s, mayor que el del ALB) y espera máxima al cerrar con SIGTERM (20 s). |
| `RATE_LIMIT_MAX`, `LOGIN_LIMIT_MAX`, `REGISTER_LIMIT_MAX` | no | Límites (1000 por IP/15 min, 10 por IP+email/15 min, 30 registros por IP/hora). |
| `XPERIENCIA_COOLDOWN_SECONDS` | no | Espera tras fallar la trivia de una Xperiencia (180). |
| `APP_TIMEZONE` | no | Zona de "hoy" y "mes" del leaderboard (`America/Cancun`). |
| `ENABLE_DOCS`, `DB_LOGGING`, `LOG_LEVEL`, `DB_POOL_MAX`, `JWT_EXPIRES_IN` | no | Ver `.env.example`. |

En producción el server no arranca si falta `JWT_SECRET`, `QR_SECRET` o `DATABASE_URL`.

## Base de datos y migraciones

- **Producción (Postgres):** `npm start` corre las migraciones pendientes (Umzug, historial en la tabla `SequelizeMeta`), después el seed y luego levanta el server. Nunca usa `sync({alter})`. Con `RUN_MIGRATIONS_ON_START=false` se salta ambos pasos (ECS: se corren como tarea única, ver [`../docs/ENTREGA-TI.md`](../docs/ENTREGA-TI.md) §8.5).
- Para correrlas a mano: `DATABASE_URL=... npm run migrate`.
- Umzug no bloquea por su cuenta: migraciones y seed corren dentro de un advisory lock de Postgres (`pg_advisory_lock`), así que dos procesos a la vez no aplican la misma migración dos veces (el segundo espera). Por eso `DB_POOL_MAX` debe ser 2 o más.
- Migraciones en [`migrations/`](migrations):
  - `20261127-01-baseline.js`: esquema completo con `IF NOT EXISTS`. En una base que ya tenía las tablas (creadas por `sync`) no cambia nada.
  - `20261127-03-parental-consent.js`: `users.parentalConsentAt` (consentimiento parental de menores en el registro).
  - `20261127-02-hardening.js`: borra los UNIQUE/FK duplicados que dejó `sync({alter})` (`users_email_key1`…), agrega `users.role` y `users.tokenVersion`, pasa `avatar` a `TEXT`, baja emails a minúsculas (si no chocan con otra cuenta), agrega `xperiencia.correctAnswer` y arregla árboles de familia con admin fuera del árbol.
- Para cambios nuevos: crea `migrations/AAAAMMDD-NN-descripcion.js` con `up({context: queryInterface})` (Postgres) y ajusta el modelo.

## Seed

`npm run seed` (y cada arranque): 10 casas y 55 actividades (17 Xperiencias con su respuesta, 10 Xecretos, 20 platillos del checklist con su fila en `events`, 8 Xelfies). Es atómico (una transacción) e idempotente (upsert por nombre): completa lo que falte sin duplicar ni tocar progreso de usuarios.

## QR de las placas

```bash
QR_SECRET=<el de producción> PUBLIC_APP_URL=https://xafari-phi.vercel.app DATABASE_URL=<prod o copia> \
  npm run generate-qrs -- --out ./qrcodes [--types Xecreto,Xperiencia]
```

Cada QR codifica `${PUBLIC_APP_URL}/q/<activityId>?k=<code>` con `code = base64url(HMAC_SHA256(QR_SECRET, activityId)).slice(0,16)`. Los ids son los de la base que uses, así que genera contra producción (o una copia). Salen en `backend/qrcodes/` (ignorado por git). **No los publiques en `frontend/public/`**: cualquiera podría descargarlos y canjear sin estar en el parque.

## Estructura

```
app.js                 Express: helmet, CORS, rate limit, auth global, rutas, 404 y error handler
server.js              arranque: secretos y almacenamiento → DB → migraciones + seed (PG, si RUN_MIGRATIONS_ON_START) o sync + seed (SQLite) → listen
config/                env.js (variables), config.js (Sequelize), database.js
middleware/            authHandler (globalAuth, requireAdmin, requireSelf), rateLimits, errorHandler, validateRequest
routes/ controllers/ services/ dto/ validation/
migrations/            Umzug + migraciones Postgres
scripts/               seed.js, generate-qrs.js, make-admin.js, migrate-blob-to-s3.js
tests/                 Jest + Supertest
```

## Archivos de /admin

`services/storage.js` guarda las subidas según `STORAGE_DRIVER`: S3 (`PutObject` con `Content-Type` y `Cache-Control: public, max-age=31536000, immutable`), Vercel Blob o disco local. Siempre con nombre aleatorio (cada subida es una URL nueva) y sin borrar los anteriores (el historial puede volver a ellos).

Para pasar de Vercel Blob a S3 los archivos que ya están en la base: `npm run migrate-blob-to-s3` (lista) y `npm run migrate-blob-to-s3 -- --apply` (copia y cambia las URLs en `asset_overrides` y `audit_log`). Necesita `STORAGE_DRIVER=s3`, `S3_*`, `ASSETS_PUBLIC_BASE_URL` y `DATABASE_URL`.

## Docker

```bash
docker build -t xafari-backend .
docker run -p 3000:3000 -e DATABASE_URL=... -e JWT_SECRET=... -e QR_SECRET=... xafari-backend
```

- `node:24-alpine`, usuario `node` (no root), solo dependencias de producción; el build falla si `sharp` o `bcrypt` no cargan.
- Trae la CA de Amazon RDS en `/app/certs/rds-global-bundle.pem` (para `DB_SSL_CA`).
- `CMD ["node", "server.js"]` en forma exec: recibe SIGTERM, deja de aceptar conexiones, termina las peticiones en curso, cierra la base y sale con 0.
- Health check: `GET /health` (no consulta la base).
- Despliegue completo en AWS (ECS Fargate + ALB + RDS + S3/CloudFront): [`../docs/ENTREGA-TI.md`](../docs/ENTREGA-TI.md) §8.
