import { useEffect, useState } from "react";

import { duplicateDataset, generateLineageReport, listAnalysisRulesetVersions, listAnalysisRulesets, listValidationRulesetVersions, listValidationRulesets, runAnalysisOnDataset, runValidationOnDataset, transformDataset } from "../../utils/ipc";
import type { AnalysisRulesetSummary, AnalysisRulesetVersionSummary, Dataset, RegistrationOutcome, ValidationRulesetSummary, ValidationRulesetVersionSummary } from "../../utils/ipc";
import { useUiStore } from "../../store/uiStore";

interface Props {
  dataset: Dataset | null;
  onDatasetChange: (dataset: Dataset) => void;
  onOpenExportDialog: () => void;
  onReportRegistered: (reportId: string) => void;
}

function reportIdFromOutcome(outcome: RegistrationOutcome): string {
  return Object.values(outcome)[0].report_id;
}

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
export function DatasetWorkspace({ dataset, onDatasetChange, onOpenExportDialog, onReportRegistered }: Props) {
  const [message, setMessage] = useState("(no command run yet)");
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

  async function run(label: string, fn: () => Promise<unknown>) {
    try {
      const result = await fn();
      setMessage(`${label}: ${JSON.stringify(result)}`);
      return result;
    } catch (err) {
      setMessage(`${label}: ${String(err)}`);
      return null;
    }
  }

  if (!dataset) {
    return <section aria-label="Dataset Workspace">No Dataset selected. Load one from the Table Repository, or select one from the Project Navigator.</section>;
  }

  return (
    <section aria-label="Dataset Workspace">
      <h2>{dataset.name}</h2>

      <section aria-label="Dataset Metadata">
        <dl>
          <dt>id</dt>
          <dd>{dataset.id}</dd>
          <dt>row_count</dt>
          <dd>{dataset.row_count}</dd>
          <dt>content_fingerprint</dt>
          <dd>{dataset.content_fingerprint}</dd>
          <dt>columns</dt>
          <dd>
            <ul>
              {dataset.schema.columns.map((c) => (
                <li key={c.name}>
                  {c.name}: {c.data_type}
                </li>
              ))}
            </ul>
          </dd>
        </dl>
      </section>

      <div role="toolbar" aria-label="Transformation Toolbar">
        <label>
          New name for duplicate
          <input aria-label="Name for dataset.duplicate" value={duplicateName} onChange={(e) => setDuplicateName(e.target.value)} />
        </label>
        <button
          type="button"
          disabled={!duplicateName}
          onClick={async () => {
            const result = await run("dataset.duplicate", () => duplicateDataset(dataset.id, duplicateName));
            if (result) onDatasetChange(result as Dataset);
          }}
        >
          dataset.duplicate
        </button>

        <label>
          Column to drop
          <select aria-label="Column for dataset.transform.drop_column" value={dropColumn} onChange={(e) => setDropColumn(e.target.value)}>
            <option value="">(select a column)</option>
            {dataset.schema.columns.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={!dropColumn}
          onClick={async () => {
            const result = await run("dataset.transform.drop_column", () => transformDataset(dataset.id, { DropColumns: { columns: [dropColumn] } }));
            if (result) onDatasetChange(result as Dataset);
          }}
        >
          dataset.transform.drop_column
        </button>

        <button
          type="button"
          onClick={async () => {
            const result = await run("dataset.transform.generate_row_number", () => transformDataset(dataset.id, { GenerateRowNumber: { output_col: null, start: 1 } }));
            if (result) onDatasetChange(result as Dataset);
          }}
        >
          dataset.transform.generate_row_number
        </button>

        {/* Stage 2B item 2: whole-row dedupe — keeps the first occurrence
           of each exact-duplicate row, preserving row order. */}
        <button
          type="button"
          onClick={async () => {
            const result = await run("dataset.transform.drop_duplicates", () => transformDataset(dataset.id, { DropDuplicates: { subset: null } }));
            if (result) onDatasetChange(result as Dataset);
          }}
        >
          dataset.transform.drop_duplicates
        </button>

        <button type="button" onClick={onOpenExportDialog}>
          dataset.export_as_table
        </button>

        {/* Stage 2A item 5: the generator was already fully real and
           correctly wired (Stage 1 audit confirmed) but had zero UI
           callers anywhere — this is that first caller. Reuses the same
           onReportRegistered hand-off as run_validation/run_analysis so
           the result opens in the Report Viewer the same way. */}
        <button
          type="button"
          onClick={async () => {
            const outcome = await run("dataset.generate_lineage_report", () => generateLineageReport(null, dataset.id));
            if (outcome) onReportRegistered(reportIdFromOutcome(outcome as RegistrationOutcome));
          }}
        >
          dataset.generate_lineage_report
        </button>
      </div>

      <div role="toolbar" aria-label="Validation and Analysis Toolbar">
        <fieldset>
          <legend>dataset.run_validation</legend>
          <label>
            Validation Ruleset
            <select aria-label="Validation Ruleset for dataset.run_validation" value={validationRulesetId} onChange={(e) => setValidationRulesetId(e.target.value)}>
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
            <select aria-label="Validation Ruleset Version for dataset.run_validation" value={validationVersionId} onChange={(e) => setValidationVersionId(e.target.value)} disabled={!validationRulesetId}>
              <option value="">(select a version)</option>
              {validationVersions.map((v) => (
                <option key={v.ruleset_version_id} value={v.ruleset_version_id}>
                  v{v.version_number} — {v.state} — {v.rule_count} rules
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!validationRulesetId || !validationVersionId}
            onClick={async () => {
              const outcome = await run("dataset.run_validation", () => runValidationOnDataset(dataset.id, validationRulesetId, validationVersionId));
              if (outcome) onReportRegistered(reportIdFromOutcome(outcome as RegistrationOutcome));
            }}
          >
            dataset.run_validation
          </button>
          {/* Stage 2B item 4: VALIDATION_DESIGN_SPEC.md §2.3's "Dataset
             context menu (opens Manager with Dataset context)" entry
             point — opens the Manager itself; it does not pre-select a
             ruleset for this Dataset (§2.12's context preview is
             explicitly non-authoritative and out of this item's scope). */}
          <button type="button" onClick={navigateToValidationRulesetManager}>
            dataset.open_validation_ruleset_manager
          </button>
        </fieldset>

        <fieldset>
          <legend>dataset.run_analysis</legend>
          <label>
            Analysis Ruleset
            <select aria-label="Analysis Ruleset for dataset.run_analysis" value={analysisRulesetId} onChange={(e) => setAnalysisRulesetId(e.target.value)}>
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
            <select aria-label="Analysis Ruleset Version for dataset.run_analysis" value={analysisVersionId} onChange={(e) => setAnalysisVersionId(e.target.value)} disabled={!analysisRulesetId}>
              <option value="">(select a version)</option>
              {analysisVersions.map((v) => (
                <option key={v.ruleset_version_id} value={v.ruleset_version_id}>
                  v{v.version_number} — {v.state} — {v.procedure_count} procedures
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={!analysisRulesetId || !analysisVersionId}
            onClick={async () => {
              const outcome = await run("dataset.run_analysis", () => runAnalysisOnDataset(dataset.id, analysisRulesetId, analysisVersionId));
              if (outcome) onReportRegistered(reportIdFromOutcome(outcome as RegistrationOutcome));
            }}
          >
            dataset.run_analysis
          </button>
        </fieldset>
      </div>

      <p role="status">{message}</p>
    </section>
  );
}
