import { useEffect, useState } from "react";
import { CheckCircle2, AlertTriangle, XCircle, Info, Loader2, RotateCw, Wrench, ChevronDown, KeyRound, ShieldCheck } from "lucide-react";
import type { AuditCheck, AuditFix, AuditResult, Host } from "../types";
import { Modal } from "./Modal";

const clean = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

const ICON = {
  ok: <CheckCircle2 size={18} />,
  warn: <AlertTriangle size={18} />,
  bad: <XCircle size={18} />,
  info: <Info size={18} />,
};

interface Props {
  host: Host;
  onClose(): void;
  onFix(fix: AuditFix): void;
  onKeychain(): void;
  ask(text: string, action: string): Promise<boolean>;
}

/** Server security review: one list, plain words, a button per problem. */
export function Audit({ host, onClose, onFix, onKeychain, ask }: Props) {
  const [result, setResult] = useState<AuditResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [open, setOpen] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      setResult(await window.nexo.runAudit(host.id));
    } catch (e) {
      setError(clean(e));
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => void run(), [host.id]);

  const apply = async (fix: AuditFix) => {
    if (fix.confirm && !(await ask(fix.confirm, fix.label))) return;
    onFix(fix);
  };

  const problems = result?.checks.filter((c) => c.status === "bad" || c.status === "warn").length ?? 0;
  const level = !result ? "" : result.score >= 90 ? "ok" : result.score >= 60 ? "warn" : "bad";
  return (
    <Modal title={`Seguridad de ${host.name}`} onClose={onClose} width={620}>
      <div className="audit">
        {busy && !result && (
          <div className="audit-loading">
            <Loader2 size={22} className="spin" />
            <p className="muted">Revisando el servidor… Solo lee la configuración, no cambia nada.</p>
          </div>
        )}
        {error && (
          <>
            <p className="error">{error}</p>
            <footer>
              <button className="primary" onClick={run}>
                <RotateCw size={14} /> Reintentar
              </button>
            </footer>
          </>
        )}
        {result && (
          <>
            <div className="audit-head">
              <div className={`score ${level}`} style={{ ["--p" as any]: result.score }}>
                <span>{result.score}</span>
              </div>
              <div className="grow">
                <h2>{problems === 0 ? "Todo en orden" : `${problems} cosa${problems === 1 ? "" : "s"} por mejorar`}</h2>
                <p className="muted">
                  {result.os || "Linux"} · {result.root ? "entrando como root" : "los arreglos usarán sudo"}
                  {result.partial && " · algunos datos se leyeron sin permisos de root"}
                </p>
              </div>
              {result.fixAll && (
                <button className="primary" onClick={() => apply(result.fixAll!)} title="Aplica todos los arreglos que no cortan la conexión">
                  <Wrench size={14} /> {result.fixAll.label}
                </button>
              )}
              <button className="icon" onClick={run} title="Volver a revisar" disabled={busy}>
                {busy ? <Loader2 size={15} className="spin" /> : <RotateCw size={15} />}
              </button>
            </div>
            <ul className="checks">
              {result.checks.map((c: AuditCheck) => (
                <li key={c.id} className={c.status}>
                  <span className="check-icon">{ICON[c.status]}</span>
                  <div className="grow">
                    <b>{c.title}</b>
                    {c.detail && <p className="muted">{c.detail}</p>}
                    {c.fix?.note && <p className="muted small">{c.fix.note}</p>}
                    {c.fix && (
                      <button className="link small" onClick={() => setOpen(open === c.id ? null : c.id)}>
                        <ChevronDown size={12} className={`disclose-caret ${open === c.id ? "up" : ""}`} /> {open === c.id ? "Ocultar" : "Ver qué hará"}
                      </button>
                    )}
                    {c.fix && (
                      <div className={`disclose ${open === c.id ? "open" : ""}`} aria-hidden={open !== c.id}>
                        <div>
                          <pre className="mono script">{c.fix.script}</pre>
                        </div>
                      </div>
                    )}
                  </div>
                  {c.fix && (
                    <button className={c.status === "bad" ? "primary small" : "ghost small"} onClick={() => apply(c.fix!)}>
                      {c.fix.label}
                    </button>
                  )}
                  {c.action === "keychain" && (
                    <button className="ghost small" onClick={onKeychain}>
                      <KeyRound size={13} /> Ir al llavero
                    </button>
                  )}
                </li>
              ))}
            </ul>
            <p className="muted small-note audit-foot">
              <ShieldCheck size={13} /> Los arreglos se escriben en una terminal de este equipo para que veas cada paso. Si hace falta, sudo te pedirá tu contraseña allí. Después pulsa «Volver a revisar».
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}
