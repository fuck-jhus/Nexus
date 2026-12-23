import { useEffect, useState } from "react";
import { ShieldAlert, ShieldQuestion } from "lucide-react";
import type { PromptRequest } from "../types";
import { Modal } from "./Modal";

/** Answers questions from the SSH layer: passwords, passphrases and host keys. */
export function Prompts() {
  const [queue, setQueue] = useState<PromptRequest[]>([]);
  const [value, setValue] = useState("");
  useEffect(() => window.nexo.onPrompt((p) => setQueue((q) => [...q, p])), []);
  useEffect(() => window.nexo.onPromptCancel(({ pid }) => setQueue((q) => q.filter((x) => x.pid !== pid))), []);
  const p = queue[0];
  if (!p) return null;
  const answer = (v: unknown) => {
    void window.nexo.answerPrompt({ pid: p.pid, value: v });
    setQueue((q) => q.slice(1));
    setValue("");
  };

  if (p.kind === "hostkey") {
    const changed = !!p.previous;
    return (
      <Modal title={changed ? "¡La huella del servidor cambió!" : "¿Confías en este servidor?"} onClose={() => answer(false)} width={460}>
        <div className="form">
          <div className={`hostkey ${changed ? "bad" : ""}`}>
            {changed ? <ShieldAlert size={22} /> : <ShieldQuestion size={22} />}
            <div>
              <b className="mono">{p.host}</b>
              <p className="muted">
                {changed
                  ? "La clave del servidor no coincide con la que guardaste. Puede ser una reinstalación del VPS o alguien interceptando la conexión. Si no reinstalaste el servidor, cancela."
                  : "Es la primera vez que te conectas. Comprueba que la huella coincide con la del servidor (ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub)."}
              </p>
            </div>
          </div>
          {changed && (
            <p className="mono fp old">
              Antes: {p.previous}
            </p>
          )}
          <p className="mono fp">
            {p.type} · {p.fingerprint}
          </p>
          <footer>
            <button className="ghost" onClick={() => answer(false)} autoFocus={changed}>
              Cancelar
            </button>
            <button className={changed ? "ghost danger" : "primary"} onClick={() => answer(true)} autoFocus={!changed}>
              {changed ? "Confiar en la nueva huella" : "Confiar y conectar"}
            </button>
          </footer>
        </div>
      </Modal>
    );
  }

  const title = p.kind === "passphrase" ? `Frase de paso de «${p.name}»` : `Contraseña de ${p.username}@${p.host}`;
  return (
    <Modal title={title} onClose={() => answer(null)} width={400}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          answer(value);
        }}
      >
        {p.message && <p className="muted">{p.message}</p>}
        <input type="password" autoFocus value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" aria-label={title} />
        <footer>
          <button type="button" className="ghost" onClick={() => answer(null)}>
            Cancelar
          </button>
          <button className="primary" disabled={!value}>
            Continuar
          </button>
        </footer>
      </form>
    </Modal>
  );
}
