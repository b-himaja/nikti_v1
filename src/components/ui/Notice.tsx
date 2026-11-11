import type { ReactNode } from "react";

import "./ui.css";

type NoticeKind = "info" | "warning" | "error";

interface Props {
  kind?: NoticeKind;
  children: ReactNode;
  ariaLabel?: string;
}

/** A single reusable banner for every "something to tell the user"
 * moment app-wide (import notices, validation failures, honest "not yet
 * available" messages) — §6.3's thin-accent-only color rule applied via
 * a left border, never a full color wash. */
export function Notice({ kind = "info", children, ariaLabel }: Props) {
  const role = kind === "error" ? "alert" : "status";
  return (
    <div role={role} aria-label={ariaLabel} className={`ui-notice ui-notice--${kind}`}>
      {children}
    </div>
  );
}
