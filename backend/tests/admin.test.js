const os = require("os");
const fs = require("fs");
const path = require("path");

const UPLOADS = fs.mkdtempSync(path.join(os.tmpdir(), "xafari-uploads-"));
process.env.UPLOADS_DIR = UPLOADS;
delete process.env.BLOB_READ_WRITE_TOKEN;

const sharp = require("sharp");
const { app, request, createUser, createAdmin, auth } = require("./helpers");
const { User, AuditLog } = require("../models");

afterAll(() => fs.rmSync(UPLOADS, { recursive: true, force: true }));

const png = (w = 40, h = 20) =>
  sharp({ create: { width: w, height: h, channels: 4, background: { r: 10, g: 120, b: 30, alpha: 0.5 } } }).png().toBuffer();

describe("Permisos /admin", () => {
  it("sin token 401, usuario normal 403 en todas las rutas admin", async () => {
    const user = await createUser();
    const routes = [
      ["get", "/admin/me"],
      ["get", "/admin/content"],
      ["put", "/admin/content"],
      ["delete", "/admin/content?lang=es&key=home:welcome"],
      ["get", "/admin/assets"],
      ["post", "/admin/assets"],
      ["get", "/admin/activities"],
      ["get", "/admin/users?q=ab"],
      ["get", "/admin/history"],
      ["post", "/admin/history/00000000-0000-4000-8000-000000000000/revert"],
    ];
    for (const [m, p] of routes) {
      // eslint-disable-next-line no-await-in-loop
      expect((await request(app)[m](p)).status).toBe(401);
      // eslint-disable-next-line no-await-in-loop
      expect((await request(app)[m](p).set(auth(user.token))).status).toBe(403);
    }
  });

  it("GET públicos sin token", async () => {
    expect((await request(app).get("/content/overrides?lang=es")).status).toBe(200);
    expect((await request(app).get("/content/overrides?lang=fr")).status).toBe(400);
    const a = await request(app).get("/assets/overrides");
    expect(a.status).toBe(200);
    expect(a.headers["cache-control"]).toMatch(/s-maxage=\d+/);
  });
});

describe("Textos", () => {
  it("crear, editar, listar público, restaurar e historial", async () => {
    const admin = await createAdmin();
    let r = await request(app).put("/admin/content").set(auth(admin.token)).send({ lang: "es", key: "home:welcome", value: "¡Hola!" });
    expect(r.status).toBe(200);
    r = await request(app).put("/admin/content").set(auth(admin.token)).send({ lang: "es", key: "home:welcome", value: "¡Hola 2!" });
    expect(r.status).toBe(200);
    expect((await request(app).get("/content/overrides?lang=es")).body).toEqual({ "home:welcome": "¡Hola 2!" });
    expect((await request(app).get("/content/overrides?lang=en")).body).toEqual({});

    const list = await request(app).get("/admin/content").set(auth(admin.token));
    expect(list.body[0]).toMatchObject({ lang: "es", key: "home:welcome", value: "¡Hola 2!", updatedBy: admin.user.email });

    expect((await request(app).delete("/admin/content?lang=es&key=home:welcome").set(auth(admin.token))).status).toBe(200);
    expect((await request(app).get("/content/overrides?lang=es")).body).toEqual({});
    expect((await request(app).delete("/admin/content?lang=es&key=home:welcome").set(auth(admin.token))).status).toBe(404);

    const h = await request(app).get("/admin/history?entity=content").set(auth(admin.token));
    expect(h.body.items.map((i) => i.action)).toEqual(["restore", "update", "create"]);
    expect(h.body.items[0].actor.email).toBe(admin.user.email);
  });

  it("valida lang, key (namespace y prototype) y value", async () => {
    const admin = await createAdmin();
    const put = (b) => request(app).put("/admin/content").set(auth(admin.token)).send(b);
    expect((await put({ lang: "fr", key: "home:welcome", value: "x" })).status).toBe(400);
    expect((await put({ lang: "es", key: "nope:welcome", value: "x" })).status).toBe(400);
    expect((await put({ lang: "es", key: "home:__proto__.x", value: "x" })).status).toBe(400);
    expect((await put({ lang: "es", key: "home welcome", value: "x" })).status).toBe(400);
    expect((await put({ lang: "es", key: "home:welcome", value: "" })).status).toBe(400);
    expect((await put({ lang: "es", key: "home:welcome", value: 5 })).status).toBe(400);
    expect((await put({ lang: "es", key: "legal:privacy.sections.0.body", value: "ok" })).status).toBe(200);
  });
});

