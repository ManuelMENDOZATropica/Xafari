import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { loadAssetOverrides } from "@/lib/assets";
import { loadContentOverrides } from "@/lib/contentOverrides";
import { Badge, Button, Empty, SectionHeader, Spinner, errorText, fmtDate, inputCls } from "./ui";
import { LANG_LABELS } from "./localeCatalog";
import { TYPE_LABELS } from "./constants";

const ENTITY = { content: "Texto", asset: "Imagen / sonido", activity: "Actividad", role: "Administrador", house: "Casa", achievement: "Logro" };
const ACTION = { create: "Creó", update: "Editó", restore: "Restauró original", revert: "Revirtió", delete: "Borró", role: "Cambió rol", "role-cli": "Cambió rol (consola)" };
const FIELD = {
  name: "Nombre", description: "Descripción", location: "Ubicación", isActive: "Activa", minAge: "Edad mín.", maxAge: "Edad máx.",
  houseId: "Casa", category: "Categoría", points: "Puntos", correctAnswer: "Respuesta", isValidable: "Valida respuesta", clues: "Pistas",
  startDate: "Desde", endDate: "Hasta",
};

const short = (v, n = 90) => {
  const s = v == null ? "—" : typeof v === "string" ? v : JSON.stringify(v);
  return s.length > n ? `${s.slice(0, n)}…` : s;
};
const isImg = (s) => s && /^image\//.test(s.contentType || "");

function What({ it }) {
  if (it.entity === "content") {
    const [lang, key] = [it.entityKey.split("|")[0], it.entityKey.slice(it.entityKey.indexOf("|") + 1)];
    return (
      <span>
        <code className="font-mono text-xs">{key}</code> <Badge>{LANG_LABELS[lang] || lang}</Badge>
      </span>
    );
  }
  if (it.entity === "asset") return <code className="font-mono text-xs">{it.entityKey}</code>;
  if (it.entity === "role") return <span>{(it.after || it.before)?.email || it.entityKey}</span>;
  if (it.entity === "activity") {
    const s = it.after || it.before || {};
    return (
      <span>
        <b>{s.name || it.entityKey}</b> {s.type && <span className="text-xs text-brown-600">({TYPE_LABELS[s.type] || s.type})</span>}
      </span>
    );
  }
  return <span>{(it.after || it.before)?.name || it.entityKey}</span>;
}

function Detail({ it }) {
  const { before: b, after: a } = it;
  if (it.entity === "content") {
    return (
      <div className="space-y-1 text-xs">
        <div className="text-brown-600 line-through">{b ? short(b.value, 160) : "(original de la app)"}</div>
        <div className="text-green-950">{a ? short(a.value, 160) : "(original de la app)"}</div>
      </div>
    );
  }
  if (it.entity === "asset") {
    const img = (s) =>
      s ? (
        isImg(s) ? (
          <img src={s.url} alt="" className="h-12 w-12 rounded border border-cream-300 bg-white object-contain" />
        ) : (
          <a href={s.url} target="_blank" rel="noreferrer" className="text-xs underline">
            audio
          </a>
        )
      ) : (
        <img src={it.entityKey} alt="" className="h-12 w-12 rounded border border-cream-300 bg-white object-contain" title="Original" />
      );
    return (
      <div className="flex items-center gap-2 text-xs text-brown-600">
        {img(b)} → {img(a)}
      </div>
    );
  }
  if (it.entity === "role") return <span className="text-xs">{`${b?.role || "?"} → ${a?.role || "?"}`}</span>;
  if (it.entity === "activity" && b && a) {
    const changed = Object.keys(FIELD).filter((k) => JSON.stringify(b[k]) !== JSON.stringify(a[k]));
    if (!changed.length) return <span className="text-xs text-brown-600">Sin cambios</span>;
    return (
      <ul className="space-y-0.5 text-xs">
        {changed.map((k) => (
          <li key={k}>
            <b>{FIELD[k]}:</b> <span className="text-brown-600 line-through">{short(b[k], 40)}</span> → {short(a[k], 40)}
          </li>
        ))}
      </ul>
    );
  }
  return <span className="text-xs text-brown-600">{a ? "Creada" : "Borrada"}</span>;
}

