import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ClipboardPaste,
  Keyboard,
  Maximize,
  PanelLeft,
  SlidersHorizontal,
  Power,
  X,
  Plus,
  FolderOpen,
  TerminalSquare,
  Columns2,
  Rows2,
  Code2,
  ShieldCheck,
  Trash2, Monitor, FolderTree, Ellipsis } from "lucide-react";
import type {
  AuditFix,
  Host,
  LockInfo,
  ProbeResult,
  Rule,
  RuleStatus,
  SessionEvent,
  Settings,
  Snippet,
  SshKey,
  Tab,
  Notice,
} from "./types";
import { applyTheme } from "./lib/themes";
import { parseAddress, formatAddress } from "./lib/address";
import { Sidebar } from "./components/Sidebar";
import { Home } from "./components/Home";
import { HostForm } from "./components/HostForm";
import { Console, type ConsoleHandle } from "./components/Console";
import { Connecting } from "./components/Connecting";
import { SettingsPanel } from "./components/SettingsPanel";
import { Modal } from "./components/Modal";
import { Toast } from "./components/Toast";
import { Tooltips } from "./components/Tooltips";
import { Presence } from "./components/Motion";
import { Cleanup } from "./components/Cleanup";
import { Avatar } from "./components/Avatar";
import { LAYOUTS } from "./lib/keymap.mjs";
import { TerminalView, focusedSession } from "./components/Terminal";
import { Snippets } from "./components/Snippets";
import { Ports } from "./components/Ports";
import { Security } from "./components/Security";
import { Audit } from "./components/Audit";
import { LockScreen } from "./components/LockScreen";
import { Sftp } from "./components/Sftp";
import { UpdateDialog, UpdatePill, useUpdate } from "./components/Updates";
import { Keychain } from "./components/Keychain";
import { Prompts } from "./components/Prompts";
import { ReconnectBar, nextRetry } from "./components/Reconnect";

const clean = (e: any) =>
  String(e?.message || e).replace(
    /^Error invoking remote method '[^']+': (Error: )?/,
    "",
  );

const COMBOS: [string, string[]][] = [
  ["Ctrl + C", ["ControlLeft", "c"]],
  ["Ctrl + D", ["ControlLeft", "d"]],
  ["Ctrl + Z", ["ControlLeft", "z"]],
  ["Ctrl + L", ["ControlLeft", "l"]],
  ["Esc", ["Escape"]],
  ["Tab", ["Tab"]],
  ["Alt + F2", ["AltLeft", "F2"]],
  ["Ctrl + Alt + F1", ["ControlLeft", "AltLeft", "F1"]],
  ["Ctrl + Alt + F2", ["ControlLeft", "AltLeft", "F2"]],
  ["F2", ["F2"]],
  ["F12", ["F12"]],
];


/**
 * Switching tabs re-renders App; a session only needs to redraw when its own tab, host,
 * visibility or look changed. The callbacks it gets only call stable setters or IPC.
 */
const sameSession = (a: any, b: any) =>
  a.tab === b.tab && a.host === b.host && a.active === b.active && a.settings === b.settings && a.scheme === b.scheme && a.compact?.shellId === b.compact?.shellId;
// The file browser ignores `active` (it only draws lists), so hiding or showing it costs nothing.
const SftpView = memo(Sftp, (a, b) => sameSession({ ...a, active: 0 }, { ...b, active: 0 }));
const TermView = memo(TerminalView, sameSession);

