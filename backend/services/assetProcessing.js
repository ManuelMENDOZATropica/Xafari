// Valida y normaliza lo que sube el admin. Nunca se guarda el archivo tal cual llegó:
// - Imágenes png/jpg/webp: sharp verifica que sean imágenes reales y las re-codifica a WebP
//   (conserva transparencia, quita metadatos/EXIF).
// - SVG: se revisa con una lista de bloqueo estricta (sin script, foreignObject, on*, href
//   externos, DOCTYPE/ENTITY, url() externas…) y además SE RASTERIZA a WebP. Nunca se sirve
//   un SVG subido, así que aunque algo se colara no se ejecuta en el navegador.
// - Audio mp3/m4a: se valida por firma de bytes (no por la extensión ni el mimetype del cliente).
const sharp = require("sharp");
const cms = require("../config/cms");
const { BadRequestError, HttpError } = require("../utils/errors");

const MAX_PIXELS = 50 * 1000 * 1000;
const SVG_MAX_SIDE = 2048;

const tooBig = (max) => new HttpError(413, `archivo_muy_grande (máx. ${Math.round(max / 1024 / 1024)} MB)`);

function looksLikeSvg(buf) {
  const head = buf.subarray(0, 1024).toString("utf8").replace(/^﻿/, "").trimStart().toLowerCase();
  return head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"));
}

// Devuelve el motivo del rechazo o null si el SVG pasa.
function unsafeSvgReason(text) {
  const t = text.toLowerCase();
  const rules = [
    [/<!doctype|<!entity/, "doctype/entity"],
    [/<script/, "script"],
    [/<foreignobject/, "foreignObject"],
    [/<(iframe|embed|object|audio|video|use\s[^>]*href\s*=\s*["'](?!#))/, "elemento no permitido"],
    [/\son[a-z]+\s*=/, "atributo on*"],
    [/javascript:|vbscript:/, "javascript:"],
    [/href\s*=\s*["']\s*(?!#|data:image\/(png|jpeg|webp|gif);base64,)/, "href externo"],
    [/url\(\s*["']?\s*(?!#)/, "url() externa"],
    [/@import/, "@import"],
  ];
  for (const [re, why] of rules) if (re.test(t)) return why;
  if (!/<svg[\s>]/.test(t)) return "no es SVG";
  return null;
}

async function processSvg(buffer) {
  const reason = unsafeSvgReason(buffer.toString("utf8"));
  if (reason) throw new BadRequestError(`svg_no_permitido: ${reason}`);
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_PIXELS }).metadata();
  } catch (_) {
    throw new BadRequestError("imagen_invalida");
  }
  const longest = Math.max(meta.width || 0, meta.height || 0) || 512;
  // Rasteriza a ~2x su tamaño nominal (mín. 512, máx. 2048 px por lado).
  const target = Math.min(SVG_MAX_SIDE, Math.max(512, longest * 2));
  const density = Math.min(2400, Math.max(1, Math.round((72 * target) / longest)));
  const out = await sharp(buffer, { density, limitInputPixels: MAX_PIXELS })
    .resize({ width: SVG_MAX_SIDE, height: SVG_MAX_SIDE, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 92, alphaQuality: 100 })
    .toBuffer({ resolveWithObject: true });
  return out;
}

async function processRaster(buffer) {
  let meta;
  try {
    meta = await sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: "error" }).metadata();
  } catch (_) {
    throw new BadRequestError("imagen_invalida");
  }
  if (!["png", "jpeg", "webp"].includes(meta.format)) {
    throw new BadRequestError("formato_no_soportado (usa PNG, JPG, WebP o SVG)");
  }
  try {
    return await sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: "error" })
      .rotate() // respeta la orientación EXIF y luego la descarta
      .webp({ quality: 90, alphaQuality: 100, effort: 4 })
      .toBuffer({ resolveWithObject: true });
  } catch (_) {
    throw new BadRequestError("imagen_invalida");
  }
}

function audioType(buf) {
  if (buf.length < 12) return null;
  if (buf.subarray(0, 3).toString("latin1") === "ID3") return { contentType: "audio/mpeg", ext: "mp3" };
  if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) return { contentType: "audio/mpeg", ext: "mp3" };
  if (buf.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("latin1");
    if (/^(M4A |M4B |mp4[12]|isom|iso[2-6]|dash)$/.test(brand)) return { contentType: "audio/mp4", ext: "m4a" };
  }
  return null;
}

/**
 * @param {{buffer: Buffer, kind: "image"|"audio"}} input  kind = tipo del asset original.
 * @returns {Promise<{buffer, contentType, ext, bytes, width, height}>}
 */
exports.process = async ({ buffer, kind }) => {
  if (!buffer || !buffer.length) throw new BadRequestError("archivo_requerido");
  if (kind === "audio") {
    if (buffer.length > cms.AUDIO_MAX_BYTES) throw tooBig(cms.AUDIO_MAX_BYTES);
    const t = audioType(buffer);
    if (!t) throw new BadRequestError("audio_invalido (usa MP3 o M4A)");
    return { buffer, ...t, bytes: buffer.length, width: null, height: null };
  }
  if (buffer.length > cms.IMAGE_MAX_BYTES) throw tooBig(cms.IMAGE_MAX_BYTES);
  const { data, info } = looksLikeSvg(buffer) ? await processSvg(buffer) : await processRaster(buffer);
  return { buffer: data, contentType: "image/webp", ext: "webp", bytes: data.length, width: info.width, height: info.height };
};

exports.unsafeSvgReason = unsafeSvgReason;
