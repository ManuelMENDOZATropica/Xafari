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

// ── Curva del cliente (GUARDIANES_MODO=curva) ─────────────────────────────
const { estadoCurva } = require("../services/guardianService");
const guardianesCfg = require("../config/guardianes");

describe("estadoCurva (función pura)", () => {
  const G = guardianesCfg.GUARDIANES;
  const U = guardianesCfg.CURVA.umbrales;
  const curva = (puntos, extra = {}) => estadoCurva({ puntos, guardianes: G, umbrales: U, ...extra });

  it("umbrales exactos: 4→0, 5→1, 209→9, 210→10", () => {
    expect(U).toEqual([5, 12, 22, 35, 52, 72, 96, 126, 165, 210]);
    expect(curva(0)).toMatchObject({ despiertos: 0, siguienteUmbral: 5, faltanParaSiguiente: 5 });
    expect(curva(4)).toMatchObject({ despiertos: 0, siguienteUmbral: 5, faltanParaSiguiente: 1 });
    expect(curva(5)).toMatchObject({ despiertos: 1, siguienteUmbral: 12, faltanParaSiguiente: 7 });
    expect(curva(126)).toMatchObject({ despiertos: 8, siguienteUmbral: 165, faltanParaSiguiente: 39 });
    expect(curva(209)).toMatchObject({ despiertos: 9, siguienteUmbral: 210, faltanParaSiguiente: 1 });
    expect(curva(210)).toMatchObject({ despiertos: 10, siguienteUmbral: null, faltanParaSiguiente: 0 });
    expect(curva(500).despiertos).toBe(10);
    const r = curva(12);
    expect(r.guardianes.map((g) => g.estado).slice(0, 3)).toEqual(["despierto", "despierto", "petrificado"]);
    expect(r.guardianes[0]).toEqual({ key: "xecreto1", nombre: "Mono", estado: "despierto", umbral: 5 });
  });

  it("requiereXecreto: al llegar al umbral queda agrietado; escanear lo despierta", () => {
    const r = curva(13, { requiereXecreto: true, escaneados: new Set(["xecreto1"]) });
    expect(r.guardianes.map((g) => g.estado).slice(0, 3)).toEqual(["despierto", "agrietado", "petrificado"]);
    expect(r.despiertos).toBe(1);
  });

  it("sin requiereXecreto el Xecreto escaneado no despierta nada", () => {
    expect(curva(0, { escaneados: new Set(["xecreto1", "xecreto2"]) }).despiertos).toBe(0);
  });
});

describe("Config de la curva por env", () => {
  const vars = ["GUARDIANES_UMBRALES", "GUARDIANES_PUNTOS", "GUARDIANES_ORDEN", "GUARDIANES_REQUIERE_XECRETO"];
  const prev = Object.fromEntries(vars.map((v) => [v, process.env[v]]));
  let warn;
  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warn.mockRestore();
    for (const v of vars) {
      if (prev[v] === undefined) delete process.env[v];
      else process.env[v] = prev[v];
    }
  });

  it("umbrales por lista o JSON; inválidos → default", () => {
    process.env.GUARDIANES_UMBRALES = "1,2,3,4,5,6,7,8,9,10";
    expect(guardianesCfg.umbrales()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    process.env.GUARDIANES_UMBRALES = "[2,4,6,8,10,12,14,16,18,20]";
    expect(guardianesCfg.umbrales()[9]).toBe(20);
    process.env.GUARDIANES_UMBRALES = "5,4,22,35,52,72,96,126,165,210"; // no creciente
    expect(guardianesCfg.umbrales()).toEqual(guardianesCfg.CURVA.umbrales);
    process.env.GUARDIANES_UMBRALES = "5,12"; // largo
    expect(guardianesCfg.umbrales()).toEqual(guardianesCfg.CURVA.umbrales);
  });

  it("puntos por categoría (JSON o pares); Xecreto/Especial siempre 0", () => {
    process.env.GUARDIANES_PUNTOS = '{"Hospedaje":5,"xp farming":2,"Especial":4}';
    expect(guardianesCfg.puntosPorCategoria()).toMatchObject({ Hospedaje: 5, Farming: 2, Especial: 0, Xecreto: 0, Xperiencia: 2 });
    process.env.GUARDIANES_PUNTOS = "Restaurante:3";
    expect(guardianesCfg.puntosDe({ type: "Event", category: null, points: null })).toBe(3);
    process.env.GUARDIANES_PUNTOS = "Spa:3";
    expect(guardianesCfg.puntosPorCategoria().Restaurante).toBe(2);
  });

  it("orden y requiereXecreto", () => {
    process.env.GUARDIANES_ORDEN = "xecreto10,xecreto9,xecreto8,xecreto7,xecreto6,xecreto5,xecreto4,xecreto3,xecreto2,xecreto1";
    expect(guardianesCfg.ordenCurva()[0].key).toBe("xecreto10");
    process.env.GUARDIANES_ORDEN = "xecreto1,xecreto1";
    expect(guardianesCfg.ordenCurva()[0].key).toBe("xecreto1");
    expect(guardianesCfg.requiereXecreto()).toBe(false);
    process.env.GUARDIANES_REQUIERE_XECRETO = "true";
    expect(guardianesCfg.requiereXecreto()).toBe(true);
  });
});

