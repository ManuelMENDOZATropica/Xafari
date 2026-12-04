// Revertir una entrada del historial = volver la entidad al estado "before" de esa entrada.
// El revert también queda en el historial (action "revert", revertOf = id original).
const audit = require("./auditService");
const cms = require("./cmsService");
const activities = require("./adminActivityService");
const users = require("./adminUserService");
const { BadRequestError, ResourceNotFoundError } = require("../utils/errors");

exports.isRevertible = (entry) => {
  if (!entry) return false;
  if (entry.entity === "content" || entry.entity === "asset" || entry.entity === "role") return true;
  // Actividades: se revierte una edición; una creación se revierte desactivándola.
  // Un borrado no (se perdió el progreso de los usuarios con la fila).
  if (entry.entity === "activity") return entry.action === "create" || (entry.action !== "delete" && !!entry.before);
  return false; // casas, logros: solo informativo
};

exports.revert = async (id, actorId) => {
  const entry = await audit.get(id);
  if (!entry) throw new ResourceNotFoundError("Entrada no encontrada");
  if (!exports.isRevertible(entry)) throw new BadRequestError("not_revertible");
  const meta = { actorId, revertOf: entry.id, action: "revert" };
  const before = entry.before;

  if (entry.entity === "content") {
    const sep = entry.entityKey.indexOf("|");
    const lang = entry.entityKey.slice(0, sep);
    const key = entry.entityKey.slice(sep + 1);
    try {
      await cms.setContent({ lang, key, value: before ? before.value : null, ...meta });
    } catch (err) {
      if (!(err instanceof ResourceNotFoundError)) throw err; // ya estaba en el original
    }
  } else if (entry.entity === "asset") {
    try {
      await cms.setAssetState({ path: entry.entityKey, state: before || null, ...meta });
    } catch (err) {
      if (!(err instanceof ResourceNotFoundError)) throw err;
    }
  } else if (entry.entity === "role") {
    await users.setRole({ userId: entry.entityKey, role: before.role, ...meta });
  } else if (entry.entity === "activity") {
    const data = before ? { ...before } : { isActive: false };
    delete data.type;
    await activities.update({ id: entry.entityKey, data, ...meta });
  }
  return { ok: true };
};
