// Estado de los 10 Guardianes de un usuario. Reglas en config/guardianes.js y
// docs/CONTRATO-API.md §10.
const { Op } = require("sequelize");
const cfg = require("../config/guardianes");
const { Activity, House, User, UserActivity } = require("../models");

const quitarAcentos = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const claveCasa = (s) => quitarAcentos(s).trim().toLowerCase().replace(/^(casa|house)\s+/, "");

/** houseId de `user.casa` ("viento", "Casa Viento", "Casa viento"...) o null. */
function casaDelUsuario(casa, houses) {
  const k = claveCasa(casa);
  if (!k) return null;
  const h = houses.find((x) => claveCasa(x.element) === k || claveCasa(x.name) === k);
  return h ? h.id : null;
}

const sumar = (obj, k, n) => {
  obj[k] = (obj[k] || 0) + n;
};

/**
 * Reparte los puntos ganados entre los Guardianes (función pura, determinista).
 *
 * @param {object}   p
 * @param {Array<{key, houseId}>} p.guardianes  En orden de desempate (xecreto1..10).
 * @param {Array<{houseId, category, points}>} p.ganados  Puntos del usuario (incluye Hospedaje).
 * @param {Object<string, Object<string, number>>} p.disponibles  Puntos que ofrece cada casa
 *        por categoría (catálogo activo + Hospedaje del usuario). Sirve para el mínimo efectivo.
 * @param {object}   [p.reglas]  {meta, minPropios, maxPorCategoria, categorias}
 * @returns {Array<{key, houseId, puntos, propios, ajenos, minimoPropios, faltan, faltanPropios, porCategoria}>}
 *
 * 1. Mínimo propio efectivo = min(minPropios, puntos propios que la casa puede dar
 *    respetando el tope por categoría).
 * 2. Propios: cada casa llena a su Guardián (tope por categoría y meta). Lo que sobra
 *    y lo de casas sin Guardián va a la bolsa (conserva su categoría).
 * 3. Bolsa: punto por punto, al Guardián con menos faltantes que aún acepte puntos
 *    ajenos (≤ meta − mínimo) de alguna categoría disponible; empate → orden de la lista.
 *    De la bolsa se toma la categoría con más puntos restantes (empate → orden de categorías).
 */
function asignarPuntos({ guardianes, ganados, disponibles = {}, reglas = {} }) {
  const meta = reglas.meta ?? cfg.PUNTOS_POR_GUARDIAN;
  const minPropios = reglas.minPropios ?? cfg.MIN_PROPIOS;
  const tope = reglas.maxPorCategoria ?? cfg.MAX_POR_CATEGORIA;
  const ordenCat = reglas.categorias || cfg.CATEGORIAS;
  const idxCat = (c) => {
    const i = ordenCat.indexOf(c);
    return i === -1 ? ordenCat.length : i;
  };

  const G = guardianes.map((g, idx) => {
    const disp = disponibles[g.houseId] || {};
    const alcanzable = Object.values(disp).reduce((s, n) => s + Math.min(tope, n), 0);
    return {
      key: g.key,
      houseId: g.houseId || null,
      idx,
      propios: 0,
      ajenos: 0,
      porCategoria: {},
      minimoPropios: Math.min(minPropios, alcanzable, meta),
    };
  });
  const porCasa = new Map(G.filter((g) => g.houseId).map((g) => [g.houseId, g]));

  // Agrupa lo ganado por casa y categoría.
  const ganadoPorCasa = {};
  for (const it of ganados) {
    const n = Math.max(0, Math.trunc(Number(it.points) || 0));
    if (!n || !it.category) continue;
    const casa = it.houseId || "__sin_casa__";
    ganadoPorCasa[casa] = ganadoPorCasa[casa] || {};
    sumar(ganadoPorCasa[casa], it.category, n);
  }

  // 2. Propios
  const bolsa = {};
  for (const [houseId, cats] of Object.entries(ganadoPorCasa)) {
    const g = porCasa.get(houseId);
    for (const cat of Object.keys(cats).sort((a, b) => idxCat(a) - idxCat(b) || a.localeCompare(b))) {
      let n = cats[cat];
      if (g) {
        const total = g.propios + g.ajenos;
        const toma = Math.max(0, Math.min(n, tope - (g.porCategoria[cat] || 0), meta - total));
        g.propios += toma;
        sumar(g.porCategoria, cat, toma);
        n -= toma;
      }
      if (n > 0) sumar(bolsa, cat, n);
    }
  }

  // 3. Bolsa
  const catsUtiles = (g) =>
    Object.keys(bolsa).filter((c) => bolsa[c] > 0 && (g.porCategoria[c] || 0) < tope);
  for (;;) {
    const candidatos = G.filter(
      (g) => g.propios + g.ajenos < meta && g.ajenos < meta - g.minimoPropios && catsUtiles(g).length
    );
    if (!candidatos.length) break;
    candidatos.sort((a, b) => b.propios + b.ajenos - (a.propios + a.ajenos) || a.idx - b.idx);
    const g = candidatos[0];
    const cat = catsUtiles(g).sort((a, b) => bolsa[b] - bolsa[a] || idxCat(a) - idxCat(b) || a.localeCompare(b))[0];
    bolsa[cat] -= 1;
    g.ajenos += 1;
    sumar(g.porCategoria, cat, 1);
  }

  return G.map((g) => {
    const puntos = g.propios + g.ajenos;
    return {
      key: g.key,
      houseId: g.houseId,
      puntos,
      propios: g.propios,
      ajenos: g.ajenos,
      minimoPropios: g.minimoPropios,
      faltan: Math.max(0, meta - puntos),
      faltanPropios: Math.max(0, g.minimoPropios - g.propios),
      porCategoria: g.porCategoria,
    };
  });
}

