# Xafari

App web gamificada para huéspedes del hotel: cada persona se registra, arma su avatar, elige su Casa y llena su **Árbol de la Vida** completando Xperiencias (trivias), Xelfies, el checklist gastronómico y los **Xecretos** (QR físicos que despiertan a los 10 Guardianes). Tiene modo familia, podio, mapa y un **panel `/admin`** para que el equipo del cliente edite textos, imágenes, sonidos y actividades sin publicar código.

Está pensada para celular (iOS Safari y Chrome Android); en escritorio se ve en una columna de ancho de teléfono.

| Ambiente | App | API |
|---|---|---|
| Producción (v2) | https://xafari-v2.vercel.app | https://xafari-v2-api.vercel.app |
| Staging | https://xafari-staging.vercel.app | https://xafari-api-staging.vercel.app |

> `xafari-phi.vercel.app` es la versión 1 (anterior a esta entrega). Su backend en Render está suspendido y no forma parte de la v2.

## Arquitectura

```mermaid
flowchart LR
  U[Huésped en el celular] -->|https| F[Frontend<br/>React + Vite<br/>Vercel]
  A[Equipo del cliente<br/>/admin] --> F
  F -->|/api/* rewrite| B[Backend<br/>Express serverless<br/>Vercel Functions]
  B --> DB[(Postgres<br/>Neon)]
  B --> BL[(Vercel Blob<br/>imágenes y sonidos<br/>subidos en /admin)]
  F -->|reemplazos de assets| BL
  Q[QR impresos<br/>firmados con QR_SECRET] -->|/q/:activityId?k=| F
```

- **Frontend** (`frontend/`): React 19, Vite 6, Tailwind 3, Framer Motion, i18next (es / en / pt). SPA servida por Vercel; `frontend/vercel.json` redirige `/api/*` al backend del ambiente (mismo origen: sin CORS en el navegador) y define los headers de seguridad (CSP, HSTS, etc.).
- **Backend** (`backend/`): Node ≥ 20, Express 4, Sequelize 6. En Vercel corre como función (`backend/api/index.js`); en Docker (AWS ECS Fargate, ver `docs/ENTREGA-TI.md` §8) como servidor (`server.js`). Autenticación JWT, roles `user` / `admin`, validación con express-validator, rate limit, migraciones con Umzug.
- **Base de datos**: Postgres en Neon (una base por ambiente). En desarrollo, SQLite local sin configurar nada.
- **Archivos subidos desde /admin**: Vercel Blob público (un almacén por ambiente); en AWS, S3 + CloudFront (`STORAGE_DRIVER=s3`). Los assets originales viven en `frontend/public/`.

## Estructura

```
backend/            API (Express + Sequelize)
  api/index.js      entrada serverless (Vercel)
  server.js         entrada de servidor (local, Docker)
  config/           variables de entorno y conexión
  migrations/       migraciones Umzug (la base de producción solo cambia por aquí)
  scripts/          seed, generate-qrs, make-admin, migrate-blob-to-s3
  tests/            Jest + supertest (161 pruebas)
  api/openapi.yaml  especificación OpenAPI
frontend/           SPA (React + Vite)
  src/pages/        pantallas (src/pages/admin = panel)
  src/lib/          cliente API, resolvedor de assets, overrides de textos
  src/locales/      textos es / en / pt
  public/           imágenes, íconos, sonidos, fuentes
  vercel.json       producción · vercel.staging.json = staging
docs/
  CONTRATO-API.md   contrato front ↔ back (fuente de verdad de la API)
  OPERACION.md      correr en local, publicar, migrar, QR, administradores, respaldos
  ENTREGA-TI.md     servicios, cuentas, secretos, pendientes y despliegue en AWS para el equipo de TI
```

## Empezar en 5 minutos

```bash
# Backend (SQLite y secretos de desarrollo por defecto)
cd backend && npm install && npm run dev          # http://localhost:3000

# Frontend (en otra terminal)
cd frontend && npm install && npm run dev          # https://localhost:5173 (certificado autofirmado)
```

El front de desarrollo redirige `/api` a `localhost:3000`. Detalles, variables y publicación: [`docs/OPERACION.md`](docs/OPERACION.md).

## Pruebas y calidad

```bash
cd backend && npm test        # 161 pruebas, termina solo
cd frontend && npm run lint && npm run build
```

GitHub Actions corre ambas en cada push y pull request (`.github/workflows/ci.yml`).

## Documentación

- [`docs/CONTRATO-API.md`](docs/CONTRATO-API.md) — endpoints, reglas de negocio (Guardianes, QR, familia, podio, panel admin) y errores.
- [`backend/api/openapi.yaml`](backend/api/openapi.yaml) — OpenAPI; Swagger en `/docs` fuera de producción.
- [`backend/README.md`](backend/README.md) — detalles del backend.
- [`docs/OPERACION.md`](docs/OPERACION.md) — operación diaria.
- [`docs/ENTREGA-TI.md`](docs/ENTREGA-TI.md) — inventario para el equipo de TI.