describe("Guardianes con la curva (GUARDIANES_MODO=curva)", () => {
  const vars = ["GUARDIANES_MODO", "GUARDIANES_REQUIERE_XECRETO"];
  const prev = Object.fromEntries(vars.map((v) => [v, process.env[v]]));
  let n = 0;
  beforeEach(async () => {
    process.env.GUARDIANES_MODO = "curva";
    delete process.env.GUARDIANES_REQUIERE_XECRETO;
    await seed();
  });
  afterEach(() => {
    for (const v of vars) {
      if (prev[v] === undefined) delete process.env[v];
      else process.env[v] = prev[v];
    }
  });

  // Crea y completa actividades que suman `total` puntos (de a 10 como máximo).
  const darPuntos = async (userId, total, extra = {}) => {
    let resta = total;
    while (resta > 0) {
      const p = Math.min(10, resta);
      n += 1;
      // eslint-disable-next-line no-await-in-loop
      const a = await Activity.create({ name: `curva-${n}`, description: `curva-${n}`, location: "x", type: "Xperiencia", points: p, ...extra });
      // eslint-disable-next-line no-await-in-loop
      await UserActivity.create({ userId, activityId: a.id, startedAt: new Date(), completedAt: new Date() });
      resta -= p;
    }
  };
  const crear = async (userId, attrs) => {
    n += 1;
    const a = await Activity.create({ name: `curva-${n}`, description: `curva-${n}`, location: "x", ...attrs });
    await UserActivity.create({ userId, activityId: a.id, startedAt: new Date(), completedAt: new Date() });
  };
  const estado = async (token) => (await request(app).get("/user/guardianes").set(auth(token))).body;

  it("forma de la respuesta y umbrales: 4 → 0, 5 → 1, 209 → 9, 210 → 10", async () => {
    const me = await createUser({ casa: null });
    await darPuntos(me.user.id, 4);
    let st = await estado(me.token);
    expect(st).toMatchObject({ modo: "curva", despiertos: 0, total: 10, puntos: 4, siguienteUmbral: 5, faltanParaSiguiente: 1 });
    expect(st.guardianes).toHaveLength(10);
    expect(Object.keys(st.guardianes[0])).toEqual(expect.arrayContaining(["key", "nombre", "estado", "umbral"]));
    expect(st.guardianes[0]).not.toHaveProperty("propios");

    await darPuntos(me.user.id, 1);
    st = await estado(me.token);
    expect(st).toMatchObject({ despiertos: 1, puntos: 5, siguienteUmbral: 12 });
    expect(st.guardianes[0]).toMatchObject({ key: "xecreto1", estado: "despierto", umbral: 5 });

    await darPuntos(me.user.id, 204);
    expect(await estado(me.token)).toMatchObject({ despiertos: 9, puntos: 209, faltanParaSiguiente: 1 });
    await darPuntos(me.user.id, 1);
    expect(await estado(me.token)).toMatchObject({ despiertos: 10, puntos: 210, siguienteUmbral: null, faltanParaSiguiente: 0 });
  });

  it("pesos: Xperiencia/Restaurante/Xelfie 2, Farming 1, Hospedaje 3; Especial y Xecreto no suman", async () => {
    const me = await createUser({ casa: "Casa Sol" });
    expect((await estado(me.token)).puntos).toBe(3); // hospedaje
    await completar(me.user.id, ["kayak", "ceviche", "Puente 1"]); // 2+2+2
    await crear(me.user.id, { type: "Event", category: "Farming" }); // 1
    await crear(me.user.id, { type: "Event", category: "Especial", points: 9 }); // 0
    await crear(me.user.id, { type: "Xperiencia", category: "Parque/Tour" }); // 2
    const x1 = await byName("xecreto1");
    const ok = await request(app).post("/user-activities").set(auth(me.token)).send({ activityId: x1.id, code: activityCode(x1.id) });
    expect(ok.status).toBe(201); // se registra (colección) aunque no haya umbral
    const st = await estado(me.token);
    expect(st.puntos).toBe(3 + 6 + 1 + 2);
    expect(st.despiertos).toBe(2); // 12 ≥ 5 y ≥ 12
  });

  it("sin casa no hay hospedaje", async () => {
    const me = await createUser({ casa: null });
    expect((await estado(me.token)).puntos).toBe(0);
  });

  it("requiereXecreto=true: agrietado al umbral, 409 antes, 201 después", async () => {
    process.env.GUARDIANES_REQUIERE_XECRETO = "true";
    const me = await createUser({ casa: null });
    const x1 = await byName("xecreto1");
    const code = activityCode(x1.id);
    await darPuntos(me.user.id, 3);
    const dormido = await request(app).post("/user-activities").set(auth(me.token)).send({ activityId: x1.id, code });
    expect(dormido.status).toBe(409);
    expect(dormido.body).toEqual({ error: "guardian_dormido", faltan: 2, faltanPropios: 0 });
    expect(await UserActivity.count({ where: { userId: me.user.id, activityId: x1.id } })).toBe(0);

    await darPuntos(me.user.id, 2);
    let st = await estado(me.token);
    expect(st).toMatchObject({ despiertos: 0, requiereXecreto: true });
    expect(st.guardianes[0].estado).toBe("agrietado");

    const ok = await request(app).post("/user-activities").set(auth(me.token)).send({ activityId: x1.id, code });
    expect(ok.status).toBe(201);
    st = await estado(me.token);
    expect(st.despiertos).toBe(1);
    expect(st.guardianes[0].estado).toBe("despierto");
  });
});
