import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { setAssetOverride } from "@/lib/assets";
import manifest from "@/data/assetsManifest.json";
import { Badge, Button, Empty, Modal, SectionHeader, Spinner, errorText, fmtBytes, fmtDate, inputCls } from "./ui";

// Vercel corta los cuerpos de petición en ~4.5 MB: imágenes más pesadas se re-comprimen en el navegador.
const SAFE_UPLOAD_BYTES = 4 * 1024 * 1024;
const IMAGE_ACCEPT = "image/png,image/jpeg,image/webp,image/svg+xml,.svg";
const AUDIO_ACCEPT = "audio/mpeg,audio/mp4,audio/x-m4a,.mp3,.m4a";

const CHECKER =
  "bg-[length:16px_16px] bg-[linear-gradient(45deg,#efdab4_25%,transparent_25%),linear-gradient(-45deg,#efdab4_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#efdab4_75%),linear-gradient(-45deg,transparent_75%,#efdab4_75%)] bg-[position:0_0,0_8px,8px_-8px,-8px_0] bg-white";

const fileName = (p) => p.split("/").pop();

function readImageSize(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

async function shrinkIfNeeded(file) {
  if (file.size <= SAFE_UPLOAD_BYTES || !/^image\/(png|jpeg|webp)$/.test(file.type)) return file;
  const bmp = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  canvas.getContext("2d").drawImage(bmp, 0, 0);
  for (const q of [0.92, 0.85, 0.75]) {
    const blob = await new Promise((r) => canvas.toBlob(r, "image/webp", q));
    if (blob && blob.size <= SAFE_UPLOAD_BYTES) return new File([blob], file.name.replace(/\.\w+$/, ".webp"), { type: "image/webp" });
  }
  return file;
}

/** Compara medidas del nuevo con el original. */
function sizeCheck(orig, next) {
  if (!orig?.width || !next?.width) return null;
  if (orig.width === next.width && orig.height === next.height) return { tone: "ok", text: "Mismas medidas que el original." };
  const r1 = orig.width / orig.height;
  const r2 = next.width / next.height;
  if (Math.abs(r1 - r2) / r1 > 0.01) {
    return {
      tone: "bad",
      text: `La proporción no coincide: el original es ${orig.width}×${orig.height} y el nuevo ${next.width}×${next.height}. Se verá deformado o recortado.`,
    };
  }
  const scale = next.width / orig.width;
  if (scale < 1) return { tone: "warn", text: `Misma proporción pero más chico (${next.width}×${next.height}): puede verse borroso.` };
  return { tone: "warn", text: `Misma proporción, más grande (${next.width}×${next.height}). Se verá bien; pesa más.` };
}

function Thumb({ src, type, className = "" }) {
  if (type === "audio") {
    return <div className={`flex items-center justify-center bg-green-950 text-4xl text-cream-100 ${className}`}>♪</div>;
  }
  return (
    <div className={`flex items-center justify-center overflow-hidden ${CHECKER} ${className}`}>
      <img src={src} alt="" loading="lazy" className="max-h-full max-w-full object-contain" />
    </div>
  );
}

function Preview({ label, src, type, dims, extra }) {
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <figcaption className="flex items-center justify-between text-xs font-bold uppercase tracking-wide text-brown-600">
        <span>{label}</span>
        {dims && <span className="font-normal normal-case">{dims}</span>}
      </figcaption>
      {src ? (
        type === "audio" ? (
          <audio controls src={src} className="w-full" preload="none" />
        ) : (
          <div className={`flex h-64 items-center justify-center rounded-xl border border-cream-300 ${CHECKER}`}>
            <img src={src} alt={label} className="h-full w-full object-contain p-3" />
          </div>
        )
      ) : (
        <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-cream-500 text-sm text-brown-600">—</div>
      )}
      {extra}
    </figure>
  );
}

