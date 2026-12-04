// Entrada serverless para Vercel. Render/Docker siguen usando server.js.
// Migraciones y seed NO corren aquí: se aplican aparte con `npm run migrate` y `npm run seed`.
const env = require("../config/env");

env.assertProductionSecrets();
require("../config/cms").assertStorageConfig();
require("../models");

module.exports = require("../app");
