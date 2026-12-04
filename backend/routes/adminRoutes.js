// Panel admin (/admin/*): todo exige sesión de admin y tiene rate limit por usuario.
// Ver docs/CONTRATO-API.md §11.
const express = require("express");
const multer = require("multer");
const { body, query, param, matchedData } = require("express-validator");
const { requireAdmin } = require("../middleware/authHandler");
const { adminLimiter, uploadLimiter } = require("../middleware/rateLimits");
const { validateRequest, asyncHandler } = require("../middleware/validateRequest");
const { HttpError, BadRequestError } = require("../utils/errors");
const cmsConfig = require("../config/cms");
const cms = require("../services/cmsService");
const audit = require("../services/auditService");
const revert = require("../services/revertService");
const users = require("../services/adminUserService");
const activities = require("../services/adminActivityService");
const storage = require("../services/storage");
const actA = require("../validation/activity.validation");
const xpV = require("../validation/xperiencia.validation");
const xeV = require("../validation/xecreto.validation");
const evV = require("../validation/event.validation");

const router = express.Router();
router.use(requireAdmin, adminLimiter);

const contentKey = (chain) =>
  chain.custom((k) => {
    if (!cmsConfig.isValidContentKey(k)) throw new Error("key no válida (formato archivo:ruta.de.clave)");
    return true;
  });
const lang = (chain) => chain.isIn(cmsConfig.LANGS).withMessage(`lang must be one of ${cmsConfig.LANGS.join(", ")}`);
const assetPath = (chain) =>
  chain.custom((p) => {
    if (!cmsConfig.assetKind(p)) throw new Error("path no válido");
    return true;
  });

// ── Sesión / configuración ───────────────────────────────────────────────
router.get("/me", (req, res) => {
  res.status(200).json({
    id: req.user.id,
    role: req.user.role,
    storage: storage.driver(),
    limits: { imageBytes: cmsConfig.IMAGE_MAX_BYTES, audioBytes: cmsConfig.AUDIO_MAX_BYTES },
    langs: cmsConfig.LANGS,
    namespaces: cmsConfig.CONTENT_NAMESPACES,
  });
});

// ── Textos ───────────────────────────────────────────────────────────────
router.get(
  "/content",
  lang(query("lang").optional()),
  validateRequest,
  asyncHandler(async (req, res) => res.status(200).json(await cms.listContent(req.query.lang)))
);

router.put(
  "/content",
  lang(body("lang")),
  contentKey(body("key")),
  body("value").isString().withMessage("value must be a string").isLength({ min: 1, max: cmsConfig.MAX_VALUE_LENGTH }).withMessage(`value: 1–${cmsConfig.MAX_VALUE_LENGTH} caracteres`),
  validateRequest,
  asyncHandler(async (req, res) => {
    const { lang: l, key, value } = req.body;
    await cms.setContent({ lang: l, key, value, actorId: req.user.id });
    res.status(200).json({ lang: l, key, value });
  })
);

// Restaurar al original (borra el override).
router.delete(
  "/content",
  lang(query("lang")),
  contentKey(query("key")),
  validateRequest,
  asyncHandler(async (req, res) => {
    await cms.setContent({ lang: req.query.lang, key: req.query.key, value: null, actorId: req.user.id });
    res.status(200).json({ lang: req.query.lang, key: req.query.key, restored: true });
  })
);

// ── Assets ───────────────────────────────────────────────────────────────
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: Math.max(cmsConfig.IMAGE_MAX_BYTES, cmsConfig.AUDIO_MAX_BYTES), files: 1, fields: 4, fieldSize: 1024 },
});
function singleFile(req, res, next) {
  upload.single("file")(req, res, (err) => {
    if (!err) return next();
    if (err.code === "LIMIT_FILE_SIZE") return next(new HttpError(413, "archivo_muy_grande"));
    if (err instanceof multer.MulterError) return next(new BadRequestError(`upload: ${err.code}`));
    return next(err);
  });
}

router.get("/assets", asyncHandler(async (req, res) => res.status(200).json(await cms.listAssets())));

// multipart/form-data: path (ruta original en public/) + file
router.post(
  "/assets",
  uploadLimiter,
  singleFile,
  assetPath(body("path")),
  validateRequest,
  asyncHandler(async (req, res) => {
    const out = await cms.uploadAsset({ path: req.body.path, file: req.file, actorId: req.user.id });
    res.status(201).json({ asset: out });
  })
);

