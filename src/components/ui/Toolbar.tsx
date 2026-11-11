import type { ReactNode } from "react";

import "./ui.css";

interface Props {
  ariaLabel: string;
  children: ReactNode;
}

export function Toolbar({ ariaLabel, children }: Props) {
  return (
    <div role="toolbar" aria-label={ariaLabel} className="ui-toolbar">
      {children}
    </div>
  );
}
