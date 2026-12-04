/* eslint-disable react-refresh/only-export-components -- utilidades y hooks del panel junto a sus componentes */
// Piezas de UI del panel admin (solo escritorio/tablet, solo español).
import { useCallback, useEffect, useRef, useState } from "react";

export function Button({ variant = "primary", className = "", ...props }) {
  const styles = {
    primary: "bg-green-950 text-cream-100 hover:bg-green-900 disabled:bg-green-950/40",
    secondary: "bg-white text-green-950 border border-green-950/30 hover:border-green-950 hover:bg-green-50 disabled:opacity-40",
    danger: "bg-white text-terra-800 border border-terra-800/40 hover:bg-terra-800 hover:text-cream-100 disabled:opacity-40",
    ghost: "bg-transparent text-green-900 hover:bg-green-50 disabled:opacity-40",
  };
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-2 rounded-lg px-3.5 py-2 font-apercu text-sm font-medium transition-colors disabled:cursor-not-allowed ${styles[variant]} ${className}`}
      {...props}
    />
  );
}

export function Badge({ tone = "neutral", children, title }) {
  const tones = {
    neutral: "bg-cream-200 text-brown-800",
    green: "bg-green-200 text-green-950",
    gold: "bg-gold-300/50 text-brown-950",
    red: "bg-terra-400/20 text-terra-800",
    teal: "bg-teal-50 text-teal-700",
  };
  return (
    <span title={title} className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>
      {children}
    </span>
  );
}

export function Field({ label, hint, children, className = "" }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-brown-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-brown-600/80">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "w-full rounded-lg border border-cream-500/60 bg-white px-3 py-2 text-sm text-green-950 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-200";

export function SectionHeader({ title, subtitle, children }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="font-volume text-3xl leading-none text-green-950">{title}</h2>
        {subtitle && <p className="mt-1 max-w-2xl text-sm text-brown-600">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide = false, footer }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose?.();
    window.addEventListener("keydown", onKey);
    ref.current?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-brown-950/50 p-4 sm:p-8" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`w-full ${wide ? "max-w-5xl" : "max-w-lg"} rounded-2xl bg-cream-100 shadow-2xl outline-none`}
      >
        <div className="flex items-center justify-between border-b border-cream-300 px-6 py-4">
          <h3 className="font-volume text-2xl leading-none text-green-950">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-lg bg-transparent px-2 py-1 text-2xl leading-none text-brown-600 hover:bg-cream-200" aria-label="Cerrar">
            ×
          </button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-cream-300 px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

/** confirm({title, body, confirmText, danger}) → Promise<boolean>. Renderiza `dialog` en el árbol. */
export function useConfirm() {
  const [state, setState] = useState(null);
  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        setState({ ...opts, resolve });
      }),
    []
  );
  const close = (v) => {
    state?.resolve(v);
    setState(null);
  };
  const dialog = (
    <Modal
      open={!!state}
      onClose={() => close(false)}
      title={state?.title || "¿Confirmas?"}
      footer={
        <>
          <Button variant="secondary" onClick={() => close(false)}>
            Cancelar
          </Button>
          <Button variant={state?.danger ? "danger" : "primary"} onClick={() => close(true)} autoFocus>
            {state?.confirmText || "Confirmar"}
          </Button>
        </>
      }
    >
      <div className="text-sm text-green-950">{state?.body}</div>
    </Modal>
  );
  return [confirm, dialog];
}

/** Avisos breves arriba a la derecha. */
export function useToast() {
  const [items, setItems] = useState([]);
  const push = useCallback((text, tone = "ok") => {
    const id = Math.random().toString(36).slice(2);
    setItems((l) => [...l, { id, text, tone }]);
    setTimeout(() => setItems((l) => l.filter((i) => i.id !== id)), tone === "error" ? 7000 : 3500);
  }, []);
  const toasts = (
    <div className="pointer-events-none fixed right-4 top-4 z-[60] flex w-80 flex-col gap-2" aria-live="polite">
      {items.map((i) => (
        <div
          key={i.id}
          className={`pointer-events-auto rounded-xl px-4 py-3 text-sm shadow-lg ${i.tone === "error" ? "bg-terra-800 text-cream-100" : "bg-green-950 text-cream-100"}`}
        >
          {i.text}
        </div>
      ))}
    </div>
  );
  return [push, toasts];
}

/** Mensaje legible de un ApiError. */
export function errorText(err) {
  if (!err) return "Error desconocido";
  if (err.network) return "Sin conexión con el servidor.";
  const d = err.data || {};
  const parts = [d.error || err.message];
  if (Array.isArray(d.details) && d.details.length) parts.push(d.details.join(" · "));
  return parts.filter(Boolean).join(": ");
}

export function Empty({ children }) {
  return <div className="rounded-xl border border-dashed border-cream-500/60 bg-white/60 p-8 text-center text-sm text-brown-600">{children}</div>;
}

export function Spinner({ label = "Cargando…" }) {
  return (
    <div className="flex items-center gap-2 p-6 text-sm text-brown-600" aria-busy="true">
      <span className="h-4 w-4 animate-spin rounded-full border-2 border-green-700 border-t-transparent" />
      {label}
    </div>
  );
}

export const fmtDate = (d) =>
  d ? new Date(d).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" }) : "";

export const fmtBytes = (n) => (n == null ? "" : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
