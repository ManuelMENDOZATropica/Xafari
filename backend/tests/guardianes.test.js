const { app, request, createUser, createAdmin, auth } = require("./helpers");
const { seed } = require("../scripts/seed");
const { Activity, UserActivity } = require("../models");
const { activityCode } = require("../utils/tokens");
const { asignarPuntos } = require("../services/guardianService");

const byName = (name) => Activity.findOne({ where: { name } });
const completar = async (userId, names) => {
  for (const name of names) {
    // eslint-disable-next-line no-await-in-loop
    const a = await byName(name);
    // eslint-disable-next-line no-await-in-loop
    await UserActivity.create({ userId, activityId: a.id, startedAt: new Date(), completedAt: new Date() });
  }
};
const guardian = (body, key) => body.guardianes.find((g) => g.key === key);

// ── Reparto (función pura) ─────────────────────────────────────────────────
describe("asignarPuntos", () => {
  const G = [
    { key: "g1", houseId: "A" },
    { key: "g2", houseId: "B" },
    { key: "g3", houseId: "C" },
  ];
  const mucho = { Xperiencia: 20, Restaurante: 20, Xelfie: 20, Farming: 20 };
  const disp = { A: mucho, B: mucho, C: mucho };
  const pts = (houseId, category, points) => ({ houseId, category, points });
  const by = (res, key) => res.find((r) => r.key === key);

  it("tope de 4 puntos por categoría; lo que sobra va a la bolsa", () => {
    const res = asignarPuntos({ guardianes: G, disponibles: disp, ganados: [pts("A", "Restaurante", 10)] });
    const g1 = by(res, "g1");
    expect(g1.propios).toBe(4);
    expect(g1.porCategoria.Restaurante).toBe(4);
    // 6 de bolsa: a g2 (empate en 0 → orden) hasta su tope de categoría, luego g3.
    expect(by(res, "g2").ajenos).toBe(4);
    expect(by(res, "g3").ajenos).toBe(2);
    expect(res.reduce((s, r) => s + r.puntos, 0)).toBe(10);
  });

  it("mínimo propio: sin propios no pasa de 10 − 4 y faltanPropios = 4", () => {
    const ganados = [
      pts("B", "Xperiencia", 8),
      pts("B", "Restaurante", 8),
      pts("B", "Xelfie", 8),
      pts("B", "Farming", 8),
    ];
    const res = asignarPuntos({ guardianes: G, disponibles: disp, ganados });
    const g1 = by(res, "g1");
    expect(g1.propios).toBe(0);
    expect(g1.puntos).toBe(6);
    expect(g1.faltan).toBe(4);
    expect(g1.faltanPropios).toBe(4);
    expect(by(res, "g2").puntos).toBe(10);
  });

  it("excedente propio a la bolsa y prioridad al Guardián más cerca de completarse", () => {
    const ganados = [
      pts("A", "Xperiencia", 4),
      pts("A", "Restaurante", 4),
      pts("A", "Xelfie", 4), // A: 12 propios → 10 + 2 a la bolsa
      pts("C", "Xperiencia", 4),
      pts("C", "Restaurante", 2), // C: 6 propios
    ];
    const res = asignarPuntos({ guardianes: G, disponibles: disp, ganados });
    expect(by(res, "g1").puntos).toBe(10);
    expect(by(res, "g3").puntos).toBe(8); // recibe los 2 de la bolsa antes que g2 (0)
    expect(by(res, "g3").ajenos).toBe(2);
    expect(by(res, "g2").puntos).toBe(0);
  });

  it("casa con poca oferta: el mínimo efectivo baja a lo que ofrece la casa", () => {
    const res = asignarPuntos({
      guardianes: G,
      disponibles: { ...disp, A: { Xperiencia: 2 } },
      ganados: [pts("A", "Xperiencia", 2), pts("B", "Restaurante", 4), pts("B", "Xelfie", 4), pts("B", "Farming", 4), pts("B", "Xperiencia", 8)],
    });
    const g1 = by(res, "g1");
    expect(g1.minimoPropios).toBe(2);
    expect(g1.faltanPropios).toBe(0);
    expect(g1.puntos).toBe(10);
  });

  it("es determinista", () => {
    const ganados = [pts("A", "Xperiencia", 6), pts(null, "Restaurante", 6), pts("C", "Farming", 3)];
    const a = asignarPuntos({ guardianes: G, disponibles: disp, ganados });
    const b = asignarPuntos({ guardianes: G, disponibles: disp, ganados: [...ganados].reverse() });
    expect(a).toEqual(b);
  });
});

