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
  isProduction: env.isProduction,
};
