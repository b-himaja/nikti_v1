import { useState } from "react";

import "./ui.css";

interface Props {
  value: string;
  /** How many leading characters to show before truncating with "…" —
   * the full value is always in the title tooltip and copied verbatim,
   * never truncated in the copy itself. */
  length?: number;
  label?: string;
}

/** Item 6's "execution metadata block (IDs in monospace, shortened with
 * copy)". Used for report/execution/recipe-version ids and content
 * fingerprints wherever they appear — one component, not a repeated
 * `slice(0, 8)` scattered across screens. */
export function IdChip({ value, length = 8, label }: Props) {
  const [copied, setCopied] = useState(false);
  const shortened = value.length > length ? `${value.slice(0, length)}…` : value;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard access can be unavailable (permissions, non-secure
      // context in some embeds) — never let a copy failure surface as
      // an unhandled rejection or a crash; the id is still visible and
      // selectable by hand either way.
    }
  }

  return (
    <span className="mono" title={value}>
      {label ? `${label}: ` : ""}
      {shortened}{" "}
      <button type="button" className="ui-button ui-button--quiet ui-button--compact" aria-label={`Copy ${label ?? "id"} ${value}`} onClick={handleCopy}>
        {copied ? "Copied" : "Copy"}
      </button>
    </span>
  );
}
