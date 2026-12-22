import { useEffect, useState } from "react";

import { duplicateDataset, generateLineageReport, listAnalysisRulesetVersions, listAnalysisRulesets, listValidationRulesetVersions, listValidationRulesets, runAnalysisOnDataset, runValidationOnDataset, transformDataset } from "../../utils/ipc";
import type { AnalysisRulesetSummary, AnalysisRulesetVersionSummary, ColumnDef, Dataset, RegistrationOutcome, TransformationResult, ValidationRulesetSummary, ValidationRulesetVersionSummary } from "../../utils/ipc";
import { useUiStore } from "../../store/uiStore";
import { Button, DataTable, EmptyState, fieldControlClass, IdChip, Notice, Panel, Toolbar, useToast, usePendingGuard } from "../ui";
import type { DataTableColumn } from "../ui";

interface Props {
  dataset: Dataset | null;
  onDatasetChange: (dataset: Dataset) => void;
  // QA Round 2, R2: the one shared handler (lifted to ProjectWorkspace,
  // the same place `activeDataset` itself lives) for every action that
  // can return a `TransformationResult` — sets the new active Dataset
  // and, when the Audit Report wasn't generated, the notice naming why.
  // Shared with ProjectBottomPanel's Apply Recipe and PendingPlanPanel's
  // Run Plan so the same notice appears regardless of which panel ran
  // the transformation.
  onTransformationResult: (result: TransformationResult) => void;
  // `datasetId` of the Dataset the notice (if any) belongs to, and the
  // notice text itself — `null`/absent whenever there is nothing to show
  // for the currently displayed Dataset.
  auditNotice: { datasetId: string; reason: string } | null;
  onOpenExportDialog: () => void;
  onReportRegistered: (reportId: string) => void;
  // QA Round 1, F10/F11/F12: every button below that mutates the Project
  // (duplicate, each transform) goes through the one `run()` helper —
  // calling this there, once, is what makes the Datasets sidebar and the
  // Operation Log reflect the result without navigating away and back.
  onProjectRefresh: () => void;
}

function reportIdFromOutcome(outcome: RegistrationOutcome): string {
  return Object.values(outcome)[0].report_id;
}

// QA Round 1, F8: a real table (Column | Data Type) replaces the
// "name: datatype" bullet list — same real schema order, long names
// wrap via the shared DataTable's own CSS rather than a fabricated
// sort or truncation.
const SCHEMA_COLUMNS: DataTableColumn<ColumnDef>[] = [
  { key: "name", header: "Column", render: (c) => c.name },
  { key: "data_type", header: "Data Type", render: (c) => c.data_type },
];

