import { createContext, useCallback, useContext, useRef, useState } from "react";
import type { ReactNode } from "react";

import "./ui.css";

type ToastKind = "info" | "error";
interface ToastItem {
  id: number;
  message: string;
  kind: ToastKind;
}

const ToastContext = createContext<{ show: (message: string, kind?: ToastKind) => void } | null>(null);

// Stage 5b item 3: errors get longer to read than a routine info toast.
const TOAST_LIFETIME_MS: Record<ToastKind, number> = { info: 3000, error: 6000 };
// At most this many rendered at once — older ones stay queued in state
// (so their own dismiss timers still run them out) but are simply not
// shown while a newer one is on screen.
const MAX_VISIBLE_TOASTS = 2;

/** Stage 5 item 3: "Command results become Toasts and updated views,
 * never raw JSON." One provider, mounted once at the app root — every
 * screen calls `useToast().show(...)` instead of keeping its own
 * `message` state and rendering a debug line like
 * `ruleset.save_draft: []`. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const show = useCallback(
    (message: string, kind: ToastKind = "info") => {
      const id = nextId.current++;
      setToasts((prev) => [...prev, { id, message, kind }]);
      setTimeout(() => dismiss(id), TOAST_LIFETIME_MS[kind]);
    },
    [dismiss],
  );

  // Newest first, capped to MAX_VISIBLE_TOASTS — older toasts already
  // queued are left in `toasts` (and still auto-dismiss on schedule),
  // just not rendered while a newer one takes the visible slots.
  const visible = toasts.slice(-MAX_VISIBLE_TOASTS).reverse();

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <div aria-live="polite" aria-label="Notifications" className="ui-toast-region">
        {visible.map((t) => (
          <div key={t.id} role={t.kind === "error" ? "alert" : "status"} className={`ui-toast${t.kind === "error" ? " ui-toast--error" : ""}`}>
            <span className="ui-toast__message">{t.message}</span>
            <button type="button" className="ui-toast__dismiss" aria-label="Dismiss notification" onClick={() => dismiss(t.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast() called outside <ToastProvider>");
  return ctx;
}
