import { useContext } from "react";
import { useTranslation } from "react-i18next";
import XafariContext from "@/components/XafariContext";

// Nivel de una experiencia según sus puntos (GET /activities → points). Ver CONTRATO-API §10.
function nivel(points) {
  if (points >= 3) return { stars: 3, key: "gran" };
  if (points === 2) return { stars: 2, key: "descubrimiento" };
  if (points === 1) return { stars: 1, key: "hallazgo" };
  return null;
}

/**
 * Estrellas de una experiencia (★★★ Gran descubrimiento, ★★ Descubrimiento, ★ Hallazgo).
 * Solo en modo "puntos" (en modo xecreto los puntos no significan nada para el huésped).
 */
export default function Recompensa({ activityName, className = "" }) {
  const { t } = useTranslation();
  const { activitiesMap, guardianes } = useContext(XafariContext);
  if (guardianes?.modo !== "puntos") return null;
  const n = nivel(activitiesMap?.[activityName]?.points ?? 0);
  if (!n) return null;
  const label = t(`recompensa.${n.key}`);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-[2px] text-[10px] font-bold ${className}`}
      style={{ backgroundColor: "rgba(201,140,30,0.16)", color: "#6b3f00" }}
    >
      <span aria-hidden="true" style={{ color: "#c98c1e", letterSpacing: "1px" }}>
        {"★".repeat(n.stars)}
      </span>
      <span>{label}</span>
    </span>
  );
}
