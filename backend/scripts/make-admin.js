#!/usr/bin/env node
// Da el rol admin a un usuario ya registrado (el primer admin no puede salir del panel).
// Uso: npm run make-admin -- correo@x.com   (usa DATABASE_URL o el SQLite local)
//      npm run make-admin -- correo@x.com --quitar   (lo regresa a "user"; nunca deja 0 admins)
const database = require("../config/database");
const { User } = require("../models");
const users = require("../services/adminUserService");

async function main() {
  const args = process.argv.slice(2);
  const email = (args.find((a) => !a.startsWith("--")) || "").trim().toLowerCase();
  const role = args.includes("--quitar") ? "user" : "admin";
  if (!email || !email.includes("@")) {
    console.error("Uso: npm run make-admin -- correo@x.com [--quitar]");
    process.exit(2);
  }
  await database.authenticate();
  const user = await User.findOne({ where: { email } });
  if (!user) {
    console.error(`No existe un usuario con el correo ${email}. Primero regístrate en la app.`);
    process.exit(1);
  }
  if ((user.role || "user") === role) {
    console.log(`${email} ya tiene el rol ${role}.`);
  } else {
    await users.setRole({ userId: user.id, role, actorId: null, action: "role-cli" });
    console.log(`Listo: ${email} ahora es ${role}. (Queda en el historial como cambio por consola.)`);
  }
  await database.close();
}

main().catch(async (err) => {
  console.error(err.message || err);
  await database.close().catch(() => {});
  process.exit(1);
});


