# Entrega a TI — Xafari v2

Estado al 4 de diciembre de 2026. Este documento dice qué servicios usa Xafari, dónde viven, qué secretos hay y qué decisiones quedan abiertas. Para operar el día a día: [`OPERACION.md`](OPERACION.md).

## 1. Qué está en producción

- App: https://xafari-v2.vercel.app (versión `v2.1.0` del frontend).
- API: https://xafari-v2-api.vercel.app (incluye la validación del avatar por partes; es compatible con el frontend `v2.1.0`).
- Funciones activas: registro con consentimiento parental para menores, avatar (cara completa), Árbol de la Vida (solo y familia), Xperiencias, Xelfies, checklist, Xecretos con QR firmados (`GUARDIANES_MODO=xecreto`), familia con invitaciones, podio, mapa, ajustes y panel `/admin`.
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

1. **Dónde vive Xafari**: seguir en las cuentas de Totot (con acceso para TI) o migrar a cuentas del cliente (Vercel + Neon + Blob, o equivalente). La migración es directa: crear proyectos, copiar variables, restaurar la base (`pg_dump` / `pg_restore`) y copiar el Blob.
2. **Repositorio**: hacerlo privado y/o transferirlo a la organización del cliente.
3. **`main` y la versión 1**: desconectar o archivar `xafari-phi` y luego fusionar el PR #31 en `main`. Hasta entonces, no hacer merge a `main`.
4. **Publicación automática**: conectar los proyectos de Vercel a GitHub (`main` → producción, ramas → previews) en lugar de la CLI.
5. **Dominio propio** (ver sección 2).

## 7. Limitaciones conocidas

- Subidas desde `/admin`: máximo ~4.5 MB por archivo (límite de las funciones de Vercel). Las imágenes se comprimen en el navegador; un audio mayor no pasa.
- El editor de avatar por partes necesita arte en capas del cliente; por eso no está en producción.
- Guardianes por puntos necesita el inventario de 132 experiencias (casa, categoría, puntos y forma de validación).
- Pendiente probar en dispositivos reales: escáner con cámara, audio en iOS al bloquear pantalla, memoria del árbol con todas las insignias.
- Los interruptores "Modo oscuro", "Hápticos" y "Notificaciones" de Ajustes guardan la preferencia pero aún no hacen nada.

## 8. Contacto

Desarrollo y operación hasta la entrega: Totot (Manuel Mendoza).