/**
 * Curva del cliente (función pura): progreso GLOBAL por puntos acumulados.
 *
 * @param {object} p
 * @param {number} p.puntos  Puntos acumulados del usuario.
 * @param {Array<{key, nombre}>} p.guardianes  En orden de despertar.
 * @param {number[]} p.umbrales  Umbrales acumulados (mismo largo que guardianes).
 * @param {Set<string>} [p.escaneados]  Keys de Guardianes cuyo Xecreto ya registró.
 * @param {boolean} [p.requiereXecreto]  true → al llegar al umbral queda agrietado hasta escanear.
 *
 * Estados: sin requiereXecreto → despierto si puntos ≥ umbral, si no petrificado (el
 * Xecreto no cuenta). Con requiereXecreto → despierto si lo escaneó (también los
 * escaneados antes de cambiar de modo), agrietado si llegó al umbral, petrificado si no.
 */
function estadoCurva({ puntos, guardianes, umbrales, escaneados = new Set(), requiereXecreto = false }) {
  const total = Math.max(0, Math.trunc(Number(puntos) || 0));
  const lista = guardianes.map((g, i) => {
    const umbral = umbrales[i];
    const alcanzado = total >= umbral;
    let estado;
    if (!requiereXecreto) estado = alcanzado ? "despierto" : "petrificado";
    else if (escaneados.has(g.key)) estado = "despierto";
    else estado = alcanzado ? "agrietado" : "petrificado";
    return { key: g.key, nombre: g.nombre, estado, umbral };
  });
  const siguienteUmbral = umbrales.find((u) => u > total) ?? null;
  return {
    modo: "curva",
    despiertos: lista.filter((g) => g.estado === "despierto").length,
    total: lista.length,
    puntos: total,
    siguienteUmbral,
    faltanParaSiguiente: siguienteUmbral === null ? 0 : siguienteUmbral - total,
    requiereXecreto: Boolean(requiereXecreto),
    guardianes: lista,
  };
}

/** Puntos acumulados (curva): actividades completadas + Hospedaje de su casa. */
async function puntosDeUsuario(user, houses, hechosIds, transaction) {
  let puntos = 0;
  if (hechosIds.size) {
    const hechas = await Activity.findAll({
      where: { id: [...hechosIds] },
      attributes: ["id", "type", "category", "points"],
      transaction,
    });
    for (const a of hechas) puntos += cfg.puntosDe(a);
  }
  if (user && casaDelUsuario(user.casa, houses)) puntos += cfg.puntosPorCategoria().Hospedaje || 0;
  return puntos;
}

async function estadoCurvaDeUsuario(userId, { transaction } = {}) {
  const orden = cfg.ordenCurva();
  const [user, houses, xecretos, hechos] = await Promise.all([
    User.findByPk(userId, { attributes: ["id", "casa"], transaction }),
    House.findAll({ attributes: ["id", "name", "element"], transaction }),
    Activity.findAll({ where: { type: "Xecreto", name: orden.map((g) => g.key) }, attributes: ["id", "name", "houseId"], transaction }),
    UserActivity.findAll({ where: { userId, completedAt: { [Op.ne]: null } }, attributes: ["activityId"], transaction }),
  ]);
  const hechosIds = new Set(hechos.map((h) => h.activityId));
  const casaPorId = new Map(houses.map((h) => [h.id, h]));
  const xecretoPorKey = new Map(xecretos.map((x) => [x.name, x]));
  const escaneados = new Set(orden.filter((g) => xecretoPorKey.has(g.key) && hechosIds.has(xecretoPorKey.get(g.key).id)).map((g) => g.key));

  const res = estadoCurva({
    puntos: await puntosDeUsuario(user, houses, hechosIds, transaction),
    guardianes: orden,
    umbrales: cfg.umbrales(),
    escaneados,
    requiereXecreto: cfg.requiereXecreto(),
  });
  // Datos de presentación (casa del Guardián) para el Trophy Board; sin tablas de puntos.
  res.guardianes = res.guardianes.map((g) => {
    const act = xecretoPorKey.get(g.key);
    const house = act && act.houseId ? casaPorId.get(act.houseId) : null;
    return { ...g, casa: house ? house.name : null, elemento: house ? house.element : null, activityId: act ? act.id : null };
  });
  return res;
}

