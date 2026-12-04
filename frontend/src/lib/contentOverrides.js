// Textos editados desde el panel admin, aplicados encima de los JSON empaquetados.
// Clave del servidor: "<archivo>:<ruta.con.puntos>" (p. ej. "home:welcome"). El archivo es solo
// el agrupador lógico: en i18next todo vive en el namespace "translation" (ver locales/<lang>/index.js),
// así que la ruta se aplica dentro de "translation". Segmentos numéricos = índices de arreglo.
//
// - Caché por idioma en localStorage: se aplica al iniciar (es) o al cargar el idioma (en/pt, dentro
//   del lazyBackend de i18n.js) para que no parpadee el texto original.
// - loadContentOverrides(lang) pide los del servidor; si la API falla no pasa nada.
import { api } from "./api";

const NS = "translation";
const CACHE_PREFIX = "xafari:contentOverrides:";
const LOAD_TIMEOUT = 4000;
const KEY_RE = /^([A-Za-z0-9_-]+):([A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*)$/;
const FORBIDDEN = new Set(["__proto__", "constructor", "prototype"]);

let i18nRef = null;
/** Claves aplicadas por idioma (para restaurar las que el servidor ya no manda). */
const applied = {};

// JSON empaquetados, cargados solo cuando hacen falta (vista previa / restaurar).
const localeFiles = import.meta.glob("../locales/*/*.json");
const localeIndexes = import.meta.glob("../locales/*/index.js");

/** "home:welcome.title" → {file:"home", path:["welcome","title"]} o null si no es válida. */
export function parseKey(key) {
  const m = typeof key === "string" ? key.match(KEY_RE) : null;
  if (!m) return null;
  const path = m[2].split(".");
  if (path.some((p) => FORBIDDEN.has(p))) return null;
  return { file: m[1], path };
}

function readCache(lang) {
  try {
    const raw = JSON.parse(localStorage.getItem(CACHE_PREFIX + lang) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function writeCache(lang, map) {
  try {
    localStorage.setItem(CACHE_PREFIX + lang, JSON.stringify(map));
  } catch {
    /* sin almacenamiento */
  }
}

/** {clave: valor} → objeto anidado para addResourceBundle. */
export function toNested(map) {
  const out = {};
  for (const [key, value] of Object.entries(map || {})) {
    if (typeof value !== "string") continue;
    const parsed = parseKey(key);
    if (!parsed) continue;
    let node = out;
    parsed.path.forEach((seg, i) => {
      if (i === parsed.path.length - 1) node[seg] = value;
      else {
        if (!node[seg] || typeof node[seg] !== "object") node[seg] = {};
        node = node[seg];
      }
    });
  }
  return out;
}

/** Mezcla profunda (muta target). Arreglos: los índices numéricos se aplican sobre el arreglo. */
function deepMerge(target, source) {
  for (const k of Object.keys(source)) {
    if (FORBIDDEN.has(k)) continue;
    const s = source[k];
    if (s && typeof s === "object" && target[k] && typeof target[k] === "object") deepMerge(target[k], s);
    else target[k] = s;
  }
  return target;
}

const baseLang = (lng) => String(lng || "es").split("-")[0];

/**
 * Para el lazyBackend de i18n.js: devuelve SIEMPRE una COPIA del bundle con los overrides en caché ya
 * mezclados (no toca el módulo original, que se usa para restaurar).
 */
export function mergeCachedOverrides(lang, data) {
  const cached = readCache(baseLang(lang));
  const copy = structuredClone(data);
  if (!Object.keys(cached).length) return copy;
  applied[baseLang(lang)] = new Set(Object.keys(cached));
  return deepMerge(copy, toNested(cached));
}

function applyMap(lang, map) {
  if (!i18nRef || !Object.keys(map).length) return;
  i18nRef.addResourceBundle(lang, NS, toNested(map), true, true);
}

/** Lo llama i18n.js justo después de init. Aplica la caché del idioma ya empaquetado (es). */
export function initContentOverrides(i18n) {
  i18nRef = i18n;
  if (i18n.hasResourceBundle("es", NS)) {
    const cached = readCache("es");
    applyMap("es", cached);
    applied.es = new Set(Object.keys(cached));
  }
}

function getPath(obj, path) {
  let node = obj;
  for (const seg of path) {
    if (node == null || typeof node !== "object") return undefined;
    node = node[seg];
  }
  return node;
}

/** Valor original del archivo JSON empaquetado ("home:welcome" → texto de locales/<lang>/home.json). */
export async function getBundledValue(lang, key) {
  const parsed = parseKey(key);
  if (!parsed) return undefined;
  const loader = localeFiles[`../locales/${baseLang(lang)}/${parsed.file}.json`];
  if (!loader) return undefined;
  const mod = await loader();
  return getPath(mod.default, parsed.path);
}

/** Valor original efectivo (el que gana tras el spread de index.js). */
async function getEffectiveBundledValue(lang, key) {
  const parsed = parseKey(key);
  if (!parsed) return undefined;
  const loader = localeIndexes[`../locales/${baseLang(lang)}/index.js`];
  if (!loader) return undefined;
  const mod = await loader();
  return getPath(mod.default, parsed.path);
}

/**
 * Aplica (o con value=null restaura al original empaquetado) una clave en vivo. Para la vista
 * previa del panel. No toca la caché.
 */
export async function applyContentOverride(lang, key, value) {
  if (!i18nRef) return;
  const l = baseLang(lang);
  const parsed = parseKey(key);
  if (!parsed) return;
  let v = value;
  if (v == null) {
    v = await getEffectiveBundledValue(l, key);
    if (typeof v !== "string") return;
  }
  if (!i18nRef.hasResourceBundle(l, NS)) await i18nRef.loadLanguages(l);
  i18nRef.addResourceBundle(l, NS, toNested({ [key]: v }), true, true);
}

const inflight = {};

/**
 * Pide los overrides del idioma y los aplica cuando el idioma ya cargó. Restaura al original
 * las claves que estaban aplicadas (caché) y que el servidor ya no manda. Nunca lanza.
 */
export function loadContentOverrides(lang) {
  const l = baseLang(lang);
  if (inflight[l]) return inflight[l];
  inflight[l] = (async () => {
    let map;
    try {
      const data = await api.get(`/content/overrides?lang=${encodeURIComponent(l)}`, { auth: false, timeout: LOAD_TIMEOUT });
      map = {};
      if (data && typeof data === "object" && !Array.isArray(data)) {
        for (const [k, v] of Object.entries(data)) if (typeof v === "string" && parseKey(k)) map[k] = v;
      }
    } catch {
      return null; // sin red / API caída: se queda la caché
    }
    writeCache(l, map);
    if (!i18nRef) return map;
    try {
      await i18nRef.loadLanguages(l);
    } catch {
      /* el idioma no cargó: igual intentamos */
    }
    const prev = applied[l] || new Set();
    for (const k of prev) if (!(k in map)) await applyContentOverride(l, k, null);
    applyMap(l, map);
    applied[l] = new Set(Object.keys(map));
    return map;
  })().finally(() => {
    delete inflight[l];
  });
  return inflight[l];
}
