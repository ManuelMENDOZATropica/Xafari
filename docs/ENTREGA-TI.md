# Entrega a TI — Xafari v2

Estado al 4 de diciembre de 2026. Este documento dice qué servicios usa Xafari, dónde viven, qué secretos hay, qué decisiones quedan abiertas y cómo desplegarlo en AWS (sección 8). Para operar el día a día: [`OPERACION.md`](OPERACION.md).

## 1. Qué está en producción

- App: https://xafari-v2.vercel.app (versión `v2.1.0` del frontend).
- API: https://xafari-v2-api.vercel.app (incluye la validación del avatar por partes; es compatible con el frontend `v2.1.0`).
- Funciones activas: registro con consentimiento parental para menores, avatar (cara completa), Árbol de la Vida (solo y familia), Xperiencias, Xelfies, checklist, Xecretos con QR firmados (`GUARDIANES_MODO=xecreto` hoy; el modo acordado con el cliente es `GUARDIANES_MODO=curva`, CONTRATO-API §10), familia con invitaciones, podio, mapa, ajustes y panel `/admin`.
- Solo en staging (no en producción): Guardianes por puntos (Trophy Board) y editor de avatar por partes. Esperan aprobación y material del cliente.

## 2. Servicios y cuentas

| Servicio | Recurso | Dueño actual | Notas |
|---|---|---|---|
| GitHub | `ManuelMENDOZATropica/Xafari` (público) | Manuel Mendoza | Código vigente en la rama `fix/auditoria-2026-11` (PR #31) y en `v2`. `main` aún tiene la versión 1. |
| Vercel | Equipo "Manuel Mendoza's projects" (Totot): `xafari-v2`, `xafari-v2-api`, `xafari-staging`, `xafari-api-staging` | Totot | Publicación por CLI. |
| Neon (Postgres) | `xafari-v2-db` (producción), `xafari-staging-db` (staging) | Totot, vía Vercel Marketplace | Conectadas a los proyectos de API; Vercel inyecta `DATABASE_URL`. |
| Vercel Blob | `xafari-v2-assets` (producción), `xafari-staging-assets` (staging) | Totot | Públicos; guardan lo que se sube desde `/admin`. |
| Vercel (otra cuenta) | `xafari-phi` (versión 1) | Cuenta ajena a Totot | Se publica sola al hacer merge a `main`. Su API (Render) está suspendida. |

No hay dominio propio: se usan los subdominios `*.vercel.app`. Si el cliente quiere uno (p. ej. `xafari.xcaret.com`), hay que conectarlo al proyecto `xafari-v2`, actualizar `PUBLIC_APP_URL` y `CORS_ORIGINS`, y **reimprimir los QR** (llevan la URL).

## 3. Secretos

Ningún secreto está en el repositorio. Se entregan por un gestor de contraseñas (enlace de un solo uso), nunca por correo o chat.

| Secreto | Dónde vive | Efecto si se cambia |
|---|---|---|
| `JWT_SECRET` (prod y staging) | Variables del proyecto API en Vercel | Se cierran todas las sesiones |
| `QR_SECRET` (prod y staging) | Variables del proyecto API en Vercel | Los QR impresos dejan de funcionar: hay que reimprimir |
| `DATABASE_URL` / credenciales Neon | Integración Neon ↔ Vercel | — |
| `BLOB_READ_WRITE_TOKEN` | Integración Blob ↔ Vercel | — |

Los PNG de los QR de producción se generan con `npm run generate-qrs` (ver OPERACIÓN §4) y se entregan solo a quien imprime.

## 4. Datos personales

Se guardan nombre, apellido, correo, contraseña (hash bcrypt), fecha de nacimiento, número de reservación (opcional), pronombres, casa, avatar, familia y progreso. Hay **menores de edad**: el registro de menores exige autorización de padre, madre o tutor (`parentalConsentAt`).

- El aviso de privacidad de la app tiene secciones marcadas `[PENDIENTE: …]` que debe completar el área legal del cliente (responsable, domicilio, finalidades, transferencias, derechos ARCO).
- Los datos se alojan en EE. UU.: Neon en `us-east-1` (AWS) y Vercel Blob en `iad1`.
- Los familiares solo ven nombre, avatar, casa y progreso entre sí; el podio no expone identificadores.

## 5. Seguridad (resumen)

Auditoría y correcciones del 27 de noviembre de 2026 (PR #31):
- Toda la API exige sesión salvo registro, login y catálogo de lectura; cada usuario solo accede a lo suyo; rol `admin` para catálogo y panel.
- QR firmados con HMAC; invitaciones de familia firmadas y con caducidad; respuestas de trivia validadas en el servidor.
- Contraseñas con bcrypt y versión de token (cambiar contraseña invalida sesiones viejas).
- Rate limit general, de login y del panel; CORS por lista; headers de seguridad (CSP, HSTS, X-Frame-Options, Permissions-Policy).
- Subidas del panel validadas y re-codificadas en el servidor (los SVG se sanean y rasterizan).
- Dependencias sin vulnerabilidades críticas ni altas en producción al 27 nov 2026 (`npm audit`).

## 6. Decisiones pendientes para TI

1. **Dónde vive Xafari**: seguir en las cuentas de Totot (con acceso para TI) o migrar a cuentas del cliente. Para AWS (el plan de TI desde mayo de 2026) el código ya está listo: guía completa en la sección 8. Para Vercel + Neon + Blob del cliente: crear proyectos, copiar variables, restaurar la base (`pg_dump` / `pg_restore`) y copiar el Blob.
2. **Repositorio**: hacerlo privado y/o transferirlo a la organización del cliente.
3. **`main` y la versión 1**: desconectar o archivar `xafari-phi` y luego fusionar el PR #31 en `main`. Hasta entonces, no hacer merge a `main`.
4. **Publicación automática**: conectar los proyectos de Vercel a GitHub (`main` → producción, ramas → previews) en lugar de la CLI.
5. **Dominio propio** (ver sección 2).

## 7. Limitaciones conocidas

- Subidas desde `/admin` en Vercel: máximo ~4.5 MB por archivo (límite de las funciones de Vercel). Las imágenes se comprimen en el navegador; un audio mayor no pasa. En AWS rigen los límites de la API (8 MB imagen, 5 MB audio).
- El editor de avatar por partes necesita arte en capas del cliente; por eso no está en producción.
- Guardianes por puntos necesita el inventario de 132 experiencias (casa, categoría, puntos y forma de validación).
- Pendiente probar en dispositivos reales: escáner con cámara, audio en iOS al bloquear pantalla, memoria del árbol con todas las insignias.
- Los interruptores "Modo oscuro", "Hápticos" y "Notificaciones" de Ajustes guardan la preferencia pero aún no hacen nada.

## 8. Despliegue en AWS (cuenta del cliente)

Esta sección actualiza y corrige el documento "Xafari — Requisitos de Despliegue en AWS" que TI recibió en mayo de 2026. La arquitectura sigue igual (CloudFront + S3 para el front, ALB + ECS Fargate + ECR para la API, RDS PostgreSQL o Aurora Serverless v2, Secrets Manager, ACM y Route 53 opcional), con estos cambios:

| Tema | Documento de mayo | Ahora |
|---|---|---|
| Variables | Solo `NODE_ENV`, `PORT`, `DATABASE_URL`, `JWT_SECRET`, `VITE_API_URL` | Faltaban `QR_SECRET` (sin ella la API **no arranca**), `PUBLIC_APP_URL`, `CORS_ORIGINS` y las del almacenamiento de `/admin`. Tabla completa en 8.2. |
| Archivos subidos en `/admin` | No se mencionaban | Necesitan un bucket S3 (privado) con su propia distribución de CloudFront. El disco de Fargate se borra en cada despliegue. |
| Bucket del frontend | "Acceso público de lectura" | Bucket **privado** con Block Public Access y CloudFront con Origin Access Control (OAC). |
| Migraciones | No se mencionaban | Tarea única de ECS antes de cada despliegue (8.5). Las tasks del servicio arrancan con `RUN_MIGRATIONS_ON_START=false`. |
| Health check del ALB | No se mencionaba | `GET /health` → 200. |
| SSL a la base | No se mencionaba | `DB_SSL_CA=/app/certs/rds-global-bundle.pem` (la imagen ya trae la CA de RDS) para verificar el certificado. |
| Permisos IAM | Solo los de quien despliega (`ecr:*`, `ecs:*`, …) | Además, un rol de la task con permisos mínimos sobre S3 y un rol de ejecución que lee los secretos (8.3). |
| Headers de seguridad | No se mencionaban | Response Headers Policy de CloudFront con la misma CSP/HSTS que hoy (8.6). |

Dominios de ejemplo en toda la sección (cámbialos por los reales):

| Qué | Dominio | Apunta a |
|---|---|---|
| App | `xafari.dominio.com` | CloudFront del frontend (bucket `xafari-frontend`) |
| API | `api.xafari.dominio.com` | ALB → ECS (contenedor en el puerto 3000) |
| Archivos de `/admin` | `assets.xafari.dominio.com` | CloudFront del bucket `xafari-assets` |

```
Huésped ──► CloudFront (xafari.…) ──► S3 xafari-frontend   (SPA)
   │
   ├──► ALB (api.…, HTTPS 443) ──► ECS Fargate :3000 ──► RDS / Aurora PostgreSQL
   │                                     │
   │                                     └── PutObject ──► S3 xafari-assets
   └──► CloudFront (assets.…) ──► S3 xafari-assets         (imágenes y sonidos de /admin)
```

### 8.1 Imagen del backend

`backend/Dockerfile` usa `node:24-alpine`, corre como usuario `node` (no root), instala solo dependencias de producción (`npm ci --omit=dev`) y comprueba en el build que `sharp` y `bcrypt` cargan (ambos traen binarios para linux-musl en x64 y arm64). También descarga la CA de RDS a `/app/certs/rds-global-bundle.pem`. Necesita BuildKit (Docker 23 o superior).

```bash
cd backend
aws ecr get-login-password --region us-east-1 | docker login --username AWS --password-stdin <cuenta>.dkr.ecr.us-east-1.amazonaws.com
docker build --platform linux/amd64 -t <cuenta>.dkr.ecr.us-east-1.amazonaws.com/xafari-api:<versión> .
docker push <cuenta>.dkr.ecr.us-east-1.amazonaws.com/xafari-api:<versión>
```

Para Graviton (más barato) usa `--platform linux/arm64` y `runtimePlatform.cpuArchitecture = ARM64` en la task definition. La plataforma de la imagen y la de la task deben coincidir.

### 8.2 Variables de entorno

**Backend** (task definition de ECS). "Secreto" = va en Secrets Manager (o SSM SecureString) y se inyecta con `secrets`, nunca en `environment` ni en el repositorio.

| Variable | Obligatoria | Secreto | Valor en AWS | Notas |
|---|---|---|---|---|
| `NODE_ENV` | sí | no | `production` | Ya viene en la imagen. |
| `PORT` | no | no | `3000` | Ya viene en la imagen. |
| `DATABASE_URL` | sí | **sí** | `postgres://xafari_app:<pass>@<endpoint>:5432/xafari` | Usuario propio de la app, no el maestro. Sin parámetros `?ssl=` ni `?sslmode=`: el SSL lo controla `DB_SSL_CA`. |
| `JWT_SECRET` | sí | **sí** | 48 bytes aleatorios | Si se copia el de la v2 actual, las sesiones abiertas siguen válidas. Cambiarlo cierra todas las sesiones. |
| `QR_SECRET` | sí | **sí** | **el mismo de la v2 actual** | Firma los QR impresos. Si cambia, hay que reimprimir todos. Totot lo entrega por gestor de contraseñas. |
| `PUBLIC_APP_URL` | sí en AWS | no | `https://xafari.dominio.com` | Va dentro de los QR. Sin ella toma la URL de la versión 1. |
| `CORS_ORIGINS` | sí en AWS | no | `https://xafari.dominio.com` | Orígenes del front, separados por coma, sin `/` final. Sin ella solo acepta la versión 1. |
| `TRUST_PROXY` | no | no | `1` | Saltos de proxy delante de la app: ALB = 1 (default). Si se pone CloudFront o WAF con proxy delante del ALB: `2`. Afecta los rate limits por IP. |
| `DB_SSL_CA` | recomendada | no | `/app/certs/rds-global-bundle.pem` | Verifica el certificado de RDS. Sin ella cifra pero no verifica. `DB_SSL=false` solo para Postgres local. |
| `DB_POOL_MAX` | no | no | `10` | Conexiones por task (mínimo 2). Cuida que `DB_POOL_MAX × máximo de tasks + 5` quepa en `max_connections` de la base. |
| `GUARDIANES_MODO` | no | no | `curva` (acordado) | `curva` = dinámica acordada con el cliente (progreso global por puntos). `xecreto` = default del código y producción hoy (escanear el QR). `puntos` = contrapropuesta. |
| `GUARDIANES_UMBRALES` | no | no | `5,12,22,35,52,72,96,126,165,210` | Solo `curva`. 10 umbrales acumulados crecientes (también JSON `[5,12,…]`). |
| `GUARDIANES_PUNTOS` | no | no | sin definir | Solo `curva`/`puntos`. Puntos por categoría, JSON `{"Hospedaje":3,"Farming":1}` o `Hospedaje:3,Farming:1`; se mezcla con 3/2/1. Xecreto y Especial siempre 0. |
| `GUARDIANES_ORDEN` | no | no | sin definir | Solo `curva`. Orden de despertar (`xecreto1,…,xecreto10`, cada uno una vez). |
| `GUARDIANES_REQUIERE_XECRETO` | no | no | `false` | Solo `curva`. `true`: al llegar al umbral el Guardián queda agrietado y despierta al escanear su Xecreto. |
| `STORAGE_DRIVER` | sí en AWS | no | `s3` | `s3` \| `vercel-blob` \| `local`. Sin definir: Vercel Blob si hay token, disco si no (en producción, disco = 503). |
| `S3_BUCKET` | con `s3` | no | `xafari-assets` | Bucket de las subidas de `/admin`. |
| `S3_REGION` | con `s3` | no | `us-east-1` | Si falta, usa `AWS_REGION` (ECS la define sola). |
| `S3_PREFIX` | no | no | `xafari/` | Carpeta dentro del bucket. Default `xafari/`. Debe coincidir con el `Resource` del rol de la task. |
| `ASSETS_PUBLIC_BASE_URL` | sí con `s3` | no | `https://assets.xafari.dominio.com` | URL pública de los archivos (CloudFront). Sin ella se usa `https://<bucket>.s3.<región>.amazonaws.com`, que con bucket privado no se ve. Va en la CSP del front. |
| `RUN_MIGRATIONS_ON_START` | no | no | `false` | Default `true` (corre migraciones y seed al arrancar). En ECS: `false` y tarea única (8.5). |
| `KEEP_ALIVE_TIMEOUT_MS` | no | no | `65000` | Debe ser mayor que el idle timeout del ALB (60 s); si no, hay 502 intermitentes. |
| `SHUTDOWN_TIMEOUT_MS` | no | no | `20000` | Espera máxima tras SIGTERM. Menor que `stopTimeout` (30 s). |
| `APP_TIMEZONE`, `LOG_LEVEL`, `RATE_LIMIT_*`, `LOGIN_LIMIT_MAX`, `REGISTER_LIMIT_MAX`, `ADMIN_*`, `XPERIENCIA_COOLDOWN_SECONDS`, `JWT_EXPIRES_IN`, `ENABLE_DOCS` | no | no | defaults | Ver [`backend/.env.example`](../backend/.env.example). |

No definir en AWS: `BLOB_READ_WRITE_TOKEN`, `UPLOADS_DIR`, `S3_ENDPOINT`, `S3_FORCE_PATH_STYLE` (solo pruebas) ni llaves `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`: el SDK toma las credenciales del rol de la task.

**Frontend** (se fija al hacer el build; no es secreto):

| Variable | Obligatoria | Valor |
|---|---|---|
| `VITE_API_URL` | sí en AWS | `https://api.xafari.dominio.com` (sin `/` final). Sin ella el front llama a `/api` en su propio dominio, que solo funciona en Vercel (rewrite). |

Todo el front pasa por `src/lib/api.js` (`API_BASE`), incluidos el login, el panel, los overrides de textos (`/content/overrides`) y de assets (`/assets/overrides`). La API manda el token en `Authorization` (sin cookies), así que funciona entre dominios distintos con `CORS_ORIGINS` bien puesto. Las URLs de las subidas son absolutas (`https://assets…`), así que el resolvedor `asset()` las usa tal cual.

### 8.3 Permisos IAM

**Rol de la task** (lo que usa la app en ejecución). Solo escribe y lee bajo el prefijo:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "XafariAdminUploads",
      "Effect": "Allow",
      "Action": ["s3:PutObject", "s3:GetObject"],
      "Resource": "arn:aws:s3:::xafari-assets/xafari/*"
    }
  ]
}
```

Si el bucket cifra con una llave KMS propia (SSE-KMS), agrega `kms:GenerateDataKey` y `kms:Decrypt` sobre esa llave. Con el cifrado por defecto (SSE-S3) no hace falta. La app no usa ACLs (deja "Bucket owner enforced").

**Rol de ejecución de la task** (lo usa ECS para arrancar el contenedor): la política administrada `AmazonECSTaskExecutionRolePolicy` (ECR y CloudWatch Logs) más leer los secretos:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "XafariSecrets",
      "Effect": "Allow",
      "Action": ["secretsmanager:GetSecretValue"],
      "Resource": [
        "arn:aws:secretsmanager:us-east-1:<cuenta>:secret:xafari/prod/DATABASE_URL-*",
        "arn:aws:secretsmanager:us-east-1:<cuenta>:secret:xafari/prod/JWT_SECRET-*",
        "arn:aws:secretsmanager:us-east-1:<cuenta>:secret:xafari/prod/QR_SECRET-*"
      ]
    }
  ]
}
```

