import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeDataset, makeProject } from "../test/fixtures";
import { useUiStore } from "../store/uiStore";
import { ToastProvider } from "../components/ui";
import { ProjectWorkspace } from "./ProjectWorkspace";

// Stage 5 item 3: DatasetWorkspace/ProjectBottomPanel call `useToast()` —
// the same real ancestor every actual caller gets from main.tsx.
function renderProjectWorkspace() {
  return render(
    <ToastProvider>
      <ProjectWorkspace />
    </ToastProvider>,
  );
}

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

// `cleanup()` MUST run before the store is reset: this screen's
// children (ProjectNavigator) subscribe to store state directly, so
// resetting the store while the previous test's tree is still mounted
// triggers a real re-render and a fresh `listProjects()` call — against
// a mock `afterEach` is about to reset out from under it. Unmount first,
// same as React Testing Library's own automatic cleanup would
// eventually do, just not late enough relative to the store reset here.
afterEach(() => {
  cleanup();
  invokeMock.mockReset();
  useUiStore.setState({ activeWorkspace: "table-repository", activeProjectId: null, handoffDataset: null, activeDataset: null });
});

// Part B, the specific thing the second status audit flagged as
// unverified: Table Repository and Project Workspace each individually
// tested clean, but nothing had ever proven the hand-off between them
// actually lands on the correct, newly-created Dataset once mounted.
// This test starts from exactly the state Toolbar's
// table.load_into_project/table.create_project_from_table success path
// leaves the store in (see Toolbar.test.tsx for the other half — that
// the store gets set correctly), then mounts the real ProjectWorkspace
// on top of it and confirms it reads and displays that exact Dataset.
describe("ProjectWorkspace — Part B hand-off", () => {
  it("on mount, consumes the store's handoffDataset and renders it in DatasetWorkspace — not a placeholder, not empty", async () => {
    const dataset = makeDataset({ id: "d-handoff", project_id: "p1", name: "orders-from-handoff" });
    const project = makeProject({ id: "p1", name: "Orders Project", dataset_ids: ["d-handoff"] });
    useUiStore.setState({ activeWorkspace: "project", activeProjectId: "p1", handoffDataset: dataset });

    invokeMock.mockImplementation((command: string) => {
      if (command === "open_project") return Promise.resolve(project);
      if (command === "list_projects" || command === "list_pending_plans") return Promise.resolve([]);
      // DatasetWorkspace (mounted inside here once the hand-off Dataset
      // renders) populates its Validation/Analysis Ruleset pickers on
      // mount too — not under test here, just needs real arrays, not
      // undefined.
      if (command === "list_validation_rulesets" || command === "list_analysis_rulesets") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });

    renderProjectWorkspace();

    // The exact handed-off Dataset's real name, not a guessed/default
    // one and not the old "(placeholder)" heading.
    expect(await screen.findByRole("heading", { name: "orders-from-handoff", level: 2 })).toBeInTheDocument();
    expect(screen.queryByText(/placeholder/i)).not.toBeInTheDocument();

    // One-shot: consumed immediately, never re-readable afterward.
    expect(useUiStore.getState().handoffDataset).toBeNull();

    // The real Project this activeProjectId resolves to was also
    // fetched for real (open_project), not left null.
    expect(await screen.findByText("Orders Project")).toBeInTheDocument();

    // Let ProjectNavigator's own independent list_projects effect chain
    // settle too before the test ends.
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("list_projects", {}));
  });

  it("with no hand-off pending (e.g. a direct navigation), shows the real empty state rather than crashing or fabricating a Dataset", async () => {
    invokeMock.mockResolvedValue([]);
    renderProjectWorkspace();
    expect(screen.getByText(/No Dataset selected/)).toBeInTheDocument();
    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("list_projects", {}));
  });

  // Stage 3 item 1: real defect found via the genuine WebDriver E2E run
  // — navigating to the Validation Ruleset Manager (or Knowledge
  // Repository Browser) and back used to silently lose the active
  // Dataset, since it lived in this component's own `useState`, reset on
  // every remount. This proves the fix: with no fresh handoff pending
  // (the real situation on a Manager->Back remount) but a persisted
  // uiStore `activeDataset` from before the round trip, the Dataset is
  // still shown — not the empty state.
  it("with no hand-off pending but a persisted uiStore activeDataset (e.g. returning from the Validation Ruleset Manager), the Dataset survives the remount", async () => {
    const dataset = makeDataset({ id: "d-persisted", project_id: "p1", name: "orders-survived-remount" });
    const project = makeProject({ id: "p1", name: "Orders Project", dataset_ids: ["d-persisted"] });
    useUiStore.setState({ activeWorkspace: "project", activeProjectId: "p1", handoffDataset: null, activeDataset: dataset });

    invokeMock.mockImplementation((command: string) => {
      if (command === "open_project") return Promise.resolve(project);
      if (command === "list_projects" || command === "list_pending_plans") return Promise.resolve([]);
      if (command === "list_validation_rulesets" || command === "list_analysis_rulesets") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });

    renderProjectWorkspace();

    expect(await screen.findByRole("heading", { name: "orders-survived-remount", level: 2 })).toBeInTheDocument();
    expect(screen.queryByText(/No Dataset selected/)).not.toBeInTheDocument();
  });
});