// ── API ────────────────────────────────────────────────────────────────────
describe("Guardianes por puntos (GUARDIANES_MODO=puntos)", () => {
  const prev = process.env.GUARDIANES_MODO;
  beforeEach(async () => {
    process.env.GUARDIANES_MODO = "puntos";
    await seed();
  });
  afterEach(() => {
    if (prev === undefined) delete process.env.GUARDIANES_MODO;
    else process.env.GUARDIANES_MODO = prev;
  });

  it("GET /activities expone category y points efectivos", async () => {
    const res = await request(app).get("/activities");
    const find = (n) => res.body.find((a) => a.name === n);
    expect(find("ceviche")).toMatchObject({ category: "Restaurante", points: 2 });
    expect(find("kayak")).toMatchObject({ category: "Xperiencia", points: 2 });
    expect(find("Puente 1")).toMatchObject({ category: "Xelfie", points: 2 });
    expect(find("xecreto1")).toMatchObject({ category: "Xecreto", points: 0 });
  });

  it("hospedaje: 3 puntos propios para el Guardián de la casa del huésped", async () => {
    const me = await createUser({ casa: "sol" });
    const res = await request(app).get("/user/guardianes").set(auth(me.token));
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ modo: "puntos", despiertos: 0, total: 10 });
    const jaguar = guardian(res.body, "xecreto3");
    expect(jaguar).toMatchObject({ nombre: "Jaguar", casa: "Casa Sol", estado: "petrificado", puntos: 3, propios: 3, faltan: 7, faltanPropios: 1 });
    expect(jaguar.sugerencia).toMatchObject({ tipo: "casa", casa: "Casa Sol" });
    // Agua solo ofrece 2 puntos propios en el catálogo actual → mínimo efectivo 2.
    expect(guardian(res.body, "xecreto2").minimoPropios).toBe(2);
    expect(guardian(res.body, "xecreto2").sugerencia).toMatchObject({ tipo: "casa", casa: "Casa Agua", puntos: 2 });
  });

  it("Xecreto de Guardián petrificado → 409 guardian_dormido sin registrar; con 10 puntos → agrietado y 201", async () => {
    const me = await createUser({ casa: "sol" });
    const x3 = await byName("xecreto3");
    const code = activityCode(x3.id);

    const dormido = await request(app).post("/user-activities").set(auth(me.token)).send({ activityId: x3.id, code });
    expect(dormido.status).toBe(409);
    expect(dormido.body).toEqual({ error: "guardian_dormido", faltan: 7, faltanPropios: 1 });
    expect(await UserActivity.count({ where: { userId: me.user.id, activityId: x3.id } })).toBe(0);

    // Sol: 3 (hospedaje) + 4 (estrella, mascarajaguar) = 7 propios.
    // 4 platillos (Tierra): 4 al Venado (tope) y 4 a la bolsa → 3 al Jaguar.
    await completar(me.user.id, ["estrella", "mascarajaguar", "ceviche", "ramen", "sushi", "torta"]);
    const st = await request(app).get("/user/guardianes").set(auth(me.token));
    expect(guardian(st.body, "xecreto3")).toMatchObject({ estado: "agrietado", puntos: 10, propios: 7, faltan: 0, sugerencia: { tipo: "xecreto" } });
    expect(guardian(st.body, "xecreto6")).toMatchObject({ propios: 4, puntos: 4 });

    const ok = await request(app).post("/user-activities").set(auth(me.token)).send({ activityId: x3.id, code });
    expect(ok.status).toBe(201);
    const again = await request(app).post("/user-activities").set(auth(me.token)).send({ activityId: x3.id, code });
    expect(again.status).toBe(200);

    const fin = await request(app).get("/user/guardianes").set(auth(me.token));
    expect(fin.body.despiertos).toBe(1);
    expect(guardian(fin.body, "xecreto3").estado).toBe("despierto");
  });

  it("el code inválido sigue dando 403 antes que el 409", async () => {
    const me = await createUser();
    const x1 = await byName("xecreto1");
    const res = await request(app).post("/user-activities").set(auth(me.token)).send({ activityId: x1.id, code: "nope" });
    expect(res.status).toBe(403);
  });

  it("admin puede cargar category (con alias) y points; categoría desconocida → 400", async () => {
    const admin = await createAdmin();
    const base = { name: "Tour selva", description: "Tour selva desc", location: "Selva" };
    const ok = await request(app).post("/xelfies").set(auth(admin.token)).send({ ...base, category: "tour", points: 3 });
    expect(ok.status).toBe(201);
    expect(ok.body.xelfie).toMatchObject({ category: "Parque", points: 3 });
    const bad = await request(app).post("/xelfies").set(auth(admin.token)).send({ ...base, name: "Otro", description: "otra", category: "Spa" });
    expect(bad.status).toBe(400);
  });

  it("GET /user/guardianes exige token", async () => {
    expect((await request(app).get("/user/guardianes")).status).toBe(401);
  });
});

describe("Guardianes en modo xecreto (default)", () => {
  const prev = process.env.GUARDIANES_MODO;
  beforeEach(async () => {
    delete process.env.GUARDIANES_MODO;
    await seed();
  });
  afterEach(() => {
    if (prev !== undefined) process.env.GUARDIANES_MODO = prev;
  });

  it("escanear despierta sin pedir puntos y el estado no trae puntos", async () => {
    const me = await createUser();
    const x5 = await byName("xecreto5");
    const ok = await request(app).post("/user-activities").set(auth(me.token)).send({ activityId: x5.id, code: activityCode(x5.id) });
    expect(ok.status).toBe(201);
    const res = await request(app).get("/user/guardianes").set(auth(me.token));
    expect(res.body).toMatchObject({ modo: "xecreto", despiertos: 1, total: 10 });
    expect(guardian(res.body, "xecreto5")).toMatchObject({ estado: "despierto", puntos: null, faltan: null, sugerencia: null });
    expect(guardian(res.body, "xecreto1")).toMatchObject({ estado: "petrificado", sugerencia: { tipo: "xecreto" } });
    expect(res.body.guardianes.every((g) => g.estado !== "agrietado")).toBe(true);
  });
});
