import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import "./rowmenu.css";

export type RowAction = { label: string; onClick: () => void; danger?: boolean };

/** ⋮ button: a floating strip slides open over the same row without moving the table. */
export function RowMenu({ actions }: { actions: RowAction[] }) {
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const [closing, setClosing] = useState(false);
  const close = () => { setClosing(true); setTimeout(() => { setAt(null); setClosing(false); }, 180); };
  useEffect(() => {
    if (!at) return;
    const away = (e: Event) => { if (!(e.target as Element).closest?.(".strip")) close(); };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", away);
    document.addEventListener("scroll", close, true);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("scroll", close, true); document.removeEventListener("keydown", esc); };
  }, [at]);

  return (
    <>
      <button type="button" className="dots" aria-label="Actions" aria-expanded={!!at} onClick={(e) => {
        const row = (e.currentTarget.closest("tr") ?? e.currentTarget).getBoundingClientRect();
        const b = e.currentTarget.getBoundingClientRect();
        setAt({ top: row.top + row.height / 2, right: window.innerWidth - b.left + 4 });
      }}>⋮</button>
      {at && createPortal(
        <div className={closing ? "strip out" : "strip"} style={{ top: at.top, right: at.right }} role="menu">
          {actions.map((a) => <button key={a.label} role="menuitem" className={a.danger ? "danger" : ""} onClick={() => { close(); a.onClick(); }}>{a.label}</button>)}
        </div>, document.body)}
    </>
  );
}
