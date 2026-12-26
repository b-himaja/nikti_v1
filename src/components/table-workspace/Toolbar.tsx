import { useEffect, useState } from "react";

import { open } from "@tauri-apps/plugin-dialog";

import {
  archiveTable,
  copyTableId,
  createProjectFromTable,
  e2eTestOnlyImportPath,
  listProjects,
  loadTableIntoProject,
  openTableReadonly,
  reimportTableAsNew,
  restoreTable,
  retryTableAvailabilityCheck,
  routeTableAnalysis,
  routeTableValidation,
} from "../../utils/ipc";
import { importTableWorkspace } from "../../utils/ipc";
import type { AllowedActions, Dataset, ProjectSummary, Table } from "../../utils/ipc";
import { useUiStore } from "../../store/uiStore";
import { Button, Toolbar as UiToolbar, fieldControlClass, useToast, usePendingGuard } from "../ui";

interface Props {
  tableId: string | null;
  // QA Round 3, N1/N2: only needed so the Validation/Analysis Ruleset
  // Manager can show which Table it was routed in from — no command
  // here reads or decides anything from it.
  selectedTableName: string | null;
  allowed: AllowedActions | null;
  onAfterAction: () => void;
  // QA Round 1, F4: `table.open_readonly` used to only ever show a
  // success Toast — nothing on screen distinguished "opened read-only"
  // from merely having the Table selected. This is the real view it now
  // opens, built from the same `Table` object the command already
  // returns.
  onOpenReadonly: (table: Table) => void;
}

function tableName(result: unknown): string | null {
  const t = result as Partial<Table> | null;
  return t?.descriptive_metadata?.table_name ?? null;
}

