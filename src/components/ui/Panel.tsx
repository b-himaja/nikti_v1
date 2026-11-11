import type { ReactNode } from "react";

import "./ui.css";

interface Props {
  title?: string;
  ariaLabel?: string;
  selected?: boolean;
  children: ReactNode;
  as?: "section" | "div" | "article";
}

/** §6.9's Column Card surface rules (Soft White, 1px Pale Sand border, 4px
 * radius, no shadow) generalized into the one card/panel shape every
 * screen reuses — never a bespoke bordered `<div>` per component. */
export function Panel({ title, ariaLabel, selected, children, as: Tag = "section" }: Props) {
  return (
    <Tag aria-label={ariaLabel ?? title} className={`ui-panel${selected ? " ui-panel--selected" : ""}`}>
      {title && <h3 className="ui-panel__title">{title}</h3>}
      {children}
    </Tag>
  );
}
