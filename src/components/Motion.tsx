import { useEffect, useRef, useState, type ReactNode } from "react";
import { ClipboardCheck, Copy, ClipboardPaste, Wifi } from "lucide-react";

/** Keeps its children on screen for `ms` after `show` turns false, so they can fade out. */
export function Presence({ show, ms = 260, children }: { show: boolean; ms?: number; children: ReactNode }) {
  const [mounted, setMounted] = useState(show);
  useEffect(() => {
    if (show) return setMounted(true);
    const t = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(t);
  }, [show, ms]);
  if (!show && !mounted) return null;
  return <div className={`presence ${show ? "" : "leaving"}`}>{children}</div>;
}

export interface PillState {
  kind: "pasting" | "pasted" | "copied" | "reconnected";
  text: string;
  progress?: number;
}

/** A small floating pill for paste and copy feedback. `hold` hides it after that many ms. */
export function usePill() {
  const [pill, setPill] = useState<PillState | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [glow, setGlow] = useState(0);
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  function show(next: PillState, hold?: number) {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setLeaving(false);
    setPill(next);
    if (next.kind !== "pasting" && hold) {
      timers.current.push(window.setTimeout(() => setLeaving(true), hold));
      timers.current.push(window.setTimeout(() => setPill(null), hold + 200));
    }
  }
  return { pill, leaving, glow, show, flashGlow: () => setGlow((n) => n + 1) };
}

export function Pill({ pill, leaving, onCancel }: { pill: PillState | null; leaving: boolean; onCancel?(): void }) {
  if (!pill) return null;
  const Icon = pill.kind === "copied" ? Copy : pill.kind === "pasted" ? ClipboardCheck : pill.kind === "reconnected" ? Wifi : ClipboardPaste;
  return (
    <div className={`flash ${pill.kind} ${leaving ? "leaving" : ""}`} role="status">
      <span className="flash-icon">
        <Icon size={14} />
      </span>
      <span className="flash-text">{pill.text}</span>
      {pill.kind === "pasting" && (
        <>
          <span className="flash-bar">
            <i style={{ transform: `scaleX(${pill.progress ?? 0})` }} />
          </span>
          <span className="flash-pct">{Math.round((pill.progress ?? 0) * 100)} %</span>
          {onCancel && <button onClick={onCancel}>Cancelar (Esc)</button>}
        </>
      )}
    </div>
  );
}

/** A soft accent ring that sweeps around the console once each time `n` changes. */
export function Glow({ n }: { n: number }) {
  return n ? <div key={n} className="paste-glow" aria-hidden /> : null;
}

export function plural(n: number, one: string, many: string) {
  return `${n.toLocaleString("es")} ${n === 1 ? one : many}`;
}

/** Placeholder rows that shimmer while a list loads. */
export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <div className="skeleton-rows" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="skeleton-row" style={{ animationDelay: `${i * 40}ms` }}>
          <span className="skeleton" style={{ width: 16 }} />
          <span className="skeleton" style={{ width: `${38 + ((i * 23) % 34)}%` }} />
          <span className="grow" />
          <span className="skeleton" style={{ width: 54 }} />
        </div>
      ))}
    </div>
  );
}
