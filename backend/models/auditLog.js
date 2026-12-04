const { DataTypes } = require("sequelize");
const database = require("../config/database");

// Bitácora de TODO cambio hecho por un admin (textos, assets, actividades, roles).
// before/after = estado completo de la entidad (null = no existía / se quitó).
const auditLog = database.define(
  "auditLog",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    actorId: { type: DataTypes.UUID, allowNull: true },
    action: { type: DataTypes.STRING(32), allowNull: false },
    entity: { type: DataTypes.STRING(32), allowNull: false },
    entityKey: { type: DataTypes.STRING(300), allowNull: false },
    before: { type: DataTypes.JSON, allowNull: true },
    after: { type: DataTypes.JSON, allowNull: true },
    // Si esta entrada es un "revertir", id de la entrada revertida.
    revertOf: { type: DataTypes.UUID, allowNull: true },
  },
  {
    tableName: "audit_log",
    updatedAt: false,
    indexes: [{ fields: ["createdAt"] }, { fields: ["entity", "entityKey"] }],
  }
);

module.exports = auditLog;
