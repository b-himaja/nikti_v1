// Stage 5 item 4: every `created_at`/`recorded_at`/`archived_at` field is
// a raw epoch-millis number from the backend (Table/TableEventLog/Report
// etc. all use this convention) — rendering it verbatim is exactly the
// "looks like a debug harness" problem this stage exists to fix. This is
// a display-only reformatting of a value already being shown, never a
// new field or a change to what the backend returns.
export function formatTimestamp(epochMs: number): string {
  return new Date(epochMs).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

// Stage 6 item 2: a handful of real backend values are their own
// snake_case identifiers (`generated_by_engine`'s "report_engine",
// "inspection_engine", ...) — display-only reformatting of a value
// already being shown, same reasoning as `formatTimestamp` above,
// never a change to what the backend returns.
export function humanizeSnakeCase(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .split("_")
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}
