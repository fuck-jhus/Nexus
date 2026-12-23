import { useState } from "react";
import { Logo } from "./Logo";
import { Lock } from "lucide-react";

const clean = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** Full-window lock. Main refuses every other call until the PIN is right. */
export function LockScreen({ onUnlocked }: { onUnlocked(): void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="lockscreen">
      <form
        className="lock-card"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await window.nexo.unlock(pin);
            setPin("");
            onUnlocked();
          } catch (x) {
            setError(clean(x));
            setPin("");
          } finally {
            setBusy(false);
          }
        }}
      >
        <span className="lock-logo">
          <Logo size={64} />
          <span className="lock-badge">
            <Lock size={13} />
          </span>
        </span>
        <h1>Nexus está bloqueado</h1>
        <p className="muted">Escribe tu PIN para continuar. Tus sesiones siguen abiertas.</p>
        <input type="password" autoFocus value={pin} onChange={(e) => setPin(e.target.value)} placeholder="PIN" aria-label="PIN" inputMode="numeric" autoComplete="off" className="pin" />
        {error && <p className="error">{error}</p>}
        <button className="primary wide" disabled={busy || pin.length < 4}>
          Desbloquear
        </button>
      </form>
    </div>
  );
}
