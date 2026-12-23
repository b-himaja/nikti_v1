import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeDataset, makeProject, makeProjectOperationLogEntry, makeProjectRecipeSnapshot, makeRecipeSummary, makeRecipeVersionSummary, makeTable } from "../../test/fixtures";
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
// QA Round 2, R2: `onTransformationResult` defaults to a no-op here so
// every pre-existing call site below that doesn't exercise Apply Recipe
// doesn't need its own copy of this prop.
function renderPanel(props: Omit<ComponentProps<typeof ProjectBottomPanel>, "onTransformationResult"> & Partial<Pick<ComponentProps<typeof ProjectBottomPanel>, "onTransformationResult">>) {
  return render(
    <ToastProvider>
      <ProjectBottomPanel onTransformationResult={() => {}} {...props} />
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
    const project = makeProject({ operation_log: { entries: [makeProjectOperationLogEntry({ id: "e1", operation: "load" }), makeProjectOperationLogEntry({ id: "e2", operation: "some_future_action" })] } });
    renderPanel({ project, activeDataset: null, sessionReportIds: [], onProjectRefresh: () => {} });

    // Stage 5c item 2: readable action labels, not the raw `operation`
    // string concatenated with the full Dataset id.
    expect(screen.getByText("Loaded into Project")).toBeInTheDocument();
    expect(screen.queryByText(/load \(dataset/)).not.toBeInTheDocument();
    // An action this file doesn't recognize falls back to a neutral
    // label, with its real raw action name attached as secondary text
    // (never shown as the primary label).
    expect(screen.getByText("Other operation")).toBeInTheDocument();
    expect(screen.getByText("(some_future_action)")).toBeInTheDocument();
    // No input/textbox anywhere in the Operation Log list itself.
    const list = screen.getByLabelText("Operation Log Entries");
    expect(list.querySelectorAll("input, [contenteditable]").length).toBe(0);
  });

  it("shows the real structured transformation operation's readable label when one is recorded", () => {
    const project = makeProject({
      operation_log: { entries: [makeProjectOperationLogEntry({ id: "e1", operation: "DropDuplicates { subset: None }", transformation_operation: { DropDuplicates: { subset: null } } })] },
    });
    renderPanel({ project, activeDataset: null, sessionReportIds: [], onProjectRefresh: () => {} });

    expect(screen.getByText("Remove Duplicate Rows (all columns)")).toBeInTheDocument();
    expect(screen.queryByText(/DropDuplicates/)).not.toBeInTheDocument();
  });

  it("shows the real source Table's name for create_project_from_table, when that entry's Dataset is the one actually open", async () => {
    mockInvoke({ open_table_information: makeTable({ id: "t1", descriptive_metadata: { table_name: "orders_messy", data_dictionary_id: null } }) });
    const dataset = makeDataset({ id: "d1", source_table_id: "t1" });
    const project = makeProject({ operation_log: { entries: [makeProjectOperationLogEntry({ id: "e1", operation: "create_project_from_table", dataset_id: "d1" })] } });
    renderPanel({ project, activeDataset: dataset, sessionReportIds: [], onProjectRefresh: () => {} });

    expect(screen.getByText("Project created from table")).toBeInTheDocument();
    expect(await screen.findByText("Imported Table — orders_messy")).toBeInTheDocument();
  });

  it("falls back to the Dataset reference for create_project_from_table when that entry isn't the Dataset actually open", () => {
    const project = makeProject({ operation_log: { entries: [makeProjectOperationLogEntry({ id: "e1", operation: "create_project_from_table", dataset_id: "some-other-dataset" })] } });
    renderPanel({ project, activeDataset: makeDataset({ id: "d1" }), sessionReportIds: [], onProjectRefresh: () => {} });

    expect(screen.getByText("Project created from table")).toBeInTheDocument();
    expect(screen.getByText("Dataset")).toBeInTheDocument();
  });

  it("Promote to Recipe is disabled with no active Dataset, and dispatches promote_recipe_from_dataset_lineage once one exists", async () => {
    const dataset = makeDataset({ id: "d1" });
    renderPanel({ project: makeProject(), activeDataset: null, sessionReportIds: [], onProjectRefresh: () => {} });
    expect(screen.getByTestId("project_operation_log.promote_to_recipe")).toHaveProperty("disabled", true);

    const snapshot = makeProjectRecipeSnapshot();
    mockInvoke({ promote_recipe_from_dataset_lineage: snapshot });
    const onProjectRefresh = vi.fn();
    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: [], onProjectRefresh });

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
    renderPanel({ project, activeDataset: null, sessionReportIds: [], onProjectRefresh: () => {} });

    expect(await screen.findByText(/Drop amount \(1 step\(s\)/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("New recipe name for snapshot snap-1"), { target: { value: "New Recipe" } });
    fireEvent.click(screen.getByTestId("recipe.duplicate"));

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("duplicate_project_recipe_snapshot", { projectId: project.id, snapshotId: "snap-1", newRecipeName: "New Recipe" }));
    expect(await screen.findByText('Created Recipe "New Recipe".')).toBeInTheDocument();
  });

  // Stage 6 item 5: the output Dataset reference used to show the raw
  // full UUID inline — now the same short id + Copy control every other
  // object reference in this app uses, with its real name shown when
  // it's the Dataset actually open.
  it("shows the Project Recipe Snapshot's output Dataset through the same short-id + Copy reference as everywhere else", async () => {
    const dataset = makeDataset({ id: "66666666-6666-4666-8666-666666666666", name: "Deduped Orders" });
    const project = makeProject({ snapshots: [makeProjectRecipeSnapshot({ project_recipe_snapshot_id: "snap-1" })] });
    renderPanel({ project, activeDataset: dataset, sessionReportIds: [], onProjectRefresh: () => {} });

    // The active Dataset's resolved name is legitimately shown more
    // than once on this screen (this snapshot's output reference plus
    // other places this same Dataset is referenced) — expect at least
    // one match, not exactly one.
    expect((await screen.findAllByText("Dataset — Deduped Orders")).length).toBeGreaterThan(0);
    expect(screen.queryByText(/66666666-6666-4666-8666-666666666666/)).not.toBeInTheDocument();
    expect(screen.getAllByTitle("66666666-6666-4666-8666-666666666666").length).toBeGreaterThan(0);
  });

  it("Recipes tab: picking a Recipe auto-selects its Active version, and recipe.apply is disabled until one exists", async () => {
    mockInvoke({
      list_recipes: [makeRecipeSummary({ recipe_id: "r1", name: "Drop amount", state: "Active" })],
      list_recipe_versions: [makeRecipeVersionSummary({ recipe_version_id: "v1", state: "Active" })],
    });
    const dataset = makeDataset({ id: "d1" });
    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: [], onProjectRefresh: () => {} });

    fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));
    fireEvent.change(await screen.findByLabelText("Select recipe to apply"), { target: { value: "r1" } });

    const applyButton = await screen.findByTestId("recipe.apply");
    await waitFor(() => expect(applyButton).toHaveProperty("disabled", false));
  });

  it("recipe.apply dispatches apply_recipe with the exact recipe_version_id and produces a new TransformationResult", async () => {
    const result = { dataset: makeDataset({ id: "d2", name: "after-recipe" }), audit_report: "NotApplicable" as const };
    mockInvoke({
      list_recipes: [makeRecipeSummary({ recipe_id: "r1", state: "Active" })],
      list_recipe_versions: [makeRecipeVersionSummary({ recipe_version_id: "v1", state: "Active" })],
      apply_recipe: result,
    });
    const dataset = makeDataset({ id: "d1" });
    const onTransformationResult = vi.fn();
    const onProjectRefresh = vi.fn();
    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: [], onTransformationResult, onProjectRefresh });

    fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));
    fireEvent.change(await screen.findByLabelText("Select recipe to apply"), { target: { value: "r1" } });
    const applyButton = await screen.findByTestId("recipe.apply");
    await waitFor(() => expect(applyButton).toHaveProperty("disabled", false));
    fireEvent.click(applyButton);

    expect(invokeMock).toHaveBeenCalledWith("apply_recipe", { datasetId: "d1", recipeId: "r1", recipeVersionId: "v1" });
    await waitFor(() => expect(onTransformationResult).toHaveBeenCalledWith(result));
    // QA Round 1, F10/F11/F12: applying a Recipe creates a new Dataset
    // and a new Operation Log entry, same as any other transformation —
    // this was the one handler in this file missing the refresh call.
    await waitFor(() => expect(onProjectRefresh).toHaveBeenCalled());
  });

  it("a Draft version's recipe.apply stays disabled, and shows recipe.validate_and_release instead", async () => {
    mockInvoke({
      list_recipes: [makeRecipeSummary({ recipe_id: "r1", state: "Draft" })],
      list_recipe_versions: [makeRecipeVersionSummary({ recipe_version_id: "v1", state: "Draft" })],
    });
    const dataset = makeDataset({ id: "d1" });
    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: [], onProjectRefresh: () => {} });

    fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));
    fireEvent.change(await screen.findByLabelText("Select recipe to apply"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Recipe version"), { target: { value: "v1" } });

    expect(await screen.findByTestId("recipe.validate_and_release")).toBeInTheDocument();
    expect(screen.getByTestId("recipe.apply")).toHaveProperty("disabled", true);
  });

  // QA Round 2, R3: a real gap the mutation audit found — `release_recipe_version`
  // -> `Recipe::activate_version` sets the Recipe's own top-level `state`
  // to Active (not just the released version's `version_state`), but
  // `handleValidateAndRelease` only ever refetched `list_recipe_versions`,
  // never `list_recipes` — the "Select recipe to apply" dropdown (which
  // renders the top-level `recipes` list's own state) kept showing the
  // stale state until the user navigated away and back.
  it("recipe.validate_and_release refreshes the Recipe list too, so the Select dropdown reflects the Recipe's real new state with no navigation", async () => {
    mockInvoke({
      list_recipes: [makeRecipeSummary({ recipe_id: "r1", name: "Drop amount", state: "Draft" })],
      list_recipe_versions: [makeRecipeVersionSummary({ recipe_version_id: "v1", state: "Draft" })],
      validate_recipe_definition: "Valid",
    });
    renderPanel({ project: makeProject(), activeDataset: makeDataset({ id: "d1" }), sessionReportIds: [], onProjectRefresh: () => {} });

    fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));
    fireEvent.change(await screen.findByLabelText("Select recipe to apply"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Recipe version"), { target: { value: "v1" } });
    expect(await screen.findByRole("option", { name: "Drop amount (Draft)" })).toBeInTheDocument();

    // Simulates the real backend effect `release_recipe_version` has on
    // the Recipe itself, so the post-release refetch has something real
    // to pick up.
    mockInvoke({
      list_recipes: [makeRecipeSummary({ recipe_id: "r1", name: "Drop amount", state: "Active" })],
      list_recipe_versions: [makeRecipeVersionSummary({ recipe_version_id: "v1", state: "Active" })],
      validate_recipe_definition: "Valid",
    });
    fireEvent.click(screen.getByTestId("recipe.validate_and_release"));
    await screen.findByText("Recipe version released.");

    // Same mounted tree throughout — no navigation anywhere in this test.
    expect(await screen.findByRole("option", { name: "Drop amount (Active)" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Drop amount (Draft)" })).not.toBeInTheDocument();
  });

  // QA Round 3, N3: the Recipes tab used to be two bare <select>s with
  // no visible list at all — a first-time user had no way to discover
  // recipe.validate_and_release. This proves the real visible list: one
  // row per Recipe, its real state, and (only on a Draft row) a release
  // action that needs no prior dropdown interaction at all.
  describe("QA Round 3, N3: the Recipes list is visible and discoverable", () => {
    it("shows one row per Recipe with its real state, and the explanatory 'how recipes move' line, using only visible text and role", async () => {
      mockInvoke({
        list_recipes: [makeRecipeSummary({ recipe_id: "r1", name: "Drop amount", state: "Draft" }), makeRecipeSummary({ recipe_id: "r2", name: "Dedupe", state: "Active" })],
      });
      renderPanel({ project: makeProject(), activeDataset: null, sessionReportIds: [], onProjectRefresh: () => {} });

      fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));

      expect(await screen.findByText(/How recipes move:/)).toBeInTheDocument();
      const list = await screen.findByRole("table", { name: "Recipes list" });
      expect(within(list).getByText("Drop amount")).toBeInTheDocument();
      expect(within(list).getByText("Dedupe")).toBeInTheDocument();
      // Only the Draft row offers the action; the Active row's matching
      // button is disabled with a reason instead of simply absent.
      const buttons = within(list).getAllByRole("button", { name: "Validate & Release" });
      expect(buttons).toHaveLength(2);
      expect(buttons.find((b) => !b.hasAttribute("disabled"))).toBeDefined();
      expect(buttons.find((b) => b.hasAttribute("disabled"))).toHaveAttribute("title", expect.stringContaining("Active"));
    });

    it("a row's Validate & Release needs no prior dropdown selection — it finds the Recipe's own Draft version itself", async () => {
      mockInvoke({
        list_recipes: [makeRecipeSummary({ recipe_id: "r1", name: "Drop amount", state: "Draft" })],
        list_recipe_versions: [makeRecipeVersionSummary({ recipe_version_id: "v1", state: "Draft" })],
        validate_recipe_definition: "Valid",
      });
      renderPanel({ project: makeProject(), activeDataset: null, sessionReportIds: [], onProjectRefresh: () => {} });

      fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));
      const list = await screen.findByRole("table", { name: "Recipes list" });
      // Never touched the recipe/version <select>s at all.
      fireEvent.click(within(list).getByRole("button", { name: "Validate & Release" }));

      await screen.findByText("Recipe version released.");
      expect(invokeMock).toHaveBeenCalledWith("validate_recipe_definition", { recipeId: "r1", recipeVersionId: "v1" });
      expect(invokeMock).toHaveBeenCalledWith("release_recipe_version", { recipeId: "r1", recipeVersionId: "v1" });
    });
  });

  // QA Round 3, N3 item 4: the Draft a user just created via Duplicate
  // used to sit unselected in the dropdown until picked manually.
  it("duplicate_project_recipe_snapshot's new Draft is selected immediately, no navigation needed to find it in the dropdown", async () => {
    const project = makeProject({ snapshots: [makeProjectRecipeSnapshot({ project_recipe_snapshot_id: "snap-1", snapshot_name: "Drop amount" })] });
    invokeMock.mockImplementation((command: string) => {
      if (command === "duplicate_project_recipe_snapshot") return Promise.resolve({ recipe_id: "r1", recipe_name: "New Recipe" });
      if (command === "list_recipes") return Promise.resolve([makeRecipeSummary({ recipe_id: "r1", name: "New Recipe", state: "Draft" })]);
      if (command === "list_recipe_versions") return Promise.resolve([makeRecipeVersionSummary({ recipe_version_id: "v1", state: "Draft" })]);
      return Promise.resolve(undefined);
    });
    renderPanel({ project, activeDataset: null, sessionReportIds: [], onProjectRefresh: () => {} });

    fireEvent.change(await screen.findByLabelText("New recipe name for snapshot snap-1"), { target: { value: "New Recipe" } });
    fireEvent.click(screen.getByTestId("recipe.duplicate"));
    await screen.findByText('Created Recipe "New Recipe".');

    fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));
    expect(await screen.findByLabelText("Select recipe to apply")).toHaveValue("r1");
    expect(await screen.findByLabelText("Recipe version")).toHaveValue("v1");
  });

  it("Dataset Reports tab lists the Dataset's real report_refs union this session's registered report ids — falling back to the bare id when its kind can't be fetched", () => {
    const dataset = makeDataset({ report_refs: ["r-from-dataset"] });
    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: ["r-from-session"], onProjectRefresh: () => {} });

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

    renderPanel({ project: makeProject(), activeDataset: dataset, sessionReportIds: [], onProjectRefresh: () => {} });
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
