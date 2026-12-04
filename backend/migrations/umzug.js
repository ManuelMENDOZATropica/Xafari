// Runner de migraciones (Umzug 3). Guarda el historial en "SequelizeMeta",
// compatible con sequelize-cli. Uso: `npm run migrate` o al arrancar (RUN_MIGRATIONS_ON_START).
const path = require("path");
const { Umzug, SequelizeStorage } = require("umzug");
const database = require("../config/database");
const logger = require("../utils/logger");

function makeUmzug(sequelize = database) {
  return new Umzug({
    migrations: {
      glob: ["2*.js", { cwd: __dirname }],
      resolve: ({ name, path: p, context }) => {
        // eslint-disable-next-line global-require, import/no-dynamic-require
        const m = require(p);
        return { name, up: () => m.up({ context }), down: () => m.down({ context }) };
      },
    },
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize }),
    logger: { info: (e) => logger.info(`[migraciones] ${JSON.stringify(e)}`), warn: logger.warn.bind(logger), error: logger.error.bind(logger), debug: () => {} },
  });
}

// Umzug 3 NO bloquea: dos procesos que migran a la vez (p. ej. varias tasks de ECS arrancando)
// podrían aplicar la misma migración dos veces. Por eso todo lo que cambia el esquema o el seed
// corre dentro de un advisory lock de Postgres (a nivel sesión, en una conexión apartada del pool):
// el segundo proceso espera a que termine el primero y luego ve que ya no hay pendientes.
// Ojo: la conexión del lock sale del pool, así que DB_POOL_MAX debe ser ≥ 2.
const LOCK_KEY = 727361001; // constante arbitraria, propia de Xafari

async function withMigrationLock(sequelize, fn) {
  if (sequelize.getDialect() !== "postgres") return fn();
  const cm = sequelize.connectionManager;
  const conn = await cm.getConnection();
  try {
    await conn.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    try {
      return await fn();
    } finally {
      await conn.query("SELECT pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    }
  } finally {
    cm.releaseConnection(conn);
  }
}

async function runMigrations(sequelize = database) {
  if (sequelize.getDialect() !== "postgres") {
    throw new Error("Las migraciones son solo para Postgres (en SQLite se usa sync()).");
  }
  return withMigrationLock(sequelize, () => makeUmzug(sequelize).up());
}

module.exports = { makeUmzug, runMigrations, withMigrationLock, migrationsDir: path.resolve(__dirname) };

if (require.main === module) {
  runMigrations()
    .then((done) => {
      logger.info(`Migraciones aplicadas: ${done.map((m) => m.name).join(", ") || "ninguna pendiente"}`);
      return database.close();
    })
    .catch((err) => {
      logger.error(err);
      process.exit(1);
    });
}
