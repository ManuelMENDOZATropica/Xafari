// Reglas de desbloqueo de Guardianes. Ver docs/CONTRATO-API.md §10.
//
// Modo (env GUARDIANES_MODO, se lee en cada llamada para poder cambiarlo sin
// reiniciar los tests):
//   - "xecreto" (default): el Guardián despierta al escanear su QR, como siempre.
//   - "puntos": el Guardián pide PUNTOS_POR_GUARDIAN puntos (con un mínimo de su
//     propia casa) antes de que su Xecreto se pueda registrar.

const MODOS = ["xecreto", "puntos"];

// Puntos por categoría (cuando `activities.points` es null).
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

function modo() {
  const m = String(process.env.GUARDIANES_MODO || "xecreto").trim().toLowerCase();
  return MODOS.includes(m) ? m : "xecreto";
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
  return PUNTOS_POR_CATEGORIA[cat] || 0;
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
  modo,
  normalizarCategoria,
  categoriaDe,
  puntosDe,
};
