// Resolvedor de assets de public/ con reemplazos del panel admin.
// Toda ruta de public/ que se pinte (img, Audio, url() en estilos) pasa por asset():
// si el equipo subió un reemplazo en /admin, devuelve su URL (Vercel Blob o /uploads en local);
// si no, la ruta original (con su ?query, p. ej. las caras "?v=2").
// El mapa se carga al arrancar (GET /assets/overrides) y se guarda en localStorage para
// aplicarlo sin parpadeo en la siguiente visita. Si la API falla, se usan las rutas originales.
import { useSyncExternalStore } from "react";
import { api } from "./api";

const CACHE_KEY = "xafari:assetOverrides";
const LOAD_TIMEOUT = 4000;

let overrides = {};
let version = 0;
const listeners = new Set();

function validUrl(url) {
  return typeof url === "string" && url.length < 2048 && (url.startsWith("https:") || (url.startsWith("/") && !url.startsWith("//")));
}

function sanitize(map) {
  const out = {};
  if (!map || typeof map !== "object" || Array.isArray(map)) return out;
  for (const [path, url] of Object.entries(map)) {
    if (typeof path === "string" && path.startsWith("/") && validUrl(url)) out[path] = url;
  }
  return out;
}

function emit() {
  version += 1;
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      /* un suscriptor roto no detiene a los demás */
    }
  });
}

function writeCache() {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(overrides));
  } catch {
    /* sin almacenamiento */
  }
}

// Caché de la visita anterior: se aplica al importar el módulo (antes del primer render).
try {
  overrides = sanitize(JSON.parse(localStorage.getItem(CACHE_KEY) || "{}"));
} catch {
  overrides = {};
}

const stripQuery = (path) => {
  const i = path.search(/[?#]/);
  return i === -1 ? path : path.slice(0, i);
};

/** URL a usar para una ruta de public/ ("/guardianes/mono.webp" o "/avatares/cara-1.webp?v=2"). */
export function asset(path) {
  if (typeof path !== "string" || !path) return path;
  return overrides[stripQuery(path)] || path;
}

/** true si la ruta tiene reemplazo. */
export function hasAssetOverride(path) {
  return typeof path === "string" && Object.prototype.hasOwnProperty.call(overrides, stripQuery(path));
}

/** Copia del mapa actual {ruta: url}. */
export function getAssetOverrides() {
  return { ...overrides };
}

/** Cambia (url) o quita (null) un reemplazo en memoria. Lo usa el panel para ver el cambio al momento. */
export function setAssetOverride(path, url) {
  if (typeof path !== "string" || !path.startsWith("/")) return;
  const key = stripQuery(path);
  if (url == null) {
    if (!(key in overrides)) return;
    const next = { ...overrides };
    delete next[key];
    overrides = next;
  } else {
    if (!validUrl(url) || overrides[key] === url) return;
    overrides = { ...overrides, [key]: url };
  }
  writeCache();
  emit();
}

let loading = null;

/**
 * Pide el mapa al servidor. Nunca lanza: si falla se queda con lo que haya (caché o nada).
 * Resuelve con el mapa vigente. Llamadas simultáneas comparten la misma petición.
 */
export function loadAssetOverrides({ force = false } = {}) {
  if (loading && !force) return loading;
  loading = api
    .get("/assets/overrides", { auth: false, timeout: LOAD_TIMEOUT })
    .then((data) => {
      const next = sanitize(data);
      const changed = JSON.stringify(next) !== JSON.stringify(overrides);
      overrides = next;
      writeCache();
      if (changed) emit();
      return getAssetOverrides();
    })
    .catch(() => getAssetOverrides());
  return loading;
}

/** Promesa del primer load (o null si aún no se pidió). */
export function assetOverridesReady() {
  return loading || Promise.resolve(getAssetOverrides());
}

export function subscribeAssets(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const getVersion = () => version;

/** Re-renderiza el componente cuando cambia el mapa de reemplazos. */
export function useAssetsVersion() {
  return useSyncExternalStore(subscribeAssets, getVersion, getVersion);
}
