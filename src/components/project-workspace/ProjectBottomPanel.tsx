import { useEffect, useState } from "react";

import { ObjectRef } from "../shared/ObjectRef";
import { ReportViewer } from "../shared/ReportViewer";
import { applyRecipe, duplicateProjectRecipeSnapshot, generateComparison, listRecipeVersions, listRecipes, openReport, promoteRecipeFromDatasetLineage, releaseRecipeVersion, validateRecipeDefinition } from "../../utils/ipc";
import type { Dataset, Project, RecipeSummary, RecipeVersionSummary, TransformationResult } from "../../utils/ipc";
import { formatTimestamp } from "../../utils/format";
import { operationLogActionLabel } from "../../utils/activityLabels";
import { Button, DataTable, fieldControlClass, Panel, StatusPill, Tabs, useToast, usePendingGuard } from "../ui";
import type { TabDef } from "../ui";

// Mirrors `reportEntry` in ReportViewer.tsx/EventLogReportsPanel.tsx —
// `AnyReport` is an externally-tagged enum, so its one top-level key is
// the real report kind.
function reportKindAndTitle(report: { [key: string]: { report_title: string; report_state: string } }): { kind: string; title: string; state: string } {
  const [kind, content] = Object.entries(report)[0] as [string, { report_title: string; report_state: string }];
  return { kind, title: content.report_title, state: content.report_state };
}

type Tab = "operation-log" | "recipes" | "dataset-reports";
const TABS: TabDef<Tab>[] = [
  { id: "operation-log", label: "Operation Log", testId: "tab-operation-log" },
  { id: "recipes", label: "Recipes", testId: "tab-recipes" },
  { id: "dataset-reports", label: "Dataset Reports", testId: "tab-dataset-reports" },
];

interface Props {
  project: Project | null;
  activeDataset: Dataset | null;
  sessionReportIds: string[];
  // QA Round 2, R2: Apply Recipe now returns a `TransformationResult`
  // (dataset + Audit Report outcome), same shared handler DatasetWorkspace
  // and PendingPlanPanel use, so the notice appears regardless of which
  // panel ran the transformation.
  onTransformationResult: (result: TransformationResult) => void;
  // ADR 0011 / Stage 4A: Promote mutates the Project itself (a new
  // Snapshot + a new Operation Log entry) — this is the only way the
  // Operation Log/Recipes tabs can see that change, since `project` is
  // owned and refetched by the parent (ProjectWorkspace), not by this
  // component.
  onProjectRefresh: () => void;
}

