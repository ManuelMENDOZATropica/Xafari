// Controlador genérico de catálogo: list/get públicos, create/update/delete admin.
// Toda escritura queda en audit_log (las actividades con su estado completo, revertible).
const { pick } = require("../middleware/validateRequest");
const { ResourceNotFoundError } = require("../utils/errors");
const audit = require("../services/auditService");

module.exports = function makeCatalogController({ service, toDTO, key, label, fields, isActivity = false }) {
  // Carga perezosa: adminActivityService requiere a su vez los servicios de subtipos.
  // eslint-disable-next-line global-require
  const activities = () => require("../services/adminActivityService");

  const send = (res, status, row) => {
    const dto = toDTO(row);
    res.status(status).json({ [key]: dto, ...dto });
  };

  async function before(id) {
    if (!isActivity) {
      const row = await service.get(id);
      return row ? toDTO(row) : null;
    }
    const row = await service.get(id);
    return row ? { activityId: row.activityId, state: await activities().snapshotById(row.activityId) } : null;
  }

  async function record(req, action, row, prev) {
    const actorId = req.user && req.user.id;
    if (isActivity) {
      const activityId = row.activityId || (prev && prev.activityId);
      return activities().auditCatalogWrite({ actorId, action, activityId, before: prev ? prev.state : null });
    }
    return audit.record({
      actorId,
      action,
      entity: key,
      entityKey: row.id,
      before: prev || null,
      after: action === "delete" ? null : toDTO(row),
    });
  }

  return {
    list: async (req, res) => {
      const rows = await service.list(req.listWhere);
      res.status(200).json(rows.map(toDTO));
    },
    get: async (req, res) => {
      const row = await service.get(req.params.id);
      if (!row) throw new ResourceNotFoundError(`${label} not found`);
      send(res, 200, row);
    },
    create: async (req, res) => {
      const row = await service.create(pick(req.body, fields));
      await record(req, "create", row, null);
      send(res, 201, row);
    },
    update: async (req, res) => {
      const prev = await before(req.params.id);
      if (!prev) throw new ResourceNotFoundError(`${label} not found`);
      const row = await service.update(req.params.id, pick(req.body, fields));
      await record(req, "update", row, prev);
      send(res, 200, row);
    },
    remove: async (req, res) => {
      const prev = await before(req.params.id);
      if (!prev) throw new ResourceNotFoundError(`${label} not found`);
      const row = await service.remove(req.params.id);
      await record(req, "delete", row, prev);
      send(res, 200, row);
    },
  };
};
