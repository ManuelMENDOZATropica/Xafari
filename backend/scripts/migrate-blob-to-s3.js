/**
 * migrate-blob-to-s3.js — Copia a S3 los archivos del panel que siguen en Vercel Blob y cambia sus URLs
 * en la base (asset_overrides y el historial audit_log, para que "revertir" siga funcionando).
 *
 * Se corre UNA vez, después de restaurar la base en RDS (ver docs/ENTREGA-TI.md §9):
 *   STORAGE_DRIVER=s3 S3_BUCKET=… S3_REGION=… ASSETS_PUBLIC_BASE_URL=https://assets… \
 *   DATABASE_URL=<RDS> NODE_ENV=production npm run migrate-blob-to-s3            # simulación: solo lista
 *   … npm run migrate-blob-to-s3 -- --apply                                      # copia y actualiza
 *
 * Los archivos de Blob son públicos: se descargan por HTTPS, no hace falta el token de Vercel.
 * Idempotente: una segunda corrida ya no encuentra URLs de Blob. No borra nada en Vercel Blob.
 */
const path = require("path");
const cms = require("../config/cms");
const database = require("../config/database");
const logger = require("../utils/logger");
const { AssetOverride, AuditLog } = require("../models");
const storage = require("../services/storage");

const BLOB_RE = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\//i;
const isBlob = (u) => typeof u === "string" && BLOB_RE.test(u);

function collect(overrides, logs) {
  const urls = new Set();
  overrides.forEach((r) => isBlob(r.url) && urls.add(r.url));
  logs.forEach((l) => [l.before, l.after].forEach((s) => s && isBlob(s.url) && urls.add(s.url)));
  return [...urls];
}

/** Llave en S3: mismo nombre de archivo que en Blob (ya trae sufijo aleatorio), bajo S3_PREFIX. */
const keyFor = (url) => `${cms.S3_PREFIX}${path.posix.basename(new URL(url).pathname)}`;

async function migrateBlobToS3({ apply = false, fetchImpl = fetch } = {}) {
  cms.assertStorageConfig();
  if (cms.STORAGE_DRIVER !== "s3") throw new Error("Define STORAGE_DRIVER=s3 (y S3_BUCKET, S3_REGION, ASSETS_PUBLIC_BASE_URL).");

  const overrides = await AssetOverride.findAll();
  const logs = await AuditLog.findAll({ where: { entity: "asset" } });
  const urls = collect(overrides, logs);
  const map = {};
  urls.forEach((u) => {
    map[u] = storage.s3PublicUrl(keyFor(u));
  });
  logger.info(`${urls.length} archivo(s) en Vercel Blob${apply ? "" : " (simulación: usa --apply para copiar)"}.`);
  if (!apply || !urls.length) return { map, copied: 0, overrides: 0, logs: 0 };

  // eslint-disable-next-line global-require
  const { PutObjectCommand } = require("@aws-sdk/client-s3");
  const s3 = storage._s3Client();
  let copied = 0;
  for (const url of urls) {
    // eslint-disable-next-line no-await-in-loop
    const res = await fetchImpl(url);
    if (!res.ok) throw new Error(`No se pudo descargar ${url}: HTTP ${res.status}`);
    // eslint-disable-next-line no-await-in-loop
    const body = Buffer.from(await res.arrayBuffer());
    // eslint-disable-next-line no-await-in-loop
    await s3.send(
      new PutObjectCommand({
        Bucket: cms.S3_BUCKET,
        Key: keyFor(url),
        Body: body,
        ContentType: res.headers.get("content-type") || "application/octet-stream",
        ContentLength: body.length,
        CacheControl: storage.IMMUTABLE_CACHE,
      })
    );
    copied += 1;
    logger.info(`  ${url} → ${map[url]}`);
  }

  // Solo se toca la base cuando TODOS los archivos ya están en S3.
  const swap = (s) => (s && isBlob(s.url) ? { ...s, url: map[s.url] } : s);
  let nOverrides = 0;
  let nLogs = 0;
  await database.transaction(async (transaction) => {
    for (const r of overrides) {
      if (isBlob(r.url)) {
        // eslint-disable-next-line no-await-in-loop
        await r.update({ url: map[r.url] }, { transaction, silent: true });
        nOverrides += 1;
      }
    }
    for (const l of logs) {
      const before = swap(l.before);
      const after = swap(l.after);
      if (before !== l.before || after !== l.after) {
        // eslint-disable-next-line no-await-in-loop
        await l.update({ before, after }, { transaction });
        nLogs += 1;
      }
    }
  });
  logger.info(`Listo: ${copied} archivo(s) copiados, ${nOverrides} reemplazo(s) y ${nLogs} registro(s) del historial actualizados.`);
  return { map, copied, overrides: nOverrides, logs: nLogs };
}

module.exports = { migrateBlobToS3 };

if (require.main === module) {
  migrateBlobToS3({ apply: process.argv.includes("--apply") })
    .then(() => database.close())
    .catch((err) => {
      logger.error(err && (err.stack || err));
      process.exit(1);
    });
}
