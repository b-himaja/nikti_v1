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
 * (each screen already conditionally renders its own tab body). */
export function Tabs<T extends string>({ ariaLabel, tabs, active, onChange }: Props<T>) {
  return (
    <div role="tablist" aria-label={ariaLabel} className="ui-tablist">
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={active === t.id} className="ui-tab" data-testid={t.testId} onClick={() => onChange(t.id)}>
          {t.label}
        </button>
      ))}
    </div>
  );
}
