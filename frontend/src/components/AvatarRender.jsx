import { useContext } from "react";
import XafariContext from "./XafariContext";
import AvatarFace from "./AvatarFace";
import { getFaceStyle, resolverPartes } from "@/data/avatar";
import { asset } from "@/lib/assets";

const BODY_OPTIONS = ["/avatares/cuerpoNino.webp", "/avatares/cuerpoAdulto.webp"];

export default function AvatarRender({ avatarData: avatarFromProps, className = "" }) {
  const { user } = useContext(XafariContext);
  const avatarData = avatarFromProps || user?.avatar;

  if (!avatarData) return null;

  const bodyIdx = avatarData.bodyOptions === 0 ? 0 : 1;
  const isChild = bodyIdx === 0;
  const partes = resolverPartes(avatarData);

  return (
    <div className={`relative w-[33px] h-[60px] ${className}`}>
      <img
        src={asset(BODY_OPTIONS[bodyIdx])}
        alt="body"
        className={`absolute w-full h-full object-contain ${isChild ? "scale-[0.85] translate-y-[5%]" : "scale-100"
          }`}
      />
      <div
        className="absolute w-full h-full"
        style={getFaceStyle(partes.piel - 1, isChild)}
      >
        <AvatarFace partes={partes} className="w-full h-full" />
      </div>
    </div>
  );
}
