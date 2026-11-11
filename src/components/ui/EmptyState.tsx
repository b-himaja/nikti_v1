import type { ReactNode } from "react";

import "./ui.css";

interface Props {
  title: string;
  /** Plain-language description of the next action the user can take —
   * item 9's own requirement ("tells the user the next action"), never
   * just "No data." */
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: Props) {
  return (
    <div className="ui-empty-state">
      <div className="ui-empty-state__title">{title}</div>
      <p>{description}</p>
      {action}
    </div>
  );
}
