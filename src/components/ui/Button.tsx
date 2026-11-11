import type { ButtonHTMLAttributes, ReactNode } from "react";

import "./ui.css";

export type ButtonVariant = "primary" | "secondary" | "quiet";

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  variant?: ButtonVariant;
  compact?: boolean;
  children: ReactNode;
  /** Shown as the button's `title` tooltip whenever it's disabled — item
   * 3's "disabled actions show a tooltip with the reason". Ignored while
   * the button is enabled, so an enabled action never carries a stale
   * "why can't I click this" tooltip. */
  disabledReason?: string;
  testId?: string;
}

export function Button({ variant = "secondary", compact, children, disabled, disabledReason, testId, className, ...rest }: Props) {
  const classes = ["ui-button", `ui-button--${variant}`, compact ? "ui-button--compact" : "", className ?? ""].filter(Boolean).join(" ");
  return (
    <button type="button" className={classes} disabled={disabled} title={disabled ? disabledReason : undefined} data-testid={testId} {...rest}>
      {children}
    </button>
  );
}
