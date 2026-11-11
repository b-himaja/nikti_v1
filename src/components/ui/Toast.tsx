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

const TOAST_LIFETIME_MS = 4000;

/** Stage 5 item 3: "Command results become Toasts and updated views,
 * never raw JSON." One provider, mounted once at the app root — every
 * screen calls `useToast().show(...)` instead of keeping its own
 * `message` state and rendering a debug line like
 * `ruleset.save_draft: []`. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const show = useCallback((message: string, kind: ToastKind = "info") => {
    const id = nextId.current++;
    setToasts((prev) => [...prev, { id, message, kind }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, TOAST_LIFETIME_MS);
  }, []);

  return (
    <ToastContext.Provider value={{ show }}>
      {children}
      <div aria-live="polite" aria-label="Notifications" className="ui-toast-region">
        {toasts.map((t) => (
          <div key={t.id} role={t.kind === "error" ? "alert" : "status"} className={`ui-toast${t.kind === "error" ? " ui-toast--error" : ""}`}>
            {t.message}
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
