const { DataTypes } = require("sequelize");
const database = require("../config/database");

// Texto del panel admin que pisa al de los JSON empaquetados del front.
// key = "<archivo>:<ruta.de.la.clave>" (ver config/cms.js).
const contentOverride = database.define(
  "contentOverride",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    lang: { type: DataTypes.STRING(8), allowNull: false },
    key: { type: DataTypes.STRING(255), allowNull: false },
    value: { type: DataTypes.TEXT, allowNull: false },
    updatedBy: { type: DataTypes.UUID, allowNull: true },
  },
  {
    tableName: "content_overrides",
    indexes: [{ unique: true, fields: ["lang", "key"], name: "content_overrides_lang_key" }],
  }
);

module.exports = contentOverride;
