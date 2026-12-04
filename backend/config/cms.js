// Reglas del panel admin (textos y assets). Ver docs/CONTRATO-API.md §11.
const env = require("./env");

const LANGS = ["es", "en", "pt"];

// Archivos de frontend/src/locales/<lang>/*.json (el "namespace" lógico de la clave).
const CONTENT_NAMESPACES = [
  "global", "login", "home", "register", "avatar", "xecretos",
  "experiencias", "checklist", "intro", "legal", "guardianes",
];

const SEGMENT = "[A-Za-z0-9_-]{1,80}";
const KEY_RE = new RegExp(`^([a-z][a-zA-Z0-9]{0,30}):(${SEGMENT}(?:\\.${SEGMENT}){0,8})$`);
const FORBIDDEN_SEGMENTS = new Set(["__proto__", "prototype", "constructor"]);
const MAX_VALUE_LENGTH = 10000;

function isValidContentKey(key) {
  if (typeof key !== "string" || key.length > 255) return false;
  const m = key.match(KEY_RE);
  if (!m || !CONTENT_NAMESPACES.includes(m[1])) return false;
  return !m[2].split(".").some((s) => FORBIDDEN_SEGMENTS.has(s));
}

// Assets: rutas de public/ del front. Fuentes y build no se reemplazan.
const IMAGE_EXT = ["webp", "png", "jpg", "jpeg", "svg"];
const AUDIO_EXT = ["mp3", "m4a"];
const PATH_RE = /^\/[A-Za-z0-9_\-/.]{1,250}\.([A-Za-z0-9]+)$/;

function assetKind(path) {
  if (typeof path !== "string" || path.length > 255) return null;
  if (path.includes("..") || path.includes("//")) return null;
  if (/^\/(fonts|assets|uploads)\//.test(path)) return null;
  const m = path.match(PATH_RE);
  if (!m) return null;
  const ext = m[1].toLowerCase();
  if (IMAGE_EXT.includes(ext)) return "image";
  if (AUDIO_EXT.includes(ext)) return "audio";
  return null;
}

// Almacenamiento de las subidas del panel (services/storage.js).
// STORAGE_DRIVER = s3 | vercel-blob | local. Sin definir: vercel-blob si hay BLOB_READ_WRITE_TOKEN, local si no.
const STORAGE_DRIVERS = ["s3", "vercel-blob", "local"];
const trimSlashes = (v) => String(v || "").trim().replace(/\/+$/, "");

function storageConfig() {
  const explicit = (process.env.STORAGE_DRIVER || "").trim().toLowerCase();
  const driver = explicit || (process.env.BLOB_READ_WRITE_TOKEN ? "vercel-blob" : "local");
  const S3_BUCKET = (process.env.S3_BUCKET || "").trim() || null;
  const S3_REGION = (process.env.S3_REGION || process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "").trim() || null;
  // Prefijo de las llaves dentro del bucket ("xafari/" por defecto; "" = raíz). Siempre termina en "/" si no es vacío.
  const rawPrefix = process.env.S3_PREFIX === undefined ? "xafari/" : String(process.env.S3_PREFIX).trim();
  const prefix = rawPrefix.replace(/^\/+|\/+$/g, "");
  const S3_PREFIX = prefix ? `${prefix}/` : "";
  const base = trimSlashes(process.env.ASSETS_PUBLIC_BASE_URL) || null;
  return {
    STORAGE_DRIVER: driver,
    STORAGE_DRIVER_EXPLICIT: Boolean(explicit),
    S3_BUCKET,
    S3_REGION,
    S3_PREFIX,
    // Solo para pruebas o S3 compatible (MinIO, mock local). En AWS se deja vacío.
    S3_ENDPOINT: trimSlashes(process.env.S3_ENDPOINT) || null,
    S3_FORCE_PATH_STYLE: process.env.S3_FORCE_PATH_STYLE === "true",
    // URL pública donde se ven los archivos (CloudFront o dominio del bucket), sin "/" final.
    // s3: por defecto https://<bucket>.s3.<region>.amazonaws.com. local: por defecto "/uploads".
    ASSETS_PUBLIC_BASE_URL: base,
  };
}

/** Lanza si la configuración de almacenamiento es inválida (se llama al arrancar). */
function assertStorageConfig(cfg = module.exports) {
  if (!STORAGE_DRIVERS.includes(cfg.STORAGE_DRIVER)) {
    throw new Error(`STORAGE_DRIVER inválido: "${cfg.STORAGE_DRIVER}" (usa ${STORAGE_DRIVERS.join(" | ")})`);
  }
  if (cfg.STORAGE_DRIVER === "s3") {
    const missing = [!cfg.S3_BUCKET && "S3_BUCKET", !cfg.S3_REGION && "S3_REGION"].filter(Boolean);
    if (missing.length) throw new Error(`STORAGE_DRIVER=s3 necesita: ${missing.join(", ")}`);
    if (cfg.ASSETS_PUBLIC_BASE_URL && !/^https?:\/\//.test(cfg.ASSETS_PUBLIC_BASE_URL)) {
      throw new Error("ASSETS_PUBLIC_BASE_URL debe ser una URL absoluta (https://…)");
    }
  }
  if (cfg.STORAGE_DRIVER === "vercel-blob" && !cfg.BLOB_TOKEN) {
    throw new Error("STORAGE_DRIVER=vercel-blob necesita BLOB_READ_WRITE_TOKEN");
  }
}

const MB = 1024 * 1024;
const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

module.exports = {
  LANGS,
  CONTENT_NAMESPACES,
  MAX_VALUE_LENGTH,
  isValidContentKey,
  assetKind,
  IMAGE_MAX_BYTES: Math.round(num(process.env.ADMIN_UPLOAD_IMAGE_MAX_MB, 8) * MB),
  AUDIO_MAX_BYTES: Math.round(num(process.env.ADMIN_UPLOAD_AUDIO_MAX_MB, 5) * MB),
  // Segundos que el CDN/navegador pueden guardar GET /content/overrides y /assets/overrides.
  OVERRIDES_CACHE_SECONDS: num(process.env.OVERRIDES_CACHE_SECONDS, 30),
  BLOB_TOKEN: process.env.BLOB_READ_WRITE_TOKEN || null,
  UPLOADS_DIR: process.env.UPLOADS_DIR || require("path").resolve(__dirname, "..", "uploads"),
  ...storageConfig(),
  isProduction: env.isProduction,
  STORAGE_DRIVERS,
  storageConfig,
  assertStorageConfig,
};
