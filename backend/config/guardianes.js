// Reglas de desbloqueo de Guardianes. Ver docs/CONTRATO-API.md §10.
//
// Modo (env GUARDIANES_MODO, se lee en cada llamada para poder cambiarlo sin
// reiniciar los tests):
//   - "xecreto" (default del código): el Guardián despierta al escanear su QR, como siempre.
//   - "puntos": el Guardián pide PUNTOS_POR_GUARDIAN puntos (con un mínimo de su
//     propia casa) antes de que su Xecreto se pueda registrar (contrapropuesta).
//   - "curva" (acordado con el cliente): progreso GLOBAL por puntos acumulados; el
//     Guardián N despierta al llegar a CURVA.umbrales[N-1] (orden de CURVA.orden).
//     Con requiereXecreto=true, al llegar al umbral queda "agrietado" y despierta
//     al escanear su Xecreto.
//
// Todo lo de abajo se puede ajustar por env (se lee en cada petición, sin tocar código):
//   GUARDIANES_UMBRALES=5,12,22,35,52,72,96,126,165,210   (o JSON [5,12,...])
//   GUARDIANES_PUNTOS={"Hospedaje":3,"Farming":1}          (o Hospedaje:3,Farming:1; se mezcla con los defaults)
//   GUARDIANES_ORDEN=xecreto1,xecreto2,...,xecreto10        (orden de despertar en la curva)
//   GUARDIANES_REQUIERE_XECRETO=false                      (true|1|si → hay que escanear)
// Un valor inválido se ignora (se usa el default) y se avisa una vez en consola.

const MODOS = ["xecreto", "puntos", "curva"];

// Puntos por categoría (cuando `activities.points` es null). Defaults = curva del cliente:
// 3 mayor valor (Hospedaje), 2 estándar, 1 menor valor (Farming).
// Xecreto y Especial no suman nunca (aunque traigan `points`).
const PUNTOS_POR_CATEGORIA = {
  Hospedaje: 3,
  Xperiencia: 2,
  Restaurante: 2,
  Xelfie: 2,
  Parque: 2, // "Parque/Tour"
  Farming: 1,
  Xecreto: 0,
  Especial: 0,
};
const CATEGORIAS = Object.keys(PUNTOS_POR_CATEGORIA);
const CATEGORIAS_SIN_PUNTOS = new Set(["Xecreto", "Especial"]);

// Alias aceptados al cargar datos → categoría canónica.
const ALIAS_CATEGORIA = {
  tour: "Parque",
  "parque/tour": "Parque",
  restaurant: "Restaurante",
  gastro: "Restaurante",
  evento: "Especial",
  "evento especial": "Especial",
  "eventos especiales": "Especial",
  // Nombres del documento del cliente (curva).
  "xp restaurantes": "Restaurante",
  "xp farming": "Farming",
  "xelfies xp": "Xelfie",
  "xelfies-flores": "Xelfie",
  "xelfies flores": "Xelfie",
  "hospedaje en casas": "Hospedaje",
  xperiencias: "Xperiencia",
  xecretos: "Xecreto",
};

// Categoría por defecto según el tipo de actividad (si `category` es null).
const CATEGORIA_POR_TIPO = {
  Xperiencia: "Xperiencia",
  Event: "Restaurante", // checklist gastronómico
  Xelfie: "Xelfie",
  Xecreto: "Xecreto",
};

const PUNTOS_POR_GUARDIAN = 10;
const MIN_PROPIOS = 4;
const MAX_POR_CATEGORIA = 4;

// Orden de los Guardianes (desempate) y su nombre. La casa sale del houseId
// de la actividad Xecreto con ese nombre.
const GUARDIANES = [
  { key: "xecreto1", nombre: "Mono" },
  { key: "xecreto2", nombre: "Rana" },
  { key: "xecreto3", nombre: "Jaguar" },
  { key: "xecreto4", nombre: "Guacamaya" },
  { key: "xecreto5", nombre: "Serpiente" },
  { key: "xecreto6", nombre: "Venado" },
  { key: "xecreto7", nombre: "Búho" },
  { key: "xecreto8", nombre: "Mariposa" },
  { key: "xecreto9", nombre: "Flamenco" },
  { key: "xecreto10", nombre: "Coatí" },
];

// Curva del cliente (modo "curva"). Umbrales ACUMULADOS para despertar a los
// Guardianes 1→10 según `orden`.
const CURVA = {
  umbrales: [5, 12, 22, 35, 52, 72, 96, 126, 165, 210],
  orden: GUARDIANES.map((g) => g.key),
  requiereXecreto: false,
};

function modo() {
  const m = String(process.env.GUARDIANES_MODO || "xecreto").trim().toLowerCase();
  return MODOS.includes(m) ? m : "xecreto";
}

const avisados = new Set();
function avisar(variable, valor, motivo) {
  const k = `${variable}=${valor}`;
  if (avisados.has(k)) return;
  avisados.add(k);
  console.warn(`[guardianes] ${variable} inválido (${motivo}); se usa el default.`);
}