Con SSM Parameter Store en vez de Secrets Manager: `ssm:GetParameters` sobre `arn:aws:ssm:…:parameter/xafari/prod/*` (y `kms:Decrypt` si usan una llave propia).

**Quien despliega**: lo del documento de mayo (ECR, ECS, RDS, ELB, S3, CloudFront, ACM, Secrets Manager/SSM, Route 53), más `iam:PassRole` sobre los dos roles anteriores, `application-autoscaling:*`, `logs:*` sobre el log group y `ecs:RunTask` (tarea de migraciones). Recomendamos acotar los `*` a los recursos de Xafari una vez creados.

### 8.4 ECS, ALB y autoescalado

Fragmento de la task definition (Fargate, 0.25 vCPU / 512 MB como en mayo):

```json
{
  "family": "xafari-api",
  "requiresCompatibilities": ["FARGATE"],
  "networkMode": "awsvpc",
  "cpu": "256",
  "memory": "512",
  "runtimePlatform": { "operatingSystemFamily": "LINUX", "cpuArchitecture": "X86_64" },
  "taskRoleArn": "arn:aws:iam::<cuenta>:role/xafari-api-task",
  "executionRoleArn": "arn:aws:iam::<cuenta>:role/xafari-api-execution",
  "containerDefinitions": [
    {
      "name": "api",
      "image": "<cuenta>.dkr.ecr.us-east-1.amazonaws.com/xafari-api:<versión>",
      "essential": true,
      "portMappings": [{ "containerPort": 3000, "protocol": "tcp" }],
      "stopTimeout": 30,
      "environment": [
        { "name": "PUBLIC_APP_URL", "value": "https://xafari.dominio.com" },
        { "name": "CORS_ORIGINS", "value": "https://xafari.dominio.com" },
        { "name": "TRUST_PROXY", "value": "1" },
        { "name": "DB_SSL_CA", "value": "/app/certs/rds-global-bundle.pem" },
        { "name": "DB_POOL_MAX", "value": "10" },
        { "name": "GUARDIANES_MODO", "value": "xecreto" },
        { "name": "STORAGE_DRIVER", "value": "s3" },
        { "name": "S3_BUCKET", "value": "xafari-assets" },
        { "name": "S3_REGION", "value": "us-east-1" },
        { "name": "S3_PREFIX", "value": "xafari/" },
        { "name": "ASSETS_PUBLIC_BASE_URL", "value": "https://assets.xafari.dominio.com" },
        { "name": "RUN_MIGRATIONS_ON_START", "value": "false" }
      ],
      "secrets": [
        { "name": "DATABASE_URL", "valueFrom": "arn:aws:secretsmanager:us-east-1:<cuenta>:secret:xafari/prod/DATABASE_URL-xxxxxx" },
        { "name": "JWT_SECRET", "valueFrom": "arn:aws:secretsmanager:us-east-1:<cuenta>:secret:xafari/prod/JWT_SECRET-xxxxxx" },
        { "name": "QR_SECRET", "valueFrom": "arn:aws:secretsmanager:us-east-1:<cuenta>:secret:xafari/prod/QR_SECRET-xxxxxx" }
      ],
      "healthCheck": {
        "command": ["CMD-SHELL", "wget -qO- http://127.0.0.1:3000/health >/dev/null || exit 1"],
        "interval": 15, "timeout": 5, "retries": 3, "startPeriod": 20
      },
      "logConfiguration": {
        "logDriver": "awslogs",
        "options": { "awslogs-group": "/ecs/xafari-api", "awslogs-region": "us-east-1", "awslogs-stream-prefix": "api" }
      }
    }
  ]
}
```

