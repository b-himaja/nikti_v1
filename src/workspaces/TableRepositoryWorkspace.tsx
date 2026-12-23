import { useCallback, useEffect, useState } from "react";

import { EventLogReportsPanel } from "../components/table-workspace/EventLogReportsPanel";
import { ReadOnlyTableView } from "../components/table-workspace/ReadOnlyTableView";
import { TableInformationInspector } from "../components/table-workspace/TableInformationInspector";
import { TableNavigator } from "../components/table-workspace/TableNavigator";
import { TableSummary } from "../components/table-workspace/TableSummary";
import { Toolbar } from "../components/table-workspace/Toolbar";
import { Button, EmptyState, Toolbar as ActionsToolbar } from "../components/ui";
import { useUiStore } from "../store/uiStore";
import { refreshTableRepository, tableAllowedActions } from "../utils/ipc";
import type { AllowedActions, Table } from "../utils/ipc";

// INV-008: this workspace routes to Validation/Analysis/Project/Data
// Dictionary — it never authors or executes any of them itself. Every
// interaction here dispatches one of the 19 canonical `table.*` commands
// (or the read-only `table_allowed_actions` query) via utils/ipc.ts;
// no component decides whether an action is allowed on its own.
export function TableRepositoryWorkspace() {
  const navigateToAnalysisRulesetManager = useUiStore((s) => s.navigateToAnalysisRulesetManager);
  const [tables, setTables] = useState<Table[]>([]);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [allowed, setAllowed] = useState<AllowedActions | null>(null);
  // QA Round 1, F4: the real view `table.open_readonly` opens — cleared
  // on every selection change so switching Tables never leaves a stale
  // read-only view of the previous one on screen.
  const [openReadonlyTable, setOpenReadonlyTable] = useState<Table | null>(null);

  function handleSelect(tableId: string) {
    setOpenReadonlyTable(null);
    setSelectedTableId(tableId);
  }

  const reload = useCallback(async () => {
    const result = await refreshTableRepository();
    setTables(result);
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    if (!selectedTableId) {
      setAllowed(null);
      return;
    }
    let cancelled = false;
    tableAllowedActions(selectedTableId).then((a) => {
      if (!cancelled) setAllowed(a);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedTableId]);

  async function handleAfterAction() {
    await reload();
    if (selectedTableId) {
      const a = await tableAllowedActions(selectedTableId);
      setAllowed(a);
    }
  }

  // Stage 6 item 1: the true first-run state — no Table has ever been
  // imported. A calm, single-sentence EmptyState with one primary
  // action replaces the whole row of (previously always-rendered, mostly
  // disabled) Toolbar buttons and the Table Navigator's own browsing UI
  // (search/views/columns), none of which has anything to act on yet.
  // table.import itself still works exactly as it always has — this
  // reuses the same Toolbar component (and its real pickImportPath/
  // isCsvPath/import_table logic) rather than a second import button
  // with its own, separately-maintained behavior.
  if (tables.length === 0) {
    return (
      <div>
        <h1>Tables</h1>
        <EmptyState
          title="No Tables yet"
          description="Nikti turns a raw CSV file into trusted, evidence-backed data — every import, validation, and transformation is tracked and reproducible."
          action={<Toolbar tableId={null} selectedTableName={null} allowed={null} onAfterAction={handleAfterAction} onOpenReadonly={setOpenReadonlyTable} />}
        />
      </div>
    );
  }

  return (
    <div>
      <h1>Tables</h1>
      {/* Stage 5 item 2: moved out of its own floating top-of-page
         button into this workspace's own actions row, next to the
         canonical Table Repository Toolbar — the only real entry point
         ANALYSIS_DESIGN_SPEC.md §3.4/INV-009's amendment still name for
         Analysis Ruleset authoring (deliberately never Project/Dataset
         context), kept, not removed, just restyled as a navigation
         entry rather than a stray button. */}
      <ActionsToolbar ariaLabel="Table Repository actions">
        <Button variant="secondary" onClick={navigateToAnalysisRulesetManager}>
          Open Analysis Ruleset Manager
        </Button>
      </ActionsToolbar>
      <Toolbar
        tableId={selectedTableId}
        selectedTableName={tables.find((t) => t.id === selectedTableId)?.descriptive_metadata.table_name ?? null}
        allowed={allowed}
        onAfterAction={handleAfterAction}
        onOpenReadonly={setOpenReadonlyTable}
      />
      {/* QA Round 1, F4: rendered immediately after the Toolbar, above
         the Navigator/Summary/Inspector row — a view the user "lands
         in" has to actually be on screen without scrolling, not merely
         present somewhere below the fold. */}
      {openReadonlyTable && <ReadOnlyTableView table={openReadonlyTable} onClose={() => setOpenReadonlyTable(null)} />}
      <div className="ui-columns">
        {/* QA Round 1, F5: Event Log/Reports moved directly under the
           Table Navigator in the same narrow column, instead of
           full-width below the whole row — no large dead area beside
           it, and both are visible together without scrolling. Content
           and behavior of Event Log/Reports is unchanged. */}
        <div className="table-navigator-column">
          <TableNavigator tables={tables} selectedTableId={selectedTableId} onSelect={handleSelect} onTablesChanged={setTables} />
          {selectedTableId && <EventLogReportsPanel tableId={selectedTableId} />}
        </div>
        {selectedTableId && (
          <>
            <TableSummary tableId={selectedTableId} />
            <TableInformationInspector tableId={selectedTableId} />
          </>
        )}
      </div>
    </div>
  );
}
