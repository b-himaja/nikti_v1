import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeDataset, makeRegistrationOutcome } from "../../test/fixtures";
import { useUiStore } from "../../store/uiStore";
import { ToastProvider } from "../ui";
import { DatasetWorkspace } from "./DatasetWorkspace";
import type { ComponentProps } from "react";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

// Stage 2A item 4 added a mount-time `list_validation_rulesets` call (the
// new picker populates itself on render, not just on click) — Stage 2B
// item 3 added the Analysis equivalent, `list_analysis_rulesets`. Every
// test now renders this component at least once, so every test needs a
// baseline response for both calls regardless of which action it
// actually exercises. Command-name-keyed, not call-order-keyed, for the
// same reason Toolbar.test.tsx's `mockInvoke` helper is: a bare
// `mockResolvedValueOnce` would get silently consumed by whichever
// invoke() call happens to fire first (a mount-time list call), not by
// the command under test.
function mockInvoke(responses: Record<string, unknown>) {
  invokeMock.mockImplementation((command: string) => {
    if (command in responses) return Promise.resolve(responses[command]);
    if (command === "list_validation_rulesets" || command === "list_analysis_rulesets") return Promise.resolve([]);
    return Promise.resolve(undefined);
  });
}

// Stage 5 item 3: DatasetWorkspace now calls `useToast()`.
// QA Round 2, R2: `onTransformationResult`/`auditNotice` default to a
// no-op/`null` here so every pre-existing call site below (most of
// which exercise unrelated actions — duplicate, validation, analysis,
// lineage — and never touch the Audit Report notice) doesn't need its
// own copy of these two props.
function renderDataset(props: Omit<ComponentProps<typeof DatasetWorkspace>, "onTransformationResult" | "auditNotice"> & Partial<Pick<ComponentProps<typeof DatasetWorkspace>, "onTransformationResult" | "auditNotice">>) {
  return render(
    <ToastProvider>
      <DatasetWorkspace onTransformationResult={() => {}} auditNotice={null} {...props} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  mockInvoke({});
});

afterEach(() => {
  invokeMock.mockReset();
  useUiStore.setState({ activeWorkspace: "table-repository", previousWorkspace: "table-repository" });
});

