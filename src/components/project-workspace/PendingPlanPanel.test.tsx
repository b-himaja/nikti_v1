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
  it("pending_plan.save dispatches save_pending_plan with the real args and renders only fields the real PendingTransformationPlan struct has (no fabricated plan_state/definition_status)", async () => {
    const dataset = makeDataset({ id: "d1", schema: { columns: [{ name: "amount", data_type: "Float64" }] } });
    const saved = makePendingPlan({ id: "plan-1", name: "my plan" });
    invokeMock.mockResolvedValueOnce(saved);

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
  });

  it("pending_plan.load dispatches load_pending_plan, then pending_plan.run dispatches run_pending_plan and reports the real returned Dataset", async () => {
    const plan = makePendingPlan({ id: "plan-1" });
    const updated = makeDataset({ id: "d2", name: "after-plan" });
    invokeMock.mockResolvedValueOnce(plan);
    const onDatasetChange = vi.fn();
    const onProjectRefresh = vi.fn();

    renderPanel({ projectId: "p1", dataset: makeDataset(), onDatasetChange, onProjectRefresh });
    fireEvent.change(screen.getByLabelText("plan_id for pending_plan.load"), { target: { value: "plan-1" } });
    fireEvent.click(screen.getByTestId("pending_plan.load"));
    await screen.findByLabelText("Loaded Pending Plan");
    expect(invokeMock).toHaveBeenCalledWith("load_pending_plan", { planId: "plan-1" });

    invokeMock.mockResolvedValueOnce(updated);
    fireEvent.click(screen.getByTestId("pending_plan.run"));
    expect(invokeMock).toHaveBeenCalledWith("run_pending_plan", { planId: "plan-1" });
    await waitFor(() => expect(onDatasetChange).toHaveBeenCalledWith(updated));
    // QA Round 1, F10/F11/F12: running a plan mutates the Project (a
    // new Dataset, a new Operation Log entry) — must refresh it.
    expect(onProjectRefresh).toHaveBeenCalled();
  });

  it("pending_plan.run is disabled until a plan is loaded or saved", () => {
    renderPanel({ projectId: "p1", dataset: makeDataset(), onDatasetChange: () => {}, onProjectRefresh: () => {} });
    expect(screen.getByTestId("pending_plan.run")).toHaveProperty("disabled", true);
  });

  // Stage 6 item 2: readable labels, not raw plan_id/"column to drop",
  // and Run Plan lives inside a real panel once a plan is loaded,
  // rather than floating below as a bare, homeless button.
  it("shows readable field labels and places Run Plan inside the Loaded Plan panel, with a human date", async () => {
    const plan = makePendingPlan({ id: "plan-1", created_at: 1_700_000_000_000 });
    invokeMock.mockResolvedValueOnce(plan);
    renderPanel({ projectId: "p1", dataset: makeDataset(), onDatasetChange: () => {}, onProjectRefresh: () => {} });

    expect(screen.getByText("Name")).toBeInTheDocument();
    expect(screen.getByText("Column to drop")).toBeInTheDocument();
    expect(screen.getByText("Plan ID")).toBeInTheDocument();
    expect(screen.queryByText("plan_id")).not.toBeInTheDocument();
    expect(screen.queryByText("column to drop")).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("plan_id for pending_plan.load"), { target: { value: "plan-1" } });
    fireEvent.click(screen.getByTestId("pending_plan.load"));

    const panel = await screen.findByLabelText("Loaded Plan");
    expect(panel).toContainElement(screen.getByTestId("pending_plan.run"));
    expect(screen.queryByText("1700000000000")).not.toBeInTheDocument();
  });
});
