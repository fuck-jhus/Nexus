import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Logo } from "./Logo";
import { Plus, Search, Settings as Gear, LayoutGrid, MoreHorizontal, ChevronDown, KeyRound, Code2, Waypoints, ShieldCheck } from "lucide-react";
import type { Host, Tab } from "../types";
import { formatAddress } from "../lib/address";
import { Avatar } from "./Avatar";

interface Props {
  hosts: Host[];
  tabs: Tab[];
  version: string;
  onConnect(h: Host): void;
  onNew(): void;
  onEdit(h: Host): void;
  onMenu(h: Host, x: number, y: number): void;
  onSettings(): void;
  page: string;
  onPage(page: Page): void;
  forwarding: number;
}

type Page = "home" | "keychain" | "snippets" | "ports" | "security";
const NAV: { id: Page; label: string; Icon: typeof LayoutGrid }[] = [
  { id: "home", label: "Equipos", Icon: LayoutGrid },
  { id: "keychain", label: "Llavero", Icon: KeyRound },
  { id: "snippets", label: "Snippets", Icon: Code2 },
  { id: "ports", label: "Puertos", Icon: Waypoints },
  { id: "security", label: "Seguridad", Icon: ShieldCheck },
];

export function hostState(tabs: Tab[], h: Host) {
  const t = tabs.filter((t) => t.hostId === h.id);
  if (t.some((t) => t.status === "connected")) return "on";
  if (t.some((t) => t.status === "connecting" || t.status === "password")) return "wait";
  if (t.some((t) => t.status === "failed" || t.status === "closed")) return "off";
  return "";
}

/** "1 terminal · 1 SFTP" rather than a raw tab count. */
export function liveSummary(tabs: Tab[]) {
  const on = tabs.filter((t) => t.status === "connected");
  const n = (k: string) => on.filter((t) => t.kind === k).length;
  const parts = [
    [n("ssh"), "terminal", "terminales"],
    [n("sftp"), "SFTP", "SFTP"],
    [n("vnc"), "consola VNC", "consolas VNC"],
  ]
    .filter(([c]) => c)
    .map(([c, one, many]) => `${c} ${c === 1 ? one : many}`);
  return { count: on.length, hosts: new Set(on.map((t) => t.hostId)).size, text: parts.join(" · ") };
}

export function groupHosts(hosts: Host[], query: string) {
  const q = query.trim().toLowerCase();
  const list = hosts
    .filter((h) => !q || [h.name, h.host, h.group, h.note].some((v) => v.toLowerCase().includes(q)))
    .sort((a, b) => Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name));
  const map = new Map<string, Host[]>();
  for (const h of list) {
    const g = h.favorite ? "Favoritos" : h.group || "Sin grupo";
    map.set(g, [...(map.get(g) || []), h]);
  }
  const rank = (g: string) => (g === "Favoritos" ? 0 : g === "Sin grupo" ? 2 : 1);
  return [...map.entries()].sort(([a], [b]) => rank(a) - rank(b) || a.localeCompare(b));
}

export function Sidebar({ hosts, tabs, onConnect, onNew, onEdit, onMenu, onSettings, page, onPage, forwarding }: Props) {
  const [query, setQuery] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const groups = useMemo(() => groupHosts(hosts, query), [hosts, query]);
  const live = tabs.filter((t) => t.status === "connected").length;
  const navs = useRef<HTMLElement>(null);
  const [glider, setGlider] = useState<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = navs.current?.querySelector<HTMLElement>(".nav.active");
    setGlider(el ? { top: el.offsetTop, height: el.offsetHeight } : null);
  }, [page]);

  return (
    <aside className={`sidebar ${page === "home" ? "on-home" : ""}`}>
      <div className="brand">
        <Logo size={24} />
        <span className="brand-text">
          <b>Nexus</b>
        </span>
      </div>
      <nav className="navs" ref={navs}>
        {glider && <span className="nav-glider" style={{ transform: `translateY(${glider.top}px)`, height: glider.height }} />}
        {NAV.map(({ id, label, Icon }) => (
          <button key={id} className={`nav ${page === id ? "active" : ""}`} onClick={() => onPage(id)}>
            <Icon size={16} strokeWidth={1.75} /> {label}
            {id === "home" && <span className="count">{hosts.length}</span>}
            {id === "ports" && forwarding > 0 && (
              <span className="count on" title="Reglas activas">
                {forwarding}
              </span>
            )}
          </button>
        ))}
      </nav>
      {live > 0 && (
        <div className="live-pill">
          <span className="status on" /> {liveSummary(tabs).text}
        </div>
      )}
      <div className="search">
        <Search size={14} />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar equipo, IP o grupo" spellCheck={false} />
      </div>
      <div className="hosts">
        {groups.map(([group, list]) => {
          const closed = collapsed.has(group) && !query;
          return (
            <section key={group}>
              <button
                className="group-head"
                onClick={() =>
                  setCollapsed((s) => {
                    const n = new Set(s);
                    n.has(group) ? n.delete(group) : n.add(group);
                    return n;
                  })
                }
              >
                {group}
                <span className="count">{list.length}</span>
                <ChevronDown size={12} className={closed ? "rot" : ""} />
              </button>
              {!closed &&
                list.map((h, i) => (
                  <div
                    key={h.id}
                    style={{ "--i": Math.min(i, 10) } as React.CSSProperties}
                    className={`host-row ${tabs.some((t) => t.hostId === h.id) ? "open" : ""} ${tabs.find((t) => t.key === page)?.hostId === h.id ? "current" : ""}`}
                    role="button"
                    tabIndex={0}
                    title={`${h.name} · ${formatAddress(h.host, h.port)}`}
                    onClick={() => onConnect(h)}
                    onDoubleClick={() => onEdit(h)}
                    onKeyDown={(e) => e.key === "Enter" && onConnect(h)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      onMenu(h, e.clientX, e.clientY);
                    }}
                  >
                    <Avatar host={h} size={28} status={hostState(tabs, h)} soft />
                    <span className="host-text">
                      <b>{h.name}</b>
                      <small>{formatAddress(h.host, h.port)}</small>
                    </span>
                    <span className={`proto ${h.protocol}`}>{h.protocol === "ssh" ? "SSH" : "VNC"}</span>
                    <button
                      className="icon more"
                      aria-label="Opciones"
                      onClick={(e) => {
                        e.stopPropagation();
                        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                        onMenu(h, r.right, r.bottom);
                      }}
                    >
                      <MoreHorizontal size={15} />
                    </button>
                  </div>
                ))}
            </section>
          );
        })}
        {!hosts.length && <p className="empty">Aún no tienes equipos guardados.</p>}
        {hosts.length > 0 && !groups.length && <p className="empty">Nada coincide con «{query}».</p>}
      </div>
      <div className="sidebar-foot">
        <button className="primary wide" onClick={onNew}>
          <Plus size={15} /> Nuevo equipo
        </button>
        <button className="icon framed" onClick={onSettings} aria-label="Personalizar" title="Personalizar">
          <Gear size={16} />
        </button>
      </div>
    </aside>
  );
}
