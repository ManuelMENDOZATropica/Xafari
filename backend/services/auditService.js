// Bitácora de cambios de admin (audit_log). Toda escritura del panel pasa por record().
const { Op } = require("sequelize");
const { AuditLog, User } = require("../models");

const plain = (v) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));

exports.record = ({ actorId, action, entity, entityKey, before, after, revertOf }, { transaction } = {}) =>
  AuditLog.create(
    {
      actorId: actorId || null,
      action,
      entity,
      entityKey: String(entityKey).slice(0, 300),
      before: plain(before),
      after: plain(after),
      revertOf: revertOf || null,
    },
    { transaction }
  );

/** Historial paginado (más reciente primero) con el correo de quien hizo el cambio. */
exports.list = async ({ page = 1, pageSize = 25, entity, q } = {}) => {
  const where = {};
  if (entity) where.entity = entity;
  if (q) where.entityKey = { [Op.like]: `%${q}%` };
  const { rows, count } = await AuditLog.findAndCountAll({
    where,
    order: [["createdAt", "DESC"], ["id", "ASC"]],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const ids = [...new Set(rows.map((r) => r.actorId).filter(Boolean))];
  const users = ids.length
    ? await User.findAll({ where: { id: ids }, attributes: ["id", "email", "name", "lastname"] })
    : [];
  const byId = Object.fromEntries(users.map((u) => [u.id, u]));
  return {
    page,
    pageSize,
    total: count,
    items: rows.map((r) => {
      const u = byId[r.actorId];
      return {
        id: r.id,
        action: r.action,
        entity: r.entity,
        entityKey: r.entityKey,
        before: r.before,
        after: r.after,
        revertOf: r.revertOf,
        createdAt: r.createdAt,
        actor: r.actorId
          ? { id: r.actorId, email: u ? u.email : null, name: u ? [u.name, u.lastname].filter(Boolean).join(" ") : null }
          : null,
      };
    }),
  };
};

exports.get = (id) => AuditLog.findByPk(id);