describe("Assets", () => {
  const upload = (token, p, buf, name = "f.png") =>
    request(app).post("/admin/assets").set(auth(token)).field("path", p).attach("file", buf, name);

  it("PNG válido → WebP con medidas, visible en /assets/overrides y servido en /uploads", async () => {
    const admin = await createAdmin();
    const r = await upload(admin.token, "/guardianes/mono.webp", await png(40, 20));
    expect(r.status).toBe(201);
    expect(r.body.asset).toMatchObject({ path: "/guardianes/mono.webp", contentType: "image/webp", width: 40, height: 20 });
    const map = (await request(app).get("/assets/overrides")).body;
    expect(map["/guardianes/mono.webp"]).toMatch(/^\/uploads\/mono-[0-9a-f]{16}\.webp$/);
    const file = await request(app).get(map["/guardianes/mono.webp"]);
    expect(file.status).toBe(200);
    expect(file.headers["content-type"]).toMatch(/image\/webp/);
    const meta = await sharp(file.body).metadata();
    expect(meta.hasAlpha).toBe(true);
  });

  it("rechaza archivos que no son imagen, SVG peligrosos, rutas raras y audio falso", async () => {
    const admin = await createAdmin();
    expect((await upload(admin.token, "/iconos/home.png", Buffer.from("no soy imagen"), "x.png")).status).toBe(400);
    const gif = Buffer.from("R0lGODlhAQABAAAAACw=", "base64");
    expect((await upload(admin.token, "/iconos/home.png", gif, "x.gif")).status).toBe(400);
    const evil = [
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="10" height="10"/></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg"><foreignObject><p>x</p></foreignObject></svg>',
      '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><image xlink:href="https://evil.test/x.png"/></svg>',
      '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "y">]><svg xmlns="http://www.w3.org/2000/svg"></svg>',
    ];
    for (const s of evil) {
      // eslint-disable-next-line no-await-in-loop
      const r = await upload(admin.token, "/iconos/xperiencias.svg", Buffer.from(s), "x.svg");
      expect(r.status).toBe(400);
      expect(r.body.error).toMatch(/svg_no_permitido/);
    }
    expect((await upload(admin.token, "/fonts/apercu-pro-regular.woff2", await png(), "x.png")).status).toBe(400);
    expect((await upload(admin.token, "/../etc/passwd.png", await png(), "x.png")).status).toBe(400);
    expect((await upload(admin.token, "/sounds/forest.mp3", await png(), "x.mp3")).status).toBe(400);
    expect((await request(app).get("/assets/overrides")).body).toEqual({});
  });

  it("SVG limpio se rasteriza a WebP; audio MP3 se acepta", async () => {
    const admin = await createAdmin();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><defs><linearGradient id="g"><stop offset="0" stop-color="#233C15"/></linearGradient></defs><circle cx="12" cy="12" r="10" fill="url(#g)"/></svg>';
    const r = await upload(admin.token, "/iconos/xperiencias.svg", Buffer.from(svg), "x.svg");
    expect(r.status).toBe(201);
    expect(r.body.asset.contentType).toBe("image/webp");
    expect(r.body.asset.width).toBe(512);

    const mp3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(200, 1)]);
    const a = await upload(admin.token, "/sounds/forest.mp3", mp3, "x.mp3");
    expect(a.status).toBe(201);
    expect(a.body.asset.contentType).toBe("audio/mpeg");
  });

  it("archivo enorme → 413", async () => {
    const admin = await createAdmin();
    const big = Buffer.alloc(9 * 1024 * 1024, 7);
    expect((await upload(admin.token, "/img/fondoHome.webp", big, "x.png")).status).toBe(413);
  });

  it("restaurar al original y revertir desde el historial", async () => {
    const admin = await createAdmin();
    const first = await upload(admin.token, "/guardianes/rana.webp", await png(10, 10));
    const second = await upload(admin.token, "/guardianes/rana.webp", await png(20, 20));
    expect(second.body.asset.url).not.toBe(first.body.asset.url);
    expect((await request(app).delete("/admin/assets?path=/guardianes/rana.webp").set(auth(admin.token))).status).toBe(200);
    expect((await request(app).get("/assets/overrides")).body).toEqual({});

    // Revertir el "restore" devuelve la segunda versión
    const h = await request(app).get("/admin/history?entity=asset").set(auth(admin.token));
    const restore = h.body.items.find((i) => i.action === "restore");
    expect(restore.revertible).toBe(true);
    expect((await request(app).post(`/admin/history/${restore.id}/revert`).set(auth(admin.token))).status).toBe(200);
    expect((await request(app).get("/assets/overrides")).body["/guardianes/rana.webp"]).toBe(second.body.asset.url);

    // Revertir la creación → vuelve al original
    const create = h.body.items.find((i) => i.action === "create");
    await request(app).post(`/admin/history/${create.id}/revert`).set(auth(admin.token));
    expect((await request(app).get("/assets/overrides")).body).toEqual({});
    const h2 = await request(app).get("/admin/history?entity=asset").set(auth(admin.token));
    expect(h2.body.items.some((i) => i.action === "revert" && i.revertOf === create.id)).toBe(true);
  });
});

