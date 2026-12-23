import { useState } from "react";
import { Eye, EyeOff, Activity, Check, Monitor, TerminalSquare, KeyRound, Keyboard, ScanSearch, Waypoints } from "lucide-react";
import { Modal } from "./Modal";
import { LAYOUTS } from "../lib/keymap.mjs";
import type { Auth, Host, ProbeResult, SshKey } from "../types";
import { parseAddress } from "../lib/address";
import { ProbeView } from "./ProbeView";
import { Avatar, HOST_COLORS, hostColor, osOf, OsGlyph } from "./Avatar";
import { OS } from "../lib/osIcons";
import { Select, Combo, hostOptions } from "./Select";

const OS_ORDER = ["windows", "ubuntu", "debian", "centos", "rocky", "alma", "fedora", "redhat", "arch", "manjaro", "mint", "kali", "alpine", "opensuse", "nixos", "gentoo", "raspberrypi", "proxmox", "freebsd", "linux", "macos"];

type Save = Partial<Host> & { password?: string | null; sshPassword?: string | null };

interface Props {
  host?: Host;
  protocol?: "vnc" | "ssh";
  groups: string[];
  hosts: Host[];
  keys: SshKey[];
  onClose(): void;
  onSave(h: Save, connect: boolean): Promise<void>;
  onKeychain(): void;
}

