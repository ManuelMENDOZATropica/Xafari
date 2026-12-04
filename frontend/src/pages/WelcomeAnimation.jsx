import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import AvatarSelection from "./AvatarSelection";
import XafariContext from "../components/XafariContext";
import { asset } from "@/lib/assets";

export default function WelcomeToAvatarTransition() {
  const { t } = useTranslation();
  const [showAvatar, setShowAvatar] = useState(false);
  const [animateWing, setAnimateWing] = useState(false);
  const { user } = useContext(XafariContext);
  const fullName = `${user.name || t("defaultExplorerName")} ${user.lastname || ""}`.trim();

  useEffect(() => {
    const showWingTimeout = setTimeout(() => {
      setAnimateWing(true);
    }, 4000);

    const showAvatarTimeout = setTimeout(() => {
      setShowAvatar(true);
    }, 6000);

    return () => {
      clearTimeout(showWingTimeout);
      clearTimeout(showAvatarTimeout);
    };
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-white font-apercu">
      {!showAvatar && (
        <img
          src={asset("/img/fondoPrincipal.webp")}
          alt={t("welcomeAvatarBackgroundAlt")}
          className="absolute inset-0 z-0 h-full w-full object-cover object-bottom"
        />
      )}

      {!showAvatar && (
        <div className="absolute z-10 inset-0 flex flex-col items-center justify-center px-6 text-center">
          {/* En escritorio el fondo recortado deja follaje oscuro detrás del texto: panel claro como el de Login */}
          <div className="max-w-md space-y-2 md:rounded-2xl md:bg-white/75 md:px-8 md:py-6 md:shadow-md md:backdrop-blur-sm">
            <p className="text-lg md:text-xl text-gray-800 font-medium drop-shadow-sm">
              {t("welcomeApprentice")}
            </p>
            <p className="text-4xl md:text-5xl text-emerald-700 font-bold drop-shadow">
              {fullName}
            </p>
            <p className="text-base mt-2 text-gray-700 drop-shadow-sm">
              {t("welcomeToAdventure")}
            </p>
          </div>
        </div>
      )}

      {animateWing && (
        <img
          src={asset("/intro/alaMaya.webp")}
          alt={t("welcomeMayaWingAlt")}
          className="absolute bottom-0 left-0 z-50 h-full w-full animate-slide-wing-up-exit object-cover"
        />
      )}

      {showAvatar && <AvatarSelection />}
    </div>
  );
}
