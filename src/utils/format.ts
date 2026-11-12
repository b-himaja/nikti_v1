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
