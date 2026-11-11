import type { ReactNode } from "react";

import "./ui.css";

export interface DataTableColumn<Row> {
  key: string;
  header: string;
  /** Right-aligned, tabular-numeral monospace — §6.10's numeric-alignment
   * rule. */
  numeric?: boolean;
  render: (row: Row) => ReactNode;
}

interface Props<Row> {
  ariaLabel: string;
  columns: DataTableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  compact?: boolean;
  emptyMessage?: string;
}

/** §6.10's table rules generalized into one reusable component: header
 * background, 32px/28px row heights, 8px/4px cell padding, numeric
 * right-alignment, "—" for missing values (via `render`'s own choice —
 * this component doesn't invent a missing-value convention, each caller
 * passes it explicitly since only the caller knows what "missing" means
 * for that column). */
export function DataTable<Row>({ ariaLabel, columns, rows, rowKey, compact, emptyMessage }: Props<Row>) {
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
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map((c) => (
                <td key={c.key} className={c.numeric ? "ui-table__numeric" : undefined}>
                  {c.render(row)}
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
