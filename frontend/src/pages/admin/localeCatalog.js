// Todas las claves de texto de la app (es/en/pt) a partir de los JSON empaquetados.
// Clave del panel = "<archivo>:<ruta.con.puntos>" (igual que el servidor y lib/contentOverrides).
const files = import.meta.glob("../../locales/*/*.json", { eager: true, import: "default" });

export const LANGS = ["es", "en", "pt"];
export const LANG_LABELS = { es: "Español", en: "Inglés", pt: "Portugués" };

// Mismo orden que locales/<lang>/index.js (spread superficial: el último gana).
export const NAMESPACES = ["global", "login", "home", "register", "avatar", "xecretos", "experiencias", "checklist", "intro", "legal", "guardianes"];
export const NS_LABELS = {
  global: "General",
  login: "Inicio de sesión",
  home: "Portada",
  register: "Registro",
  avatar: "Avatar",
  xecretos: "Xecretos",
  experiencias: "Xperiencias",
  checklist: "Checklist gastronómico",
  intro: "Intro y Guacamaya",
  legal: "Legal (privacidad y términos)",
  guardianes: "Guardianes",
};

const fileOf = (lang, ns) => files[`../../locales/${lang}/${ns}.json`] || {};

function flatten(obj, prefix, out) {
  if (typeof obj === "string") {
    out[prefix] = obj;
    return out;
  }
  if (obj && typeof obj === "object") {
    for (const [k, v] of Object.entries(obj)) flatten(v, prefix ? `${prefix}.${k}` : k, out);
  }
  return out;
}

let cache = null;

/**
 * [{key, ns, path, values:{es,en,pt}}] sin las claves "tapadas" (un archivo posterior define la
 * misma clave de primer nivel y gana en la app). Devuelve también cuántas se ocultaron.
 */
export function buildCatalog() {
  if (cache) return cache;
  const entries = [];
  let hidden = 0;
  NAMESPACES.forEach((ns, i) => {
    const later = new Set(NAMESPACES.slice(i + 1).flatMap((n) => Object.keys(fileOf("es", n))));
    const flat = Object.fromEntries(LANGS.map((l) => [l, flatten(fileOf(l, ns), "", {})]));
    const keys = new Set(LANGS.flatMap((l) => Object.keys(flat[l])));
    for (const path of keys) {
      if (later.has(path.split(".")[0])) {
        hidden += 1;
        continue;
      }
      entries.push({ key: `${ns}:${path}`, ns, path, values: Object.fromEntries(LANGS.map((l) => [l, flat[l][path] ?? null])) });
    }
  });
  cache = { entries, hidden };
  return cache;
}

/** Variables {{x}} de un texto, ordenadas. */
export const placeholders = (s) => [...new Set(String(s || "").match(/\{\{\s*[\w.-]+\s*\}\}/g) || [])].map((p) => p.replace(/\s/g, "")).sort();
