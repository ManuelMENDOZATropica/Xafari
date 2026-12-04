import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import es from "./locales/es/index.js";
import { initContentOverrides, loadContentOverrides, mergeCachedOverrides } from "./lib/contentOverrides";

// Español va en el bundle inicial (idioma por defecto y de respaldo);
// inglés y portugués se descargan solo si se usan.
const lazyLanguages = {
  en: () => import("./locales/en/index.js"),
  pt: () => import("./locales/pt/index.js"),
};

const lazyBackend = {
  type: "backend",
  init() {},
  read(language, namespace, callback) {
    const lang = language.split("-")[0];
    if (lang === "es") return callback(null, structuredClone(es));
    const loader = lazyLanguages[lang];
    if (!loader) return callback(null, {});
    loader()
      // Los textos editados en /admin (caché) se mezclan aquí: si se aplicaran antes, el
      // addResourceBundle de i18next (no profundo) los pisaría al llegar el bundle.
      .then((mod) => callback(null, mergeCachedOverrides(lang, mod.default)))
      .catch((err) => callback(err, null));
  },
};

i18n
  .use(lazyBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    // Copia: i18next muta el bundle al aplicar textos del panel y el original sirve para restaurar.
    resources: { es: { translation: structuredClone(es) } },
    partialBundledLanguages: true,
    supportedLngs: ["es", "en", "pt"],
    nonExplicitSupportedLngs: true,
    load: "languageOnly",
    fallbackLng: "es",
    interpolation: {
      escapeValue: false,
    },
    // Re-render al aplicar textos del panel (addResourceBundle emite "added").
    react: { bindI18nStore: "added" },
  });

initContentOverrides(i18n);

// <html lang> sigue al idioma activo (lectores de pantalla, traducción automática).
i18n.on("languageChanged", (lng) => {
  document.documentElement.lang = (lng || "es").split("-")[0];
  // Textos del panel admin para el idioma nuevo (no bloquea; si la API falla, quedan los empaquetados).
  loadContentOverrides(lng);
});

export default i18n;
