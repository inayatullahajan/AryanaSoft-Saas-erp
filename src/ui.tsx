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
export function toast(text: string, kind: "ok" | "error" = "ok") {
  if (!text) return;
  document.querySelectorAll(".toast").forEach((t) => t.remove());
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.setAttribute("role", "status");
  el.textContent = `${kind === "ok" ? "✓" : "⚠"} ${text}`;
  document.body.appendChild(el);
  setTimeout(() => el.classList.add("out"), kind === "ok" ? 2000 : 4000);
  setTimeout(() => el.remove(), kind === "ok" ? 2400 : 4400);
}

/** Errors and warnings from every module appear in the same place, under the top bar. */
export const notify = (text: string) => toast(text, "error");
