# Operación de Xafari

Guía para correr, publicar y mantener Xafari. La API está descrita en [`CONTRATO-API.md`](CONTRATO-API.md).

## 1. Desarrollo local

Requisitos: Node 20 o superior y npm. Nada más (sin Docker ni Postgres).

```bash
cd backend
npm install
npm run dev            # http://localhost:3000 — SQLite en backend/database.sqlite, se llena sola (seed)

cd ../frontend
npm install
npm run dev            # https://localhost:5173 — proxy /api → localhost:3000
```

- El front de desarrollo usa HTTPS autofirmado para poder abrir la cámara (escáner QR) desde un celular en la misma red: `https://<IP-de-tu-compu>:5173`.
- Si cambian los modelos, borra `backend/database.sqlite` y vuelve a arrancar (en SQLite no hay migraciones; se recrea con `sync()` y el seed).
- Swagger: http://localhost:3000/docs.
- Primer administrador en local: regístrate en la app y luego `cd backend && npm run make-admin -- tu@correo.com`.

## 2. Variables de entorno (backend)

Plantilla completa y comentada: [`backend/.env.example`](../backend/.env.example). En producción:

| Variable | Obligatoria | Qué es |
|---|---|---|
| `DATABASE_URL` | sí | Postgres (Neon la crea al conectar la integración) |
| `JWT_SECRET` | sí | firma las sesiones; cambiarla cierra todas las sesiones |
| `QR_SECRET` | sí | firma los QR impresos; **cambiarla obliga a reimprimir los QR** |
| `PUBLIC_APP_URL` | recomendada | URL pública de la app; va dentro de los QR |
| `CORS_ORIGINS` | recomendada | orígenes permitidos, separados por coma |
| `BLOB_READ_WRITE_TOKEN` | para /admin | Vercel Blob (lo crea Vercel al conectar el almacén) |
| `STORAGE_DRIVER` | no en Vercel | En Vercel se deja sin definir (usa Blob por el token). En AWS: `s3` con `S3_BUCKET`, `S3_REGION`, `ASSETS_PUBLIC_BASE_URL` |
| `DB_POOL_MAX` | recomendada | `3` en Vercel (funciones serverless) |
| `GUARDIANES_MODO` | no | `curva` = **modo acordado con el cliente** (activar cuando se decida). `xecreto` = default del código y producción hoy. `puntos` = contrapropuesta. |
| `GUARDIANES_UMBRALES` | no (curva) | umbrales acumulados de los 10 Guardianes, p. ej. `5,12,22,35,52,72,96,126,165,210` (default) |
| `GUARDIANES_PUNTOS` | no (curva) | puntos por categoría, p. ej. `{"Hospedaje":3,"Farming":1}` (se mezcla con los defaults 3/2/1) |
| `GUARDIANES_ORDEN` | no (curva) | orden de despertar, `xecreto1,…,xecreto10` (default) |
| `GUARDIANES_REQUIERE_XECRETO` | no (curva) | `false` (default): despierta al llegar al umbral. `true`: queda agrietado y despierta al escanear su Xecreto |

Sin `JWT_SECRET`, `QR_SECRET` o `DATABASE_URL` el servidor no arranca en producción (a propósito).

El frontend no necesita variables en Vercel: llama a `/api` en su propio dominio y Vercel lo redirige. Fuera de Vercel (AWS) se construye con `VITE_API_URL=https://api.…`.

Despliegue en AWS (variables completas, IAM, ECS, CloudFront, migración de datos): [`ENTREGA-TI.md`](ENTREGA-TI.md) §8.

## 3. Publicar

Hoy se publica con la CLI de Vercel (no hay publicación automática desde GitHub). Proyectos:

| Proyecto Vercel | Carpeta | Ambiente |
|---|---|---|
| `xafari-v2-api` | `backend/` | producción |
| `xafari-v2` | `frontend/` | producción (usa `frontend/vercel.json`) |
| `xafari-api-staging` | `backend/` | staging |
| `xafari-staging` | `frontend/` | staging (usa `frontend/vercel.staging.json`) |

**Orden: primero migraciones, luego backend, luego frontend.**

```bash
# 0) Migraciones (desde tu máquina, contra la base del ambiente)
cd backend
vercel env pull .env.prod --environment production     # en el proyecto xafari-v2-api
set -a; . ./.env.prod; set +a
NODE_ENV=production DATABASE_URL="$DATABASE_URL_UNPOOLED" npm run migrate
rm .env.prod                                            # no dejar secretos en disco

# 1) Backend
vercel link --project xafari-v2-api
vercel deploy --prod

# 2) Frontend
cd ../frontend
vercel link --project xafari-v2
vercel deploy --prod                                     # staging: --local-config vercel.staging.json
```

