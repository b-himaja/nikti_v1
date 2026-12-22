import type { ReactNode } from "react";

import "./ui.css";

export interface DataTableColumn<Row> {
  key: string;
  header: string;
  /** Right-aligned, tabular-numeral monospace — §6.10's numeric-alignment
   * rule. */
  numeric?: boolean;
  render: (row: Row, index: number) => ReactNode;
}

interface Props<Row> {
  ariaLabel: string;
  columns: DataTableColumn<Row>[];
  rows: Row[];
  /** Index is supplied for rows with no natural unique key of their own
   * (e.g. a Diagnostic list) — prefer a real field when one exists. */
  rowKey: (row: Row, index: number) => string;
  compact?: boolean;
  emptyMessage?: string;
  /** QA Round 1, F3: no prior version of this component had any
   * selected-row hook at all — a caller's own `aria-current` on a
   * button INSIDE a cell (e.g. the Table Navigator's row button) is
   * invisible to sighted users, since no CSS targets it and it isn't on
   * the row. Marks the row itself, both semantically (aria-current) and
   * visually (shape/weight, not color alone — see ui.css). */
  isRowSelected?: (row: Row, index: number) => boolean;
}

/** §6.10's table rules generalized into one reusable component: header
 * background, 32px/28px row heights, 8px/4px cell padding, numeric
 * right-alignment, "—" for missing values (via `render`'s own choice —
 * this component doesn't invent a missing-value convention, each caller
 * passes it explicitly since only the caller knows what "missing" means
 * for that column). */
export function DataTable<Row>({ ariaLabel, columns, rows, rowKey, compact, emptyMessage, isRowSelected }: Props<Row>) {
  return (
    <div className="ui-table-wrap">
      <table aria-label={ariaLabel} className={`ui-table${compact ? " ui-table--compact" : ""}`}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={c.numeric ? "ui-table__numeric" : undefined} scope="col">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={rowKey(row, index)} {...(isRowSelected ? { "aria-current": isRowSelected(row, index) } : {})} className={isRowSelected?.(row, index) ? "ui-table__row--selected" : undefined}>
              {columns.map((c) => (
                <td key={c.key} className={c.numeric ? "ui-table__numeric" : undefined}>
                  {c.render(row, index)}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td className="ui-table__empty-cell" colSpan={columns.length}>
                {emptyMessage ?? "No rows."}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
