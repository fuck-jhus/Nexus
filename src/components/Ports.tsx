import { useState } from "react";
import { Pencil, Play, Plus, Square, Trash2, Waypoints, ArrowRight } from "lucide-react";
import type { Host, Rule, RuleStatus, Notice } from "../types";
import { Modal } from "./Modal";
import { Select, hostOptions } from "./Select";

const clean = (e: any) => String(e?.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");

const TYPES: Record<Rule["type"], { label: string; help: string }> = {
  local: { label: "Local", help: "Abre un puerto en este PC que lleva a un servicio del servidor. Ej.: una base de datos que solo escucha en el VPS." },
  remote: { label: "Remoto", help: "Abre un puerto en el servidor que lleva a un servicio de este PC. Ej.: enseñar desde el VPS algo que corre en tu PC." },
  dynamic: { label: "Dinámico (SOCKS)", help: "Crea un proxy SOCKS5 en este PC: lo que pase por él sale a Internet desde el servidor." },
};

interface Props {
  rules: Rule[];
  status: Record<string, RuleStatus>;
  hosts: Host[];
  onChange(rules: Rule[]): void;
  onNotice(n: Notice): void;
  ask(text: string, action: string): Promise<boolean>;
}

export function describe(r: Rule) {
  if (r.type === "dynamic") return `SOCKS5 en ${r.bindHost}:${r.bindPort}`;
  if (r.type === "local") return `Este PC ${r.bindHost}:${r.bindPort} → servidor → ${r.destHost}:${r.destPort}`;
  return `Servidor ${r.bindHost}:${r.bindPort} → este PC → ${r.destHost}:${r.destPort}`;
}

export function Ports({ rules, status, hosts, onChange, onNotice, ask }: Props) {
  const [edit, setEdit] = useState<Partial<Rule> | null>(null);
  const sshHosts = hosts.filter((h) => h.protocol === "ssh");
  return (
    <div className="home">
      <header className="home-head">
        <div>
          <h1>Reenvío de puertos</h1>
          <p className="muted">Túneles SSH locales, remotos y SOCKS. Cada regla usa uno de tus equipos SSH.</p>
        </div>
        <button className="primary" onClick={() => setEdit({ type: "local", hostId: sshHosts[0]?.id })} disabled={!sshHosts.length} title={sshHosts.length ? "" : "Primero agrega un equipo SSH"}>
          <Plus size={14} /> Nueva regla
        </button>
      </header>
      {rules.length === 0 ? (
        <div className="empty-state">
          <span className="empty-art">
            <Waypoints size={30} />
          </span>
          <p className="muted">{sshHosts.length ? "Por ejemplo: el puerto 5432 de tu PC hacia el PostgreSQL de tu VPS." : "Agrega primero un equipo de tipo Terminal SSH."}</p>
        </div>
      ) : (
        <div className="list">
          {rules.map((r) => {
            const st = status[r.id];
            const state = st?.state || "stopped";
            const host = hosts.find((h) => h.id === r.hostId);
            const running = state === "running" || state === "starting";
            return (
              <div key={r.id} className="list-row">
                <span className={`key-icon ${state === "running" ? "ok" : ""}`}>
                  <Waypoints size={17} />
                </span>
                <span className="host-text">
                  <b>
                    {r.name} <span className="proto">{TYPES[r.type].label.split(" ")[0].toUpperCase()}</span>
                  </b>
                  <small className="mono">
                    {describe(r)} · vía {host?.name ?? "equipo eliminado"}
                  </small>
                  {state === "error" && <small className="rule-error">{st?.error}</small>}
                </span>
                <span className={`chip state ${state === "running" ? "on" : state === "starting" ? "wait" : state === "error" ? "off" : ""}`}>
                  {state === "running" ? (st!.connections ? `Activa · ${st!.connections} conexión${st!.connections === 1 ? "" : "es"}` : "Activa") : state === "starting" ? "Conectando…" : state === "error" ? "Error" : "Detenida"}
                </span>
                <button
                  className={running ? "ghost small" : "primary small"}
                  onClick={() =>
                    running
                      ? void window.nexo.stopRule(r.id)
                      : window.nexo.startRule(r.id).catch((e) => onNotice(clean(e)))
                  }
                >
                  {running ? <Square size={12} /> : <Play size={12} />} {running ? "Detener" : "Iniciar"}
                </button>
                <button className="icon" title="Editar" onClick={() => setEdit(r)}>
                  <Pencil size={14} />
                </button>
                <button
                  className="icon"
                  title="Eliminar"
                  onClick={async () => {
                    if (await ask(`¿Eliminar la regla «${r.name}»?`, "Eliminar")) onChange(await window.nexo.removeRule(r.id));
                  }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}
      {edit && (
        <RuleDialog
          value={edit}
          hosts={sshHosts}
          onClose={() => setEdit(null)}
          onSave={(r) => {
            onChange(rules.some((x) => x.id === r.id) ? rules.map((x) => (x.id === r.id ? r : x)) : [...rules, r]);
            setEdit(null);
          }}
        />
      )}
    </div>
  );
}

function RuleDialog({ value, hosts, onClose, onSave }: { value: Partial<Rule>; hosts: Host[]; onClose(): void; onSave(r: Rule): void }) {
  const [type, setType] = useState<Rule["type"]>(value.type || "local");
  const [hostId, setHostId] = useState(value.hostId || hosts[0]?.id || "");
  const [name, setName] = useState(value.name || "");
  const [bindHost, setBindHost] = useState(value.bindHost || "127.0.0.1");
  const [bindPort, setBindPort] = useState(value.bindPort ? String(value.bindPort) : "");
  const [destHost, setDestHost] = useState(value.destHost || "127.0.0.1");
  const [destPort, setDestPort] = useState(value.destPort ? String(value.destPort) : "");
  const [auto, setAuto] = useState(!!value.auto);
  const [error, setError] = useState("");
  const digits = (v: string) => v.replace(/\D/g, "").slice(0, 5);
  const here = type === "remote" ? "el servidor" : "este PC";
  const there = type === "remote" ? "este PC" : "el servidor";
  return (
    <Modal title={value.id ? "Editar regla" : "Nueva regla"} onClose={onClose} width={500}>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            onSave(await window.nexo.saveRule({ id: value.id, type, hostId, name, bindHost, bindPort: Number(bindPort), destHost, destPort: Number(destPort), auto }));
          } catch (x) {
            setError(clean(x));
          }
        }}
      >
        <div className="segment big">
          {(Object.keys(TYPES) as Rule["type"][]).map((t) => (
            <button type="button" key={t} className={type === t ? "on" : ""} onClick={() => setType(t)}>
              {TYPES[t].label}
            </button>
          ))}
        </div>
        <p className="muted small-note">{TYPES[type].help}</p>
        <label>
          Servidor SSH
          <Select value={hostId} onChange={setHostId} aria-label="Servidor SSH" options={hostOptions(hosts)} />
        </label>
        <div className="flow">
          <div className="group-box">
            <span className="label">Escucha en {here}</span>
            <div className="row">
              <input className="grow" value={bindHost} onChange={(e) => setBindHost(e.target.value)} spellCheck={false} aria-label="Dirección de escucha" />
              <input style={{ width: 76 }} value={bindPort} onChange={(e) => setBindPort(digits(e.target.value))} inputMode="numeric" placeholder="Puerto" aria-label="Puerto de escucha" />
            </div>
          </div>
          {type !== "dynamic" && (
            <>
              <ArrowRight size={16} className="flow-arrow" />
              <div className="group-box">
                <span className="label">Destino visto desde {there}</span>
                <div className="row">
                  <input className="grow" value={destHost} onChange={(e) => setDestHost(e.target.value)} spellCheck={false} aria-label="Destino" />
                  <input style={{ width: 76 }} value={destPort} onChange={(e) => setDestPort(digits(e.target.value))} inputMode="numeric" placeholder="Puerto" aria-label="Puerto de destino" />
                </div>
              </div>
            </>
          )}
        </div>
        {bindHost === "0.0.0.0" && <p className="muted small-note">Con 0.0.0.0 otros equipos de la red también podrán usar este puerto.</p>}
        <label>
          Nombre
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Opcional · p. ej. PostgreSQL del VPS" />
        </label>
        <span className="check">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Iniciar al abrir Nexus
        </span>
        {error && <p className="error">{error}</p>}
        <footer>
          <button type="button" className="ghost" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary" disabled={!hostId || !bindPort || (type !== "dynamic" && !destPort)}>
            Guardar
          </button>
        </footer>
      </form>
    </Modal>
  );
}
