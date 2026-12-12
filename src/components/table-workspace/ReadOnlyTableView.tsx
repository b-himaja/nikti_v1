import type { Table } from "../../utils/ipc";
import { formatTimestamp } from "../../utils/format";
import { Button, DataTable, IdChip, Panel, StatusPill } from "../ui";
import type { DataTableColumn } from "../ui";

interface Props {
  table: Table;
  onClose: () => void;
}

interface ColumnRow {
  name: string;
  data_type: string;
}

const COLUMN_COLUMNS: DataTableColumn<ColumnRow>[] = [
  { key: "name", header: "Column", render: (c) => c.name },
  { key: "type", header: "Type", render: (c) => c.data_type },
];

// QA Round 1, F4: `table.open_readonly` used to be pure theater — a
// success Toast with no view behind it, since the panels already shown
// for a selected Table (`TableSummary`/`TableInformationInspector`)
// render the same whether or not this button was ever clicked.
// TABLE_REPOSITORY_DESIGN_SPEC.md §3.10 ("Open Table means display
// Table data read-only") describes row-level cell content, which no
// command in this codebase returns for a Table — building one is new
// domain logic outside this fix's scope (the same honestly-documented
// gap `DatasetWorkspace.tsx` already names for Datasets). This is the
// achievable, honest reading: a real, distinctly-triggered view of the
// same real Table record the command already returns, clearly marked
// read-only, with no edit affordance anywhere (INV-021) and no write of
// any kind (INV-002/INV-018/INV-019 — Open never mutates a Table or a
// log).
export function ReadOnlyTableView({ table, onClose }: Props) {
  return (
    <section aria-label="Table (Read-Only)">
      <Panel title={`${table.descriptive_metadata.table_name} (Read-Only)`}>
        <dl>
          <dt>ID</dt>
          <dd>
            <IdChip value={table.id} />
          </dd>
          <dt>State</dt>
          <dd>
            <StatusPill state={table.admin_state.table_state} />
          </dd>
          <dt>Row count</dt>
          <dd className="mono">{table.table_data_ref.row_count}</dd>
          <dt>Content fingerprint</dt>
          <dd>
            <IdChip value={table.table_data_ref.data_fingerprint} />
          </dd>
          <dt>Created at</dt>
          <dd>{formatTimestamp(table.created_at)}</dd>
        </dl>
        <DataTable ariaLabel="Columns" columns={COLUMN_COLUMNS} rows={table.schema_ref.schema.columns} rowKey={(c) => c.name} compact />
        <Button variant="quiet" onClick={onClose}>
          Close
        </Button>
      </Panel>
    </section>
  );
}
