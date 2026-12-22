import { useEffect, useState } from "react";

import { createProject, listProjects } from "../../utils/ipc";
import type { Project, ProjectSummary } from "../../utils/ipc";
import { Button, fieldControlClass, useToast, usePendingGuard } from "../ui";

// Stage 5b item 1: no command backs either section yet (see the doc
// comment below) — hidden from the demo build rather than shown as a
// dev-facing "no command exists yet" message.
const SHOW_UNIMPLEMENTED_SECTIONS = false;

interface Props {
  activeProjectId: string | null;
  project: Project | null;
  activeDatasetId: string | null;
  // Stage 5b item 5: the one Dataset name this component can honestly
  // show — the Dataset actually open right now (see this file's own
  // doc comment on `dataset_ids` for why every other id in the list
  // can't be resolved to a name the same way).
  activeDatasetName: string | null;
  onSelectProject: (projectId: string, projectName: string) => void;
}

// Left panel — Project Navigator (per the product spec's own naming,
// not "Explorer"). Lists Projects via list_projects; opening the
// selected one (open_project) is the parent's job — one place fetches
// full Project detail, this component only lists and selects.
//
// "Recipe references" and "Supporting Objects" are part of the product
// spec's own section list for this panel, but no command anywhere
// returns either concept for a Project — `Project` (project.rs) carries
// only `dataset_ids`, nothing recipe- or supporting-object-shaped.
// Rather than invent client-side data to fill those sections, or show a
// developer-facing "no command exists yet" message in the demo build
// (Stage 5b item 1), they stay in the component, gated behind
// SHOW_UNIMPLEMENTED_SECTIONS, so the real section markup is ready the
// moment a command exists for either concept without a redesign.
//
// A Project's Datasets are listed by id only: `Project` carries
// `dataset_ids: string[]`, and no command resolves an arbitrary id into
// full Dataset detail (only actions that themselves construct/return a
// fresh Dataset — load_table_as_dataset, duplicate_dataset,
// transform_dataset, apply_recipe, run_pending_plan — ever produce one).
// So these rows are informational, not independently clickable — the
// active Dataset shown in DatasetWorkspace is only ever one this session
// actually obtained via one of those real commands (see
// `uiStore.handoffDataset`'s own doc comment for the same gap).
export function ProjectNavigator({ activeProjectId, project, activeDatasetId, activeDatasetName, onSelectProject }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [newProjectName, setNewProjectName] = useState("");
  const { show } = useToast();
  // QA Round 2, R1: same guard pattern — this is the exact control R1
  // reproduced the double-Project defect against.
  const { busy, guard } = usePendingGuard();

  useEffect(() => {
    let cancelled = false;
    listProjects().then((result) => {
      if (!cancelled) setProjects(result);
    });
    return () => {
      cancelled = true;
    };
  }, [activeProjectId]);

  // QA Round 1, F9: the real, fully-implemented `create_project` command
  // had no caller anywhere in the running app (`CommandLayerCheck.tsx`'s
  // own "not yet implemented" placeholder is stale and is never mounted
  // by `App.tsx`) — this is the one standalone "create a blank Project"
  // entry point, independent of already having a Table selected (unlike
  // `table.create_project_from_table`). Selecting the created Project
  // reuses `onSelectProject`, whose own `activeProjectId` change is what
  // makes the effect above re-fetch `listProjects()` and show it — no
  // second refresh mechanism invented for this.
  async function handleCreateProject() {
    if (!newProjectName) return;
    await guard(async () => {
      try {
        const created = await createProject(newProjectName);
        setNewProjectName("");
        onSelectProject(created.id, created.name);
        show(`Created Project "${created.name}".`);
      } catch (err) {
        show(String(err), "error");
      }
    });
  }

  return (
    <nav aria-label="Project Navigator">
      <h2>Project Navigator</h2>

      <section aria-label="Projects">
        <h3>Projects</h3>
        <ul>
          {projects.map((p) => (
            <li key={p.project_id}>
              <button type="button" aria-current={p.project_id === activeProjectId} onClick={() => onSelectProject(p.project_id, p.name)}>
                {p.name}
              </button>
            </li>
          ))}
        </ul>
        <label>
          New Project name
          <input className={fieldControlClass} aria-label="Name for project.create" value={newProjectName} onChange={(e) => setNewProjectName(e.target.value)} />
        </label>
        <Button testId="project.create" disabled={!newProjectName || busy} onClick={handleCreateProject}>
          New Project
        </Button>
      </section>

      <section aria-label="Datasets">
        <h3>Datasets</h3>
        {!project && <p>No project open.</p>}
        {project && project.dataset_ids.length === 0 && <p>No Datasets yet.</p>}
        {project && project.dataset_ids.length > 0 && (
          <ul>
            {project.dataset_ids.map((id) => (
              <li key={id} aria-current={id === activeDatasetId}>
                {id === activeDatasetId && activeDatasetName ? activeDatasetName : id}
              </li>
            ))}
          </ul>
        )}
      </section>

      {SHOW_UNIMPLEMENTED_SECTIONS && (
        <section aria-label="Recipe References">
          <h3>Recipe References</h3>
          <p>Not available — no command exists yet to list a Project's Recipe references.</p>
        </section>
      )}

      {SHOW_UNIMPLEMENTED_SECTIONS && (
        <section aria-label="Supporting Objects">
          <h3>Supporting Objects</h3>
          <p>Not available — no command exists yet for Supporting Objects.</p>
        </section>
      )}
    </nav>
  );
}