Notas:
- Las variables marcadas como "sensibles" en Vercel salen vacías en `vercel env pull`; para migrar solo hace falta `DATABASE_URL_UNPOOLED` (o `DATABASE_URL`).
- La función del backend **no** corre migraciones ni seed al arrancar: siempre con `npm run migrate` (y `npm run seed` solo en una base nueva; es idempotente).
- Verificación rápida tras publicar: `/api/health` → 200, `/api/users/<cualquier-uuid>` → 401, la app carga y se puede iniciar sesión.

### Volver a una versión anterior

```bash
vercel ls xafari-v2                       # lista de despliegues
vercel rollback <url-del-despliegue>      # en el proyecto del frontend o del backend
```

Después de un rollback, Vercel deja de mover el dominio solo: el siguiente `vercel deploy --prod` hay que confirmarlo con `vercel promote <url>`.

Las migraciones son hacia adelante; si un cambio de esquema sale mal, restaura la base (sección 6) en lugar de revertir migraciones a mano.

## 4. Tareas frecuentes

| Tarea | Cómo |
|---|---|
| Dar o quitar administrador | Desde `/admin → Administradores`. El primero: `npm run make-admin -- correo` (`--quitar` para revertir) con `DATABASE_URL` de esa base. La persona debe estar registrada. Nunca se puede quedar la app sin admins. En AWS: tarea de ECS con `"command":["node","scripts/make-admin.js","correo"]`. |
| Editar textos, imágenes, sonidos, actividades | `/admin`. Llega a los usuarios en ~30 s. Todo queda en Historial y se puede revertir. |
| Generar los QR de Xecretos para imprimir | `QR_SECRET=… PUBLIC_APP_URL=… DATABASE_URL=… npm run generate-qrs -- --out <carpeta>` (usar los valores de **ese** ambiente; necesita `npm install` completo, no va en la imagen Docker). No publicar los PNG: con ellos se puede desbloquear sin ir al hotel. |
| Cambiar el modo de Guardianes | Variable `GUARDIANES_MODO` (`xecreto` / `puntos` / `curva`) en el backend y volver a publicar. Ver CONTRATO-API §10. |
| Ajustar la curva (umbrales, puntos, orden, Xecreto obligatorio) | Variables `GUARDIANES_UMBRALES`, `GUARDIANES_PUNTOS`, `GUARDIANES_ORDEN`, `GUARDIANES_REQUIERE_XECRETO` en el backend y volver a publicar (redeploy de variables, sin cambiar código). Un valor inválido se ignora y queda el default (aviso en logs). |
| Cargar el inventario de experiencias | `/admin → Actividades` (casa, categoría y puntos por actividad). |
| Reemplazar un asset en el código | Si cambia una imagen con el **mismo nombre**, sube la versión en la URL (p. ej. `?v=3`) porque los navegadores la guardan 30 días. Las subidas desde /admin no tienen este problema. |
| Optimizar imágenes nuevas | `cd frontend && npm run optimize-images` y `npm run check-assets` (rutas rotas). |

## 5. Monitoreo y logs

- Logs: `vercel logs <dominio>` o el dashboard de Vercel (Functions → Logs). El backend usa winston; en producción no registra SQL ni datos personales.
- Errores de la API: formato `{error, details?}`; los 500 no exponen detalles internos.
- Salud: `GET /health` (no consulta la base; es el health check del ALB en AWS).
- En AWS: CloudWatch Logs (`/ecs/xafari-api`) y las métricas del target group y de RDS.

## 6. Respaldos

- Neon guarda historial para restaurar a un punto en el tiempo (según el plan) y permite crear *branches* de la base. Antes de una migración grande: crear un branch de respaldo desde el dashboard de Neon.
- Vercel Blob / S3: los archivos subidos no se borran al reemplazarlos (el historial del panel puede volver a ellos).
- En AWS: snapshots automáticos de RDS (restauración a un punto en el tiempo) y, si se quiere, versionado en el bucket de assets.

## 7. Calidad

- `cd backend && npm test` (Jest, base SQLite en memoria, termina solo).
- `cd frontend && npm run lint && npm run build`.
- CI: `.github/workflows/ci.yml` corre ambas en cada push y PR.
