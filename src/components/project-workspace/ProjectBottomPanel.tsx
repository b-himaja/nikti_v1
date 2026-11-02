import { useEffect, useState } from "react";

import { ReportViewer } from "../shared/ReportViewer";
import { applyRecipe, generateComparison, loadRecipeIntoProject, openReport } from "../../utils/ipc";
import type { Dataset, Project, RecipeContext } from "../../utils/ipc";

// Mirrors `reportEntry` in ReportViewer.tsx/EventLogReportsPanel.tsx —
// `AnyReport` is an externally-tagged enum, so its one top-level key is
// the real report kind.
function reportKindAndTitle(report: { [key: string]: { report_title: string; report_state: string } }): { kind: string; title: string; state: string } {
  const [kind, content] = Object.entries(report)[0] as [string, { report_title: string; report_state: string }];
  return { kind, title: content.report_title, state: content.report_state };
}

type Tab = "Operation Log" | "Recipes" | "Dataset Reports";

interface Props {
  project: Project | null;
  activeDataset: Dataset | null;
  sessionReportIds: string[];
  onDatasetChange: (dataset: Dataset) => void;
}

// Single tabbed bottom panel — Operation Log | Recipes | Dataset
// Reports, same pattern as Table Repository's EventLogReportsPanel.
export function ProjectBottomPanel({ project, activeDataset, sessionReportIds, onDatasetChange }: Props) {
  const [tab, setTab] = useState<Tab>("Operation Log");
  const [loadedRecipes, setLoadedRecipes] = useState<RecipeContext[]>([]);
  const [recipeId, setRecipeId] = useState("");
  const [recipeVersion, setRecipeVersion] = useState("1");
  const [message, setMessage] = useState("");
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  const [reportMeta, setReportMeta] = useState<Record<string, { kind: string; title: string; state: string }>>({});
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const [compareMessage, setCompareMessage] = useState<string | null>(null);

  async function handleLoadRecipe() {
    try {
      const context = await loadRecipeIntoProject(recipeId, Number(recipeVersion));
      setLoadedRecipes((prev) => [...prev, context]);
      setMessage(`recipe.load: ${JSON.stringify(context)}`);
    } catch (err) {
      setMessage(`recipe.load: ${String(err)}`);
    }
  }

  async function handleApplyRecipe(context: RecipeContext) {
    if (!activeDataset) return;
    try {
      const dataset = await applyRecipe(activeDataset.id, context.recipe_id);
      onDatasetChange(dataset);
      setMessage(`recipe.apply: ${JSON.stringify(dataset)}`);
    } catch (err) {
      setMessage(`recipe.apply: ${String(err)}`);
    }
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
    setCompareMessage(null);
    setSelectedForCompare((prev) => {
      if (prev.includes(reportId)) return prev.filter((id) => id !== reportId);
      if (prev.length >= 2) return [prev[1], reportId];
      return [...prev, reportId];
    });
  }

  async function handleCompare() {
    const [reportAId, reportBId] = selectedForCompare;
    try {
      const outcome = await generateComparison(reportAId, reportBId);
      const newId = Object.values(outcome)[0].report_id;
      setOpenReportId(newId);
      setSelectedForCompare([]);
      setCompareMessage(null);
    } catch (err) {
      setCompareMessage(String(err));
    }
  }

  return (
    <section aria-label="Project Bottom Panel">
      <div role="tablist" aria-label="Project Bottom Panel tabs">
        {(["Operation Log", "Recipes", "Dataset Reports"] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>

      {tab === "Operation Log" && (
        <section aria-label="Project Operation Log">
          {/* INV-005/INV-021: append-only, strictly read-only — no
             edit/reorder control anywhere on this list, no exceptions. */}
          <ul aria-label="Operation Log Entries">
            {(project?.operation_log.entries ?? []).map((entry) => (
              <li key={entry.id}>
                {entry.recorded_at}: {entry.operation} (dataset {entry.dataset_id})
              </li>
            ))}
          </ul>
          {/* Explicitly excluded from this task: `promote_recipe`'s
             command signature doesn't match the real
             `promote_operation_log_to_recipe` implementation yet (needs
             a project-owning-this-log-entry reverse lookup that doesn't
             exist). Shown disabled, same "not yet available" pattern as
             the Data Dictionary action — never silently functional. */}
          <button type="button" disabled title="Promote to Recipe is not yet available — promote_recipe's command signature does not match the real implementation">
            project_operation_log.promote_to_recipe
          </button>
        </section>
      )}

      {tab === "Recipes" && (
        <section aria-label="Recipes">
          <p>Recipes loaded into this Project this session — there is no command to list a Project's persisted Recipe references (see Project Navigator).</p>
          <label>
            recipe_id
            <input aria-label="recipe_id for recipe.load" value={recipeId} onChange={(e) => setRecipeId(e.target.value)} />
          </label>
          <label>
            version
            <input aria-label="version for recipe.load" value={recipeVersion} onChange={(e) => setRecipeVersion(e.target.value)} />
          </label>
          <button type="button" disabled={!recipeId} onClick={handleLoadRecipe}>
            recipe.load
          </button>
          <ul aria-label="Loaded Recipes">
            {loadedRecipes.map((r) => (
              <li key={`${r.recipe_id}-${r.version}`}>
                {r.recipe_id} v{r.version} ({r.steps.length} step(s)){" "}
                <button type="button" disabled={!activeDataset} onClick={() => handleApplyRecipe(r)}>
                  recipe.apply
                </button>
              </li>
            ))}
          </ul>
          <p role="status">{message}</p>
        </section>
      )}

      {tab === "Dataset Reports" && (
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
                  <button type="button" onClick={() => setOpenReportId(id)}>
                    {meta ? `${meta.kind}: ${meta.title} (${meta.state})` : id}
                  </button>
                </li>
              );
            })}
          </ul>
          {reportIds.length === 0 && <p>No reports yet.</p>}

          {/* Same Compare feature as the Table Repository's Reports tab
             (EventLogReportsPanel.tsx) — see this file's own fix note
             above for why it was missing here. */}
          <section aria-label="Compare Reports">
            <button type="button" disabled={!canCompare} onClick={handleCompare}>
              Compare Selected Reports
            </button>
            {!hasComparablePair && reportIds.length > 0 && <p>Need at least two reports of the same kind to compare.</p>}
            {hasComparablePair && selectedForCompare.length > 0 && !canCompare && <p>Select two reports of the same kind to compare.</p>}
            {compareMessage && <p role="alert">{compareMessage}</p>}
          </section>
        </section>
      )}

      {openReportId && <ReportViewer reportId={openReportId} onClose={() => setOpenReportId(null)} />}
    </section>
  );
}
