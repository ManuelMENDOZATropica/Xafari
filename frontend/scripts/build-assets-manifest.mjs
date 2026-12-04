#!/usr/bin/env node
/**
 * Genera src/data/assetsManifest.json: las imágenes y sonidos de public/ que la app usa
 * (los que el panel /admin deja reemplazar), con carpeta, categoría, tipo y medidas.
 *
 * "Usa" = alguna referencia en src/ o index.html (literal "/carpeta/archivo.ext" o plantilla con
 * ${...}, que se trata como comodín), con la misma lógica que scripts/check-asset-refs.mjs.
 * Fuentes (/fonts) fuera. Se corre solo en `npm run build` (prebuild).
 *
 * Uso: node scripts/build-assets-manifest.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUBLIC = path.join(ROOT, "public");
const OUT = path.join(ROOT, "src", "data", "assetsManifest.json");

const IMAGE_EXT = ["png", "jpg", "jpeg", "webp", "svg", "gif"];
const AUDIO_EXT = ["mp3", "m4a"];
const EXT = "png|jpe?g|webp|svg|gif|mp3|m4a|ogg|wav|woff2?|otf|ttf|json|mp4|webm|ico";
const REF = new RegExp(`["'\`(](/[^"'\`()\\n]*?\\.(?:${EXT}))(?=["'\`)?#])`, "g");

const LIENZO =
  "La posición depende del lienzo: usa exactamente el mismo tamaño y encuadre que el original.";

// Orden de las reglas importa: la primera que coincide gana.
const CATEGORIES = [
  { test: /^\/guardianes\//, category: "Guardianes (completos)", note: LIENZO },
  { test: /^\/arbol\/guardianes\//, category: "Guardianes (árbol)", note: `${LIENZO} Se colocan sobre el árbol en una posición fija.` },
  { test: /^\/arbol\/xtop\//, category: "Insignias del árbol (Xperiencias)", note: "Se colocan sobre el árbol en una posición fija: conserva tamaño y proporción." },
  { test: /^\/arbol\/checklist\//, category: "Insignias del árbol (Checklist)", note: "Capa recortada del árbol: conserva tamaño y proporción." },
  { test: /^\/arbol\/flores\//, category: "Árbol (flores)", note: "Capa recortada del árbol: conserva tamaño y proporción." },
  { test: /^\/arbol\//, category: "Árbol" },
  { test: /^\/insigniasXtop\//, category: "Insignias (Xperiencias)" },
  { test: /^\/insigniasChecklist\//, category: "Insignias (Checklist)" },
  {
    test: /^\/avatares\/capas\//,
    category: "Avatares / capas",
    note: `${LIENZO} Capas de cada cara (cara-base, rasgos, cabello, accesorios, pañoleta, sombrero) en el mismo lienzo de 750×900 que cara-N.webp: encimadas deben dar la cara completa.`,
  },
  {
    test: /^\/avatares\/expresiones\//,
    category: "Avatares / capas",
    note: `${LIENZO} Expresiones en lienzo de 750×750; el editor las coloca sobre la zona de rasgos.`,
  },
  { test: /^\/avatares\/cara-/, category: "Avatares y caras", note: `${LIENZO} Las caras van alineadas en un lienzo de 750×900 (pañoleta en x=375, y=602).` },
  { test: /^\/avatares\//, category: "Avatares y caras", note: LIENZO },
  { test: /^\/maya\//, category: "Guacamaya" },
  { test: /^\/intro\//, category: "Intro" },
  { test: /^\/instruccionesXecretos\//, category: "Instrucciones de Xecretos" },
  { test: /^\/xecretos\//, category: "Xecretos" },
  { test: /^\/mapa\//, category: "Mapa" },
  { test: /^\/img\//, category: "Fondos" },
  { test: /^\/iconos\//, category: "Íconos" },
  { test: /^\/sounds\//, category: "Sonidos" },
];

function walk(dir, filter) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return walk(p, filter);
    return filter(p) ? [p] : [];
  });
}

function referencedMatchers() {
  const sources = [
    ...walk(path.join(ROOT, "src"), (p) => /\.(jsx?|css|json)$/.test(p) && !p.endsWith("assetsManifest.json")),
    path.join(ROOT, "index.html"),
  ];
  const exact = new Set();
  const patterns = [];
  for (const file of sources) {
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(REF)) {
      const ref = decodeURI(m[1]).normalize("NFC");
      if (ref.includes("${")) {
        patterns.push(
          new RegExp(
            "^" + ref.split(/\$\{[^}]*\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join(".+") + "$"
          )
        );
      } else exact.add(ref);
    }
  }
  // Rutas derivadas en código: imagenGuardian() (src/lib/guardianTexto.js) pasa
  // /arbol/guardianes/X.webp → /guardianes/X.webp.
  for (const ref of [...exact]) {
    if (ref.startsWith("/arbol/guardianes/")) exact.add(ref.replace("/arbol/guardianes/", "/guardianes/"));
  }
  return (p) => exact.has(p) || patterns.some((rx) => rx.test(p));
}

function svgSize(file) {
  const text = fs.readFileSync(file, "utf8").slice(0, 4000);
  const tag = text.match(/<svg\b[^>]*>/i)?.[0] || "";
  const num = (attr) => {
    const v = tag.match(new RegExp(`\\s${attr}\\s*=\\s*["']\\s*([\\d.]+)(px)?\\s*["']`, "i"));
    return v ? Math.round(Number(v[1])) : null;
  };
  let width = num("width");
  let height = num("height");
  const vb = tag.match(/viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)\s*["']/i);
  if ((!width || !height) && vb) {
    width = width || Math.round(Number(vb[1]));
    height = height || Math.round(Number(vb[2]));
  }
  return { width, height };
}

const isUsed = referencedMatchers();
const files = walk(PUBLIC, (p) => !p.includes(`${path.sep}fonts${path.sep}`)).sort();
const manifest = [];

for (const file of files) {
  const rel = "/" + path.relative(PUBLIC, file).split(path.sep).join("/").normalize("NFC");
  const ext = path.extname(rel).slice(1).toLowerCase();
  const type = IMAGE_EXT.includes(ext) ? "image" : AUDIO_EXT.includes(ext) ? "audio" : null;
  if (!type || !isUsed(rel)) continue;

  const rule = CATEGORIES.find((c) => c.test.test(rel));
  let width = null;
  let height = null;
  if (type === "image") {
    if (ext === "svg") ({ width, height } = svgSize(file));
    else {
      const meta = await sharp(file).metadata();
      width = meta.width ?? null;
      height = meta.height ?? null;
    }
  }
  const entry = {
    path: rel,
    folder: path.posix.dirname(rel),
    category: rule ? rule.category : "Otros",
    type,
    ext,
    width,
    height,
    bytes: fs.statSync(file).size,
  };
  if (rule?.note) entry.note = rule.note;
  manifest.push(entry);
}

manifest.sort((a, b) => a.category.localeCompare(b.category, "es") || a.path.localeCompare(b.path, "es"));
fs.writeFileSync(OUT, JSON.stringify(manifest, null, 2) + "\n");
const unused = files.filter((f) => {
  const rel = "/" + path.relative(PUBLIC, f).split(path.sep).join("/").normalize("NFC");
  return !manifest.some((m) => m.path === rel);
}).length;
console.log(`assetsManifest.json: ${manifest.length} assets (${unused} archivos de public/ sin usar o no editables)`);