const lista = (raw) => {
  const s = String(raw).trim();
  if (s.startsWith("[")) return JSON.parse(s);
  return s.split(",").map((x) => x.trim()).filter(Boolean);
};

/** Umbrales acumulados de la curva: 10 enteros > 0 estrictamente crecientes. */
function umbrales() {
  const raw = process.env.GUARDIANES_UMBRALES;
  if (!raw || !String(raw).trim()) return [...CURVA.umbrales];
  try {
    const arr = lista(raw).map(Number);
    if (arr.length !== GUARDIANES.length) throw new Error(`deben ser ${GUARDIANES.length} valores`);
    arr.forEach((n, i) => {
      if (!Number.isInteger(n) || n <= 0) throw new Error("enteros mayores a 0");
      if (i > 0 && n <= arr[i - 1]) throw new Error("deben ir creciendo");
    });
    return arr;
  } catch (e) {
    avisar("GUARDIANES_UMBRALES", raw, e.message);
    return [...CURVA.umbrales];
  }
}

/** Puntos por categoría efectivos (defaults + GUARDIANES_PUNTOS). Xecreto/Especial = 0 siempre. */
function puntosPorCategoria() {
  const out = { ...PUNTOS_POR_CATEGORIA };
  const raw = process.env.GUARDIANES_PUNTOS;
  if (raw && String(raw).trim()) {
    try {
      const s = String(raw).trim();
      const pares = s.startsWith("{")
        ? Object.entries(JSON.parse(s))
        : s.split(",").map((x) => x.split(":").map((y) => y.trim()));
      const parcial = {};
      for (const [k, v] of pares) {
        const cat = normalizarCategoria(k);
        const n = Number(v);
        if (!cat) throw new Error(`categoría desconocida "${k}"`);
        if (!Number.isInteger(n) || n < 0 || n > 10) throw new Error(`puntos de ${cat} deben ser 0–10`);
        parcial[cat] = n;
      }
      Object.assign(out, parcial);
    } catch (e) {
      avisar("GUARDIANES_PUNTOS", raw, e.message);
    }
  }
  for (const c of CATEGORIAS_SIN_PUNTOS) out[c] = 0;
  return out;
}

/** Guardianes en el orden de la curva (GUARDIANES_ORDEN debe ser una permutación de las keys). */
function ordenCurva() {
  const porKey = new Map(GUARDIANES.map((g) => [g.key, g]));
  const raw = process.env.GUARDIANES_ORDEN;
  let orden = CURVA.orden;
  if (raw && String(raw).trim()) {
    try {
      const arr = lista(raw).map((k) => String(k).trim().toLowerCase());
      if (arr.length !== GUARDIANES.length || new Set(arr).size !== arr.length || !arr.every((k) => porKey.has(k))) {
        throw new Error("debe listar xecreto1..xecreto10 una vez cada uno");
      }
      orden = arr;
    } catch (e) {
      avisar("GUARDIANES_ORDEN", raw, e.message);
    }
  }
  return orden.map((k) => porKey.get(k));
}

function requiereXecreto() {
  const raw = process.env.GUARDIANES_REQUIERE_XECRETO;
  if (raw === undefined || String(raw).trim() === "") return CURVA.requiereXecreto;
  return ["true", "1", "si", "sí", "yes"].includes(String(raw).trim().toLowerCase());
}

function normalizarCategoria(value) {
  if (value === undefined || value === null || value === "") return null;
  const s = String(value).trim();
  const canon = CATEGORIAS.find((c) => c.toLowerCase() === s.toLowerCase());
  return canon || ALIAS_CATEGORIA[s.toLowerCase()] || null;
}

/** Categoría efectiva de una actividad: la guardada o la deducida del tipo. */
function categoriaDe(activity) {
  if (!activity) return null;
  return normalizarCategoria(activity.category) || CATEGORIA_POR_TIPO[activity.type] || null;
}

/** Puntos efectivos: los guardados o los de su categoría. Xecreto/Especial = 0. */
function puntosDe(activity) {
  const cat = categoriaDe(activity);
  if (!cat || CATEGORIAS_SIN_PUNTOS.has(cat)) return 0;
  const p = activity.points;
  if (p !== undefined && p !== null && Number.isFinite(Number(p))) return Math.max(0, Math.trunc(Number(p)));
  return puntosPorCategoria()[cat] || 0;
}

module.exports = {
  MODOS,
  PUNTOS_POR_CATEGORIA,
  CATEGORIAS,
  CATEGORIAS_SIN_PUNTOS,
  CATEGORIA_POR_TIPO,
  PUNTOS_POR_GUARDIAN,
  MIN_PROPIOS,
  MAX_POR_CATEGORIA,
  GUARDIANES,
  CURVA,
  modo,
  umbrales,
  puntosPorCategoria,
  ordenCurva,
  requiereXecreto,
  normalizarCategoria,
  categoriaDe,
  puntosDe,
};
