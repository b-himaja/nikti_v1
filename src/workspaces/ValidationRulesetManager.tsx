import { useEffect, useState } from "react";

import { open, save } from "@tauri-apps/plugin-dialog";
import { readTextFile, writeTextFile } from "@tauri-apps/plugin-fs";

import {
  createNewDraftValidationRulesetVersion,
  createValidationRuleset,
  exportValidationRuleset,
  getValidationRulesetVersionRules,
  importValidationRulesetPackage,
  listValidationFunctionCatalogue,
  listValidationRulesetVersions,
  listValidationRulesets,
  previewValidationRulesetPackageImport,
  releaseValidationRulesetVersion,
  saveValidationRulesetDraft,
  validateValidationRulesetDefinition,
} from "../utils/ipc";
import type {
  Diagnostic,
  ExportMode,
  FunctionCatalogueEntrySummary,
  ImportMode,
  ValidationRuleInput,
  ValidationRuleOutput,
  ValidationRulesetImportPreview,
  ValidationRulesetPackage,
  ValidationRulesetSummary,
  ValidationRulesetVersionSummary,
} from "../utils/ipc";
import { useUiStore } from "../store/uiStore";
import { Button, DataTable, Panel, StatusPill, Toolbar, fieldControlClass, useToast } from "../components/ui";
import type { DataTableColumn } from "../components/ui";

const SEVERITIES = ["Critical", "Error", "Warning", "Information"] as const;
const NULL_POLICIES = ["FailIfMissing", "IgnoreMissing", "PassIfMissing", "EvaluateMissingAsValue", "InheritRulesetDefault"] as const;

function ruleOutputToInput(r: ValidationRuleOutput): ValidationRuleInput {
  return { rule_name: r.rule_name, parameters: r.function, enabled: r.enabled, severity: r.severity, target_columns: r.target.target_columns, null_policy: r.null_policy, failure_message: r.failure_message_template };
}

// Item 3: file names only, never a local filesystem path, in any Toast.
function fileNameOf(path: string): string {
  return path.split(/[/\\]/).pop() ?? path;
}

