import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

/** Explorer-style selection: click, Ctrl+click toggles, Shift+click selects a range. */
export function useSelection(keys: string[]) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  // Forget entries that left the folder (after a refresh or a change of folder).
  useEffect(() => {
    setSel((s) => {
      const next = new Set([...s].filter((k) => keys.includes(k)));
      return next.size === s.size ? s : next;
    });
  }, [keys.join("\n")]);

  function click(e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }, key: string) {
    if (e.shiftKey && anchor.current && keys.includes(anchor.current)) {
      const [a, b] = [keys.indexOf(anchor.current), keys.indexOf(key)].sort((x, y) => x - y);
      const range = keys.slice(a, b + 1);
      setSel(e.ctrlKey || e.metaKey ? (s) => new Set([...s, ...range]) : new Set(range));
      return;
    }
    anchor.current = key;
    if (e.ctrlKey || e.metaKey)
      setSel((s) => {
        const n = new Set(s);
        n.has(key) ? n.delete(key) : n.add(key);
        return n;
      });
    else setSel(new Set([key]));
  }
  /** What a drag should carry: the whole selection when the dragged row is part of it. */
  function dragged(key: string) {
    if (sel.has(key)) return keys.filter((k) => sel.has(k));
    setSel(new Set([key]));
    anchor.current = key;
    return [key];
  }
  return { sel, setSel, click, dragged, clear: () => setSel(new Set()), all: () => setSel(new Set(keys)) };
}

/**
 * Rubber-band selection: press on the list (not on a file name or a button) and drag
 * to draw a box; rows it touches become selected. Rows need `data-key`.
 */
export function useMarquee(onSelect: (keys: string[], add: boolean) => void) {
  const list = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  function onMouseDown(e: React.MouseEvent) {
    const t = e.target as HTMLElement;
    if (e.button !== 0 || t.closest("button, .fname-drag, .head, input")) return;
    const el = list.current;
    if (!el) return;
    const add = e.ctrlKey || e.metaKey;
    const origin = el.getBoundingClientRect();
    const sx = e.clientX - origin.left + el.scrollLeft;
    const sy = e.clientY - origin.top + el.scrollTop;
    let moved = false;
    const move = (m: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const x = m.clientX - r.left + el.scrollLeft;
      const y = m.clientY - r.top + el.scrollTop;
      if (!moved && Math.abs(x - sx) + Math.abs(y - sy) < 5) return;
      moved = true;
      // Scroll while dragging past the edges.
      if (m.clientY > r.bottom - 20) el.scrollTop += 12;
      else if (m.clientY < r.top + 36) el.scrollTop -= 12;
      const b = { x: Math.min(sx, x), y: Math.min(sy, y), w: Math.abs(x - sx), h: Math.abs(y - sy) };
      setBox(b);
      const top = r.top - el.scrollTop;
      const keys: string[] = [];
      el.querySelectorAll<HTMLElement>("[data-key]").forEach((row) => {
        const rr = row.getBoundingClientRect();
        const ry = rr.top - top;
        if (ry + rr.height > b.y && ry < b.y + b.h) keys.push(row.dataset.key!);
      });
      onSelect(keys, add);
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      setBox(null);
      if (!moved && !t.closest("[data-key]")) onSelect([], add);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  }

  const marquee = box ? <div className="marquee" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} /> : null;
  return { list, onMouseDown, marquee };
}

/** The folder path as a field you can type into: Enter goes there, Esc puts it back. */
export function PathBar({ value, onGo, label, placeholder }: { value: string; onGo(path: string): void; label: string; placeholder?: string }) {
  const [text, setText] = useState(value);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    if (!editing) setText(value);
  }, [value, editing]);
  return (
    <input
      className="path-bar"
      value={editing ? text : value}
      placeholder={placeholder}
      aria-label={label}
      title={value}
      spellCheck={false}
      onFocus={(e) => {
        setEditing(true);
        setText(value);
        requestAnimationFrame(() => e.target.select());
      }}
      onBlur={() => setEditing(false)}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const p = text.trim();
          if (p && p !== value) onGo(p);
          (e.target as HTMLInputElement).blur();
        } else if (e.key === "Escape") {
          e.stopPropagation();
          setText(value);
          (e.target as HTMLInputElement).blur();
        }
      }}
    />
  );
}

export interface MenuItem {
  label?: string;
  icon?: React.ReactNode;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  onClick?(): void;
}

/** Right-click menu: closes on click outside, Esc, scroll or after choosing. `{}` draws a separator. */
export function ContextMenu({ x, y, items, onClose }: { x: number; y: number; items: MenuItem[]; onClose(): void }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const r = box.current!.getBoundingClientRect();
    setPos({ left: Math.max(6, Math.min(x, innerWidth - r.width - 6)), top: Math.max(6, Math.min(y, innerHeight - r.height - 6)) });
    box.current!.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
  }, [x, y]);
  useEffect(() => {
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && onClose();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        const all = [...box.current!.querySelectorAll<HTMLElement>("button:not(:disabled)")];
        const i = all.indexOf(document.activeElement as HTMLElement);
        all[(i + (e.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]?.focus();
      }
    };
    document.addEventListener("mousedown", away, true);
    document.addEventListener("scroll", onClose, true);
    window.addEventListener("keydown", key, true);
    window.addEventListener("blur", onClose);
    return () => {
      document.removeEventListener("mousedown", away, true);
      document.removeEventListener("scroll", onClose, true);
      window.removeEventListener("keydown", key, true);
      window.removeEventListener("blur", onClose);
    };
  }, [onClose]);
  return createPortal(
    <div ref={box} className="context file-menu" role="menu" style={pos} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) =>
        it.label ? (
          <button
            key={i}
            role="menuitem"
            className={it.danger ? "danger" : ""}
            disabled={it.disabled}
            style={{ "--i": i } as React.CSSProperties}
            onClick={() => {
              onClose();
              it.onClick?.();
            }}
          >
            <span className="menu-icon">{it.icon}</span>
            <span className="grow">{it.label}</span>
            {it.hint && <kbd>{it.hint}</kbd>}
          </button>
        ) : (
          <hr key={i} />
        ),
      )}
    </div>,
    document.body,
  );
}

/**
 * Drop-zone highlight that cannot get stuck: dragover keeps it alive, and it switches
 * off by itself a moment after the pointer leaves (even out of the window) or the drag is cancelled.
 */
export function useDragFlag(): [boolean, () => void, () => void] {
  const [on, setOn] = useState(false);
  const timer = useRef(0);
  const clear = () => {
    clearTimeout(timer.current);
    setOn(false);
  };
  const arm = () => {
    setOn(true);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setOn(false), 250);
  };
  useEffect(() => {
    window.addEventListener("dragend", clear);
    window.addEventListener("drop", clear);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("dragend", clear);
      window.removeEventListener("drop", clear);
    };
  }, []);
  return [on, arm, clear];
}

/** Leaving for a child is not leaving the zone. */
export const leftZone = (e: React.DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null);

/** "2,4 MB/s · quedan 12 s" for a running transfer. */
export function rate(speed: number, left: number, size: (n: number) => string) {
  if (!speed || speed < 1) return "Calculando…";
  const s = Math.max(0, Math.round(left / speed));
  const eta = s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`;
  return `${size(speed)}/s · quedan ${eta}`;
}
