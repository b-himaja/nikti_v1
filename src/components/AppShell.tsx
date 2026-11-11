import type { ReactNode } from "react";

import { useUiStore } from "../store/uiStore";
import type { ActiveWorkspace } from "../store/uiStore";
import "./ui/ui.css";

interface NavArea {
  id: ActiveWorkspace;
  label: string;
  testId: string;
}

// Stage 5 item 2 (PROJECT_WORKSPACE_DESIGN_SPEC.md/TABLE_REPOSITORY_DESIGN_SPEC.md's
// shell framing): one persistent nav rail for the app's four real areas.
// "Reports" is included because a cross-project Report browser is
// presentation this stage can build from an existing command
// (`list_visible_reports`) — but that command was never wired to Tauri
// (only `list_archived_reports` was). Wiring a new IPC command is a
// backend change this UI-only stage's own rule says to stop and list
// rather than make silently — so the Reports area honestly says so
// (see ReportsWorkspace.tsx) instead of offering a browser it can't
// back with real data, the same "state what's missing, never fabricate
// availability" discipline this codebase already uses for the Data
// Dictionary Service.
const NAV_AREAS: NavArea[] = [
  { id: "table-repository", label: "Tables", testId: "nav-tables" },
  { id: "project", label: "Projects", testId: "nav-projects" },
  { id: "knowledge-repository-browser", label: "Knowledge", testId: "nav-knowledge" },
  { id: "reports", label: "Reports", testId: "nav-reports" },
];

function useNavigate(id: ActiveWorkspace): () => void {
  const navigateToTableRepository = useUiStore((s) => s.navigateToTableRepository);
  const navigateToKnowledgeRepositoryBrowser = useUiStore((s) => s.navigateToKnowledgeRepositoryBrowser);
  const navigateToReports = useUiStore((s) => s.navigateToReports);
  // "Projects": re-entering the area just re-shows whichever Project
  // was already active (`activeProjectId` persists in the store), the
  // same "return to where you left off" behavior the Manager/Knowledge
  // Browser's own "Back" already has — never resets the open Project.
  const navigateToProjectArea = () => useUiStore.setState({ activeWorkspace: "project" });
  switch (id) {
    case "table-repository":
      return navigateToTableRepository;
    case "knowledge-repository-browser":
      return navigateToKnowledgeRepositoryBrowser;
    case "reports":
      return navigateToReports;
    case "project":
      return navigateToProjectArea;
    default:
      return () => useUiStore.setState({ activeWorkspace: id });
  }
}

function NavRailItem({ area, active }: { area: NavArea; active: boolean }) {
  const navigate = useNavigate(area.id);
  return (
    <button type="button" className="app-rail__item" aria-current={active} data-testid={area.testId} onClick={navigate}>
      {area.label}
    </button>
  );
}

function Breadcrumbs() {
  const activeWorkspace = useUiStore((s) => s.activeWorkspace);
  const activeProjectName = useUiStore((s) => s.activeProjectName);
  const activeDataset = useUiStore((s) => s.activeDataset);

  const crumbs: string[] = [];
  if (activeWorkspace === "table-repository") crumbs.push("Tables");
  else if (activeWorkspace === "project") {
    crumbs.push("Projects");
    if (activeProjectName) crumbs.push(activeProjectName);
    if (activeDataset) crumbs.push(activeDataset.name);
  } else if (activeWorkspace === "knowledge-repository-browser") crumbs.push("Knowledge");
  else if (activeWorkspace === "reports") crumbs.push("Reports");
  else if (activeWorkspace === "validation-ruleset-manager") crumbs.push("Validation Ruleset Manager");
  else if (activeWorkspace === "analysis-ruleset-manager") crumbs.push("Analysis Ruleset Manager");

  return (
    <nav aria-label="Breadcrumb" className="app-breadcrumbs">
      {crumbs.map((c, i) => (
        <span key={i}>
          {i > 0 && <span aria-hidden="true"> / </span>}
          {c}
        </span>
      ))}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const activeWorkspace = useUiStore((s) => s.activeWorkspace);

  return (
    <div className="app-shell">
      <nav className="app-rail" aria-label="Main navigation">
        <div className="app-rail__brand">Nikti</div>
        <div className="app-rail__nav">
          {NAV_AREAS.map((area) => (
            <NavRailItem key={area.id} area={area} active={activeWorkspace === area.id} />
          ))}
        </div>
      </nav>
      <div className="app-main">
        {/* Stage 2A context, kept verbatim per the task's own rule
           ("keep the wording: data resets on restart") — only the visual
           treatment changes, from a large colored banner to a slim
           status line. */}
        <div role="status" aria-label="Prototype data notice" className="app-status-line">
          Prototype: all data is in-memory and resets when the app restarts. Nothing here is persisted to disk yet.
        </div>
        <Breadcrumbs />
        <div className="app-content">{children}</div>
      </div>
    </div>
  );
}
