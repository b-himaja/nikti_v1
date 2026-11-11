import { AppShell } from "./components/AppShell";
import { useUiStore } from "./store/uiStore";
import { AnalysisRulesetManager } from "./workspaces/AnalysisRulesetManager";
import { KnowledgeRepositoryBrowser } from "./workspaces/KnowledgeRepositoryBrowser";
import { ProjectWorkspace } from "./workspaces/ProjectWorkspace";
import { ReportsWorkspace } from "./workspaces/ReportsWorkspace";
import { TableRepositoryWorkspace } from "./workspaces/TableRepositoryWorkspace";
import { ValidationRulesetManager } from "./workspaces/ValidationRulesetManager";

// Part B of the Project Workspace UI wiring task: Table Repository's
// "Load into Project"/"Create Project from Table" actions now navigate
// here for real via `useUiStore`'s `activeWorkspace` — this is the first
// point where the two previously-separate workspaces are actually
// connected, not just individually reachable.
//
// Stage 5 item 2: the prototype banner/nav now live in the shared
// `AppShell` (persistent nav rail + slim status line + breadcrumbs),
// wrapping whichever workspace `activeWorkspace` selects — this
// component's own job is still just that one switch, unchanged in kind.
export function App() {
  const activeWorkspace = useUiStore((s) => s.activeWorkspace);
  return (
    <AppShell>
      {activeWorkspace === "validation-ruleset-manager" ? (
        <ValidationRulesetManager />
      ) : activeWorkspace === "analysis-ruleset-manager" ? (
        <AnalysisRulesetManager />
      ) : activeWorkspace === "knowledge-repository-browser" ? (
        <KnowledgeRepositoryBrowser />
      ) : activeWorkspace === "project" ? (
        <ProjectWorkspace />
      ) : activeWorkspace === "reports" ? (
        <ReportsWorkspace />
      ) : (
        <TableRepositoryWorkspace />
      )}
    </AppShell>
  );
}
