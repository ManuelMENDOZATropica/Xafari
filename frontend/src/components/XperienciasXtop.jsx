import { useState, useEffect, useContext, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { useTranslation } from "react-i18next";
import XafariContext from "./XafariContext";
import Recompensa from "@/components/Recompensa";
import CloseIcon from "./CloseIcon";
import { asset } from "@/lib/assets";

import { XPERIENCIAS as xperiencias } from "@/data/xperiencias";

const xtopInsigniaPaths = {
  camion: "/arbol/xtop/camion.webp",
  caracola: "/arbol/xtop/caracola.webp",
  conejo: "/arbol/xtop/conejo.webp",
  drink: "/arbol/xtop/drink.webp",
  estrella: "/arbol/xtop/estrella.webp",
  kayak: "/arbol/xtop/kayak.webp",
  mascarajaguar: "/arbol/xtop/mascarajaguar.webp",
  patin: "/arbol/xtop/patin.webp",
  piscina: "/arbol/xtop/piscina.webp",
  poolpo: "/arbol/xtop/poolpo.webp",
  salvavidas: "/arbol/xtop/salvavidas.webp",
  teatro: "/arbol/xtop/teatro.webp",
  tobogan: "/arbol/xtop/tobogan.webp",
  tv: "/arbol/xtop/tv.webp",
  vinil: "/arbol/xtop/vinil.webp",
  xorbeteria: "/arbol/xtop/xorbeteria.webp",
  xpiral: "/arbol/xtop/xpiral.webp",
};

export default function XperienciasXtop({ onClose }) {
  const { t } = useTranslation();
  const {
    playSuccessSound, playErrorSound,
    registerActivityCompleted, saveActivityRating,
    progresoXperiencias, calificacionesXperiencias,
  } = useContext(XafariContext);

  // Shuffled options for each question, generated once on mount
  const [shuffledOptions] = useState(() => {
    return xperiencias.map((xp) => {
      const optionsCopy = [...xp.opciones];
      for (let i = optionsCopy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [optionsCopy[i], optionsCopy[j]] = [optionsCopy[j], optionsCopy[i]];
      }
      return optionsCopy;
    });
  });

  // Ratings: copy from context into local state so user can update them optimistically
  const [ratings, setRatings] = useState(() => ({ ...calificacionesXperiencias }));
  const [respuestas, setRespuestas] = useState(() => ({ ...progresoXperiencias }));

  // Sync when context updates (e.g. after backend sync on login)
  useEffect(() => {
    setRespuestas({ ...progresoXperiencias });
  }, [progresoXperiencias]);

  useEffect(() => {
    setRatings({ ...calificacionesXperiencias });
  }, [calificacionesXperiencias]);

  const [respuestaReciente, setRespuestaReciente] = useState(null);

  const [tiempos, setTiempos] = useState(() => {
    const initial = {};
    const now = new Date();
    const saved = localStorage.getItem("tiemposBloqueoXperiencias");
    let bloqueos = null;
    try {
      bloqueos = saved ? JSON.parse(saved) : null;
    } catch {
      bloqueos = null;
    }
    if (bloqueos) {
      for (const key in bloqueos) {
        const unlockTime = new Date(bloqueos[key]);
        const diff = Math.floor((unlockTime - now) / 1000);
        if (diff > 0) initial[key] = diff;
      }
    }
    return initial;
  });

  const [showCopy, setShowCopy] = useState(null);

  useEffect(() => {
    const interval = setInterval(() => {
      setTiempos((prev) => {
        const updated = { ...prev };
        for (const key in updated) {
          if (updated[key] > 0) updated[key] -= 1;
          else delete updated[key];
        }
        return updated;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const timers = useRef([]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach(clearTimeout);
  }, []);
  const [enviando, setEnviando] = useState(null);
  const [aviso, setAviso] = useState(null); // {idx, text}

  const bloquear = (clave, segundos) => {
    const unlockTime = new Date(Date.now() + segundos * 1000);
    // Solo UX: el servidor aplica el cooldown real (429 / wrong_answer con retryAfter).
    let guardados = {};
    try {
      guardados = JSON.parse(localStorage.getItem("tiemposBloqueoXperiencias") || "{}");
    } catch {
      guardados = {};
    }
    localStorage.setItem(
      "tiemposBloqueoXperiencias",
      JSON.stringify({ ...guardados, [clave]: unlockTime.toISOString() })
    );
    setTiempos((prev) => ({ ...prev, [clave]: segundos }));
  };

  const handleRespuesta = async (idx, opcion) => {
    const clave = xperiencias[idx].insignia;
    const yaCorrecta = respuestas[clave];
    const estaBloqueado = tiempos[clave] > 0;
    if (yaCorrecta || estaBloqueado || enviando !== null) return;

    // Toda respuesta va al servidor: él valida y aplica el cooldown (CONTRATO-API §4).
    // Una respuesta que ya sabemos incorrecta no se encola si no hay red.
    const localCorrect = opcion === xperiencias[idx].respuestaCorrecta;
    setEnviando(idx);
    setAviso(null);
    const res = await registerActivityCompleted(clave, { answer: opcion, queue: localCorrect });
    setEnviando(null);

    if (res.ok || res.queued) {
      playSuccessSound?.();
      setRespuestas((prev) => ({ ...prev, [clave]: opcion }));
      setShowCopy(idx);
      setRespuestaReciente(clave);
      if (res.queued) setAviso({ idx, text: t("qr.queuedBody") });
      timers.current.push(
        setTimeout(() => {
          setShowCopy(null);
          setRespuestaReciente(null);
          onClose(clave); // pasa la clave para animar la insignia en el árbol
        }, 2000)
      );
    } else if (res.status === 429 || res.error === "wrong_answer" || (!localCorrect && res.network)) {
      playErrorSound?.();
      bloquear(clave, Number(res.retryAfter) || 180);
    } else {
      setAviso({ idx, text: t("qr.errorBody") });
    }
  };

  const handleSetRating = (clave, valor) => {
    const actualizado = { ...ratings, [clave]: valor };
    setRatings(actualizado);
    saveActivityRating(clave, valor);
  };

  return (
  <div className="w-full h-full">
    <div className="relative w-full h-full font-apercu bg-[#7b5226] rounded-[10px]">
      <div className="absolute inset-0 w-full h-full overflow-hidden flex flex-col z-10">

        <div className="flex-1 overflow-y-auto px-3 pb-[75px] pt-3">
          <div className="grid gap-3">
            {xperiencias.map((xp, idx) => {
              const clave = xp.insignia;
              const yaRespondida = respuestas[clave] === xp.respuestaCorrecta;
              const estaBloqueado = tiempos[clave] > 0;
              const minutos = Math.floor((tiempos[clave] || 0) / 60);
              const segundos = (tiempos[clave] || 0) % 60;
              const anteriorRespondida = idx === 0 || respuestas[xperiencias[idx - 1].insignia];
              const estaBloqueadaPorOrden = !anteriorRespondida;
              const deshabilitado = yaRespondida || estaBloqueado || estaBloqueadaPorOrden;

              return (
                <div key={idx} className="relative">
                  {/* Blocked overlay */}
                  {(estaBloqueado || estaBloqueadaPorOrden) && (
                    <div className="absolute inset-0 z-20 bg-[#5a3a18]/80 backdrop-blur-sm flex flex-col items-center justify-center text-white font-semibold text-center rounded-2xl px-4">
                      <div aria-hidden="true" className="text-xl mb-1">🔒</div>
                      {estaBloqueado && (
                        <div className="text-sm">{t("retry_in")} {minutos}:{segundos.toString().padStart(2, "00")}</div>
                      )}
                    </div>
                  )}

                  {/* Card */}
                  <div className="relative rounded-2xl overflow-hidden shadow-md" style={{ backgroundColor: "rgba(242, 232, 218, 1)" }}>
                    {/* Header row: title + checkbox */}
                    <div className="flex items-start justify-between px-4 pt-4 pb-1">
                      <div className="flex-1 pr-3">
                        <h2 className="text-sm font-bold leading-tight" style={{ color: "#3D1A00" }}>
                          {t(`xpPlaces.${xp.insignia}`, { defaultValue: xp.lugar })}
                        </h2>
                        <Recompensa activityName={xp.insignia} className="mt-1" />
                      </div>
                      <div className="relative flex-shrink-0 w-[34px] h-[34px]">
                        {/* Checkbox base — siempre visible */}
                        <img
                          src={asset("/iconos/checkXperiencias.png")}
                          alt=""
                          className="w-full h-full object-contain"
                        />
                        {/* Palomita — aparece encima al contestar bien */}
                        {yaRespondida && (
                          <div className="absolute" style={{ inset: "10%" }}>
                            <motion.img
                              src={asset("/iconos/correctXperiencias.png")}
                              alt={t("completed")}
                              className="w-full h-full object-contain"
                              initial={{ opacity: 0, scale: 0.4 }}
                              animate={{ opacity: 1, scale: 1 }}
                              transition={{ duration: 0.4, ease: "backOut" }}
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Description */}
                    <p className="text-xs px-4 pb-2 leading-relaxed" style={{ color: "#3D1A00" }}>
                      {t(xp.actividad)}
                    </p>

                    {/* Question + Options + Insignia inline */}
                    <div className="px-4 pb-3">
                      <p className="text-xs font-semibold mb-2" style={{ color: "#3D1A00" }}>
                        {t(xp.pregunta)}
                      </p>

                      <div className="flex items-start gap-2">
                        {/* Botones de opciones (-10%) */}
                        <div className="flex flex-row gap-1 flex-1">
                          {(shuffledOptions[idx] || xp.opciones).map((op, i) => {
                            const esCorrecta = op === xp.respuestaCorrecta;
                            return (
                              <motion.button
                                key={i}
                                onClick={() => handleRespuesta(idx, op)}
                                disabled={deshabilitado}
                                initial={false}
                                animate={
                                  respuestaReciente === clave && esCorrecta && op === xp.respuestaCorrecta
                                    ? { scale: [1, 1.08, 1] }
                                    : {}
                                }
                                transition={{ duration: 0.4 }}
                                className="flex-1 py-[7px] px-1 text-[11px] font-medium rounded-xl text-center transition-all disabled:opacity-100"
                                style={{
                                  backgroundColor:
                                    yaRespondida && esCorrecta ? "rgba(134,239,172,0.9)"
                                    : respuestas[clave] === op && !esCorrecta ? "rgba(252,165,165,0.9)"
                                    : "rgba(255,255,255,0.85)",
                                  color:
                                    yaRespondida && esCorrecta ? "#166534"
                                    : respuestas[clave] === op && !esCorrecta ? "#991b1b"
                                    : "#3D1A00",
                                  border: "1.5px solid rgba(61,26,0,0.15)",
                                }}
                              >
                                <span style={{ filter: yaRespondida ? "blur(4px)" : "none", transition: "filter 0.3s ease" }}>
                                  {t(`options.${xp.pregunta}.${op.toUpperCase()}`)}
                                </span>
                              </motion.button>
                            );
                          })}
                        </div>

                        {/* Insignia — inline, siempre a la misma altura que los botones, subida 5% */}
                        <motion.img
                          src={asset(xtopInsigniaPaths[xp.insignia])}
                          alt=""
                          className="flex-shrink-0 w-14 h-14 object-contain pointer-events-none"
                          style={{ marginTop: "-5%" }}
                          initial={{ opacity: 0.25, scale: 0.85 }}
                          animate={
                            showCopy === idx
                              ? { opacity: 1, scale: [1, 1.25, 1], transition: { duration: 0.5 } }
                              : yaRespondida
                              ? { opacity: 1, scale: 1, transition: { duration: 0.4 } }
                              : { opacity: 0.25, scale: 0.85 }
                          }
                        />
                      </div>

                      {enviando === idx && (
                        <p role="status" className="mt-2 text-xs font-semibold" style={{ color: "#3D1A00" }}>{t("loading")}</p>
                      )}
                      {aviso?.idx === idx && (
                        <p role="alert" className="mt-2 text-xs font-semibold text-red-800">{aviso.text}</p>
                      )}

                      {/* Estrellas — debajo de los botones; insignia no se desplaza */}
                      {yaRespondida && (
                        <div className="mt-2 flex gap-1">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              type="button"
                              key={star}
                              aria-label={t("rateStars", { count: star })}
                              aria-pressed={ratings[xp.insignia] >= star}
                              onClick={() => handleSetRating(xp.insignia, star)}
                              className={`text-lg cursor-pointer transition-transform bg-transparent border-none p-0 ${ratings[xp.insignia] >= star ? "text-yellow-500" : "text-[#3D1A00]/40"}`}
                            >★</button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  </div>
);

}