function Secret({ value, onChange, placeholder }: { value: string; onChange(v: string): void; placeholder: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="password">
      <input type={show ? "text" : "password"} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" />
      <button type="button" className="icon" onClick={() => setShow(!show)} aria-label="Mostrar contraseña">
        {show ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>
    </div>
  );
}

function AuthFields({ auth, setAuth, keyId, setKeyId, keys, sshPassword, setSshPassword, hasSaved, onKeychain }: {
  auth: Auth; setAuth(a: Auth): void; keyId: string; setKeyId(k: string): void; keys: SshKey[];
  sshPassword: string; setSshPassword(v: string): void; hasSaved: boolean; onKeychain(): void;
}) {
  return (
    <>
      <div className="segment">
        {([["password", "Contraseña"], ["key", "Clave del llavero"], ["agent", "Agente SSH"]] as [Auth, string][]).map(([v, l]) => (
          <button type="button" key={v} className={auth === v ? "on" : ""} onClick={() => setAuth(v)}>
            {l}
          </button>
        ))}
      </div>
      {auth === "password" && (
        <label>
          Contraseña SSH
          <Secret value={sshPassword} onChange={setSshPassword} placeholder={hasSaved ? "Guardada · escribe para cambiarla" : "Opcional · se pedirá al conectar"} />
        </label>
      )}
      {auth === "key" &&
        (keys.length ? (
          <label>
            Clave
            <Select
              value={keyId}
              onChange={setKeyId}
              aria-label="Clave"
              placeholder="Elige una clave…"
              options={keys.map((k) => ({ value: k.id, label: k.name, hint: k.type.replace("ssh-", ""), icon: <KeyRound size={14} /> }))}
            />
          </label>
        ) : (
          <p className="muted small-note">
            Aún no tienes claves.{" "}
            <button type="button" className="link" onClick={onKeychain}>
              Abrir el llavero
            </button>
          </p>
        ))}
      {auth === "agent" && <small className="muted">Usa las claves cargadas en el agente de OpenSSH de Windows o en Pageant (se elige en Personalizar).</small>}
    </>
  );
}

export function HostForm({ host, protocol: initial, groups, hosts, keys, onClose, onSave, onKeychain }: Props) {
  const [protocol, setProtocol] = useState<"vnc" | "ssh">(host?.protocol ?? initial ?? "vnc");
  const [name, setName] = useState(host?.name ?? "");
  const [address, setAddress] = useState(host ? host.host : "");
  const [port, setPort] = useState(String(host?.port ?? (protocol === "ssh" ? 22 : 5900)));
  const [password, setPassword] = useState("");
  const [forget, setForget] = useState(false);
  const [group, setGroup] = useState(host?.group ?? "");
  const [layout, setLayout] = useState(host?.layout ?? "us");
  const [note, setNote] = useState(host?.note ?? "");
  const [color, setColor] = useState(host?.color ?? "");
  const [os, setOs] = useState(host?.os ?? "");
  const [username, setUsername] = useState(host?.username || "root");
  const [auth, setAuth] = useState<Auth>(host?.auth ?? "password");
  const [keyId, setKeyId] = useState(host?.keyId ?? "");
  const [sshPassword, setSshPassword] = useState("");
  const [jumpId, setJumpId] = useState(host?.jumpId ?? "");
  const bastions = hosts.filter((x) => x.protocol === "ssh" && x.id !== host?.id);
  const jumpOptions = [{ value: "", label: "Conexión directa", icon: <Waypoints size={14} /> }, ...hostOptions(bastions)];
  const t = host?.tunnel ?? { enabled: false };
  const [tunnel, setTunnel] = useState(!!t.enabled);
  const [tHost, setTHost] = useState(t.host ?? "");
  const [tPort, setTPort] = useState(String(t.port ?? 22));
  const [tUser, setTUser] = useState(t.username || "root");
  const [tAuth, setTAuth] = useState<Auth>(t.auth ?? "password");
  const [tKey, setTKey] = useState(t.keyId ?? "");
  const [tTarget, setTTarget] = useState(t.target ?? "127.0.0.1");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [probe, setProbe] = useState<ProbeResult | null>(null);

  function switchProtocol(p: "vnc" | "ssh") {
    setProtocol(p);
    if (p === "ssh" && (port === "5900" || port === "")) setPort("22");
    if (p === "vnc" && port === "22") setPort("5900");
    setProbe(null);
  }

  function values() {
    let h = address.trim();
    let p = Number(port);
    if (/[:\]]\d+$/.test(h) || h.startsWith("vnc://") || h.startsWith("ssh://")) {
      const parsed = parseAddress(h.replace(/^ssh:\/\//, ""));
      h = parsed.host;
      p = parsed.port;
    }
    return { host: h, port: p };
  }

  async function test() {
    setError("");
    setProbe(null);
    try {
      setBusy(true);
      setProbe(await window.nexo.probe(values()));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(connect: boolean) {
    setError("");
    try {
      const v = values();
      if (protocol === "ssh" && auth === "key" && !keyId) throw new Error("Elige la clave del llavero que usará este equipo.");
      if (protocol === "vnc" && tunnel && tAuth === "key" && !tKey) throw new Error("Elige la clave del llavero para el túnel SSH.");
      setBusy(true);
      await onSave(
        {
          id: host?.id,
          protocol,
          name: name.trim() || v.host,
          ...v,
          group,
          layout: layout as Host["layout"],
          note,
          color,
          os,
          favorite: host?.favorite ?? false,
          inputMode: host?.inputMode ?? "adapt",
          username: protocol === "ssh" ? username.trim() : "",
          auth,
          keyId: auth === "key" ? keyId : "",
          jumpId: protocol === "ssh" || tunnel ? jumpId : "",
          tunnel:
            protocol === "vnc" && tunnel
              ? { enabled: true, host: tHost.trim(), port: Number(tPort) || 22, username: tUser.trim(), auth: tAuth, keyId: tAuth === "key" ? tKey : "", target: tTarget.trim() || "127.0.0.1" }
              : { enabled: false },
          password: forget ? null : password || undefined,
          sshPassword: sshPassword || undefined,
        },
        connect,
      );
    } catch (e: any) {
      setError(e.message?.replace(/^Error invoking remote method '[^']+': (Error: )?/, ""));
      setBusy(false);
    }
  }

  const preview = { name: name || address || "?", host: address, color, os, detectedOs: host?.detectedOs };
  return (
    <Modal title={host ? "Editar equipo" : "Nuevo equipo"} onClose={onClose} width={500}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(true);
        }}
      >
        <div className="segment big">
          <button type="button" className={protocol === "vnc" ? "on" : ""} onClick={() => switchProtocol("vnc")}>
            <Monitor size={14} /> Consola VNC
          </button>
          <button type="button" className={protocol === "ssh" ? "on" : ""} onClick={() => switchProtocol("ssh")}>
            <TerminalSquare size={14} /> Terminal SSH
          </button>
        </div>
        <div className="row">
          <label className="grow">
            Dirección
            <input autoFocus value={address} onChange={(e) => setAddress(e.target.value)} placeholder="IP o nombre, p. ej. 185.2.3.4" spellCheck={false} />
          </label>
          <label style={{ width: 100 }}>
            Puerto
            <input value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, ""))} inputMode="numeric" aria-label="Puerto" />
          </label>
        </div>
        <div className="row name-row">
          <Avatar host={preview} size={40} />
          <label className="grow">
            Nombre
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Opcional" />
          </label>
          <label style={{ width: 200 }}>
            Sistema
            <Select
              value={os}
              onChange={setOs}
              aria-label="Sistema del servidor"
              options={[
                {
                  value: "",
                  label: host?.detectedOs ? `Detectado: ${OS[host.detectedOs]?.name ?? host.detectedOs}` : protocol === "ssh" ? "Detectar al conectar" : "Sin especificar",
                  icon: host?.detectedOs && OS[host.detectedOs] ? <OsGlyph os={host.detectedOs} size={15} /> : <ScanSearch size={15} />,
                },
                ...OS_ORDER.map((k) => ({ value: k, label: OS[k].name, icon: <OsGlyph os={k} size={15} /> })),
              ]}
            />
          </label>
        </div>
        {!osOf(preview) && <div className="swatches" role="radiogroup" aria-label="Color del equipo">
          <span className="label">Color</span>
          {HOST_COLORS.map((c) => {
            const on = (color || hostColor({ ...preview, color: "" })) === c;
            return (
              <button key={c} type="button" className={`swatch-dot ${on ? "on" : ""}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={c}>
                {on && <Check size={11} strokeWidth={3} />}
              </button>
            );
          })}
        </div>}

        {protocol === "ssh" ? (
          <fieldset className="group-box">
            <label>
              Usuario
              <input value={username} onChange={(e) => setUsername(e.target.value)} spellCheck={false} aria-label="Usuario" />
            </label>
            <AuthFields auth={auth} setAuth={setAuth} keyId={keyId} setKeyId={setKeyId} keys={keys} sshPassword={sshPassword} setSshPassword={setSshPassword} hasSaved={!!host?.hasSshPassword} onKeychain={onKeychain} />
            {bastions.length > 0 && (
              <label>
                Saltar por
                <Select value={jumpId} onChange={setJumpId} aria-label="Saltar por" options={jumpOptions} />
                <small>Entra primero a ese servidor y desde él a este (jump host / bastión).</small>
              </label>
            )}
          </fieldset>
        ) : (
          <>
            <label>
              Contraseña VNC
              <Secret
                value={password}
                onChange={(v) => {
                  setPassword(v);
                  setForget(false);
                }}
                placeholder={host?.hasPassword ? "Guardada · escribe para cambiarla" : "Opcional · se pedirá si hace falta"}
              />
              <small>Es la contraseña de VNC del panel de tu proveedor, no la de root. Se guarda cifrada por Windows.</small>
              {host?.hasPassword && (
                <span className="check">
                  <input type="checkbox" checked={forget} onChange={(e) => setForget(e.target.checked)} /> Olvidar la contraseña guardada
                </span>
              )}
            </label>
            <fieldset className="group-box">
              <span className="check">
                <input type="checkbox" checked={tunnel} onChange={(e) => setTunnel(e.target.checked)} aria-label="Conectar por túnel SSH" /> <b>Conectar por túnel SSH</b>
              </span>
              <small className="muted">El VNC viaja cifrado dentro de SSH. Útil cuando VNC escucha solo en el servidor.</small>
              {tunnel && (
                <>
                  <div className="row">
                    <label className="grow">
                      Servidor SSH
                      <input value={tHost} onChange={(e) => setTHost(e.target.value)} placeholder={address || "El mismo de arriba"} spellCheck={false} />
                    </label>
                    <label style={{ width: 90 }}>
                      Puerto SSH
                      <input value={tPort} onChange={(e) => setTPort(e.target.value.replace(/\D/g, ""))} inputMode="numeric" />
                    </label>
                  </div>
                  <div className="row">
                    <label className="grow">
                      Usuario
                      <input value={tUser} onChange={(e) => setTUser(e.target.value)} spellCheck={false} />
                    </label>
                    <label className="grow">
                      VNC visto desde el servidor
                      <input value={tTarget} onChange={(e) => setTTarget(e.target.value)} spellCheck={false} />
                    </label>
                  </div>
                  <AuthFields auth={tAuth} setAuth={setTAuth} keyId={tKey} setKeyId={setTKey} keys={keys} sshPassword={sshPassword} setSshPassword={setSshPassword} hasSaved={!!host?.hasSshPassword} onKeychain={onKeychain} />
                  {bastions.length > 0 && (
                    <label>
                      Saltar por
                      <Select value={jumpId} onChange={setJumpId} aria-label="Saltar por" options={jumpOptions} />
                      <small>Entra primero a ese servidor y desde él a este (jump host / bastión).</small>
                    </label>
                  )}
                </>
              )}
            </fieldset>
          </>
        )}

        <div className="row">
          <label className="grow">
            Grupo
            <Combo value={group} onChange={setGroup} suggestions={groups} placeholder="Opcional" aria-label="Grupo" />
          </label>
          {protocol === "vnc" && (
            <label className="grow">
              Teclado del servidor
              <Select
                value={layout}
                onChange={(v) => setLayout(v as Host["layout"])}
                aria-label="Teclado del servidor"
                options={Object.entries(LAYOUTS).map(([k, v]) => ({ value: k, label: v as string, icon: <Keyboard size={14} /> }))}
              />
            </label>
          )}
        </div>
        <label>
          Nota
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="Opcional · no pongas contraseñas aquí" />
        </label>
        {probe && <ProbeView result={probe} />}
        {error && <p className="error">{error}</p>}
        <footer>
          {protocol === "vnc" && !tunnel && (
            <button type="button" className="ghost" onClick={test} disabled={busy || !address.trim()}>
              <Activity size={14} /> Probar
            </button>
          )}
          <span className="grow" />
          <button type="button" className="ghost" onClick={() => submit(false)} disabled={busy || !address.trim()}>
            Guardar
          </button>
          <button type="submit" className="primary" disabled={busy || !address.trim()}>
            Guardar y conectar
          </button>
        </footer>
      </form>
    </Modal>
  );
}
