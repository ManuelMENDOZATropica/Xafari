// Panel de administración (/admin): textos, imágenes y sonidos, actividades, administradores e historial.
// Solo para cuentas con role "admin" (el servidor lo vuelve a comprobar en cada petición).
// Pensado para escritorio y tablet; solo en español.
import { lazy, Suspense, useContext, useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import XafariContext from "@/components/XafariContext";
import { api } from "@/lib/api";
import { saveReturnTo } from "@/lib/returnTo";
import { asset } from "@/lib/assets";
import { Spinner, useConfirm, useToast, errorText, Button } from "./ui";

const NotFound = lazy(() => import("@/pages/NotFound"));
const TextsSection = lazy(() => import("./TextsSection"));
const AssetsSection = lazy(() => import("./AssetsSection"));
const ActivitiesSection = lazy(() => import("./ActivitiesSection"));
const AdminsSection = lazy(() => import("./AdminsSection"));
const HistorySection = lazy(() => import("./HistorySection"));

const TABS = [
  { id: "textos", label: "Textos" },
  { id: "archivos", label: "Imágenes y sonidos" },
  { id: "actividades", label: "Actividades" },
  { id: "admins", label: "Administradores" },
  { id: "historial", label: "Historial" },
];

export default function AdminApp() {
  const { token, user, logout } = useContext(XafariContext);
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.id === params.get("tab")) ? params.get("tab") : "textos";
  const textQuery = params.get("q") || "";
  const [me, setMe] = useState(null);
  const [state, setState] = useState("loading"); // loading | ok | forbidden | error
  const [error, setError] = useState(null);
  const [confirm, confirmDialog] = useConfirm();
  const [toast, toasts] = useToast();

  useEffect(() => {
    document.title = "Xafari · Panel";
    return () => {
      document.title = "Xafari";
    };
  }, []);

  useEffect(() => {
    if (!token) return undefined;
    let alive = true;
    api
      .get("/admin/me")
      .then((m) => {
        if (!alive) return;
        setMe(m);
        setState("ok");
      })
      .catch((err) => {
        if (!alive) return;
        setError(err);
        setState(err.status === 403 || err.status === 404 ? "forbidden" : "error");
      });
    return () => {
      alive = false;
    };
  }, [token]);

  if (!token) {
    saveReturnTo("/admin");
    return <Navigate to="/login" replace state={{ from: "/admin" }} />;
  }
  if (state === "forbidden") {
    return (
      <Suspense fallback={null}>
        <NotFound />
      </Suspense>
    );
  }

  const go = (id, extra = {}) => setParams({ tab: id, ...extra });

  return (
    <div className="h-full overflow-y-auto bg-cream-100 font-apercu text-green-950">
      <header className="sticky top-0 z-40 border-b border-green-900 bg-green-950 text-cream-100">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
          <div className="flex items-center gap-3">
            <img src={asset("/iconos/Pictograma_Xafari_Positivo.png")} alt="" className="h-9 w-9 object-contain" />
            <div className="leading-tight">
              <div className="font-volume text-2xl leading-none">Xafari</div>
              <div className="text-[11px] uppercase tracking-[0.2em] text-green-200">Panel de administración</div>
            </div>
          </div>
          <nav className="flex flex-1 flex-wrap gap-1" aria-label="Secciones del panel">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => go(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                className={`rounded-lg px-3 py-2 font-apercu text-sm font-medium transition-colors ${tab === t.id ? "bg-cream-100 text-green-950" : "bg-transparent text-cream-100 hover:bg-green-900"}`}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-3 text-xs text-green-200">
            <span className="hidden md:inline">{user?.email}</span>
            <a href="/treeoflife" className="rounded-lg px-2 py-1 hover:bg-green-900">
              Ver la app
            </a>
            <button type="button" className="rounded-lg bg-transparent px-2 py-1 font-apercu text-xs text-green-200 hover:bg-green-900" onClick={logout}>
              Salir
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-6 py-8">
        {state === "loading" && <Spinner />}
        {state === "error" && (
          <div className="rounded-2xl bg-white p-6">
            <p className="mb-3 text-terra-800">No se pudo abrir el panel: {errorText(error)}</p>
            <Button onClick={() => window.location.reload()}>Reintentar</Button>
          </div>
        )}
        {state === "ok" && me && (
          <Suspense fallback={<Spinner />}>
            {me.storage === "local" && tab === "archivos" && (
              <p className="mb-4 rounded-xl bg-gold-300/25 px-4 py-2 text-xs text-brown-950">
                Modo local: los archivos se guardan en el disco del servidor (sin Vercel Blob).
              </p>
            )}
            {tab === "textos" && <TextsSection confirm={confirm} toast={toast} initialQuery={textQuery} />}
            {tab === "archivos" && <AssetsSection confirm={confirm} toast={toast} />}
            {tab === "actividades" && <ActivitiesSection confirm={confirm} toast={toast} onEditTexts={(q) => go("textos", { q })} />}
            {tab === "admins" && <AdminsSection me={me} confirm={confirm} toast={toast} />}
            {tab === "historial" && <HistorySection confirm={confirm} toast={toast} />}
          </Suspense>
        )}
      </main>
      {confirmDialog}
      {toasts}
    </div>
  );
}
