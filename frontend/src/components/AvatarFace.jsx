import { memo } from "react";
import { asset } from "@/lib/assets";
import { VIEWBOX_COMPLETO, capasAvatar, caraCompletaSrc, esCaraOriginal, resolverPartes } from "@/data/avatar";

/**
 * Cara del avatar en el lienzo 750×900 (se ajusta a su caja como object-contain).
 * - Avatar sin partes o con las partes de una sola cara → la imagen completa cara-N.webp
 *   (igual que siempre y respeta los reemplazos del panel).
 * - Partes mezcladas → capas apiladas en un SVG ligero (<image>, sin canvas).
 * Props: avatar | partes, viewBox (recorte para miniaturas), solo (claves de capas a pintar).
 */
function AvatarFace({ avatar, partes: partesProp, viewBox = VIEWBOX_COMPLETO, solo = null, className = "", style }) {
  const partes = partesProp || resolverPartes(avatar);

  if (!solo && viewBox === VIEWBOX_COMPLETO && esCaraOriginal(partes)) {
    return (
      <img
        src={asset(caraCompletaSrc(partes.piel))}
        alt=""
        draggable={false}
        className={`object-contain ${className}`}
        style={style}
      />
    );
  }

  return (
    <svg
      viewBox={viewBox}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
      className={className}
      style={{ overflow: viewBox === VIEWBOX_COMPLETO ? "visible" : "hidden", ...style }}
    >
      {capasAvatar(partes, solo).map((c) => (
        <image key={c.key} href={asset(c.src)} x={c.x} y={c.y} width={c.w} height={c.h} preserveAspectRatio="none" />
      ))}
    </svg>
  );
}

export default memo(AvatarFace);
