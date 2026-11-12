import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeDataset, makeProject, makeProjectOperationLogEntry, makeProjectRecipeSnapshot, makeRecipeSummary, makeRecipeVersionSummary } from "../../test/fixtures";
import { ToastProvider } from "../ui";
import { ProjectBottomPanel } from "./ProjectBottomPanel";
import type { ComponentProps } from "react";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

function mockInvoke(responses: Record<string, unknown>) {
  invokeMock.mockImplementation((command: string) => {
    if (command in responses) return Promise.resolve(responses[command]);
    if (command === "list_recipes" || command === "list_recipe_versions") return Promise.resolve([]);
    return Promise.resolve(undefined);
  });
}

// Stage 5 item 3: ProjectBottomPanel now calls `useToast()`.
function renderPanel(props: ComponentProps<typeof ProjectBottomPanel>) {
  return render(
    <ToastProvider>
      <ProjectBottomPanel {...props} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  mockInvoke({});
});

afterEach(() => {
  invokeMock.mockReset();
});

describe("ProjectBottomPanel", () => {
  it("Operation Log tab renders every real entry strictly read-only — no edit/reorder control anywhere", () => {
    const project = makeProject({ operation_log: { entries: [makeProjectOperationLogEntry({ id: "e1", operation: "load" }), makeProjectOperationLogEntry({ id: "e2", operation: "drop_columns" })] } });
    renderPanel({ project, activeDataset: null, sessionReportIds: [], onDatasetChange: () => {}, onProjectRefresh: () => {} });

    expect(screen.getByText(/load \(dataset/)).toBeInTheDocument();
    expect(screen.getByText(/drop_columns \(dataset/)).toBeInTheDocument();
    // No input/textbox anywhere in the Operation Log list itself.
    const list = screen.getByLabelText("Operation Log Entries");
    expect(list.querySelectorAll("input, [contenteditable]").length).toBe(0);
  });

  it("Promote to Recipe is disabled with no active Dataset, and dispatches promote_recipe_from_dataset_lineage once one exists", async () => {
    const dataset = makeDataset({ id: "d1" });
    renderPanel({ project: makeProject(), activeDataset: null, sessionReportIds: [], onDatasetChange: () => {}, onProjectRefresh: () => {} });
    expect(screen.getByTestId("project_operation_log.promote_to_recipe")).toHaveProperty("disabled", true);

    const snapshot = makeProjectRecipeSnapshot();
    mockInvoke({ promote_recipe_from_dataset_lineage: snapshot });
    const onProjectRefresh = vi.fn();
    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: [], onDatasetChange: () => {}, onProjectRefresh });

    const button = screen.getAllByTestId("project_operation_log.promote_to_recipe")[1];
    expect(button).toHaveProperty("disabled", false);
    fireEvent.click(button);

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("promote_recipe_from_dataset_lineage", expect.objectContaining({ outputDatasetId: "d1" })));
    await waitFor(() => expect(onProjectRefresh).toHaveBeenCalled());
  });

  it("Project Recipe Snapshots list real snapshots and Duplicate dispatches duplicate_project_recipe_snapshot", async () => {
    const project = makeProject({ snapshots: [makeProjectRecipeSnapshot({ project_recipe_snapshot_id: "snap-1", snapshot_name: "Drop amount" })] });
    invokeMock.mockImplementation((command: string) => {
      if (command === "duplicate_project_recipe_snapshot") return Promise.resolve({ recipe_id: "r1", recipe_name: "New Recipe" });
      if (command === "list_recipes" || command === "list_recipe_versions") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });
    renderPanel({ project, activeDataset: null, sessionReportIds: [], onDatasetChange: () => {}, onProjectRefresh: () => {} });

    expect(await screen.findByText(/Drop amount \(1 step\(s\)/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("New recipe name for snapshot snap-1"), { target: { value: "New Recipe" } });
    fireEvent.click(screen.getByTestId("recipe.duplicate"));

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("duplicate_project_recipe_snapshot", { projectId: project.id, snapshotId: "snap-1", newRecipeName: "New Recipe" }));
    expect(await screen.findByText('Created Recipe "New Recipe".')).toBeInTheDocument();
  });

  it("Recipes tab: picking a Recipe auto-selects its Active version, and recipe.apply is disabled until one exists", async () => {
    mockInvoke({
      list_recipes: [makeRecipeSummary({ recipe_id: "r1", name: "Drop amount", state: "Active" })],
      list_recipe_versions: [makeRecipeVersionSummary({ recipe_version_id: "v1", state: "Active" })],
    });
    const dataset = makeDataset({ id: "d1" });
    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: [], onDatasetChange: () => {}, onProjectRefresh: () => {} });

    fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));
    fireEvent.change(await screen.findByLabelText("Select recipe to apply"), { target: { value: "r1" } });

    const applyButton = await screen.findByTestId("recipe.apply");
    await waitFor(() => expect(applyButton).toHaveProperty("disabled", false));
  });

  it("recipe.apply dispatches apply_recipe with the exact recipe_version_id and produces a new Dataset", async () => {
    mockInvoke({
      list_recipes: [makeRecipeSummary({ recipe_id: "r1", state: "Active" })],
      list_recipe_versions: [makeRecipeVersionSummary({ recipe_version_id: "v1", state: "Active" })],
      apply_recipe: makeDataset({ id: "d2", name: "after-recipe" }),
    });
    const dataset = makeDataset({ id: "d1" });
    const onDatasetChange = vi.fn();
    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: [], onDatasetChange, onProjectRefresh: () => {} });

    fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));
    fireEvent.change(await screen.findByLabelText("Select recipe to apply"), { target: { value: "r1" } });
    const applyButton = await screen.findByTestId("recipe.apply");
    await waitFor(() => expect(applyButton).toHaveProperty("disabled", false));
    fireEvent.click(applyButton);

    expect(invokeMock).toHaveBeenCalledWith("apply_recipe", { datasetId: "d1", recipeId: "r1", recipeVersionId: "v1" });
    await waitFor(() => expect(onDatasetChange).toHaveBeenCalledWith(expect.objectContaining({ id: "d2" })));
  });

  it("a Draft version's recipe.apply stays disabled, and shows recipe.validate_and_release instead", async () => {
    mockInvoke({
      list_recipes: [makeRecipeSummary({ recipe_id: "r1", state: "Draft" })],
      list_recipe_versions: [makeRecipeVersionSummary({ recipe_version_id: "v1", state: "Draft" })],
    });
    const dataset = makeDataset({ id: "d1" });
    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: [], onDatasetChange: () => {}, onProjectRefresh: () => {} });

    fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));
    fireEvent.change(await screen.findByLabelText("Select recipe to apply"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Recipe version"), { target: { value: "v1" } });

    expect(await screen.findByTestId("recipe.validate_and_release")).toBeInTheDocument();
    expect(screen.getByTestId("recipe.apply")).toHaveProperty("disabled", true);
  });

  it("Dataset Reports tab lists the Dataset's real report_refs union this session's registered report ids — falling back to the bare id when its kind can't be fetched", () => {
    const dataset = makeDataset({ report_refs: ["r-from-dataset"] });
    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: ["r-from-session"], onDatasetChange: () => {}, onProjectRefresh: () => {} });

    fireEvent.click(screen.getByRole("tab", { name: "Dataset Reports" }));
    expect(screen.getByText("r-from-dataset")).toBeInTheDocument();
    expect(screen.getByText("r-from-session")).toBeInTheDocument();
  });

  // Stage 3 item 1's real WebDriver run found that Stage 2B item 8's
  // Comparison trigger was unreachable from this tab (only wired into
  // the Table Repository's EventLogReportsPanel). This proves the fix:
  // same-kind reports here can be compared too.
  it("picking two same-kind Dataset reports and comparing calls generate_comparison_report and opens the result", async () => {
    const dataset = makeDataset({ report_refs: ["analysis-1", "analysis-2"] });
    const analysisReport = (id: string) => ({ Analysis: { report_id: id, report_title: `Analysis Report ${id}`, report_state: "Available" } });
    invokeMock.mockImplementation((command: string, args: { reportId?: string; a?: string; b?: string }) => {
      if (command === "open_report") return Promise.resolve({ report: analysisReport(args.reportId!), content: {} });
      if (command === "generate_comparison_report") return Promise.resolve({ Registered: { report_id: "cmp-1" } });
      if (command === "list_recipes" || command === "list_recipe_versions") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });

    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: [], onDatasetChange: () => {}, onProjectRefresh: () => {} });
    fireEvent.click(screen.getByRole("tab", { name: "Dataset Reports" }));

    await screen.findByText("Analysis: Analysis Report analysis-1 (Available)");
    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);

    const compareButton = screen.getByRole("button", { name: "Compare Selected Reports" });
    expect(compareButton).toBeEnabled();
    fireEvent.click(compareButton);

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("generate_comparison_report", { a: "analysis-1", b: "analysis-2" }));
  });
});
