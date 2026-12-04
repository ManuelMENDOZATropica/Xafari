import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { applyContentOverride } from "@/lib/contentOverrides";
import { Badge, Button, Empty, SectionHeader, Spinner, errorText, fmtDate, inputCls } from "./ui";
import { LANGS, LANG_LABELS, NAMESPACES, NS_LABELS, buildCatalog, placeholders } from "./localeCatalog";

const PAGE = 30;

/** Texto como lo vería el usuario: respeta saltos de línea y marca las variables {{x}}. */
function Rendered({ text }) {
  if (!text) return <span className="italic text-brown-600/70">(vacío)</span>;
  const parts = String(text).split(/(\{\{\s*[\w.-]+\s*\}\})/g);
  return (
    <span className="whitespace-pre-wrap">
      {parts.map((p, i) =>
        /^\{\{/.test(p) ? (
          <span key={i} className="mx-0.5 rounded bg-teal-50 px-1 font-mono text-[11px] text-teal-700" title="Variable: la app la reemplaza (nombre, número…)">
            {p.replace(/[{}\s]/g, "")}
          </span>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </span>
  );
}

function LangCell({ lang, original, override, draft, onDraft, onRestore, busy }) {
  const current = draft ?? override ?? original ?? "";
  const dirty = draft != null && draft !== (override ?? original ?? "");
  const phOrig = placeholders(original);
  const phNew = placeholders(current);
  const phMismatch = original != null && phOrig.join() !== phNew.join();
  const rows = Math.min(10, Math.max(2, Math.ceil(String(current).length / 60) + String(current).split("\n").length - 1));
  return (
    <div className={`flex min-w-0 flex-col gap-2 rounded-xl border p-3 ${dirty ? "border-gold-500 bg-gold-300/10" : override != null ? "border-green-500/60 bg-green-50" : "border-cream-300 bg-white"}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-brown-600">{LANG_LABELS[lang]}</span>
        <span className="flex gap-1">
          {override != null && <Badge tone="green">Modificado</Badge>}
          {dirty && <Badge tone="gold">Sin guardar</Badge>}
        </span>
      </div>
      <textarea
        className={`${inputCls} resize-y font-apercu`}
        rows={rows}
        value={current}
        onChange={(e) => onDraft(e.target.value)}
        aria-label={`Texto en ${LANG_LABELS[lang]}`}
      />
      {phMismatch && (
        <p className="rounded-lg bg-terra-400/15 px-2 py-1 text-xs text-terra-800">
          Ojo: el original usa {phOrig.length ? phOrig.join(", ") : "ninguna variable"} y este texto {phNew.length ? phNew.join(", ") : "ninguna"}. Las variables entre {"{{ }}"} deben quedarse igual.
        </p>
      )}
      <div className="text-xs text-brown-600">
        <span className="font-semibold">Vista previa: </span>
        <span className="text-green-950">
          <Rendered text={current} />
        </span>
      </div>
      {(override != null || dirty) && (
        <details className="text-xs text-brown-600">
          <summary className="cursor-pointer select-none">Texto original</summary>
          <div className="mt-1 rounded-lg bg-cream-200/60 p-2 text-green-950">
            {original == null ? <em>Sin traducción en este idioma (la app muestra el español).</em> : <Rendered text={original} />}
          </div>
        </details>
      )}
      <div className="flex justify-end gap-2">
        {dirty && (
          <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => onDraft(null)}>
            Descartar
          </Button>
        )}
        {override != null && (
          <Button variant="danger" className="!px-2 !py-1 text-xs" disabled={busy} onClick={onRestore}>
            Restaurar original
          </Button>
        )}
      </div>
    </div>
  );
}

export default function TextsSection({ confirm, toast, initialQuery = "" }) {
  const { entries, hidden } = useMemo(() => buildCatalog(), []);
  const [overrides, setOverrides] = useState(null); // {lang: {key: {value, updatedBy, updatedAt}}}
  const [ns, setNs] = useState("all");
  const [q, setQ] = useState(initialQuery);
  const [onlyModified, setOnlyModified] = useState(false);
  const [page, setPage] = useState(0);
  const [drafts, setDrafts] = useState({}); // "lang|key" → texto
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const rows = await api.get("/admin/content");
      const m = { es: {}, en: {}, pt: {} };
      rows.forEach((r) => {
        if (m[r.lang]) m[r.lang][r.key] = r;
      });
      setOverrides(m);
    } catch (err) {
      toast(`No se pudieron cargar los textos: ${errorText(err)}`, "error");
      setOverrides({ es: {}, en: {}, pt: {} });
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => setQ(initialQuery), [initialQuery]);
  useEffect(() => setPage(0), [ns, q, onlyModified]);

  const isModified = useCallback((key) => overrides && LANGS.some((l) => overrides[l][key]), [overrides]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return entries.filter((e) => {
      if (ns !== "all" && e.ns !== ns) return false;
      if (onlyModified && !isModified(e.key)) return false;
      if (!needle) return true;
      if (e.key.toLowerCase().includes(needle)) return true;
      return LANGS.some((l) => {
        const v = overrides?.[l][e.key]?.value ?? e.values[l];
        return v && v.toLowerCase().includes(needle);
      });
    });
  }, [entries, ns, q, onlyModified, overrides, isModified]);

  const counts = useMemo(() => {
    const c = { all: entries.length };
    NAMESPACES.forEach((n) => (c[n] = entries.filter((e) => e.ns === n).length));
    return c;
  }, [entries]);
  const modifiedCount = useMemo(() => (overrides ? entries.filter((e) => isModified(e.key)).length : 0), [entries, overrides, isModified]);

  const setDraft = (lang, key, v) =>
    setDrafts((d) => {
      const next = { ...d };
      if (v == null) delete next[`${lang}|${key}`];
      else next[`${lang}|${key}`] = v;
      return next;
    });

  const dirtyFor = (e) =>
    LANGS.filter((l) => {
      const d = drafts[`${l}|${e.key}`];
      return d != null && d !== (overrides?.[l][e.key]?.value ?? e.values[l] ?? "");
    });

  async function save(e) {
    const langs = dirtyFor(e);
    const empty = langs.filter((l) => !drafts[`${l}|${e.key}`].trim());
    if (empty.length) {
      toast(`El texto en ${empty.map((l) => LANG_LABELS[l]).join(", ")} está vacío. Usa "Restaurar original" si quieres el de fábrica.`, "error");
      return;
    }
    const ok = await confirm({
      title: "Guardar texto",
      confirmText: "Guardar y publicar",
      body: (
        <div className="space-y-3">
          <p>
            Se publica en la app en menos de un minuto. Clave: <code className="font-mono text-xs">{e.key}</code>
          </p>
          {langs.map((l) => (
            <div key={l} className="rounded-lg bg-white p-3">
              <div className="mb-1 text-xs font-bold uppercase text-brown-600">{LANG_LABELS[l]}</div>
              <div className="text-xs text-brown-600 line-through">
                <Rendered text={overrides?.[l][e.key]?.value ?? e.values[l] ?? ""} />
              </div>
              <div className="mt-1 text-sm">
                <Rendered text={drafts[`${l}|${e.key}`]} />
              </div>
            </div>
          ))}
        </div>
      ),
    });
    if (!ok) return;
    setBusy(true);
    try {
      for (const l of langs) {
        const value = drafts[`${l}|${e.key}`];
        await api.put("/admin/content", { lang: l, key: e.key, value });
        await applyContentOverride(l, e.key, value);
        setDraft(l, e.key, null);
      }
      toast("Texto guardado.");
      await load();
    } catch (err) {
      toast(`No se guardó: ${errorText(err)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  async function restore(e, lang) {
    const ok = await confirm({
      title: "Restaurar texto original",
      danger: true,
      confirmText: "Restaurar",
      body: (
        <div className="space-y-2">
          <p>
            {LANG_LABELS[lang]} de <code className="font-mono text-xs">{e.key}</code> vuelve a:
          </p>
          <div className="rounded-lg bg-white p-3">
            {e.values[lang] == null ? <em>(sin traducción: se mostrará el español)</em> : <Rendered text={e.values[lang]} />}
          </div>
          <p className="text-xs text-brown-600">Puedes deshacerlo desde Historial.</p>
        </div>
      ),
    });
    if (!ok) return;
    setBusy(true);
    try {
      await api.del(`/admin/content?lang=${lang}&key=${encodeURIComponent(e.key)}`);
      await applyContentOverride(lang, e.key, null);
      setDraft(lang, e.key, null);
      toast("Texto restaurado.");
      await load();
    } catch (err) {
      toast(`No se restauró: ${errorText(err)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  const pageItems = filtered.slice(page * PAGE, (page + 1) * PAGE);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));

  return (
    <div>
      <SectionHeader
        title="Textos"
        subtitle="Todo el copy de la app en español, inglés y portugués. Edita, revisa la vista previa y guarda: se publica sin redesplegar. Las palabras entre {{ }} son variables que la app llena sola."
      />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav className="flex flex-row flex-wrap gap-1 lg:flex-col" aria-label="Secciones de texto">
          {["all", ...NAMESPACES].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setNs(n)}
              className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left font-apercu text-sm ${ns === n ? "bg-green-950 text-cream-100" : "bg-transparent text-green-950 hover:bg-cream-200"}`}
            >
              <span>{n === "all" ? "Todos" : NS_LABELS[n]}</span>
              <span className="text-xs opacity-70">{counts[n]}</span>
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <input className={`${inputCls} max-w-md`} placeholder="Buscar por texto o clave…" value={q} onChange={(e) => setQ(e.target.value)} type="search" />
            <label className="flex items-center gap-2 text-sm text-green-950">
              <input type="checkbox" checked={onlyModified} onChange={(e) => setOnlyModified(e.target.checked)} className="h-4 w-4 accent-green-700" />
              Solo modificados ({modifiedCount})
            </label>
            <span className="text-xs text-brown-600">{filtered.length} textos</span>
          </div>
          {!overrides ? (
            <Spinner />
          ) : !filtered.length ? (
            <Empty>No hay textos con ese filtro.</Empty>
          ) : (
            <div className="space-y-4">
              {pageItems.map((e) => {
                const dirty = dirtyFor(e);
                return (
                  <article key={e.key} className="rounded-2xl border border-cream-300 bg-cream-200/40 p-4">
                    <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <Badge tone="teal">{NS_LABELS[e.ns]}</Badge>
                        <code className="truncate font-mono text-xs text-brown-800" title={e.key}>
                          {e.path}
                        </code>
                      </div>
                      <div className="flex items-center gap-2">
                        {LANGS.some((l) => overrides[l][e.key]) && (
                          <span className="text-[11px] text-brown-600">
                            {(() => {
                              const last = LANGS.map((l) => overrides[l][e.key]).filter(Boolean).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))[0];
                              return `Editado ${fmtDate(last.updatedAt)} · ${last.updatedBy || "—"}`;
                            })()}
                          </span>
                        )}
                        <Button disabled={!dirty.length || busy} onClick={() => save(e)}>
                          Guardar{dirty.length ? ` (${dirty.length})` : ""}
                        </Button>
                      </div>
                    </header>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                      {LANGS.map((l) => (
                        <LangCell
                          key={l}
                          lang={l}
                          original={e.values[l]}
                          override={overrides[l][e.key]?.value ?? null}
                          draft={drafts[`${l}|${e.key}`] ?? null}
                          onDraft={(v) => setDraft(l, e.key, v)}
                          onRestore={() => restore(e, l)}
                          busy={busy}
                        />
                      ))}
                    </div>
                  </article>
                );
              })}
              <div className="flex items-center justify-between pt-2 text-sm text-brown-600">
                <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                  Anterior
                </Button>
                <span>
                  Página {page + 1} de {pages}
                </span>
                <Button variant="secondary" disabled={page >= pages - 1} onClick={() => setPage((p) => p + 1)}>
                  Siguiente
                </Button>
              </div>
              {hidden > 0 && ns === "all" && (
                <p className="text-xs text-brown-600/80">
                  {hidden} claves repetidas entre archivos no se muestran porque la app usa la versión de otro archivo.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
