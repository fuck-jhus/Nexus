import { useState } from "react";
import { X, Search } from "lucide-react";
import type { Settings, UpdateState } from "../types";
import { THEMES, ACCENTS, themeAccent } from "../lib/themes";
import { UpdateSettings } from "./Updates";

/** Lower case without accents, so "drac" finds "Drácula". */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
import { SCHEMES, FONTS, schemeFor, schemeKind } from "../lib/termSchemes";
import { Check } from "lucide-react";
import { Select } from "./Select";

interface Props {
  settings: Settings;
  onChange(patch: Partial<Settings>): void;
  onClose(): void;
  update?: UpdateState;
  onUpdateOpen?(): void;
}

function Segment<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange(v: T): void }) {
  return (
    <div className="segment">
      {options.map(([v, label]) => (
        <button key={v} className={v === value ? "on" : ""} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Slider({ label, value, min, max, step = 1, unit = "", onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange(v: number): void }) {
  return (
    <label className="slider">
      <span>
        {label} <b>{value}{unit}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ "--p": `${((value - min) / (max - min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  );
}

export function SettingsPanel({ settings: s, onChange, onClose, update, onUpdateOpen }: Props) {
  const [q, setQ] = useState("");
  const [tq, setTq] = useState("");
  const [tkind, setTkind] = useState<"all" | "dark" | "light">("all");
  const [kind, setKind] = useState<"all" | "Oscuro" | "Claro">("all");
  return (
    <aside className="panel">
      <header>
        <h2>Personalizar</h2>
        <button className="icon" onClick={onClose} aria-label="Cerrar">
          <X size={16} />
        </button>
      </header>
      <div className="panel-body">
        <h3>Apariencia</h3>
        <div className="pcard">
        <div className="scheme-tools">
          <div className="search">
            <Search size={13} />
            <input value={tq} onChange={(e) => setTq(e.target.value)} placeholder={`Buscar entre ${Object.keys(THEMES).length + 1} temas de Nexus`} aria-label="Buscar tema de Nexus" />
          </div>
          <Segment value={tkind} options={[["all", "Todos"], ["dark", "Oscuros"], ["light", "Claros"]]} onChange={(v) => setTkind(v as typeof tkind)} />
        </div>
        <div className="themes">
          {[["auto", null] as const, ...Object.entries(THEMES)]
            .filter(([id, t]) => (!tq.trim() || fold(t?.name ?? "Automático").includes(fold(tq.trim()))) && (tkind === "all" || !t || t.scheme === tkind || id === s.theme))
            .map(([id, t]) => {
            const parts = t ? [t] : [THEMES.light, THEMES.dark];
            return (
              <button key={id} className={`theme ${s.theme === id ? "on" : ""}`} onClick={() => onChange({ theme: id, accent: ACCENTS[0][0] })} title={t?.name ?? "Automático"}>
                <span className="preview">
                  {parts.map((p, i) => (
                    <span key={i} className="pv-half" style={{ background: p.bg }}>
                      <span className="pv-side" style={{ background: p.panel, borderColor: p.border }} />
                      <span className="pv-main">
                        <span className="pv-console" style={{ background: p.console }}>
                          <i />
                          <i className="short" style={{ background: p.accent ?? "var(--accent)" }} />
                        </span>
                      </span>
                    </span>
                  ))}
                </span>
                {t?.name ?? "Automático"}
              </button>
            );
          })}
        </div>
        <span className="label">Color de acento</span>
        <div className="accents">
          {ACCENTS.map(([light, dark, name], i) => (
            <button key={light} className={`accent-dot ${s.accent === light ? "on" : ""}`} style={{ background: i === 0 ? themeAccent(s.theme) : document.documentElement.dataset.scheme === "dark" ? dark : light }} title={i === 0 ? "Del tema" : name} aria-label={i === 0 ? "Del tema" : name} onClick={() => onChange({ accent: light })}>
              {s.accent === light && <Check size={11} strokeWidth={3} />}
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={s.motion} onChange={(e) => onChange({ motion: e.target.checked })} /> Animaciones
        </label>
        <small className="muted">Transiciones suaves al conectar, pegar y cambiar de página. Si Windows tiene activado reducir animaciones, se respetan.</small>
        </div>

        <h3>Terminal SSH</h3>
        <div className="pcard">
        <label className="field">
          <span className="label">Fuente</span>
          <Select
            value={s.termFont}
            onChange={(termFont) => onChange({ termFont })}
            aria-label="Fuente"
            options={FONTS.map((f) => ({ value: f, label: f, icon: <span className="font-sample" style={{ fontFamily: f }}>Aa</span> }))}
          />
        </label>
        <Slider label="Tamaño de letra" value={s.termSize} min={9} max={28} unit=" pt" onChange={(termSize) => onChange({ termSize })} />
        <Slider label="Interlineado" value={s.termLineHeight} min={1} max={2} step={0.05} onChange={(termLineHeight) => onChange({ termLineHeight: Math.round(termLineHeight * 100) / 100 })} />
        <span className="label">Colores</span>
        <div className="scheme-tools">
          <div className="search">
            <Search size={13} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Buscar entre ${Object.keys(SCHEMES).length + 1} temas`} aria-label="Buscar tema" />
          </div>
          <Segment value={kind} options={[["all", "Todos"], ["Oscuro", "Oscuros"], ["Claro", "Claros"]]} onChange={(v) => setKind(v as typeof kind)} />
        </div>
        <div className="schemes" role="radiogroup" aria-label="Colores de la terminal">
          {[["auto", "Según el tema"] as const, ...Object.entries(SCHEMES).map(([k, v]) => [k, v.name] as const)]
            .filter(([id, name]) => (!q.trim() || fold(name).includes(fold(q.trim()))) && (kind === "all" || id === "auto" || schemeKind(SCHEMES[id]?.theme.background) === kind))
            .map(([id, name], i) => {
            const t = schemeFor(id, document.documentElement.dataset.scheme || "light", s.theme);
            const bar = (c: string | undefined, w: number) => <i style={{ background: c, width: `${w}%` }} />;
            return (
              <button
                key={id}
                role="radio"
                aria-checked={s.termScheme === id}
                className={`scheme ${s.termScheme === id ? "on" : ""}`}
                style={{ "--i": Math.min(i, 16) } as React.CSSProperties}
                onClick={() => onChange({ termScheme: id })}
                title={name}
              >
                <span className="scheme-pv" style={{ background: t.background }}>
                  <span>{bar(t.green, 30)}{bar(t.foreground, 18)}{bar(t.blue, 22)}</span>
                  <span>{bar(t.foreground, 44)}{bar(t.magenta, 26)}</span>
                  <span>{bar(t.red, 20)}{bar(t.yellow, 24)}{bar(t.cyan, 14)}<b style={{ background: t.cursor }} /></span>
                </span>
                <span className="scheme-name">
                  <b>{name}</b>
                  <small>{id === "auto" ? "Sigue a Nexus" : schemeKind(t.background)}</small>
                </span>
                <Check size={14} className="scheme-check" />
              </button>
            );
          })}
        </div>
        <label className="check">
          <input type="checkbox" checked={s.termHighlight} onChange={(e) => onChange({ termHighlight: e.target.checked })} /> Resaltar IPs, enlaces, tamaños y errores con los colores del tema
        </label>
        <span className="label">Cursor</span>
        <Segment value={s.termCursor} options={[["block", "Bloque"], ["bar", "Barra"], ["underline", "Subrayado"]]} onChange={(termCursor) => onChange({ termCursor })} />
        <label className="check">
          <input type="checkbox" checked={s.termBlink} onChange={(e) => onChange({ termBlink: e.target.checked })} /> Cursor parpadeante
        </label>
        <label className="check">
          <input type="checkbox" checked={s.copyOnSelect} onChange={(e) => onChange({ copyOnSelect: e.target.checked })} /> Copiar al seleccionar
        </label>
        <label className="check">
          <input type="checkbox" checked={s.ctrlVPaste} onChange={(e) => onChange({ ctrlVPaste: e.target.checked })} /> Ctrl+V pega (si no, solo Ctrl+Shift+V)
        </label>
        <label className="check">
          <input type="checkbox" checked={s.termMonitor} onChange={(e) => onChange({ termMonitor: e.target.checked })} /> Monitor de recursos bajo la terminal
        </label>
        <Slider label="Historial" value={s.termScrollback} min={1000} max={50000} step={1000} unit=" líneas" onChange={(termScrollback) => onChange({ termScrollback })} />
        <span className="label">Agente SSH</span>
        <Segment value={s.agent} options={[["openssh", "OpenSSH de Windows"], ["pageant", "Pageant"]]} onChange={(agent) => onChange({ agent })} />
        </div>

        <h3>Conexión</h3>
        <div className="pcard">
        <label className="check">
          <input type="checkbox" checked={s.autoReconnect !== false} onChange={(e) => onChange({ autoReconnect: e.target.checked })} /> Reconectar solo si se pierde la conexión
        </label>
        <small className="muted">Al reiniciar el servidor o si se corta internet, la terminal y la consola VNC vuelven solas cuando el servidor responde. Lo que había en pantalla se mantiene.</small>
        </div>

        <h3>Consola VNC</h3>
        <div className="pcard">
        <span className="label">Tamaño</span>
        <Segment value={s.scale} options={[["fit", "Ajustar"], ["original", "Tamaño real"]]} onChange={(scale) => onChange({ scale })} />
        <span className="label">Imagen</span>
        <Segment value={s.smoothing ? "smooth" : "crisp"} options={[["crisp", "Nítida"], ["smooth", "Suavizada"]]} onChange={(v) => onChange({ smoothing: v === "smooth" })} />
        <span className="label">Cursor</span>
        <Segment value={s.cursor} options={[["remote", "Del servidor"], ["dot", "Punto visible"]]} onChange={(cursor) => onChange({ cursor })} />
        <span className="label">Fondo</span>
        <div className="colors">
          {["theme", "#000000", "#0b0f19", "#111827", "#1e1e1e", "#2e3440"].map((c) => (
            <button key={c} className={`color ${s.background === c ? "on" : ""}`} style={{ background: c === "theme" ? "var(--console)" : c }} title={c === "theme" ? "Del tema" : c} onClick={() => onChange({ background: c })}>
              {c === "theme" && "T"}
            </button>
          ))}
          <input type="color" value={s.background === "theme" ? "#000000" : s.background} onChange={(e) => onChange({ background: e.target.value })} aria-label="Color personalizado" />
        </div>
        <Slider label="Margen" value={s.padding} min={0} max={48} step={4} unit=" px" onChange={(padding) => onChange({ padding })} />
        </div>

        <h3>Calidad de imagen</h3>
        <div className="pcard">
        <Slider label="Calidad" value={s.quality} min={0} max={9} onChange={(quality) => onChange({ quality })} />
        <Slider label="Compresión" value={s.compression} min={0} max={9} onChange={(compression) => onChange({ compression })} />
        <small className="muted">Más compresión ahorra ancho de banda; más calidad mejora el texto en conexiones rápidas.</small>
        </div>

        <h3>Pegado</h3>
        <div className="pcard">
        <Slider label="Pausa entre teclas" value={s.pasteDelay} min={0} max={200} step={5} unit=" ms" onChange={(pasteDelay) => onChange({ pasteDelay })} />
        <small className="muted">Si la consola se come letras al pegar, sube este valor.</small>
        <label className="check">
          <input type="checkbox" checked={s.confirmMultiline} onChange={(e) => onChange({ confirmMultiline: e.target.checked })} /> Confirmar antes de pegar varias líneas
        </label>
        </div>
        {update && (
          <>
            <h3>Actualizaciones</h3>
            <UpdateSettings st={update} auto={s.autoUpdate} onAuto={(autoUpdate) => onChange({ autoUpdate })} onOpen={() => onUpdateOpen?.()} />
          </>
        )}
      </div>
    </aside>
  );
}