// QA Round 2, R2 item 4: proves the SUCCESS half of the Audit Report
// fix end-to-end — a real transform's `Generated` outcome reaches the
// Dataset's Reports tab (ProjectBottomPanel's "Dataset Reports") with no
// navigation at all: this mounts the real ProjectWorkspace exactly once,
// clicks the transform button, then switches tabs on the same still-
// mounted tree — never a remount, never a `rerender` standing in for a
// screen change.
describe("ProjectWorkspace — QA Round 2, R2: Audit Report success is visible with no navigation", () => {
  it("a successful transform's Generated Audit Report appears in the Dataset Reports tab without leaving this screen", async () => {
    const dataset = makeDataset({ id: "d1", project_id: "p1", name: "orders", schema: { columns: [{ name: "id", data_type: "Int64" }, { name: "amount", data_type: "Float64" }] }, report_refs: [] });
    const project = makeProject({ id: "p1", name: "Orders Project", dataset_ids: ["d1"] });
    const updatedDataset = makeDataset({ id: "d2", project_id: "p1", name: "orders", schema: { columns: [{ name: "id", data_type: "Int64" }] }, report_refs: ["audit-1"] });
    useUiStore.setState({ activeWorkspace: "project", activeProjectId: "p1", handoffDataset: null, activeDataset: dataset });

    invokeMock.mockImplementation((command: string) => {
      if (command === "open_project") return Promise.resolve(project);
      if (command === "transform_dataset") return Promise.resolve({ dataset: updatedDataset, audit_report: { Generated: { report_id: "audit-1" } } });
      if (command === "list_projects" || command === "list_pending_plans" || command === "list_recipes" || command === "list_recipe_versions") return Promise.resolve([]);
      if (command === "list_validation_rulesets" || command === "list_analysis_rulesets") return Promise.resolve([]);
      // `open_report` (the Dataset Reports tab's metadata lookup for a
      // title/kind) deliberately left unmocked — the tab's own documented
      // fallback for an id it can't resolve is to show the bare id, which
      // is exactly what this test asserts on.
      return Promise.resolve(undefined);
    });

    renderProjectWorkspace();
    expect(await screen.findByRole("heading", { name: "orders", level: 2 })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Column for dataset.transform.drop_column"), { target: { value: "amount" } });
    fireEvent.click(screen.getByTestId("dataset.transform.drop_column"));
    await screen.findByText('Dropped column "amount".');

    // Same mounted tree throughout — a tab click, never a route change.
    fireEvent.click(screen.getByRole("tab", { name: "Dataset Reports" }));
    expect(await screen.findByText("audit-1")).toBeInTheDocument();
  });
});