// Stage 2B item 4: the Validation Ruleset Manager (VALIDATION_DESIGN_SPEC.md
// chapters 1-3), scoped to this task's own explicit list — see
// validation_ruleset_manager.rs's doc comment for the two deliberate
// simplifications (whole-list rule replace, raw-JSON rule parameters
// instead of a generic per-function dynamic form). Groups are omitted
// entirely (the task's wording allows this). The function_id picker below
// is reference-only, for discoverability of the real 30-function
// catalogue — it does not pre-fill the parameters JSON, which must use
// `ValidationFunctionParams`'s own real variant name (e.g. "NotMissing",
// or {"BetweenValues":{"min":{"Float":0},"max":{"Float":100},"inclusive":true}}),
// not the catalogue's snake_case function_id. A real, known rough edge of
// this minimal implementation, not a silent gap.
//
// Stage 5 item 3: plain-language labels (command names survive only as
// `data-testid`), every result is a Toast, never a raw-JSON debug line.
export function ValidationRulesetManager() {
  const navigateBack = useUiStore((s) => s.navigateBack);
  const consumePendingManagerRulesetId = useUiStore((s) => s.consumePendingManagerRulesetId);
  const consumePendingManagerTableContext = useUiStore((s) => s.consumePendingManagerTableContext);
  const { show } = useToast();

  // QA Round 3, N1/N2: §2.5's header field ("current target context:
  // none / Dataset / Table") — the one-shot hand-off from the Table
  // Repository Toolbar's "Validate" button, consumed once on mount same
  // as the pending ruleset id just below.
  const [tableContext, setTableContext] = useState<{ tableId: string; tableName: string } | null>(null);

  const [catalogue, setCatalogue] = useState<FunctionCatalogueEntrySummary[]>([]);
  const [rulesets, setRulesets] = useState<ValidationRulesetSummary[]>([]);
  const [selectedRulesetId, setSelectedRulesetId] = useState("");
  const [versions, setVersions] = useState<ValidationRulesetVersionSummary[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [rules, setRules] = useState<ValidationRuleOutput[]>([]);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);

  const [newName, setNewName] = useState("");
  const [newDescription, setNewDescription] = useState("");

  const [ruleName, setRuleName] = useState("");
  const [parametersJson, setParametersJson] = useState("");
  const [targetColumns, setTargetColumns] = useState("");
  const [severity, setSeverity] = useState<(typeof SEVERITIES)[number]>("Error");
  const [nullPolicy, setNullPolicy] = useState<(typeof NULL_POLICIES)[number]>("FailIfMissing");
  const [failureMessage, setFailureMessage] = useState("");

  const [exportMode, setExportMode] = useState<ExportMode>("CurrentVersion");
  const [pendingImport, setPendingImport] = useState<{ pkg: ValidationRulesetPackage; preview: ValidationRulesetImportPreview } | null>(null);
  const [selectedImportMode, setSelectedImportMode] = useState<ImportMode | "">("");

  useEffect(() => {
    listValidationFunctionCatalogue().then(setCatalogue);
    listValidationRulesets().then(setRulesets);
    // Stage 2B item 5: the Knowledge Repository browser's "Load into
    // Manager" hand-off — one-shot, consumed exactly once per mount,
    // same contract as ProjectWorkspace's consumeHandoffDataset.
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
    listValidationRulesetVersions(selectedRulesetId).then(setVersions);
  }, [selectedRulesetId]);

  useEffect(() => {
    if (!selectedRulesetId || !selectedVersionId) {
      setRules([]);
      setDiagnostics([]);
      return;
    }
    getValidationRulesetVersionRules(selectedRulesetId, selectedVersionId).then(setRules);
    setDiagnostics([]);
  }, [selectedRulesetId, selectedVersionId]);

  const selectedVersion = versions.find((v) => v.ruleset_version_id === selectedVersionId);
  const isDraft = selectedVersion?.state === "Draft";

  // `successMessage: ""` deliberately suppresses the automatic Toast —
  // used only where the real caller needs to do its own follow-up work
  // (e.g. writing the exported file) before it knows what to say.
  async function run<T>(successMessage: string | ((result: T) => string), fn: () => Promise<T>): Promise<T | null> {
    try {
      const result = await fn();
      const message = typeof successMessage === "function" ? successMessage(result) : successMessage;
      if (message) show(message);
      return result;
    } catch (err) {
      show(String(err), "error");
      return null;
    }
  }

  async function saveRules(nextRules: ValidationRuleInput[]) {
    const result = await run("Draft saved.", () => saveValidationRulesetDraft(selectedRulesetId, selectedVersionId, nextRules));
    if (result) {
      setDiagnostics(result);
      getValidationRulesetVersionRules(selectedRulesetId, selectedVersionId).then(setRules);
      const refreshedVersions = await listValidationRulesetVersions(selectedRulesetId);
      setVersions(refreshedVersions);
    }
  }

  const ruleColumns: DataTableColumn<ValidationRuleOutput>[] = [
    { key: "name", header: "Name", render: (r) => r.rule_name },
    { key: "function", header: "Function", render: (r) => (typeof r.function === "string" ? r.function : Object.keys(r.function as object)[0]) },
    { key: "severity", header: "Severity", render: (r) => <StatusPill state={r.severity} /> },
    { key: "columns", header: "Columns", render: (r) => r.target.target_columns.join(", ") },
    {
      key: "enabled",
      header: "Enabled",
      render: (r) => (
        <Button
          testId="ruleset.toggle_rule"
          disabled={!isDraft}
          disabledReason={!isDraft ? "Only a Draft version can be edited" : undefined}
          onClick={() => {
            const updated = rules.map((x) => (x.rule_id === r.rule_id ? { ...x, enabled: !x.enabled } : x));
            saveRules(updated.map(ruleOutputToInput));
          }}
        >
          {r.enabled ? "enabled" : "disabled"}
        </Button>
      ),
    },
    {
      key: "delete",
      header: "",
      render: (r) => (
        <Button
          testId="ruleset.delete_rule"
          disabled={!isDraft}
          disabledReason={!isDraft ? "Only a Draft version can be edited" : undefined}
          onClick={() => {
            const remaining = rules.filter((x) => x.rule_id !== r.rule_id);
            saveRules(remaining.map(ruleOutputToInput));
          }}
        >
          Delete
        </Button>
      ),
    },
  ];

  return (
    <section aria-label="Validation Ruleset Manager">
      <h1>Validation Ruleset Manager</h1>
      <Button variant="quiet" onClick={navigateBack}>
        Back
      </Button>

      {/* QA Round 3, N1/N2: §2.5's "current target context" header
         field, made real for the one case that actually carries
         context today (routed in from the Table Repository Toolbar) —
         display only, never a filter or a gate on what's editable. */}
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
            const created = await run<ValidationRulesetSummary>((r) => `Created ruleset "${r.name}".`, () => createValidationRuleset(newName, newDescription, []));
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

      {/* Stage 2B item 6: VALIDATION_DESIGN_SPEC.md ch. 6. Import is a
         two-step flow (pick a file -> real server-side preview -> confirm
         a mode) matching §6.13's Import Summary Dialog, never a silent
         one-click overwrite (§6.8/§6.15). */}
      <Panel title="Import">
        <Button
          testId="ruleset.import"
          onClick={async () => {
            const path = await open({ multiple: false, filters: [{ name: "Validation Ruleset Package", extensions: ["nikti-vruleset"] }] });
            if (!path || Array.isArray(path)) return;
            try {
              const text = await readTextFile(path);
              const pkg = JSON.parse(text) as ValidationRulesetPackage;
              const preview = await previewValidationRulesetPackageImport(pkg);
              setPendingImport({ pkg, preview });
              setSelectedImportMode(preview.allowed_modes[0] ?? "");
            } catch (err) {
              show(String(err), "error");
            }
          }}
        >
          Import Package
        </Button>

        {pendingImport && (
          <div role="group" aria-label="Import summary">
            <dl>
              <dt>Ruleset name</dt>
              <dd>{pendingImport.preview.ruleset_name}</dd>
              <dt>Versions included</dt>
              <dd className="mono">{pendingImport.preview.included_version_count}</dd>
              <dt>Total rules</dt>
              <dd className="mono">{pendingImport.preview.total_rule_count}</dd>
              <dt>Conflict</dt>
              <dd>{pendingImport.preview.conflict ? "Yes — a Ruleset with this id already exists locally" : "No"}</dd>
            </dl>
            <label>
              Import mode
              <select className={fieldControlClass} aria-label="Import mode" value={selectedImportMode} onChange={(e) => setSelectedImportMode(e.target.value as ImportMode)}>
                {pendingImport.preview.allowed_modes.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            {/* QA Round 1, C4: not primary — Stage 6 item 2's "one
               primary button per screen" rule (commit 941f3e4); this
               screen's one primary action is ruleset.create. */}
            <Button
              testId="ruleset.confirm_import"
              disabled={!selectedImportMode}
              onClick={async () => {
                if (!selectedImportMode) return;
                const outcome = await run("Ruleset imported as a new Draft.", () => importValidationRulesetPackage(pendingImport.pkg, selectedImportMode));
                if (outcome) {
                  const refreshed = await listValidationRulesets();
                  setRulesets(refreshed);
                  setSelectedRulesetId(outcome.ruleset_id);
                  setPendingImport(null);
                }
              }}
            >
              Confirm Import
            </Button>
            <Button testId="ruleset.cancel_import" variant="quiet" onClick={() => setPendingImport(null)}>
              Cancel
            </Button>
          </div>
        )}
      </Panel>

      {selectedRulesetId && (
        <>
          <label>
            Version
            <select className={fieldControlClass} aria-label="Ruleset version" value={selectedVersionId} onChange={(e) => setSelectedVersionId(e.target.value)}>
              <option value="">(select a version)</option>
              {versions.map((v) => (
                <option key={v.ruleset_version_id} value={v.ruleset_version_id}>
                  v{v.version_number} — {v.state} — {v.rule_count} rules
                </option>
              ))}
            </select>
          </label>
          {selectedVersion && <StatusPill state={selectedVersion.state} />}

          <Panel title="Export">
            <label>
              Export mode
              <select className={fieldControlClass} aria-label="Export mode" value={exportMode} onChange={(e) => setExportMode(e.target.value as ExportMode)}>
                <option value="CurrentVersion">Export Current Version</option>
                <option value="AllVersions">Export All Versions</option>
              </select>
            </label>
            <Button
              testId="ruleset.export"
              onClick={async () => {
                const targetPath = await save({ defaultPath: `${rulesets.find((r) => r.ruleset_id === selectedRulesetId)?.name ?? "ruleset"}.nikti-vruleset`, filters: [{ name: "Validation Ruleset Package", extensions: ["nikti-vruleset"] }] });
                if (!targetPath) return;
                const pkg = await run("", () => exportValidationRuleset(selectedRulesetId, exportMode));
                if (pkg) {
                  await writeTextFile(targetPath, JSON.stringify(pkg, null, 2));
                  show(`Exported to "${fileNameOf(targetPath)}".`);
                }
              }}
            >
              Export
            </Button>
          </Panel>
        </>
      )}

      {selectedVersionId && (
        <>
          <Panel title="Rules" ariaLabel="Rules">
            <DataTable ariaLabel="Validation rules" columns={ruleColumns} rows={rules} rowKey={(r) => r.rule_id} emptyMessage="No rules yet." />
          </Panel>

          <fieldset disabled={!isDraft}>
            <legend>Add Rule</legend>
            <label>
              Rule name
              <input className={fieldControlClass} aria-label="New rule name" value={ruleName} onChange={(e) => setRuleName(e.target.value)} />
            </label>
            <label>
              Function (reference only — catalogue of {catalogue.length} real functions; parameters below use the real `ValidationFunctionParams` shape, not this id)
              <select className={fieldControlClass} aria-label="Function catalogue reference">
                <option value="">(browse the catalogue)</option>
                {catalogue.map((f) => (
                  <option key={f.function_id} value={f.function_id}>
                    {f.display_name} ({f.category})
                  </option>
                ))}
              </select>
            </label>
            <label>
              Parameters (JSON, e.g. &quot;NotMissing&quot; or {"{"}&quot;BetweenValues&quot;:{"{"}&quot;min&quot;:{"{"}&quot;Float&quot;:0{"}"},&quot;max&quot;:{"{"}&quot;Float&quot;:100{"}"},&quot;inclusive&quot;:true{"}"}
              {"}"})
              <textarea className={fieldControlClass} aria-label="Rule parameters JSON" value={parametersJson} onChange={(e) => setParametersJson(e.target.value)} />
            </label>
            <label>
              Target columns (comma-separated)
              <input className={fieldControlClass} aria-label="Rule target columns" value={targetColumns} onChange={(e) => setTargetColumns(e.target.value)} />
            </label>
            <label>
              Severity
              <select className={fieldControlClass} aria-label="Rule severity" value={severity} onChange={(e) => setSeverity(e.target.value as (typeof SEVERITIES)[number])}>
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Null policy
              <select className={fieldControlClass} aria-label="Rule null policy" value={nullPolicy} onChange={(e) => setNullPolicy(e.target.value as (typeof NULL_POLICIES)[number])}>
                {NULL_POLICIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Failure message
              <input className={fieldControlClass} aria-label="Rule failure message" value={failureMessage} onChange={(e) => setFailureMessage(e.target.value)} />
            </label>
            {/* QA Round 1, C4: not primary — Stage 6 item 2's "one
               primary button per screen" rule (commit 941f3e4); this
               screen's one primary action is ruleset.create. */}
            <Button
              testId="ruleset.add_rule"
              disabled={!ruleName || !parametersJson}
              onClick={() => {
                let parsedParams: unknown;
                try {
                  parsedParams = JSON.parse(parametersJson);
                } catch {
                  show("Parameters must be valid JSON.", "error");
                  return;
                }
                const newRule: ValidationRuleInput = {
                  rule_name: ruleName,
                  parameters: parsedParams,
                  enabled: true,
                  severity,
                  target_columns: targetColumns
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                  null_policy: nullPolicy,
                  failure_message: failureMessage,
                };
                saveRules([...rules.map(ruleOutputToInput), newRule]).then(() => {
                  setRuleName("");
                  setParametersJson("");
                  setTargetColumns("");
                  setFailureMessage("");
                });
              }}
            >
              Add Rule
            </Button>
          </fieldset>

          <Toolbar ariaLabel="Validation Ruleset Manager toolbar">
            <Button
              testId="ruleset.validate_definition"
              onClick={async () => {
                const d = await run<Diagnostic[]>((result) => (result.length === 0 ? "No definition errors detected." : `${result.length} definition issue(s) found.`), () => validateValidationRulesetDefinition(selectedRulesetId, selectedVersionId));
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
                // Stage 3 item 1 (real defect found via the genuine
                // WebDriver run): `releaseValidationRulesetVersion`
                // resolves `void`, which the real Tauri IPC round trip
                // serializes as JSON `null` — so a *successful* release
                // also produced `ok === null` here, meaning the old
                // `if (ok !== null)` guard, meant to skip refreshing
                // only on error, silently skipped it on every success
                // too. The version list never showed the new Active
                // state until something else happened to refetch it.
                // Refreshing unconditionally is correct either way: on
                // success it shows the real new state; on failure it
                // just re-shows the same unchanged state, which is
                // harmless.
                await run("Version released.", () => releaseValidationRulesetVersion(selectedRulesetId, selectedVersionId));
                listValidationRulesetVersions(selectedRulesetId).then(setVersions);
              }}
            >
              Release Version
            </Button>
            <Button
              testId="ruleset.new_draft_from_version"
              disabled={isDraft}
              disabledReason={isDraft ? "This version is already a Draft" : undefined}
              onClick={async () => {
                const newVersionId = await run("Created a new Draft version.", () => createNewDraftValidationRulesetVersion(selectedRulesetId, selectedVersionId));
                if (newVersionId) {
                  const refreshed = await listValidationRulesetVersions(selectedRulesetId);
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