describe("Actividades", () => {
  it("lista con respuestas, edita todos los campos, desactiva y revierte", async () => {
    const admin = await createAdmin();
    const user = await createUser();
    const house = await request(app).post("/houses").set(auth(admin.token)).send({ name: "Casa Agua", animal: "Rana", element: "Agua" });
    const created = await request(app).post("/admin/activities").set(auth(admin.token)).send({
      type: "Xecreto", name: "xecreto1", description: "Placa", location: "Lobby", clues: [{ text: "¿Color?", correctAnswer: "Azul" }],
    });
    expect(created.status).toBe(201);
    const id = created.body.activity.id;
    expect(created.body.activity.clues).toEqual([{ text: "¿Color?", correctAnswer: "Azul" }]);
    expect((await request(app).get("/admin/activities").set(auth(user.token))).status).toBe(403);

    const upd = await request(app).put(`/admin/activities/${id}`).set(auth(admin.token)).send({
      description: "Placa nueva", location: "Playa", houseId: house.body.house.id, category: "Especial", points: 0, isActive: false,
      clues: [{ text: "¿Animal?", correctAnswer: "Rana" }, { text: "¿Número?", correctAnswer: "3" }],
    });
    expect(upd.status).toBe(200);
    expect(upd.body.activity).toMatchObject({ description: "Placa nueva", location: "Playa", isActive: false, category: "Especial", house: { name: "Casa Agua" } });
    expect(upd.body.activity.clues).toHaveLength(2);

    const bad = await request(app).put(`/admin/activities/${id}`).set(auth(admin.token)).send({ points: 99 });
    expect(bad.status).toBe(400);

    const h = await request(app).get("/admin/history?entity=activity").set(auth(admin.token));
    const edit = h.body.items.find((i) => i.action === "update");
    await request(app).post(`/admin/history/${edit.id}/revert`).set(auth(admin.token)).expect(200);
    const back = await request(app).get(`/admin/activities/${id}`).set(auth(admin.token));
    expect(back.body.activity).toMatchObject({ description: "Placa", location: "Lobby", isActive: true, houseId: null });
    expect(back.body.activity.clues).toEqual([{ text: "¿Color?", correctAnswer: "Azul" }]);
  });

  it("Xperiencia: correctAnswer editable; las rutas de catálogo también auditan", async () => {
    const admin = await createAdmin();
    const x = await request(app).post("/xperiencias").set(auth(admin.token)).send({ name: "kayak", description: "d", location: "Caletas", correctAnswer: "a" });
    expect(x.status).toBe(201);
    const id = x.body.xperiencia.activityId;
    const r = await request(app).put(`/admin/activities/${id}`).set(auth(admin.token)).send({ correctAnswer: "c", name: "kayak" });
    expect(r.status).toBe(200);
    expect(r.body.activity.correctAnswer).toBe("c");
    expect(await AuditLog.count({ where: { entity: "activity", entityKey: id } })).toBe(2);
  });
});

describe("Administradores", () => {
  it("buscar por correo, dar y quitar admin; nunca el último", async () => {
    const admin = await createAdmin();
    const other = await createUser({ email: `otra_${Date.now()}@test.com` });
    const s = await request(app).get("/admin/users?q=otra_").set(auth(admin.token));
    expect(s.body).toHaveLength(1);
    expect(s.body[0]).not.toHaveProperty("password");

    expect((await request(app).put(`/admin/users/${other.user.id}/role`).set(auth(admin.token)).send({ role: "admin" })).status).toBe(200);
    expect((await User.findByPk(other.user.id)).role).toBe("admin");
    // El nuevo admin ya entra al panel (el rol se lee de la base, no del token).
    expect((await request(app).get("/admin/me").set(auth(other.token))).status).toBe(200);

    // Puede quitarse a sí mismo porque hay otro admin…
    expect((await request(app).put(`/admin/users/${admin.user.id}/role`).set(auth(admin.token)).send({ role: "user" })).status).toBe(200);
    // …pero el que queda no puede quitarse (último admin)
    const last = await request(app).put(`/admin/users/${other.user.id}/role`).set(auth(other.token)).send({ role: "user" });
    expect(last.status).toBe(409);
    expect(last.body.error).toMatch(/last_admin/);
    expect((await request(app).put(`/admin/users/${other.user.id}/role`).set(auth(other.token)).send({ role: "root" })).status).toBe(400);
    expect((await request(app).get("/admin/users?q=a").set(auth(other.token))).status).toBe(400);
  });

  it("revertir un cambio de rol respeta la regla del último admin", async () => {
    const admin = await createAdmin();
    const other = await createUser();
    await request(app).put(`/admin/users/${other.user.id}/role`).set(auth(admin.token)).send({ role: "admin" });
    await request(app).put(`/admin/users/${admin.user.id}/role`).set(auth(admin.token)).send({ role: "user" });
    const h = await request(app).get("/admin/history?entity=role").set(auth(other.token));
    const grant = h.body.items.find((i) => i.after.role === "admin");
    const r = await request(app).post(`/admin/history/${grant.id}/revert`).set(auth(other.token));
    expect(r.status).toBe(409);
  });
});
