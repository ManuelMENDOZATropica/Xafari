const { DataTypes } = require("sequelize");
const database = require("../config/database");

// Asset subido desde el panel que reemplaza a un archivo de public/ del front.
// path = ruta original ("/guardianes/mono.webp"), url = Vercel Blob o /uploads local.
const assetOverride = database.define(
  "assetOverride",
  {
    id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
    path: { type: DataTypes.STRING(255), allowNull: false, unique: true },
    url: { type: DataTypes.STRING(1024), allowNull: false },
    contentType: { type: DataTypes.STRING(64), allowNull: false },
    bytes: { type: DataTypes.INTEGER, allowNull: false },
    width: { type: DataTypes.INTEGER, allowNull: true },
    height: { type: DataTypes.INTEGER, allowNull: true },
    updatedBy: { type: DataTypes.UUID, allowNull: true },
  },
  { tableName: "asset_overrides" }
);

module.exports = assetOverride;
