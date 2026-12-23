import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronsUpDown } from "lucide-react";
import type { Host } from "../types";
import { Avatar } from "./Avatar";

export interface Option {
  value: string;
  label: string;
  hint?: string;
  icon?: ReactNode;
}

interface Place {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
}

/** Where the menu goes: under the anchor, or above it when there is no room below. */
function place(anchor: HTMLElement, rows: number): Place {
  const r = anchor.getBoundingClientRect();
  const want = Math.min(rows * 32 + 10, 320);
  const below = window.innerHeight - r.bottom - 12;
  const above = r.top - 12;
  const width = Math.max(r.width, 220);
  const left = Math.min(r.left, window.innerWidth - width - 8);
  if (below >= want || below >= above) return { left, width, top: r.bottom + 6, maxHeight: Math.min(want, below) };
  return { left, width, bottom: window.innerHeight - r.top + 6, maxHeight: Math.min(want, above) };
}

function Menu({
  anchor,
  options,
  value,
  active,
  setActive,
  onPick,
  onClose,
  label,
}: {
  anchor: HTMLElement;
  options: Option[];
  value: string;
  active: number;
  setActive(i: number): void;
  onPick(o: Option): void;
  onClose(): void;
  label?: string;
}) {
  const [pos, setPos] = useState(() => place(anchor, options.length));
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => setPos(place(anchor, options.length)), [anchor, options.length]);
  useEffect(() => {
    const away = (e: MouseEvent) => {
      if (!list.current?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose();
    };
    const move = () => setPos(place(anchor, options.length));
    document.addEventListener("mousedown", away, true);
    window.addEventListener("resize", move);
    document.addEventListener("scroll", move, true);
    return () => {
      document.removeEventListener("mousedown", away, true);
      window.removeEventListener("resize", move);
      document.removeEventListener("scroll", move, true);
    };
  }, [anchor, onClose, options.length]);
  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return createPortal(
    <div
      ref={list}
      className={`select-menu ${pos.bottom !== undefined ? "up" : ""}`}
      role="listbox"
      aria-label={label}
      style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
      onMouseDown={(e) => e.preventDefault()}
    >
      {options.map((o, i) => (
        <div
          key={o.value}
          data-i={i}
          role="option"
          aria-selected={o.value === value}
          className={`select-option ${i === active ? "active" : ""} ${o.value === value ? "on" : ""}`}
          style={{ "--i": Math.min(i, 12) } as React.CSSProperties}
          onMouseEnter={() => setActive(i)}
          onClick={() => onPick(o)}
        >
          {o.icon !== undefined && <span className="select-icon">{o.icon}</span>}
          <span className="select-label">{o.label}</span>
          {o.hint && <span className="select-hint">{o.hint}</span>}
          <Check size={14} className="select-check" />
        </div>
      ))}
      {!options.length && <div className="select-empty">Sin opciones</div>}
    </div>,
    document.body,
  );
}

/** Keyboard handling shared by Select and Combo. Returns true when the key was used. */
function useListKeys(options: Option[], open: boolean, setOpen: (v: boolean) => void, pick: (o: Option) => void) {
  const [active, setActive] = useState(0);
  const typed = useRef({ text: "", at: 0 });
  function onKey(e: React.KeyboardEvent, typeAhead: boolean) {
    const k = e.key;
    if (k === "Escape" && open) {
      e.stopPropagation();
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (k === "ArrowDown" || k === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      const n = options.length;
      if (n) setActive((active + (k === "ArrowDown" ? 1 : n - 1)) % n);
      return;
    }
    if ((k === "Home" || k === "End") && open) {
      e.preventDefault();
      setActive(k === "Home" ? 0 : options.length - 1);
      return;
    }
    if ((k === "Enter" || (k === " " && typeAhead)) && open) {
      e.preventDefault();
      if (options[active]) pick(options[active]);
      return;
    }
    if ((k === "Enter" || k === " ") && !open && typeAhead) {
      e.preventDefault();
      setOpen(true);
      return;
    }
    if (typeAhead && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : "") + k.toLowerCase(), at: now };
      const i = options.findIndex((o) => o.label.toLowerCase().startsWith(typed.current.text));
      if (i >= 0) {
        setActive(i);
        if (!open) pick(options[i]);
      }
    }
  }
  return { active, setActive, onKey };
}

/** A drop-in for <select>: same value/onChange idea, drawn by Nexus instead of Windows. */
export function Select({
  value,
  onChange,
  options,
  placeholder = "Elige…",
  className = "",
  disabled,
  ...aria
}: {
  value: string;
  onChange(v: string): void;
  options: Option[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const current = options.find((o) => o.value === value);
  const pick = (o: Option) => {
    setOpen(false);
    if (o.value !== value) onChange(o.value);
    btn.current?.focus();
  };
  const keys = useListKeys(options, open, setOpen, pick);
  useEffect(() => {
    if (open) keys.setActive(Math.max(0, options.findIndex((o) => o.value === value)));
  }, [open]);

  return (
    <>
      <button
        ref={btn}
        type="button"
        className={`select ${open ? "open" : ""} ${className}`}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={aria["aria-label"]}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        onKeyDown={(e) => keys.onKey(e, true)}
      >
        {current?.icon !== undefined && <span className="select-icon">{current?.icon}</span>}
        <span className={`select-value ${current ? "" : "muted"}`}>{current?.label ?? placeholder}</span>
        <ChevronsUpDown size={13} className="select-caret" />
      </button>
      {open && btn.current && (
        <Menu
          anchor={btn.current}
          options={options}
          value={value}
          active={keys.active}
          setActive={keys.setActive}
          onPick={pick}
          onClose={() => setOpen(false)}
          label={aria["aria-label"]}
        />
      )}
    </>
  );
}

/** A text field with Nexus's own suggestion list (replaces <datalist>). */
export function Combo({
  value,
  onChange,
  suggestions,
  placeholder,
  ...aria
}: {
  value: string;
  onChange(v: string): void;
  suggestions: string[];
  placeholder?: string;
  "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const q = value.trim().toLowerCase();
  const options = suggestions
    .filter((s) => s && s.toLowerCase() !== q && (!q || s.toLowerCase().includes(q)))
    .map((s) => ({ value: s, label: s }));
  const pick = (o: Option) => {
    onChange(o.value);
    setOpen(false);
  };
  const keys = useListKeys(options, open && options.length > 0, setOpen, pick);
  useEffect(() => keys.setActive(0), [q]);

  return (
    <>
      <input
        ref={input}
        value={value}
        placeholder={placeholder}
        aria-label={aria["aria-label"]}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => keys.onKey(e, false)}
      />
      {open && options.length > 0 && input.current && (
        <Menu anchor={input.current} options={options} value="" active={keys.active} setActive={keys.setActive} onPick={pick} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

/** Saved servers as options, each with its own avatar. */
export function hostOptions(hosts: Host[]): Option[] {
  return hosts.map((h) => ({ value: h.id, label: h.name, hint: `${h.username}@${h.host}`, icon: <Avatar host={h} size={18} /> }));
}
