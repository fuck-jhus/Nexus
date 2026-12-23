import { useEffect, useState } from "react";

/**
 * Swaps the system's grey `title` tooltips for Nexus's own. Any element with a
 * title keeps working as before: on hover the title moves to data-tip (so
 * Windows doesn't show its own) and a styled bubble appears after a short pause.
 */
export function Tooltips() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  useEffect(() => {
    let timer = 0;
    let current: HTMLElement | null = null;
    // Put the title back once the pointer leaves, so the page stays as it was written.
    const hide = () => {
      clearTimeout(timer);
      if (current?.dataset.tip && !current.hasAttribute("title")) current.setAttribute("title", current.dataset.tip);
      current = null;
      setTip(null);
    };
    const over = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest?.<HTMLElement>("[title], [data-tip]");
      if (el === current) return;
      hide();
      if (!el) return;
      if (el.hasAttribute("title")) {
        const t = el.getAttribute("title") || "";
        el.removeAttribute("title");
        if (t) el.dataset.tip = t;
      }
      current = el;
      const text = el.dataset.tip;
      if (!text) return;
      timer = window.setTimeout(() => {
        if (current !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const below = r.top < 44;
        setTip({ text, x: Math.min(Math.max(r.left + r.width / 2, 90), innerWidth - 90), y: below ? r.bottom + 7 : r.top - 7, below });
      }, 450);
    };
    document.addEventListener("mouseover", over);
    // Clicking or scrolling only hides the bubble; the title comes back when the pointer leaves.
    const quiet = () => {
      clearTimeout(timer);
      setTip(null);
    };
    document.addEventListener("mousedown", quiet, true);
    document.addEventListener("scroll", quiet, true);
    window.addEventListener("blur", hide);
    return () => {
      document.removeEventListener("mouseover", over);
      document.removeEventListener("mousedown", quiet, true);
      document.removeEventListener("scroll", quiet, true);
      window.removeEventListener("blur", hide);
    };
  }, []);
  if (!tip) return null;
  return (
    <div className="tip-anchor" style={{ left: tip.x, top: tip.y, transform: `translate(-50%, ${tip.below ? "0" : "-100%"})` }}>
      <div className={`tip ${tip.below ? "below" : ""}`} role="tooltip">
        {tip.text}
      </div>
    </div>
  );
}