Cada secreto guarda el valor en texto plano (no JSON). El secreto que RDS crea para el usuario maestro es JSON y no sirve como `DATABASE_URL`: crea uno aparte con la URL completa del usuario de la app.

- **Target group**: tipo `ip`, HTTP al puerto 3000, health check `GET /health`, código `200`, intervalo 15 s, 2 sanos / 3 no sanos. `/health` no consulta la base a propósito: si la base falla, las tasks no se reciclan en cascada.
- **Deregistration delay**: 30 s o menos (menor o igual al `stopTimeout`). Al recibir SIGTERM la app deja de aceptar conexiones, termina las peticiones en curso, cierra la base y sale con código 0.
- **ALB**: listener 443 con el certificado de ACM de `api.xafari.dominio.com`, redirección 80 → 443, idle timeout 60 s (la app mantiene keep-alive 65 s).
- **Security groups**: ALB abierto en 443; tasks solo desde el ALB en 3000; RDS solo desde las tasks en 5432. Las tasks necesitan salida a internet (NAT) o VPC endpoints de ECR, Logs, Secrets Manager y S3 (gateway).
- **Autoescalado**: target tracking de CPU al 70 % (scale-out cooldown 120 s, scale-in 300 s), mínimo 1 task (2 para alta disponibilidad entre zonas), máximo según el evento.
- **Aurora Serverless v2**: mínimo 0.5 ACU. Revisa `max_connections` contra `DB_POOL_MAX × máximo de tasks`.

