import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Badge, Button, Empty, SectionHeader, Spinner, errorText, fmtDate, inputCls } from "./ui";

const fullName = (u) => [u.name, u.lastname].filter(Boolean).join(" ");

export default function AdminsSection({ me, toast, confirm }) {
  const [admins, setAdmins] = useState(null);
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [searching, setSearching] = useState(false);

  const loadAdmins = useCallback(async () => {
    try {
      setAdmins(await api.get("/admin/users?role=admin"));
    } catch (err) {
      toast(`No se pudo cargar la lista: ${errorText(err)}`, "error");
      setAdmins([]);
    }
  }, [toast]);
  useEffect(() => {
    loadAdmins();
  }, [loadAdmins]);

  async function search(e) {
    e?.preventDefault();
    if (q.trim().length < 2) return;
    setSearching(true);
    try {
      setResults(await api.get(`/admin/users?q=${encodeURIComponent(q.trim())}`));
    } catch (err) {
      toast(errorText(err), "error");
    } finally {
      setSearching(false);
    }
  }

  async function setRole(u, role) {
    const self = u.id === me.id;
    const ok = await confirm({
      title: role === "admin" ? "Dar acceso de administrador" : "Quitar acceso de administrador",
      danger: role !== "admin",
      confirmText: role === "admin" ? "Hacer admin" : "Quitar admin",
      body:
        role === "admin" ? (
          <p>
            <b>{u.email}</b> podrá cambiar textos, imágenes, actividades y administradores. El acceso es inmediato.
          </p>
        ) : (
          <p>
            <b>{u.email}</b> {self ? "(tú) " : ""}deja de poder entrar al panel.{self ? " Saldrás del panel al confirmar." : ""}
          </p>
        ),
    });
    if (!ok) return;
    try {
      await api.put(`/admin/users/${u.id}/role`, { role });
      toast(role === "admin" ? `${u.email} ahora es admin.` : `${u.email} ya no es admin.`);
      if (self && role !== "admin") {
        window.location.assign("/");
        return;
      }
      loadAdmins();
      if (results) search();
    } catch (err) {
      const last = err.status === 409 && /last_admin/.test(err.data?.error || "");
      toast(last ? "No se puede: debe quedar al menos un administrador." : `No se cambió: ${errorText(err)}`, "error");
    }
  }

  const Row = ({ u }) => (
    <li className="flex flex-wrap items-center justify-between gap-3 border-t border-cream-200 px-4 py-3 first:border-t-0">
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm font-semibold text-green-950">
          {u.email}
          {u.id === me.id && <Badge tone="teal">Tú</Badge>}
          {u.role === "admin" && <Badge tone="green">Admin</Badge>}
        </div>
        <div className="text-xs text-brown-600">
          {fullName(u) || "Sin nombre"} · alta {fmtDate(u.createdAt)}
        </div>
      </div>
      {u.role === "admin" ? (
        <Button variant="danger" onClick={() => setRole(u, "user")}>
          Quitar admin
        </Button>
      ) : (
        <Button onClick={() => setRole(u, "admin")}>Hacer admin</Button>
      )}
    </li>
  );

  return (
    <div className="max-w-3xl">
      <SectionHeader title="Administradores" subtitle="Quién puede entrar a este panel. La persona debe tener cuenta en la app (registrarse primero). Siempre queda al menos un administrador." />
      <h3 className="mb-2 font-volume text-xl text-green-950">Administradores actuales</h3>
      {!admins ? (
        <Spinner />
      ) : (
        <ul className="mb-8 overflow-hidden rounded-2xl border border-cream-300 bg-white">
          {admins.map((u) => (
            <Row key={u.id} u={u} />
          ))}
        </ul>
      )}
      <h3 className="mb-2 font-volume text-xl text-green-950">Agregar</h3>
      <form onSubmit={search} className="mb-4 flex gap-2">
        <input className={inputCls} type="search" placeholder="Correo (o parte del correo)…" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button type="submit" disabled={q.trim().length < 2 || searching}>
          Buscar
        </Button>
      </form>
      {results &&
        (results.length ? (
          <ul className="overflow-hidden rounded-2xl border border-cream-300 bg-white">
            {results.map((u) => (
              <Row key={u.id} u={u} />
            ))}
          </ul>
        ) : (
          <Empty>Nadie registrado con ese correo.</Empty>
        ))}
    </div>
  );
}
