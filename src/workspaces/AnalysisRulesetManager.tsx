import { useEffect, useState } from "react";

import {
  createAnalysisRuleset,
  createNewDraftAnalysisRulesetVersion,
  getAnalysisRulesetVersionProcedures,
  listAnalysisProcedureCatalogue,
  listAnalysisRulesetVersions,
  listAnalysisRulesets,
  releaseAnalysisRulesetVersion,
  saveAnalysisRulesetDraft,
  validateAnalysisRulesetDefinition,
} from "../utils/ipc";
import type {
  AnalysisProcedureCatalogueEntrySummary,
  AnalysisProcedureInput,
  AnalysisProcedureOutput,
  AnalysisRulesetSummary,
  AnalysisRulesetVersionSummary,
  Diagnostic,
} from "../utils/ipc";
import { useUiStore } from "../store/uiStore";
import { Button, DataTable, Panel, StatusPill, Toolbar, fieldControlClass, useToast } from "../components/ui";
import type { DataTableColumn } from "../components/ui";

function procedureOutputToInput(p: AnalysisProcedureOutput): AnalysisProcedureInput {
  return { procedure_name: p.procedure_name, parameters: p.params, enabled: p.enabled, target_columns: p.target.target_columns, description: p.description };
}

// Stage 2B item 9: the Analysis Ruleset Manager — mirrors item 4's
// Validation Ruleset Manager exactly, per ANALYSIS_DESIGN_SPEC.md §3.19's
// own "Developer Reuse Note" ("reuse the Validation Ruleset Manager
// shell... change only the edited child object"). Groups, shared
// parameters, and the full Scope & Role editor are omitted, same minimal
// scoping as item 4 allowed for Validation's rule groups. Unlike
// Validation (which CLAUDE.md's amendment log records as deliberately
// widened to several entry points), Analysis Ruleset authoring stays
// Table-Repository-only (ANALYSIS_DESIGN_SPEC.md §3.3/§3.4; INV-009) —
// this screen has only one real entry point, from the Table Repository
// Workspace, never from Project/Dataset context.
//
// AP-001 (Scope & Variable Role Setup) is always present and can never
// be disabled or deleted (§3.9/§3.10, Amendment 5) — enforced server-side
// by `AnalysisRulesetVersion::set_procedures`/`normalize_procedures`
// regardless of this UI, but the enable/delete controls are also
// disabled here for it specifically so the UI doesn't invite a request
// that would always be rejected.
//
// Stage 5 item 3: plain-language labels (command names survive only as
// `data-testid`), every result is a Toast, never a raw-JSON debug line.
export function AnalysisRulesetManager() {
  const navigateBack = useUiStore((s) => s.navigateBack);
  const consumePendingManagerRulesetId = useUiStore((s) => s.consumePendingManagerRulesetId);
  const consumePendingManagerTableContext = useUiStore((s) => s.consumePendingManagerTableContext);
  const { show } = useToast();

  // QA Round 3, N1/N2: same one-shot hand-off as ValidationRulesetManager
  // — the Table Repository Toolbar's "Analyze" button now actually
  // navigates here (ANALYSIS_DESIGN_SPEC.md §3.4 names it as a real
  // entry point), carrying which Table routed in.
  const [tableContext, setTableContext] = useState<{ tableId: string; tableName: string } | null>(null);

  const [catalogue, setCatalogue] = useState<AnalysisProcedureCatalogueEntrySummary[]>([]);
  const [rulesets, setRulesets] = useState<AnalysisRulesetSummary[]>([]);
  const [selectedRulesetId, setSelectedRulesetId] = useState("");
  const [versions, setVersions] = useState<AnalysisRulesetVersionSummary[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [procedures, setProcedures] = useState<AnalysisProcedureOutput[]>([]);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);

  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");

  const [procedureName, setProcedureName] = useState("");
  const [parametersJson, setParametersJson] = useState("");
  const [targetColumns, setTargetColumns] = useState("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    listAnalysisProcedureCatalogue().then(setCatalogue);
    listAnalysisRulesets().then(setRulesets);
    // Stage 2B item 5's Knowledge Repository browser "Load into Manager"
    // hand-off covers Validation only today — this consumes the same
    // store field so a future Analysis entry there needs no new wiring,
    // but nothing currently sends an Analysis ruleset id through it.
    const pendingRulesetId = consumePendingManagerRulesetId();
    if (pendingRulesetId) setSelectedRulesetId(pendingRulesetId);
    setTableContext(consumePendingManagerTableContext());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedRulesetId) {
      setVersions([]);
      setSelectedVersionId("");
      return;
    }
    listAnalysisRulesetVersions(selectedRulesetId).then(setVersions);
  }, [selectedRulesetId]);

  useEffect(() => {
    if (!selectedRulesetId || !selectedVersionId) {
      setProcedures([]);
      setDiagnostics([]);
      return;
    }
    getAnalysisRulesetVersionProcedures(selectedRulesetId, selectedVersionId).then(setProcedures);
    setDiagnostics([]);
  }, [selectedRulesetId, selectedVersionId]);

  const selectedVersion = versions.find((v) => v.ruleset_version_id === selectedVersionId);
  const isDraft = selectedVersion?.state === "Draft";

  async function run<T>(successMessage: string | ((result: T) => string), fn: () => Promise<T>): Promise<T | null> {
    try {
      const result = await fn();
      show(typeof successMessage === "function" ? successMessage(result) : successMessage);
      return result;
    } catch (err) {
      show(String(err), "error");
      return null;
    }
  }

  async function saveProcedures(nextProcedures: AnalysisProcedureInput[]) {
    const result = await run("Draft saved.", () => saveAnalysisRulesetDraft(selectedRulesetId, selectedVersionId, nextProcedures));
    if (result) {
      setDiagnostics(result);
      getAnalysisRulesetVersionProcedures(selectedRulesetId, selectedVersionId).then(setProcedures);
      const refreshedVersions = await listAnalysisRulesetVersions(selectedRulesetId);
      setVersions(refreshedVersions);
    }
  }

  function isAp001(p: AnalysisProcedureOutput): boolean {
    return typeof p.params === "string" ? p.params === "ScopeAndVariableRoleSetup" : Object.keys(p.params as object)[0] === "ScopeAndVariableRoleSetup";
  }

  const procedureColumns: DataTableColumn<AnalysisProcedureOutput>[] = [
    { key: "name", header: "Name", render: (p) => p.procedure_name },
    { key: "type", header: "Type", render: (p) => (typeof p.params === "string" ? p.params : Object.keys(p.params as object)[0]) },
    { key: "columns", header: "Columns", render: (p) => p.target.target_columns.join(", ") },
    {
      key: "enabled",
      header: "Enabled",
      render: (p) => (
        <Button
          testId="ruleset.toggle_procedure"
          disabled={!isDraft || isAp001(p)}
          disabledReason={isAp001(p) ? "AP-001 can never be disabled" : !isDraft ? "Only a Draft version can be edited" : undefined}
          onClick={() => {
            const updated = procedures.map((x) => (x.procedure_id === p.procedure_id ? { ...x, enabled: !x.enabled } : x));
            saveProcedures(updated.map(procedureOutputToInput));
          }}
        >
          {p.enabled ? "enabled" : "disabled"}
        </Button>
      ),
    },
    {
      key: "delete",
      header: "",
      render: (p) => (
        <Button
          testId="ruleset.delete_procedure"
          disabled={!isDraft || isAp001(p)}
          disabledReason={isAp001(p) ? "AP-001 can never be deleted" : !isDraft ? "Only a Draft version can be edited" : undefined}
          onClick={() => {
            const remaining = procedures.filter((x) => x.procedure_id !== p.procedure_id);
            saveProcedures(remaining.map(procedureOutputToInput));
          }}
        >
          Delete
        </Button>
      ),
    },
  ];

  return (
    <section aria-label="Analysis Ruleset Manager">
      <h1>Analysis Ruleset Manager</h1>
      <Button variant="quiet" onClick={navigateBack}>
        Back
      </Button>

      <p aria-label="Current target context">{tableContext ? `Opened for Table "${tableContext.tableName}".` : "No target context selected."}</p>

      <label>
        Open existing ruleset
        <select className={fieldControlClass} aria-label="Open existing ruleset" value={selectedRulesetId} onChange={(e) => setSelectedRulesetId(e.target.value)}>
          <option value="">(select a ruleset)</option>
          {rulesets.map((r) => (
            <option key={r.ruleset_id} value={r.ruleset_id}>
              {r.name} ({r.state})
            </option>
          ))}
        </select>
      </label>

      <Panel title="Create Ruleset">
        <label>
          Name
          <input className={fieldControlClass} aria-label="New ruleset name" value={newName} onChange={(e) => setNewName(e.target.value)} />
        </label>
        <label>
          Description
          <input className={fieldControlClass} aria-label="New ruleset description" value={newDescription} onChange={(e) => setNewDescription(e.target.value)} />
        </label>
        <Button
          testId="ruleset.create"
          variant="primary"
          disabled={!newName}
          onClick={async () => {
            const created = await run<AnalysisRulesetSummary>((r) => `Created ruleset "${r.name}".`, () => createAnalysisRuleset(newName, newDescription, []));
            if (created) {
              setRulesets((prev) => [...prev, created]);
              setSelectedRulesetId(created.ruleset_id);
              setNewName("");
              setNewDescription("");
            }
          }}
        >
          Create Ruleset
        </Button>
      </Panel>

      {selectedRulesetId && (
        <>
          <label>
            Version
            <select className={fieldControlClass} aria-label="Ruleset version" value={selectedVersionId} onChange={(e) => setSelectedVersionId(e.target.value)}>
              <option value="">(select a version)</option>
              {versions.map((v) => (
                <option key={v.ruleset_version_id} value={v.ruleset_version_id}>
                  v{v.version_number} — {v.state} — {v.procedure_count} procedures
                </option>
              ))}
            </select>
          </label>
          {selectedVersion && <StatusPill state={selectedVersion.state} />}
        </>
      )}

      {selectedVersionId && (
        <>
          <Panel title="Procedures" ariaLabel="Procedures">
            <DataTable ariaLabel="Analysis procedures" columns={procedureColumns} rows={procedures} rowKey={(p) => p.procedure_id} emptyMessage="No procedures yet." />
          </Panel>

          <fieldset disabled={!isDraft}>
            <legend>Add Procedure</legend>
            <label>
              Procedure name
              <input className={fieldControlClass} aria-label="New procedure name" value={procedureName} onChange={(e) => setProcedureName(e.target.value)} />
            </label>
            <label>
              Procedure type (reference only — catalogue of {catalogue.length} real procedures; parameters below use the real `AnalysisProcedureParams` shape, not this id)
              <select className={fieldControlClass} aria-label="Procedure catalogue reference">
                <option value="">(browse the catalogue)</option>
                {catalogue.map((p) => (
                  <option key={p.procedure_type} value={p.procedure_type}>
                    {p.display_name} ({p.procedure_type})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Parameters (JSON, e.g. {"{"}&quot;ColumnPropertyExplorer&quot;:{"{"}&quot;columns&quot;:[&quot;amount&quot;]{"}"}
              {"}"})
              <textarea className={fieldControlClass} aria-label="Procedure parameters JSON" value={parametersJson} onChange={(e) => setParametersJson(e.target.value)} />
            </label>
            <label>
              Target columns (comma-separated)
              <input className={fieldControlClass} aria-label="Procedure target columns" value={targetColumns} onChange={(e) => setTargetColumns(e.target.value)} />
            </label>
            <label>
              Description
              <input className={fieldControlClass} aria-label="Procedure description" value={description} onChange={(e) => setDescription(e.target.value)} />
            </label>
            {/* QA Round 1, C4: not primary — Stage 6 item 2's "one
               primary button per screen" rule (commit 941f3e4); this
               screen's one primary action is ruleset.create. */}
            <Button
              testId="ruleset.add_procedure"
              disabled={!procedureName || !parametersJson}
              onClick={() => {
                let parsedParams: unknown;
                try {
                  parsedParams = JSON.parse(parametersJson);
                } catch {
                  show("Parameters must be valid JSON.", "error");
                  return;
                }
                const newProcedure: AnalysisProcedureInput = {
                  procedure_name: procedureName,
                  parameters: parsedParams,
                  enabled: true,
                  target_columns: targetColumns
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                  description,
                };
                saveProcedures([...procedures.map(procedureOutputToInput), newProcedure]).then(() => {
                  setProcedureName("");
                  setParametersJson("");
                  setTargetColumns("");
                  setDescription("");
                });
              }}
            >
              Add Procedure
            </Button>
          </fieldset>

          <Toolbar ariaLabel="Analysis Ruleset Manager toolbar">
            <Button
              testId="ruleset.validate_definition"
              onClick={async () => {
                const d = await run<Diagnostic[]>((result) => (result.length === 0 ? "No definition errors detected." : `${result.length} definition issue(s) found.`), () => validateAnalysisRulesetDefinition(selectedRulesetId, selectedVersionId));
                if (d) setDiagnostics(d);
              }}
            >
              Validate Definition
            </Button>
            <Button
              testId="ruleset.release"
              disabled={!isDraft}
              disabledReason={!isDraft ? "Only a Draft version can be released" : undefined}
              onClick={async () => {
                // Stage 3 item 1: same real defect as
                // ValidationRulesetManager.tsx's identical bug — a
                // successful `void`-returning release resolves to JSON
                // `null` over real IPC, so the old `if (ok !== null)`
                // guard silently skipped the refresh on every success,
                // not just on error. Refreshing unconditionally is
                // correct either way.
                await run("Version released.", () => releaseAnalysisRulesetVersion(selectedRulesetId, selectedVersionId));
                listAnalysisRulesetVersions(selectedRulesetId).then(setVersions);
              }}
            >
              Release Version
            </Button>
            <Button
              testId="ruleset.new_draft_from_version"
              disabled={isDraft}
              disabledReason={isDraft ? "This version is already a Draft" : undefined}
              onClick={async () => {
                const newVersionId = await run("Created a new Draft version.", () => createNewDraftAnalysisRulesetVersion(selectedRulesetId, selectedVersionId));
                if (newVersionId) {
                  const refreshed = await listAnalysisRulesetVersions(selectedRulesetId);
                  setVersions(refreshed);
                  setSelectedVersionId(newVersionId);
                }
              }}
            >
              New Draft from This Version
            </Button>
          </Toolbar>

          <Panel title="Definition Validation" ariaLabel="Definition Validation">
            {diagnostics.length === 0 ? (
              <p>No definition errors detected.</p>
            ) : (
              <DataTable
                ariaLabel="Definition diagnostics"
                columns={[
                  { key: "level", header: "Level", render: (d: Diagnostic) => <StatusPill state={d.severity} /> },
                  { key: "location", header: "Location", render: (d: Diagnostic) => d.subject_id ?? "(version-level)" },
                  { key: "message", header: "Message", render: (d: Diagnostic) => d.message },
                ]}
                rows={diagnostics}
                rowKey={(_, i) => String(i)}
              />
            )}
          </Panel>
        </>
      )}
    </section>
  );
}
