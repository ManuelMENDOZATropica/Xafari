// Textos de los Guardianes a partir de los DATOS del servidor (GET /user/guardianes
// y el 409 guardian_dormido). Nunca se muestran tablas ni totales de puntos.
import { GUARDIANES } from "@/data/guardianes";
import { asset } from "@/lib/assets";

/** "Casa Fuego" / "House Fuego" según idioma; respaldo: nombre que mande el servidor. */
export function nombreCasa(t, { elemento, casa } = {}) {
  if (elemento) return t("registerFlow.casaLabel", { name: elemento });
  return casa || t("guardianDormido.suCasa");
}

/** Ruta de la imagen completa del Guardián (public/guardianes/*.webp), sin resolver. */
export function rutaImagenGuardian(key) {
  const g = GUARDIANES[key];
  return g ? g.img.replace("/arbol/guardianes/", "/guardianes/") : null;
}

/** URL a pintar de la imagen completa del Guardián (con el reemplazo de /admin si existe). */
export function imagenGuardian(key) {
  const path = rutaImagenGuardian(key);
  return path ? asset(path) : null;
}

/**
 * Línea corta del Trophy Board para un Guardián.
 * @param {object} [estado]  Respuesta completa de GET /user/guardianes (para el modo curva).
 */
export function textoSugerencia(t, g, estado = null) {
  if (!g || g.estado === "despierto") return t("guardianesBoard.yaDespierto");
  if (estado?.modo === "curva") {
    if (g.estado === "agrietado") return t("guardianesBoard.pistaXecreto");
    // Sin tablas: solo se marca cuál es el siguiente en despertar.
    const siguiente = estado.guardianes?.find((x) => x.estado === "petrificado");
    return t(siguiente?.key === g.key ? "guardianesBoard.siguiente" : "guardianesBoard.sigueExplorando");
  }
  const s = g.sugerencia;
  if (!s || s.tipo === "xecreto") return t("guardianesBoard.pistaXecreto");
  if (s.tipo === "casa") {
    return t("guardianesBoard.faltanCasa", { count: s.puntos ?? g.faltanPropios ?? 0, casa: nombreCasa(t, s) });
  }
  return t("guardianesBoard.faltanPuntos", { count: s.puntos ?? g.faltan ?? 0 });
}

/**
 * Mensaje del 409 guardian_dormido.
 * @param {{faltan:number, faltanPropios:number}} info  Body del 409.
 * @param {object} [guardian]  Fila de GET /user/guardianes (para la casa), si se tiene.
 */
export function textoDormido(t, info = {}, guardian = null) {
  const faltan = Number(info.faltan) || 0;
  const propios = Number(info.faltanPropios) || 0;
  const casa = nombreCasa(t, guardian || {});
  let body;
  if (propios > 0 && faltan > propios) body = t("guardianDormido.mixto", { faltan, propios, casa });
  else if (propios > 0) body = t("guardianDormido.casa", { count: propios, casa });
  else body = t("guardianDormido.puntos", { count: faltan });
  return `${body} ${t("guardianDormido.hint")}`;
}

/**
 * Encabezado del Trophy Board. Modo curva (presentación del cliente):
 * "8 de 10 Guardianes encontrados" + "39 puntos para despertar al siguiente Guardián".
 * @returns {{titulo:string, detalle:string|null}}
 */
export function textoProgreso(t, estado) {
  if (!estado) return { titulo: "", detalle: null };
  const { despiertos, total } = estado;
  if (estado.modo !== "curva") {
    return { titulo: t("guardianesBoard.despiertos", { count: despiertos, total }), detalle: null };
  }
  const titulo = t("guardianesBoard.encontrados", { count: despiertos, total });
  if (estado.siguienteUmbral === null || estado.siguienteUmbral === undefined) {
    return { titulo, detalle: despiertos >= total ? t("guardianesBoard.todosDespiertos") : null };
  }
  return { titulo, detalle: t("guardianesBoard.faltanSiguiente", { count: estado.faltanParaSiguiente ?? 0 }) };
}
