// Dónde viven los archivos subidos desde el panel.
// - Con BLOB_READ_WRITE_TOKEN → Vercel Blob público (nombre con sufijo aleatorio, caché larga).
// - Sin token (dev/tests) → disco en UPLOADS_DIR (backend/uploads, gitignored), servido en /uploads.
// Los archivos viejos NO se borran al reemplazar/restaurar: el historial puede revertir a ellos.
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const cms = require("../config/cms");
const { HttpError } = require("../utils/errors");

const slug = (originalPath) =>
  path
    .basename(originalPath)
    .replace(/\.[^.]+$/, "")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .slice(0, 60) || "asset";

exports.driver = () => (cms.BLOB_TOKEN ? "blob" : "local");

exports.save = async ({ buffer, contentType, ext, originalPath }) => {
  if (cms.BLOB_TOKEN) {
    // eslint-disable-next-line global-require
    const { put } = require("@vercel/blob");
    const blob = await put(`xafari/${slug(originalPath)}.${ext}`, buffer, {
      access: "public",
      addRandomSuffix: true,
      contentType,
      cacheControlMaxAge: 365 * 24 * 60 * 60,
      token: cms.BLOB_TOKEN,
    });
    return blob.url;
  }
  if (cms.isProduction) {
    throw new HttpError(503, "storage_not_configured");
  }
  await fs.promises.mkdir(cms.UPLOADS_DIR, { recursive: true });
  const name = `${slug(originalPath)}-${crypto.randomBytes(8).toString("hex")}.${ext}`;
  await fs.promises.writeFile(path.join(cms.UPLOADS_DIR, name), buffer);
  return `/uploads/${name}`;
};
