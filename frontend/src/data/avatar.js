// Las caras vienen alineadas en sus imágenes (pañoleta en x=375, y=602 del lienzo 750×900),
// así que no llevan ajuste por cara. Si se agrega una cara nueva, alinéala igual en la imagen.
export const FACE_OFFSETS = {};

export function getFaceStyle(faceIdx, isChild) {
  const offset = FACE_OFFSETS[faceIdx + 1] || { x: 0, y: 0 };

  let baseTranslateX = 0;
  let baseTranslateY = 0;
  let baseScale = 1;

  if (isChild) {
    baseTranslateY = -5;
    baseScale = 0.5;
  } else {
    baseTranslateX = 5;
    baseTranslateY = -20;
    baseScale = 0.7;
  }

  const transform = `translate(${baseTranslateX}%, ${baseTranslateY}%) scale(${baseScale}) translate(${offset.x}%, ${offset.y}%)`;

  return {
    transform,
    transformOrigin: "center center",
  };
}

// ── Avatar por partes ─────────────────────────────────────────────────────────
// avatar = {bodyOptions, faceOptions, partes?: {piel, rasgos, cabello, accesorios, sombrero, expresion?}}
// Cada parte es el número de cara (1..23) de donde sale la capa de public/avatares/capas/cara-N/.
// Sin `partes` (avatares viejos) todo sale de faceOptions y se pinta la cara completa de siempre.
// Mismo contrato que backend/validation/avatar.validation.js.

export const NUM_CARAS = 23;
export const NUM_EXPRESIONES = 14;
export const CARAS_CON_ACCESORIOS = [4, 20];

export const LIENZO = { w: 750, h: 900 };
export const VIEWBOX_COMPLETO = `0 0 ${LIENZO.w} ${LIENZO.h}`;

// Las 23 caras vienen en dos tamaños de cabeza. Al mezclar partes de familias distintas,
// la capa ajena se escala/mueve para encajar en la cabeza de la piel (medido con IoU de siluetas).
const FAMILIA_A = new Set([1, 2, 3, 4, 5, 6, 16, 18, 19, 20, 23]); // cabeza grande
const familia = (n) => (FAMILIA_A.has(n) ? "A" : "B");
// A → B (B → A es la inversa). s = escala alrededor del centro del lienzo; tx, ty en px del lienzo.
const AJUSTE_CABEZA = { s: 0.927, tx: -1, ty: 18 }; // cabello, accesorios, sombrero, expresiones
const AJUSTE_RASGOS = { s: 0.98, tx: 0, ty: 12 };

function ajuste(origen, destino, base) {
  if (origen === destino) return null;
  if (origen === "A") return base;
  return { s: 1 / base.s, tx: -base.tx / base.s, ty: -base.ty / base.s };
}

function aplicar(rect, aj) {
  if (!aj) return rect;
  const cx = LIENZO.w / 2;
  const cy = LIENZO.h / 2;
  return {
    x: cx + aj.s * (rect.x - cx) + aj.tx,
    y: cy + aj.s * (rect.y - cy) + aj.ty,
    w: rect.w * aj.s,
    h: rect.h * aj.s,
  };
}

const RECT_LIENZO = { x: 0, y: 0, w: LIENZO.w, h: LIENZO.h };
// Las expresiones vienen en 750×750 con otra escala: se colocan sobre la zona de rasgos de la familia A.
const K_EXPR = 0.77;
const RECT_EXPRESION = { x: 375 - 379 * K_EXPR, y: 452 - 267 * K_EXPR, w: 750 * K_EXPR, h: 750 * K_EXPR };

export const capaSrc = (n, capa) => `/avatares/capas/cara-${n}/${capa}.webp?v=2`; // v=2: bases con cabeza completa
export const expresionSrc = (n) => `/avatares/expresiones/expresion-${n}.webp`;
export const caraCompletaSrc = (n) => `/avatares/cara-${n}.webp?v=2`;

const esCara = (v) => Number.isInteger(v) && v >= 1 && v <= NUM_CARAS;

/** Número de cara (1..23) de un avatar viejo. */
export function caraBase(avatar) {
  const f = avatar?.faceOptions;
  return Number.isInteger(f) && f >= 0 && f < NUM_CARAS ? f + 1 : 1;
}

/** Partes por defecto de la cara N: encimadas dan exactamente cara-N.webp. */
export function partesDeCara(n) {
  return { piel: n, rasgos: n, cabello: n, accesorios: CARAS_CON_ACCESORIOS.includes(n) ? n : null, sombrero: true, expresion: null };
}

