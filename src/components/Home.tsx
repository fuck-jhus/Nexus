import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus,
  Star,
  MoreHorizontal,
  MonitorSmartphone,
  Search,
  TerminalSquare,
  Monitor,
  KeyRound,
  Fingerprint,
  Lock,
  FolderOpen,
  ShieldCheck,
  Pencil,
  Trash2,
  Copy,
  ArrowRight,
  Zap,
  PanelRightClose,
  PanelRightOpen,
  Keyboard,
} from "lucide-react";
import { OS } from "../lib/osIcons";
import type { Host, Tab } from "../types";
import { LAYOUTS } from "../lib/keymap.mjs";
import { formatAddress } from "../lib/address";
import { Avatar, osOf } from "./Avatar";
import { hostState, liveSummary } from "./Sidebar";

interface Props {
  hosts: Host[];
  tabs: Tab[];
  onQuick(v: string): Promise<void>;
  onConnect(h: Host): void;
  onNew(): void;
  onMenu(h: Host, x: number, y: number): void;
  onSftp(h: Host): void;
  onAudit(h: Host): void;
  onEdit(h: Host): void;
  onRemove(h: Host): void;
  onFavorite(h: Host): void;
}

const STATE_LABEL: Record<string, string> = { on: "Conectado", wait: "Conectando", off: "Desconectado" };
type Filter = "all" | "ssh" | "vnc" | "fav" | `g:${string}`;

