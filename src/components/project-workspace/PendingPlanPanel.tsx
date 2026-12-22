import { useEffect, useState } from "react";

import { listPendingPlans, loadPendingPlan, runPendingPlan, savePendingPlan } from "../../utils/ipc";
import type { Dataset, PendingTransformationPlan, TransformationResult } from "../../utils/ipc";
import { formatTimestamp } from "../../utils/format";
import { Button, fieldControlClass, IdChip, Panel, useToast, usePendingGuard } from "../ui";

interface Props {
  projectId: string | null;
  dataset: Dataset | null;
  // QA Round 2, R2: Run Plan now returns a `TransformationResult`, same
  // shared handler DatasetWorkspace/ProjectBottomPanel use, so the
  // Audit Report notice appears regardless of which panel ran it.
  onTransformationResult: (result: TransformationResult) => void;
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
export function PendingPlanPanel({ projectId, dataset, onTransformationResult, onProjectRefresh }: Props) {
  const [planName, setPlanName] = useState("");
  const [dropColumn, setDropColumn] = useState("");
  const [plans, setPlans] = useState<PendingTransformationPlan[]>([]);
  const [plan, setPlan] = useState<PendingTransformationPlan | null>(null);
  const { show } = useToast();
  // QA Round 2, R1: same guard pattern as the other panels — Save,
  // Load, and Run each independently lacked an in-flight guard.
  const { busy, guard } = usePendingGuard();

  // QA Round 1, F14: the real list this Project's saved plans — the
  // blind plan_id text box this replaced required already knowing an id
  // with no way to find one. Re-fetched on project change only; Save
  // below adds its own result locally rather than re-fetching, same
  // "the command's own return value is enough" pattern already used
  // throughout this codebase (e.g. recipe duplication).
  useEffect(() => {
    if (!projectId) {
      setPlans([]);
      return;
    }
    let cancelled = false;
    listPendingPlans(projectId).then((result) => {
      if (!cancelled) setPlans(result);
    });
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  async function handleSave() {
    if (!projectId || !dataset) return;
    await guard(async () => {
      try {
        const saved = await savePendingPlan(projectId, dataset.id, planName, [{ DropColumns: { columns: [dropColumn] } }]);
        setPlan(saved);
        setPlans((prev) => [...prev, saved]);
        setPlanName("");
        show(`Saved plan "${saved.name}".`);
      } catch (err) {
        show(String(err), "error");
      }
    });
  }

  async function handleLoad(planId: string) {
    await guard(async () => {
      try {
        const loaded = await loadPendingPlan(planId);
        setPlan(loaded);
        show(`Loaded plan "${loaded.name}".`);
      } catch (err) {
        show(String(err), "error");
      }
    });
  }

  async function handleRun() {
    if (!plan) return;
    await guard(async () => {
      try {
        const result = await runPendingPlan(plan.id);
        onTransformationResult(result);
        onProjectRefresh();
        show(`Plan applied — new Dataset "${result.dataset.name}" created.`);
      } catch (err) {
        show(String(err), "error");
      }
    });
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
        <Button testId="pending_plan.save" disabled={!projectId || !dataset || !planName || !dropColumn || busy} onClick={handleSave}>
          Save Plan
        </Button>
      </Panel>

      <Panel title="Saved Plans">
        {plans.length === 0 && <p>No saved plans yet.</p>}
        {plans.length > 0 && (
          <ul aria-label="Saved Pending Plans">
            {plans.map((p) => (
              <li key={p.id}>
                {p.name} — {formatTimestamp(p.created_at)} <IdChip value={p.id} label="id" />
                <Button testId="pending_plan.load" disabled={busy} onClick={() => handleLoad(p.id)}>
                  Load
                </Button>
              </li>
            ))}
          </ul>
        )}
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
          <Button testId="pending_plan.run" disabled={busy} onClick={handleRun}>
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