router.delete(
  "/assets",
  assetPath(query("path")),
  validateRequest,
  asyncHandler(async (req, res) => {
    await cms.setAssetState({ path: req.query.path, state: null, actorId: req.user.id });
    res.status(200).json({ path: req.query.path, restored: true });
  })
);

// ── Actividades ──────────────────────────────────────────────────────────
const TYPE_VALIDATION = {
  Xperiencia: { create: xpV.createXperienciaValidation, update: xpV.updateXperienciaValidation },
  Xecreto: { create: xeV.createXecretoValidation, update: xeV.updateXecretoValidation },
  Xelfie: { create: [], update: [] },
  Event: { create: evV.createEventValidation, update: evV.updateEventValidation },
};
const runChains = async (req, chains) => {
  for (const c of chains.flat()) {
    // eslint-disable-next-line no-await-in-loop
    await c.run(req);
  }
};

router.get("/activities", asyncHandler(async (req, res) => res.status(200).json(await activities.list())));
router.get(
  "/activities/:id",
  param("id").isUUID(),
  validateRequest,
  asyncHandler(async (req, res) => res.status(200).json({ activity: await activities.get(req.params.id) }))
);

router.post(
  "/activities",
  body("type").isIn(activities.TYPES).withMessage(`type must be one of ${activities.TYPES.join(", ")}`),
  validateRequest,
  asyncHandler(async (req, res, next) => {
    await runChains(req, [actA.createActivityValidation, TYPE_VALIDATION[req.body.type].create]);
    next();
  }),
  validateRequest,
  asyncHandler(async (req, res) => {
    const activity = await activities.create({ type: req.body.type, data: req.body, actorId: req.user.id });
    res.status(201).json({ activity });
  })
);

router.put(
  "/activities/:id",
  param("id").isUUID(),
  validateRequest,
  asyncHandler(async (req, res, next) => {
    const current = await activities.get(req.params.id);
    req.activityType = current.type;
    await runChains(req, [actA.updateActivityValidation, TYPE_VALIDATION[current.type].update]);
    next();
  }),
  validateRequest,
  asyncHandler(async (req, res) => {
    const activity = await activities.update({ id: req.params.id, data: req.body, actorId: req.user.id });
    res.status(200).json({ activity });
  })
);

// ── Administradores ──────────────────────────────────────────────────────
router.get(
  "/users",
  query("q").optional().isString().isLength({ max: 120 }),
  query("role").optional().isIn(["user", "admin"]),
  validateRequest,
  asyncHandler(async (req, res) => {
    const { q, role } = matchedData(req, { locations: ["query"] });
    if (!role && (!q || q.trim().length < 2)) throw new BadRequestError("Escribe al menos 2 letras del correo");
    res.status(200).json(await users.search({ q, role }));
  })
);

router.put(
  "/users/:id/role",
  param("id").isUUID(),
  body("role").isIn(["user", "admin"]).withMessage("role must be user|admin"),
  validateRequest,
  asyncHandler(async (req, res) => {
    const user = await users.setRole({ userId: req.params.id, role: req.body.role, actorId: req.user.id });
    res.status(200).json({ user });
  })
);

// ── Historial ────────────────────────────────────────────────────────────
router.get(
  "/history",
  query("page").optional().isInt({ min: 1, max: 100000 }).toInt(),
  query("pageSize").optional().isInt({ min: 1, max: 100 }).toInt(),
  query("entity").optional().isIn(["content", "asset", "activity", "role", "house", "achievement"]),
  query("q").optional().isString().isLength({ max: 200 }),
  validateRequest,
  asyncHandler(async (req, res) => {
    const { page = 1, pageSize = 25, entity, q } = matchedData(req, { locations: ["query"] });
    const out = await audit.list({ page, pageSize, entity, q });
    out.items = out.items.map((it) => ({ ...it, revertible: revert.isRevertible(it) }));
    res.status(200).json(out);
  })
);

router.post(
  "/history/:id/revert",
  param("id").isUUID(),
  validateRequest,
  asyncHandler(async (req, res) => {
    res.status(200).json(await revert.revert(req.params.id, req.user.id));
  })
);

module.exports = router;
