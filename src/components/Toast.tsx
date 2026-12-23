import { AlertTriangle, CheckCircle2, Download, Info, Trash2, Upload, X } from "lucide-react";
import type { Notice } from "../types";

const ICON = { ok: CheckCircle2, upload: Upload, download: Download, delete: Trash2, error: AlertTriangle, info: Info };

/** Strings are mostly errors ("No se pudo…"); anything else reads as plain info. */
function normalize(n: Notice) {
  if (typeof n !== "string") return n;
  const bad = /no se pudo|no existe|no tienes|error|falló|fall[oó]|ya no|inválid|no válid|denegad|rechaz/i.test(n);
  return { kind: bad ? ("error" as const) : ("info" as const), title: n };
}

export function Toast({ notice, leaving, onClose }: { notice: Notice; leaving: boolean; onClose(): void }) {
  const n = normalize(notice);
  const Icon = ICON[n.kind];
  return (
    <div className={`toast t-${n.kind} ${leaving ? "leaving" : ""}`} role="status" key={n.title + n.detail}>
      <span className="toast-icon">
        <Icon size={16} strokeWidth={2.2} />
      </span>
      <span className="toast-text">
        <b>{n.title}</b>
        {n.detail && <small>{n.detail}</small>}
      </span>
      <button className="icon toast-x" aria-label="Cerrar aviso" onClick={onClose}>
        <X size={13} />
      </button>
      <i className="toast-time" style={{ animationDuration: typeof notice === "string" ? "4s" : "4.6s" }} />
    </div>
  );
}
