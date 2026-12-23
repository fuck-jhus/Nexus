import { useEffect, useState } from "react";
import { ArrowDownToLine, CheckCircle2, Download, ExternalLink, Loader2, RefreshCw, RotateCw, Sparkles } from "lucide-react";
import type { UpdateState } from "../types";
import { Modal } from "./Modal";
import { rate } from "./FileList";

const bytes = (n: number) => {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB"];
  let i = -1;
  do {
    n /= 1024;
    i++;
  } while (n >= 1024 && i < u.length - 1);
  return `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`;
};

export function useUpdate() {
  const [st, setSt] = useState<UpdateState>({ status: "idle", current: "" });
  useEffect(() => {
    void window.nexo.updateState().then(setSt).catch(() => {});
    return window.nexo.onUpdate(setSt);
  }, []);
  return st;
}

/** Shows in the title bar while there is something to do with an update. */
export function UpdatePill({ st, onOpen }: { st: UpdateState; onOpen(): void }) {
  if (!["available", "downloading", "ready"].includes(st.status)) return null;
  const text = st.status === "ready" ? "Reiniciar para actualizar" : st.status === "downloading" ? `Descargando ${Math.round(st.percent || 0)} %` : `Nexus ${st.version} disponible`;
  return (
    <button className={`update-pill ${st.status}`} onClick={onOpen} title="Ver la actualización">
      {st.status === "downloading" ? <Loader2 size={13} className="spin" /> : st.status === "ready" ? <RotateCw size={13} /> : <Sparkles size={13} />}
      {text}
      {st.status === "downloading" && <i style={{ transform: `scaleX(${(st.percent || 0) / 100})` }} />}
    </button>
  );
}

export function UpdateDialog({ st, onClose }: { st: UpdateState; onClose(): void }) {
  const notes = (st.notes || "").split("\n").map((l) => l.replace(/^\s*[-*•]\s*/, "").trim()).filter(Boolean);
  return (
    <Modal title="Actualización de Nexus" onClose={onClose} width={460}>
      <div className="update">
        <div className="update-head">
          <span className="update-icon">
            {st.status === "ready" ? <CheckCircle2 size={26} /> : <ArrowDownToLine size={26} />}
          </span>
          <div>
            <strong>Nexus {st.version}</strong>
            <span className="muted">
              Tienes la {st.current}
              {st.date ? ` · publicada el ${new Date(st.date).toLocaleDateString("es", { day: "numeric", month: "long" })}` : ""}
            </span>
          </div>
        </div>
        {notes.length > 0 && (
          <div className="update-notes">
            <b>Novedades</b>
            <ul>
              {notes.slice(0, 14).map((n, i) => (
                <li key={i} style={{ "--i": i } as React.CSSProperties}>
                  {n}
                </li>
              ))}
            </ul>
          </div>
        )}
        {st.status === "downloading" && (
          <div className="update-progress">
            <span className="t-bar">
              <i style={{ transform: `scaleX(${(st.percent || 0) / 100})` }} />
            </span>
            <span className="muted">
              {st.total ? `${bytes(st.done || 0)} de ${bytes(st.total)} · ` : ""}
              {rate(st.speed || 0, (st.total || 0) - (st.done || 0), bytes)}
            </span>
          </div>
        )}
        {st.status === "error" && <p className="error">{st.error}</p>}
        {st.portable && st.status === "available" && <p className="muted small-note">Estás usando la versión Portable: descarga la nueva y reemplaza el archivo .exe. Tus equipos y ajustes se mantienen.</p>}
      </div>
      <footer>
        <button className="ghost" onClick={onClose}>
          {st.status === "downloading" ? "Seguir en segundo plano" : "Más tarde"}
        </button>
        {st.status === "available" &&
          (st.portable ? (
            <button className="primary" onClick={() => void window.nexo.updatePage()}>
              <ExternalLink size={14} /> Descargar la nueva versión
            </button>
          ) : (
            <button className="primary" onClick={() => void window.nexo.updateDownload()}>
              <Download size={14} /> Descargar e instalar
            </button>
          ))}
        {st.status === "ready" && (
          <button className="primary" onClick={() => void window.nexo.updateInstall()}>
            <RotateCw size={14} /> Reiniciar y actualizar
          </button>
        )}
        {st.status === "error" && (
          <button className="primary" onClick={() => void window.nexo.updateCheck()}>
            <RefreshCw size={14} /> Reintentar
          </button>
        )}
      </footer>
    </Modal>
  );
}

const STATUS: Record<UpdateState["status"], string> = {
  idle: "",
  checking: "Buscando…",
  none: "Tienes la última versión.",
  available: "Hay una versión nueva.",
  downloading: "Descargando la actualización…",
  ready: "Lista para instalar al reiniciar.",
  error: "",
  dev: "Las actualizaciones solo funcionan en la versión instalada.",
  unconfigured: "Las actualizaciones no están configuradas.",
};

/** The "Actualizaciones" card in Personalizar. */
export function UpdateSettings({ st, auto, onAuto, onOpen }: { st: UpdateState; auto: boolean; onAuto(v: boolean): void; onOpen(): void }) {
  const off = st.status === "dev" || st.status === "unconfigured";
  return (
    <div className="pcard update-card">
      <div className="update-line">
        <span className="update-version">
          Nexus <b>{st.current || "…"}</b>
          {st.portable && <span className="chip">Portable</span>}
        </span>
        {["available", "downloading", "ready"].includes(st.status) ? (
          <button className="primary small" onClick={onOpen}>
            <Sparkles size={13} /> Ver la {st.version}
          </button>
        ) : (
          <button className="ghost small" disabled={off || st.status === "checking"} onClick={() => void window.nexo.updateCheck()}>
            {st.status === "checking" ? <Loader2 size={13} className="spin" /> : <RefreshCw size={13} />} Buscar actualizaciones
          </button>
        )}
      </div>
      <p className={`muted update-status ${st.status}`}>
        {st.status === "error" ? st.error : STATUS[st.status]}
        {st.status === "none" && st.checkedAt ? ` Revisado a las ${new Date(st.checkedAt).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}.` : ""}
      </p>
      <label className="check">
        <input type="checkbox" checked={auto} disabled={off} onChange={(e) => onAuto(e.target.checked)} /> Buscar actualizaciones al abrir Nexus
      </label>
    </div>
  );
}