describe("DatasetWorkspace", () => {
  // QA Round 1, F8: a real table (Column | Data Type) replaces the
  // "name: datatype" bullet list, same real schema order.
  it("renders the Dataset's real schema columns as table rows (Column | Data Type), same order as the schema", () => {
    const dataset = makeDataset({ schema: { columns: [{ name: "order_id", data_type: "Int64" }, { name: "amount", data_type: "Float64" }] } });
    renderDataset({ dataset, onDatasetChange: () => {}, onOpenExportDialog: () => {}, onReportRegistered: () => {}, onProjectRefresh: () => {} });

    const table = screen.getByLabelText("Dataset Columns");
    const rows = table.querySelectorAll("tbody tr");
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelectorAll("td")).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("order_id");
    expect(rows[0]).toHaveTextContent("Int64");
    expect(rows[1]).toHaveTextContent("amount");
    expect(rows[1]).toHaveTextContent("Float64");
    expect(screen.queryByText("order_id: Int64")).not.toBeInTheDocument();
  });

  // QA Round 2, R2: the visible notice itself — shown next to the
  // Dataset it belongs to, suppressed for any other Dataset (a stale
  // notice from a previous transform must never follow a later,
  // unrelated Dataset selection), and absent entirely with no notice.
  it("shows the Audit Report notice only when auditNotice.datasetId matches the displayed Dataset, never for a different one or when there is none", () => {
    const dataset = makeDataset({ id: "d1" });

    const { rerender } = renderDataset({ dataset, onOpenExportDialog: () => {}, onReportRegistered: () => {}, onProjectRefresh: () => {}, auditNotice: null });
    expect(screen.queryByLabelText("Audit Report not generated")).not.toBeInTheDocument();

    rerender(
      <ToastProvider>
        <DatasetWorkspace dataset={dataset} onDatasetChange={() => {}} onTransformationResult={() => {}} onOpenExportDialog={() => {}} onReportRegistered={() => {}} onProjectRefresh={() => {}} auditNotice={{ datasetId: "d1", reason: "sidecar unavailable" }} />
      </ToastProvider>,
    );
    expect(screen.getByLabelText("Audit Report not generated")).toHaveTextContent("Audit report not generated: sidecar unavailable");

    rerender(
      <ToastProvider>
        <DatasetWorkspace dataset={dataset} onDatasetChange={() => {}} onTransformationResult={() => {}} onOpenExportDialog={() => {}} onReportRegistered={() => {}} onProjectRefresh={() => {}} auditNotice={{ datasetId: "some-other-dataset", reason: "sidecar unavailable" }} />
      </ToastProvider>,
    );
    expect(screen.queryByLabelText("Audit Report not generated")).not.toBeInTheDocument();
  });

  it("shows an honest empty state, never a fabricated grid, when no Dataset is selected", () => {
    renderDataset({ dataset: null, onDatasetChange: () => {}, onOpenExportDialog: () => {}, onReportRegistered: () => {}, onProjectRefresh: () => {} });
    expect(screen.getByText(/No Dataset selected/)).toBeInTheDocument();
  });

  it("dataset.transform.drop_column dispatches transform_dataset with the real command name/args, shows a plain-language success Toast, and calls onTransformationResult with the real returned TransformationResult", async () => {
    const dataset = makeDataset({ schema: { columns: [{ name: "id", data_type: "Int64" }, { name: "amount", data_type: "Float64" }] } });
    const updated = makeDataset({ id: dataset.id, schema: { columns: [{ name: "id", data_type: "Int64" }] } });
    const result = { dataset: updated, audit_report: "NotApplicable" as const };
    mockInvoke({ transform_dataset: result });
    const onTransformationResult = vi.fn();
    const onProjectRefresh = vi.fn();

    renderDataset({ dataset, onTransformationResult, onOpenExportDialog: () => {}, onReportRegistered: () => {}, onProjectRefresh });
    fireEvent.change(screen.getByLabelText("Column for dataset.transform.drop_column"), { target: { value: "amount" } });
    fireEvent.click(screen.getByTestId("dataset.transform.drop_column"));

    expect(invokeMock).toHaveBeenCalledWith("transform_dataset", { datasetId: dataset.id, operation: { DropColumns: { columns: ["amount"] } } });
    await screen.findByText('Dropped column "amount".');
    expect(onTransformationResult).toHaveBeenCalledWith(result);
    // QA Round 1, F10/F11/F12: a transform mutates the Project (a new
    // Operation Log entry) — the parent must be told to refresh it so
    // the Datasets sidebar/Operation Log reflect this without the user
    // navigating away and back.
    expect(onProjectRefresh).toHaveBeenCalled();
  });

  it("dataset.run_validation: the picker lists real rulesets/versions (Stage 2A item 4, no more blind UUID boxes), pre-selects the Active version, dispatches run_validation_on_dataset with the real ids, and reports the real returned report id without applying a transform", async () => {
    const dataset = makeDataset();
    const outcome = makeRegistrationOutcome({ report_id: "report-1" });
    const rulesets = [{ ruleset_id: "r1", name: "Orders Quality Ruleset", state: "Active" }];
    const versions = [
      { ruleset_version_id: "v1-draft", version_number: 1, state: "Superseded", rule_count: 3 },
      { ruleset_version_id: "v1-active", version_number: 2, state: "Active", rule_count: 5 },
    ];
    mockInvoke({ list_validation_rulesets: rulesets, list_validation_ruleset_versions: versions, run_validation_on_dataset: outcome });
    const onReportRegistered = vi.fn();
    const onDatasetChange = vi.fn();
    const onProjectRefresh = vi.fn();

    renderDataset({ dataset, onDatasetChange, onOpenExportDialog: () => {}, onReportRegistered, onProjectRefresh });

    expect(await screen.findByRole("option", { name: "Orders Quality Ruleset (Active)" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Validation Ruleset for dataset.run_validation"), { target: { value: "r1" } });

    expect(invokeMock).toHaveBeenCalledWith("list_validation_ruleset_versions", { rulesetId: "r1" });
    await waitFor(() => expect((screen.getByLabelText("Validation Ruleset Version for dataset.run_validation") as HTMLSelectElement).value).toBe("v1-active"));

    fireEvent.click(screen.getByTestId("dataset.run_validation"));

    expect(invokeMock).toHaveBeenCalledWith("run_validation_on_dataset", { datasetId: dataset.id, rulesetId: "r1", rulesetVersionId: "v1-active" });
    await waitFor(() => expect(onReportRegistered).toHaveBeenCalledWith("report-1"));
    expect(onDatasetChange).not.toHaveBeenCalled();
    // QA Round 1, F10/F11/F12: run_validation_on_dataset also appends a
    // real Project Operation Log entry server-side (not just a Report),
    // so this must refresh the Project too, same as a transform.
    expect(onProjectRefresh).toHaveBeenCalled();
  });

  it("Stage 2B item 4: dataset.open_validation_ruleset_manager navigates to the real Validation Ruleset Manager, remembering this screen to return to", () => {
    useUiStore.setState({ activeWorkspace: "project", previousWorkspace: "table-repository" });
    renderDataset({ dataset: makeDataset(), onDatasetChange: () => {}, onOpenExportDialog: () => {}, onReportRegistered: () => {}, onProjectRefresh: () => {} });

    fireEvent.click(screen.getByTestId("dataset.open_validation_ruleset_manager"));

    expect(useUiStore.getState().activeWorkspace).toBe("validation-ruleset-manager");
    expect(useUiStore.getState().previousWorkspace).toBe("project");
  });

  it("Stage 2B item 3: dataset.run_analysis: the picker lists real rulesets/versions (no more blind UUID boxes), pre-selects the Active version, dispatches run_analysis_on_dataset with the real ids, and reports the real returned report id without applying a transform", async () => {
    const dataset = makeDataset();
    const outcome = makeRegistrationOutcome({ report_id: "analysis-report-1" });
    const rulesets = [{ ruleset_id: "a1", name: "Orders Distribution Ruleset", state: "Active" }];
    const versions = [
      { ruleset_version_id: "a1-draft", version_number: 1, state: "Superseded", procedure_count: 2 },
      { ruleset_version_id: "a1-active", version_number: 2, state: "Active", procedure_count: 4 },
    ];
    mockInvoke({ list_analysis_rulesets: rulesets, list_analysis_ruleset_versions: versions, run_analysis_on_dataset: outcome });
    const onReportRegistered = vi.fn();
    const onDatasetChange = vi.fn();

    renderDataset({ dataset, onDatasetChange, onOpenExportDialog: () => {}, onReportRegistered, onProjectRefresh: () => {} });

    expect(await screen.findByRole("option", { name: "Orders Distribution Ruleset (Active)" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Analysis Ruleset for dataset.run_analysis"), { target: { value: "a1" } });

    expect(invokeMock).toHaveBeenCalledWith("list_analysis_ruleset_versions", { rulesetId: "a1" });
    await waitFor(() => expect((screen.getByLabelText("Analysis Ruleset Version for dataset.run_analysis") as HTMLSelectElement).value).toBe("a1-active"));

    fireEvent.click(screen.getByTestId("dataset.run_analysis"));

    expect(invokeMock).toHaveBeenCalledWith("run_analysis_on_dataset", { datasetId: dataset.id, rulesetId: "a1", rulesetVersionId: "a1-active" });
    await waitFor(() => expect(onReportRegistered).toHaveBeenCalledWith("analysis-report-1"));
    expect(onDatasetChange).not.toHaveBeenCalled();
  });

  it("Stage 2B item 2: dataset.transform.drop_duplicates dispatches transform_dataset with DropDuplicates and the real command name/args, and calls onTransformationResult with the real returned TransformationResult", async () => {
    const dataset = makeDataset();
    const updated = makeDataset({ id: dataset.id, row_count: dataset.row_count - 2 });
    const result = { dataset: updated, audit_report: "NotApplicable" as const };
    mockInvoke({ transform_dataset: result });
    const onTransformationResult = vi.fn();

    renderDataset({ dataset, onTransformationResult, onOpenExportDialog: () => {}, onReportRegistered: () => {}, onProjectRefresh: () => {} });
    fireEvent.click(screen.getByTestId("dataset.transform.drop_duplicates"));

    expect(invokeMock).toHaveBeenCalledWith("transform_dataset", { datasetId: dataset.id, operation: { DropDuplicates: { subset: null } } });
    await screen.findByText("Duplicate rows removed.");
    expect(onTransformationResult).toHaveBeenCalledWith(result);
  });

  it("Stage 2A item 5: dataset.generate_lineage_report dispatches generate_lineage_report with the real Dataset id (never a Table id) and opens the real returned report via onReportRegistered", async () => {
    const dataset = makeDataset();
    const outcome = makeRegistrationOutcome({ report_id: "lineage-report-1" });
    mockInvoke({ generate_lineage_report: outcome });
    const onReportRegistered = vi.fn();

    renderDataset({ dataset, onDatasetChange: () => {}, onOpenExportDialog: () => {}, onReportRegistered, onProjectRefresh: () => {} });
    fireEvent.click(screen.getByTestId("dataset.generate_lineage_report"));

    expect(invokeMock).toHaveBeenCalledWith("generate_lineage_report", { tableId: null, datasetId: dataset.id });
    await waitFor(() => expect(onReportRegistered).toHaveBeenCalledWith("lineage-report-1"));
  });

  it("dataset.export_as_table opens the export dialog rather than exporting inline — no direct export_dataset_as_table call from this toolbar", () => {
    const onOpenExportDialog = vi.fn();
    renderDataset({ dataset: makeDataset(), onDatasetChange: () => {}, onOpenExportDialog, onReportRegistered: () => {}, onProjectRefresh: () => {} });
    fireEvent.click(screen.getByTestId("dataset.export_as_table"));
    expect(onOpenExportDialog).toHaveBeenCalled();
    expect(invokeMock).not.toHaveBeenCalledWith("export_dataset_as_table", expect.anything());
  });

  it("dataset.run_validation and dataset.run_analysis are both disabled until a ruleset AND a version are selected in their real pickers", () => {
    renderDataset({ dataset: makeDataset(), onDatasetChange: () => {}, onOpenExportDialog: () => {}, onReportRegistered: () => {}, onProjectRefresh: () => {} });
    expect(screen.getByTestId("dataset.run_validation")).toHaveProperty("disabled", true);
    expect(screen.getByTestId("dataset.run_analysis")).toHaveProperty("disabled", true);
  });
});
