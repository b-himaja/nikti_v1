import { useCallback, useEffect, useState } from "react";

import { DatasetWorkspace } from "../components/project-workspace/DatasetWorkspace";
import { ExportDatasetDialog } from "../components/project-workspace/ExportDatasetDialog";
import { PendingPlanPanel } from "../components/project-workspace/PendingPlanPanel";
import { ProjectBottomPanel } from "../components/project-workspace/ProjectBottomPanel";
import { ProjectNavigator } from "../components/project-workspace/ProjectNavigator";
import { ProjectProperties } from "../components/project-workspace/ProjectProperties";
import { useUiStore } from "../store/uiStore";
import { openProject } from "../utils/ipc";
import type { Dataset, Project } from "../utils/ipc";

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
  const consumeHandoffDataset = useUiStore((s) => s.consumeHandoffDataset);
  const navigateToTableRepository = useUiStore((s) => s.navigateToTableRepository);
  const navigateToValidationRulesetManager = useUiStore((s) => s.navigateToValidationRulesetManager);
  const navigateToKnowledgeRepositoryBrowser = useUiStore((s) => s.navigateToKnowledgeRepositoryBrowser);

  const [project, setProject] = useState<Project | null>(null);
  const [sessionReportIds, setSessionReportIds] = useState<string[]>([]);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);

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

  function handleSelectProject(projectId: string) {
    useUiStore.setState({ activeProjectId: projectId });
  }

  function handleDatasetChange(dataset: Dataset) {
    setActiveDataset(dataset);
  }

  function handleReportRegistered(reportId: string) {
    setSessionReportIds((prev) => (prev.includes(reportId) ? prev : [...prev, reportId]));
  }

  return (
    <div>
      <h1>Project Workspace</h1>
      <button type="button" onClick={navigateToTableRepository}>
        Back to Table Repository
      </button>
      {/* Stage 2B item 4: VALIDATION_DESIGN_SPEC.md §2.3's "Project
         Workspace" entry point — visible from the main screen, so this
         also serves as "the navigation" generic entry. */}
      <button type="button" onClick={navigateToValidationRulesetManager}>
        Open Validation Ruleset Manager
      </button>
      {/* Stage 2B item 5: the Knowledge Repository browser's own entry
         point — another VALIDATION_DESIGN_SPEC.md §2.3 "Project
         Workspace" location, same reasoning as the Manager button above. */}
      <button type="button" onClick={navigateToKnowledgeRepositoryBrowser}>
        Open Knowledge Repository
      </button>

      <div style={{ display: "flex", gap: "1rem" }}>
        <ProjectNavigator activeProjectId={activeProjectId} project={project} activeDatasetId={activeDataset?.id ?? null} onSelectProject={handleSelectProject} />
        <DatasetWorkspace dataset={activeDataset} onDatasetChange={handleDatasetChange} onOpenExportDialog={() => setExportDialogOpen(true)} onReportRegistered={handleReportRegistered} />
        <div>
          <ProjectProperties project={project} />
          <PendingPlanPanel projectId={activeProjectId} dataset={activeDataset} onDatasetChange={handleDatasetChange} />
        </div>
      </div>

      <ProjectBottomPanel
        project={project}
        activeDataset={activeDataset}
        sessionReportIds={sessionReportIds}
        onDatasetChange={handleDatasetChange}
        onProjectRefresh={() => activeProjectId && reloadProject(activeProjectId)}
      />

      {exportDialogOpen && activeDataset && <ExportDatasetDialog dataset={activeDataset} onClose={() => setExportDialogOpen(false)} />}
    </div>
  );
}