/** Text that looks like an address (user@host, ip:port, ssh://…) connects instead of filtering. */
export function looksLikeAddress(v: string) {
  const s = v.trim();
  if (!s || /\s/.test(s)) return false;
  if (/^(ssh|vnc):\/\//i.test(s) || s.includes("@")) return true;
  if (/^\[?[0-9a-f:.]+\]?(:\d+)?$/i.test(s) && /\d/.test(s) && /[.:]/.test(s)) return true;
  return /^[\w-]+(\.[\w-]+)*\.[a-z]{2,}(:\d+)?$/i.test(s);
}

function ago(ms?: number) {
  if (!ms) return "Nunca";
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "Ahora";
  const m = s / 60,
    h = m / 60,
    d = h / 24;
  if (m < 60) return `Hace ${Math.round(m)} min`;
  if (h < 24) return `Hace ${Math.round(h)} h`;
  if (d < 2) return "Ayer";
  if (d < 7) return `Hace ${Math.round(d)} días`;
  if (d < 30) return Math.round(d / 7) === 1 ? "Hace 1 semana" : `Hace ${Math.round(d / 7)} semanas`;
  return new Date(ms).toLocaleDateString("es", { day: "numeric", month: "short" });
}

const authLabel = (h: Host) =>
  h.protocol === "vnc" ? (h.tunnel?.enabled ? "Túnel SSH" : "Contraseña VNC") : h.auth === "key" ? "Clave" : h.auth === "agent" ? "Agente" : "Contraseña";
const AuthIcon = ({ h }: { h: Host }) =>
  h.protocol === "vnc" ? <Keyboard size={12} /> : h.auth === "key" ? <KeyRound size={12} /> : h.auth === "agent" ? <Fingerprint size={12} /> : <Lock size={12} />;
const osName = (h: Host) => (osOf(h) ? OS[osOf(h)].name : h.protocol === "ssh" ? "Servidor SSH" : "Consola VNC");

function remember(key: string, value?: string) {
  try {
    if (value === undefined) return localStorage.getItem(key) || "";
    localStorage.setItem(key, value);
  } catch {}
  return "";
}

export function Home({ hosts, tabs, onQuick, onConnect, onNew, onMenu, onSftp, onAudit, onEdit, onRemove, onFavorite }: Props) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState(() => remember("nexo.homeSelected"));
  const [details, setDetails] = useState(() => remember("nexo.homeDetails") !== "off");
  const [last, setLast] = useState<Record<string, number>>({});
  const search = useRef<HTMLInputElement>(null);
  const address = looksLikeAddress(value);

  // Last successful connection of each host, from the connection history.
  useEffect(() => {
    void window.nexo
      .history()
      .then((events) => {
        const map: Record<string, number> = {};
        for (const e of events) if (e.hostId && e.result === "ok" && e.at > (map[e.hostId] || 0)) map[e.hostId] = e.at;
        setLast(map);
      })
      .catch(() => {});
  }, [tabs.length, hosts.length]);

  // Ctrl+K jumps to the search/connect bar.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.code === "KeyK") {
        e.preventDefault();
        search.current?.focus();
        search.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const groupNames = useMemo(() => [...new Set(hosts.map((h) => h.group).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [hosts]);
  const sections = useMemo(() => {
    const q = address ? "" : value.trim().toLowerCase();
    const list = hosts
      .filter((h) => !q || [h.name, h.host, h.group, h.note, h.username].some((v) => (v || "").toLowerCase().includes(q)))
      .filter((h) =>
        filter === "all"
          ? true
          : filter === "ssh"
            ? h.protocol === "ssh"
            : filter === "vnc"
              ? h.protocol === "vnc"
              : filter === "fav"
                ? h.favorite
                : h.group === filter.slice(2),
      )
      .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name));
    const map = new Map<string, Host[]>();
    for (const h of list) {
      const g = h.favorite && (filter === "all" || filter === "ssh" || filter === "vnc") ? "Favoritos" : h.group || "Sin grupo";
      map.set(g, [...(map.get(g) || []), h]);
    }
    const rank = (g: string) => (g === "Favoritos" ? 0 : g === "Sin grupo" ? 2 : 1);
    return [...map.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
  }, [hosts, value, address, filter]);
  const shown = sections.flatMap(([, l]) => l);
  const current = hosts.find((h) => h.id === selected) || shown[0] || hosts[0];
  const live = liveSummary(tabs);

  const pick = (h: Host) => {
    setSelected(h.id);
    remember("nexo.homeSelected", h.id);
  };
  const toggleDetails = () => {
    setDetails(!details);
    remember("nexo.homeDetails", details ? "off" : "on");
  };

  async function submit() {
    setError("");
    if (address) {
      try {
        await onQuick(value.trim());
        setValue("");
      } catch (err: any) {
        setError(err.message);
      }
    } else if (shown[0]) onConnect(shown[0]);
  }

  // Arrow keys move through the list; Enter connects (on the row itself).
  function onListKey(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const i = shown.findIndex((h) => h.id === current?.id);
    const next = shown[Math.max(0, Math.min(shown.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))];
    if (next) {
      pick(next);
      document.getElementById(`host-${next.id}`)?.focus();
    }
  }

  const chips: [Filter, string, number][] = [
    ["all", "Todos", hosts.length],
    ["ssh", "SSH", hosts.filter((h) => h.protocol === "ssh").length],
    ["vnc", "VNC", hosts.filter((h) => h.protocol === "vnc").length],
    ["fav", "Favoritos", hosts.filter((h) => h.favorite).length],
    ...groupNames.map((g) => [`g:${g}`, g, hosts.filter((h) => h.group === g).length] as [Filter, string, number]),
  ];

  return (
    <div className={`home2 ${details && hosts.length ? "with-details" : ""}`}>
      <div className="home2-main">
        <header className="home-head">
          <div className="home-title">
            <h1>Equipos</h1>
            <span className="muted">
              {hosts.length} {hosts.length === 1 ? "guardado" : "guardados"}
              {live.hosts > 0 && ` · ${live.hosts} ${live.hosts === 1 ? "conectado" : "conectados"}`}
            </span>
          </div>
          {hosts.length > 0 && (
            <button className="icon details-toggle" onClick={toggleDetails} title={details ? "Ocultar el panel de detalles" : "Mostrar el panel de detalles"} aria-label="Panel de detalles">
              {details ? <PanelRightClose size={16} /> : <PanelRightOpen size={16} />}
            </button>
          )}
          <button className="primary" onClick={onNew}>
            <Plus size={15} /> Nuevo equipo
          </button>
        </header>

        <form
          className={`omni ${address ? "connect" : ""}`}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {address ? <Zap size={16} className="omni-icon" /> : <Search size={16} className="omni-icon" />}
          <input
            ref={search}
            value={value}
            onChange={(e) => (setValue(e.target.value), setError(""))}
            onKeyDown={(e) => e.key === "Escape" && setValue("")}
            placeholder="Buscar equipo… o escribe usuario@ip o ip:puerto para conectar"
            spellCheck={false}
            aria-label="Buscar o conectar"
          />
          {address ? (
            <button className="primary small">
              Conectar <ArrowRight size={13} />
            </button>
          ) : (
            <kbd>Ctrl K</kbd>
          )}
        </form>
        {address && !error && (
          <p className="omni-hint muted">
            {/@|^ssh:/i.test(value.trim()) ? "Terminal SSH" : "Consola VNC"} en <span className="mono">{value.trim()}</span> · Enter para conectar
          </p>
        )}
        {error && <p className="error">{error}</p>}

        {hosts.length === 0 ? (
          <div className="empty-state">
            <span className="empty-art">
              <MonitorSmartphone size={34} />
            </span>
            <h2>Añade tu primer servidor</h2>
            <p className="muted">Guarda la IP de tu VPS para la terminal SSH, o la IP y el puerto VNC que te da el panel de tu proveedor.</p>
            <button className="primary" onClick={onNew}>
              <Plus size={15} /> Nuevo equipo
            </button>
          </div>
        ) : (
          <>
            <div className="chips" role="tablist" aria-label="Filtrar equipos">
              {chips
                .filter(([id, , n]) => n > 0 || id === "all")
                .map(([id, label, n]) => (
                  <button key={id} role="tab" aria-selected={filter === id} className={`chip ${filter === id ? "on" : ""}`} onClick={() => setFilter(filter === id ? "all" : id)}>
                    {label} <span>{n}</span>
                  </button>
                ))}
            </div>

            <div className="host-table" onKeyDown={onListKey}>
              <div className="host-row2 head" aria-hidden="true">
                <span>Nombre</span>
                <span>Dirección</span>
                <span>Tipo</span>
                <span>Acceso</span>
                <span>Última vez</span>
                <span />
              </div>
              {shown.length === 0 && <p className="muted none">Ningún equipo coincide con «{value.trim()}».</p>}
              {sections.map(([group, list]) => (
                <section key={group}>
                  <h3 className="host-group">
                    {group} <span>{list.length}</span>
                  </h3>
                  {list.map((h, i) => {
                    const state = hostState(tabs, h);
                    const ssh = h.protocol === "ssh";
                    return (
                      <div
                        key={h.id}
                        id={`host-${h.id}`}
                        className={`host-row2 ${current?.id === h.id ? "selected" : ""} ${state}`}
                        role="button"
                        tabIndex={0}
                        aria-label={`${h.name}, ${STATE_LABEL[state] || "sin conexión"}`}
                        style={{ "--i": Math.min(i, 12) } as React.CSSProperties}
                        onClick={() => pick(h)}
                        onDoubleClick={() => onConnect(h)}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === "Enter") onConnect(h);
                          if (e.key === " ") {
                            e.preventDefault();
                            pick(h);
                            if (!details) toggleDetails();
                          }
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          pick(h);
                          onMenu(h, e.clientX, e.clientY);
                        }}
                      >
                        <span className="hr-name">
                          <Avatar host={h} size={30} status={state} soft />
                          <span className="hr-text">
                            <b>
                              <span className="hr-label">{h.name}</span>
                              {h.favorite && <Star size={11} className="star" />}
                            </b>
                            <small>
                              {osName(h)}
                              {state && <em className={`hr-state ${state}`}> · {STATE_LABEL[state]}</em>}
                            </small>
                          </span>
                        </span>
                        <span className="hr-addr mono">
                          {ssh && h.username ? <span className="user">{h.username}@</span> : null}
                          {h.host}
                          <span className="port">:{h.port}</span>
                        </span>
                        <span>
                          <span className={`proto ${h.protocol}`}>{ssh ? "SSH" : "VNC"}</span>
                        </span>
                        <span className="hr-meta">
                          <AuthIcon h={h} /> {authLabel(h)}
                        </span>
                        <span className="hr-meta">{ago(last[h.id])}</span>
                        <span className="hr-actions">
                          <button
                            className="icon go"
                            aria-label={state === "on" ? "Abrir" : "Conectar"}
                            title={state === "on" ? "Abrir la sesión" : "Conectar"}
                            onClick={(e) => {
                              e.stopPropagation();
                              onConnect(h);
                            }}
                          >
                            {ssh ? <TerminalSquare size={15} /> : <Monitor size={15} />}
                          </button>
                          {(ssh || h.tunnel?.enabled) && (
                            <button
                              className="icon"
                              aria-label="Archivos SFTP"
                              title="Archivos SFTP"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSftp(h);
                              }}
                            >
                              <FolderOpen size={15} />
                            </button>
                          )}
                          <button
                            className="icon"
                            aria-label="Más opciones"
                            onClick={(e) => {
                              e.stopPropagation();
                              pick(h);
                              const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                              onMenu(h, r.right - 170, r.bottom + 4);
                            }}
                          >
                            <MoreHorizontal size={16} />
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
            <p className="home-tips muted">Doble clic o Enter conecta · Flechas para moverte · Clic derecho para más opciones</p>
          </>
        )}
      </div>

      {details && current && hosts.length > 0 && (
        <Details
          key={current.id}
          h={current}
          state={hostState(tabs, current)}
          last={last[current.id]}
          onConnect={onConnect}
          onSftp={onSftp}
          onAudit={onAudit}
          onEdit={onEdit}
          onRemove={onRemove}
          onFavorite={onFavorite}
        />
      )}
    </div>
  );
}

type DetailProps = { h: Host; state: string; last?: number } & Pick<Props, "onConnect" | "onSftp" | "onAudit" | "onEdit" | "onRemove" | "onFavorite">;

/** The panel on the right: everything about the selected host and what you can do with it. */
function Details({ h, state, last, onConnect, onSftp, onAudit, onEdit, onRemove, onFavorite }: DetailProps) {
  const ssh = h.protocol === "ssh";
  const [copied, setCopied] = useState(false);
  const rows: [string, React.ReactNode][] = [
    ["Dirección", <span className="mono">{formatAddress(h.host, h.port)}</span>],
    ...(ssh ? [["Usuario", h.username || "—"] as [string, React.ReactNode]] : []),
    ["Acceso", authLabel(h)],
    ["Sistema", osName(h)],
    ["Grupo", h.group || "Sin grupo"],
    ...(!ssh
      ? [["Teclado", h.layout === "es" ? "Español" : h.layout === "latam" ? "Latino" : (LAYOUTS[h.layout]?.split(" (")[0] ?? h.layout)] as [string, React.ReactNode]]
      : []),
    ...(h.jumpId ? [["Salto", "Por otro servidor"] as [string, React.ReactNode]] : []),
    ["Última conexión", ago(last)],
  ];
  return (
    <aside className="host-details" aria-label={`Detalles de ${h.name}`}>
      <div className="hd-head">
        <button className={`icon hd-fav ${h.favorite ? "on" : ""}`} onClick={() => onFavorite(h)} title={h.favorite ? "Quitar de favoritos" : "Marcar como favorito"} aria-label="Favorito">
          <Star size={15} />
        </button>
        <Avatar host={h} size={64} status={state} soft />
        <h2>{h.name}</h2>
        <span className={`hd-state ${state}`}>{STATE_LABEL[state] || (ssh ? "Terminal SSH" : "Consola VNC")}</span>
      </div>
      <div className="hd-actions">
        <button className="primary" onClick={() => onConnect(h)}>
          {ssh ? <TerminalSquare size={15} /> : <Monitor size={15} />}
          {state === "on" ? "Ir a la sesión" : ssh ? "Abrir terminal" : "Abrir consola"}
        </button>
        {(ssh || h.tunnel?.enabled) && (
          <div className="hd-row">
            <button className="ghost" onClick={() => onSftp(h)}>
              <FolderOpen size={14} /> Archivos
            </button>
            {ssh && (
              <button className="ghost" onClick={() => onAudit(h)}>
                <ShieldCheck size={14} /> Seguridad
              </button>
            )}
          </div>
        )}
      </div>
      <dl className="hd-list">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      {h.note && <p className="hd-note">{h.note}</p>}
      <div className="hd-foot">
        <button
          className="ghost"
          onClick={() => {
            void window.nexo.writeClipboard(ssh && h.username ? `${h.username}@${formatAddress(h.host, h.port)}` : formatAddress(h.host, h.port));
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          }}
        >
          <Copy size={14} /> {copied ? "Copiado" : "Copiar"}
        </button>
        <button className="ghost" onClick={() => onEdit(h)}>
          <Pencil size={14} /> Editar
        </button>
        <button className="ghost danger" onClick={() => onRemove(h)} aria-label="Eliminar equipo" title="Eliminar equipo">
          <Trash2 size={14} />
        </button>
      </div>
    </aside>
  );
}
