import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ReportHeadline } from "./ReportHeadline";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

describe("ReportHeadline", () => {
  it("shows the Inspection report's real key numbers and trust label — never fabricated for a kind with no data", () => {
    render(
      <ReportHeadline
        kind="Inspection"
        state="Available"
        createdAt={1_700_000_000_000}
        sourceContext={{ table_id: null, project_dataset_id: "d1" }}
        datasetNames={{ d1: "Orders" }}
        content={{ dataset_identity: { row_count: 194, column_count: 8 }, import_health: { rows_rejected: 0 } }}
      />,
    );

    expect(screen.getByText("Inspection Report")).toBeInTheDocument();
    expect(screen.getByText("Dataset — Orders")).toBeInTheDocument();
    expect(screen.getByText("194")).toBeInTheDocument();
    expect(screen.getByText("Rows")).toBeInTheDocument();
    expect(screen.getByText("8")).toBeInTheDocument();
    expect(screen.getByText("Columns")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
    expect(screen.getByText("Rows Rejected")).toBeInTheDocument();
    // Trust label: no `sampling` in this content -> Full Data, never
    // omitted or guessed for a kind that genuinely has the concept.
    expect(screen.getByText("Full Data")).toBeInTheDocument();
  });

  it("shows 'Sampled' when the real content says sampling occurred", () => {
    render(<ReportHeadline kind="Inspection" state="Available" createdAt={1_700_000_000_000} content={{ sampling: { sample_size: 1000, sampling_method: "random" } }} />);
    expect(screen.getByText("Sampled")).toBeInTheDocument();
  });

  it("never shows a trust label for a report kind with no real trust-label concept", () => {
    render(<ReportHeadline kind="Validation" state="Available" createdAt={1_700_000_000_000} content={{ results: { summary: { total_rules: 5, passed_rules: 3, failed_rules: 2 } } }} />);
    expect(screen.getByText("Rules")).toBeInTheDocument();
    expect(screen.getByText("Passed")).toBeInTheDocument();
    expect(screen.getByText("Failed")).toBeInTheDocument();
    expect(screen.queryByText("Full Data")).not.toBeInTheDocument();
    expect(screen.queryByText("Sampled")).not.toBeInTheDocument();
  });

  it("shows the real Lineage graph's node/edge/upstream counts", () => {
    render(
      <ReportHeadline
        kind="Lineage"
        state="Available"
        createdAt={1_700_000_000_000}
        content={{
          nodes: [{ ImportedTable: "t1" }, { Dataset: "d1" }],
          edges: [{ LoadIntoProject: { table_id: "t1", dataset_id: "d1" } }],
          upstream_count: 5,
        }}
      />,
    );
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.getByText("Nodes")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("Edges")).toBeInTheDocument();
    expect(screen.getByText("5")).toBeInTheDocument();
    expect(screen.getByText("Upstream")).toBeInTheDocument();
  });

  it("shows no key numbers at all for content with nothing to show, rather than inventing zeros", () => {
    render(<ReportHeadline kind="Comparison" state="Available" createdAt={1_700_000_000_000} content={{ outcome: { SchemaVersionMismatch: { report_a_schema_version: "1.0", report_b_schema_version: "2.0" } } }} />);
    expect(screen.queryByText("Differences")).not.toBeInTheDocument();
  });

  it("shows no subject reference when the report carries no table/dataset source_context (e.g. Comparison)", () => {
    render(<ReportHeadline kind="Comparison" state="Available" createdAt={1_700_000_000_000} content={{}} />);
    expect(screen.queryByText(/Dataset —|Imported Table —/)).not.toBeInTheDocument();
  });

  it("resolves a Table subject's real name via the same open_table_information command ObjectRef uses", async () => {
    invokeMock.mockResolvedValueOnce({ id: "t1", descriptive_metadata: { table_name: "orders_messy", data_dictionary_id: null } });
    render(<ReportHeadline kind="Audit" state="Available" createdAt={1_700_000_000_000} sourceContext={{ table_id: "t1" }} content={{ row_count_before: 200, row_count_after: 194, steps: [1] }} />);

    expect(invokeMock).toHaveBeenCalledWith("open_table_information", { tableId: "t1" });
    expect(await screen.findByText("Imported Table — orders_messy")).toBeInTheDocument();
    expect(screen.getByText("200")).toBeInTheDocument();
    expect(screen.getByText("Rows Before")).toBeInTheDocument();
    expect(screen.getByText("194")).toBeInTheDocument();
    expect(screen.getByText("Rows After")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(screen.getByText("Steps")).toBeInTheDocument();
  });
});