### 8.5 Migraciones y seed (tarea única)

El esquema solo cambia con las migraciones de `backend/migrations/` (Umzug, historial en la tabla `SequelizeMeta`). Umzug no bloquea por su cuenta; la app toma un advisory lock de Postgres (`pg_advisory_lock`) alrededor de migraciones y seed, así que dos procesos a la vez no chocan: el segundo espera y ya no encuentra pendientes. Aun así, en ECS recomendamos `RUN_MIGRATIONS_ON_START=false` y correrlas aparte **antes** de actualizar el servicio, con la misma task definition:

```bash
NET='awsvpcConfiguration={subnets=[subnet-privada-a,subnet-privada-b],securityGroups=[sg-tasks],assignPublicIp=DISABLED}'

TASK=$(aws ecs run-task --cluster xafari --task-definition xafari-api --launch-type FARGATE \
  --network-configuration "$NET" \
  --overrides '{"containerOverrides":[{"name":"api","command":["node","migrations/umzug.js"]}]}' \
  --query 'tasks[0].taskArn' --output text)
aws ecs wait tasks-stopped --cluster xafari --tasks "$TASK"
aws ecs describe-tasks --cluster xafari --tasks "$TASK" --query 'tasks[0].containers[0].exitCode'   # debe ser 0
```

