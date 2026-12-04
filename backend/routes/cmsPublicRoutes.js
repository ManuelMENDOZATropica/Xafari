// Públicos y cacheables unos segundos: el front los pide al arrancar.
// GET /content/overrides?lang=es → {"home:welcome": "…"}
// GET /assets/overrides          → {"/guardianes/mono.webp": "https://…"}
const express = require("express");
const { query } = require("express-validator");
const cms = require("../services/cmsService");
const cmsConfig = require("../config/cms");
const { validateRequest, asyncHandler } = require("../middleware/validateRequest");

const cache = (res) =>
  res.set(
    "Cache-Control",
    `public, max-age=${Math.min(15, cmsConfig.OVERRIDES_CACHE_SECONDS)}, s-maxage=${cmsConfig.OVERRIDES_CACHE_SECONDS}, stale-while-revalidate=120`
  );

const content = express.Router();
content.get(
  "/overrides",
  query("lang").isIn(cmsConfig.LANGS).withMessage(`lang must be one of ${cmsConfig.LANGS.join(", ")}`),
  validateRequest,
  asyncHandler(async (req, res) => {
    cache(res).status(200).json(await cms.publicContent(req.query.lang));
  })
);

const assets = express.Router();
assets.get(
  "/overrides",
  asyncHandler(async (req, res) => {
    cache(res).status(200).json(await cms.publicAssets());
  })
);

module.exports = { content, assets };
