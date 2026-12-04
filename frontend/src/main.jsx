import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import "./index.css";
import i18n from "./i18n";
import { asset, loadAssetOverrides, subscribeAssets } from "./lib/assets";
import { loadContentOverrides } from "./lib/contentOverrides";

// Reemplazos del panel admin (imágenes/sonidos y textos). No bloquean el arranque:
// si la API falla, la app usa los archivos y textos empaquetados.
loadAssetOverrides();
loadContentOverrides(i18n.language || "es");

// Favicon: si el pictograma tiene reemplazo, el <link rel=icon> de index.html apunta al nuevo.
const FAVICON = "/iconos/Pictograma_Xafari_Positivo.png";
function syncFavicon() {
  const link = document.querySelector('link[rel="icon"]');
  if (!link) return;
  const href = asset(FAVICON);
  if (link.getAttribute("href") !== href) {
    link.setAttribute("href", href);
    if (href !== FAVICON) link.removeAttribute("type");
  }
}
syncFavicon();
subscribeAssets(syncFavicon);

ReactDOM.createRoot(document.getElementById("root")).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>
);
