import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { motion } from "framer-motion";
import XafariContext from "@/components/XafariContext";
import CloseIcon from "@/components/CloseIcon";
import { GUARDIANES } from "@/data/guardianes";
import { imagenGuardian, nombreCasa, textoProgreso, textoSugerencia } from "@/lib/guardianTexto";
import { asset } from "@/lib/assets";

// Textura de piedra (ruido) para el Guardián petrificado/agrietado.
const PIEDRA =
  "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'>" +
  "<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/>" +
  "<feColorMatrix values='0 0 0 0 0.36  0 0 0 0 0.34  0 0 0 0 0.31  0 0 0 0.6 0'/></filter>" +
  "<rect width='100%' height='100%' filter='url(%23n)'/></svg>\")";

const ESTILOS = {
  petrificado: {
    fondo: "radial-gradient(circle at 50% 45%, #e4ddd0 0%, #c8bfaf 70%, #b3a993 100%)",
    filtro: "grayscale(1) sepia(0.2) brightness(0.9) contrast(0.92)",
    piedra: 0.9,
  },
  agrietado: {
    fondo: "radial-gradient(circle at 50% 45%, #fbe7b5 0%, #e3d2b0 55%, #c8bfaf 100%)",
    filtro: "grayscale(0.5) saturate(0.85) brightness(0.97)",
    piedra: 0.45,
  },
  despierto: {
    fondo: "radial-gradient(circle at 50% 45%, #fff3d6 0%, #d7e6c2 60%, #a9c886 100%)",
    filtro: "none",
    piedra: 0,
  },
};

// Capa recortada a la silueta del Guardián (máscara = su propia imagen).
function Silueta({ src, style, children }) {
  const mask = {
    WebkitMaskImage: `url("${src}")`,
    maskImage: `url("${src}")`,
    WebkitMaskSize: "contain",
    maskSize: "contain",
    WebkitMaskPosition: "center",
    maskPosition: "center",
    WebkitMaskRepeat: "no-repeat",
    maskRepeat: "no-repeat",
  };
  return (
    <div aria-hidden="true" className="absolute -inset-[4%] pointer-events-none" style={{ ...mask, ...style }}>
      {children}
    </div>
  );
}

// Grietas (SVG) sobre la silueta.
function Grietas() {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <g stroke="#2a2018" strokeWidth="2.4">
          <path d="M6 40 L20 45 L28 39 L40 50 L49 45 L57 56 L69 52 L78 61 L94 58" />
          <path d="M28 39 L33 28 L30 17" />
          <path d="M49 45 L52 34 L60 28 L63 15" />
          <path d="M57 56 L54 68 L60 80 L56 90" />
          <path d="M78 61 L81 72 L90 79" />
          <path d="M40 50 L36 62 L27 69 L22 82" />
          <path d="M14 58 L24 60 L33 72" />
          <path d="M66 30 L74 38 L86 36" />
        </g>
        <g stroke="#ffe2a0" strokeWidth="0.9" opacity="0.95">
          <path d="M7 41 L21 46 L29 40 L41 51 L50 46 L58 57 L70 53 L79 62 L94 59" />
          <path d="M50 46 L53 35 L61 29 L64 16" />
          <path d="M58 57 L55 69 L61 81" />
        </g>
      </g>
    </svg>
  );
}

