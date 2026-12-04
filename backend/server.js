const env = require("./config/env");
const logger = require("./utils/logger");

process.on("unhandledRejection", (reason) => {
  logger.error(`unhandledRejection: ${reason && (reason.stack || reason)}`);
});
process.on("uncaughtException", (err) => {
  logger.error(`uncaughtException: ${err && (err.stack || err)}`);
  process.exit(1);
});

async function start() {
  env.assertProductionSecrets();
  const cms = require("./config/cms");
  cms.assertStorageConfig();

  const database = require("./config/database");
  require("./models");
  const { seed } = require("./scripts/seed");
  const app = require("./app");

  await database.authenticate();
  logger.info(`DB conectada (${database.getDialect()}). Almacenamiento de /admin: ${cms.STORAGE_DRIVER}.`);

  if (database.getDialect() === "postgres") {
    // Postgres (producción): el esquema lo manejan las migraciones, nunca sync({alter}).
    // Con RUN_MIGRATIONS_ON_START=false (ECS con varias tasks) se corren aparte: `npm run migrate` y `npm run seed`.
    if (env.RUN_MIGRATIONS_ON_START) {
      const { runMigrations, withMigrationLock } = require("./migrations/umzug");
      const done = await runMigrations(database);
      logger.info(`Migraciones aplicadas: ${done.map((m) => m.name).join(", ") || "ninguna pendiente"}`);
      await withMigrationLock(database, () => seed());
    } else {
      logger.info("RUN_MIGRATIONS_ON_START=false: no se corren migraciones ni seed al arrancar.");
    }
  } else {
    // SQLite de desarrollo: crea tablas que falten (sin alter). Si cambian los
    // modelos, borra database.sqlite.
    await database.sync();
    // Columnas nuevas de activities (migración 20261202-01) en un SQLite ya creado.
    const qi = database.getQueryInterface();
    const cols = await qi.describeTable("activities");
    const { DataTypes } = require("sequelize");
    if (!cols.category) await qi.addColumn("activities", "category", { type: DataTypes.STRING(32), allowNull: true });
    if (!cols.points) await qi.addColumn("activities", "points", { type: DataTypes.INTEGER, allowNull: true });
    await seed();
  }

  const server = app.listen(env.PORT, () => {
    logger.info(`Server running on port ${env.PORT} (${env.NODE_ENV})`);
  });
  // Detrás de un ALB (idle timeout 60 s) el keep-alive del server debe durar más que el del
  // balanceador; si no, el ALB reutiliza una conexión que Node ya cerró y responde 502.
  server.keepAliveTimeout = env.KEEP_ALIVE_TIMEOUT_MS;
  server.headersTimeout = env.KEEP_ALIVE_TIMEOUT_MS + 1000;

  // SIGTERM (ECS al desplegar o escalar hacia abajo): deja de aceptar conexiones, termina las
  // peticiones en curso, cierra la base y sale con 0. Si algo se cuelga, sale al vencer el plazo.
  let closing = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    logger.info(`${signal} recibido, cerrando…`);
    server.close(() => {
      database
        .close()
        .catch(() => {})
        .finally(() => {
          logger.info("Cierre limpio.");
          process.exit(0);
        });
    });
    server.closeIdleConnections();
    setTimeout(() => {
      logger.warn(`Cierre forzado tras ${env.SHUTDOWN_TIMEOUT_MS} ms.`);
      process.exit(0);
    }, env.SHUTDOWN_TIMEOUT_MS).unref();
  };
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

start().catch((err) => {
  logger.error(`No se pudo arrancar: ${err && (err.stack || err)}`);
  process.exit(1);
});
