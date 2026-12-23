import { CheckCircle2, XCircle } from "lucide-react";
import type { ProbeResult } from "../types";

const STEPS = [
  ["tcp", "Red: llegar a la IP y al puerto"],
  ["version", "VNC: el servidor responde"],
  ["security", "Seguridad: métodos de acceso"],
] as const;

export function ProbeView({ result }: { result: ProbeResult }) {
  const failedAt = result.ok ? 3 : Math.max(0, STEPS.findIndex(([s]) => s === result.stage || (s === "security" && result.stage === "security33")));
  return (
    <div className={`probe ${result.ok ? "ok" : "bad"}`}>
      <ul>
        {STEPS.map(([id, label], i) => (
          <li key={id} className={i < failedAt ? "done" : i === failedAt ? "fail" : "todo"}>
            {i < failedAt ? <CheckCircle2 size={15} /> : i === failedAt ? <XCircle size={15} /> : <span className="dot" />}
            {label}
          </li>
        ))}
      </ul>
      <p>{result.message}</p>
      {result.security && (
        <small>
          {result.version && `RFB ${result.version} · `}
          {result.security.map((s) => s.name).join(", ")}
          {result.ok && ` · ${result.ms} ms`}
        </small>
      )}
    </div>
  );
}
