import { useRef } from "react";
import type { KeyboardEvent } from "react";

import "./ui.css";

export interface TabDef<T extends string> {
  id: T;
  label: string;
  testId?: string;
}

interface Props<T extends string> {
  ariaLabel: string;
  tabs: TabDef<T>[];
  active: T;
  onChange: (id: T) => void;
}

/** A generic tab strip — the same `role="tablist"`/`role="tab"` pattern
 * several screens already hand-wrote (Project Bottom Panel, Knowledge
 * Repository Browser); this is that pattern built once and reused, not
 * a new interaction. Panel content stays the caller's own responsibility
 * (each screen already conditionally renders its own tab body).
 *
 * QA Round 1, F2: affordance — a clear active state beyond color alone
 * (ui.css's `aria-selected` rule already adds weight/an accent border;
 * this adds hover/focus-visible/cursor so it reads as interactive
 * before it's ever clicked), roving tabindex (only the active tab is
 * in the normal Tab order — the WAI-ARIA Tabs pattern), and Left/Right
 * arrow keys to move between tabs, wrapping at either end, activating
 * the one moved to. */
export function Tabs<T extends string>({ ariaLabel, tabs, active, onChange }: Props<T>) {
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const delta = event.key === "ArrowRight" ? 1 : -1;
    const nextIndex = (index + delta + tabs.length) % tabs.length;
    const next = tabs[nextIndex];
    onChange(next.id);
    buttonRefs.current[next.id]?.focus();
  }

  return (
    <div role="tablist" aria-label={ariaLabel} className="ui-tablist">
      {tabs.map((t, index) => (
        <button
          key={t.id}
          ref={(el) => {
            buttonRefs.current[t.id] = el;
          }}
          type="button"
          role="tab"
          aria-selected={active === t.id}
          tabIndex={active === t.id ? 0 : -1}
          className="ui-tab"
          data-testid={t.testId}
          onClick={() => onChange(t.id)}
          onKeyDown={(e) => handleKeyDown(e, index)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