/**
 * Estado de los Guardianes del usuario.
 * @returns {{modo, despiertos, total, guardianes:[...]}}
 */
async function estadoDeUsuario(userId, { transaction, modo = cfg.modo() } = {}) {
  if (modo === "curva") return estadoCurvaDeUsuario(userId, { transaction });
  const keys = cfg.GUARDIANES.map((g) => g.key);
  const [user, houses, xecretos, hechos] = await Promise.all([
    User.findByPk(userId, { attributes: ["id", "casa"], transaction }),
    House.findAll({ attributes: ["id", "name", "element"], transaction }),
    Activity.findAll({ where: { type: "Xecreto", name: keys }, attributes: ["id", "name", "houseId"], transaction }),
    UserActivity.findAll({
      where: { userId, completedAt: { [Op.ne]: null } },
      attributes: ["activityId"],
      transaction,
    }),
  ]);
  const casaPorId = new Map(houses.map((h) => [h.id, h]));
  const xecretoPorKey = new Map(xecretos.map((x) => [x.name, x]));
  const hechosIds = new Set(hechos.map((h) => h.activityId));

  const guardianes = cfg.GUARDIANES.map((g) => {
    const act = xecretoPorKey.get(g.key);
    return { key: g.key, nombre: g.nombre, houseId: act ? act.houseId : null, activityId: act ? act.id : null };
  });

  let reparto = null;
  if (modo === "puntos") {
    const catalogo = await Activity.findAll({
      attributes: ["id", "type", "houseId", "category", "points", "isActive"],
      transaction,
    });
    const disponibles = {};
    const ganados = [];
    for (const a of catalogo) {
      const points = cfg.puntosDe(a);
      if (!points) continue;
      const category = cfg.categoriaDe(a);
      if (a.isActive !== false && a.houseId) {
        disponibles[a.houseId] = disponibles[a.houseId] || {};
        sumar(disponibles[a.houseId], category, points);
      }
      if (hechosIds.has(a.id)) ganados.push({ houseId: a.houseId, category, points });
    }
    // Hospedaje: puntos propios para la casa del huésped, sin actividad que marcar.
    const casaUsuario = user ? casaDelUsuario(user.casa, houses) : null;
    const hospedaje = cfg.puntosPorCategoria().Hospedaje || 0;
    if (casaUsuario && hospedaje) {
      ganados.push({ houseId: casaUsuario, category: "Hospedaje", points: hospedaje });
      disponibles[casaUsuario] = disponibles[casaUsuario] || {};
      sumar(disponibles[casaUsuario], "Hospedaje", hospedaje);
    }
    reparto = new Map(asignarPuntos({ guardianes, ganados, disponibles }).map((r) => [r.key, r]));
  }

  const lista = guardianes.map((g) => {
    const house = g.houseId ? casaPorId.get(g.houseId) : null;
    const despierto = Boolean(g.activityId && hechosIds.has(g.activityId));
    const base = {
      key: g.key,
      nombre: g.nombre,
      casa: house ? house.name : null,
      elemento: house ? house.element : null,
      activityId: g.activityId,
    };
    if (!reparto) {
      return {
        ...base,
        estado: despierto ? "despierto" : "petrificado",
        puntos: null,
        propios: null,
        minimoPropios: null,
        faltan: null,
        faltanPropios: null,
        sugerencia: despierto ? null : { tipo: "xecreto" },
      };
    }
    const r = reparto.get(g.key);
    const completo = r.faltan === 0 && r.faltanPropios === 0;
    const estado = despierto ? "despierto" : completo ? "agrietado" : "petrificado";
    let sugerencia = null;
    if (estado === "agrietado") sugerencia = { tipo: "xecreto" };
    else if (estado === "petrificado") {
      sugerencia =
        r.faltanPropios > 0
          ? { tipo: "casa", casa: base.casa, elemento: base.elemento, puntos: r.faltanPropios }
          : { tipo: "puntos", puntos: r.faltan };
    }
    return {
      ...base,
      estado,
      puntos: r.puntos,
      propios: r.propios,
      minimoPropios: r.minimoPropios,
      faltan: r.faltan,
      faltanPropios: r.faltanPropios,
      sugerencia,
    };
  });

  return {
    modo,
    despiertos: lista.filter((g) => g.estado === "despierto").length,
    total: lista.length,
    guardianes: lista,
  };
}

module.exports = { asignarPuntos, estadoCurva, estadoDeUsuario, casaDelUsuario };
