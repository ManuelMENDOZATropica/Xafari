// Almacenamiento de /admin con STORAGE_DRIVER=s3. El cliente S3 está mockeado: sin red ni credenciales.
process.env.STORAGE_DRIVER = "s3";
process.env.S3_BUCKET = "xafari-assets-test";
process.env.S3_REGION = "us-east-1";
process.env.S3_PREFIX = "/admin-uploads/";
process.env.ASSETS_PUBLIC_BASE_URL = "https://assets.xafari.test/";
delete process.env.BLOB_READ_WRITE_TOKEN;

const mockSend = jest.fn();
const mockClientConfigs = [];
jest.mock("@aws-sdk/client-s3", () => ({
  S3Client: jest.fn().mockImplementation((config) => {
    mockClientConfigs.push(config);
    return { send: mockSend };
  }),
  PutObjectCommand: jest.fn().mockImplementation((input) => ({ __type: "PutObject", input })),
}));

const sharp = require("sharp");
const cms = require("../config/cms");
const storage = require("../services/storage");
const { app, request, createAdmin, auth } = require("./helpers");

const png = (w = 40, h = 20) =>
  sharp({ create: { width: w, height: h, channels: 4, background: { r: 10, g: 120, b: 30, alpha: 0.5 } } }).png().toBuffer();

beforeEach(() => {
  mockSend.mockReset();
  mockSend.mockResolvedValue({ ETag: '"abc"' });
});

describe("Configuración de almacenamiento", () => {
  const KEYS = ["STORAGE_DRIVER", "BLOB_READ_WRITE_TOKEN", "S3_BUCKET", "S3_REGION", "AWS_REGION", "AWS_DEFAULT_REGION", "S3_PREFIX", "ASSETS_PUBLIC_BASE_URL"];
  const cfg = (vars) => {
    const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
    KEYS.forEach((k) => delete process.env[k]);
    Object.assign(process.env, vars);
    try {
      return { ...cms.storageConfig(), BLOB_TOKEN: process.env.BLOB_READ_WRITE_TOKEN || null };
    } finally {
      KEYS.forEach((k) => (saved[k] === undefined ? delete process.env[k] : (process.env[k] = saved[k])));
    }
  };

  it("sin STORAGE_DRIVER conserva el comportamiento anterior (blob con token, local sin él)", () => {
    expect(cfg({}).STORAGE_DRIVER).toBe("local");
    expect(cfg({}).STORAGE_DRIVER_EXPLICIT).toBe(false);
    expect(cfg({ BLOB_READ_WRITE_TOKEN: "tok" }).STORAGE_DRIVER).toBe("vercel-blob");
    expect(cfg({ STORAGE_DRIVER: "S3", BLOB_READ_WRITE_TOKEN: "tok" }).STORAGE_DRIVER).toBe("s3");
  });

  it("normaliza prefijo y URL base; la región cae a AWS_REGION (la pone ECS)", () => {
    expect(cfg({}).S3_PREFIX).toBe("xafari/");
    expect(cfg({ S3_PREFIX: "" }).S3_PREFIX).toBe("");
    expect(cfg({ S3_PREFIX: "/a/b//" }).S3_PREFIX).toBe("a/b/");
    expect(cfg({ ASSETS_PUBLIC_BASE_URL: "https://cdn.test//" }).ASSETS_PUBLIC_BASE_URL).toBe("https://cdn.test");
    expect(cfg({ AWS_REGION: "us-west-2" }).S3_REGION).toBe("us-west-2");
  });

  it("assertStorageConfig falla con configuración incompleta o inválida", () => {
    const ok = (vars) => () => cms.assertStorageConfig(cfg(vars));
    expect(ok({})).not.toThrow();
    expect(ok({ STORAGE_DRIVER: "ftp" })).toThrow(/STORAGE_DRIVER inválido/);
    expect(ok({ STORAGE_DRIVER: "s3" })).toThrow(/S3_BUCKET, S3_REGION/);
    expect(ok({ STORAGE_DRIVER: "s3", S3_BUCKET: "b" })).toThrow(/S3_REGION/);
    expect(ok({ STORAGE_DRIVER: "s3", S3_BUCKET: "b", AWS_REGION: "us-east-1" })).not.toThrow();
    expect(ok({ STORAGE_DRIVER: "s3", S3_BUCKET: "b", S3_REGION: "r", ASSETS_PUBLIC_BASE_URL: "cdn.test" })).toThrow(/absoluta/);
    expect(ok({ STORAGE_DRIVER: "vercel-blob" })).toThrow(/BLOB_READ_WRITE_TOKEN/);
  });
});

