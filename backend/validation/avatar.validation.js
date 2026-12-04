// Forma del avatar que se guarda en User.avatar (JSON en TEXT).
//
//   { bodyOptions: 0|1, faceOptions: 0..22,
//     partes?: { piel, rasgos, cabello: 1..23, accesorios: null|4|20,
//                sombrero: boolean|1..23, expresion?: null|1..14 } }
//
// Cada parte es el número de cara (1..23) de donde sale esa capa
// (frontend/public/avatares/capas/cara-N/). Sin `partes`, el front la deriva de faceOptions.
// Solo se guardan estas claves (lo demás se descarta); un valor fuera de rango → 400.

const NUM_CARAS = 23;
const NUM_EXPRESIONES = 14;
const CARAS_CON_ACCESORIOS = [4, 20];

const isInt = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

function fail(msg) {
  throw new Error(msg);
}

/** Devuelve el avatar normalizado (solo claves conocidas) o lanza Error con el motivo. */
function normalizeAvatar(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) fail("Avatar must be an object");
  const out = {};

  if (value.bodyOptions !== undefined && value.bodyOptions !== null) {
    if (!isInt(value.bodyOptions, 0, 1)) fail("avatar.bodyOptions must be 0 or 1");
    out.bodyOptions = value.bodyOptions;
  }
  if (value.faceOptions !== undefined && value.faceOptions !== null) {
    if (!isInt(value.faceOptions, 0, NUM_CARAS - 1)) fail(`avatar.faceOptions must be an integer 0..${NUM_CARAS - 1}`);
    out.faceOptions = value.faceOptions;
  }

  const p = value.partes;
  if (p !== undefined && p !== null) {
    if (typeof p !== "object" || Array.isArray(p)) fail("avatar.partes must be an object");
    const partes = {};
    for (const key of ["piel", "rasgos", "cabello"]) {
      if (!isInt(p[key], 1, NUM_CARAS)) fail(`avatar.partes.${key} must be an integer 1..${NUM_CARAS}`);
      partes[key] = p[key];
    }

    if (p.accesorios === undefined || p.accesorios === null) partes.accesorios = null;
    else if (CARAS_CON_ACCESORIOS.includes(p.accesorios)) partes.accesorios = p.accesorios;
    else fail(`avatar.partes.accesorios must be null or one of ${CARAS_CON_ACCESORIOS.join(", ")}`);

    if (p.sombrero === undefined) partes.sombrero = true;
    else if (typeof p.sombrero === "boolean" || isInt(p.sombrero, 1, NUM_CARAS)) partes.sombrero = p.sombrero;
    else fail(`avatar.partes.sombrero must be a boolean or an integer 1..${NUM_CARAS}`);

    if (p.expresion !== undefined && p.expresion !== null) {
      if (!isInt(p.expresion, 1, NUM_EXPRESIONES)) fail(`avatar.partes.expresion must be null or an integer 1..${NUM_EXPRESIONES}`);
      partes.expresion = p.expresion;
    }
    out.partes = partes;
  }
  return out;
}

module.exports = { normalizeAvatar, NUM_CARAS, NUM_EXPRESIONES, CARAS_CON_ACCESORIOS };
