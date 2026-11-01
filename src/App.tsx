import { useUiStore } from "./store/uiStore";
import { AnalysisRulesetManager } from "./workspaces/AnalysisRulesetManager";
import { KnowledgeRepositoryBrowser } from "./workspaces/KnowledgeRepositoryBrowser";
import { ProjectWorkspace } from "./workspaces/ProjectWorkspace";
import { TableRepositoryWorkspace } from "./workspaces/TableRepositoryWorkspace";
import { ValidationRulesetManager } from "./workspaces/ValidationRulesetManager";

// Part B of the Project Workspace UI wiring task: Table Repository's
// "Load into Project"/"Create Project from Table" actions now navigate
// here for real via `useUiStore`'s `activeWorkspace` — this is the first
// point where the two previously-separate workspaces are actually
// connected, not just individually reachable.
export function App() {
  const activeWorkspace = useUiStore((s) => s.activeWorkspace);
  return (
    <>
      {/* Stage 2A context: Phase 4 persistence stays deferred for this
         prototype — every repository here is the real `testing::InMemory*`
         implementation, not the frozen embedded-relational-store. This is
         a true, load-bearing fact about the running app, not decoration,
         so it is said plainly rather than left for a demo operator to
         discover the hard way. */}
      <div role="status" aria-label="Prototype data notice" style={{ background: "#fff3cd", color: "#664d03", padding: "0.5rem 1rem", fontSize: "0.9rem" }}>
        Prototype: all data is in-memory and resets when the app restarts. Nothing here is persisted to disk yet.
      </div>
      {activeWorkspace === "validation-ruleset-manager" ? (
        <ValidationRulesetManager />
      ) : activeWorkspace === "analysis-ruleset-manager" ? (
        <AnalysisRulesetManager />
      ) : activeWorkspace === "knowledge-repository-browser" ? (
        <KnowledgeRepositoryBrowser />
      ) : activeWorkspace === "project" ? (
        <ProjectWorkspace />
      ) : (
        <TableRepositoryWorkspace />
      )}
    </>
  );
}
