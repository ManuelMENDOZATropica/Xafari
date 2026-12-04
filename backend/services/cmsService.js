// Textos y assets editables desde el panel. Cada cambio queda en audit_log.
const database = require("../config/database");
const { ContentOverride, AssetOverride, User } = require("../models");
const audit = require("./auditService");
const storage = require("./storage");
const processing = require("./assetProcessing");
const cms = require("../config/cms");
const { BadRequestError, ResourceNotFoundError } = require("../utils/errors");

// ── Textos ────────────────────────────────────────────────────────────────
const contentState = (row) => (row ? { value: row.value } : null);

exports.publicContent = async (lang) => {
  const rows = await ContentOverride.findAll({ where: { lang }, attributes: ["key", "value"], order: [["key", "ASC"]] });
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
};

async function emails(ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return {};
  const users = await User.findAll({ where: { id: list }, attributes: ["id", "email"] });
  return Object.fromEntries(users.map((u) => [u.id, u.email]));
}

exports.listContent = async (lang) => {
  const rows = await ContentOverride.findAll({ where: lang ? { lang } : {}, order: [["key", "ASC"], ["lang", "ASC"]] });
  const by = await emails(rows.map((r) => r.updatedBy));
  return rows.map((r) => ({ lang: r.lang, key: r.key, value: r.value, updatedBy: by[r.updatedBy] || null, updatedAt: r.updatedAt }));
};

/** Crea/edita (value string) o restaura al original (value null). Devuelve la fila o null. */
exports.setContent = ({ lang, key, value, actorId, revertOf, action }) =>
  database.transaction(async (transaction) => {
    const row = await ContentOverride.findOne({ where: { lang, key }, transaction });
    const before = contentState(row);
    let after = null;
    let result = null;
    if (value === null) {
      if (!row) throw new ResourceNotFoundError("Ese texto ya es el original");
      await row.destroy({ transaction });
    } else {
      if (row && row.value === value) return row; // sin cambios: no ensucia el historial
      result = row
        ? await row.update({ value, updatedBy: actorId }, { transaction })
        : await ContentOverride.create({ lang, key, value, updatedBy: actorId }, { transaction });
      after = { value };
    }
    await audit.record(
      { actorId, action: action || (value === null ? "restore" : row ? "update" : "create"), entity: "content", entityKey: `${lang}|${key}`, before, after, revertOf },
      { transaction }
    );
    return result;
  });

// ── Assets ────────────────────────────────────────────────────────────────
const ASSET_FIELDS = ["url", "contentType", "bytes", "width", "height"];
const assetState = (row) => (row ? Object.fromEntries(ASSET_FIELDS.map((k) => [k, row[k]])) : null);

exports.publicAssets = async () => {
  const rows = await AssetOverride.findAll({ attributes: ["path", "url"], order: [["path", "ASC"]] });
  return Object.fromEntries(rows.map((r) => [r.path, r.url]));
};

exports.listAssets = async () => {
  const rows = await AssetOverride.findAll({ order: [["path", "ASC"]] });
  const by = await emails(rows.map((r) => r.updatedBy));
  return rows.map((r) => ({ path: r.path, ...assetState(r), updatedBy: by[r.updatedBy] || null, updatedAt: r.updatedAt }));
};

/** Guarda un estado de asset ({url,...} o null = original) y lo registra. */
exports.setAssetState = ({ path, state, actorId, revertOf, action }) =>
  database.transaction(async (transaction) => {
    const row = await AssetOverride.findOne({ where: { path }, transaction });
    const before = assetState(row);
    let result = null;
    if (state === null) {
      if (!row) throw new ResourceNotFoundError("Ese archivo ya es el original");
      await row.destroy({ transaction });
    } else {
      const data = { ...Object.fromEntries(ASSET_FIELDS.map((k) => [k, state[k] ?? null])), updatedBy: actorId };
      result = row ? await row.update(data, { transaction }) : await AssetOverride.create({ path, ...data }, { transaction });
    }
    await audit.record(
      { actorId, action: action || (state === null ? "restore" : row ? "update" : "create"), entity: "asset", entityKey: path, before, after: state === null ? null : assetState(result), revertOf },
      { transaction }
    );
    return result;
  });

exports.uploadAsset = async ({ path, file, actorId }) => {
  const kind = cms.assetKind(path);
  if (!kind) throw new BadRequestError("Ruta de asset no válida");
  if (!file) throw new BadRequestError("archivo_requerido");
  const out = await processing.process({ buffer: file.buffer, kind });
  const url = await storage.save({ buffer: out.buffer, contentType: out.contentType, ext: out.ext, originalPath: path });
  const row = await exports.setAssetState({
    path,
    state: { url, contentType: out.contentType, bytes: out.bytes, width: out.width, height: out.height },
    actorId,
  });
  return { path, ...assetState(row) };
};