En una base **nueva** (sin datos de la v2), corre después el seed con `"command":["node","scripts/seed.js"]` (es idempotente). Si se migran los datos de la v2 (8.7), el seed no hace falta.

Orden de cada despliegue: **1)** subir la imagen a ECR, **2)** tarea de migraciones, **3)** actualizar el servicio (`aws ecs update-service --cluster xafari --service xafari-api --task-definition xafari-api:<revisión>`), **4)** frontend. Las migraciones son hacia adelante; si una sale mal, se restaura un snapshot de RDS.

### 8.6 Frontend en S3 + CloudFront

Build y subida (los archivos con hash de `assets/` son inmutables; `index.html` nunca se cachea):

```bash
cd frontend
npm ci
VITE_API_URL=https://api.xafari.dominio.com npm run build

aws s3 sync dist/assets s3://xafari-frontend/assets --cache-control "public, max-age=31536000, immutable"
aws s3 sync dist/ s3://xafari-frontend/ --exclude "assets/*" --exclude index.html --delete \
  --cache-control "public, max-age=2592000, stale-while-revalidate=86400"
aws s3 cp dist/index.html s3://xafari-frontend/index.html --cache-control "no-cache"
aws cloudfront create-invalidation --distribution-id <id-front> --paths "/index.html"
```

