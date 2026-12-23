import { useState, type CSSProperties } from "react";
import { CheckCircle2, Loader2, XCircle, RotateCw, Pencil, Lock, X } from "lucide-react";
import type { Host, Tab, Stage } from "../types";
import { formatAddress } from "../lib/address";
import { ProbeView } from "./ProbeView";
import { Avatar } from "./Avatar";

const STEPS: [Stage, string][] = [
  ["network", "Conectando a la red"],
  ["vnc", "Esperando al servidor VNC"],
  ["auth", "Iniciando sesión"],
];

interface Props {
  tab: Tab;
  host: Host;
  onRetry(): void;
  onEdit(): void;
  onPassword(password: string, remember: boolean): void;
  onCancel(): void;
}

export function Connecting({ tab, host, onRetry, onEdit, onPassword, onCancel }: Props) {
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const failed = tab.status === "failed" || tab.status === "closed";
  const current = STEPS.findIndex(([s]) => !tab.reached.includes(s));
  // Once the diagnosis is ready it shows its own step-by-step result: one list is enough.
  const diagnosed = failed && !!tab.probe?.stage;
  return (
    <div className="overlay">
      <div className="connect-card">
        <div className="connect-head">
          <span className={`pulse ${failed ? "stopped" : ""}`}>
            <Avatar host={host} size={60} />
          </span>
          <div>
            <h2>{host.name}</h2>
            <p className="muted mono">{formatAddress(host.host, host.port)}</p>
          </div>
        </div>
        {tab.status !== "closed" && !diagnosed && (
          <div className={`connect-progress ${failed ? "fail" : ""}`}>
            <i style={{ transform: `scaleX(${Math.min(1, Math.max(0.08, (tab.reached.filter((r) => r !== "ready").length + (failed ? 0 : 0.5)) / STEPS.length))})` }} />
          </div>
        )}
        {tab.status !== "closed" && !diagnosed && (
          <ul className="steps">
            {STEPS.map(([id, label], i) => {
              const done = tab.reached.includes(id);
              const here = i === current;
              return (
                <li key={id} style={{ "--i": i } as CSSProperties} className={done ? "done" : here ? (failed ? "fail" : "now") : "todo"}>
                  {done ? <CheckCircle2 size={16} /> : here ? failed ? <XCircle size={16} /> : <Loader2 size={16} className="spin" /> : <span className="dot" />}
                  {label}
                </li>
              );
            })}
          </ul>
        )}
        {tab.status === "password" && (
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              if (password) onPassword(password, remember);
            }}
          >
            <label>
              <span>
                <Lock size={13} /> El servidor pide la contraseña VNC
              </span>
              <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <span className="check">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Recordarla en este equipo
            </span>
            <button className="primary" disabled={!password}>
              Entrar
            </button>
          </form>
        )}
        {tab.status === "connecting" && (
          <div className="actions">
            <button className="ghost" onClick={onCancel}>
              <X size={15} /> Cancelar
            </button>
          </div>
        )}
        {failed && (
          <>
            {tab.error && !(diagnosed && tab.probe?.message === tab.error) && <p className="error">{tab.error}</p>}
            {tab.probe && <ProbeView result={tab.probe} />}
            {!tab.error && !tab.probe && <p className="muted">Analizando el fallo…</p>}
            <div className="actions">
              <button className="primary" onClick={onRetry}>
                <RotateCw size={15} /> {tab.status === "closed" ? "Reconectar" : "Reintentar"}
              </button>
              <button className="ghost" onClick={onEdit}>
                <Pencil size={15} /> Editar equipo
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
