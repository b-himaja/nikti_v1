import { useState } from "react";

import { loadPendingPlan, runPendingPlan, savePendingPlan } from "../../utils/ipc";
import type { Dataset, PendingTransformationPlan } from "../../utils/ipc";
import { formatTimestamp } from "../../utils/format";
import { Button, fieldControlClass, Panel, useToast } from "../ui";

interface Props {
  projectId: string | null;
  dataset: Dataset | null;
  onDatasetChange: (dataset: Dataset) => void;
  // QA Round 1, F10/F11/F12: only `handleRun` below actually mutates the
  // Project (a new Dataset, a new Operation Log entry) — `handleSave`/
  // `handleLoad` touch the separate PendingPlanRepository, not the
  // Project, so they don't call this.
  onProjectRefresh: () => void;
}

// `PendingTransformationPlan` (crates/nikti-core/src/types/
// pending_transformation_plan.rs) is a bare Working Object — it has NO
// `plan_state`/`definition_status` field, unlike the product spec's
// description of this panel. Only the fields the real Rust struct
// actually has are rendered below; nothing is fabricated to match the
// spec's wording.
export function PendingPlanPanel({ projectId, dataset, onDatasetChange, onProjectRefresh }: Props) {
  const [planName, setPlanName] = useState("");
  const [dropColumn, setDropColumn] = useState("");
  const [loadPlanId, setLoadPlanId] = useState("");
  const [plan, setPlan] = useState<PendingTransformationPlan | null>(null);
  const { show } = useToast();

  async function handleSave() {
    if (!projectId || !dataset) return;
    try {
      const saved = await savePendingPlan(projectId, dataset.id, planName, [{ DropColumns: { columns: [dropColumn] } }]);
      setPlan(saved);
      show(`Saved plan "${saved.name}".`);
    } catch (err) {
      show(String(err), "error");
    }
  }

  async function handleLoad() {
    try {
      const loaded = await loadPendingPlan(loadPlanId);
      setPlan(loaded);
      show(`Loaded plan "${loaded.name}".`);
    } catch (err) {
      show(String(err), "error");
    }
  }

  async function handleRun() {
    if (!plan) return;
    try {
      const updated = await runPendingPlan(plan.id);
      onDatasetChange(updated);
      onProjectRefresh();
      show(`Plan applied — new Dataset "${updated.name}" created.`);
    } catch (err) {
      show(String(err), "error");
    }
  }

  return (
    <section aria-label="Pending Plan Panel">
      <h2>Pending Plan</h2>

      <Panel title="Save Plan">
        <label>
          Name
          <input className={fieldControlClass} aria-label="name for pending_plan.save" value={planName} onChange={(e) => setPlanName(e.target.value)} />
        </label>
        <label>
          Column to drop
          <select className={fieldControlClass} aria-label="column for pending_plan.save" value={dropColumn} onChange={(e) => setDropColumn(e.target.value)}>
            <option value="">(select a column)</option>
            {(dataset?.schema.columns ?? []).map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <Button testId="pending_plan.save" disabled={!projectId || !dataset || !planName || !dropColumn} onClick={handleSave}>
          Save Plan
        </Button>
      </Panel>

      <Panel title="Load Plan">
        <label>
          Plan ID
          <input className={fieldControlClass} aria-label="plan_id for pending_plan.load" value={loadPlanId} onChange={(e) => setLoadPlanId(e.target.value)} />
        </label>
        <Button testId="pending_plan.load" disabled={!loadPlanId} onClick={handleLoad}>
          Load Plan
        </Button>
      </Panel>

      {plan && (
        // Stage 6 item 2: Run Plan now lives inside this panel with the
        // plan it would run, instead of floating below as a bare button
        // with no visual home.
        <Panel title="Loaded Plan">
          <dl aria-label="Loaded Pending Plan">
            <dt>ID</dt>
            <dd>{plan.id}</dd>
            <dt>Name</dt>
            <dd>{plan.name}</dd>
            <dt>Operations</dt>
            <dd>{plan.operations.length}</dd>
            <dt>Created</dt>
            <dd>{formatTimestamp(plan.created_at)}</dd>
          </dl>
          <Button testId="pending_plan.run" onClick={handleRun}>
            Run Plan
          </Button>
        </Panel>
      )}
      {!plan && (
        <Button testId="pending_plan.run" disabled>
          Run Plan
        </Button>
      )}
    </section>
  );
}
