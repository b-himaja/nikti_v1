import { useEffect, useState } from "react";

import { openTableInformation } from "../../utils/ipc";
import type { Table } from "../../utils/ipc";
import { formatTimestamp } from "../../utils/format";
import { IdChip, Panel, StatusPill } from "../ui";

interface Props {
  tableId: string;
}

// Item 3: file names only, never a local filesystem path — the real
// `source_label` is the raw import URI/path (see
// `commands.rs::run_import_pipeline`'s `SourceProvenance`), which this
// view must never show verbatim.
function fileNameOf(path: string): string {
  return path.split(/[/\\]/).pop() ?? path;
}

// Compact, read-only, calling table.open_information for the currently
// selected table_id — nothing here decides anything; it only displays
// what the command returns.
export function TableSummary({ tableId }: Props) {
  const [table, setTable] = useState<Table | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTable(null);
    openTableInformation(tableId).then((t) => {
      if (!cancelled) setTable(t);
    });
    return () => {
      cancelled = true;
    };
  }, [tableId]);

  if (!table) {
    return (
      <section aria-label="Selected Table Summary">
        <p className="ui-loading">Loading…</p>
      </section>
    );
  }

  return (
    <section aria-label="Selected Table Summary">
      <Panel title={table.descriptive_metadata.table_name}>
        <dl>
          <dt>ID</dt>
          <dd>
            <IdChip value={table.id} />
          </dd>
          <dt>State</dt>
          <dd>
            <StatusPill state={table.admin_state.table_state} />
          </dd>
          <dt>Source type</dt>
          <dd>{table.source_provenance.source_type}</dd>
          <dt>Source file</dt>
          <dd>{fileNameOf(table.source_provenance.source_label)}</dd>
          <dt>Row count</dt>
          <dd className="mono">{table.table_data_ref.row_count}</dd>
          <dt>Column count</dt>
          <dd className="mono">{table.schema_ref.schema.columns.length}</dd>
          <dt>Created at</dt>
          <dd>{formatTimestamp(table.created_at)}</dd>
          <dt>Created by</dt>
          <dd>{table.created_by}</dd>
        </dl>
      </Panel>
    </section>
  );
}