Primero `assets/`, al final `index.html`. No se borran los `assets/` viejos: quien tenga abierta la versión anterior los sigue encontrando.

**Distribución del frontend**:
- Origen: bucket `xafari-frontend` privado (Block Public Access activo) con Origin Access Control y la bucket policy que propone la consola.
- Default root object `index.html`; viewer protocol "Redirect HTTP to HTTPS"; certificado de ACM en `us-east-1`.
- Es una SPA (`/home`, `/admin`, `/q/<id>` de los QR…): **Custom error responses 403 y 404 → `/index.html` con código 200** y TTL 0. Con OAC, S3 responde 403 para archivos que no existen.
- Cache policy `Managed-CachingOptimized`: respeta el `Cache-Control` de cada objeto.
- Response headers policy con la misma seguridad que `frontend/vercel.json`, cambiando los dominios de Vercel por los de AWS. La genera el script (lee `vercel.json`, así que no se desincroniza):

```bash
cd frontend
npm run aws-headers -- --api https://api.xafari.dominio.com --assets https://assets.xafari.dominio.com          # para revisar
npm run -s aws-headers -- --api https://api.xafari.dominio.com --assets https://assets.xafari.dominio.com --json > rhp.json
aws cloudfront create-response-headers-policy --response-headers-policy-config file://rhp.json
```

Valor de la CSP resultante con los dominios de ejemplo:

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://assets.xafari.dominio.com; font-src 'self'; media-src 'self' blob: https://assets.xafari.dominio.com; connect-src 'self' https://api.xafari.dominio.com https://assets.xafari.dominio.com; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
```

Más `Strict-Transport-Security: max-age=63072000; includeSubDomains`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin` y `Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()` (este último como custom header). `camera=(self)` es necesario para el escáner de QR. El dominio de los assets va en `img-src`, `media-src` y `connect-src` porque los sonidos se descargan con `fetch`.