export default function HistorySection({ toast, confirm }) {
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [entity, setEntity] = useState("");

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ page: String(page), pageSize: "25" });
      if (entity) qs.set("entity", entity);
      setData(await api.get(`/admin/history?${qs}`));
    } catch (err) {
      toast(`No se pudo cargar el historial: ${errorText(err)}`, "error");
      setData({ items: [], total: 0, page: 1, pageSize: 25 });
    }
  }, [page, entity, toast]);
  useEffect(() => {
    load();
  }, [load]);

  async function revert(it) {
    const ok = await confirm({
      title: "Revertir cambio",
      confirmText: "Revertir",
      body: (
        <div className="space-y-2">
          <p>
            {ENTITY[it.entity]} <What it={it} /> vuelve a como estaba antes de este cambio ({fmtDate(it.createdAt)}).
          </p>
          {it.entity === "activity" && it.action === "create" && <p>Como fue una creación, la actividad se desactiva.</p>}
          <p className="text-xs text-brown-600">El revertir también queda en el historial.</p>
        </div>
      ),
    });
    if (!ok) return;
    try {
      await api.post(`/admin/history/${it.id}/revert`);
      toast("Cambio revertido.");
      if (it.entity === "asset") loadAssetOverrides({ force: true });
      if (it.entity === "content") loadContentOverrides(it.entityKey.split("|")[0]);
      load();
    } catch (err) {
      const last = err.status === 409 && /last_admin/.test(err.data?.error || "");
      toast(last ? "No se puede: dejaría la app sin administradores." : `No se revirtió: ${errorText(err)}`, "error");
    }
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <SectionHeader title="Historial" subtitle="Cada cambio hecho desde el panel: quién, qué y cuándo. Revertir regresa ese elemento a como estaba antes del cambio.">
        <select
          className={`${inputCls.replace("w-full", "w-auto")}`}
          value={entity}
          onChange={(e) => {
            setEntity(e.target.value);
            setPage(1);
          }}
          aria-label="Filtrar"
        >
          <option value="">Todo</option>
          {Object.entries(ENTITY).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </SectionHeader>
      {!data ? (
        <Spinner />
      ) : !data.items.length ? (
        <Empty>Todavía no hay cambios.</Empty>
      ) : (
        <>
          <div className="overflow-x-auto rounded-2xl border border-cream-300 bg-white">
            <table className="w-full min-w-[860px] text-left text-sm">
              <thead className="bg-cream-200/70 text-xs uppercase tracking-wide text-brown-600">
                <tr>
                  <th className="px-4 py-3">Cuándo</th>
                  <th className="px-4 py-3">Quién</th>
                  <th className="px-4 py-3">Qué</th>
                  <th className="px-4 py-3">Cambio</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {data.items.map((it) => (
                  <tr key={it.id} className="border-t border-cream-200 align-top">
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-brown-600">{fmtDate(it.createdAt)}</td>
                    <td className="px-4 py-3 text-xs">{it.actor ? it.actor.email || "usuario borrado" : "consola"}</td>
                    <td className="px-4 py-3">
                      <div className="mb-1 flex flex-wrap items-center gap-1">
                        <Badge tone={it.action === "revert" ? "gold" : it.action === "restore" || it.action === "delete" ? "red" : "green"}>{ACTION[it.action] || it.action}</Badge>
                        <span className="text-xs text-brown-600">{ENTITY[it.entity] || it.entity}</span>
                      </div>
                      <What it={it} />
                    </td>
                    <td className="max-w-[340px] px-4 py-3">
                      <Detail it={it} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {it.revertible && (
                        <Button variant="secondary" className="!py-1" onClick={() => revert(it)}>
                          Revertir
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between text-sm text-brown-600">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Más recientes
            </Button>
            <span>
              Página {page} de {pages} · {data.total} cambios
            </span>
            <Button variant="secondary" disabled={page >= pages} onClick={() => setPage((p) => p + 1)}>
              Anteriores
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