function TarjetaGuardian({ g, t, estado }) {
  const info = GUARDIANES[g.key] || { guardian: g.nombre };
  const src = imagenGuardian(g.key);
  const est = ESTILOS[g.estado] || ESTILOS.petrificado;
  const casa = nombreCasa(t, g);

  return (
    <li
      className="flex flex-col items-center rounded-2xl p-2 text-center shadow-md"
      style={{ backgroundColor: "rgba(242, 232, 218, 1)" }}
    >
      <div className="relative w-full overflow-hidden rounded-xl" style={{ aspectRatio: "1 / 1", background: est.fondo }}>
        {g.estado === "agrietado" && (
          <motion.div
            aria-hidden="true"
            className="absolute inset-0"
            style={{ background: "radial-gradient(circle at 50% 50%, rgba(255,214,120,0.75) 0%, rgba(255,214,120,0) 65%)" }}
            animate={{ opacity: [0.35, 0.9, 0.35] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: "easeInOut" }}
          />
        )}
        {src && (
          <img
            src={src}
            alt=""
            loading="lazy"
            className="absolute -inset-[4%] h-[108%] w-[108%] max-w-none object-contain"
            style={{ filter: est.filtro }}
          />
        )}
        {src && est.piedra > 0 && (
          <Silueta src={src} style={{ backgroundImage: PIEDRA, mixBlendMode: "multiply", opacity: est.piedra }} />
        )}
        {src && g.estado === "agrietado" && (
          <Silueta src={src}>
            <Grietas />
          </Silueta>
        )}
        {g.estado === "despierto" && (
          <span
            aria-hidden="true"
            className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[#2d7a2d] text-xs font-bold text-white shadow"
          >
            ✓
          </span>
        )}
      </div>

      <h3 className="mt-2 text-sm font-bold leading-tight" style={{ color: "#3D1A00" }}>
        {info.guardian}
      </h3>
      <p className="mt-0.5 flex items-center justify-center gap-1 text-[11px]" style={{ color: "#5a3a18" }}>
        {g.elemento && (
          <img src={asset(`/iconos/icon_casa${String(g.elemento).toLowerCase()}.svg`)} alt="" className="h-3.5 w-3.5 object-contain" />
        )}
        {casa}
      </p>
      <span
        className="mt-1 rounded-full px-2 py-[1px] text-[10px] font-bold uppercase tracking-wide"
        style={{
          backgroundColor: g.estado === "despierto" ? "#2d7a2d" : g.estado === "agrietado" ? "#c98c1e" : "#8a8172",
          color: "#fff",
        }}
      >
        {t(`guardianesBoard.estado.${g.estado}`)}
      </span>
      <p className="mt-1.5 text-xs font-semibold leading-snug" style={{ color: "#3D1A00" }}>
        {textoSugerencia(t, g, estado)}
      </p>
    </li>
  );
}

/** Trophy Board: los 10 Guardianes y qué le falta a cada uno (CONTRATO-API §10; modos xecreto|puntos|curva). */
export default function GuardianesBoard({ onClose }) {
  const { t } = useTranslation();
  const { guardianes, refreshGuardianes } = useContext(XafariContext);
  const [estado, setEstado] = useState(guardianes ? "ok" : "loading");

  const cargar = () => {
    setEstado((prev) => (prev === "ok" ? "ok" : "loading"));
    refreshGuardianes().then((data) => setEstado(data ? "ok" : guardianes ? "ok" : "error"));
  };

  useEffect(() => {
    cargar();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, []);

  const lista = guardianes?.guardianes || [];
  const progreso = guardianes ? textoProgreso(t, guardianes) : null;

  return (
    <div className="flex h-full w-full flex-col font-apercu">
      <div className="flex flex-shrink-0 items-start justify-between gap-3 px-4 pb-2 pt-4">
        <div>
          <h2 className="text-lg font-bold leading-tight text-[#F7F3EA]">{t("guardianesBoard.title")}</h2>
          {progreso && (
            <div aria-live="polite">
              <p className="text-sm text-[#F2E8DA]">{progreso.titulo}</p>
              {progreso.detalle && <p className="text-xs font-semibold text-[#C9DCB5]">{progreso.detalle}</p>}
            </div>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label={t("guardianesBoard.close")}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#F2E8DA] active:scale-95"
          >
            <CloseIcon size={20} color="#3D1A00" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-6">
        {estado === "loading" && !guardianes && (
          <p role="status" className="py-10 text-center text-sm text-[#F2E8DA]">
            {t("guardianesBoard.loading")}
          </p>
        )}
        {estado === "error" && !guardianes && (
          <div role="alert" className="flex flex-col items-center gap-3 py-10 text-center text-sm text-[#F2E8DA]">
            <p>{t("guardianesBoard.error")}</p>
            <button type="button" onClick={cargar} className="rounded-full bg-[#80A850] px-5 py-2 font-bold text-white">
              {t("guardianesBoard.retry")}
            </button>
          </div>
        )}
        {lista.length > 0 && (
          <ul className="grid grid-cols-2 gap-3">
            {lista.map((g) => (
              <TarjetaGuardian key={g.key} g={g} t={t} estado={guardianes} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