export default function App() {
  const [ready, setReady] = useState(false);
  const [hosts, setHosts] = useState<Host[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<string>("home");
  const [form, setForm] = useState<{ host?: Host } | null>(null);
  const [panel, setPanel] = useState(false);
  const [cleanup, setCleanup] = useState<{ host: Host; sessionId: string } | null>(null);
  // A highlight that glides to the active tab instead of jumping.
  const tabList = useRef<HTMLDivElement>(null);
  const [glider, setGlider] = useState<{ x: number; w: number } | null>(null);
  const [menu, setMenu] = useState<{ host: Host; x: number; y: number } | null>(
    null,
  );
  const [keys, setKeys] = useState(false);
  const [more, setMore] = useState(false);
  const [confirm, setConfirm] = useState<{
    text: string;
    action: string;
    resolve(ok: boolean): void;
  } | null>(null);
  const [notice, setNotice] = useState<Notice>("");
  const [loadError, setLoadError] = useState("");
  const [version, setVersion] = useState("");
  const [sshKeys, setSshKeys] = useState<SshKey[]>([]);
  const [textAsk, setTextAsk] = useState<{
    title: string;
    value: string;
    action: string;
    resolve(v: string | null): void;
  } | null>(null);
  const [scheme, setScheme] = useState("light");
  const [snippets, setSnippets] = useState<Snippet[]>([]);
  const [rules, setRules] = useState<Rule[]>([]);
  const [ruleStatus, setRuleStatus] = useState<Record<string, RuleStatus>>({});
  const [snipMenu, setSnipMenu] = useState(false);
  const update = useUpdate();
  const [updateOpen, setUpdateOpen] = useState(false);
  // Say it once when a new version shows up.
  const told = useRef("");
  useEffect(() => {
    if (update.status === "available" && update.version && told.current !== update.version) {
      told.current = update.version;
      setNotice({ kind: "info", title: `Nexus ${update.version} está disponible`, detail: "Ábrela desde el aviso de arriba." });
    }
    if (update.status === "ready") setNotice({ kind: "ok", title: "Actualización descargada", detail: "Se instala al reiniciar Nexus." });
  }, [update.status, update.version]);
  // Terminal tabs with the side file panel open (MobaXterm style).
  const [sideFiles, setSideFiles] = useState<Set<string>>(new Set());
  const toggleFiles = (key: string) =>
    setSideFiles((s) => {
      const n = new Set(s);
      n.has(key) ? n.delete(key) : n.add(key);
      return n;
    });
  const [filesWidth, setFilesWidth] = useState(() => {
    try {
      return Number(localStorage.getItem("nexo.filesWidth")) || 300;
    } catch {
      return 300;
    }
  });
  const lastSsh = useRef("");
  const [lockInfo, setLockInfo] = useState<LockInfo>({
    enabled: false,
    minutes: 10,
    locked: false,
  });
  const [locked, setLocked] = useState(false);
  const [audit, setAudit] = useState<Host | null>(null);
  const pendingRun = useRef(new Map<string, string>());
  const consoles = useRef(new Map<string, ConsoleHandle>());
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const autoReconnect = useRef(true);
  autoReconnect.current = settings?.autoReconnect !== false;

  /** A VNC connection ended. A working one starts reconnecting on its own; a failed retry waits a bit longer. */
  const onLost = useCallback((key: string, info: { was: boolean; clean?: boolean; snapshot?: string }) => {
    setTabs((list) =>
      list.map((t) => {
        if (t.key !== key) return t;
        if (!info.was && t.status === "closed") return t; // the user cancelled
        if (info.was && autoReconnect.current)
          return { ...t, status: "reconnecting", reconnect: nextRetry(null)!, snapshot: info.snapshot ?? t.snapshot, error: undefined, probe: undefined };
        if (!info.was && t.reconnect) {
          if (t.reconnect.at) return t; // already waiting for the next attempt
          const next = nextRetry(t.reconnect);
          return next
            ? { ...t, status: "reconnecting", reconnect: next, error: undefined, probe: undefined }
            : { ...t, status: "closed", reconnect: undefined, error: "No se pudo reconectar en 10 minutos." };
        }
        if (info.was) return { ...t, status: "closed", error: info.clean ? "La sesión se cerró." : "Se perdió la conexión con el servidor." };
        return { ...t, status: "failed" };
      }),
    );
  }, []);

  const init = useCallback(() => {
    window.nexo.bootstrap().then((b) => {
      if (b.lock) setLockInfo(b.lock);
      if (b.locked) {
        setLocked(true);
        setVersion(b.version);
        setReady(true);
        return;
      }
      setLocked(false);
      setHosts(b.hosts);
      setSettings(b.settings);
      setLoadError(b.loadError);
      setVersion(b.version);
      void window.nexo.keys().then((k) => setSshKeys(k.keys));
      void window.nexo.library().then((l) => {
        setSnippets(l.snippets);
        setRules(l.rules);
        setRuleStatus(Object.fromEntries(l.status.map((x) => [x.id, x])));
      });
      applyTheme(b.settings.theme, b.settings.accent);
      setReady(true);
    });
  }, []);
  useEffect(init, [init]);

  // Locks: Windows lock / sleep (from main) and inactivity (here).
  useEffect(
    () => window.nexo.onLocked((l) => (setLockInfo(l), setLocked(true))),
    [],
  );
  useEffect(() => {
    if (!lockInfo.enabled || !lockInfo.minutes || locked) return;
    let last = Date.now();
    const touch = () => (last = Date.now());
    const evs = ["mousemove", "mousedown", "keydown", "wheel"] as const;
    evs.forEach((e) => window.addEventListener(e, touch, true));
    const t = setInterval(async () => {
      if (Date.now() - last > lockInfo.minutes * 60000) {
        const l = await window.nexo.lockNow();
        setLockInfo(l);
        setLocked(l.locked);
      }
    }, 15000);
    return () => {
      clearInterval(t);
      evs.forEach((e) => window.removeEventListener(e, touch, true));
    };
  }, [lockInfo.enabled, lockInfo.minutes, locked]);

  useEffect(() => {
    if (settings) applyTheme(settings.theme, settings.accent);
    document.documentElement.dataset.motion = settings?.motion === false ? "off" : "on";
    setScheme(document.documentElement.dataset.scheme || "light");
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const f = () =>
      setScheme(document.documentElement.dataset.scheme || "light");
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [settings?.theme, settings?.accent, settings?.motion]);

  const [noticeOut, setNoticeOut] = useState(false);
  useEffect(() => {
    setNoticeOut(false);
    if (!notice) return;
    const ms = typeof notice === "string" ? 4000 : 4600;
    const out = setTimeout(() => setNoticeOut(true), ms - 220);
    const t = setTimeout(() => setNotice(""), ms);
    return () => (clearTimeout(out), clearTimeout(t));
  }, [notice]);

  useEffect(
    () =>
      window.nexo.onHostOs(({ id, os }) =>
        setHosts((list) => list.map((h) => (h.id === id ? { ...h, detectedOs: os } : h))),
      ),
    [],
  );

  useEffect(
    () =>
      window.nexo.onRuleStatus((st) =>
        setRuleStatus((m) => ({ ...m, [st.id]: st })),
      ),
    [],
  );

  const patchTab = useCallback((key: string, patch: Partial<Tab>) => {
    setTabs((list) =>
      list.map((t) => (t.key === key ? { ...t, ...patch } : t)),
    );
  }, []);

  // Bridge events tell how far the connection got.
  useEffect(
    () =>
      window.nexo.onSessionEvent((e: SessionEvent) => {
        const tab = tabsRef.current.find((t) => t.sessionId === e.id);
        if (!tab) return;
        if (e.stage === "tcp-connected")
          patchTab(tab.key, { reached: ["network"] });
        if (e.stage === "server-data")
          patchTab(tab.key, { reached: ["network", "vnc"] });
        if (e.stage === "error") {
          if (tab.reconnect) onLost(tab.key, { was: false });
          else patchTab(tab.key, { status: "failed", error: e.message });
        }
        if (e.stage === "ssh-ready")
          patchTab(tab.key, { reached: ["network"] });
      }),
    [patchTab, onLost],
  );

  // VNC tabs waiting to reconnect: start each attempt when its time comes.
  useEffect(() => {
    const timers = tabs
      .filter((t) => t.kind === "vnc" && t.status === "reconnecting" && t.reconnect?.at)
      .map((t) => window.setTimeout(() => void retry(t, true), Math.max(0, t.reconnect!.at - Date.now())));
    return () => timers.forEach(clearTimeout);
  }, [tabs]);

  // When a connection fails without a clear reason, run the diagnosis.
  useEffect(() => {
    for (const t of tabs) {
      if (t.kind === "vnc" && t.status === "failed" && !t.error && !t.probe) {
        const h = hosts.find((h) => h.id === t.hostId);
        if (!h) continue;
        patchTab(t.key, {
          probe: { ok: false, stage: "", message: "", ms: 0 } as ProbeResult,
        });
        window.nexo.probe({ host: h.host, port: h.port }).then((probe) => {
          patchTab(t.key, {
            probe,
            error: probe.ok
              ? "El servidor VNC responde, pero la sesión se cerró durante el inicio. Si usas el panel de tu proveedor, cierra otras ventanas de VNC abiertas y reintenta."
              : undefined,
          });
        });
      }
    }
  }, [tabs, hosts, patchTab]);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => (s ? { ...s, ...patch } : s));
    void window.nexo.saveSettings(patch).catch((e) => setNotice(clean(e)));
  }, []);

  async function open(host: Host, reuse = true, password?: string) {
    setMenu(null);
    const existing = tabs.find(
      (t) => t.hostId === host.id && t.kind !== "sftp",
    );
    if (reuse && existing) {
      setActive(existing.key);
      return;
    }
    if (host.protocol === "ssh") return addTab(host, "ssh");
    try {
      const s = await window.nexo.openSession({ id: host.id, password });
      const tab: Tab = {
        key: crypto.randomUUID(),
        kind: "vnc",
        hostId: host.id,
        sessionId: s.id,
        url: s.url,
        password: s.password,
        status: "connecting",
        reached: [],
        attempt: 1,
      };
      setTabs((list) => [...list, tab]);
      setActive(tab.key);
    } catch (e) {
      setNotice(clean(e));
    }
  }

  function addTab(host: Host, kind: "ssh" | "sftp") {
    const tab: Tab = {
      key: crypto.randomUUID(),
      kind,
      hostId: host.id,
      sessionId: "",
      url: "",
      password: "",
      status: "connecting",
      reached: [],
      attempt: 1,
    };
    setTabs((list) => [...list, tab]);
    setActive(tab.key);
    setMenu(null);
  }

  async function retry(tab: Tab, auto = false) {
    const host = hosts.find((h) => h.id === tab.hostId);
    if (!host) return;
    if (auto && tab.reconnect) {
      // Mark the attempt as running so it starts only once.
      patchTab(tab.key, { reconnect: { ...tab.reconnect, at: 0 } });
      try {
        void window.nexo.closeSession(tab.sessionId);
        const s = await window.nexo.openSession({ id: host.id });
        if (tabsRef.current.find((t) => t.key === tab.key)?.status !== "reconnecting") return void window.nexo.closeSession(s.id);
        patchTab(tab.key, { sessionId: s.id, url: s.url, password: s.password || tab.password, reached: [], attempt: tab.attempt + 1 });
      } catch (e) {
        patchTab(tab.key, { status: "closed", reconnect: undefined, error: clean(e) });
      }
      return;
    }
    if (tab.kind !== "vnc")
      return patchTab(tab.key, {
        status: "connecting",
        error: undefined,
        attempt: tab.attempt + 1,
      });
    try {
      void window.nexo.closeSession(tab.sessionId);
      const s = await window.nexo.openSession({ id: host.id });
      patchTab(tab.key, {
        sessionId: s.id,
        url: s.url,
        password: s.password || tab.password,
        status: "connecting",
        reached: [],
        error: undefined,
        probe: undefined,
        reconnect: undefined,
        snapshot: undefined,
        attempt: tab.attempt + 1,
      });
    } catch (e) {
      setNotice(clean(e));
    }
  }

  function close(tab: Tab) {
    if (tab.kind === "vnc") void window.nexo.closeSession(tab.sessionId);
    consoles.current.delete(tab.key);
    setTabs((list) => {
      const next = list.filter((t) => t.key !== tab.key);
      if (active === tab.key) setActive(next.at(-1)?.key ?? "home");
      return next;
    });
  }

  async function saveHost(
    h: Partial<Host> & { password?: string | null },
    connect: boolean,
  ) {
    const r = await window.nexo.saveHost(h);
    setHosts(r.hosts);
    setForm(null);
    if (connect && r.host.protocol === "ssh") {
      const t = tabs.find((t) => t.hostId === r.host.id && t.kind === "ssh");
      if (t) {
        setActive(t.key);
        return retry(t);
      }
      return addTab(r.host, "ssh");
    }
    if (connect) {
      const t = tabs.find((t) => t.hostId === r.host.id && t.kind !== "sftp");
      if (t) {
        setActive(t.key);
        await retry({ ...t });
      } else await open(r.host, false);
    }
  }

  async function quick(value: string) {
    const ssh = /^ssh:\/\/|@/.test(value.trim());
    if (ssh) {
      const m = /^(?:ssh:\/\/)?(?:([^@\s]+)@)?(.+)$/.exec(value.trim())!;
      const { host, port } = parseAddress(
        m[2].includes(":") || m[2].startsWith("[") ? m[2] : `${m[2]}:22`,
      );
      const username = m[1] || "root";
      const known = hosts.find(
        (h) =>
          h.protocol === "ssh" &&
          h.host === host &&
          h.port === port &&
          h.username === username,
      );
      if (known) return open(known);
      const r = await window.nexo
        .saveHost({
          protocol: "ssh",
          host,
          port,
          username,
          auth: "password",
          name: `${username}@${host}`,
        })
        .catch((e) => {
          throw new Error(clean(e));
        });
      setHosts(r.hosts);
      return addTab(r.host, "ssh");
    }
    const { host, port } = parseAddress(value);
    const known = hosts.find(
      (h) => h.protocol === "vnc" && h.host === host && h.port === port,
    );
    if (known) return open(known);
    const r = await window.nexo
      .saveHost({ host, port, name: formatAddress(host, port) })
      .catch((e) => {
        throw new Error(clean(e));
      });
    setHosts(r.hosts);
    await open(r.host, false);
  }

  async function remove(h: Host) {
    setMenu(null);
    if (
      !(await ask(
        `¿Eliminar «${h.name}»? Se borrará también su contraseña guardada.`,
        "Eliminar",
      ))
    )
      return;
    tabs.filter((t) => t.hostId === h.id).forEach(close);
    setHosts(await window.nexo.removeHost(h.id));
  }

  function ask(text: string, action: string) {
    return new Promise<boolean>((resolve) =>
      setConfirm({ text, action, resolve }),
    );
  }
  function askText(title: string, value: string, action: string) {
    return new Promise<string | null>((resolve) =>
      setTextAsk({ title, value, action, resolve }),
    );
  }
  const canSftp = (h: Host) => h.protocol === "ssh" || !!h.tunnel?.enabled;

  const sshTab = () => {
    const here = tabs.find(
      (t) => t.key === active && t.kind === "ssh" && t.status === "connected",
    );
    return (
      here ||
      tabs.find(
        (t) =>
          t.key === lastSsh.current &&
          t.kind === "ssh" &&
          t.status === "connected",
      ) ||
      tabs.find((t) => t.kind === "ssh" && t.status === "connected")
    );
  };
  function runSnippet(s: Snippet) {
    setSnipMenu(false);
    const t = sshTab();
    if (!t) return setNotice("Abre una terminal SSH para usar el snippet.");
    const id = focusedSession.get(t.key) || t.sessionId;
    const text =
      s.command.replace(/\n+$/, "").replace(/\n/g, "\r") + (s.run ? "\r" : "");
    void window.nexo.sshWrite({ id, data: text });
    setActive(t.key);
  }
  // Audit fixes are typed into a terminal of that host, so the user sees every step (and sudo can ask).
  function runInTerminal(host: Host, command: string) {
    setAudit(null);
    const t = tabs.find(
      (t) =>
        t.hostId === host.id && t.kind === "ssh" && t.status === "connected",
    );
    if (t) {
      void window.nexo.sshWrite({ id: t.sessionId, data: command + "\r" });
      setActive(t.key);
    } else {
      const key = crypto.randomUUID();
      pendingRun.current.set(key, command);
      const tab: Tab = {
        key,
        kind: "ssh",
        hostId: host.id,
        sessionId: "",
        url: "",
        password: "",
        status: "connecting",
        reached: [],
        attempt: 1,
      };
      setTabs((list) => [...list, tab]);
      setActive(key);
    }
    setNotice(
      "Arreglo enviado a la terminal. Cuando termine, vuelve a revisar el servidor.",
    );
  }
  useEffect(() => {
    for (const t of tabs) {
      const cmd = pendingRun.current.get(t.key);
      if (cmd && t.status === "connected" && t.sessionId) {
        pendingRun.current.delete(t.key);
        setTimeout(
          () =>
            void window.nexo.sshWrite({ id: t.sessionId, data: cmd + "\r" }),
          600,
        );
      }
    }
  }, [tabs]);

  function split(t: Tab, dir: "row" | "col") {
    const panes = t.panes?.length ? t.panes : [t.key];
    if (panes.length >= 4)
      return setNotice("Como máximo 4 terminales por pestaña.");
    patchTab(t.key, { panes: [...panes, crypto.randomUUID()], split: dir });
  }

  const current = tabs.find((t) => t.key === active);
  if (current?.kind === "ssh") lastSsh.current = current.key;
  const currentHost = current && hosts.find((h) => h.id === current.hostId);
  const groups = useMemo(
    () => [...new Set(hosts.map((h) => h.group).filter(Boolean))],
    [hosts],
  );

  const sidebarOn = useRef(settings?.sidebar);
  sidebarOn.current = settings?.sidebar;
  // Global shortcuts that should work outside the console too.
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.shiftKey && e.code === "KeyB") {
        e.preventDefault();
        updateSettings({ sidebar: !sidebarOn.current });
      }
      if (e.ctrlKey && e.shiftKey && e.code === "KeyT") {
        e.preventDefault();
        setActive("home");
      }
      if (e.key === "F11") {
        e.preventDefault();
        void window.nexo.fullscreen();
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);

  useLayoutEffect(() => {
    const place = () => {
      const el = tabList.current?.querySelector<HTMLElement>(".tab.active");
      setGlider(el ? { x: el.offsetLeft, w: el.offsetWidth } : null);
    };
    place();
    const list = tabList.current;
    if (!list) return;
    const ro = new ResizeObserver(place);
    ro.observe(list);
    list.querySelectorAll(".tab").forEach((t) => ro.observe(t));
    return () => ro.disconnect();
  }, [active, tabs, hosts, settings?.sidebar]);

  // Locked before anything loaded (app start): only the lock screen.
  if (ready && locked && !settings) return <LockScreen onUnlocked={init} />;
  if (!ready || !settings) return <div className="boot" />;

  // Locked later: keep everything mounted so sessions stay open, but unreachable behind the lock.
  return (
    <>
      {locked && <LockScreen onUnlocked={init} />}
      <div
        className={`app ${settings.sidebar ? "" : "no-sidebar"} ${panel ? "panel-open" : ""}`}
        inert={locked || undefined}
        aria-hidden={locked || undefined}
        onClick={() => (setMenu(null), setKeys(false), setSnipMenu(false), setMore(false))}
      >
        <Presence show={settings.sidebar} ms={240}>
          <Sidebar
            hosts={hosts}
            tabs={tabs}
            version={version}
            onConnect={(h) => open(h)}
            onNew={() => setForm({})}
            onEdit={(h) => setForm({ host: h })}
            onMenu={(host, x, y) => setTimeout(() => setMenu({ host, x, y }))}
            onSettings={() => setPanel(!panel)}
            page={active}
            onPage={setActive}
            forwarding={
              Object.values(ruleStatus).filter((r) => r.state === "running")
                .length
            }
          />
        </Presence>
        <main>
          <nav className="tabs">
            <button
              className="icon"
              onClick={() => updateSettings({ sidebar: !settings.sidebar })}
              aria-label="Mostrar u ocultar la barra lateral"
              title={`${settings.sidebar ? "Ocultar" : "Mostrar"} la barra lateral (Ctrl+Shift+B)`}
            >
              <PanelLeft size={16} />
            </button>
            <div className="tab-list" ref={tabList}>
              <span
                className={`tab-glider ${glider ? "" : "hidden"}`}
                style={glider ? { transform: `translateX(${glider.x}px)`, width: glider.w } : undefined}
                aria-hidden
              />
              {tabs.map((t) => {
                const h = hosts.find((h) => h.id === t.hostId);
                return (
                  <div
                    key={t.key}
                    className={`tab kind-${t.kind} ${active === t.key ? "active" : ""}`}
                    onClick={() => setActive(t.key)}
                    onAuxClick={(e) => e.button === 1 && close(t)}
                  >
                    {h && (
                      <Avatar
                        host={h}
                        size={18}
                        soft
                        status={
                          t.status === "connected"
                            ? "on"
                            : t.status === "connecting" ||
                                t.status === "password" ||
                                t.status === "reconnecting"
                              ? "wait"
                              : "off"
                        }
                      />
                    )}
                    <span className="tab-name">{h?.name ?? "Equipo"}</span>
                    <span className={`tab-kind k-${t.kind}`}>
                      {t.kind === "sftp" ? <FolderOpen size={11} /> : t.kind === "ssh" ? <TerminalSquare size={11} /> : <Monitor size={11} />}
                      {t.kind === "sftp" ? "SFTP" : t.kind === "ssh" ? "Terminal" : "VNC"}
                    </span>
                    <button
                      className="icon close"
                      aria-label="Cerrar pestaña"
                      onClick={(e) => {
                        e.stopPropagation();
                        close(t);
                      }}
                    >
                      <X size={13} />
                    </button>
                  </div>
                );
              })}
              <button
                className="icon"
                onClick={() => setActive("home")}
                aria-label="Nueva conexión"
                title="Nueva conexión (Ctrl+Shift+T)"
              >
                <Plus size={16} />
              </button>
            </div>
            {(current?.status === "connected" || current?.status === "reconnecting") &&
              current.kind !== "vnc" &&
              currentHost && (
                <div className={`toolbar pill ${current.status !== "connected" ? "waiting" : ""}`} inert={current.status !== "connected" || undefined}>
                  {current.kind === "ssh" && (
                    <>
                      <div className="menu-anchor">
                        <button
                          className="tool"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSnipMenu(!snipMenu);
                          }}
                          title="Snippets"
                        >
                          <Code2 size={15} /> <span className="tool-label">Snippets</span>
                        </button>
                        {snipMenu && (
                          <div
                            className="dropdown snippets"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {snippets.length === 0 && (
                              <div className="empty">
                                Aún no tienes snippets.
                              </div>
                            )}
                            {snippets.map((s) => (
                              <button
                                key={s.id}
                                onClick={() => runSnippet(s)}
                                title={s.command}
                              >
                                {s.name}
                                <small>{s.command.split("\n")[0]}</small>
                              </button>
                            ))}
                            <hr />
                            <button
                              onClick={() => (
                                setSnipMenu(false),
                                setActive("snippets")
                              )}
                            >
                              Administrar snippets…
                            </button>
                          </div>
                        )}
                      </div>
                      <button
                        className="icon"
                        onClick={() => split(current, "row")}
                        title="Dividir a la derecha"
                      >
                        <Columns2 size={15} />
                      </button>
                      <button
                        className={`icon ${sideFiles.has(current.key) ? "on" : ""}`}
                        onClick={() => toggleFiles(current.key)}
                        title="Archivos al lado de la terminal"
                        aria-label="Panel de archivos"
                      >
                        <FolderTree size={15} />
                      </button>
                      <button
                        className="tool"
                        onClick={() => addTab(currentHost, "sftp")}
                        title="Abrir archivos (SFTP)"
                      >
                        <FolderOpen size={15} /> <span className="tool-label">SFTP</span>
                      </button>
                    </>
                  )}
                  {current.kind === "sftp" &&
                    currentHost.protocol === "ssh" && (
                      <button
                        className="tool"
                        onClick={() => open(currentHost)}
                        title="Abrir terminal"
                      >
                        <TerminalSquare size={15} /> <span className="tool-label">Terminal</span>
                      </button>
                    )}
                  {current.kind === "ssh" ? (
                    // Less used actions live in one "Más" menu so the bar stays quiet.
                    <div className="menu-anchor">
                      <button
                        className={`icon ${more ? "on" : ""}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setMore(!more);
                        }}
                        title="Más acciones"
                        aria-label="Más acciones"
                        aria-expanded={more}
                      >
                        <Ellipsis size={16} />
                      </button>
                      {more && (
                        <div className="dropdown more-menu" onClick={(e) => e.stopPropagation()}>
                          <button onClick={() => (setMore(false), split(current, "col"))} title="Dividir abajo">
                            <Rows2 size={15} /> Dividir abajo
                          </button>
                          <hr />
                          <button onClick={() => (setMore(false), setAudit(currentHost))} title="Revisión de seguridad del servidor">
                            <ShieldCheck size={15} /> Revisión de seguridad
                          </button>
                          <button
                            onClick={() => (
                              setMore(false),
                              setCleanup({
                                host: currentHost,
                                sessionId: focusedSession.get(current.key) || current.sessionId!,
                              })
                            )}
                            title="Vaciar papelera y liberar espacio"
                          >
                            <Trash2 size={15} /> Liberar espacio
                          </button>
                          <hr />
                          <button onClick={() => (setMore(false), void window.nexo.fullscreen())} title="Pantalla completa (F11)">
                            <Maximize size={15} /> Pantalla completa <kbd>F11</kbd>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <button
                      className="icon"
                      onClick={() => void window.nexo.fullscreen()}
                      title="Pantalla completa (F11)"
                    >
                      <Maximize size={15} />
                    </button>
                  )}
                  <span className="tool-sep" />
                  <button
                    className="icon danger-hover"
                    onClick={() => close(current)}
                    title="Desconectar"
                  >
                    <Power size={15} />
                  </button>
                </div>
              )}
            {(current?.status === "connected" || current?.status === "reconnecting") && current.kind === "vnc" && (
              <div className={`toolbar pill ${current.status !== "connected" ? "waiting" : ""}`} inert={current.status !== "connected" || undefined}>
                <button
                  className="tool"
                  onClick={() => consoles.current.get(current.key)?.paste()}
                  title="Pegar (Ctrl+V)"
                >
                  <ClipboardPaste size={15} /> <span className="tool-label">Pegar</span>
                </button>
                <div className="menu-anchor">
                  <button
                    className="tool"
                    onClick={(e) => {
                      e.stopPropagation();
                      setKeys(!keys);
                    }}
                    title="Teclas especiales"
                  >
                    <Keyboard size={15} /> <span className="tool-label">Teclas</span>
                  </button>
                  {keys && (
                    <div
                      className="dropdown"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {COMBOS.map(([label, combo]) => (
                        <button
                          key={label}
                          onClick={() => {
                            consoles.current.get(current.key)?.combo(combo);
                            setKeys(false);
                          }}
                        >
                          {label}
                        </button>
                      ))}
                      <hr />
                      <button
                        className="danger"
                        onClick={async () => {
                          setKeys(false);
                          if (
                            await ask(
                              "Ctrl + Alt + Supr puede reiniciar el servidor. ¿Enviarlo?",
                              "Enviar",
                            )
                          )
                            consoles.current.get(current.key)?.ctrlAltDel();
                        }}
                      >
                        Ctrl + Alt + Supr
                      </button>
                    </div>
                  )}
                </div>
                <button
                  className="icon"
                  onClick={() => void window.nexo.fullscreen()}
                  title="Pantalla completa (F11)"
                >
                  <Maximize size={15} />
                </button>
                <button
                  className="icon"
                  onClick={() => close(current)}
                  title="Desconectar"
                >
                  <Power size={15} />
                </button>
              </div>
            )}
            <UpdatePill st={update} onOpen={() => setUpdateOpen(true)} />
            <button
              className={`icon ${panel ? "on" : ""}`}
              onClick={() => setPanel(!panel)}
              title="Personalizar"
            >
              <SlidersHorizontal size={16} />
            </button>
          </nav>

          <div className={`stage ${tabs.some((t) => t.key === active) ? "on-session" : ""}`}>
            {active === "security" && (
              <Security
                hosts={hosts}
                lock={lockInfo}
                settings={settings}
                onSettings={updateSettings}
                onLock={(l) => (setLockInfo(l), l.locked && setLocked(true))}
                onAudit={setAudit}
                onNotice={setNotice}
                onRestored={init}
                ask={ask}
              />
            )}
            {active === "snippets" && (
              <Snippets
                snippets={snippets}
                canRun={!!sshTab()}
                onRun={runSnippet}
                onChange={setSnippets}
                ask={ask}
              />
            )}
            {active === "ports" && (
              <Ports
                rules={rules}
                status={ruleStatus}
                hosts={hosts}
                onChange={setRules}
                onNotice={setNotice}
                ask={ask}
              />
            )}
            {active === "keychain" && (
              <Keychain
                onNotice={setNotice}
                ask={ask}
                askText={askText}
                onKeys={setSshKeys}
                hosts={hosts}
                onHosts={setHosts}
                onAudit={(id) =>
                  setAudit(hosts.find((h) => h.id === id) || null)
                }
              />
            )}
            {active === "home" && (
              <Home
                hosts={hosts}
                tabs={tabs}
                onQuick={quick}
                onConnect={(h) => open(h)}
                onNew={() => setForm({})}
                onMenu={(host, x, y) =>
                  setTimeout(() => setMenu({ host, x, y }))
                }
                onSftp={(h) => addTab(h, "sftp")}
                onAudit={(h) => setAudit(h)}
                onEdit={(h) => setForm({ host: h })}
                onRemove={(h) => void remove(h)}
                onFavorite={async (h) => {
                  const r = await window.nexo.saveHost({ ...h, favorite: !h.favorite });
                  setHosts(r.hosts);
                }}
              />
            )}
            {tabs.map((t) => {
              const h = hosts.find((h) => h.id === t.hostId);
              if (!h) return null;
              if (t.kind === "ssh")
                return (
                  <div
                    key={t.key}
                    className={`session ${active === t.key ? "" : "away"} ${sideFiles.has(t.key) ? "with-files" : ""}`}
                    aria-hidden={active !== t.key}
                    inert={active !== t.key || undefined}
                    style={{ "--files-w": `${filesWidth}px` } as React.CSSProperties}
                  >
                    {sideFiles.has(t.key) && (
                      <aside className="side-files" aria-label="Archivos del servidor">
                        {t.status === "connected" && t.sessionId ? (
                          <SftpView
                            tab={t}
                            host={h}
                            active={active === t.key}
                            onChange={patchTab}
                            onNotice={setNotice}
                            ask={ask}
                            askText={askText}
                            onRetry={() => {}}
                            compact={{ shellId: t.sessionId, onClose: () => toggleFiles(t.key) }}
                          />
                        ) : (
                          <p className="muted side-files-wait">Los archivos aparecen cuando la terminal se conecta.</p>
                        )}
                        <div
                          className="side-files-grip"
                          title="Arrastra para cambiar el ancho"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            const x0 = e.clientX;
                            const w0 = filesWidth;
                            let w = w0;
                            const move = (m: MouseEvent) => setFilesWidth((w = Math.max(220, Math.min(620, w0 + m.clientX - x0))));
                            const up = () => {
                              window.removeEventListener("mousemove", move);
                              window.removeEventListener("mouseup", up);
                              document.body.classList.remove("resizing");
                              try {
                                localStorage.setItem("nexo.filesWidth", String(w));
                              } catch {}
                            };
                            document.body.classList.add("resizing");
                            window.addEventListener("mousemove", move);
                            window.addEventListener("mouseup", up);
                          }}
                        />
                      </aside>
                    )}
                    <TermView
                      tab={t}
                      host={h}
                      settings={settings}
                      scheme={scheme}
                      active={active === t.key}
                      onChange={patchTab}
                      onEdit={() => setForm({ host: h })}
                      onNotice={setNotice}
                      confirmPaste={(reason, text) =>
                        ask(
                          `${reason}\n\n${text.length > 400 ? text.slice(0, 400) + "…" : text.trimEnd()}`,
                          "Pegar de todos modos",
                        )
                      }
                    />
                  </div>
                );
              if (t.kind === "sftp")
                return (
                  <div
                    key={t.key}
                    className={`session ${active === t.key ? "" : "away"}`}
                    aria-hidden={active !== t.key}
                    inert={active !== t.key || undefined}
                  >
                    <SftpView
                      tab={t}
                      host={h}
                      active={active === t.key}
                      onChange={patchTab}
                      onNotice={setNotice}
                      ask={ask}
                      askText={askText}
                      onRetry={() => retry(t)}
                    />
                  </div>
                );
              return (
                <div
                  key={t.key}
                  className={`session ${active === t.key ? "" : "away"}`}
                  aria-hidden={active !== t.key}
                  inert={active !== t.key || undefined}
                >
                  <Console
                    key={t.url}
                    ref={(c) => {
                      if (c) consoles.current.set(t.key, c);
                    }}
                    tab={t}
                    host={h}
                    settings={settings}
                    active={active === t.key}
                    onChange={patchTab}
                    onNotice={setNotice}
                    onLost={onLost}
                    onConfirmPaste={(lines) =>
                      ask(
                        `Vas a pegar ${lines} líneas. Cada salto de línea pulsa Enter en el servidor.`,
                        "Pegar",
                      )
                    }
                  />
                  <Presence show={t.status === "reconnecting" && !!t.reconnect}>
                    {t.reconnect && (
                      <ReconnectBar
                        retry={t.reconnect}
                        onNow={() => t.reconnect?.at && patchTab(t.key, { reconnect: { ...t.reconnect, at: Date.now() } })}
                        onCancel={() => {
                          void window.nexo.closeSession(t.sessionId);
                          patchTab(t.key, { status: "closed", reconnect: undefined, error: "Reconexión cancelada." });
                        }}
                      />
                    )}
                  </Presence>
                  <Presence show={t.status !== "connected" && t.status !== "reconnecting"}>
                    <Connecting
                      tab={t}
                      host={h}
                      onRetry={() => retry(t)}
                      onCancel={() => {
                        void window.nexo.closeSession(t.sessionId);
                        patchTab(t.key, { status: "failed", error: "Conexión cancelada.", probe: undefined });
                      }}
                      onEdit={() => setForm({ host: h })}
                      onPassword={async (password, remember) => {
                        if (remember) {
                          const r = await window.nexo
                            .saveHost({ ...h, password })
                            .catch((e) => (setNotice(clean(e)), null));
                          if (r) setHosts(r.hosts);
                        }
                        patchTab(t.key, { status: "connecting", password });
                        consoles.current.get(t.key)?.sendPassword(password);
                      }}
                    />
                  </Presence>
                </div>
              );
            })}
          </div>
          {current && currentHost && (
            <footer className="statusbar">
              <span
                className={`sb-chip state ${current.status === "connected" ? "on" : current.status === "failed" || current.status === "closed" ? "off" : "wait"}`}
              >
                <span
                  className={`status ${current.status === "connected" ? "on" : current.status === "failed" || current.status === "closed" ? "off" : "wait"}`}
                />
                {
                  {
                    connecting: "Conectando",
                    reconnecting: "Reconectando",
                    password: "Esperando contraseña",
                    connected: "Conectado",
                    failed: "Sin conexión",
                    closed: "Desconectado",
                  }[current.status]
                }
              </span>
              {current.kind === "vnc" ? (
                <>
                  <span className="sb-chip mono">
                    {formatAddress(currentHost.host, currentHost.port)}
                  </span>
                  {currentHost.tunnel?.enabled && (
                    <span className="sb-chip">Túnel SSH</span>
                  )}
                  {current.width && (
                    <span className="sb-chip mono">
                      {current.width} × {current.height}
                    </span>
                  )}
                  <span className="sb-chip opt">
                    Teclado: {LAYOUTS[currentHost.layout]}
                  </span>
                  <span className="sb-chip opt">
                    {settings.scale === "fit" ? "Ajustado" : "Tamaño real"}
                  </span>
                  <span className="grow" />
                  <span className="sb-hint">
                    <kbd>Ctrl</kbd>+<kbd>V</kbd> pega desde tu PC
                  </span>
                </>
              ) : (
                <>
                  <span className="sb-chip mono">
                    {currentHost.username || currentHost.tunnel?.username}@
                    {formatAddress(currentHost.host, currentHost.port)}
                  </span>
                  <span className="sb-chip">
                    {current.kind === "ssh" ? "Terminal SSH" : "Archivos SFTP"}
                  </span>
                  <span className="grow" />
                  {current.kind === "ssh" && (
                    <span className="sb-hint">
                      <kbd>Ctrl</kbd>+<kbd>C</kbd> copia lo seleccionado ·{" "}
                      <kbd>Ctrl</kbd>+<kbd>V</kbd> pega · clic derecho copia o
                      pega
                    </span>
                  )}
                </>
              )}
            </footer>
          )}
        </main>

        {panel && (
          <SettingsPanel
            update={update}
            onUpdateOpen={() => setUpdateOpen(true)}
            settings={settings}
            onChange={updateSettings}
            onClose={() => setPanel(false)}
          />
        )}

        {updateOpen && <UpdateDialog st={update} onClose={() => setUpdateOpen(false)} />}

        {menu && (
          <div
            className="context"
            style={{
              left: Math.min(menu.x, innerWidth - 180),
              top: Math.min(menu.y, innerHeight - 170),
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <button onClick={() => open(menu.host, false)}>
              Abrir en otra pestaña
            </button>
            {canSftp(menu.host) && (
              <button onClick={() => addTab(menu.host, "sftp")}>
                Abrir archivos (SFTP)
              </button>
            )}
            {menu.host.protocol === "ssh" && (
              <button onClick={() => (setAudit(menu.host), setMenu(null))}>
                Revisión de seguridad
              </button>
            )}
            <button
              onClick={() => (setForm({ host: menu.host }), setMenu(null))}
            >
              Editar
            </button>
            <button
              onClick={async () => {
                const r = await window.nexo.saveHost({
                  ...menu.host,
                  favorite: !menu.host.favorite,
                });
                setHosts(r.hosts);
                setMenu(null);
              }}
            >
              {menu.host.favorite
                ? "Quitar de favoritos"
                : "Marcar como favorito"}
            </button>
            <button
              onClick={() => (
                navigator.clipboard?.writeText(
                  formatAddress(menu.host.host, menu.host.port),
                ),
                setMenu(null)
              )}
            >
              Copiar dirección
            </button>
            <hr />
            <button className="danger" onClick={() => remove(menu.host)}>
              Eliminar
            </button>
          </div>
        )}

        {form && (
          <HostForm
            host={form.host}
            groups={groups}
            hosts={hosts}
            keys={sshKeys}
            onClose={() => setForm(null)}
            onSave={saveHost}
            onKeychain={() => {
              setForm(null);
              setActive("keychain");
            }}
          />
        )}
        <Prompts />
        {cleanup && (
          <Cleanup
            host={cleanup.host}
            sessionId={cleanup.sessionId}
            onClose={() => setCleanup(null)}
            ask={ask}
          />
        )}
        {audit && (
          <Audit
            host={audit}
            onClose={() => setAudit(null)}
            onFix={(fix: AuditFix) => runInTerminal(audit, fix.command)}
            onKeychain={() => (setAudit(null), setActive("keychain"))}
            ask={ask}
          />
        )}
        {textAsk && (
          <Modal
            title={textAsk.title}
            onClose={() => {
              textAsk.resolve(null);
              setTextAsk(null);
            }}
            width={380}
          >
            <form
              className="form"
              onSubmit={(e) => {
                e.preventDefault();
                const v = (
                  new FormData(e.currentTarget).get("v") as string
                ).trim();
                textAsk.resolve(v || null);
                setTextAsk(null);
              }}
            >
              <input
                name="v"
                autoFocus
                defaultValue={textAsk.value}
                spellCheck={false}
                aria-label={textAsk.title}
              />
              <footer>
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    textAsk.resolve(null);
                    setTextAsk(null);
                  }}
                >
                  Cancelar
                </button>
                <button className="primary">{textAsk.action}</button>
              </footer>
            </form>
          </Modal>
        )}

        {confirm && (
          <Modal
            title="Confirmar"
            onClose={() => {
              confirm.resolve(false);
              setConfirm(null);
            }}
            width={380}
          >
            <p className="confirm-text">{confirm.text}</p>
            <footer>
              <button
                className="ghost"
                onClick={() => {
                  confirm.resolve(false);
                  setConfirm(null);
                }}
              >
                Cancelar
              </button>
              <button
                className="primary"
                autoFocus
                onClick={() => {
                  confirm.resolve(true);
                  setConfirm(null);
                }}
              >
                {confirm.action}
              </button>
            </footer>
          </Modal>
        )}

        {loadError && <div className="banner">{loadError}</div>}
        <Tooltips />
        {notice && <Toast notice={notice} leaving={noticeOut} onClose={() => setNotice("")} />}
      </div>
    </>
  );
}
