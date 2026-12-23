import { useEffect, useState } from "react";
import { RotateCw, WifiOff, X } from "lucide-react";

/** Retry plan after a lost connection: quick at first (a reboot takes ~30-90 s), then every 10 s, for up to 10 minutes. */
const STEPS = [2, 3, 4, 5, 5, 8, 10];
export const GIVE_UP_MS = 10 * 60_000;

export interface Retry {
  /** Attempt number, from 1. */
  n: number;
  /** When the connection was lost. */
  since: number;
  /** When the next attempt starts; 0 while an attempt is running. */
  at: number;
}

/** The next attempt, or null when it is time to give up. */
export function nextRetry(prev?: Retry | null, now = Date.now()): Retry | null {
  const since = prev?.since ?? now;
  if (now - since > GIVE_UP_MS) return null;
  const n = (prev?.n ?? 0) + 1;
  return { n, since, at: now + STEPS[Math.min(n - 1, STEPS.length - 1)] * 1000 };
}

function useNow(on: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

function elapsed(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

/**
 * A small bar over the session while Nexus reconnects on its own. It never blocks the
 * screen: the last output stays visible, and the tab can be closed at any time.
 */
export function ReconnectBar({ retry, onNow, onCancel }: { retry: Retry; onNow(): void; onCancel(): void }) {
  const now = useNow(true);
  const wait = retry.at ? Math.ceil((retry.at - now) / 1000) : 0;
  return (
    <div className="reconnect-bar" role="status" aria-live="polite">
      <span className="reconnect-icon">
        <WifiOff size={14} />
      </span>
      <span className="reconnect-text">
        <b>Reconectando…</b>
        <span>
          {wait > 0 ? `Intento ${retry.n} en ${wait} s` : `Intento ${retry.n}…`} · sin conexión hace {elapsed(now - retry.since)}
        </span>
      </span>
      <button className="ghost small" onClick={onNow} disabled={!retry.at}>
        <RotateCw size={13} className={retry.at ? "" : "spin"} /> Ahora
      </button>
      <button className="icon" onClick={onCancel} title="Dejar de reconectar" aria-label="Dejar de reconectar">
        <X size={14} />
      </button>
    </div>
  );
}
