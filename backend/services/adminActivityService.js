// Catálogo de actividades visto desde el panel: un solo recurso por actividad
// (Activity + su subtipo), con las respuestas que el público nunca ve.
const { Activity, Xperiencia, Xecreto, Xelfie, Event, Clue, House } = require("../models");
const audit = require("./auditService");
const { categoriaDe, puntosDe } = require("../config/guardianes");
const { ResourceNotFoundError } = require("../utils/errors");

const SERVICES = {
  Xperiencia: require("./xperienciaService"),
  Xecreto: require("./xecretoService"),
  Xelfie: require("./xelfieService"),
  Event: require("./eventService"),
};
// Alias de Activity.hasOne(...) (Sequelize singulariza "xperiencia" como "xperiencium").
const SUB = { Xperiencia: "xperiencium", Xecreto: "xecreto", Xelfie: "xelfie", Event: "event" };

const BASE_FIELDS = ["name", "description", "location", "isActive", "minAge", "maxAge", "houseId", "category", "points"];
const TYPE_FIELDS = {
  Xperiencia: ["isValidable", "correctAnswer"],
  Xecreto: ["clues"],
  Xelfie: [],
  Event: ["startDate", "endDate"],
};
exports.TYPES = Object.keys(SERVICES);
exports.fieldsFor = (type) => [...BASE_FIELDS, ...(TYPE_FIELDS[type] || [])];

const INCLUDE = [
  { model: Xperiencia },
  { model: Xecreto, include: [Clue] },
  { model: Xelfie },
  { model: Event },
  { model: House, attributes: ["id", "name", "element"] },
];

const load = (activityId, transaction) => Activity.findByPk(activityId, { include: INCLUDE, transaction });

/** Estado editable completo (lo que se guarda en audit_log y se usa para revertir). */
function snapshot(a) {
  if (!a) return null;
  const s = Object.fromEntries(BASE_FIELDS.map((k) => [k, a[k] === undefined ? null : a[k]]));
  s.type = a.type;
  const sub = a[SUB[a.type]];
  if (a.type === "Xperiencia") {
    s.isValidable = sub ? !!sub.isValidable : false;
    s.correctAnswer = sub ? sub.correctAnswer : null;
  } else if (a.type === "Xecreto") {
    s.clues = sub
      ? (sub.clues || []).slice().sort((x, y) => x.order - y.order).map((c) => ({ text: c.text, correctAnswer: c.correctAnswer }))
      : [];
  } else if (a.type === "Event") {
    s.startDate = sub ? sub.startDate : null;
    s.endDate = sub ? sub.endDate : null;
  }
  return s;
}

function toAdminDTO(a) {
  const sub = a[SUB[a.type]];
  return {
    id: a.id,
    subtypeId: sub ? sub.id : null,
    ...snapshot(a),
    house: a.house ? { id: a.house.id, name: a.house.name, element: a.house.element } : null,
    effectiveCategory: categoriaDe(a),
    effectivePoints: puntosDe(a),
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

exports.snapshotById = async (activityId, transaction) => snapshot(await load(activityId, transaction));

exports.list = async () => {
  const rows = await Activity.findAll({ include: INCLUDE, order: [["type", "ASC"], ["createdAt", "ASC"]] });
  return rows.map(toAdminDTO);
};

exports.get = async (id) => {
  const a = await load(id);
  if (!a) throw new ResourceNotFoundError("Activity not found");
  return toAdminDTO(a);
};

const pickFields = (type, data) => {
  const out = {};
  for (const k of exports.fieldsFor(type)) if (data[k] !== undefined) out[k] = data[k];
  return out;
};

exports.create = async ({ type, data, actorId }) => {
  const row = await SERVICES[type].create(pickFields(type, data));
  const after = await exports.snapshotById(row.activityId);
  await audit.record({ actorId, action: "create", entity: "activity", entityKey: row.activityId, before: null, after });
  return exports.get(row.activityId);
};

/** Aplica cambios a una actividad existente (también lo usa revertir). */
exports.update = async ({ id, data, actorId, revertOf, action }) => {
  const a = await load(id);
  if (!a) throw new ResourceNotFoundError("Activity not found");
  const sub = a[SUB[a.type]];
  if (!sub) throw new ResourceNotFoundError("Activity subtype not found");
  const before = snapshot(a);
  await SERVICES[a.type].update(sub.id, pickFields(a.type, data));
  const after = await exports.snapshotById(id);
  await audit.record({ actorId, action: action || "update", entity: "activity", entityKey: id, before, after, revertOf });
  return exports.get(id);
};

// Para el controlador genérico de catálogo (/xperiencias, /xecretos…): también audita.
exports.auditCatalogWrite = async ({ actorId, action, activityId, before }) => {
  const after = action === "delete" ? null : await exports.snapshotById(activityId);
  await audit.record({ actorId, action, entity: "activity", entityKey: activityId, before: before || null, after });
};