describe("Driver S3", () => {
  it("PutObject con tipo, caché inmutable y nombre aleatorio; devuelve la URL pública", async () => {
    const buf = Buffer.from("hola");
    const url = await storage.save({ buffer: buf, contentType: "image/webp", ext: "webp", originalPath: "/guardianes/mono feo!.webp" });
    expect(mockSend).toHaveBeenCalledTimes(1);
    const { input } = mockSend.mock.calls[0][0];
    expect(input).toMatchObject({
      Bucket: "xafari-assets-test",
      ContentType: "image/webp",
      ContentLength: 4,
      CacheControl: "public, max-age=31536000, immutable",
    });
    expect(input.Body).toBe(buf);
    expect(input.Key).toMatch(/^admin-uploads\/monofeo-[0-9a-f]{16}\.webp$/);
    expect(input.ACL).toBeUndefined(); // el acceso público lo da CloudFront/bucket policy, no ACLs
    expect(url).toBe(`https://assets.xafari.test/${input.Key}`);

    const url2 = await storage.save({ buffer: buf, contentType: "image/webp", ext: "webp", originalPath: "/guardianes/mono feo!.webp" });
    expect(url2).not.toBe(url);
    // Cliente creado una vez, con la región y sin llaves en código (cadena por defecto del SDK).
    expect(mockClientConfigs).toHaveLength(1);
    expect(mockClientConfigs[0]).toEqual({ region: "us-east-1" });
  });

  it("sin ASSETS_PUBLIC_BASE_URL usa el dominio del bucket", () => {
    const saved = cms.ASSETS_PUBLIC_BASE_URL;
    cms.ASSETS_PUBLIC_BASE_URL = null;
    try {
      expect(storage.s3PublicUrl("xafari/a-1.webp")).toBe("https://xafari-assets-test.s3.us-east-1.amazonaws.com/xafari/a-1.webp");
    } finally {
      cms.ASSETS_PUBLIC_BASE_URL = saved;
    }
  });

  it("si S3 falla responde 502 sin filtrar el detalle", async () => {
    mockSend.mockRejectedValueOnce(Object.assign(new Error("Access Denied"), { name: "AccessDenied" }));
    await expect(storage.save({ buffer: Buffer.from("x"), contentType: "audio/mpeg", ext: "mp3", originalPath: "/sounds/a.mp3" }))
      .rejects.toMatchObject({ status: 502, message: "storage_upload_failed" });
  });

  it("driver() reporta s3 y /admin/me lo expone", async () => {
    expect(storage.driver()).toBe("s3");
    const admin = await createAdmin();
    const me = await request(app).get("/admin/me").set(auth(admin.token));
    expect(me.body.storage).toBe("s3");
  });
});

describe("Subida desde /admin con S3", () => {
  it("POST /admin/assets sube a S3 y /assets/overrides devuelve la URL pública absoluta", async () => {
    const admin = await createAdmin();
    const r = await request(app)
      .post("/admin/assets")
      .set(auth(admin.token))
      .field("path", "/guardianes/mono.webp")
      .attach("file", await png(), "f.png");
    expect(r.status).toBe(201);
    expect(mockSend).toHaveBeenCalledTimes(1);
    const { input } = mockSend.mock.calls[0][0];
    expect(input.ContentType).toBe("image/webp");
    expect((await sharp(input.Body).metadata()).format).toBe("webp");

    const map = (await request(app).get("/assets/overrides")).body;
    expect(map["/guardianes/mono.webp"]).toBe(`https://assets.xafari.test/${input.Key}`);
    expect(map["/guardianes/mono.webp"]).toMatch(/^https:\/\/assets\.xafari\.test\/admin-uploads\/mono-[0-9a-f]{16}\.webp$/);
  });

  it("si S3 falla, la subida no deja override a medias", async () => {
    mockSend.mockRejectedValueOnce(new Error("boom"));
    const admin = await createAdmin();
    const r = await request(app)
      .post("/admin/assets")
      .set(auth(admin.token))
      .field("path", "/guardianes/mono.webp")
      .attach("file", await png(), "f.png");
    expect(r.status).toBe(502);
    expect((await request(app).get("/assets/overrides")).body).toEqual({});
  });

  it("con S3 no se sirve /uploads", async () => {
    expect((await request(app).get("/uploads/mono-0000000000000000.webp")).status).not.toBe(200);
  });
});

