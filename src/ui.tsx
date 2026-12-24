import type { ButtonHTMLAttributes } from "react";
import "./ui.css";

/** Use for every Save / Submit button: spinner, busy text and no double clicks. */
export function BusyButton({ busy, busyText = "Saving…", children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { busy: boolean; busyText?: string }) {
  return (
    <button {...rest} disabled={busy || disabled} aria-busy={busy}>
      {busy ? <><span className="spin" />{busyText}</> : children}
    </button>
  );
}

/** Short confirmation message at the bottom of the screen. */
export function toast(text: string) {
  const el = document.createElement("div");
  el.className = "toast";
  el.setAttribute("role", "status");
  el.textContent = `✓ ${text}`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 2500);
}