**Distribución de los archivos de `/admin`** (`assets.xafari.dominio.com`):
- Origen: bucket `xafari-assets` privado con OAC. Bucket policy: `s3:GetObject` para el service principal de CloudFront con la condición `AWS:SourceArn` de esta distribución.
- Cache policy `Managed-CachingOptimized` (los objetos ya llevan `Cache-Control: public, max-age=31536000, immutable`; cada subida tiene nombre nuevo, no hace falta invalidar).
- Response headers policy `Managed-SimpleCORS` (o una propia con `Access-Control-Allow-Origin: https://xafari.dominio.com`): el front descarga los sonidos con `fetch` y la música con `crossOrigin="anonymous"`; sin CORS, los sonidos reemplazados no suenan.
- Sin custom error responses (un archivo que falta debe dar error, no `index.html`).

### 8.7 Migrar los datos de la v2 (Neon y Vercel Blob → RDS y S3)

Hazlo en una ventana de poco uso. Lo que se escriba en la v2 después del `pg_dump` no pasa a AWS.

1. **Secretos**: Totot entrega `JWT_SECRET` y `QR_SECRET` de producción por gestor de contraseñas. Con el mismo `QR_SECRET`, los ids de actividad (que viajan en el dump) siguen dando los mismos códigos.
2. **Base**. Desde una máquina con acceso a Neon y a RDS (p. ej. un bastión o port forwarding con SSM Session Manager), con `pg_dump`/`pg_restore` de una versión igual o mayor que la de Neon:

   ```bash
   # En RDS, una vez, como usuario maestro:
   psql "$RDS_MASTER_URL" -c "CREATE ROLE xafari_app LOGIN PASSWORD '<pass>';" -c "CREATE DATABASE xafari OWNER xafari_app;"

   # Neon: usar la URL "unpooled" (sin -pooler en el host)
   pg_dump "$NEON_URL_UNPOOLED" --format=custom --no-owner --no-privileges --file xafari-v2.dump
   pg_restore --dbname "postgres://xafari_app:<pass>@<endpoint>:5432/xafari?sslmode=verify-full&sslrootcert=global-bundle.pem" \
     --no-owner --no-privileges --exit-on-error xafari-v2.dump

   # Comprobar: mismas cifras en ambas bases
   for U in "$NEON_URL_UNPOOLED" "$RDS_APP_URL"; do
     psql "$U" -Atc 'select (select count(*) from users), (select count(*) from "userActivities"), (select count(*) from asset_overrides), (select count(*) from "SequelizeMeta")'
   done
   ```

   Luego corre la tarea de migraciones (8.5): no debería encontrar pendientes. No corras el seed.
3. **Archivos de Vercel Blob → S3**. El script copia cada archivo referenciado en la base (reemplazos vigentes y los del historial, para que "revertir" siga funcionando) y cambia las URLs. Los archivos de Blob son públicos: no hace falta el token de Vercel. Lo más simple es correrlo como tarea de ECS (ya tiene la base, el rol con `s3:PutObject` y las variables; necesita salida a internet):

   ```bash
   # Simulación: solo lista qué copiaría
   aws ecs run-task … --overrides '{"containerOverrides":[{"name":"api","command":["node","scripts/migrate-blob-to-s3.js"]}]}'
   # Copia y actualiza la base (idempotente; si un archivo falla, la base no cambia)
   aws ecs run-task … --overrides '{"containerOverrides":[{"name":"api","command":["node","scripts/migrate-blob-to-s3.js","--apply"]}]}'
   ```

   (Con la misma `--network-configuration` de 8.5; el resultado queda en CloudWatch Logs.) Desde una máquina con credenciales: `cd backend && STORAGE_DRIVER=s3 S3_BUCKET=… S3_REGION=… ASSETS_PUBLIC_BASE_URL=… DATABASE_URL=… NODE_ENV=production npm run migrate-blob-to-s3 -- --apply`.
4. **Corte**: frontend y API ya publicados en AWS → prueba con el checklist (8.9) → cambia el DNS. Hasta que termine la migración, mantén la v2 en Vercel sin cambios.

### 8.8 Dominio y QR

