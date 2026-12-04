import { useState, useEffect, useRef, useContext, useCallback, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import XafariContext from "../components/XafariContext";
import AvatarFace from "../components/AvatarFace";
import {
  CARAS_CON_ACCESORIOS,
  NUM_CARAS,
  NUM_EXPRESIONES,
  avatarConPartes,
  getFaceStyle,
  partesAleatorias,
  resolverPartes,
} from "@/data/avatar";
import { api } from "@/lib/api";
import { asset } from "@/lib/assets";

const bodyOptions = ["/avatares/cuerpoNino.webp", "/avatares/cuerpoAdulto.webp"];
const CARAS = Array.from({ length: NUM_CARAS }, (_, i) => i + 1);
const EXPRESIONES = Array.from({ length: NUM_EXPRESIONES }, (_, i) => i + 1);

// Recorte (viewBox del lienzo 750×900) de cada miniatura, con la proporción 13:10 de la casilla.
const RECORTE = {
  piel: "60 220 630 485",
  rasgos: "150 290 450 346",
  cabello: "-86 110 923 710",
  accesorios: "60 300 630 485",
  sombrero: "-86 50 923 710",
};

// ── Calcula edad completa ─────────────────────────────────────────────────────
function calcularEdad(birthdateStr) {
  if (!birthdateStr) return null;
  const hoy = new Date();
  const nac = new Date(birthdateStr);
  if (isNaN(nac)) return null;
  let edad = hoy.getFullYear() - nac.getFullYear();
  const m = hoy.getMonth() - nac.getMonth();
  if (m < 0 || (m === 0 && hoy.getDate() < nac.getDate())) edad--;
  return edad;
}

/* Tira de opciones de una pestaña. Cada opción: {id, label, partes | null (= ninguno), solo}. */
function OptionStrip({ tab, playWardrobeSound }) {
  const scrollRef = useRef();
  const [showArrow, setShowArrow] = useState(false);

  useEffect(() => {
    const el = scrollRef.current;
    const checkScroll = () => {
      if (!el) return;
      setShowArrow(
        el.scrollWidth > el.clientWidth &&
        el.scrollLeft + el.clientWidth < el.scrollWidth - 10
      );
    };
    checkScroll();
    el?.addEventListener("scroll", checkScroll);
    return () => el?.removeEventListener("scroll", checkScroll);
  }, [tab.options]);

  // Al abrir la pestaña, la opción elegida queda a la vista.
  useEffect(() => {
    const el = scrollRef.current?.querySelector('[aria-pressed="true"]');
    if (el && scrollRef.current) {
      const box = scrollRef.current;
      box.scrollLeft = el.offsetLeft - box.clientWidth / 2 + el.clientWidth / 2;
    }
  }, [tab.key]);

  return (
    <div className="relative w-full px-2">
      <div
        ref={scrollRef}
        className="flex overflow-x-auto"
      >
        {/* mx-auto centra cuando cabe y, si no, deja desplazar desde la primera opción */}
        <div className="mx-auto flex items-center gap-4 pr-6">
        {tab.options.map((opt) => {
          const isCurrent = opt.id === tab.current;
          const handleSelect = () => {
            if (typeof playWardrobeSound === "function") {
              playWardrobeSound();
            }
            tab.select(opt);
          };

          return (
            <div key={opt.id} className="flex-shrink-0">
              <div
                role="button"
                tabIndex={0}
                onClick={handleSelect}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    handleSelect();
                  }
                }}
                data-skip-sound-click="true"
                aria-pressed={isCurrent}
                aria-label={opt.label}
                title={opt.label}
                className={`flex items-center justify-center border-2 cursor-pointer overflow-hidden ${isCurrent
                  ? "border-green-600"
                  : "border-transparent"
                  }`}
                style={{ width: "130px", height: "100px" }}
              >
                {opt.partes ? (
                  <AvatarFace
                    partes={opt.partes}
                    solo={opt.solo}
                    viewBox={RECORTE[tab.key]}
                    className="pointer-events-none"
                    style={{ width: "130px", height: "100px" }}
                  />
                ) : (
                  <span className="text-xl font-bold text-gray-400">
                    ×
                  </span>
                )}
              </div>
            </div>
          );
        })}
        </div>
      </div>
      {showArrow && (
        <div className="absolute right-1 top-1/2 -translate-y-1/2 pointer-events-none text-green-600 text-2xl animate-bounce-right">
          →
        </div>
      )}
    </div>
  );
}

