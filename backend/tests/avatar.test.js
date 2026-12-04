const { request, app, createUser, auth } = require("./helpers");

describe("Avatar por partes (PUT /user)", () => {
  it("guarda partes válidas y descarta claves desconocidas", async () => {
    const { token } = await createUser();
    const avatar = {
      bodyOptions: 0,
      faceOptions: 4,
      extra: "x",
      partes: { piel: 8, rasgos: 2, cabello: 4, accesorios: 20, sombrero: false, expresion: 9, otra: 1 },
    };
    const res = await request(app).put("/user").set(auth(token)).send({ avatar });
    expect(res.status).toBe(200);
    expect(res.body.user.avatar).toEqual({
      bodyOptions: 0,
      faceOptions: 4,
      partes: { piel: 8, rasgos: 2, cabello: 4, accesorios: 20, sombrero: false, expresion: 9 },
    });
    const me = await request(app).get("/user").set(auth(token));
    expect(me.body.user.avatar.partes.cabello).toBe(4);
  });

  it("avatar viejo (sin partes) se guarda igual", async () => {
    const { token } = await createUser();
    const res = await request(app).put("/user").set(auth(token)).send({ avatar: { bodyOptions: 1, faceOptions: 22 } });
    expect(res.status).toBe(200);
    expect(res.body.user.avatar).toEqual({ bodyOptions: 1, faceOptions: 22 });
  });

  it("completa accesorios y sombrero por defecto", async () => {
    const { token } = await createUser();
    const res = await request(app)
      .put("/user")
      .set(auth(token))
      .send({ avatar: { bodyOptions: 1, faceOptions: 0, partes: { piel: 1, rasgos: 1, cabello: 1 } } });
    expect(res.status).toBe(200);
    expect(res.body.user.avatar.partes).toEqual({ piel: 1, rasgos: 1, cabello: 1, accesorios: null, sombrero: true });
  });

  it("sombrero numérico es válido", async () => {
    const { token } = await createUser();
    const res = await request(app)
      .put("/user")
      .set(auth(token))
      .send({ avatar: { partes: { piel: 1, rasgos: 1, cabello: 1, sombrero: 12 } } });
    expect(res.status).toBe(200);
    expect(res.body.user.avatar.partes.sombrero).toBe(12);
  });

  it.each([
    ["no objeto", "cara-3"],
    ["arreglo", [1, 2]],
    ["bodyOptions fuera de rango", { bodyOptions: 3 }],
    ["faceOptions fuera de rango", { faceOptions: 23 }],
    ["faceOptions texto", { faceOptions: "2" }],
    ["partes no objeto", { partes: 5 }],
    ["piel 0", { partes: { piel: 0, rasgos: 1, cabello: 1 } }],
    ["rasgos 24", { partes: { piel: 1, rasgos: 24, cabello: 1 } }],
    ["cabello falta", { partes: { piel: 1, rasgos: 1 } }],
    ["cabello decimal", { partes: { piel: 1, rasgos: 1, cabello: 1.5 } }],
    ["accesorio inexistente", { partes: { piel: 1, rasgos: 1, cabello: 1, accesorios: 5 } }],
    ["sombrero texto", { partes: { piel: 1, rasgos: 1, cabello: 1, sombrero: "si" } }],
    ["sombrero 0", { partes: { piel: 1, rasgos: 1, cabello: 1, sombrero: 0 } }],
    ["expresion 15", { partes: { piel: 1, rasgos: 1, cabello: 1, expresion: 15 } }],
  ])("400 si %s", async (_label, avatar) => {
    const { token } = await createUser();
    const res = await request(app).put("/user").set(auth(token)).send({ avatar });
    expect(res.status).toBe(400);
  });

  it("el registro también valida el avatar", async () => {
    await expect(createUser({ avatar: { faceOptions: 99 } })).rejects.toThrow(/400/);
    const { user } = await createUser({ avatar: { bodyOptions: 0, faceOptions: 3, partes: { piel: 4, rasgos: 4, cabello: 4, accesorios: 4 } } });
    expect(user.avatar.partes.accesorios).toBe(4);
  });
});
