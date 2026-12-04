// Genera la Response Headers Policy de CloudFront a partir de los headers de vercel.json,
// cambiando los dominios de Vercel/Render por los de AWS. Ver docs/ENTREGA-TI.md §9.
//
//   node scripts/aws-headers.mjs --api https://api.xafari.dominio.com --assets https://assets.xafari.dominio.com
//   node scripts/aws-headers.mjs … --json > rhp.json
//   aws cloudfront create-response-headers-policy --response-headers-policy-config file://rhp.json
//
// --api     URL del backend (la misma que VITE_API_URL). Va en connect-src.
// --assets  URL pública de las subidas de /admin (ASSETS_PUBLIC_BASE_URL del backend). Va en img-src, media-src y connect-src.
// --keep-vercel-blob  conserva *.public.blob.vercel-storage.com (solo mientras haya URLs viejas sin migrar).
// --name    nombre de la policy (default xafari-frontend-headers).
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : args[i + 1];
};
const origin = (name) => {
  const v = opt(name);
  if (!v) return null;
  let u;
  try {
    u = new URL(v);
  } catch {
    throw new Error(`--${name} no es una URL: ${v}`);
  }
  if (u.protocol !== "https:") throw new Error(`--${name} debe ser https (${v})`);
  return u.origin;
};

const api = origin("api");
const assets = origin("assets");
if (!api || !assets) {
  console.error("Uso: node scripts/aws-headers.mjs --api https://api.dominio --assets https://assets.dominio [--json] [--keep-vercel-blob]");
  process.exit(1);
}
const keepBlob = args.includes("--keep-vercel-blob");

const vercel = JSON.parse(readFileSync(new URL("../vercel.json", import.meta.url), "utf8"));
const global = vercel.headers.find((h) => h.source === "/(.*)").headers;
const header = (k) => global.find((h) => h.key.toLowerCase() === k.toLowerCase())?.value;

const VENDOR = /^https:\/\/\*\.(public\.blob\.vercel-storage\.com|onrender\.com)$/;
const add = {
  "img-src": [assets],
  "media-src": [assets],
  "connect-src": [api, assets],
};
const csp = header("Content-Security-Policy")
  .split(";")
  .map((d) => d.trim())
  .filter(Boolean)
  .map((d) => {
    const [name, ...srcs] = d.split(/\s+/);
    let out = srcs.filter((s) => !(VENDOR.test(s) && !(keepBlob && s.includes("vercel-storage"))));
    for (const s of add[name] || []) if (!out.includes(s)) out.push(s);
    return [name, ...out].join(" ");
  })
  .join("; ");

const hsts = header("Strict-Transport-Security");
const maxAge = Number((hsts.match(/max-age=(\d+)/) || [])[1]);

const config = {
  Name: opt("name") || "xafari-frontend-headers",
  Comment: "Xafari: mismos headers que frontend/vercel.json, con dominios de AWS",
  SecurityHeadersConfig: {
    ContentSecurityPolicy: { Override: true, ContentSecurityPolicy: csp },
    FrameOptions: { Override: true, FrameOption: header("X-Frame-Options") },
    ContentTypeOptions: { Override: true },
    ReferrerPolicy: { Override: true, ReferrerPolicy: header("Referrer-Policy") },
    StrictTransportSecurity: {
      Override: true,
      AccessControlMaxAgeSec: maxAge,
      IncludeSubdomains: /includeSubDomains/i.test(hsts),
      Preload: /preload/i.test(hsts),
    },
  },
  CustomHeadersConfig: {
    Quantity: 1,
    Items: [{ Header: "Permissions-Policy", Value: header("Permissions-Policy"), Override: true }],
  },
};

if (csp.length > 1783) console.error(`Aviso: la CSP mide ${csp.length} caracteres; CloudFront acepta hasta 1783.`);

if (args.includes("--json")) {
  console.log(JSON.stringify(config, null, 2));
} else {
  console.log(`Content-Security-Policy:\n${csp}\n`);
  console.log(`Strict-Transport-Security: ${hsts}`);
  console.log(`X-Frame-Options: ${header("X-Frame-Options")}`);
  console.log(`X-Content-Type-Options: nosniff`);
  console.log(`Referrer-Policy: ${header("Referrer-Policy")}`);
  console.log(`Permissions-Policy: ${header("Permissions-Policy")}`);
}
