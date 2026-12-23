import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Terminal as XTerm } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { WebglAddon } from "@xterm/addon-webgl";
import { Highlighter } from "../lib/highlight";
import "@xterm/xterm/css/xterm.css";
import { CheckCircle2, Loader2, XCircle, RotateCw, Pencil, KeyRound, X, Cpu, MemoryStick, HardDrive, ArrowDown, ArrowUp, Clock, Activity, User } from "lucide-react";
import type { Host, Settings, Tab, Notice } from "../types";
import { schemeFor } from "../lib/termSchemes";
import { pasteRisk } from "../lib/pasteRisk.mjs";
import { Glow, Pill, Presence, plural, usePill } from "./Motion";
import { formatAddress } from "../lib/address";
import { Avatar } from "./Avatar";
import { ReconnectBar, nextRetry, type Retry } from "./Reconnect";

interface PaneProps {
  host: Host;
  settings: Settings;
  visible: boolean;
  scheme: string;
  attempt: number;
  onStatus(patch: Partial<Tab>): void;
  onFocusSession(id: string): void;
  onEdit(): void;
  onNotice(n: Notice): void;
  onClose?(): void;
  confirmPaste(reason: string, text: string): Promise<boolean>;
}

type Status = "connecting" | "connected" | "failed" | "closed" | "reconnecting";

/** Which terminal of each tab last had the focus; snippets are typed there. */
export const focusedSession = new Map<string, string>();

const STEPS: [string, string][] = [
  ["connecting", "Conectando por SSH"],
  ["auth", "Verificando servidor e iniciando sesión"],
  ["open", "Abriendo terminal"],
];
const ORDER = ["connecting", "hostkey", "auth", "ready", "open"];

