// Administradores: buscar usuarios por correo y dar/quitar el rol admin.
const { Op } = require("sequelize");
const database = require("../config/database");
const { User } = require("../models");
const audit = require("./auditService");
const { BadRequestError, ResourceConflictError, ResourceNotFoundError } = require("../utils/errors");

const ATTRS = ["id", "name", "lastname", "email", "role", "createdAt"];
const toDTO = (u) => ({ id: u.id, name: u.name, lastname: u.lastname, email: u.email, role: u.role || "user", createdAt: u.createdAt });

exports.search = async ({ q, role, limit = 25 }) => {
  const where = {};
  if (q) where.email = { [Op.like]: `%${String(q).trim().toLowerCase()}%` };
  if (role) where.role = role;
  const rows = await User.findAll({ where, attributes: ATTRS, order: [["email", "ASC"]], limit });
  return rows.map(toDTO);
};

/**
 * Cambia el rol. Nunca deja la app sin administradores (409 last_admin).
 * Lock de la fila + conteo dentro de la transacción para que dos admins no se quiten a la vez.
 */
exports.setRole = ({ userId, role, actorId, revertOf, action }) =>
  database.transaction(async (transaction) => {
    if (!User.ROLES.includes(role)) throw new BadRequestError("Rol no válido");
    const lock = database.getDialect() === "postgres" ? transaction.LOCK.UPDATE : undefined;
    const user = await User.findByPk(userId, { attributes: ATTRS, transaction, lock });
    if (!user) throw new ResourceNotFoundError("User not found");
    const prev = user.role || "user";
    if (prev === role) return toDTO(user);
    if (prev === "admin" && role !== "admin") {
      const admins = await User.count({ where: { role: "admin" }, transaction });
      if (admins <= 1) {
        throw new ResourceConflictError(
          userId === actorId ? "last_admin: eres el último administrador" : "last_admin: es el último administrador"
        );
      }
    }
    await user.update({ role }, { transaction });
    await audit.record(
      { actorId, action: action || "role", entity: "role", entityKey: user.id, before: { role: prev, email: user.email }, after: { role, email: user.email }, revertOf },
      { transaction }
    );
    return toDTO(user);
  });
