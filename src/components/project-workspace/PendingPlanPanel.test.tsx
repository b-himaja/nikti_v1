import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeDataset, makePendingPlan } from "../../test/fixtures";
import { ToastProvider } from "../ui";
import { PendingPlanPanel } from "./PendingPlanPanel";
import type { ComponentProps } from "react";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

// QA Round 1, F14: every render now triggers a mount-time
// `list_pending_plans` call (the real list replacing the old blind
// plan_id box) — every test needs a baseline response for it,
// command-name-keyed so it's never consumed by whichever call happens
// to resolve first (same reasoning as Toolbar.test.tsx's own helper).
function mockInvoke(responses: Record<string, unknown>) {
  invokeMock.mockImplementation((command: string) => {
    if (command in responses) return Promise.resolve(responses[command]);
    if (command === "list_pending_plans") return Promise.resolve([]);
    return Promise.resolve(undefined);
  });
}

afterEach(() => {
  invokeMock.mockReset();
});

// Stage 5 item 3: PendingPlanPanel now calls `useToast()`.
function renderPanel(props: ComponentProps<typeof PendingPlanPanel>) {
  return render(
    <ToastProvider>
      <PendingPlanPanel {...props} />
    </ToastProvider>,
  );
}

describe("PendingPlanPanel", () => {
  it("pending_plan.save dispatches save_pending_plan with the real args, renders only fields the real PendingTransformationPlan struct has, and the saved plan appears in the list with no navigation", async () => {
    const dataset = makeDataset({ id: "d1", schema: { columns: [{ name: "amount", data_type: "Float64" }] } });
    const saved = makePendingPlan({ id: "plan-1", name: "my plan" });
    mockInvoke({ save_pending_plan: saved });

    renderPanel({ projectId: "p1", dataset, onDatasetChange: () => {}, onProjectRefresh: () => {} });
    fireEvent.change(screen.getByLabelText("name for pending_plan.save"), { target: { value: "my plan" } });
    fireEvent.change(screen.getByLabelText("column for pending_plan.save"), { target: { value: "amount" } });
    fireEvent.click(screen.getByTestId("pending_plan.save"));

    expect(invokeMock).toHaveBeenCalledWith("save_pending_plan", { projectId: "p1", datasetId: "d1", name: "my plan", operations: [{ DropColumns: { columns: ["amount"] } }] });
    const dl = await screen.findByLabelText("Loaded Pending Plan");
    expect(dl).toHaveTextContent("plan-1");
    expect(dl).not.toHaveTextContent("plan_state");
    expect(dl).not.toHaveTextContent("definition_status");
    expect(await screen.findByText('Saved plan "my plan".')).toBeInTheDocument();
    // QA Round 1, F14: no navigation anywhere in this test — the saved
    // plan shows up in the Saved Plans list immediately (alongside the
    // Toast and the Loaded Plan panel, both of which legitimately show
    // the same name too).
    const savedPlansList = await screen.findByLabelText("Saved Pending Plans");
    expect(savedPlansList).toHaveTextContent("my plan");
  });

  it("lists this Project's real saved plans (no more blind plan_id box) and Load dispatches load_pending_plan for the clicked row, then Run Plan dispatches run_pending_plan and reports the real returned Dataset", async () => {
    const plan = makePendingPlan({ id: "plan-1", name: "drop amount" });
    const updated = makeDataset({ id: "d2", name: "after-plan" });
    mockInvoke({ list_pending_plans: [plan], load_pending_plan: plan });
    const onDatasetChange = vi.fn();
    const onProjectRefresh = vi.fn();

    renderPanel({ projectId: "p1", dataset: makeDataset(), onDatasetChange, onProjectRefresh });
    expect(invokeMock).toHaveBeenCalledWith("list_pending_plans", { projectId: "p1" });

    await screen.findByText(/drop amount/);
    fireEvent.click(screen.getByTestId("pending_plan.load"));
    await screen.findByLabelText("Loaded Pending Plan");
    expect(invokeMock).toHaveBeenCalledWith("load_pending_plan", { planId: "plan-1" });

    mockInvoke({ list_pending_plans: [plan], run_pending_plan: updated });
    fireEvent.click(screen.getByTestId("pending_plan.run"));
    expect(invokeMock).toHaveBeenCalledWith("run_pending_plan", { planId: "plan-1" });
    await waitFor(() => expect(onDatasetChange).toHaveBeenCalledWith(updated));
    // QA Round 1, F10/F11/F12: running a plan mutates the Project (a
    // new Dataset, a new Operation Log entry) — must refresh it.
    expect(onProjectRefresh).toHaveBeenCalled();
  });

  it("shows 'No saved plans yet.' when the Project has none, never a blind id box", async () => {
    mockInvoke({ list_pending_plans: [] });
    renderPanel({ projectId: "p1", dataset: makeDataset(), onDatasetChange: () => {}, onProjectRefresh: () => {} });
    expect(await screen.findByText("No saved plans yet.")).toBeInTheDocument();
    expect(screen.queryByLabelText(/plan_id/)).not.toBeInTheDocument();
  });

  it("pending_plan.run is disabled until a plan is loaded or saved", async () => {
    mockInvoke({ list_pending_plans: [] });
    renderPanel({ projectId: "p1", dataset: makeDataset(), onDatasetChange: () => {}, onProjectRefresh: () => {} });
    expect(screen.getByTestId("pending_plan.run")).toHaveProperty("disabled", true);
  });

  // Stage 6 item 2: readable labels, not raw plan_id/"column to drop",
  // and Run Plan lives inside a real panel once a plan is loaded,
  // rather than floating below as a bare, homeless button.
  it("shows readable field labels and places Run Plan inside the Loaded Plan panel, with a human date", async () => {
    const plan = makePendingPlan({ id: "plan-1", name: "drop amount", created_at: 1_700_000_000_000 });
    mockInvoke({ list_pending_plans: [plan], load_pending_plan: plan });
    renderPanel({ projectId: "p1", dataset: makeDataset(), onDatasetChange: () => {}, onProjectRefresh: () => {} });

    expect(screen.getByText("Name")).toBeInTheDocument();
    expect(screen.getByText("Column to drop")).toBeInTheDocument();
    expect(screen.queryByText("plan_id")).not.toBeInTheDocument();
    expect(screen.queryByText("column to drop")).not.toBeInTheDocument();

    await screen.findByText(/drop amount/);
    fireEvent.click(screen.getByTestId("pending_plan.load"));

    const panel = await screen.findByLabelText("Loaded Plan");
    expect(panel).toContainElement(screen.getByTestId("pending_plan.run"));
    expect(screen.queryByText("1700000000000")).not.toBeInTheDocument();
  });
});
