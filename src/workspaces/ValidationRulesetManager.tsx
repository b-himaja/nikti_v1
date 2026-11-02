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

const SEVERITIES = ["Critical", "Error", "Warning", "Information"] as const;
const NULL_POLICIES = ["FailIfMissing", "IgnoreMissing", "PassIfMissing", "EvaluateMissingAsValue", "InheritRulesetDefault"] as const;

function ruleOutputToInput(r: ValidationRuleOutput): ValidationRuleInput {
  return { rule_name: r.rule_name, parameters: r.function, enabled: r.enabled, severity: r.severity, target_columns: r.target.target_columns, null_policy: r.null_policy, failure_message: r.failure_message_template };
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
export function ValidationRulesetManager() {
  const navigateBack = useUiStore((s) => s.navigateBack);
  const consumePendingManagerRulesetId = useUiStore((s) => s.consumePendingManagerRulesetId);

  const [catalogue, setCatalogue] = useState<FunctionCatalogueEntrySummary[]>([]);
  const [rulesets, setRulesets] = useState<ValidationRulesetSummary[]>([]);
  const [selectedRulesetId, setSelectedRulesetId] = useState("");
  const [versions, setVersions] = useState<ValidationRulesetVersionSummary[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [rules, setRules] = useState<ValidationRuleOutput[]>([]);
  const [diagnostics, setDiagnostics] = useState<Diagnostic[]>([]);
  const [message, setMessage] = useState("(no command run yet)");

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

  async function run<T>(label: string, fn: () => Promise<T>): Promise<T | null> {
    try {
      const result = await fn();
      setMessage(`${label}: ${JSON.stringify(result)}`);
      return result;
    } catch (err) {
      setMessage(`${label}: ${String(err)}`);
      return null;
    }
  }

  async function saveRules(nextRules: ValidationRuleInput[]) {
    const result = await run("ruleset.save_draft", () => saveValidationRulesetDraft(selectedRulesetId, selectedVersionId, nextRules));
    if (result) {
      setDiagnostics(result);
      getValidationRulesetVersionRules(selectedRulesetId, selectedVersionId).then(setRules);
      const refreshedVersions = await listValidationRulesetVersions(selectedRulesetId);
      setVersions(refreshedVersions);
    }
  }

  return (
    <section aria-label="Validation Ruleset Manager">
      <h1>Validation Ruleset Manager</h1>
      <button type="button" onClick={navigateBack}>
        Back
      </button>

      <label>
        Open existing ruleset
        <select aria-label="Open existing ruleset" value={selectedRulesetId} onChange={(e) => setSelectedRulesetId(e.target.value)}>
          <option value="">(select a ruleset)</option>
          {rulesets.map((r) => (
            <option key={r.ruleset_id} value={r.ruleset_id}>
              {r.name} ({r.state})
            </option>
          ))}
        </select>
      </label>

      <fieldset>
        <legend>ruleset.create</legend>
        <label>
          Name
          <input aria-label="New ruleset name" value={newName} onChange={(e) => setNewName(e.target.value)} />
        </label>
        <label>
          Description
          <input aria-label="New ruleset description" value={newDescription} onChange={(e) => setNewDescription(e.target.value)} />
        </label>
        <button
          type="button"
          disabled={!newName}
          onClick={async () => {
            const created = await run("ruleset.create", () => createValidationRuleset(newName, newDescription, []));
            if (created) {
              setRulesets((prev) => [...prev, created]);
              setSelectedRulesetId(created.ruleset_id);
              setNewName("");
              setNewDescription("");
            }
          }}
        >
          ruleset.create
        </button>
      </fieldset>

      {/* Stage 2B item 6: VALIDATION_DESIGN_SPEC.md ch. 6. Import is a
         two-step flow (pick a file -> real server-side preview -> confirm
         a mode) matching §6.13's Import Summary Dialog, never a silent
         one-click overwrite (§6.8/§6.15). */}
      <fieldset>
        <legend>ruleset.import</legend>
        <button
          type="button"
          onClick={async () => {
            const path = await open({ multiple: false, filters: [{ name: "Validation Ruleset Package", extensions: ["nikti-vruleset"] }] });
            if (!path || Array.isArray(path)) return;
            try {
              const text = await readTextFile(path);
              const pkg = JSON.parse(text) as ValidationRulesetPackage;
              const preview = await run("ruleset.preview_import", () => previewValidationRulesetPackageImport(pkg));
              if (preview) {
                setPendingImport({ pkg, preview });
                setSelectedImportMode(preview.allowed_modes[0] ?? "");
              }
            } catch (err) {
              setMessage(`ruleset.import: ${String(err)}`);
            }
          }}
        >
          ruleset.import
        </button>

        {pendingImport && (
          <div role="group" aria-label="Import summary">
            <dl>
              <dt>ruleset_name</dt>
              <dd>{pendingImport.preview.ruleset_name}</dd>
              <dt>source_ruleset_id</dt>
              <dd>{pendingImport.preview.source_ruleset_id}</dd>
              <dt>included_version_count</dt>
              <dd>{pendingImport.preview.included_version_count}</dd>
              <dt>total_rule_count</dt>
              <dd>{pendingImport.preview.total_rule_count}</dd>
              <dt>conflict</dt>
              <dd>{pendingImport.preview.conflict ? "yes — a Ruleset with this id already exists locally" : "no"}</dd>
            </dl>
            <label>
              Import mode
              <select aria-label="Import mode" value={selectedImportMode} onChange={(e) => setSelectedImportMode(e.target.value as ImportMode)}>
                {pendingImport.preview.allowed_modes.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={!selectedImportMode}
              onClick={async () => {
                if (!selectedImportMode) return;
                const outcome = await run("ruleset.confirm_import", () => importValidationRulesetPackage(pendingImport.pkg, selectedImportMode));
                if (outcome) {
                  const refreshed = await listValidationRulesets();
                  setRulesets(refreshed);
                  setSelectedRulesetId(outcome.ruleset_id);
                  setPendingImport(null);
                }
              }}
            >
              ruleset.confirm_import
            </button>
            <button type="button" onClick={() => setPendingImport(null)}>
              ruleset.cancel_import
            </button>
          </div>
        )}
      </fieldset>

      {selectedRulesetId && (
        <>
          <label>
            Version
            <select aria-label="Ruleset version" value={selectedVersionId} onChange={(e) => setSelectedVersionId(e.target.value)}>
              <option value="">(select a version)</option>
              {versions.map((v) => (
                <option key={v.ruleset_version_id} value={v.ruleset_version_id}>
                  v{v.version_number} — {v.state} — {v.rule_count} rules
                </option>
              ))}
            </select>
          </label>

          <fieldset>
            <legend>ruleset.export</legend>
            <label>
              Export mode
              <select aria-label="Export mode" value={exportMode} onChange={(e) => setExportMode(e.target.value as ExportMode)}>
                <option value="CurrentVersion">Export Current Version</option>
                <option value="AllVersions">Export All Versions</option>
              </select>
            </label>
            <button
              type="button"
              onClick={async () => {
                const targetPath = await save({ defaultPath: `${rulesets.find((r) => r.ruleset_id === selectedRulesetId)?.name ?? "ruleset"}.nikti-vruleset`, filters: [{ name: "Validation Ruleset Package", extensions: ["nikti-vruleset"] }] });
                if (!targetPath) return;
                const pkg = await run("ruleset.export", () => exportValidationRuleset(selectedRulesetId, exportMode));
                if (pkg) {
                  await writeTextFile(targetPath, JSON.stringify(pkg, null, 2));
                  setMessage(`ruleset.export: wrote ${targetPath}`);
                }
              }}
            >
              ruleset.export
            </button>
          </fieldset>
        </>
      )}

      {selectedVersionId && (
        <>
          <h2>Rules</h2>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Function</th>
                <th>Severity</th>
                <th>Columns</th>
                <th>Enabled</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.rule_id}>
                  <td>{r.rule_name}</td>
                  <td>{typeof r.function === "string" ? r.function : Object.keys(r.function as object)[0]}</td>
                  <td>{r.severity}</td>
                  <td>{r.target.target_columns.join(", ")}</td>
                  <td>
                    <button
                      type="button"
                      disabled={!isDraft}
                      onClick={() => {
                        const updated = rules.map((x) => (x.rule_id === r.rule_id ? { ...x, enabled: !x.enabled } : x));
                        saveRules(updated.map(ruleOutputToInput));
                      }}
                    >
                      {r.enabled ? "enabled" : "disabled"}
                    </button>
                  </td>
                  <td>
                    <button
                      type="button"
                      disabled={!isDraft}
                      onClick={() => {
                        const remaining = rules.filter((x) => x.rule_id !== r.rule_id);
                        saveRules(remaining.map(ruleOutputToInput));
                      }}
                    >
                      ruleset.delete_rule
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <fieldset disabled={!isDraft}>
            <legend>ruleset.add_rule</legend>
            <label>
              Rule name
              <input aria-label="New rule name" value={ruleName} onChange={(e) => setRuleName(e.target.value)} />
            </label>
            <label>
              Function (reference only — catalogue of {catalogue.length} real functions; parameters below use the real `ValidationFunctionParams` shape, not this id)
              <select aria-label="Function catalogue reference">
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
              <textarea aria-label="Rule parameters JSON" value={parametersJson} onChange={(e) => setParametersJson(e.target.value)} />
            </label>
            <label>
              Target columns (comma-separated)
              <input aria-label="Rule target columns" value={targetColumns} onChange={(e) => setTargetColumns(e.target.value)} />
            </label>
            <label>
              Severity
              <select aria-label="Rule severity" value={severity} onChange={(e) => setSeverity(e.target.value as (typeof SEVERITIES)[number])}>
                {SEVERITIES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Null policy
              <select aria-label="Rule null policy" value={nullPolicy} onChange={(e) => setNullPolicy(e.target.value as (typeof NULL_POLICIES)[number])}>
                {NULL_POLICIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Failure message
              <input aria-label="Rule failure message" value={failureMessage} onChange={(e) => setFailureMessage(e.target.value)} />
            </label>
            <button
              type="button"
              disabled={!ruleName || !parametersJson}
              onClick={() => {
                let parsedParams: unknown;
                try {
                  parsedParams = JSON.parse(parametersJson);
                } catch {
                  setMessage("ruleset.add_rule: parameters must be valid JSON");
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
              ruleset.add_rule
            </button>
          </fieldset>

          <div role="toolbar" aria-label="Validation Ruleset Manager toolbar">
            <button
              type="button"
              onClick={async () => {
                const d = await run("ruleset.validate_definition", () => validateValidationRulesetDefinition(selectedRulesetId, selectedVersionId));
                if (d) setDiagnostics(d);
              }}
            >
              ruleset.validate_definition
            </button>
            <button
              type="button"
              disabled={!isDraft}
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
                await run("ruleset.release", () => releaseValidationRulesetVersion(selectedRulesetId, selectedVersionId));
                listValidationRulesetVersions(selectedRulesetId).then(setVersions);
              }}
            >
              ruleset.release
            </button>
            <button
              type="button"
              disabled={isDraft}
              onClick={async () => {
                const newVersionId = await run("ruleset.new_draft_from_version", () => createNewDraftValidationRulesetVersion(selectedRulesetId, selectedVersionId));
                if (newVersionId) {
                  const refreshed = await listValidationRulesetVersions(selectedRulesetId);
                  setVersions(refreshed);
                  setSelectedVersionId(newVersionId);
                }
              }}
            >
              ruleset.new_draft_from_version
            </button>
          </div>

          <h3>Definition Validation</h3>
          {diagnostics.length === 0 ? (
            <p>No definition errors detected.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Level</th>
                  <th>Location</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                {diagnostics.map((d, i) => (
                  <tr key={i}>
                    <td>{d.severity}</td>
                    <td>{d.subject_id ?? "(version-level)"}</td>
                    <td>{d.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}

      <p role="status">{message}</p>
    </section>
  );
}
