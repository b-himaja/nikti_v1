import { useRef, useState } from "react";

// QA Round 2, R1: none of the app's mutating actions disabled their own
// trigger while the call was in flight — a real rapid double-click (not
// merely a WebDriver quirk) fires the same backend command twice before
// the first call's response, and with it the first re-render, ever lands.
// Confirmed directly against the backend: a single, properly-spaced click
// on `table.create_project_from_table` always produces exactly one
// Project; a deliberate rapid double real click produces exactly two.
//
// `busyRef` (not just the `busy` state) is what actually closes the race:
// React state updates aren't guaranteed to have committed before a second,
// near-simultaneous click handler runs, but the ref is read and written
// synchronously, so the second call is rejected before it ever calls `fn`.
// `busy` itself only drives the UI's `disabled` attribute.
export function usePendingGuard() {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  async function guard<T>(fn: () => Promise<T>): Promise<T | null> {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    try {
      return await fn();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return { busy, guard };
}
