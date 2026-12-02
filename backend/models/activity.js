const { DataTypes } = require("sequelize");
const database = require("../config/database");

const activity = database.define("activity", {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
    unique: true,
  },
  location: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  type: {
    type: DataTypes.ENUM("Xperiencia", "Xecreto", "Xelfie", "Event"),
    allowNull: false,
  },
  isActive: {
    type: DataTypes.BOOLEAN,
    defaultValue: true,
  },
  // Guardianes por puntos (config/guardianes.js). Null = se deduce del tipo.
  category: {
    type: DataTypes.STRING(32),
    allowNull: true,
    defaultValue: null,
  },
  points: {
    type: DataTypes.INTEGER,
    allowNull: true,
    defaultValue: null,
    validate: { isInt: true, min: 0 },
  },
  minAge: {
    type: DataTypes.INTEGER,
    allowNull: true,
    defaultValue: null,
    validate: {
      isInt: true,
      min: 0,
    },
  },
  maxAge: {
    type: DataTypes.INTEGER,
    allowNull: true,
    validate: {
      isInt: true,
      min: 1,
    },
    defaultValue: null,
  },
});

module.exports = activity;
