import { useEffect, useState } from "react";

import { openTableDictionary, openTableInformation } from "../../utils/ipc";
import type { DictionaryNavigation, Table } from "../../utils/ipc";
import { formatTimestamp } from "../../utils/format";
import { DataTable, IdChip, Panel, StatusPill } from "../ui";
import type { DataTableColumn } from "../ui";

interface Props {
  tableId: string;
}

// Item 3: file names only, never a local filesystem path.
function fileNameOf(path: string): string {
  return path.split(/[/\\]/).pop() ?? path;
}

function dictionaryLabel(nav: DictionaryNavigation | null): string {
  if (nav === null) return "…";
  if (nav === "NoDictionaryReferenced") return "No dictionary referenced";
  return `Referenced (${nav.ServiceNotYetAvailable.data_dictionary_id}) — Data Dictionary Service not yet available`;
}

interface ColumnRow {
  name: string;
  data_type: string;
}

const COLUMN_COLUMNS: DataTableColumn<ColumnRow>[] = [
  { key: "name", header: "Column", render: (c) => c.name },
  { key: "type", header: "Type", render: (c) => c.data_type },
];

// "Open Table Information" (Part A: not "Properties"/"Open Table
// Metadata") — full read-only detail across the canonical nested
// structure. Every field below is read directly off the Table object
// exactly as the backend nests it (Part C) — there is no flattened
// re-derivation here. The interactive `table.open_dictionary` action
// itself lives in the Toolbar (one button per command, per Part B); this
// section only reflects the reference's presence/absence.
export function TableInformationInspector({ tableId }: Props) {
  const [table, setTable] = useState<Table | null>(null);
  const [dictionary, setDictionary] = useState<DictionaryNavigation | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTable(null);
    setDictionary(null);
    Promise.all([openTableInformation(tableId), openTableDictionary(tableId)]).then(([t, d]) => {
      if (cancelled) return;
      setTable(t);
      setDictionary(d);
    });
    return () => {
      cancelled = true;
    };
  }, [tableId]);

  if (!table) {
    return (
      <aside aria-label="Table Information Inspector">
        <p className="ui-loading">Loading…</p>
      </aside>
    );
  }

  return (
    <aside aria-label="Table Information Inspector">
      <h2>Open Table Information</h2>

      <Panel title="Identity">
        <dl>
          <dt>table_id</dt>
          <dd>
            <IdChip value={table.id} />
          </dd>
          <dt>table_name</dt>
          <dd>{table.descriptive_metadata.table_name}</dd>
        </dl>
      </Panel>

      <Panel title="State">
        <dl>
          <dt>table_state</dt>
          <dd>
            <StatusPill state={table.admin_state.table_state} />
          </dd>
        </dl>
      </Panel>

      <Panel title="Creation Source">
        <dl>
          <dt>creation_source_type</dt>
          <dd>{table.creation_source.creation_source_type}</dd>
          <dt>source_project_id</dt>
          <dd>{table.creation_source.source_project_id ?? "—"}</dd>
          <dt>source_dataset_id</dt>
          <dd>{table.creation_source.source_dataset_id ?? "—"}</dd>
        </dl>
      </Panel>

      <Panel title="Source Provenance">
        <dl>
          <dt>source_label</dt>
          <dd>{fileNameOf(table.source_provenance.source_label)}</dd>
          <dt>source_type</dt>
          <dd>{table.source_provenance.source_type}</dd>
        </dl>
      </Panel>

      <Panel title="Data Reference">
        <dl>
          <dt>content_ref</dt>
          <dd className="mono">{table.table_data_ref.content_ref}</dd>
          <dt>data_fingerprint</dt>
          <dd>
            <IdChip value={table.table_data_ref.data_fingerprint} />
          </dd>
          <dt>row_count</dt>
          <dd className="mono">{table.table_data_ref.row_count}</dd>
        </dl>
      </Panel>

      <Panel title="Schema Reference">
        <dl>
          <dt>schema_fingerprint</dt>
          <dd>
            <IdChip value={table.schema_ref.schema_fingerprint} />
          </dd>
          <dt>columns</dt>
          <dd>
            <DataTable ariaLabel="Schema columns" columns={COLUMN_COLUMNS} rows={table.schema_ref.schema.columns} rowKey={(c) => c.name} compact />
          </dd>
        </dl>
      </Panel>

      <Panel title="Data Dictionary Reference">
        <p>{dictionaryLabel(dictionary)}</p>
      </Panel>

      <Panel title="Table Event Log Reference">
        <dl>
          <dt>table_event_log_id</dt>
          <dd>{table.admin_state.table_event_log_id ? <IdChip value={table.admin_state.table_event_log_id} /> : "—"}</dd>
        </dl>
      </Panel>

      <Panel title="Report References">
        <p>See the Reports tab below.</p>
      </Panel>

      <Panel title="Version Information">
        <dl>
          <dt>version_family_id</dt>
          <dd>
            <IdChip value={table.version_info.version_family_id} />
          </dd>
        </dl>
      </Panel>

      <Panel title="Administrative State">
        <dl>
          <dt>archived_at</dt>
          <dd>{table.admin_state.archived_at !== null ? formatTimestamp(table.admin_state.archived_at) : "—"}</dd>
          <dt>created_at</dt>
          <dd>{formatTimestamp(table.created_at)}</dd>
          <dt>created_by</dt>
          <dd>{table.created_by}</dd>
        </dl>
      </Panel>
    </aside>
  );
}
