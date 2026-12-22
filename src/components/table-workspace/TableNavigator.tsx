import { useState, type FormEvent } from "react";

import { clearTableSearch, refreshTableRepository, searchTables } from "../../utils/ipc";
import type { Table } from "../../utils/ipc";
import { formatTimestamp } from "../../utils/format";
import { Button, DataTable, Panel, StatusPill, Tabs, fieldControlClass } from "../ui";
import type { DataTableColumn, TabDef } from "../ui";

type NavigatorView = "All Available Tables" | "Recent Tables" | "Archived Tables" | "Registered/Unavailable Tables" | "Search Results";

const VIEWS: TabDef<NavigatorView>[] = [
  { id: "All Available Tables", label: "All Available Tables", testId: "nav-view-all" },
  { id: "Recent Tables", label: "Recent Tables", testId: "nav-view-recent" },
  { id: "Archived Tables", label: "Archived Tables", testId: "nav-view-archived" },
  { id: "Registered/Unavailable Tables", label: "Registered/Unavailable Tables", testId: "nav-view-registered" },
  { id: "Search Results", label: "Search Results", testId: "nav-view-search-results" },
];

interface Props {
  tables: Table[];
  selectedTableId: string | null;
  onSelect: (tableId: string) => void;
  onTablesChanged: (tables: Table[]) => void;
}

// Part B: display-only bucketing over `table_state`, a field the backend
// already computed and returned — never a re-derivation of an allow/deny
// decision (that's `AllowedActions`, fetched separately per Part C and
// used only to gate Toolbar buttons, not to decide what's listed here).
function tablesForView(view: NavigatorView, tables: Table[], searchResults: Table[]): Table[] {
  switch (view) {
    case "All Available Tables":
      return tables.filter((t) => t.admin_state.table_state === "Available");
    case "Recent Tables":
      return [...tables].sort((a, b) => b.created_at - a.created_at).slice(0, 10);
    case "Archived Tables":
      return tables.filter((t) => t.admin_state.table_state === "Archived");
    case "Registered/Unavailable Tables":
      return tables.filter((t) => t.admin_state.table_state === "Registered" || t.admin_state.table_state === "Unavailable");
    case "Search Results":
      return searchResults;
  }
}

// Stage 5 item 3: plain-language labels (command names survive only as
// `data-testid`). Item 4: the Main Table List now shows
// TABLE_REPOSITORY_DESIGN_SPEC.md §3.8's minimum columns through the
// shared DataTable, instead of one flattened name string per row.
export function TableNavigator({ tables, selectedTableId, onSelect, onTablesChanged }: Props) {
  const [view, setView] = useState<NavigatorView>("All Available Tables");
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Table[]>([]);

  async function handleSearch(event: FormEvent) {
    event.preventDefault();
    const results = await searchTables(query);
    setSearchResults(results);
    setView("Search Results");
  }

  async function handleClearSearch() {
    setQuery("");
    setSearchResults([]);
    const results = await clearTableSearch();
    onTablesChanged(results);
    setView("All Available Tables");
  }

  async function handleRefresh() {
    const results = await refreshTableRepository();
    onTablesChanged(results);
  }

  const visible = tablesForView(view, tables, searchResults);

  const columns: DataTableColumn<Table>[] = [
    {
      key: "name",
      header: "Table",
      render: (t) => (
        <Button variant="quiet" aria-current={selectedTableId === t.id} onClick={() => onSelect(t.id)}>
          {t.descriptive_metadata.table_name}
        </Button>
      ),
    },
    { key: "state", header: "State", render: (t) => <StatusPill state={t.admin_state.table_state} /> },
    { key: "source", header: "Source", render: (t) => t.source_provenance.source_type },
    { key: "rows", header: "Rows", numeric: true, render: (t) => t.table_data_ref.row_count },
    { key: "columns", header: "Columns", numeric: true, render: (t) => t.schema_ref.schema.columns.length },
    { key: "created", header: "Created", render: (t) => formatTimestamp(t.created_at) },
  ];

  return (
    <nav aria-label="Table Navigator" className="table-navigator">
      {/* QA Round 2, R5(1): the outer <nav> already supplies "Table Navigator"
          as the landmark name; giving this Panel's own region the same
          aria-label produced two same-named landmarks in a row. The visible
          heading stays "Table Navigator" via `title` — only the accessible
          name of this inner region differs. */}
      <Panel title="Table Navigator" ariaLabel="Table Navigator contents">
        <form onSubmit={handleSearch}>
          <label htmlFor="table-search-input">Search tables</label>
          <input id="table-search-input" className={fieldControlClass} value={query} onChange={(event) => setQuery(event.target.value)} />
          <Button testId="table.search" type="submit">
            Search
          </Button>
          <Button testId="table.clear_search" variant="quiet" onClick={handleClearSearch}>
            Clear
          </Button>
        </form>
        <Button testId="table.refresh_repository" variant="quiet" onClick={handleRefresh}>
          Refresh
        </Button>
        <Tabs ariaLabel="Table Navigator views" tabs={VIEWS} active={view} onChange={setView} />
        <DataTable
          ariaLabel={`${view} list`}
          columns={columns}
          rows={visible}
          rowKey={(t) => t.id}
          emptyMessage="No Tables in this view."
          isRowSelected={(t) => t.id === selectedTableId}
        />
      </Panel>
    </nav>
  );
}