// Part B/Part C: every button here dispatches exactly one canonical
// command — none contains inline logic. Enable/disable state is read
// straight off `AllowedActions` (fetched from the backend, see
// TableRepositoryWorkspace) — this component makes no allow/deny
// decision of its own; it only reflects what the command layer already
// decided. `table.search`/`table.clear_search`/`table.refresh_repository`
// live in TableNavigator and `table.open_event_log`/`table.open_reports`
// live in EventLogReportsPanel (their tabs ARE the dispatch) — putting a
// second button here for the same three would be a second UI entry point
// for the same command, not new logic, but redundant, so they're omitted
// here per Part B's own component split.
//
// Stage 5 item 3: every button's visible text is now a plain-language
// action, never the bare command name — the command name survives only
// as `data-testid`, so the WebDriver harness keeps a stable selector
// while the text itself is free to read like a real product. Command
// results surface as Toasts (never a raw-JSON debug line) and name only
// the Table's real file name, never a local filesystem path.
export function Toolbar({ tableId, selectedTableName, allowed, onAfterAction, onOpenReadonly }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const navigateToProject = useUiStore((s) => s.navigateToProject);
  const routeTableToValidationManager = useUiStore((s) => s.routeTableToValidationManager);
  const routeTableToAnalysisManager = useUiStore((s) => s.routeTableToAnalysisManager);
  const { show } = useToast();
  // QA Round 2, R1: one guard for the whole toolbar — every button here
  // already funnels through this one `run()`, so a single busy flag
  // disables all of them for the duration of whichever action is in
  // flight, closing the rapid-double-click race at its one real cause
  // (no trigger ever disabled itself) rather than per-button.
  const { busy, guard } = usePendingGuard();
  // QA Round 3, N5: scoped separately from `busy` (see the import
  // button's own comment below) so the "Importing..." label is never
  // shown while a different toolbar action is what's actually running.
  const [importing, setImporting] = useState(false);

  // Real target-project list for table.load_into_project — previously
  // this action had no way to supply a real project id at all (it called
  // the command with a hardcoded empty string, which the backend
  // correctly rejects as not-found). table.create_project_from_table
  // needs no such list — it always creates a brand-new Project.
  useEffect(() => {
    listProjects().then(setProjects);
  }, []);

  async function run(successMessage: (result: unknown) => string, fn: () => Promise<unknown>) {
    return guard(async () => {
      try {
        const result = await fn();
        show(successMessage(result));
        return result;
      } catch (err) {
        // Part D: honest incompleteness — e.g. table.import/reimport_as_new
        // surface as errors until a CSV-parsing pipeline exists; this is
        // never hidden or silently retried. `CommandError`'s own Display
        // text is already a plain sentence, never a raw stack trace.
        show(String(err), "error");
        return null;
      } finally {
        onAfterAction();
      }
    });
  }

  // Stage 2A item 1: the dialog shows both CSV and Excel files (so a
  // user who picks an Excel file gets an honest, specific message
  // rather than the picker silently hiding that option), but only a
  // .csv path is ever handed to the backend — `read_csv` is the only
  // parser that exists (Stage 1 audit, Part 1).
  async function pickDataFilePath(): Promise<string | null> {
    const selected = await open({
      multiple: false,
      directory: false,
      filters: [{ name: "Data files", extensions: ["csv", "xlsx", "xls"] }],
    });
    if (!selected || Array.isArray(selected)) return null;
    return selected;
  }

  // QA Round 1, F1: real extension dispatch — a single hardcoded
  // "Excel import is not available" message used to fire for every
  // rejected path, including a plain .txt file that was never an Excel
  // format to begin with. Named extension, honest message per case:
  // .xlsx/.xls get the Excel-specific wording; anything else (.txt, no
  // extension, a double extension like .csv.txt) names the real
  // extension actually received.
  function fileExtensionOf(path: string): string {
    const name = fileNameOf(path);
    const dot = name.lastIndexOf(".");
    return dot === -1 ? "" : name.slice(dot).toLowerCase();
  }

  function importRejectionMessage(path: string): string | null {
    const ext = fileExtensionOf(path);
    if (ext === ".csv") return null;
    if (ext === ".xlsx" || ext === ".xls") return "Excel import is not available in this version — choose a .csv file.";
    const shown = ext || "no file extension";
    return `Files with ${ext ? `the "${shown}" extension` : shown} are not supported — choose a .csv file.`;
  }

  // Stage 3 item 1: WebDriver cannot drive the native file dialog
  // `pickDataFilePath` opens — this checks the one test-only escape
  // hatch first (never set outside e2e/), falling back to the real
  // dialog for every normal run.
  //
  // Stage 4C item 1 (Audit 4 finding 1): the backend command this calls
  // is now feature-gated out of a normal build entirely (see
  // `ipc_commands.rs`'s `#[cfg(feature = "e2e-test-hooks")]`), but that
  // alone only protects a normal *build*. This `import.meta.env.VITE_E2E`
  // check is the matching build-time frontend gate, set to `"true"` only
  // by `e2e-build.sh` — a normal `npm run build`/`vite build` never sets
  // it, so a normal bundle never even calls `e2eTestOnlyImportPath()`,
  // regardless of which backend it happens to be talking to.
  async function pickImportPath(): Promise<string | null> {
    if (import.meta.env.VITE_E2E === "true") {
      const testPath = await e2eTestOnlyImportPath();
      if (testPath) return testPath;
    }
    return pickDataFilePath();
  }

  // Item 3: file names only, never a local filesystem path, anywhere a
  // picked path might otherwise leak into a Toast.
  function fileNameOf(path: string): string {
    return path.split(/[/\\]/).pop() ?? path;
  }

  return (
    <UiToolbar ariaLabel="Table Repository Workspace toolbar">
      <Button
        testId="table.import"
        variant="primary"
        disabled={busy}
        onClick={async () => {
          const path = await pickImportPath();
          if (!path) return;
          const rejection = importRejectionMessage(path);
          if (rejection) {
            show(rejection, "error");
            return;
          }
          // QA Round 3, N5: a real import can take long enough (large
          // CSVs) that the toolbar's shared busy-disable alone isn't a
          // visible-enough signal — this label change is scoped to this
          // button's own call only, never shown while a different
          // action (e.g. Re-import as New) happens to be in flight under
          // the same shared guard, which would otherwise be a false
          // claim about what's actually running.
          setImporting(true);
          try {
            await run((result) => `Imported "${tableName(result) ?? fileNameOf(path)}".`, () => importTableWorkspace(path));
          } finally {
            setImporting(false);
          }
        }}
      >
        {importing ? "Importing..." : "Import CSV"}
      </Button>
      {/* Stage 6 item 1: a contextual action bar — every Table-scoped
         action below is only ever meaningful once a Table is selected,
         so it's not rendered at all (not merely greyed out) until then.
         table.import above is the one exception: it's how a Table
         starts existing, so it's always visible on its own. */}
      {tableId && (
        <>
      <Button
        testId="table.reimport_as_new"
        disabled={busy}
        onClick={async () => {
          if (!tableId) return;
          const path = await pickDataFilePath();
          if (!path) return;
          const rejection = importRejectionMessage(path);
          if (rejection) {
            show(rejection, "error");
            return;
          }
          await run((result) => `Re-imported as a new Table: "${tableName(result) ?? fileNameOf(path)}".`, () => reimportTableAsNew(tableId, path));
        }}
      >
        Re-import as New
      </Button>
      <Button
        testId="table.open_readonly"
        disabled={!allowed?.open_readonly || busy}
        disabledReason={allowed && !allowed.open_readonly ? "Not allowed for this Table's current state" : undefined}
        onClick={() =>
          tableId &&
          run((result) => `Opened "${tableName(result) ?? "Table"}" read-only.`, async () => {
            // QA Round 1, F4: the view is set BEFORE the success Toast
            // fires (`run()` shows its Toast only after this function
            // returns) — never on the error path, since a thrown
            // openTableReadonly rejects before onOpenReadonly ever runs.
            const table = await openTableReadonly(tableId);
            onOpenReadonly(table as Table);
            return table;
          })
        }
      >
        Open Read-Only
      </Button>
      {/* QA Round 3, N1/N2 item 3's named known suspect: this used to be
         enabled, then show a fixed "not yet available" message only
         after a click — `open_table_dictionary`
         (table_workspace.rs's `open_table_dictionary`) returns either
         `NoDictionaryReferenced` or `ServiceNotYetAvailable` for every
         Table in every state; the Data Dictionary Service itself does
         not exist yet, so no click on this button was ever going to
         open anything. Disabled up front, same pattern as
         table.route_inspection just below. */}
      <Button testId="table.open_dictionary" disabled disabledReason="Data Dictionary is not yet available — the Data Dictionary Service is a separate, future component">
        Open Data Dictionary
      </Button>
      <select className={fieldControlClass} aria-label="Target project" data-testid="table.load_into_project.target" value={selectedProjectId} onChange={(e) => setSelectedProjectId(e.target.value)}>
        <option value="">(select a project)</option>
        {projects.map((p) => (
          <option key={p.project_id} value={p.project_id}>
            {p.name}
          </option>
        ))}
      </select>
      <Button
        testId="table.load_into_project"
        disabled={!allowed?.load_into_project || !selectedProjectId || busy}
        disabledReason={allowed && !allowed.load_into_project ? "Not allowed for this Table's current state" : undefined}
        onClick={async () => {
          if (!tableId || !selectedProjectId) return;
          const dataset = await run(() => "Loaded into Project.", () => loadTableIntoProject(tableId, selectedProjectId));
          // Part B: real navigation to the newly-created Dataset, not
          // just a JSON dump of the result — the actual hand-off.
          if (dataset && typeof dataset === "object" && "id" in dataset) {
            const projectName = projects.find((p) => p.project_id === selectedProjectId)?.name ?? "";
            navigateToProject(selectedProjectId, projectName, dataset as Dataset);
          }
        }}
      >
        Load into Project
      </Button>
      <Button
        testId="table.create_project_from_table"
        disabled={!allowed?.load_into_project || busy}
        disabledReason={allowed && !allowed.load_into_project ? "Not allowed for this Table's current state" : undefined}
        onClick={async () => {
          if (!tableId) return;
          const outcome = await run((result) => `Created Project "${(result as [{ name: string }, Dataset] | null)?.[0]?.name ?? ""}".`, () => createProjectFromTable(tableId, "New Project"));
          if (Array.isArray(outcome) && outcome.length === 2) {
            const [project, dataset] = outcome as [{ id: string; name: string }, Dataset];
            navigateToProject(project.id, project.name, dataset);
          }
        }}
      >
        Create Project from Table
      </Button>
      {/* Stage 2A item 2: unconditionally disabled, not state-gated — this
         used to be a live crash risk (an enabled button wired straight to
         a `todo!()`, the Stage 1 audit's top stability finding). Manual
         re-inspection is now a deliberate non-goal, not a missing
         feature: CLAUDE.md INV-011 ("Inspection Is Fixed and
         Non-Configurable") plus the fact that every Table already gets
         its one Inspection Report automatically at import time — the
         same honest "not yet available" pattern already used for
         Promote-to-Recipe and the Data Dictionary action. */}
      <Button testId="table.route_inspection" disabled disabledReason="Manual re-inspection is not available — Inspection is automatic and non-configurable; every Table already received its Inspection Report at import time">
        Re-run Inspection
      </Button>
      {/* QA Round 3, N1/N2: these used to show "Opened the ... Manager."
         while discarding the backend's RulesetManagerNavigation and
         never navigating anywhere — the same false-claim-toast defect
         class as F4 (Open Read-Only), just never fixed for these two.
         VALIDATION_DESIGN_SPEC.md §2.3 and ANALYSIS_DESIGN_SPEC.md §3.4
         both name the Table Repository Toolbar as a real entry point to
         the (authoring) Manager, carrying Table context — not the
         Runtime "Run Validation/Analysis" screen, which this frontend
         never built as a standalone screen for a bare Table target in
         the first place. The navigation call happens inside `fn`, before
         `run` shows its success message, so the message is never shown
         ahead of the screen it describes. */}
      <Button
        testId="table.route_validation"
        disabled={!allowed?.route_validation || busy}
        disabledReason={allowed && !allowed.route_validation ? "Not allowed for this Table's current state" : undefined}
        onClick={() =>
          tableId &&
          run(
            () => "Opened the Validation Ruleset Manager.",
            async () => {
              const nav = await routeTableValidation(tableId, null);
              routeTableToValidationManager(tableId, selectedTableName ?? "");
              return nav;
            },
          )
        }
      >
        Validate
      </Button>
      <Button
        testId="table.route_analysis"
        disabled={!allowed?.route_analysis || busy}
        disabledReason={allowed && !allowed.route_analysis ? "Not allowed for this Table's current state" : undefined}
        onClick={() =>
          tableId &&
          run(
            () => "Opened the Analysis Ruleset Manager.",
            async () => {
              const nav = await routeTableAnalysis(tableId, null);
              routeTableToAnalysisManager(tableId, selectedTableName ?? "");
              return nav;
            },
          )
        }
      >
        Analyze
      </Button>
      <Button
        testId="table.archive"
        disabled={!allowed?.archive || busy}
        disabledReason={allowed && !allowed.archive ? "Not allowed for this Table's current state" : undefined}
        onClick={() => tableId && run((result) => `Archived "${tableName(result) ?? "Table"}".`, () => archiveTable(tableId))}
      >
        Archive
      </Button>
      <Button
        testId="table.restore"
        disabled={!allowed?.restore || busy}
        disabledReason={allowed && !allowed.restore ? "Not allowed for this Table's current state" : undefined}
        onClick={() => tableId && run((result) => `Restored "${tableName(result) ?? "Table"}".`, () => restoreTable(tableId))}
      >
        Restore
      </Button>
      <Button testId="table.retry_availability_check" disabled={busy} onClick={() => tableId && run(() => "Availability check complete.", () => retryTableAvailabilityCheck(tableId))}>
        Retry Availability Check
      </Button>
      <Button testId="table.copy_id" disabled={busy} onClick={() => tableId && run(() => "Table ID copied.", () => copyTableId(tableId))}>
        Copy Table ID
      </Button>
        </>
      )}
    </UiToolbar>
  );
}
