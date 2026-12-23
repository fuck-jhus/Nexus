import { useEffect, useState } from "react";
import { Copy, FileKey, KeyRound, Plus, ShieldCheck, Trash2, Pencil, Upload, ServerCog, Loader2 } from "lucide-react";
import type { Host, KnownHost, SshKey, Notice } from "../types";
import { Modal } from "./Modal";
import { Select, hostOptions } from "./Select";

const clean = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

interface Props {
  onNotice(n: Notice): void;
  ask(text: string, action: string): Promise<boolean>;
  askText(title: string, value: string, action: string): Promise<string | null>;
  onKeys(keys: SshKey[]): void;
  hosts: Host[];
  onHosts(hosts: Host[]): void;
  onAudit(hostId: string): void;
}

export function Keychain({ onNotice, ask, askText, onKeys, hosts, onHosts, onAudit }: Props) {
  const [install, setInstall] = useState<SshKey | null>(null);
  const [keys, setKeys] = useState<SshKey[]>([]);
  const [known, setKnown] = useState<KnownHost[]>([]);
  const [dialog, setDialog] = useState<"generate" | "import" | null>(null);

  const load = async () => {
    const r = await window.nexo.keys();
    setKeys(r.keys);
    setKnown(r.known);
    onKeys(r.keys);
  };
  useEffect(() => void load(), []);
  const update = (k: SshKey[]) => (setKeys(k), onKeys(k));

  return (
    <div className="home">
      <header className="home-head">
        <div>
          <h1>Llavero</h1>
          <p className="muted">Claves SSH y servidores de confianza. Todo se guarda cifrado con tu usuario de Windows.</p>
        </div>
        <div className="row-gap">
          <button className="ghost" onClick={() => setDialog("import")}>
            <Upload size={14} /> Importar
          </button>
          <button className="primary" onClick={() => setDialog("generate")}>
            <Plus size={14} /> Generar clave
          </button>
        </div>
      </header>

      <section className="home-group">
        <h3>
          Claves <span className="count">{keys.length}</span>
        </h3>
        {keys.length === 0 ? (
          <div className="empty-state small">
            <span className="empty-art">
              <KeyRound size={28} />
            </span>
            <p className="muted">Genera una clave nueva o importa la tuya (OpenSSH, PEM o PuTTY .ppk).</p>
          </div>
        ) : (
          <div className="list">
            {keys.map((k) => (
              <div key={k.id} className="list-row">
                <span className="key-icon">
                  <FileKey size={17} />
                </span>
                <span className="host-text">
                  <b>{k.name}</b>
                  <small className="mono">
                    {k.type.replace("ssh-", "")} · {k.fingerprint}
                    {k.hasPassphrase && (k.savedPassphrase ? " · frase guardada" : " · pide frase")}
                  </small>
                </span>
                <button
                  className="ghost small"
                  onClick={() => {
                    void window.nexo.writeClipboard(k.publicKey);
                    onNotice("Clave pública copiada. Pégala en ~/.ssh/authorized_keys del servidor.");
                  }}
                >
                  <Copy size={13} /> Copiar pública
                </button>
                <button className="ghost small" onClick={() => setInstall(k)} title="Añadir la clave a ~/.ssh/authorized_keys de un servidor">
                  <ServerCog size={13} /> Instalar en servidor
                </button>
                <button
                  className="icon"
                  title="Renombrar"
                  onClick={async () => {
                    const name = await askText("Renombrar clave", k.name, "Guardar");
                    if (name) update(await window.nexo.renameKey({ id: k.id, name }));
                  }}
                >
                  <Pencil size={14} />
                </button>
                <button
                  className="icon"
                  title="Eliminar"
                  onClick={async () => {
                    if (await ask(`¿Eliminar la clave «${k.name}»? Los equipos que la usan dejarán de poder entrar con ella.`, "Eliminar"))
                      update(await window.nexo.removeKey(k.id));
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="home-group">
        <h3>
          Servidores de confianza <span className="count">{known.length}</span>
        </h3>
        {known.length === 0 ? (
          <p className="muted">Aparecerán aquí cuando aceptes la huella de un servidor SSH.</p>
        ) : (
          <div className="list">
            {known.map((h) => (
              <div key={h.host} className="list-row">
                <span className="key-icon ok">
                  <ShieldCheck size={17} />
                </span>
                <span className="host-text">
                  <b className="mono">{h.host}</b>
                  <small className="mono">
                    {h.type} · {h.fingerprint}
                  </small>
                </span>
                <button
                  className="icon"
                  title="Olvidar"
                  onClick={async () => {
                    if (await ask(`¿Olvidar la huella de ${h.host}? La próxima conexión pedirá confirmarla otra vez.`, "Olvidar")) setKnown(await window.nexo.forgetHost(h.host));
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {install && (
        <InstallDialog
          sshKey={install}
          hosts={hosts.filter((h) => h.protocol === "ssh")}
          onClose={() => setInstall(null)}
          onHosts={onHosts}
          onAudit={(id) => (setInstall(null), onAudit(id))}
        />
      )}
      {dialog && (
        <KeyDialog
          mode={dialog}
          onClose={() => setDialog(null)}
          onDone={(k) => {
            update(k);
            setDialog(null);
            onNotice("Clave guardada en el llavero.");
          }}
        />
      )}
    </div>
  );
}

function KeyDialog({ mode, onClose, onDone }: { mode: "generate" | "import"; onClose(): void; onDone(k: SshKey[]): void }) {
  const [name, setName] = useState("");
  const [type, setType] = useState("ed25519");
  const [privateKey, setPrivateKey] = useState("");
  const [passphrase, setPassphrase] = useState("");
  const [save, setSave] = useState(true);
  const [needsPass, setNeedsPass] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError("");
    setBusy(true);
    try {
      const keys =
        mode === "generate"
          ? await window.nexo.generateKey({ name: name || `Clave ${type}`, type, bits: 4096, passphrase: passphrase || undefined, savePassphrase: save })
          : await window.nexo.importKey({ name, privateKey, passphrase: passphrase || undefined, savePassphrase: save });
      onDone(keys);
    } catch (e) {
      const m = clean(e);
      if (/frase de paso/.test(m)) setNeedsPass(true);
      setError(m);
      setBusy(false);
    }
  }

  return (
    <Modal title={mode === "generate" ? "Generar clave SSH" : "Importar clave SSH"} onClose={onClose} width={480}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label>
          Nombre
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Por ejemplo: Portátil" />
        </label>
        {mode === "generate" ? (
          <div className="segment">
            {[
              ["ed25519", "Ed25519 (recomendada)"],
              ["rsa", "RSA 4096"],
              ["ecdsa", "ECDSA"],
            ].map(([v, l]) => (
              <button type="button" key={v} className={type === v ? "on" : ""} onClick={() => setType(v)}>
                {l}
              </button>
            ))}
          </div>
        ) : (
          <label>
            Clave privada
            <textarea
              rows={6}
              className="mono"
              value={privateKey}
              onChange={(e) => setPrivateKey(e.target.value)}
              placeholder="-----BEGIN OPENSSH PRIVATE KEY-----  o  PuTTY-User-Key-File-3"
              spellCheck={false}
            />
            <button
              type="button"
              className="ghost small"
              onClick={async () => {
                const f = await window.nexo.importKeyFile().catch((e) => (setError(clean(e)), null));
                if (f) {
                  setPrivateKey(f.privateKey);
                  if (!name) setName(f.name);
                }
              }}
            >
              <FileKey size={13} /> Elegir archivo…
            </button>
          </label>
        )}
        {(mode === "generate" || needsPass) && (
          <label>
            Frase de paso {mode === "generate" && <small>(opcional)</small>}
            <input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoComplete="off" autoFocus={needsPass} />
            {(mode === "generate" ? !!passphrase : true) && (
              <span className="check">
                <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} /> Guardar la frase para no escribirla al conectar
              </span>
            )}
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <footer>
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" disabled={busy || (mode === "import" && !privateKey.trim())}>
            {mode === "generate" ? "Generar" : "Importar"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function InstallDialog({ sshKey, hosts, onClose, onHosts, onAudit }: { sshKey: SshKey; hosts: Host[]; onClose(): void; onHosts(hosts: Host[]): void; onAudit(hostId: string): void }) {
  const [done, setDone] = useState<{ text: string; switched: boolean } | null>(null);
  const [hostId, setHostId] = useState(hosts.find((h) => h.keyId !== sshKey.id)?.id || hosts[0]?.id || "");
  const [useIt, setUseIt] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const host = hosts.find((h) => h.id === hostId);
  return (
    <Modal title={`Instalar «${sshKey.name}» en un servidor`} onClose={onClose} width={480}>
      {done ? (
        <div className="form">
          <p className="success-line">
            <ShieldCheck size={18} /> {done.text}
          </p>
          {done.switched && <p className="muted small-note">Ahora puedes apagar el inicio de sesión con contraseña en el servidor: es la mejor protección contra los bots que prueban contraseñas.</p>}
          <footer>
            <button className="ghost" onClick={onClose}>
              Cerrar
            </button>
            {done.switched && (
              <button className="primary" onClick={() => onAudit(hostId)}>
                <ShieldCheck size={14} /> Revisar y apagar contraseñas
              </button>
            )}
          </footer>
        </div>
      ) : (
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          setBusy(true);
          try {
            const r = await window.nexo.installKey({ keyId: sshKey.id, hostId, useIt });
            if (!r.verified) {
              setError(`La clave se añadió, pero el servidor no deja entrar con ella todavía: ${r.verifyError} Revisa que PubkeyAuthentication esté activo en /etc/ssh/sshd_config.`);
              return;
            }
            onHosts(r.hosts);
            setDone({ text: `${r.already ? "La clave ya estaba en el servidor" : "Clave instalada"} y probada en ${host?.name}.${useIt ? " El equipo ahora entra con la clave." : ""}`, switched: useIt });
          } catch (x) {
            setError(clean(x));
          } finally {
            setBusy(false);
          }
        }}
      >
        {hosts.length === 0 ? (
          <p className="muted">Primero agrega un equipo de tipo Terminal SSH.</p>
        ) : (
          <>
            <p className="muted small-note">
              Nexus entra con el método actual del equipo (por ejemplo tu contraseña), añade la clave pública a <span className="mono">~/.ssh/authorized_keys</span> sin borrar las que ya hay y comprueba que funciona.
            </p>
            <label>
              Servidor
              <Select value={hostId} onChange={setHostId} aria-label="Servidor" options={hostOptions(hosts)} />
            </label>
            <span className="check">
              <input type="checkbox" checked={useIt} onChange={(e) => setUseIt(e.target.checked)} /> Usar esta clave para entrar a partir de ahora
            </span>
          </>
        )}
        {error && <p className="error">{error}</p>}
        <footer>
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" disabled={busy || !hostId}>
            {busy ? <Loader2 size={14} className="spin" /> : <ServerCog size={14} />} Instalar
          </button>
        </footer>
      </form>
      )}
    </Modal>
  );
}