describe("scripts/migrate-blob-to-s3", () => {
  const { AssetOverride, AuditLog } = require("../models");
  const { migrateBlobToS3 } = require("../scripts/migrate-blob-to-s3");
  const BLOB = "https://abc123.public.blob.vercel-storage.com/xafari/mono-XyZ123.webp";
  const OLD = "https://abc123.public.blob.vercel-storage.com/xafari/rana-Old999.webp";
  const fakeFetch = jest.fn(async (url) => ({
    ok: true,
    status: 200,
    headers: { get: () => "image/webp" },
    arrayBuffer: async () => new TextEncoder().encode(`bytes:${url}`).buffer,
  }));

  async function seedBlobRows() {
    await AssetOverride.create({ path: "/guardianes/mono.webp", url: BLOB, contentType: "image/webp", bytes: 10 });
    await AssetOverride.create({ path: "/iconos/home.png", url: "/uploads/home-0000000000000000.webp", contentType: "image/webp", bytes: 10 });
    await AuditLog.create({ action: "update", entity: "asset", entityKey: "/guardianes/mono.webp", before: { url: OLD, bytes: 9 }, after: { url: BLOB, bytes: 10 } });
  }

  it("sin --apply solo lista, no copia ni toca la base", async () => {
    await seedBlobRows();
    const r = await migrateBlobToS3({ fetchImpl: fakeFetch });
    expect(Object.keys(r.map).sort()).toEqual([OLD, BLOB].sort());
    expect(r.map[BLOB]).toBe("https://assets.xafari.test/admin-uploads/mono-XyZ123.webp");
    expect(mockSend).not.toHaveBeenCalled();
    expect((await AssetOverride.findOne({ where: { path: "/guardianes/mono.webp" } })).url).toBe(BLOB);
  });

  it("con --apply copia a S3 y cambia URLs en reemplazos e historial; segunda corrida no hace nada", async () => {
    await seedBlobRows();
    const r = await migrateBlobToS3({ apply: true, fetchImpl: fakeFetch });
    expect(r).toMatchObject({ copied: 2, overrides: 1, logs: 1 });
    const keys = mockSend.mock.calls.map((c) => c[0].input.Key).sort();
    expect(keys).toEqual(["admin-uploads/mono-XyZ123.webp", "admin-uploads/rana-Old999.webp"]);
    expect(mockSend.mock.calls[0][0].input).toMatchObject({ ContentType: "image/webp", CacheControl: "public, max-age=31536000, immutable" });

    const map = (await request(app).get("/assets/overrides")).body;
    expect(map["/guardianes/mono.webp"]).toBe("https://assets.xafari.test/admin-uploads/mono-XyZ123.webp");
    expect(map["/iconos/home.png"]).toBe("/uploads/home-0000000000000000.webp"); // lo que no es Blob no se toca
    const log = await AuditLog.findOne({ where: { entity: "asset" } });
    expect(log.before).toEqual({ url: "https://assets.xafari.test/admin-uploads/rana-Old999.webp", bytes: 9 });
    expect(log.after.url).toBe("https://assets.xafari.test/admin-uploads/mono-XyZ123.webp");

    mockSend.mockClear();
    expect((await migrateBlobToS3({ apply: true, fetchImpl: fakeFetch })).copied).toBe(0);
    expect(mockSend).not.toHaveBeenCalled();
  });

  it("si una subida a S3 falla, la base no cambia", async () => {
    await seedBlobRows();
    mockSend.mockRejectedValueOnce(new Error("AccessDenied"));
    await expect(migrateBlobToS3({ apply: true, fetchImpl: fakeFetch })).rejects.toThrow(/AccessDenied/);
    expect((await AssetOverride.findOne({ where: { path: "/guardianes/mono.webp" } })).url).toBe(BLOB);
  });
});