// Single tabbed bottom panel — Operation Log | Recipes | Dataset
// Reports, same pattern as Table Repository's EventLogReportsPanel.
//
// Stage 5 item 3: plain-language button labels (command names survive
// only as `data-testid`); every result is a Toast, never a persisted
// debug `<p>`.
export function ProjectBottomPanel({ project, activeDataset, sessionReportIds, onTransformationResult, onProjectRefresh }: Props) {
  const [tab, setTab] = useState<Tab>("operation-log");
  const [snapshotName, setSnapshotName] = useState("");
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);
  const [newRecipeNameBySnapshot, setNewRecipeNameBySnapshot] = useState<Record<string, string>>({});
  const [selectedRecipeId, setSelectedRecipeId] = useState("");
  const [recipeVersions, setRecipeVersions] = useState<RecipeVersionSummary[]>([]);
  const [selectedVersionId, setSelectedVersionId] = useState("");
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  const [reportMeta, setReportMeta] = useState<Record<string, { kind: string; title: string; state: string }>>({});
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const { show } = useToast();
  // QA Round 2, R1: this panel's five mutating handlers (Promote,
  // Duplicate, Validate+Release, Apply Recipe, Compare) each had their
  // own independent try/catch with no shared choke point — one guard
  // across all of them, same fix as Toolbar.tsx/DatasetWorkspace.tsx.
  const { busy, guard } = usePendingGuard();

  function refreshRecipes() {
    listRecipes().then(setRecipes);
  }

  useEffect(() => {
    refreshRecipes();
  }, []);

  useEffect(() => {
    if (!selectedRecipeId) {
      setRecipeVersions([]);
      setSelectedVersionId("");
      return;
    }
    listRecipeVersions(selectedRecipeId).then((versions) => {
      setRecipeVersions(versions);
      // QA Round 3, N3 item 4: a freshly-Duplicated Recipe has exactly
      // one version (its new Draft 0.1.0) — no "create a new Draft from
      // an existing version" action exists for Recipes at all, so a
      // Recipe with exactly one version is never ambiguous about which
      // one to show selected. Falls back to the original Active-only
      // auto-select whenever there's more than one (e.g. an Active
      // version plus older Superseded ones).
      const active = versions.find((v) => v.state === "Active");
      const toSelect = active ?? (versions.length === 1 ? versions[0] : undefined);
      setSelectedVersionId(toSelect ? toSelect.recipe_version_id : "");
    });
  }, [selectedRecipeId]);

  // ch.3: promotes the currently active Dataset's own transformation
  // lineage — the one Dataset this screen actually has a name for (see
  // this component's own history: there is no command to list every
  // Project Dataset by name, only ids, so an arbitrary-Dataset picker
  // would be a blind id text box, not a real improvement over promoting
  // the Dataset already open).
  async function handlePromote() {
    if (!project || !activeDataset) return;
    await guard(async () => {
      try {
        const snapshot = await promoteRecipeFromDatasetLineage(project.id, activeDataset.id, snapshotName || `${activeDataset.name} Snapshot`);
        show(`Promoted "${snapshot.snapshot_name}" (${snapshot.steps.length} step${snapshot.steps.length === 1 ? "" : "s"}).`);
        setSnapshotName("");
        onProjectRefresh();
      } catch (err) {
        show(String(err), "error");
      }
    });
  }

  async function handleDuplicate(snapshotId: string) {
    if (!project) return;
    const newName = newRecipeNameBySnapshot[snapshotId];
    if (!newName) return;
    await guard(async () => {
      try {
        const recipe = await duplicateProjectRecipeSnapshot(project.id, snapshotId, newName);
        show(`Created Recipe "${recipe.recipe_name}".`);
        setNewRecipeNameBySnapshot((prev) => ({ ...prev, [snapshotId]: "" }));
        refreshRecipes();
        // QA Round 3, N3 item 4: the Draft this just created used to sit
        // unselected in the "Select recipe to apply" dropdown until the
        // user picked it themselves — same single-refresh-without-
        // navigation rule as everywhere else, just never applied to the
        // selection itself here.
        setSelectedRecipeId(recipe.recipe_id);
      } catch (err) {
        show(String(err), "error");
      }
    });
  }

  const selectedVersion = recipeVersions.find((v) => v.recipe_version_id === selectedVersionId);

  // QA Round 3, N3: parameterized so the same real validate+release
  // sequence backs both the existing recipe/version dropdown flow below
  // and the new, discoverable per-row "Validate & Release" action in the
  // Recipes list — one canonical path, not two near-duplicate handlers
  // (CLAUDE.md INV-023).
  async function validateAndRelease(recipeId: string, versionId: string, { refreshSelectedVersions }: { refreshSelectedVersions: boolean }) {
    await guard(async () => {
      try {
        const status = await validateRecipeDefinition(recipeId, versionId);
        if (status !== "Valid") {
          show(`Definition status is ${status} — cannot release until it is Valid.`, "error");
          return;
        }
        await releaseRecipeVersion(recipeId, versionId);
        show("Recipe version released.");
        if (refreshSelectedVersions) listRecipeVersions(recipeId).then(setRecipeVersions);
        // QA Round 2, R3: `release_recipe_version` -> `Recipe::activate_version`
        // also sets the Recipe's own top-level `state` to Active (not just
        // this version's `version_state`) — the "Select recipe to apply"
        // dropdown renders that top-level state from the separate `recipes`
        // list above, which this handler never refreshed, so it kept
        // showing the stale state (e.g. still "(Draft)") until the user
        // navigated away and back. Same single-refresh pattern `handleDuplicate`
        // already uses, not a forced reload of anything else.
        refreshRecipes();
      } catch (err) {
        show(String(err), "error");
      }
    });
  }

  function handleValidateAndRelease() {
    if (!selectedRecipeId || !selectedVersionId) return;
    return validateAndRelease(selectedRecipeId, selectedVersionId, { refreshSelectedVersions: true });
  }

  // QA Round 3, N3: the row-level shortcut — a Recipe only ever has one
  // version while it's Draft (Recipes have no "new Draft from an
  // existing version" action at all, unlike Rulesets), so the row never
  // needs the version dropdown's own disambiguation step; it just looks
  // up that one Draft version itself.
  async function handleValidateAndReleaseRow(recipeId: string) {
    const versions = await listRecipeVersions(recipeId);
    const draft = versions.find((v) => v.state === "Draft");
    if (!draft) {
      show("This Recipe has no Draft version to release.", "error");
      return;
    }
    const isSelected = recipeId === selectedRecipeId;
    await validateAndRelease(recipeId, draft.recipe_version_id, { refreshSelectedVersions: isSelected });
  }

  async function handleApplyRecipe() {
    if (!activeDataset || !selectedRecipeId || !selectedVersionId) return;
    await guard(async () => {
      try {
        const result = await applyRecipe(activeDataset.id, selectedRecipeId, selectedVersionId);
        onTransformationResult(result);
        // QA Round 1, F10/F11/F12: this creates a new Dataset and a new
        // Operation Log entry on the real backend, same as every other
        // transformation — `handlePromote` above already calls this; this
        // was the one mutating handler in this file that didn't.
        onProjectRefresh();
        show(`Recipe applied — new Dataset "${result.dataset.name}" created.`);
      } catch (err) {
        show(String(err), "error");
      }
    });
  }

  const reportIds = Array.from(new Set([...(activeDataset?.report_refs ?? []), ...sessionReportIds]));

  // Real defect found via Stage 3 item 1's genuine WebDriver run (not
  // caught by any mocked unit test): Stage 2B item 8 built the
  // Comparison Report trigger only in EventLogReportsPanel.tsx (the
  // Table Repository's Reports tab), never here — but Validation/
  // Analysis reports generated inside a Project surface only here, so
  // the feature was unreachable from the actual demo path. Fixed by
  // fetching each report's real kind (via the same `open_report` every
  // other report view already uses — no new command) and offering the
  // identical same-kind-pair Compare control.
  useEffect(() => {
    const missing = reportIds.filter((id) => !(id in reportMeta));
    if (missing.length === 0) return;
    let cancelled = false;
    Promise.all(
      missing.map((id) =>
        Promise.resolve(openReport(id))
          .then((r) => [id, reportKindAndTitle(r.report as unknown as { [key: string]: { report_title: string; report_state: string } })] as const)
          // A report id this session knows about but can't (yet) open
          // for any reason must never crash the list — it just falls
          // back to showing the bare id, same as before this fix.
          .catch(() => null),
      ),
    ).then((entries) => {
      if (cancelled) return;
      const resolved = entries.filter((e): e is readonly [string, { kind: string; title: string; state: string }] => e !== null);
      if (resolved.length === 0) return;
      setReportMeta((prev) => {
        const next = { ...prev };
        for (const [id, meta] of resolved) next[id] = meta;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reportIds.join(",")]);

  const kindCounts = new Map<string, number>();
  for (const id of reportIds) {
    const meta = reportMeta[id];
    if (meta) kindCounts.set(meta.kind, (kindCounts.get(meta.kind) ?? 0) + 1);
  }
  const hasComparablePair = [...kindCounts.values()].some((count) => count >= 2);
  const selectedKinds = selectedForCompare.map((id) => reportMeta[id]?.kind);
  const canCompare = selectedForCompare.length === 2 && selectedKinds[0] !== undefined && selectedKinds[0] === selectedKinds[1];

  function toggleSelectedForCompare(reportId: string) {
    setSelectedForCompare((prev) => {
      if (prev.includes(reportId)) return prev.filter((id) => id !== reportId);
      if (prev.length >= 2) return [prev[1], reportId];
      return [...prev, reportId];
    });
  }

  async function handleCompare() {
    const [reportAId, reportBId] = selectedForCompare;
    await guard(async () => {
      try {
        const outcome = await generateComparison(reportAId, reportBId);
        const newId = Object.values(outcome)[0].report_id;
        setOpenReportId(newId);
        setSelectedForCompare([]);
      } catch (err) {
        show(String(err), "error");
      }
    });
  }

  return (
    <section aria-label="Project Bottom Panel">
      <Tabs ariaLabel="Project Bottom Panel tabs" tabs={TABS} active={tab} onChange={setTab} />

      {tab === "operation-log" && (
        <section aria-label="Project Operation Log">
          {/* INV-005/INV-021: append-only, strictly read-only — no
             edit/reorder control anywhere on this list, no exceptions. */}
          <ul aria-label="Operation Log Entries">
            {(project?.operation_log.entries ?? []).map((entry) => {
              const { label, raw } = operationLogActionLabel(entry);
              // Stage 5c item 2: "Project created from table <name>" —
              // only resolvable when this entry's own Dataset is the one
              // actually open right now (no command resolves an
              // arbitrary Dataset id to its source Table — same gap
              // ObjectRef's own doc comment documents). Every other
              // entry shows its Dataset reference instead, honestly.
              const isActiveDataset = entry.dataset_id === activeDataset?.id;
              const showTableRef = entry.operation === "create_project_from_table" && isActiveDataset && activeDataset?.source_table_id;
              return (
                <li key={entry.id}>
                  {formatTimestamp(entry.recorded_at)}:{" "}
                  <span title={raw}>{label}</span>{" "}
                  {showTableRef ? (
                    <ObjectRef type="ImportedTable" id={activeDataset!.source_table_id!} />
                  ) : (
                    <ObjectRef type="Dataset" id={entry.dataset_id} datasetName={isActiveDataset ? activeDataset?.name : undefined} />
                  )}
                  {raw && <span className="ui-text-secondary"> ({raw})</span>}
                </li>
              );
            })}
          </ul>
          {/* ADR 0011 / Stage 4A ch.3: RECIPE_SYSTEM_DESIGN_SPEC.md §3.4
             promotes the real transformation lineage of the active
             Dataset (the only Project Dataset this screen has a name
             for) into an immutable Project Recipe Snapshot. */}
          <label>
            Snapshot name
            <input className={fieldControlClass} aria-label="Snapshot name for promotion" value={snapshotName} onChange={(e) => setSnapshotName(e.target.value)} />
          </label>
          <Button testId="project_operation_log.promote_to_recipe" disabled={!activeDataset || busy} onClick={handlePromote}>
            Promote to Recipe
          </Button>

          <Panel title="Project Recipe Snapshots">
            {/* INV-004 Category A: immutable, read-only list — Duplicate
               is the only action a Snapshot ever exposes (§5.4). */}
            <ul aria-label="Project Recipe Snapshots">
              {(project?.snapshots ?? []).map((snapshot) => (
                <li key={snapshot.project_recipe_snapshot_id}>
                  {snapshot.snapshot_name} ({snapshot.steps.length} step(s), output{" "}
                  <ObjectRef type="Dataset" id={snapshot.output_dataset_id} datasetName={snapshot.output_dataset_id === activeDataset?.id ? activeDataset?.name : undefined} />){" "}
                  <input
                    className={fieldControlClass}
                    aria-label={`New recipe name for snapshot ${snapshot.project_recipe_snapshot_id}`}
                    value={newRecipeNameBySnapshot[snapshot.project_recipe_snapshot_id] ?? ""}
                    onChange={(e) => setNewRecipeNameBySnapshot((prev) => ({ ...prev, [snapshot.project_recipe_snapshot_id]: e.target.value }))}
                  />
                  <Button testId="recipe.duplicate" disabled={!newRecipeNameBySnapshot[snapshot.project_recipe_snapshot_id] || busy} onClick={() => handleDuplicate(snapshot.project_recipe_snapshot_id)}>
                    Duplicate into Recipe
                  </Button>
                </li>
              ))}
            </ul>
          </Panel>
        </section>
      )}

      {tab === "recipes" && (
        <section aria-label="Recipes">
          {/* QA Round 3, N3: a first-time user had no way to discover
             recipe.validate_and_release at all — the whole Recipes tab
             used to be two bare <select>s with no visible list and no
             indication a Draft even needs releasing before it can be
             applied. This is a real, visible list (name + state + the
             release action right on a Draft row), plus this one-line
             explainer, using only this repo's own real terms. */}
          <p>How recipes move: Snapshot, then Promote to Recipe (Draft), then Validate and release (Active), then Apply.</p>
          <DataTable
            ariaLabel="Recipes list"
            columns={[
              { key: "name", header: "Name", render: (r: RecipeSummary) => r.name },
              { key: "state", header: "State", render: (r: RecipeSummary) => <StatusPill state={r.state} /> },
              {
                key: "release",
                header: "",
                render: (r: RecipeSummary) =>
                  r.state === "Draft" ? (
                    <Button testId="recipe.validate_and_release_row" disabled={busy} onClick={() => handleValidateAndReleaseRow(r.recipe_id)}>
                      Validate &amp; Release
                    </Button>
                  ) : (
                    <Button disabled disabledReason={r.state === "Active" ? "Already released — Active versions are immutable" : "This Recipe is Archived"}>
                      Validate &amp; Release
                    </Button>
                  ),
              },
            ]}
            rows={recipes}
            rowKey={(r) => r.recipe_id}
            emptyMessage="No Recipes yet — promote a Snapshot, then Duplicate it into a Recipe, to create one."
          />

          <label>
            Recipe
            <select className={fieldControlClass} aria-label="Select recipe to apply" value={selectedRecipeId} onChange={(e) => setSelectedRecipeId(e.target.value)}>
              <option value="">— choose —</option>
              {recipes.map((r) => (
                <option key={r.recipe_id} value={r.recipe_id}>
                  {r.name} ({r.state})
                </option>
              ))}
            </select>
          </label>

          {selectedRecipeId && (
            <>
              <label>
                Version
                <select className={fieldControlClass} aria-label="Recipe version" value={selectedVersionId} onChange={(e) => setSelectedVersionId(e.target.value)}>
                  <option value="">— choose —</option>
                  {recipeVersions.map((v) => (
                    <option key={v.recipe_version_id} value={v.recipe_version_id}>
                      v{v.version_number} — {v.state} — {v.step_count} step(s)
                    </option>
                  ))}
                </select>
              </label>
              {selectedVersion && <StatusPill state={selectedVersion.state} />}

              {selectedVersion && selectedVersion.state === "Draft" && (
                <Button testId="recipe.validate_and_release" disabled={busy} onClick={handleValidateAndRelease}>
                  Validate &amp; Release
                </Button>
              )}

              {/* §10.2/§11.15 rule 2-3: Run is enabled only for an
                 Active, released version — Draft/Superseded/Archived
                 are blocked here the same way the server blocks them,
                 the UI never inviting a request the server would reject. */}
              <Button
                testId="recipe.apply"
                variant="primary"
                disabled={!activeDataset || !selectedVersion || selectedVersion.state !== "Active" || busy}
                disabledReason={selectedVersion && selectedVersion.state !== "Active" ? "Only an Active, released version can be applied" : !activeDataset ? "Select a Dataset first" : undefined}
                onClick={handleApplyRecipe}
              >
                Apply Recipe
              </Button>
            </>
          )}
        </section>
      )}

      {tab === "dataset-reports" && (
        <section aria-label="Dataset Reports">
          {/* `dataset.report_refs` is real (Dataset carries it directly);
             report ids produced by dataset.run_validation/run_analysis
             this session are added here too since re-fetching the
             Dataset object isn't possible (no get_dataset(id) command).
             Each opens in the same shared ReportViewer Table Repository
             uses — the Report Viewer task built the missing
             open_report command and this component, closing what was
             previously an honest "reference ids only" degradation. */}
          <ul aria-label="Dataset Report References">
            {reportIds.map((id) => {
              const meta = reportMeta[id];
              return (
                <li key={id}>
                  <label>
                    <input
                      type="checkbox"
                      aria-label={`Select ${meta ? meta.kind : id} report for comparison`}
                      checked={selectedForCompare.includes(id)}
                      disabled={!hasComparablePair}
                      onChange={() => toggleSelectedForCompare(id)}
                    />
                  </label>
                  <Button variant="quiet" onClick={() => setOpenReportId(id)}>
                    {meta ? `${meta.kind}: ${meta.title} (${meta.state})` : id}
                  </Button>
                </li>
              );
            })}
          </ul>
          {reportIds.length === 0 && <p>No reports yet.</p>}

          {/* Same Compare feature as the Table Repository's Reports tab
             (EventLogReportsPanel.tsx) — see this file's own fix note
             above for why it was missing here. */}
          <section aria-label="Compare Reports">
            <Button disabled={!canCompare || busy} onClick={handleCompare}>
              Compare Selected Reports
            </Button>
            {!hasComparablePair && reportIds.length > 0 && <p>Need at least two reports of the same kind to compare.</p>}
            {hasComparablePair && selectedForCompare.length > 0 && !canCompare && <p>Select two reports of the same kind to compare.</p>}
          </section>
        </section>
      )}

      {/* Stage 5b item 2/4: the one Dataset name this component can honestly
         supply — the Dataset actually open in this workspace right now,
         never a fabricated lookup for any other Dataset a report might
         reference (see ObjectRef's own doc comment for why no command
         resolves an arbitrary Dataset id). */}
      {openReportId && <ReportViewer reportId={openReportId} onClose={() => setOpenReportId(null)} datasetNames={activeDataset ? { [activeDataset.id]: activeDataset.name } : undefined} />}
    </section>
  );
}