export default function AvatarSelection() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const volverA = location.state?.volverA === "/perfil" ? "/perfil" : "/bienvenida";
  const { user, setUser, token, playWardrobeSound } = useContext(XafariContext);

  // ── Body forzado por edad ─────────────────────────────────────────────────
  const edad = calcularEdad(user?.birthdate);
  const bodyForzado = (edad !== null && edad >= 16) ? 1 : 0;
  const bodyImg = bodyOptions[bodyForzado];

  // Copia local: el usuario global solo cambia al guardar (regresar = descartar).
  const [partes, setPartes] = useState(() => resolverPartes(user?.avatar));
  const [activeTab, setActiveTab] = useState("piel");
  const [saveError, setSaveError] = useState("");
  const [guardando, setGuardando] = useState(false);

  const cambiar = useCallback((cambios) => setPartes((p) => ({ ...p, ...cambios })), []);

  const aleatorio = () => {
    if (typeof playWardrobeSound === "function") playWardrobeSound();
    setPartes(partesAleatorias());
  };

  const handleSaveAvatar = useCallback(() => {
    if (!token) return navigate("/bienvenida");

    (async () => {
      setSaveError("");
      setGuardando(true);
      try {
        const avatar = avatarConPartes(bodyForzado, partes);
        // Solo el avatar (CONTRATO-API §2: PUT /user acepta campos de perfil).
        const data = await api.put("/user", { avatar });
        setUser((prev) => ({ ...prev, ...(data?.user || {}), avatar: data?.user?.avatar || avatar }));
        navigate(volverA);
      } catch (err) {
        console.error("No se pudo guardar el avatar:", err);
        setSaveError(t("avatarSaveError"));
      } finally {
        setGuardando(false);
      }
    })();
  }, [token, partes, bodyForzado, navigate, volverA, setUser, t]);

  const tabs = useMemo(() => {
    const op = (n, cambios, label, solo) => ({ id: n, label, partes: { ...partes, ...cambios }, solo });
    const nombre = (parte, n) => t("avatarOptionOf", { parte, n });
    return [
      {
        key: "piel",
        label: t("avatarTabSkin"),
        current: partes.piel,
        options: CARAS.map((n) => op(n, { piel: n }, nombre(t("avatarTabSkin"), n), ["piel", "panoleta"])),
        select: (o) => cambiar({ piel: o.id }),
      },
      {
        key: "rasgos",
        label: t("avatarTabFeatures"),
        current: partes.expresion ? `e${partes.expresion}` : partes.rasgos,
        options: [
          ...CARAS.map((n) => op(n, { rasgos: n, expresion: null }, nombre(t("avatarTabFeatures"), n), ["piel", "rasgos"])),
          ...EXPRESIONES.map((n) => op(`e${n}`, { expresion: n }, t("avatarExpression", { n }), ["piel", "rasgos"])),
        ],
        select: (o) => cambiar(typeof o.id === "string" ? { expresion: Number(o.id.slice(1)) } : { rasgos: o.id, expresion: null }),
      },
      {
        key: "cabello",
        label: t("avatarTabHair"),
        current: partes.cabello,
        options: CARAS.map((n) => op(n, { cabello: n }, nombre(t("avatarTabHair"), n), ["piel", "rasgos", "cabello", "accesorios"])),
        select: (o) => cambiar({ cabello: o.id }),
      },
      {
        key: "accesorios",
        label: t("avatarTabAccessories"),
        current: partes.accesorios ?? 0,
        options: [
          { id: 0, label: t("avatarNone"), partes: null },
          ...CARAS_CON_ACCESORIOS.map((n, i) =>
            op(n, { accesorios: n }, nombre(t("avatarTabAccessories"), i + 1), ["piel", "cabello", "accesorios"])
          ),
        ],
        select: (o) => cambiar({ accesorios: o.id || null }),
      },
      {
        key: "sombrero",
        label: t("avatarTabHat"),
        current: partes.sombrero === false ? 0 : 1,
        options: [
          op(0, { sombrero: false }, t("avatarWithoutHat")),
          op(1, { sombrero: true }, t("avatarWithHat")),
        ],
        select: (o) => cambiar({ sombrero: o.id === 1 }),
      },
    ];
  }, [partes, cambiar, t]);

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden font-apercu">
      <img
        src={asset("/img/fondoPrincipal.webp")}
        alt=""
        className="absolute inset-0 w-full h-full object-cover object-bottom z-0"
      />

      <div className="absolute top-0 left-0 w-full z-20 px-4 pt-[env(safe-area-inset-top)] mt-4 pb-2 flex justify-start items-center">
        <button
          onClick={() => navigate(-1)}
          className="bg-white/80 backdrop-blur-sm p-2 rounded-full shadow border border-gray-300 hover:bg-white transition-all active:scale-95"
          aria-label={t("back")}
        >
          <img src={asset("/iconos/icon_regresar.svg")} alt="" className="w-6 h-6" />
        </button>
      </div>

      <div className="relative z-10 flex h-full flex-col items-center w-full px-4 pt-24 pb-[calc(env(safe-area-inset-bottom)+20px)]">
        <div style={{ width: "237px", height: "32px", display: "flex", alignItems: "center", margin: "0 auto" }}>
          <h1 style={{
            fontFamily: "'Volume TC', sans-serif",
            fontSize: "25px",
            fontWeight: 400,
            color: "rgba(72, 39, 34, 1)",
            margin: 0,
            lineHeight: 1,
            whiteSpace: "nowrap",
          }}>
            {t("chooseYourStyle")}
          </h1>
        </div>

        {/* El avatar ocupa el espacio libre y se encoge en pantallas bajas */}
        <div className="flex w-full flex-1 min-h-[180px] items-center justify-center mb-4">
        <div className="relative h-full max-h-[480px] aspect-[5/8] flex items-center justify-center">
          <img
            src={asset(bodyImg)}
            alt=""
            className={`absolute w-full h-full object-contain transition-all duration-300 ${bodyForzado === 0 ? "scale-[0.85] translate-y-[4%]" : "scale-100"
              }`}
          />
          <div
            className="absolute w-full h-full"
            style={getFaceStyle(partes.piel - 1, bodyForzado === 0)}
          >
            <AvatarFace partes={partes} className="w-full h-full" />
          </div>
        </div>

        </div>

        <div className="flex shrink-0 flex-wrap justify-center gap-2 mb-4">
          {tabs.map((tab) => (
            <button
              key={tab.key}
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all ${activeTab === tab.key
                ? "text-white shadow-lg scale-105"
                : "bg-white/50 text-black border border-white/40 backdrop-blur-md hover:bg-white/60"
                }`}
              style={activeTab === tab.key ? { backgroundColor: "rgba(72, 39, 34, 1)" } : {}}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            onClick={aleatorio}
            data-skip-sound-click="true"
            className="px-4 py-1 rounded-full text-[10px] font-bold uppercase tracking-widest transition-all bg-white/50 text-black border border-white/40 backdrop-blur-md hover:bg-white/60"
          >
            {t("randomize")}
          </button>
        </div>

        <div className="w-full max-w-sm shrink-0 bg-white/80 backdrop-blur-sm p-1 shadow-md mb-4">
          {tabs
            .filter((tab) => tab.key === activeTab)
            .map((tab) => (
              <OptionStrip key={tab.key} tab={tab} playWardrobeSound={playWardrobeSound} />
            ))}
        </div>

        {/* En el flujo (no fixed) para que nunca tape la tira de opciones */}
        <div style={{
          flexShrink: 0,
          display: "flex",
          justifyContent: "center",
          flexDirection: "column",
          alignItems: "center",
          gap: "8px",
        }}>
          {saveError && (
            <p role="alert" style={{ backgroundColor: "rgba(156,62,50,0.92)", color: "#fff", borderRadius: 12, padding: "8px 14px", fontSize: 13 }}>
              {saveError}
            </p>
          )}
          <button
            type="button"
            onClick={handleSaveAvatar}
            disabled={guardando}
            style={{
              width: "200px",
              height: "60px",
              borderRadius: "30px",
              backgroundColor: "#80A850",
              color: "#F7F3EA",
              fontSize: "24px",
              fontWeight: 700,
              border: "none",
              cursor: "pointer",
              boxShadow: "3.2px 3.2px 3.2px 0px rgba(0,0,0,0.25)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: "'Apercu Pro', sans-serif",
            }}
          >
            {t("saveAvatarAndContinue")}
          </button>
        </div>
      </div>
    </div>
  );
}
