import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({ title, onClose, children, width = 440 }: { title: string; onClose(): void; children: ReactNode; width?: number }) {
  const self = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Only the top-most dialog closes on Esc (a confirmation can sit over another dialog).
    const k = (e: KeyboardEvent) => {
      const all = document.querySelectorAll(".backdrop");
      if (e.key === "Escape" && all[all.length - 1] === self.current) onClose();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div ref={self} className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={{ width }} role="dialog" aria-label={title}>
        <header>
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}
