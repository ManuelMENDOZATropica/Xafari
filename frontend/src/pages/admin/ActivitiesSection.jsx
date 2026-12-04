import { useCallback, useEffect, useMemo, useState } from "react";
import i18n from "@/i18n";
import { api } from "@/lib/api";
import { XPERIENCIAS } from "@/data/xperiencias";
import { Badge, Button, Empty, Field, Modal, SectionHeader, Spinner, errorText, inputCls } from "./ui";

import { TYPE_LABELS } from "./constants";
const TYPES = Object.keys(TYPE_LABELS);
// Mismas categorías que backend/config/guardianes.js (vacío = se deduce del tipo).
const CATEGORIES = ["Hospedaje", "Xperiencia", "Restaurante", "Xelfie", "Parque", "Farming", "Xecreto", "Especial"];

const toLocalInput = (d) => {
  if (!d) return "";
  const x = new Date(d);
  const pad = (n) => String(n).padStart(2, "0");
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}T${pad(x.getHours())}:${pad(x.getMinutes())}`;
};

const EMPTY = {
  type: "Xperiencia",
  name: "",
  description: "",
  location: "",
  houseId: "",
  category: "",
  points: "",
  minAge: "",
  maxAge: "",
  isActive: true,
  correctAnswer: "a",
  isValidable: true,
  clues: [{ text: "", correctAnswer: "" }],
  startDate: "",
  endDate: "",
};

function fromActivity(a) {
  return {
    ...EMPTY,
    ...a,
    houseId: a.houseId || "",
    category: a.category || "",
    points: a.points ?? "",
    minAge: a.minAge ?? "",
    maxAge: a.maxAge ?? "",
    correctAnswer: a.correctAnswer || "a",
    clues: a.clues?.length ? a.clues.map((c) => ({ ...c })) : EMPTY.clues,
    startDate: toLocalInput(a.startDate),
    endDate: toLocalInput(a.endDate),
  };
}

function toPayload(f, isNew) {
  const num = (v) => (v === "" || v == null ? null : Number(v));
  const p = {
    name: f.name.trim(),
    description: f.description,
    location: f.location.trim(),
    houseId: f.houseId || null,
    category: f.category || null,
    points: num(f.points),
    minAge: num(f.minAge),
    maxAge: num(f.maxAge),
    isActive: !!f.isActive,
  };
  if (isNew) p.type = f.type;
  if (f.type === "Xperiencia") {
    p.correctAnswer = f.correctAnswer;
    p.isValidable = !!f.isValidable;
  }
  if (f.type === "Xecreto") p.clues = f.clues.filter((c) => c.text.trim() || c.correctAnswer.trim());
  if (f.type === "Event") {
    p.startDate = f.startDate ? new Date(f.startDate).toISOString() : undefined;
    p.endDate = f.endDate ? new Date(f.endDate).toISOString() : undefined;
  }
  return p;
}

/** Pregunta y opciones (texto de i18n en español) de una Xperiencia por su nombre en BD. */
function TriviaInfo({ name, value, onChange, onEditTexts }) {
  const xp = XPERIENCIAS.find((x) => x.insignia === name);
  const t = i18n.getFixedT("es");
  return (
    <div className="rounded-xl border border-cream-300 bg-white p-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-brown-600">Pregunta y respuesta correcta</span>
        {xp && (
          <Button variant="ghost" className="!px-2 !py-1 text-xs" onClick={() => onEditTexts(xp.pregunta)}>
            Editar textos de la pregunta →
          </Button>
        )}
      </div>
      {xp ? <p className="mb-3 text-sm text-green-950">{t(xp.pregunta)}</p> : <p className="mb-3 text-xs text-brown-600">Esta Xperiencia no tiene trivia en la app (su nombre no coincide con ninguna de la lista).</p>}
      <div className="space-y-2">
        {["a", "b", "c"].map((k) => (
          <label key={k} className={`flex cursor-pointer items-start gap-3 rounded-lg border px-3 py-2 text-sm ${value === k ? "border-green-700 bg-green-50" : "border-cream-300"}`}>
            <input type="radio" name="correctAnswer" checked={value === k} onChange={() => onChange(k)} className="mt-1 accent-green-700" />
            <span>
              <b className="mr-1 uppercase">{k}</b>
              {xp ? t(`options.${xp.pregunta}.${k.toUpperCase()}`) : ""}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

function ActivityForm({ initial, isNew, houses, onClose, onSaved, toast, onEditTexts }) {
  const [f, setF] = useState(() => (isNew ? { ...EMPTY } : fromActivity(initial)));
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const nameChanged = !isNew && f.name.trim() !== initial.name;

  async function save() {
    setBusy(true);
    try {
      const body = toPayload(f, isNew);
      const res = isNew ? await api.post("/admin/activities", body) : await api.put(`/admin/activities/${initial.id}`, body);
      toast(isNew ? "Actividad creada." : "Actividad guardada.");
      onSaved(res.activity);
    } catch (err) {
      toast(`No se guardó: ${errorText(err)}`, "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={isNew ? "Nueva actividad" : `Editar · ${initial.name}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button onClick={save} disabled={busy || !f.name.trim() || !f.location.trim()}>
            {busy ? "Guardando…" : "Guardar"}
          </Button>
        </>
      }
    >
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {isNew && (
          <Field label="Tipo">
            <select className={inputCls} value={f.type} onChange={set("type")}>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field
          label="Nombre (clave interna)"
          hint={nameChanged ? null : "La app enlaza textos, imágenes y QR con este nombre (p. ej. kayak, xecreto3)."}
          className={isNew ? "" : "md:col-span-2"}
        >
          <input className={inputCls} value={f.name} onChange={set("name")} maxLength={255} />
          {nameChanged && (
            <span className="mt-1 block rounded-lg bg-terra-400/15 px-2 py-1 text-xs text-terra-800">
              Cambiar el nombre desconecta esta actividad de sus textos, imagen e insignia en la app. Hazlo solo si también se actualiza el código.
            </span>
          )}
        </Field>
        <Field label="Descripción" className="md:col-span-2">
          <textarea className={inputCls} rows={2} value={f.description || ""} onChange={set("description")} />
        </Field>
        <Field label="Ubicación">
          <input className={inputCls} value={f.location} onChange={set("location")} />
        </Field>
        <Field label="Casa">
          <select className={inputCls} value={f.houseId} onChange={set("houseId")}>
            <option value="">Sin casa</option>
            {houses.map((h) => (
              <option key={h.id} value={h.id}>
                {h.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Categoría" hint={`Vacío = automática según el tipo${!isNew && initial.effectiveCategory ? ` (hoy: ${initial.effectiveCategory})` : ""}.`}>
          <select className={inputCls} value={f.category} onChange={set("category")}>
            <option value="">Automática</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Puntos (0–10)" hint={`Vacío = los de la categoría${!isNew ? ` (hoy: ${initial.effectivePoints})` : ""}. Xecreto y Especial nunca suman.`}>
          <input className={inputCls} type="number" min={0} max={10} value={f.points} onChange={set("points")} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Edad mínima">
            <input className={inputCls} type="number" min={0} value={f.minAge} onChange={set("minAge")} />
          </Field>
          <Field label="Edad máxima">
            <input className={inputCls} type="number" min={1} value={f.maxAge} onChange={set("maxAge")} />
          </Field>
        </div>
        <label className="flex items-center gap-3 self-end rounded-lg border border-cream-300 bg-white px-3 py-2 text-sm text-green-950">
          <input type="checkbox" checked={!!f.isActive} onChange={set("isActive")} className="h-4 w-4 accent-green-700" />
          Activa (visible y canjeable en la app)
        </label>

        {f.type === "Xperiencia" && (
          <div className="md:col-span-2">
            <TriviaInfo name={f.name} value={f.correctAnswer} onChange={(v) => setF((s) => ({ ...s, correctAnswer: v }))} onEditTexts={onEditTexts} />
          </div>
        )}

        {f.type === "Xecreto" && (
          <div className="rounded-xl border border-cream-300 bg-white p-4 md:col-span-2">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-brown-600">Pistas</div>
            <div className="space-y-2">
              {f.clues.map((c, i) => (
                <div key={i} className="grid grid-cols-[1fr_200px_auto] items-start gap-2">
                  <textarea
                    className={inputCls}
                    rows={2}
                    placeholder={`Pista ${i + 1}`}
                    value={c.text}
                    onChange={(e) => setF((s) => ({ ...s, clues: s.clues.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) }))}
                  />
                  <input
                    className={inputCls}
                    placeholder="Respuesta"
                    value={c.correctAnswer}
                    onChange={(e) => setF((s) => ({ ...s, clues: s.clues.map((x, j) => (j === i ? { ...x, correctAnswer: e.target.value } : x)) }))}
                  />
                  <Button variant="ghost" aria-label={`Quitar pista ${i + 1}`} onClick={() => setF((s) => ({ ...s, clues: s.clues.filter((_, j) => j !== i) }))}>
                    ×
                  </Button>
                </div>
              ))}
            </div>
            <Button variant="secondary" className="mt-3" onClick={() => setF((s) => ({ ...s, clues: [...s.clues, { text: "", correctAnswer: "" }] }))}>
              + Agregar pista
            </Button>
            <p className="mt-2 text-xs text-brown-600">La respuesta no distingue mayúsculas ni acentos.</p>
          </div>
        )}

        {f.type === "Event" && (
          <>
            <Field label="Disponible desde">
              <input className={inputCls} type="datetime-local" value={f.startDate} onChange={set("startDate")} />
            </Field>
            <Field label="Disponible hasta">
              <input className={inputCls} type="datetime-local" value={f.endDate} onChange={set("endDate")} />
            </Field>
          </>
        )}
      </div>
    </Modal>
  );
}

export default function ActivitiesSection({ toast, confirm, onEditTexts }) {
  const [rows, setRows] = useState(null);
  const [houses, setHouses] = useState([]);
  const [type, setType] = useState("all");
  const [house, setHouse] = useState("all");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState(null); // {activity} | {isNew:true}

  const load = useCallback(async () => {
    try {
      const [acts, hs] = await Promise.all([api.get("/admin/activities"), api.get("/houses", { auth: false })]);
      setRows(acts);
      setHouses(hs);
    } catch (err) {
      toast(`No se pudieron cargar las actividades: ${errorText(err)}`, "error");
      setRows([]);
    }
  }, [toast]);
  useEffect(() => {
    load();
  }, [load]);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (rows || []).filter(
      (a) =>
        (type === "all" || a.type === type) &&
        (house === "all" || (house === "none" ? !a.houseId : a.houseId === house)) &&
        (status === "all" || (status === "on" ? a.isActive : !a.isActive)) &&
        (!needle || [a.name, a.location, a.description].some((s) => s && s.toLowerCase().includes(needle)))
    );
  }, [rows, type, house, status, q]);

  async function toggle(a) {
    const ok = await confirm({
      title: a.isActive ? "Desactivar actividad" : "Activar actividad",
      danger: a.isActive,
      confirmText: a.isActive ? "Desactivar" : "Activar",
      body: a.isActive ? (
        <p>
          <b>{a.name}</b> deja de poder registrarse en la app (su QR o trivia dejan de valer). El progreso ya ganado se conserva.
        </p>
      ) : (
        <p>
          <b>{a.name}</b> vuelve a estar disponible en la app.
        </p>
      ),
    });
    if (!ok) return;
    try {
      await api.put(`/admin/activities/${a.id}`, { isActive: !a.isActive });
      toast(a.isActive ? "Actividad desactivada." : "Actividad activada.");
      load();
    } catch (err) {
      toast(`No se cambió: ${errorText(err)}`, "error");
    }
  }

  return (
    <div>
      <SectionHeader title="Actividades" subtitle="Catálogo de Xperiencias, Xecretos, Xelfies y platillos del checklist: casa, categoría, puntos, respuestas y pistas.">
        <Button onClick={() => setEditing({ isNew: true })}>+ Nueva actividad</Button>
      </SectionHeader>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className={`${inputCls} max-w-xs`} type="search" placeholder="Buscar nombre o lugar…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={`${inputCls.replace("w-full", "w-auto")}`} value={type} onChange={(e) => setType(e.target.value)} aria-label="Tipo">
          <option value="all">Todos los tipos</option>
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
        <select className={`${inputCls.replace("w-full", "w-auto")}`} value={house} onChange={(e) => setHouse(e.target.value)} aria-label="Casa">
          <option value="all">Todas las casas</option>
          <option value="none">Sin casa</option>
          {houses.map((h) => (
            <option key={h.id} value={h.id}>
              {h.name}
            </option>
          ))}
        </select>
        <select className={`${inputCls.replace("w-full", "w-auto")}`} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Estado">
          <option value="all">Activas e inactivas</option>
          <option value="on">Solo activas</option>
          <option value="off">Solo inactivas</option>
        </select>
        <span className="text-xs text-brown-600">{list.length} actividades</span>
      </div>
      {!rows ? (
        <Spinner />
      ) : !list.length ? (
        <Empty>No hay actividades con ese filtro.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-cream-300 bg-white">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="bg-cream-200/70 text-xs uppercase tracking-wide text-brown-600">
              <tr>
                <th className="px-4 py-3">Nombre</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3">Casa</th>
                <th className="px-4 py-3">Ubicación</th>
                <th className="px-4 py-3">Categoría · pts</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {list.map((a) => (
                <tr key={a.id} className={`border-t border-cream-200 ${a.isActive ? "" : "bg-cream-100 text-brown-600"}`}>
                  <td className="px-4 py-2.5 font-semibold text-green-950">{a.name}</td>
                  <td className="px-4 py-2.5">{TYPE_LABELS[a.type]}</td>
                  <td className="px-4 py-2.5">{a.house ? a.house.name : <span className="text-brown-600/70">—</span>}</td>
                  <td className="max-w-[220px] truncate px-4 py-2.5" title={a.location}>
                    {a.location}
                  </td>
                  <td className="px-4 py-2.5">
                    {a.effectiveCategory} · {a.effectivePoints}
                    {a.category == null && <span className="ml-1 text-[11px] text-brown-600/70">(auto)</span>}
                  </td>
                  <td className="px-4 py-2.5">
                    <button type="button" className="bg-transparent p-0 font-apercu" onClick={() => toggle(a)} title="Activar / desactivar">
                      {a.isActive ? <Badge tone="green">Activa</Badge> : <Badge tone="red">Inactiva</Badge>}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Button variant="secondary" className="!py-1" onClick={() => setEditing({ activity: a })}>
                      Editar
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editing && (
        <ActivityForm
          initial={editing.activity}
          isNew={!!editing.isNew}
          houses={houses}
          toast={toast}
          onClose={() => setEditing(null)}
          onEditTexts={(q2) => {
            setEditing(null);
            onEditTexts(q2);
          }}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </div>
  );
}
