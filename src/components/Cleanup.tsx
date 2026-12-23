import { useEffect, useState } from "react";
import { Trash2, Package, ScrollText, CheckCircle2, ShieldAlert } from "lucide-react";
import type { Host } from "../types";
import { Modal } from "./Modal";
import { SkeletonRows } from "./Motion";

interface Scan {
  supported: boolean;
  admin?: boolean;
  trash?: { bytes: number; count: number };
  pkg?: { bytes: number; allowed: boolean };
  journal?: { bytes: number; allowed: boolean };
}

const clean = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

export function bytes(n: number) {
  if (n < 1024) return `${n} B`;
  const u = ["KB", "MB", "GB", "TB"];
  let i = -1;
  do n /= 1024, i++;
  while (n >= 1024 && i < u.length - 1);
  return `${n.toFixed(n < 10 ? 1 : 0)} ${u[i]}`;
}

/** Empties the trash of the server behind a terminal, plus package cache and old logs when allowed. */
export function Cleanup({ host, sessionId, onClose, ask }: { host: Host; sessionId: string; onClose(): void; ask(text: string, action: string): Promise<boolean> }) {
  const [scan, setScan] = useState<Scan | null>(null);
  const [pick, setPick] = useState<Record<string, boolean>>({ trash: true, pkg: false, journal: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [freed, setFreed] = useState<number | null>(null);

  useEffect(() => {
    window.nexo.cleanupScan(sessionId).then((s) => setScan(s as Scan), (e) => setError(clean(e)));
  }, [sessionId]);

  const total = (s: Scan | null, keys = Object.keys(pick).filter((k) => pick[k])) =>
    keys.reduce((a, k) => a + ((s as any)?.[k]?.bytes || 0), 0);

  async function run() {
    const items = Object.keys(pick).filter((k) => pick[k] && (k === "trash" || (scan as any)?.[k]?.allowed));
    const what = items.map((k) => ({ trash: "la papelera", pkg: "la caché de paquetes", journal: "los registros de más de 7 días" })[k]).join(", ");
    if (!(await ask(`Se borrará ${what} de ${host.name}. No se puede deshacer.`, "Vaciar"))) return;
    setBusy(true);
    setError("");
    try {
      const before = total(scan, items);
      const next = (await window.nexo.cleanup({ id: sessionId, items })) as Scan;
      setFreed(Math.max(0, before - total(next, items)));
      setScan(next);
    } catch (e) {
      setError(clean(e));
    } finally {
      setBusy(false);
    }
  }

  const rows: [string, React.ReactNode, string, string, boolean][] = scan?.supported
    ? [
        ["trash", <Trash2 size={16} />, "Papelera", scan.trash!.count ? `${scan.trash!.count} ${scan.trash!.count === 1 ? "elemento" : "elementos"} · ${bytes(scan.trash!.bytes)}` : "Vacía", true],
        ["pkg", <Package size={16} />, "Caché de paquetes", scan.pkg!.allowed ? bytes(scan.pkg!.bytes) : "Necesita root o sudo sin contraseña", scan.pkg!.allowed],
        ["journal", <ScrollText size={16} />, "Registros antiguos (más de 7 días)", scan.journal!.allowed ? `Registros ocupan ${bytes(scan.journal!.bytes)}` : "Necesita root o sudo sin contraseña", scan.journal!.allowed],
      ]
    : [];
  const nothing = !rows.some(([k, , , , ok]) => pick[k] && ok && (k !== "trash" || scan?.trash?.count));

  return (
    <Modal title={`Liberar espacio · ${host.name}`} onClose={onClose} width={460}>
      <div className="cleanup">
        {!scan && !error && <SkeletonRows rows={3} />}
        {scan && !scan.supported && (
          <p className="muted">
            <ShieldAlert size={14} /> Esta función solo funciona con servidores Linux.
          </p>
        )}
        {rows.length > 0 && (
          <div className="list">
            {rows.map(([k, icon, title, detail, ok]) => (
              <label key={k} className={`list-row clean-row ${ok ? "" : "off"}`}>
                <span className={`clean-icon ${k}`}>{icon}</span>
                <span className="host-text">
                  <b>{title}</b>
                  <small>{detail}</small>
                </span>
                <input type="checkbox" className="switch" disabled={!ok || busy} checked={ok && pick[k]} onChange={(e) => setPick({ ...pick, [k]: e.target.checked })} aria-label={title} />
              </label>
            ))}
          </div>
        )}
        {freed !== null && (
          <p className="clean-done">
            <CheckCircle2 size={16} /> Listo. Se liberaron {bytes(freed)}.
          </p>
        )}
        {error && <p className="error">{error}</p>}
      </div>
      <footer>
        <button className="ghost" onClick={onClose}>
          Cerrar
        </button>
        <button className="primary" disabled={!scan?.supported || busy || nothing} onClick={run}>
          <Trash2 size={14} /> {busy ? "Vaciando…" : "Vaciar"}
        </button>
      </footer>
    </Modal>
  );
}