/** Partes efectivas (siempre completas y válidas) de cualquier avatar, viejo o nuevo. */
export function resolverPartes(avatar) {
  const n = caraBase(avatar);
  const def = partesDeCara(n);
  const p = avatar?.partes;
  if (!p || typeof p !== "object") return def;
  const sombrero = typeof p.sombrero === "boolean" || esCara(p.sombrero) ? p.sombrero : true;
  return {
    piel: esCara(p.piel) ? p.piel : def.piel,
    rasgos: esCara(p.rasgos) ? p.rasgos : def.rasgos,
    cabello: esCara(p.cabello) ? p.cabello : def.cabello,
    accesorios: CARAS_CON_ACCESORIOS.includes(p.accesorios) ? p.accesorios : null,
    sombrero,
    expresion: Number.isInteger(p.expresion) && p.expresion >= 1 && p.expresion <= NUM_EXPRESIONES ? p.expresion : null,
  };
}

/** Número de cara del sombrero (el sombrero de cada cara viene recortado para su cabello) o null. */
export function sombreroDe(partes) {
  if (partes.sombrero === false) return null;
  return partes.sombrero === true ? partes.cabello : partes.sombrero;
}

/** true si las partes equivalen a una cara completa original (se pinta cara-N.webp tal cual). */
export function esCaraOriginal(partes) {
  const def = partesDeCara(partes.piel);
  return (
    partes.rasgos === def.piel &&
    partes.cabello === def.piel &&
    partes.accesorios === def.accesorios &&
    sombreroDe(partes) === def.piel &&
    !partes.expresion
  );
}

/**
 * Capas a encimar, en orden: cara-base → rasgos/expresión → cabello → accesorios → pañoleta → sombrero.
 * Cada una con su rectángulo en coordenadas del lienzo 750×900.
 * `solo`: lista opcional de claves a incluir (para miniaturas).
 */
export function capasAvatar(partes, solo = null) {
  const fam = familia(partes.piel);
  const capas = [];
  const add = (key, src, rect) => {
    if (!solo || solo.includes(key)) capas.push({ key, src, ...rect });
  };
  add("piel", capaSrc(partes.piel, "cara-base"), RECT_LIENZO);
  if (partes.expresion) {
    add("rasgos", expresionSrc(partes.expresion), aplicar(RECT_EXPRESION, ajuste("A", fam, AJUSTE_CABEZA)));
  } else {
    add("rasgos", capaSrc(partes.rasgos, "rasgos"), aplicar(RECT_LIENZO, ajuste(familia(partes.rasgos), fam, AJUSTE_RASGOS)));
  }
  add("cabello", capaSrc(partes.cabello, "cabello"), aplicar(RECT_LIENZO, ajuste(familia(partes.cabello), fam, AJUSTE_CABEZA)));
  if (partes.accesorios) {
    add("accesorios", capaSrc(partes.accesorios, "accesorios"), aplicar(RECT_LIENZO, ajuste(familia(partes.accesorios), fam, AJUSTE_CABEZA)));
  }
  add("panoleta", capaSrc(partes.piel, "panoleta"), RECT_LIENZO);
  const s = sombreroDe(partes);
  if (s) add("sombrero", capaSrc(s, "sombrero"), aplicar(RECT_LIENZO, ajuste(familia(s), fam, AJUSTE_CABEZA)));
  return capas;
}

/** Avatar listo para guardar: faceOptions sigue a la piel (los clientes viejos ven esa cara completa). */
export function avatarConPartes(bodyOptions, partes) {
  const limpio = { ...partes };
  if (!limpio.expresion) delete limpio.expresion;
  return { bodyOptions, faceOptions: partes.piel - 1, partes: limpio };
}

const azar = (n) => 1 + Math.floor(Math.random() * n);

/** Partes al azar (sin expresiones ni accesorios raros: 1 de cada 4 lleva moños). */
export function partesAleatorias() {
  return {
    piel: azar(NUM_CARAS),
    rasgos: azar(NUM_CARAS),
    cabello: azar(NUM_CARAS),
    accesorios: Math.random() < 0.25 ? CARAS_CON_ACCESORIOS[azar(CARAS_CON_ACCESORIOS.length) - 1] : null,
    sombrero: Math.random() < 0.7,
    expresion: null,
  };
}
