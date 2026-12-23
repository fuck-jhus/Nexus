import { Fragment, useEffect, useState } from "react";
import { Timer, Lock, ShieldCheck, Archive, History as HistoryIcon, Download, Upload, Trash2, CheckCircle2, XCircle, AlertTriangle, ClipboardCheck } from "lucide-react";
import type { HistoryEvent, Host, LockInfo, Settings, Notice } from "../types";
import { Modal } from "./Modal";
import { Avatar } from "./Avatar";
import { Select } from "./Select";

const clean = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

/** "Hoy", "Ayer" or the date, for the day dividers. */
function dayLabel(at: number) {
  const d = new Date(at);
  const today = new Date();
  const diff = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Ayer";
  return d.toLocaleDateString("es", { weekday: "long", day: "numeric", month: "long" });
}

const KIND: Record<string, string> = {
  ssh: "Terminal",
  sftp: "Archivos",
  vnc: "Consola VNC",
  tunnel: "Túnel VNC",
  forward: "Reenvío de puertos",
  jump: "Salto",
  install: "Instalar clave",
  audit: "Revisión",
  backup: "Respaldo",
};

interface Props {
  hosts: Host[];
  lock: LockInfo;
  settings: Settings;
  onSettings(patch: Partial<Settings>): void;
  onLock(info: LockInfo): void;
  onAudit(h: Host): void;
  onNotice(n: Notice): void;
  onRestored(): void;
  ask(text: string, action: string): Promise<boolean>;
}