function AssetEditor({ item, override, onClose, onChanged, confirm, toast }) {
  const [file, setFile] = useState(null);
  const [fileUrl, setFileUrl] = useState(null);
  const [fileDims, setFileDims] = useState(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const inputRef = useRef(null);
  const isAudio = item.type === "audio";

  useEffect(() => () => fileUrl && URL.revokeObjectURL(fileUrl), [fileUrl]);

  async function pick(f) {
    if (!f) return;
    const okType = isAudio ? /\.(mp3|m4a)$/i.test(f.name) || /^audio\//.test(f.type) : /^image\/(png|jpeg|webp|svg\+xml)$/.test(f.type) || /\.svg$/i.test(f.name);
    if (!okType) {
      toast(isAudio ? "Usa un archivo MP3 o M4A." : "Usa una imagen PNG, JPG, WebP o SVG.", "error");
      return;
    }
    const max = isAudio ? 5 : 8;
    if (f.size > max * 1024 * 1024) {
      toast(`El archivo pesa ${fmtBytes(f.size)}; el máximo es ${max} MB.`, "error");
      return;
    }
    const url = URL.createObjectURL(f);
    setFile(f);
    setFileUrl(url);
    setFileDims(isAudio ? null : await readImageSize(url));
  }

  const check = !isAudio ? sizeCheck(item, fileDims) : null;

  async function upload() {
    const ok = await confirm({
      title: "Reemplazar archivo",
      confirmText: "Reemplazar y publicar",
      danger: check?.tone === "bad",
      body: (
        <div className="space-y-2">
          <p>
            <b>{fileName(item.path)}</b> se reemplaza en la app (los usuarios lo ven en menos de un minuto).
          </p>
          {check && check.tone !== "ok" && <p className={check.tone === "bad" ? "text-terra-800" : "text-gold-700"}>{check.text}</p>}
          {!isAudio && <p className="text-xs text-brown-600">Se guarda como WebP (conserva la transparencia). Los SVG se convierten a imagen.</p>}
          <p className="text-xs text-brown-600">Puedes deshacerlo con "Restaurar original" o desde Historial.</p>
        </div>
      ),
    });
    if (!ok) return;
    setBusy(true);
    try {
      const toSend = isAudio ? file : await shrinkIfNeeded(file);
      const fd = new FormData();
      fd.append("path", item.path);
      fd.append("file", toSend, toSend.name);
      const res = await api.post("/admin/assets", fd, { timeout: 90000 });
      setAssetOverride(item.path, res.asset.url);
      toast("Archivo reemplazado.");
      setFile(null);
      setFileUrl(null);
      setFileDims(null);
      onChanged();
    } catch (err) {
      toast(`No se subió: ${errorText(err)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    const ok = await confirm({
      title: "Restaurar original",
      danger: true,
      confirmText: "Restaurar",
      body: (
        <p>
          <b>{fileName(item.path)}</b> vuelve al archivo original de la app.
        </p>
      ),
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.del(`/admin/assets?path=${encodeURIComponent(item.path)}`);
      setAssetOverride(item.path, null);
      toast("Original restaurado.");
      onChanged();
    } catch (err) {
      toast(`No se restauró: ${errorText(err)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  const origDims = item.width ? `${item.width}×${item.height} px` : null;
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={fileName(item.path)}
      footer={
        <>
          {override && (
            <Button variant="danger" disabled={busy} onClick={restore} className="mr-auto">
              Restaurar original
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            Cerrar
          </Button>
          <Button disabled={!file || busy} onClick={upload}>
            {busy ? "Subiendo…" : "Reemplazar"}
          </Button>
        </>
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-brown-600">
        <Badge tone="teal">{item.category}</Badge>
        <code className="font-mono text-xs">{item.path}</code>
        {origDims && (
          <span>
            Medidas recomendadas: <b className="text-green-950">{origDims}</b>
          </span>
        )}
      </div>
      {item.note && <p className="mb-4 rounded-xl border border-gold-500/40 bg-gold-300/20 px-4 py-3 text-sm text-brown-950">{item.note}</p>}

      <div className={`grid grid-cols-1 gap-4 ${override ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        <Preview label="Original" src={item.path} type={item.type} dims={origDims} />
        {override && (
          <Preview
            label="Actual (reemplazo)"
            src={override.url}
            type={item.type}
            dims={override.width ? `${override.width}×${override.height} px` : fmtBytes(override.bytes)}
            extra={<span className="text-xs text-brown-600">{`${fmtDate(override.updatedAt)} · ${override.updatedBy || "—"}`}</span>}
          />
        )}
        <div className="flex min-w-0 flex-col gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-brown-600">Nuevo</span>
          <div
            role="button"
            tabIndex={0}
            onClick={() => inputRef.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDrag(true);
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDrag(false);
              pick(e.dataTransfer.files?.[0]);
            }}
            className={`flex h-64 cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed text-center text-sm transition-colors ${
              drag ? "border-green-700 bg-green-50" : "border-cream-500 bg-white hover:border-green-700"
            } ${fileUrl && !isAudio ? CHECKER : ""}`}
          >
            {fileUrl && !isAudio ? (
              <img src={fileUrl} alt="Vista previa del nuevo archivo" className="h-full w-full object-contain p-3" />
            ) : (
              <>
                <span className="text-3xl text-green-700">↑</span>
                <span className="px-4 text-green-950">{file ? file.name : "Arrastra aquí el archivo o haz clic para elegirlo"}</span>
                <span className="text-xs text-brown-600">{isAudio ? "MP3 o M4A · máx. 5 MB" : "PNG, JPG, WebP o SVG · máx. 8 MB"}</span>
              </>
            )}
          </div>
          {file && isAudio && <audio controls src={fileUrl} className="w-full" />}
          {file && (
            <span className="text-xs text-brown-600">
              {file.name} · {fmtBytes(file.size)}
              {fileDims ? ` · ${fileDims.width}×${fileDims.height} px` : ""}
            </span>
          )}
          {check && (
            <p
              className={`rounded-lg px-3 py-2 text-xs ${
                check.tone === "ok" ? "bg-green-50 text-green-900" : check.tone === "bad" ? "bg-terra-400/15 text-terra-800" : "bg-gold-300/25 text-brown-950"
              }`}
            >
              {check.text}
            </p>
          )}
          <input ref={inputRef} type="file" hidden accept={isAudio ? AUDIO_ACCEPT : IMAGE_ACCEPT} onChange={(e) => pick(e.target.files?.[0])} />
        </div>
      </div>
    </Modal>
  );
}

export default function AssetsSection({ confirm, toast }) {
  const [overrides, setOverrides] = useState(null);
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [onlyReplaced, setOnlyReplaced] = useState(false);
  const [open, setOpen] = useState(null);

  const load = useCallback(async () => {
    try {
      const rows = await api.get("/admin/assets");
      setOverrides(Object.fromEntries(rows.map((r) => [r.path, r])));
    } catch (err) {
      toast(`No se pudieron cargar los archivos: ${errorText(err)}`, "error");
      setOverrides({});
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const categories = useMemo(() => {
    const m = new Map();
    manifest.forEach((a) => m.set(a.category, (m.get(a.category) || 0) + 1));
    return [...m.entries()];
  }, []);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return manifest.filter(
      (a) => (cat === "all" || a.category === cat) && (!needle || a.path.toLowerCase().includes(needle)) && (!onlyReplaced || overrides?.[a.path])
    );
  }, [cat, q, onlyReplaced, overrides]);

  const grouped = useMemo(() => {
    const m = new Map();
    list.forEach((a) => {
      if (!m.has(a.category)) m.set(a.category, []);
      m.get(a.category).push(a);
    });
    return [...m.entries()];
  }, [list]);

  const replacedCount = overrides ? Object.keys(overrides).length : 0;

  return (
    <div>
      <SectionHeader
        title="Imágenes y sonidos"
        subtitle="Reemplaza cualquier imagen, ícono o sonido de la app. Usa las mismas medidas del original: muchas piezas (caras, Guardianes, capas del árbol) se acomodan por su lienzo."
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCat("all")}
          className={`rounded-full px-3 py-1.5 font-apercu text-sm ${cat === "all" ? "bg-green-950 text-cream-100" : "bg-white text-green-950 hover:bg-cream-200"}`}
        >
          Todo ({manifest.length})
        </button>
        {categories.map(([c, n]) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`rounded-full px-3 py-1.5 font-apercu text-sm ${cat === c ? "bg-green-950 text-cream-100" : "bg-white text-green-950 hover:bg-cream-200"}`}
          >
            {c} ({n})
          </button>
        ))}
      </div>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <input className={`${inputCls} max-w-sm`} placeholder="Buscar por nombre de archivo…" value={q} onChange={(e) => setQ(e.target.value)} type="search" />
        <label className="flex items-center gap-2 text-sm text-green-950">
          <input type="checkbox" checked={onlyReplaced} onChange={(e) => setOnlyReplaced(e.target.checked)} className="h-4 w-4 accent-green-700" />
          Solo reemplazados ({replacedCount})
        </label>
      </div>

      {!overrides ? (
        <Spinner />
      ) : !list.length ? (
        <Empty>No hay archivos con ese filtro.</Empty>
      ) : (
        <div className="space-y-8">
          {grouped.map(([c, items]) => (
            <section key={c}>
              <h3 className="mb-3 font-volume text-xl text-green-950">{c}</h3>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6">
                {items.map((a) => {
                  const o = overrides[a.path];
                  return (
                    <button
                      key={a.path}
                      type="button"
                      onClick={() => setOpen(a)}
                      className={`group flex flex-col overflow-hidden rounded-xl border bg-white p-0 text-left font-apercu transition-shadow hover:shadow-md ${o ? "border-green-500" : "border-cream-300"}`}
                    >
                      <Thumb src={o ? o.url : a.path} type={a.type} className="h-32 w-full" />
                      <div className="flex flex-col gap-1 p-2">
                        <span className="truncate text-xs font-semibold text-green-950" title={a.path}>
                          {fileName(a.path)}
                        </span>
                        <span className="flex items-center justify-between gap-1 text-[11px] text-brown-600">
                          <span>{a.width ? `${a.width}×${a.height}` : a.ext.toUpperCase()}</span>
                          {o && <Badge tone="green">Reemplazado</Badge>}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
      {open && (
        <AssetEditor
          item={open}
          override={overrides?.[open.path] || null}
          onClose={() => setOpen(null)}
          onChanged={load}
          confirm={confirm}
          toast={toast}
        />
      )}
    </div>
  );
}