function TerminalPane({ host, settings, visible, scheme, attempt, onStatus, onFocusSession, onEdit, onNotice, onClose, confirmPaste }: PaneProps) {
  const [retries, setRetries] = useState(0);
  const [status, setStatusState] = useState<Status>("connecting");
  const [closedMsg, setClosedMsg] = useState("");
  const report = useRef({ onStatus, onFocusSession });
  report.current = { onStatus, onFocusSession };
  const setStatus = (st: Status, patch: Partial<Tab> = {}) => {
    setStatusState(st);
    report.current.onStatus({ status: st, ...patch });
  };
  const onRetry = () => {
    auto.current = null;
    setRetry(null);
    setRetries((n) => n + 1);
  };
  const box = useRef<HTMLDivElement>(null);
  const term = useRef<XTerm | null>(null);
  const fit = useRef<FitAddon | null>(null);
  const session = useRef<string>("");
  const [stage, setStage] = useState("connecting");
  const [error, setError] = useState("");
  const feedback = usePill();
  const props = useRef({ settings, onNotice, confirmPaste, feedback });
  props.current = { settings, onNotice, confirmPaste, feedback };
  // Automatic reconnection after a lost link (server reboot, Wi-Fi change). `again` re-runs the connection.
  const auto = useRef<Retry | null>(null);
  const [retry, setRetry] = useState<Retry | null>(null);
  const [again, setAgain] = useState(0);
  const timer = useRef(0);
  /** The attempt the status events belong to; anything else is a leftover of a cancelled one. */
  const live = useRef(0);
  /** The session being opened right now, so Cancelar can drop it. */
  const opening = useRef("");

  // The terminal itself lives as long as the pane: reconnecting keeps what was on screen.
  useEffect(() => {
    const t = new XTerm({
      allowProposedApi: true,
      fontFamily: fontStack(settings.termFont),
      fontSize: settings.termSize,
      lineHeight: settings.termLineHeight,
      cursorStyle: settings.termCursor,
      cursorBlink: settings.termBlink,
      scrollback: settings.termScrollback,
      theme: schemeFor(settings.termScheme, scheme, settings.theme),
      macOptionIsMeta: true,
      rightClickSelectsWord: false,
    });
    const f = new FitAddon();
    t.loadAddon(f);
    t.loadAddon(new WebLinksAddon((_e, uri) => window.open(uri)));
    t.open(box.current!);
    // GPU drawing keeps typing and scrolling smooth; fall back quietly if WebGL is missing.
    try {
      const gl = new WebglAddon();
      gl.onContextLoss(() => gl.dispose());
      t.loadAddon(gl);
    } catch {}
    const hl = new Highlighter();
    term.current = t;
    fit.current = f;
    try {
      f.fit();
    } catch {}

    const copy = () => {
      const sel = t.getSelection();
      if (sel) {
        void window.nexo.writeClipboard(sel);
        props.current.feedback.show({ kind: "copied", text: "Copiado" }, 900);
      }
      return !!sel;
    };
    const paste = async () => {
      if (!session.current) return;
      const text = await window.nexo.readClipboard();
      if (!text) return;
      const risk = props.current.settings.termPasteGuard ? pasteRisk(text) : "";
      if (risk && !(await props.current.confirmPaste(risk, text))) return t.focus();
      const clean = text.replace(/\r\n?/g, "\n");
      t.paste(clean);
      const lines = clean.trimEnd().split("\n").length;
      props.current.feedback.flashGlow();
      props.current.feedback.show({ kind: "pasted", text: `Pegado · ${lines > 1 ? plural(lines, "línea", "líneas") : plural(clean.length, "carácter", "caracteres")}` }, 1200);
      t.focus();
    };
    t.attachCustomKeyEventHandler((e) => {
      if (e.type !== "keydown") return true;
      const k = e.key.toLowerCase();
      if (e.ctrlKey && e.shiftKey && k === "c") return (copy(), e.preventDefault(), false);
      if (e.ctrlKey && e.shiftKey && k === "v") return (void paste(), e.preventDefault(), false);
      if (e.shiftKey && !e.ctrlKey && e.key === "Insert") return (void paste(), e.preventDefault(), false);
      if (e.ctrlKey && !e.shiftKey && !e.altKey && k === "v" && props.current.settings.ctrlVPaste) return (void paste(), e.preventDefault(), false);
      // Ctrl+C copies when there is a selection, otherwise it interrupts as usual.
      if (e.ctrlKey && !e.shiftKey && !e.altKey && k === "c" && t.hasSelection()) {
        copy();
        t.clearSelection();
        e.preventDefault();
        return false;
      }
      return true;
    });
    const sel = t.onSelectionChange(() => {
      if (props.current.settings.copyOnSelect && t.hasSelection()) copy();
    });
    const onContext = (e: MouseEvent) => {
      e.preventDefault();
      if (!copy()) void paste();
      else t.clearSelection();
    };
    box.current!.addEventListener("contextmenu", onContext);
    const offData = window.nexo.onSshData(({ id, data }) => {
      if (id === session.current) t.write(hl.feed(data, props.current.settings.termHighlight && t.buffer.active.type === "normal"));
    });
    const onFocusIn = () => session.current && report.current.onFocusSession(session.current);
    box.current!.addEventListener("focusin", onFocusIn);
    const input = t.onData((data) => session.current && window.nexo.sshType({ id: session.current, data }));
    const resize = t.onResize(({ cols, rows }) => session.current && void window.nexo.sshResize({ id: session.current, cols, rows }));
    const ro = new ResizeObserver(() => {
      try {
        f.fit();
      } catch {}
    });
    ro.observe(box.current!);
    return () => {
      ro.disconnect();
      offData();
      input.dispose();
      resize.dispose();
      sel.dispose();
      t.dispose();
      term.current = null;
    };
  }, []);

  // One SSH session. Runs again on Reintentar/Reconectar (`attempt`, `retries`) and on each automatic retry (`again`).
  useEffect(() => {
    const t = term.current!;
    const reconnecting = !!auto.current;
    const me = ++live.current;
    let id = "";
    session.current = "";
    clearTimeout(timer.current);
    if (!reconnecting) {
      setStage("connecting");
      setError("");
      setStatusState("connecting");
    } else {
      auto.current = { ...auto.current!, at: 0 };
      setRetry(auto.current);
    }

    const schedule = () => {
      const next = nextRetry(auto.current);
      if (!next) {
        auto.current = null;
        setRetry(null);
        const m = "No se pudo reconectar en 10 minutos.";
        setClosedMsg(m);
        setStatus("closed", { error: m });
        t.write(`\r\n\x1b[2m[${m}]\x1b[0m\r\n`);
        return;
      }
      auto.current = next;
      setRetry(next);
      setStatus("reconnecting", { error: undefined });
      timer.current = window.setTimeout(() => setAgain((n) => n + 1), next.at - Date.now());
    };

    const offStatus = window.nexo.onSshStatus(({ id: from, stage, message, retry: canRetry, lost }) => {
      if (from !== id || me !== live.current) return;
      if (stage === "error") {
        session.current = "";
        // While reconnecting, a server that is still starting just means "try again a bit later".
        if (auto.current && canRetry) return schedule();
        auto.current = null;
        setRetry(null);
        setError(message || "La conexión SSH falló.");
        setStage((s) => (s === "open" || s === "ready" ? "connecting" : s));
        setStatus("failed", { error: message });
      } else if (stage === "closed") {
        session.current = "";
        const m = message || "La sesión terminó.";
        t.write(`\r\n\x1b[2m[${m}]\x1b[0m\r\n`);
        if (lost && props.current.settings.autoReconnect !== false) {
          auto.current = null;
          t.write("\x1b[2m[Nexus intentará reconectar solo cuando el servidor vuelva.]\x1b[0m\r\n");
          return schedule();
        }
        setClosedMsg(m);
        setStatus("closed", { error: m });
      } else {
        if (!auto.current) setStage(stage);
        if (stage === "open") {
          session.current = id;
          if (auto.current) {
            const at = new Date().toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
            t.write(`\x1b[32m── Reconectado a las ${at} ──\x1b[0m\r\n`);
            props.current.feedback.show({ kind: "reconnected", text: "Reconectado" }, 1600);
            auto.current = null;
            setRetry(null);
          }
          setStage("open");
          setStatus("connected", { error: undefined, sessionId: id });
          report.current.onFocusSession(id);
          setTimeout(() => {
            try {
              fit.current?.fit();
              void window.nexo.sshResize({ id, cols: t.cols, rows: t.rows });
            } catch {}
            t.focus();
          }, 0);
        }
      }
    });

    window.nexo
      .sshOpen({ id: host.id, cols: t.cols, rows: t.rows, quick: reconnecting })
      .then(({ id: sid }) => {
        if (me !== live.current) return void window.nexo.sshClose(sid);
        id = sid;
        opening.current = sid;
        report.current.onStatus({ sessionId: sid });
      })
      .catch((e) => {
        if (me !== live.current) return;
        const m = String(e.message).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");
        auto.current = null;
        setRetry(null);
        setError(m);
        setStatus("failed", { error: m });
      });

    return () => {
      offStatus();
      clearTimeout(timer.current);
      if (id) void window.nexo.sshClose(id);
    };
  }, [attempt, retries, again]);

  // Cancelling stops the running attempt and any pending retry, and leaves the pane usable.
  function cancel() {
    live.current++;
    clearTimeout(timer.current);
    const wasAuto = !!auto.current;
    auto.current = null;
    setRetry(null);
    const id = session.current || opening.current;
    if (id) void window.nexo.sshClose(id);
    session.current = "";
    opening.current = "";
    const m = wasAuto ? "Reconexión cancelada." : "Conexión cancelada.";
    if (wasAuto) {
      setClosedMsg(m);
      setStatus("closed", { error: m });
    } else {
      setError(m);
      setStatus("failed", { error: m });
    }
  }
  function retryNow() {
    clearTimeout(timer.current);
    setAgain((n) => n + 1);
  }

  // Typing is ignored while there is no session, so keys don't pile up for the next one.
  useEffect(() => {
    if (term.current) term.current.options.disableStdin = status !== "connected";
  }, [status]);

  // Appearance follows the settings live.
  useEffect(() => {
    const t = term.current;
    if (!t) return;
    t.options.fontFamily = fontStack(settings.termFont);
    t.options.fontSize = settings.termSize;
    t.options.lineHeight = settings.termLineHeight;
    t.options.cursorStyle = settings.termCursor;
    t.options.cursorBlink = settings.termBlink;
    t.options.scrollback = settings.termScrollback;
    t.options.theme = schemeFor(settings.termScheme, scheme, settings.theme);
    try {
      fit.current?.fit();
    } catch {}
  }, [settings, scheme]);

  useEffect(() => {
    if (visible)
      setTimeout(() => {
        try {
          fit.current?.fit();
        } catch {}
        term.current?.focus();
      }, 0);
  }, [visible]);

  const bg = schemeFor(settings.termScheme, scheme, settings.theme).background;
  const failed = status === "failed";
  const reached = ORDER.indexOf(stage);
  return (
    <div className={`term-pane ${status === "reconnecting" ? "reconnecting" : ""}`} style={{ background: bg }}>
      {onClose && (
        <button className="icon pane-close" onClick={onClose} title="Cerrar este panel">
          <X size={13} />
        </button>
      )}
      <div ref={box} className="xterm-box" />
      {status === "closed" && (
        <div className="term-closed">
          <span>{closedMsg || "La sesión terminó."}</span>
          <button className="primary" onClick={onRetry}>
            <RotateCw size={13} /> Reconectar
          </button>
        </div>
      )}
      <Presence show={status === "reconnecting" && !!retry}>
        {retry && <ReconnectBar retry={retry} onNow={retryNow} onCancel={cancel} />}
      </Presence>
      <Glow n={feedback.glow} />
      <Pill pill={feedback.pill} leaving={feedback.leaving} />
      <Presence show={status === "connecting" || failed}>
        <div className="overlay">
          <div className="connect-card">
            <div className="connect-head">
              <span className={`pulse ${failed ? "stopped" : ""}`}>
                <Avatar host={host} size={60} />
              </span>
              <div>
                <h2>{host.name}</h2>
                <p className="muted mono">
                  {host.username}@{formatAddress(host.host, host.port)}
                </p>
              </div>
            </div>
            <div className={`connect-progress ${failed ? "fail" : ""}`}>
              <i style={{ transform: `scaleX(${status === "connected" ? 1 : Math.max(0.08, (reached + 1) / ORDER.length)})` }} />
            </div>
            <ul className="steps">
              {STEPS.map(([id, label], i) => {
                const pos = ORDER.indexOf(id);
                const next = STEPS[i + 1] ? ORDER.indexOf(STEPS[i + 1][0]) : 99;
                const done = reached >= next;
                const here = !done && reached >= pos;
                return (
                  <li key={id} style={{ "--i": i } as CSSProperties} className={done || status === "connected" ? "done" : here ? (failed ? "fail" : "now") : failed && i === 0 && reached < 0 ? "fail" : "todo"}>
                    {done || status === "connected" ? <CheckCircle2 size={16} /> : here ? failed ? <XCircle size={16} /> : <Loader2 size={16} className="spin" /> : <span className="dot" />}
                    {label}
                  </li>
                );
              })}
            </ul>
            {stage === "hostkey" && !failed && (
              <p className="muted small-center">
                <KeyRound size={13} /> Revisa la huella del servidor en la ventana.
              </p>
            )}
            {status === "connecting" && (
              <div className="actions">
                <button className="ghost" onClick={cancel}>
                  <X size={14} /> Cancelar
                </button>
              </div>
            )}
            {failed && (
              <>
                <p className="error">{error}</p>
                <div className="actions">
                  <button className="primary" onClick={onRetry}>
                    <RotateCw size={14} /> Reintentar
                  </button>
                  <button className="ghost" onClick={onEdit}>
                    <Pencil size={14} /> Editar equipo
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </Presence>
    </div>
  );
}

export function fontStack(font: string) {
  return `"${font}", "Cascadia Mono", Consolas, "SF Mono", Menlo, "DejaVu Sans Mono", monospace`;
}

interface GroupProps {
  tab: Tab;
  host: Host;
  settings: Settings;
  active: boolean;
  scheme: string;
  onChange(key: string, patch: Partial<Tab>): void;
  onEdit(): void;
  onNotice(n: Notice): void;
  confirmPaste(reason: string, text: string): Promise<boolean>;
}

/** One SSH tab: one or more terminals side by side, plus the resource monitor. */
export function TerminalView({ tab, host, settings, active, scheme, onChange, onEdit, onNotice, confirmPaste }: GroupProps) {
  const panes = tab.panes?.length ? tab.panes : [tab.key];
  return (
    <div className="term-group" style={{ display: "flex" }}>
      <div className={`term-split ${tab.split === "col" ? "col" : "row"}`}>
        {panes.map((p, i) => (
          <TerminalPane
            key={p}
            host={host}
            settings={settings}
            scheme={scheme}
            visible={active}
            attempt={i === 0 ? tab.attempt : 1}
            onStatus={(patch) => i === 0 && onChange(tab.key, patch)}
            onFocusSession={(id) => focusedSession.set(tab.key, id)}
            onEdit={onEdit}
            onNotice={onNotice}
            confirmPaste={confirmPaste}
            onClose={i === 0 ? undefined : () => onChange(tab.key, { panes: panes.filter((x) => x !== p) })}
          />
        ))}
      </div>
      {settings.termMonitor && <Monitor sessionId={tab.status === "connected" ? tab.sessionId : ""} active={active} hold={tab.status === "reconnecting"} />}
    </div>
  );
}

interface Stats {
  cpu: number | null;
  cpus: number | null;
  load: number[];
  memTotal: number;
  memUsed: number;
  swapTotal: number;
  swapUsed: number;
  diskTotal: number;
  diskUsed: number;
  rxRate: number | null;
  txRate: number | null;
  uptime: number;
  user: string;
  sessions: number;
  hostname: string;
  os: string;
  unsupported?: boolean;
}

export function bytes(n: number) {
  if (!n) return "0 B";
  const u = ["B", "KB", "MB", "GB", "TB"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i > 1 ? 1 : 0)} ${u[i]}`;
}

function uptime(s: number) {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return d ? `${d} d ${h} h` : h ? `${h} h ${m} min` : `${m} min`;
}

function Meter({ value, label, title, icon, name }: { value: number; label: string; title: string; icon: ReactNode; name: string }) {
  const level = value >= 90 ? "bad" : value >= 70 ? "warn" : "ok";
  return (
    <span className="mon-item" title={title}>
      {icon}
      <span className="mon-name">{name}</span>
      <span className="mon-bar">
        <i className={level} style={{ width: `${Math.min(100, Math.max(2, value))}%` }} />
      </span>
      <span className="mono">{label}</span>
    </span>
  );
}

/** MobaXterm-style bar with the server's live resources. */
function Monitor({ sessionId, active, hold }: { sessionId: string; active: boolean; hold: boolean }) {
  const [s, setS] = useState<Stats | null>(null);
  // Switching tabs keeps the last numbers instead of flashing the placeholders again.
  useEffect(() => {
    if (!sessionId || !active) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      const v = (await window.nexo.sshStats(sessionId).catch(() => null)) as Stats | null;
      if (stop) return;
      if (v) setS(v);
      if (!v?.unsupported) timer = setTimeout(tick, v?.cpu == null ? 1000 : 3000);
    };
    void tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [sessionId, active]);
  if (!sessionId && !(hold && s)) return null;
  if (!s)
    return (
      <div className="monitor muted" aria-label="Leyendo recursos del servidor">
        {["CPU", "RAM", "Disco", "Red"].map((n) => (
          <span key={n} className="mon-item">
            <span className="mon-name">{n}</span>
            <span className="skeleton" style={{ width: 46, height: 6 }} />
          </span>
        ))}
        <span className="grow" />
        <span>Leyendo recursos…</span>
      </div>
    );
  if (s.unsupported) return <div className="monitor muted">El monitor de recursos solo funciona con servidores Linux.</div>;
  const pct = (a: number, b: number) => (b ? (a / b) * 100 : 0);
  return (
    <div className={`monitor ${hold ? "paused" : ""}`} aria-label="Monitor de recursos">
      <Meter name="CPU" icon={<Cpu size={13} />} value={s.cpu ?? 0} label={s.cpu == null ? "…" : `${s.cpu.toFixed(0)} %`} title={`CPU: ${s.cpu ?? "…"} % de ${s.cpus} núcleos`} />
      <Meter name="RAM" icon={<MemoryStick size={13} />} value={pct(s.memUsed, s.memTotal)} label={`${bytes(s.memUsed)} / ${bytes(s.memTotal)}`} title="Memoria RAM usada" />
      {s.swapTotal > 0 && <Meter name="Swap" icon={null} value={pct(s.swapUsed, s.swapTotal)} label={bytes(s.swapUsed)} title={`Swap: ${bytes(s.swapUsed)} de ${bytes(s.swapTotal)}`} />}
      <Meter name="Disco" icon={<HardDrive size={13} />} value={pct(s.diskUsed, s.diskTotal)} label={`${bytes(s.diskUsed)} / ${bytes(s.diskTotal)}`} title="Disco de / usado" />
      <span className="mon-item" title="Tráfico de red: bajada y subida (sin lo)">
        <span className="mon-name">Red</span>
        <ArrowDown size={13} />
        <span className="mono">{s.rxRate == null ? "…" : `${bytes(s.rxRate)}/s`}</span>
        <ArrowUp size={13} />
        <span className="mono">{s.txRate == null ? "…" : `${bytes(s.txRate)}/s`}</span>
      </span>
      <span className="mon-item opt" title="Carga media (1, 5 y 15 minutos)">
        <Activity size={13} />
        <span className="mon-name">Carga</span>
        <span className="mono">{s.load.map((x) => x.toFixed(2)).join(" ")}</span>
      </span>
      <span className="mon-item" title="Tiempo encendido">
        <Clock size={13} />
        <span className="mon-name">Encendido</span>
        <span>{uptime(s.uptime)}</span>
      </span>
      <span className="grow" />
      <span className="mon-item opt" title={s.os}>
        <User size={13} />
        <span className="mono">
          {s.user}@{s.hostname}
        </span>
        {s.sessions > 1 && <span className="muted">· {s.sessions} sesiones</span>}
      </span>
    </div>
  );
}
