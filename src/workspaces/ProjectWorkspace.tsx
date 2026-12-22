import { useCallback, useEffect, useState } from "react";

import { DatasetWorkspace } from "../components/project-workspace/DatasetWorkspace";
import { ExportDatasetDialog } from "../components/project-workspace/ExportDatasetDialog";
import { PendingPlanPanel } from "../components/project-workspace/PendingPlanPanel";
import { ProjectBottomPanel } from "../components/project-workspace/ProjectBottomPanel";
import { ProjectNavigator } from "../components/project-workspace/ProjectNavigator";
import { ProjectProperties } from "../components/project-workspace/ProjectProperties";
import { Button } from "../components/ui";
import { useUiStore } from "../store/uiStore";
import { auditFailureReason, openProject } from "../utils/ipc";
import type { Dataset, Project, TransformationResult } from "../utils/ipc";

// Part B: the real Table Repository → Project Workspace hand-off. On
// mount, this reads whatever Dataset the store's one-shot
// `handoffDataset` slot is carrying (set by Toolbar's
// table.load_into_project/table.create_project_from_table success
// paths) and consumes it immediately — nothing here re-reads it later,
// matching uiStore's own documented contract for this field.
//
// Stage 3 item 1: the active Dataset itself now lives in `uiStore`
// (`activeDataset`/`setActiveDataset`), not a local `useState` — see
// that field's own doc comment for the real defect this fixes
// (navigating to the Validation Ruleset Manager or Knowledge Repository
// Browser and back used to silently lose the selection, since both
// remount this component). A fresh handoff always overrides whatever
// was previously persisted, so switching Projects/Tables from the Table
// Repository still starts clean.
export function ProjectWorkspace() {
  const activeProjectId = useUiStore((s) => s.activeProjectId);
  const activeDataset = useUiStore((s) => s.activeDataset);
  const setActiveDataset = useUiStore((s) => s.setActiveDataset);
  const setActiveProject = useUiStore((s) => s.setActiveProject);
  const consumeHandoffDataset = useUiStore((s) => s.consumeHandoffDataset);
  const navigateToValidationRulesetManager = useUiStore((s) => s.navigateToValidationRulesetManager);

  const [project, setProject] = useState<Project | null>(null);
  const [sessionReportIds, setSessionReportIds] = useState<string[]>([]);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  // QA Round 2, R2: lifted here (not local to DatasetWorkspace) because
  // every one of the three actions that can produce this notice — a
  // direct transform (DatasetWorkspace), Apply Recipe (ProjectBottomPanel),
  // Run Plan (PendingPlanPanel) — sets the same `activeDataset`, which
  // already lives at this level, not inside any one of those panels.
  const [auditNotice, setAuditNotice] = useState<{ datasetId: string; reason: string } | null>(null);

  useEffect(() => {
    const handoff = consumeHandoffDataset();
    if (handoff) setActiveDataset(handoff);
    // Deliberately no dependency on consumeHandoffDataset/setActiveDataset:
    // this must run exactly once per mount of this screen (the hand-off
    // is one-shot by design), not on every re-render. When there is no
    // fresh handoff, `activeDataset` simply keeps whatever uiStore
    // already had — nothing to do here in that case.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reloadProject = useCallback(async (projectId: string) => {
    const result = await openProject(projectId);
    setProject(result);
  }, []);

  useEffect(() => {
    if (activeProjectId) reloadProject(activeProjectId);
  }, [activeProjectId, reloadProject]);

  // QA Round 1, F10/F11/F12: the single refresh pattern every Project-
  // mutating action goes through. `project` (dataset_ids, operation_log,
  // snapshots) is only ever fetched here, via `reloadProject` — no child
  // component owns or re-fetches it independently. Before this fix, only
  // `ProjectBottomPanel`'s own `onProjectRefresh` prop called this, and
  // only some of its own handlers actually called that prop — every
  // other real Project-mutating action (duplicate/transform/apply-recipe/
  // run-plan) had no way to ask for a refresh at all, so its already-
  // persisted effect (confirmed real: the Dataset and the Operation Log
  // entry both exist) stayed invisible until a Project switch forced
  // `reloadProject` to run again for an unrelated reason. One callback,
  // passed to every component with a Project-mutating action, called
  // once after that action's own success — not a timer, not a forced
  // reload of anything else.
  const refreshProject = useCallback(() => {
    if (activeProjectId) reloadProject(activeProjectId);
  }, [activeProjectId, reloadProject]);

  function handleSelectProject(projectId: string, projectName: string) {
    setActiveProject(projectId, projectName);
  }

  function handleDatasetChange(dataset: Dataset) {
    setActiveDataset(dataset);
  }

  // QA Round 2, R2: the one shared handler for every action that returns
  // a `TransformationResult` — sets the new active Dataset and, when the
  // Audit Report wasn't generated, the notice naming why, tagged with
  // the Dataset it belongs to so switching to an unrelated Dataset later
  // never shows a stale notice.
  function handleTransformationResult(result: TransformationResult) {
    setActiveDataset(result.dataset);
    const reason = auditFailureReason(result.audit_report);
    setAuditNotice(reason ? { datasetId: result.dataset.id, reason } : null);
  }

  function handleReportRegistered(reportId: string) {
    setSessionReportIds((prev) => (prev.includes(reportId) ? prev : [...prev, reportId]));
  }

  return (
    <div>
      <h1>Projects</h1>
      {/* Stage 5 item 2: "Back to Table Repository"/"Open Knowledge
         Repository" removed here — the app shell's persistent nav rail
         (Tables/Projects/Knowledge/Reports) already covers both, so a
         second in-page copy of the same navigation was redundant. The
         Validation Ruleset Manager entry point stays — it isn't one of
         the rail's 4 areas, and VALIDATION_DESIGN_SPEC.md §2.3
         explicitly names Project Workspace as one of its real entry
         points — restyled with the shared Button rather than removed. */}
      <Button testId="project.open_validation_ruleset_manager" variant="secondary" onClick={navigateToValidationRulesetManager}>
        Open Validation Ruleset Manager
      </Button>

      <div style={{ display: "flex", gap: "1rem" }}>
        <ProjectNavigator
          activeProjectId={activeProjectId}
          project={project}
          activeDatasetId={activeDataset?.id ?? null}
          activeDatasetName={activeDataset?.name ?? null}
          onSelectProject={handleSelectProject}
        />
        <DatasetWorkspace
          dataset={activeDataset}
          onDatasetChange={handleDatasetChange}
          onTransformationResult={handleTransformationResult}
          auditNotice={auditNotice}
          onOpenExportDialog={() => setExportDialogOpen(true)}
          onReportRegistered={handleReportRegistered}
          onProjectRefresh={refreshProject}
        />
        <div>
          <ProjectProperties project={project} />
          <PendingPlanPanel projectId={activeProjectId} dataset={activeDataset} onTransformationResult={handleTransformationResult} onProjectRefresh={refreshProject} />
        </div>
      </div>

      <ProjectBottomPanel
        project={project}
        activeDataset={activeDataset}
        sessionReportIds={sessionReportIds}
        onTransformationResult={handleTransformationResult}
        onProjectRefresh={refreshProject}
      />

      {exportDialogOpen && activeDataset && <ExportDatasetDialog dataset={activeDataset} onClose={() => setExportDialogOpen(false)} />}
    </div>
  );
}