- `PUBLIC_APP_URL` va **dentro** de cada QR (`https://xafari.dominio.com/q/<activityId>?k=<código>`). Al cambiar de dominio, los QR impresos siguen apuntando a `xafari-v2.vercel.app`. Hay dos caminos:
  1. **Reimprimir** (recomendado): con `PUBLIC_APP_URL` y `QR_SECRET` definitivos, `npm run generate-qrs -- --out ./qrcodes` contra la base de RDS, desde una máquina con el repo y `npm install` completo (usa una dependencia de desarrollo, no corre dentro de la imagen) y port forwarding a RDS. Ver OPERACIÓN §4.
  2. Mantener temporalmente `xafari-v2.vercel.app` redirigiendo `/q/*` (con su query) al dominio nuevo. Solo funciona si el `QR_SECRET` es el mismo.
- `CORS_ORIGINS` debe tener exactamente el origen del front (`https://xafari.dominio.com`, sin `/` final). Si se agregan dominios (p. ej. `www.`), van separados por coma.
- Certificados ACM: el de CloudFront (app y assets) en `us-east-1`; el del ALB en la región del ALB. Validación por DNS.

### 8.9 Checklist de verificación después de desplegar

```bash
API=https://api.xafari.dominio.com; APP=https://xafari.dominio.com
curl -s $API/health                                                    # {"status":"OK",…}
curl -s -o /dev/null -w "%{http_code}\n" $API/users/00000000-0000-4000-8000-000000000000   # 401
curl -s -o /dev/null -D - -X OPTIONS $API/users -H "Origin: $APP" -H "Access-Control-Request-Method: POST" \
  -H "Access-Control-Request-Headers: content-type,authorization" | grep -i access-control-allow-origin   # = $APP
curl -s -o /dev/null -w "%{http_code}\n" -X OPTIONS $API/users -H "Origin: https://otro.test"           # 403
curl -sI $APP/ | grep -i -E "content-security-policy|strict-transport|cache-control"   # CSP con api y assets; no-cache
curl -s -o /dev/null -w "%{http_code}\n" $APP/home                                    # 200 (SPA)
curl -sI "$APP/assets/$(curl -s $APP/ | grep -o 'index-[^"]*\.js' | head -1)" | grep -i cache-control   # immutable
curl -s $API/assets/overrides                                                         # URLs https://assets.xafari.dominio.com/… (ninguna de vercel-storage)
```

En el navegador (celular de preferencia):
- [ ] La app carga sin errores de CSP en la consola; registro, login y cierre de sesión funcionan.
- [ ] Completar una Xperiencia y un Xelfie; el Árbol de la Vida y el podio se actualizan.
- [ ] Escanear un QR impreso (o uno regenerado) abre `https://xafari.dominio.com/q/…` y desbloquea el Xecreto.
- [ ] `/admin`: editar un texto y verlo en la app (~30 s); subir una imagen y un sonido, verlos/oírlos en la app, y revertirlos desde Historial.
- [ ] Los reemplazos que venían de la v2 se ven (URLs ya en `assets.…`).
- [ ] CloudWatch: logs de la API sin errores; el target group con todas las tasks sanas.
- [ ] Un despliegue nuevo del servicio no da errores 502 (cierre limpio con SIGTERM).
- [ ] Snapshots automáticos de RDS activos (retención según la política de TI) y versionado en `xafari-assets` si se quiere poder recuperar archivos.

### 8.10 Riesgos y notas para TI

- **Rate limits en memoria**: cada task cuenta por su lado. Con N tasks, el límite real por IP es hasta N veces el configurado (incluido el de intentos de login). Para un límite global hace falta un store compartido (Redis/ElastiCache) o reglas de AWS WAF en el ALB.
- **Conexiones a la base**: cada task abre hasta `DB_POOL_MAX`. Con autoescalado alto, ajusta `DB_POOL_MAX` o usa RDS Proxy.
- **Tamaño de subidas**: en AWS no aplica el límite de ~4.5 MB de Vercel; rigen `ADMIN_UPLOAD_IMAGE_MAX_MB` (8) y `ADMIN_UPLOAD_AUDIO_MAX_MB` (5).
- **Los archivos de `/admin` no se borran** al reemplazarlos (el historial puede volver a ellos). Si se quiere limpiar, que sea a mano y revisando el historial.
- **`/health` no prueba la base**: para alertas de base usa las métricas de RDS en CloudWatch.
- **Datos personales de menores**: RDS y S3 en la región que defina el área legal del cliente; actualizar el aviso de privacidad si cambia la ubicación (hoy dice EE. UU.).
- **No probado aún en AWS real**: el build de la imagen (no hubo Docker en la máquina de desarrollo) y `sharp` en Alpine. Se verificó que `npm ci` baja los binarios correctos para linux-musl x64 y arm64, y el build de la imagen falla si no cargan.

## 9. Contacto

Desarrollo y operación hasta la entrega: Totot (Manuel Mendoza).
