// Dónde viven los archivos subidos desde el panel. Se elige con STORAGE_DRIVER (config/cms.js):
// - s3          → bucket S3 (AWS). Credenciales: cadena por defecto del SDK (rol de la task de ECS).
//                 URL pública = ASSETS_PUBLIC_BASE_URL (CloudFront) o el dominio del bucket.
// - vercel-blob → Vercel Blob público (BLOB_READ_WRITE_TOKEN).
// - local       → disco en UPLOADS_DIR (backend/uploads, gitignored), servido en /uploads. Solo dev/tests:
//                 en producción da 503 salvo que STORAGE_DRIVER=local se pida explícitamente (p. ej. un volumen EFS).
// Sin STORAGE_DRIVER: vercel-blob si hay token, local si no (comportamiento anterior).
// Todos usan nombre con sufijo aleatorio y caché larga e inmutable: cada subida es una URL nueva.
// Los archivos viejos NO se borran al reemplazar/restaurar: el historial puede revertir a ellos.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const cms = require("../config/cms");
const { HttpError } = require("../utils/errors");
const logger = require("../utils/logger");

const ONE_YEAR = 365 * 24 * 60 * 60;
const IMMUTABLE_CACHE = `public, max-age=${ONE_YEAR}, immutable`;

const slug = (originalPath) =>
  path
    .basename(originalPath)
    .replace(/\.[^.]+$/, "")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 60) || "asset";

const randomName = (originalPath, ext) => `${slug(originalPath)}-${crypto.randomBytes(8).toString("hex")}.${ext}`;

/** "s3" | "blob" | "local" (lo que reporta GET /admin/me como `storage`). */
exports.driver = () => (cms.STORAGE_DRIVER === "vercel-blob" ? "blob" : cms.STORAGE_DRIVER);

// ── S3 ──────────────────────────────────────────────────────────────────────
let s3Client = null;
function getS3() {
  if (!s3Client) {
    // eslint-disable-next-line global-require
    const { S3Client } = require("@aws-sdk/client-s3");
    s3Client = new S3Client({
      region: cms.S3_REGION,
      ...(cms.S3_ENDPOINT ? { endpoint: cms.S3_ENDPOINT } : {}),
      ...(cms.S3_FORCE_PATH_STYLE ? { forcePathStyle: true } : {}),
    });
  }
  return s3Client;
}

/** URL pública de una llave del bucket. */
exports.s3PublicUrl = (key) => {
  const base =
    cms.ASSETS_PUBLIC_BASE_URL ||
    (cms.S3_ENDPOINT
      ? `${cms.S3_ENDPOINT}/${cms.S3_BUCKET}`
      : `https://${cms.S3_BUCKET}.s3.${cms.S3_REGION}.amazonaws.com`);
  return `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;
};

async function saveS3({ buffer, contentType, ext, originalPath }) {
  // eslint-disable-next-line global-require
  const { PutObjectCommand } = require("@aws-sdk/client-s3");
  const key = `${cms.S3_PREFIX}${randomName(originalPath, ext)}`;
  try {
    await getS3().send(
      new PutObjectCommand({
        Bucket: cms.S3_BUCKET,
        Key: key,
        Body: buffer,
        ContentType: contentType,
        ContentLength: buffer.length,
        CacheControl: IMMUTABLE_CACHE,
      })
    );
  } catch (err) {
    // El detalle (AccessDenied, NoSuchBucket…) va al log del servidor, no al cliente.
    logger.error(`S3 PutObject s3://${cms.S3_BUCKET}/${key} falló: ${err && (err.name || "")} ${err && err.message}`);
    throw new HttpError(502, "storage_upload_failed");
  }
  return exports.s3PublicUrl(key);
}

// ── Vercel Blob ─────────────────────────────────────────────────────────────
async function saveBlob({ buffer, contentType, ext, originalPath }) {
  // eslint-disable-next-line global-require
  const { put } = require("@vercel/blob");
  const blob = await put(`xafari/${slug(originalPath)}.${ext}`, buffer, {
    access: "public",
    addRandomSuffix: true,
    contentType,
    cacheControlMaxAge: ONE_YEAR,
    token: cms.BLOB_TOKEN,
  });
  return blob.url;
}

// ── Disco local ─────────────────────────────────────────────────────────────
async function saveLocal({ buffer, ext, originalPath }) {
  if (cms.isProduction && !cms.STORAGE_DRIVER_EXPLICIT) {
    throw new HttpError(503, "storage_not_configured");
  }
  await fs.promises.mkdir(cms.UPLOADS_DIR, { recursive: true });
  const name = randomName(originalPath, ext);
  await fs.promises.writeFile(path.join(cms.UPLOADS_DIR, name), buffer);
  return `${cms.ASSETS_PUBLIC_BASE_URL || "/uploads"}/${name}`;
}

exports.save = async (file) => {
  switch (cms.STORAGE_DRIVER) {
    case "s3":
      return saveS3(file);
    case "vercel-blob":
      return saveBlob(file);
    default:
      return saveLocal(file);
  }
};

exports.IMMUTABLE_CACHE = IMMUTABLE_CACHE;
/** Cliente S3 compartido (lo usa scripts/migrate-blob-to-s3.js). */
exports._s3Client = getS3;

/** Solo tests: reinicia el cliente S3 (para que tome un mock nuevo). */
exports._resetS3Client = () => {
  s3Client = null;
};
