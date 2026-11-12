import type { Project } from "../../utils/ipc";
import { formatTimestamp } from "../../utils/format";
import { EmptyState, IdChip, Panel } from "../ui";

interface Props {
  project: Project | null;
}

// Secondary panel — read-only Project metadata, same "reflect the
// object, decide nothing" discipline as Table Repository's
// TableSummary/TableInformationInspector. `Project` is a working object
// (INV-003), not evidence — but this panel still renders it read-only;
// mutation happens only through the real commands elsewhere, never a
// field edited in place here.
export function ProjectProperties({ project }: Props) {
  if (!project) {
    return (
      <aside aria-label="Project Properties">
        <EmptyState title="No project open." description="Select a Project from the Project Navigator, or create one from the Table Repository." />
      </aside>
    );
  }

  return (
    <aside aria-label="Project Properties">
      <Panel title="Project Properties">
        <dl>
          <dt>ID</dt>
          <dd>
            <IdChip value={project.id} />
          </dd>
          <dt>Name</dt>
          <dd>{project.name}</dd>
          <dt>Created at</dt>
          <dd>{formatTimestamp(project.created_at)}</dd>
          <dt>Datasets</dt>
          <dd className="mono">{project.dataset_ids.length}</dd>
          <dt>Operation Log entries</dt>
          <dd className="mono">{project.operation_log.entries.length}</dd>
        </dl>
      </Panel>
    </aside>
  );
}
