import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import RFB from "@novnc/novnc";
import { KEY, cleanPaste, toStrokes } from "../lib/keymap.mjs";
import type { Host, Settings, Tab, Notice } from "../types";
import { Glow, Pill, plural, usePill } from "./Motion";

export interface ConsoleHandle {
  paste(text?: string): void;
  combo(keys: string[]): void;
  ctrlAltDel(): void;
  sendPassword(password: string): void;
  focus(): void;
}

interface Props {
  tab: Tab;
  host: Host;
  settings: Settings;
  active: boolean;
  onChange(key: string, patch: Partial<Tab>): void;
  onNotice(n: Notice): void;
  onConfirmPaste(lines: number): Promise<boolean>;
  /** The connection ended: `was` = it had been working (so Nexus may reconnect on its own). */
  onLost(key: string, info: { was: boolean; clean?: boolean; snapshot?: string }): void;
}

const MODS = ["ShiftLeft", "ControlLeft", "AltLeft", "AltRight", "MetaLeft"];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const Console = forwardRef<ConsoleHandle, Props>(function Console(
  { tab, host, settings, active, onChange, onNotice, onConfirmPaste, onLost },
  ref,
) {
  const screen = useRef<HTMLDivElement>(null);
  const rfb = useRef<any>(null);
  const connected = useRef(false);
  const pasting = useRef<{ cancel: boolean } | null>(null);
  const { pill, leaving, glow, show, flashGlow } = usePill();
  const props = useRef({ tab, host, settings, onChange, onNotice, onConfirmPaste, onLost });
  props.current = { tab, host, settings, onChange, onNotice, onConfirmPaste, onLost };

  useEffect(() => {
    const r = new RFB(screen.current!, tab.url, {
      credentials: tab.password ? { password: tab.password } : undefined,
      shared: true,
    });
    rfb.current = r;
    r.focusOnClick = true;
    // Events of a connection we already let go (tab closed, new attempt) must not touch the tab.
    let disposed = false;
    // noVNC takes its canvas out of the page when the link drops, so keep a handle to grab the last frame.
    let canvasRef: HTMLCanvasElement | null = null;
    const change = (patch: Partial<Tab>) => !disposed && props.current.onChange(tab.key, patch);
    r.addEventListener("connect", () => {
      if (disposed) return;
      connected.current = true;
      canvasRef = screen.current?.querySelector("canvas") ?? null;
      if (props.current.tab.reconnect) show({ kind: "reconnected", text: "Reconectado" }, 1600);
      change({ status: "connected", reached: ["network", "vnc", "auth", "ready"], error: undefined, reconnect: undefined, snapshot: undefined });
      measure();
      r.focus();
    });
    r.addEventListener("credentialsrequired", (e: any) => {
      const types: string[] = e.detail?.types || [];
      if (types.includes("password") && types.length === 1) change({ status: "password", reconnect: undefined });
      else change({ status: "failed", reconnect: undefined, error: "El servidor pide un usuario además de la contraseña. Este tipo de acceso no está soportado." });
    });
    r.addEventListener("securityfailure", (e: any) => {
      const reason = e.detail?.reason;
      change({
        status: "failed",
        reconnect: undefined,
        error:
          e.detail?.status === 1 && !reason
            ? "Contraseña VNC incorrecta. Revisa la contraseña de VNC (no la de root del servidor)."
            : `El servidor rechazó el acceso${reason ? `: ${reason}` : "."}`,
      });
    });
    r.addEventListener("serververification", (e: any) => {
      // RSA-AES servers present a key; accept it as the user explicitly chose this host.
      r.approveServer();
      void e;
    });
    r.addEventListener("clipboard", (e: any) => {
      const text = e.detail?.text;
      if (typeof text === "string" && text) void window.nexo.writeClipboard(text);
    });
    r.addEventListener("disconnect", (e: any) => {
      if (disposed) return;
      const was = connected.current;
      connected.current = false;
      pasting.current && (pasting.current.cancel = true);
      props.current.onLost(tab.key, { was, clean: !!e.detail?.clean, snapshot: was ? picture() : undefined });
    });
    /** The last frame, kept on screen (dimmed) while Nexus reconnects. */
    function picture() {
      try {
        const canvas = canvasRef;
        return canvas && canvas.width > 1 ? canvas.toDataURL("image/jpeg", 0.7) : undefined;
      } catch {
        return undefined;
      }
    }
    const resize = new ResizeObserver(() => measure());
    resize.observe(screen.current!);
    function measure() {
      const canvas = screen.current?.querySelector("canvas");
      if (canvas && canvas.width > 1) change({ width: canvas.width, height: canvas.height });
    }
    const timer = setInterval(measure, 2000);
    return () => {
      disposed = true;
      clearInterval(timer);
      resize.disconnect();
      if (pasting.current) pasting.current.cancel = true;
      try {
        r.disconnect();
      } catch {}
      rfb.current = null;
    };
  }, [tab.url]);

  // Visual settings apply live without reconnecting.
  useEffect(() => {
    const r = rfb.current;
    if (!r) return;
    r.scaleViewport = settings.scale === "fit";
    r.clipViewport = false;
    r.showDotCursor = settings.cursor === "dot";
    r.qualityLevel = settings.quality;
    r.compressionLevel = settings.compression;
    r.background = "transparent";
  }, [settings, tab.url]);

  useEffect(() => {
    if (active && connected.current) setTimeout(() => rfb.current?.focus(), 0);
  }, [active]);

  // The port answered but the VNC greeting never finished (a busy provider console, a service
  // that is not VNC): give up after a while instead of showing "Conectando" forever.
  const reachedNetwork = tab.reached.includes("network");
  useEffect(() => {
    if (tab.status !== "connecting" || !reachedNetwork) return;
    const t = window.setTimeout(() => {
      const now = props.current.tab;
      if (connected.current || now.status !== "connecting") return;
      if (!now.reconnect)
        props.current.onChange(now.key, {
          error: now.reached.includes("vnc")
            ? "El servidor VNC respondió, pero no terminó el saludo inicial a tiempo. Si usas la consola de tu proveedor, cierra otras ventanas de VNC abiertas y reintenta."
            : "El puerto acepta la conexión, pero no responde como un servidor VNC. Revisa el puerto.",
        });
      try {
        rfb.current?.disconnect();
      } catch {}
    }, 25000);
    return () => clearTimeout(t);
  }, [tab.status, reachedNetwork, tab.url]);

  function release() {
    const r = rfb.current;
    if (!r) return;
    for (const m of MODS) r.sendKey(KEY[m], m, false);
  }

  async function paste(given?: string) {
    const r = rfb.current;
    if (!r || !connected.current) return;
    if (pasting.current) return;
    const raw = given ?? (await window.nexo.readClipboard());
    const text = cleanPaste(raw);
    if (!text) return props.current.onNotice("El portapapeles está vacío.");
    const lines = text.split("\n").length;
    if (lines > 1 && props.current.settings.confirmMultiline && !(await props.current.onConfirmPaste(lines))) {
      r.focus();
      return;
    }
    const { strokes, unsupported } = toStrokes(text, props.current.host.layout);
    if (unsupported.length)
      props.current.onNotice(`Algunos caracteres podrían no escribirse en esta distribución: ${unsupported.slice(0, 6).join(" ")}`);
    const job = { cancel: false };
    pasting.current = job;
    release();
    const delay = props.current.settings.pasteDelay;
    const label = plural(text.length, "carácter", "caracteres");
    const long = strokes.length > 40;
    flashGlow();
    if (long) show({ kind: "pasting", text: "Pegando", progress: 0 });
    try {
      for (let i = 0; i < strokes.length && !job.cancel; i++) {
        const s = strokes[i];
        for (const m of s.mods) r.sendKey(KEY[m], m, true);
        r.sendKey(s.keysym, s.code, true);
        r.sendKey(s.keysym, s.code, false);
        for (const m of [...s.mods].reverse()) r.sendKey(KEY[m], m, false);
        if (long && i % 10 === 0) show({ kind: "pasting", text: "Pegando", progress: i / strokes.length });
        await sleep(s.char === "\n" ? Math.max(delay * 4, 120) : delay);
      }
    } finally {
      release();
      pasting.current = null;
      if (!job.cancel) show({ kind: "pasted", text: `Pegado · ${label}` }, 1400);
      else show({ kind: "pasted", text: "Pegado cancelado" }, 1000);
      r.focus();
    }
  }

  useImperativeHandle(ref, () => ({
    paste: (text) => void paste(text),
    combo(keys) {
      const r = rfb.current;
      if (!r || !connected.current) return;
      for (const k of keys) r.sendKey(KEY[k] ?? keysymOf(k), codeOf(k), true);
      for (const k of [...keys].reverse()) r.sendKey(KEY[k] ?? keysymOf(k), codeOf(k), false);
      r.focus();
    },
    ctrlAltDel() {
      rfb.current?.sendCtrlAltDel();
      rfb.current?.focus();
    },
    sendPassword(password) {
      rfb.current?.sendCredentials({ password });
    },
    focus: () => rfb.current?.focus(),
  }));

  // Ctrl+V, Ctrl+Shift+V and Shift+Insert paste the local clipboard. The capture
  // phase runs before noVNC sees the key, so the remote never receives Ctrl+V.
  function onKeyDownCapture(e: React.KeyboardEvent) {
    const isPaste =
      (e.ctrlKey && !e.altKey && e.code === "KeyV") || (e.shiftKey && !e.ctrlKey && e.code === "Insert");
    if (isPaste) {
      e.preventDefault();
      e.stopPropagation();
      void paste();
      return;
    }
    if (pasting.current) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        pasting.current.cancel = true;
      }
    }
  }

  const background = settings.background === "theme" ? "var(--console)" : settings.background;
  return (
    <div className="console" style={{ display: "flex" }}>
      <div
        ref={screen}
        className={`screen ${settings.smoothing ? "smooth" : "crisp"} ${settings.scale}`}
        style={{ background, padding: settings.padding }}
        onKeyDownCapture={onKeyDownCapture}
        onContextMenu={(e) => e.preventDefault()}
      />
      {tab.snapshot && tab.status !== "connected" && <img className="vnc-snapshot" src={tab.snapshot} alt="" style={{ padding: settings.padding }} />}
      <Glow n={glow} />
      <Pill pill={pill} leaving={leaving} onCancel={() => pasting.current && (pasting.current.cancel = true)} />
    </div>
  );
});

function keysymOf(k: string) {
  return k.length === 1 ? k.toLowerCase().charCodeAt(0) : 0;
}
function codeOf(k: string) {
  if (k in KEY) return k;
  if (/^[a-z]$/i.test(k)) return `Key${k.toUpperCase()}`;
  return undefined;
}
