import { useState } from "react";
import "./combo.css";

export type ComboOption = { id: string; name: string; note?: string };

/** Type to search: a dropdown panel with keyboard support (arrows, Enter, Esc). */
export function Combo({ label, value, options, onType, onPick, inputRef }: { label: string; value: string; options: ComboOption[]; onType: (v: string) => void; onPick: (o: ComboOption) => void; inputRef?: React.Ref<HTMLInputElement> }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const pick = (o: ComboOption) => { onPick(o); setOpen(false); };
  const key = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
    if (!open || !value.trim() || !options.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setAt((at + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length); }
    if (e.key === "Enter") { e.preventDefault(); const o = options[at]; if (o) pick(o); }
  };
  return (
    <label className="combo">{label}
      <input ref={inputRef} value={value} autoComplete="off" role="combobox" aria-expanded={open} onKeyDown={key}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onChange={(e) => { onType(e.target.value); setOpen(true); setAt(0); }} />
      {open && value.trim() !== "" && options.length > 0 && (
        <div className="drop" role="listbox">
          {options.map((o, i) => (
            <div key={o.id} role="option" aria-selected={i === at} onMouseDown={(e) => { e.preventDefault(); pick(o); }}>
              <span>{o.name}</span><small>{o.note}</small>
            </div>
          ))}
        </div>
      )}
    </label>
  );
}
