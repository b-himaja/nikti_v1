import type { ReactNode } from "react";

import "./ui.css";

interface Props {
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}

/** Wraps one labeled control. The control itself (passed as `children`)
 * still carries its own `aria-label`/`data-testid` — this wrapper adds
 * the visible label and hint/error text around it; it does not replace
 * the control's own accessible name. Apply the exported `fieldControlClass`
 * to a native `<input>`/`<select>`/`<textarea>` to match this field's
 * visual rules (height, padding, border). */
export function FormField({ label, hint, error, children }: Props) {
  return (
    <div className="ui-field">
      <span className="ui-field__label">{label}</span>
      {children}
      {hint && !error && <span className="ui-field__hint">{hint}</span>}
      {error && (
        <span className="ui-field__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export const fieldControlClass = "ui-field__control";