// Center panel — the active Dataset plus a Transformation Toolbar.
//
// This is NOT a data grid. No command anywhere returns row-level cell
// content for a Dataset (or a Table) — `Dataset` carries only
// `schema`/`row_count`/`content_ref` (a Parquet file reference), never
// materialized rows, and no `read_dataset_content`/preview command
// exists in the command layer. Building a client-side Parquet reader
// would be new domain logic this task is explicitly scoped not to add
// (INV-022). So this view shows real schema/metadata only, honestly
// labeled — not a fabricated or placeholder grid pretending to be one.
//
// Every transform button dispatches exactly one canonical command, per
// INV-013: transformations target this Dataset's id, never a Table.
// Validation/Analysis need a ruleset id + a specific ruleset version id
// (never "the latest" — same discipline as Recipe versions). Both now
// have real listing commands (Stage 2A item 4 for Validation, Stage 2B
// item 3 for Analysis), so both pickers are real, not invented options.
//
// Stage 5 item 3: plain-language button labels (the command name
// survives only as `data-testid`), real success/error Toasts instead of
// a raw-JSON debug line.
export function DatasetWorkspace({ dataset, onDatasetChange, onTransformationResult, auditNotice, onOpenExportDialog, onReportRegistered, onProjectRefresh }: Props) {
  const [duplicateName, setDuplicateName] = useState("");
  const [dropColumn, setDropColumn] = useState("");
  const [validationRulesets, setValidationRulesets] = useState<ValidationRulesetSummary[]>([]);
  const [validationRulesetId, setValidationRulesetId] = useState("");
  const [validationVersions, setValidationVersions] = useState<ValidationRulesetVersionSummary[]>([]);
  const [validationVersionId, setValidationVersionId] = useState("");
  const [analysisRulesets, setAnalysisRulesets] = useState<AnalysisRulesetSummary[]>([]);
  const [analysisRulesetId, setAnalysisRulesetId] = useState("");
  const [analysisVersions, setAnalysisVersions] = useState<AnalysisRulesetVersionSummary[]>([]);
  const [analysisVersionId, setAnalysisVersionId] = useState("");
  const navigateToValidationRulesetManager = useUiStore((s) => s.navigateToValidationRulesetManager);
  const consumePendingRunRuleset = useUiStore((s) => s.consumePendingRunRuleset);
  const { show } = useToast();
  // QA Round 2, R1: see Toolbar.tsx's identical guard — every mutating
  // button below funnels through this file's own shared `run()`.
  const { busy, guard } = usePendingGuard();

  useEffect(() => {
    listValidationRulesets().then(setValidationRulesets);
    listAnalysisRulesets().then(setAnalysisRulesets);
    // Stage 2B item 5: the Knowledge Repository browser's "Load into Run"
    // hand-off — preselects the picker, never executes anything. One-shot,
    // same contract as consumeHandoffDataset/consumePendingManagerRulesetId.
    const pending = consumePendingRunRuleset();
    if (pending?.kind === "validation") setValidationRulesetId(pending.rulesetId);
    if (pending?.kind === "analysis") setAnalysisRulesetId(pending.rulesetId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!validationRulesetId) {
      setValidationVersions([]);
      setValidationVersionId("");
      return;
    }
    listValidationRulesetVersions(validationRulesetId).then((versions) => {
      setValidationVersions(versions);
      // Pre-select the Active version, same way a real author's "released"
      // version is the one meant to run — never silently picks a Draft.
      const active = versions.find((v) => v.state === "Active");
      setValidationVersionId(active ? active.ruleset_version_id : "");
    });
  }, [validationRulesetId]);

  useEffect(() => {
    if (!analysisRulesetId) {
      setAnalysisVersions([]);
      setAnalysisVersionId("");
      return;
    }
    listAnalysisRulesetVersions(analysisRulesetId).then((versions) => {
      setAnalysisVersions(versions);
      const active = versions.find((v) => v.state === "Active");
      setAnalysisVersionId(active ? active.ruleset_version_id : "");
    });
  }, [analysisRulesetId]);

  async function run(successMessage: string, fn: () => Promise<unknown>) {
    return guard(async () => {
      try {
        const result = await fn();
        show(successMessage);
        // QA Round 1, F10/F11/F12: every one of this function's callers
        // mutates the Project (a new Dataset, a new Operation Log entry,
        // or both) on the real backend — refresh once here, the one choke
        // point every button below already goes through, rather than at
        // each call site.
        onProjectRefresh();
        return result;
      } catch (err) {
        show(String(err), "error");
        return null;
      }
    });
  }

  if (!dataset) {
    return (
      <section aria-label="Dataset Workspace">
        <EmptyState title="No Dataset selected" description="Load one from the Table Repository, or select one from the Project Navigator." />
      </section>
    );
  }

  return (
    <section aria-label="Dataset Workspace">
      <h2>{dataset.name}</h2>

      {auditNotice && auditNotice.datasetId === dataset.id && (
        <Notice kind="warning" ariaLabel="Audit Report not generated">
          Audit report not generated: {auditNotice.reason}
        </Notice>
      )}

      <Panel ariaLabel="Dataset Metadata">
        <dl>
          <dt>Identifier</dt>
          <dd>
            <IdChip value={dataset.id} />
          </dd>
          <dt>Rows</dt>
          <dd className="mono">{dataset.row_count}</dd>
          <dt>Content fingerprint</dt>
          <dd>
            <IdChip value={dataset.content_fingerprint} />
          </dd>
          <dt>Columns</dt>
          <dd>
            <DataTable ariaLabel="Dataset Columns" columns={SCHEMA_COLUMNS} rows={dataset.schema.columns} rowKey={(c) => c.name} compact />
          </dd>
        </dl>
      </Panel>

      <Toolbar ariaLabel="Transformation Toolbar">
        <label>
          New name for duplicate
          <input className={fieldControlClass} aria-label="Name for dataset.duplicate" value={duplicateName} onChange={(e) => setDuplicateName(e.target.value)} />
        </label>
        <Button
          testId="dataset.duplicate"
          disabled={!duplicateName || busy}
          onClick={async () => {
            const result = await run(`Duplicated as "${duplicateName}".`, () => duplicateDataset(dataset.id, duplicateName));
            if (result) onDatasetChange(result as Dataset);
          }}
        >
          Duplicate Dataset
        </Button>

        <label>
          Column to drop
          <select className={fieldControlClass} aria-label="Column for dataset.transform.drop_column" value={dropColumn} onChange={(e) => setDropColumn(e.target.value)}>
            <option value="">(select a column)</option>
            {dataset.schema.columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <Button
          testId="dataset.transform.drop_column"
          disabled={!dropColumn || busy}
          onClick={async () => {
            const column = dropColumn;
            const result = await run(`Dropped column "${column}".`, () => transformDataset(dataset.id, { DropColumns: { columns: [column] } }));
            if (result) onTransformationResult(result as TransformationResult);
          }}
        >
          Drop Column
        </Button>

        <Button
          testId="dataset.transform.generate_row_number"
          disabled={busy}
          onClick={async () => {
            const result = await run("Row numbers generated.", () => transformDataset(dataset.id, { GenerateRowNumber: { output_col: null, start: 1 } }));
            if (result) onTransformationResult(result as TransformationResult);
          }}
        >
          Generate Row Numbers
        </Button>

        {/* Stage 2B item 2: whole-row dedupe — keeps the first occurrence
           of each exact-duplicate row, preserving row order. */}
        <Button
          testId="dataset.transform.drop_duplicates"
          disabled={busy}
          onClick={async () => {
            const result = await run("Duplicate rows removed.", () => transformDataset(dataset.id, { DropDuplicates: { subset: null } }));
            if (result) onTransformationResult(result as TransformationResult);
          }}
        >
          Remove Duplicate Rows
        </Button>

        <Button testId="dataset.export_as_table" onClick={onOpenExportDialog}>
          Export as Table
        </Button>

        {/* Stage 2A item 5: the generator was already fully real and
           correctly wired (Stage 1 audit confirmed) but had zero UI
           callers anywhere — this is that first caller. Reuses the same
           onReportRegistered hand-off as run_validation/run_analysis so
           the result opens in the Report Viewer the same way. */}
        <Button
          testId="dataset.generate_lineage_report"
          disabled={busy}
          onClick={async () => {
            const outcome = await run("Lineage Report generated.", () => generateLineageReport(null, dataset.id));
            if (outcome) onReportRegistered(reportIdFromOutcome(outcome as RegistrationOutcome));
          }}
        >
          Generate Lineage Report
        </Button>
      </Toolbar>

      <Toolbar ariaLabel="Validation and Analysis Toolbar">
        <fieldset>
          <legend>Run Validation</legend>
          <label>
            Validation Ruleset
            <select className={fieldControlClass} aria-label="Validation Ruleset for dataset.run_validation" value={validationRulesetId} onChange={(e) => setValidationRulesetId(e.target.value)}>
              <option value="">(select a ruleset)</option>
              {validationRulesets.map((r) => (
                <option key={r.ruleset_id} value={r.ruleset_id}>
                  {r.name} ({r.state})
                </option>
              ))}
            </select>
          </label>
          <label>
            Version
            <select className={fieldControlClass} aria-label="Validation Ruleset Version for dataset.run_validation" value={validationVersionId} onChange={(e) => setValidationVersionId(e.target.value)} disabled={!validationRulesetId}>
              <option value="">(select a version)</option>
              {validationVersions.map((v) => (
                <option key={v.ruleset_version_id} value={v.ruleset_version_id}>
                  v{v.version_number} — {v.state} — {v.rule_count} rules
                </option>
              ))}
            </select>
          </label>
          <Button
            testId="dataset.run_validation"
            disabled={!validationRulesetId || !validationVersionId || busy}
            onClick={async () => {
              const outcome = await run("Validation complete.", () => runValidationOnDataset(dataset.id, validationRulesetId, validationVersionId));
              if (outcome) onReportRegistered(reportIdFromOutcome(outcome as RegistrationOutcome));
            }}
          >
            Run Validation
          </Button>
          {/* Stage 2B item 4: VALIDATION_DESIGN_SPEC.md §2.3's "Dataset
             context menu (opens Manager with Dataset context)" entry
             point — opens the Manager itself; it does not pre-select a
             ruleset for this Dataset (§2.12's context preview is
             explicitly non-authoritative and out of this item's scope). */}
          <Button testId="dataset.open_validation_ruleset_manager" variant="quiet" onClick={navigateToValidationRulesetManager}>
            Open Validation Ruleset Manager
          </Button>
        </fieldset>

        <fieldset>
          <legend>Run Analysis</legend>
          <label>
            Analysis Ruleset
            <select className={fieldControlClass} aria-label="Analysis Ruleset for dataset.run_analysis" value={analysisRulesetId} onChange={(e) => setAnalysisRulesetId(e.target.value)}>
              <option value="">(select a ruleset)</option>
              {analysisRulesets.map((r) => (
                <option key={r.ruleset_id} value={r.ruleset_id}>
                  {r.name} ({r.state})
                </option>
              ))}
            </select>
          </label>
          <label>
            Version
            <select className={fieldControlClass} aria-label="Analysis Ruleset Version for dataset.run_analysis" value={analysisVersionId} onChange={(e) => setAnalysisVersionId(e.target.value)} disabled={!analysisRulesetId}>
              <option value="">(select a version)</option>
              {analysisVersions.map((v) => (
                <option key={v.ruleset_version_id} value={v.ruleset_version_id}>
                  v{v.version_number} — {v.state} — {v.procedure_count} procedures
                </option>
              ))}
            </select>
          </label>
          <Button
            testId="dataset.run_analysis"
            disabled={!analysisRulesetId || !analysisVersionId || busy}
            onClick={async () => {
              const outcome = await run("Analysis complete.", () => runAnalysisOnDataset(dataset.id, analysisRulesetId, analysisVersionId));
              if (outcome) onReportRegistered(reportIdFromOutcome(outcome as RegistrationOutcome));
            }}
          >
            Run Analysis
          </Button>
        </fieldset>
      </Toolbar>
    </section>
  );
}