export function Security({ hosts, lock, settings, onSettings, onLock, onAudit, onNotice, onRestored, ask }: Props) {
  const [pinDialog, setPinDialog] = useState<"set" | "change" | "disable" | null>(null);
  const [backup, setBackup] = useState<{ mode: "export" } | { mode: "import"; token: string; name: string } | null>(null);
  const [events, setEvents] = useState<HistoryEvent[]>([]);
  const [filter, setFilter] = useState<"all" | "fail" | "hostkey">("all");
  useEffect(() => {
    void window.nexo.history().then(setEvents);
    return window.nexo.onHistory((e) => setEvents((list) => [e, ...list].slice(0, 500)));
  }, []);
  const ssh = hosts.filter((h) => h.protocol === "ssh");
  const shown = events.filter((e) => filter === "all" || (filter === "fail" ? e.result === "fail" : e.result.startsWith("hostkey"))).slice(0, 80);

  return (
    <div className="home security">
      <header className="home-head">
        <div>
          <h1>Seguridad</h1>
          <p className="muted">Protege Nexus, revisa tus servidores y guarda una copia de todo.</p>
        </div>
      </header>

      <div className="sec-grid">
        <section className="sec-card">
          <h3>
            <span className="sec-icon tone-blue"><Lock size={17} strokeWidth={1.9} /></span> Bloqueo de Nexus
          </h3>
          <p className="muted">Pide un PIN al abrir Nexus, al bloquear Windows y tras un rato sin usarlo. Las sesiones siguen abiertas detrás.</p>
          <label className="switch-row">
            <span>{lock.enabled ? "Activado" : "Desactivado"}</span>
            <input type="checkbox" className="switch" checked={lock.enabled} onChange={() => setPinDialog(lock.enabled ? "disable" : "set")} aria-label="Bloqueo con PIN" />
          </label>
          {lock.enabled && (
            <>
              <label className="row-label">
                Bloquear tras
                <Select
                  value={String(lock.minutes)}
                  onChange={async (v) => onLock(await window.nexo.setLockMinutes(Number(v)))}
                  aria-label="Bloquear tras"
                  options={[
                    ...[1, 5, 10, 15, 30, 60].map((m) => ({ value: String(m), label: `${m} min sin usar`, icon: <Timer size={14} /> })),
                    { value: "0", label: "Solo al bloquear Windows", icon: <Lock size={14} /> },
                  ]}
                />
              </label>
              <div className="row-gap">
                <button className="ghost small" onClick={async () => onLock(await window.nexo.lockNow())}>
                  <Lock size={13} /> Bloquear ahora
                </button>
                <button className="ghost small" onClick={() => setPinDialog("change")}>
                  Cambiar PIN
                </button>
              </div>
            </>
          )}
        </section>

        <section className="sec-card">
          <h3>
            <span className="sec-icon tone-green"><ShieldCheck size={17} strokeWidth={1.9} /></span> Revisión de servidores
          </h3>
          <p className="muted">Comprueba contraseñas de root, firewall, fail2ban, actualizaciones y puertos abiertos. Cada problema trae su arreglo.</p>
          {ssh.length === 0 ? (
            <p className="muted small-note">Agrega un equipo SSH para revisarlo.</p>
          ) : (
            <div className="sec-hosts">
              {ssh.map((h) => (
                <button key={h.id} className="sec-host" onClick={() => onAudit(h)}>
                  <Avatar host={h} size={22} />
                  <span className="grow">{h.name}</span>
                  <span className="link">Revisar</span>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="sec-card">
          <h3>
            <span className="sec-icon tone-purple"><Archive size={17} strokeWidth={1.9} /></span> Respaldo cifrado
          </h3>
          <p className="muted">Un solo archivo con tus equipos, contraseñas, claves, snippets y reglas, cifrado con la contraseña que elijas. Sirve para pasar a otro PC.</p>
          <div className="row-gap">
            <button className="primary small" onClick={() => setBackup({ mode: "export" })}>
              <Download size={13} /> Exportar
            </button>
            <button
              className="ghost small"
              onClick={async () => {
                const f = await window.nexo.pickBackup().catch((e) => (onNotice(clean(e)), null));
                if (f) setBackup({ mode: "import", ...f });
              }}
            >
              <Upload size={13} /> Importar
            </button>
          </div>
        </section>

        <section className="sec-card">
          <h3>
            <span className="sec-icon tone-yellow"><ClipboardCheck size={17} strokeWidth={1.9} /></span> Pegado seguro
          </h3>
          <p className="muted">Antes de pegar en la terminal SSH, avisa si el texto tiene varias líneas o comandos peligrosos como «rm -rf /», «mkfs» o «curl … | sh».</p>
          <label className="switch-row">
            <span>{settings.termPasteGuard ? "Activado" : "Desactivado"}</span>
            <input type="checkbox" className="switch" checked={settings.termPasteGuard} onChange={(e) => onSettings({ termPasteGuard: e.target.checked })} aria-label="Pegado seguro" />
          </label>
        </section>
      </div>

      <section className="home-group">
        <h3 className="hist-head">
          <HistoryIcon size={15} /> Historial de conexiones <span className="count">{events.length}</span>
          <span className="grow" />
          <div className="segment small">
            {(
              [
                ["all", "Todo"],
                ["fail", "Fallos"],
                ["hostkey", "Huellas"],
              ] as const
            ).map(([v, l]) => (
              <button key={v} className={filter === v ? "on" : ""} onClick={() => setFilter(v)}>
                {l}
              </button>
            ))}
          </div>
          <button
            className="icon"
            title="Borrar historial"
            onClick={async () => {
              if (await ask("¿Borrar todo el historial de conexiones?", "Borrar")) {
                await window.nexo.clearHistory();
                setEvents([]);
              }
            }}
          >
            <Trash2 size={14} />
          </button>
        </h3>
        {shown.length === 0 ? (
          <p className="muted">{events.length ? "Nada con este filtro." : "Aquí verás cada conexión: a qué equipo, cuándo y si funcionó."}</p>
        ) : (
          <div className="hist-table" role="table" aria-label="Historial de conexiones">
            <div className="hist-tr hist-th" role="row">
              <span />
              <span>Equipo</span>
              <span>Tipo</span>
              <span>Resultado</span>
              <span>Dirección</span>
              <span>Hora</span>
            </div>
            {shown.map((e, i) => {
              const day = dayLabel(e.at);
              const showDay = i === 0 || dayLabel(shown[i - 1].at) !== day;
              const result =
                e.result === "ok" ? "Conectado" : e.result === "fail" ? "Falló" : e.result === "hostkey-accepted" ? "Huella aceptada" : "Huella rechazada";
              const detail =
                e.result === "hostkey-accepted"
                  ? `Aceptaste una huella nueva. ${e.detail}`
                  : e.result === "hostkey-rejected"
                    ? `Rechazaste una huella cambiada. ${e.detail}`
                    : e.detail || "";
              return (
                <Fragment key={e.id}>
                  {showDay && <div className="hist-day">{day}</div>}
                  <div className={`hist-tr hist-row ${e.result}`} role="row" title={detail || undefined} style={{ "--i": Math.min(i, 14) } as React.CSSProperties}>
                    <span className="hist-icon">
                      {e.result === "ok" ? <CheckCircle2 size={15} /> : e.result === "fail" ? <XCircle size={15} /> : <AlertTriangle size={15} />}
                    </span>
                    <b className="hist-name">{e.name}</b>
                    <span>
                      <span className={`hist-kind k-${e.kind}`}>{KIND[e.kind] || e.kind}</span>
                    </span>
                    <span className="hist-result">
                      {result}
                      {e.result === "fail" && detail && <small>{detail}</small>}
                    </span>
                    <span className="mono muted hist-addr">{e.address || "—"}</span>
                    <time className="muted">{new Date(e.at).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" })}</time>
                  </div>
                </Fragment>
              );
            })}
          </div>
        )}
      </section>

      {pinDialog && (
        <PinDialog
          mode={pinDialog}
          onClose={() => setPinDialog(null)}
          onDone={(info) => {
            onLock(info);
            setPinDialog(null);
            onNotice(info.enabled ? "PIN guardado. Nexus se bloqueará cuando no lo uses." : "Bloqueo desactivado.");
          }}
        />
      )}
      {backup && (
        <BackupDialog
          value={backup}
          onClose={() => setBackup(null)}
          onDone={(text, restored) => {
            setBackup(null);
            onNotice(text);
            if (restored) onRestored();
          }}
        />
      )}
    </div>
  );
}

function PinDialog({ mode, onClose, onDone }: { mode: "set" | "change" | "disable"; onClose(): void; onDone(i: LockInfo): void }) {
  const [current, setCurrent] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const title = mode === "set" ? "Elige un PIN" : mode === "change" ? "Cambiar PIN" : "Desactivar el bloqueo";
  return (
    <Modal title={title} onClose={onClose} width={380}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          try {
            if (mode === "disable") return onDone(await window.nexo.disableLock(current));
            if (pin !== again) throw new Error("Los dos PIN no coinciden.");
            onDone(await window.nexo.setPin({ pin, current: mode === "change" ? current : undefined }));
          } catch (x) {
            setError(clean(x));
          }
        }}
      >
        {mode !== "set" && (
          <label>
            PIN actual
            <input type="password" autoFocus value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="off" aria-label="PIN actual" />
          </label>
        )}
        {mode !== "disable" && (
          <>
            <label>
              {mode === "change" ? "PIN nuevo" : "PIN"}
              <input type="password" autoFocus={mode === "set"} value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" aria-label="PIN nuevo" placeholder="Al menos 4 caracteres" />
            </label>
            <label>
              Repite el PIN
              <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="off" aria-label="Repite el PIN" />
            </label>
            <small className="muted">Si lo olvidas, borra el archivo lock.json de la carpeta de datos de Nexus. Tus equipos no se pierden.</small>
          </>
        )}
        {error && <p className="error">{error}</p>}
        <footer>
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" disabled={mode === "disable" ? !current : pin.length < 4 || !again}>
            {mode === "disable" ? "Desactivar" : "Guardar"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

function BackupDialog({ value, onClose, onDone }: { value: { mode: "export" } | { mode: "import"; token: string; name: string }; onClose(): void; onDone(text: string, restored: boolean): void }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const exporting = value.mode === "export";
  return (
    <Modal title={exporting ? "Exportar respaldo cifrado" : `Importar ${value.name}`} onClose={onClose} width={420}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          setBusy(true);
          try {
            if (exporting) {
              if (password !== again) throw new Error("Las contraseñas no coinciden.");
              const r = await window.nexo.exportBackup(password);
              if (r) onDone(`Respaldo guardado en ${r.file}: ${r.hosts} equipos, ${r.keys} claves, ${r.snippets} snippets y ${r.rules} reglas.`, false);
            } else {
              const r = await window.nexo.restoreBackup({ token: value.token, password });
              onDone(`Importado: ${r.hosts} equipos, ${r.keys} claves, ${r.snippets} snippets y ${r.rules} reglas.`, true);
            }
          } catch (x) {
            setError(clean(x));
          } finally {
            setBusy(false);
          }
        }}
      >
        <p className="muted small-note">
          {exporting
            ? "El archivo incluye tus contraseñas y claves privadas, cifradas con esta contraseña (AES-256). Sin ella nadie puede abrirlo, ni siquiera tú: guárdala bien."
            : "Los equipos y claves con el mismo nombre interno se actualizan; el resto se añade. Las reglas de puertos se importan detenidas."}
        </p>
        <label>
          Contraseña del respaldo
          <input type="password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" aria-label="Contraseña del respaldo" placeholder={exporting ? "Al menos 8 caracteres" : ""} />
        </label>
        {exporting && (
          <label>
            Repítela
            <input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="off" aria-label="Repite la contraseña" />
          </label>
        )}
        {error && <p className="error">{error}</p>}
        <footer>
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" disabled={busy || (exporting ? password.length < 8 || !again : !password)}>
            {exporting ? "Elegir dónde guardar" : "Importar"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}
