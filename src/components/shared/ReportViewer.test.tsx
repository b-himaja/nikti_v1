import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeComparisonReport, makeInspectionReport, makeLineageReport, makeReportWithContent, makeTable } from "../../test/fixtures";
import type { ReportBaseline } from "../../utils/ipc";
import { ReportViewer } from "./ReportViewer";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

describe("ReportViewer", () => {
  it("dispatches open_report with the real report_id and renders the real returned metadata and content, read-only", async () => {
    const result = makeReportWithContent();
    invokeMock.mockResolvedValueOnce(result);

    render(<ReportViewer reportId="report-1" onClose={() => {}} />);

    expect(invokeMock).toHaveBeenCalledWith("open_report", { reportId: "report-1" });
    // Stage 6 item 3: the new headline strip repeats "Audit Report" and
    // "Available" alongside the existing title/metadata panel on
    // purpose (both are real facts about this same report) — expect at
    // least one match rather than exactly one.
    expect((await screen.findAllByText("Audit Report")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Available").length).toBeGreaterThan(0);
    expect(screen.getByText("measurements")).toBeInTheDocument();
    expect(screen.getByText(/"row_count": 3/)).toBeInTheDocument();
    // No edit/delete/reorder affordance anywhere on evidence (INV-021).
    expect(screen.queryByRole("button", { name: /edit|delete|save/i })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
  });

  // Stage 6 hard rule: a view must never write. Opening/rendering any
  // report — including the headline strip and every name/kind
  // resolution it (and the title) triggers — must only ever call
  // read-only commands, never one that appends to the Table Event Log
  // or the Project Operation Log.
  it("never calls a log-appending command while opening and rendering a report, including its headline and title resolution", async () => {
    // Deliberately distinct ids from every other test in this file —
    // ObjectRef's name-resolution cache is a module-level singleton, so
    // reusing a well-known id here (even with a different table_name)
    // would leak a stale cached name into a later test. This includes
    // the report's own source_context.table_id ("11111111-..." by
    // default in makeLineageReport()), which the new headline strip
    // also resolves — overridden here too, not just the node/edge ids.
    const lineageReport = makeLineageReport() as { Lineage: ReportBaseline };
    lineageReport.Lineage.source_context = { ...lineageReport.Lineage.source_context, table_id: "c0ffee11-1111-4111-8111-c0ffee111111" };
    const result = makeReportWithContent({
      report: lineageReport,
      content: {
        nodes: [{ ImportedTable: "c0ffee11-1111-4111-8111-c0ffee111111" }, { Dataset: "c0ffee22-2222-4222-8222-c0ffee222222" }],
        edges: [{ LoadIntoProject: { table_id: "c0ffee11-1111-4111-8111-c0ffee111111", dataset_id: "c0ffee22-2222-4222-8222-c0ffee222222" } }],
        upstream_count: 1,
        downstream_count: null,
        archived_or_purged: [],
        reproducible: true,
      },
    });
    invokeMock.mockImplementation((cmd: string, args: { tableId?: string }) => {
      if (cmd === "open_report") return Promise.resolve(result);
      if (cmd === "open_table_information") return Promise.resolve(makeTable({ id: args.tableId }));
      return Promise.reject(new Error(`unexpected invoke: ${cmd}`));
    });

    render(<ReportViewer reportId="report-lineage-no-write" onClose={() => {}} />);
    await screen.findAllByText("Lineage Report");

    const READ_ONLY_COMMANDS = new Set(["open_report", "open_table_information"]);
    for (const call of invokeMock.mock.calls) {
      expect(READ_ONLY_COMMANDS.has(call[0])).toBe(true);
    }
  });

  // Stage 5b item 4: the Report Engine's own title is
  // "Inspection Report — <raw table id>" — this proves the id gets
  // replaced with the real, resolved table name (via `open_table_
  // information`, the same command `ObjectRef` already uses), while the
  // Report Engine's own "Inspection Report" wording is left untouched,
  // and the snake_case metadata keys read as plain labels.
  it("resolves the report title's trailing id to the real object name, and labels report metadata in plain language", async () => {
    const inspection = makeInspectionReport() as { Inspection: ReportBaseline };
    inspection.Inspection.report_title = "Inspection Report — 11111111-1111-4111-8111-111111111111";
    const result = makeReportWithContent({ report: inspection, content: { measurements: {} } });
    invokeMock.mockImplementation((cmd: string, args: { tableId?: string; reportId?: string }) => {
      if (cmd === "open_report" && args.reportId === "report-title-1") return Promise.resolve(result);
      if (cmd === "open_table_information") return Promise.resolve(makeTable({ id: args.tableId, descriptive_metadata: { table_name: "orders_messy", data_dictionary_id: null } }));
      throw new Error(`unexpected invoke: ${cmd} ${JSON.stringify(args)}`);
    });

    render(<ReportViewer reportId="report-title-1" onClose={() => {}} />);

    expect(await screen.findByText(/Inspection Report — orders_messy/)).toBeInTheDocument();
    expect(screen.queryByText("Inspection Report — 11111111-1111-4111-8111-111111111111")).not.toBeInTheDocument();
    // Stage 6 item 2: a short ID next to the (bold) title carries the
    // shared `.mono` class, whose own rule resets it to normal weight
    // (see ui.css) rather than inheriting the title's bold — verified
    // visually in this task's before/after screenshots, since Vitest's
    // jsdom environment doesn't apply real stylesheets.
    // Stage 6 item 3: the new headline strip also resolves this same
    // Table reference, so this id now legitimately appears twice.
    const idChips = screen.getAllByTitle("11111111-1111-4111-8111-111111111111");
    expect(idChips.length).toBeGreaterThan(0);
    expect(idChips[0].className).toContain("mono");
    // Stage 5b item 4: readable labels, not snake_case keys.
    expect(screen.getByText("Report type")).toBeInTheDocument();
    expect(screen.getByText("State")).toBeInTheDocument();
    expect(screen.getByText("Generated by")).toBeInTheDocument();
    expect(screen.getByText("Created by")).toBeInTheDocument();
    expect(screen.getByText("Created")).toBeInTheDocument();
    expect(screen.queryByText("report_type")).not.toBeInTheDocument();
    expect(screen.queryByText("created_at")).not.toBeInTheDocument();
    // Stage 6 item 2: the value itself is humanized too, not just the
    // label — "report_engine" (the real generated_by_engine value) reads
    // as "Report Engine".
    expect(screen.getByText("Report Engine")).toBeInTheDocument();
    expect(screen.queryByText("report_engine")).not.toBeInTheDocument();
  });

  // A report with no source_context match for its title's trailing id
  // (Comparison: two other report ids, " vs " — not a single trailing
  // id) must keep the Report Engine's own title exactly, never drop or
  // mangle it.
  it("leaves a Comparison report's title exactly as the Report Engine wrote it", async () => {
    const comparison = makeComparisonReport() as { Comparison: ReportBaseline };
    comparison.Comparison.report_title = "Comparison Report — 44444444-4444-4444-8444-444444444444 vs dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const result = makeReportWithContent({
      report: comparison,
      content: { report_a_id: "44444444-4444-4444-8444-444444444444", report_b_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", report_kind: "Inspection", outcome: { Diffed: [] } },
    });
    invokeMock.mockResolvedValueOnce(result);

    render(<ReportViewer reportId="report-comparison-title" onClose={() => {}} />);

    expect(await screen.findByText("Comparison Report — 44444444-4444-4444-8444-444444444444 vs dddddddd-dddd-4ddd-8ddd-dddddddddddd")).toBeInTheDocument();
  });

  // Audit #3's finding: Comparison's diff content was illegible as a
  // raw JSON blob. This proves the fix — a real diff, real values, no
  // JSON dump of the outcome/diff structure anywhere in the rendered
  // output.
  it("renders a Comparison report's diff as a readable before/after table, never a raw JSON dump", async () => {
    const result = makeReportWithContent({
      report: makeComparisonReport(),
      content: {
        report_a_id: "44444444-4444-4444-8444-444444444444",
        report_b_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        report_kind: "Inspection",
        outcome: { Diffed: [{ Changed: { path: "measurements.row_count", before: 3, after: 5 } }, { Added: { path: "measurements.new_field", value: "x" } }] },
      },
    });
    invokeMock.mockResolvedValueOnce(result);

    render(<ReportViewer reportId="report-comparison" onClose={() => {}} />);

    expect(await screen.findByRole("table", { name: "Comparison diff" })).toBeInTheDocument();
    expect(screen.getByText("measurements.row_count")).toBeInTheDocument();
    expect(screen.getByText("Changed")).toBeInTheDocument();
    expect(screen.getByText("Added")).toBeInTheDocument();
    expect(screen.getByText("measurements.new_field")).toBeInTheDocument();
    // Never a raw dump of the `outcome`/`Diffed` wrapper structure itself.
    expect(screen.queryByText(/"Diffed"/)).not.toBeInTheDocument();
    expect(screen.queryByText("outcome")).not.toBeInTheDocument();
  });

  it("renders a Comparison report's schema-version mismatch as a plain sentence, not a raw JSON dump", async () => {
    const result = makeReportWithContent({
      report: makeComparisonReport(),
      content: {
        report_a_id: "44444444-4444-4444-8444-444444444444",
        report_b_id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
        report_kind: "Inspection",
        outcome: { SchemaVersionMismatch: { report_a_schema_version: "1.0", report_b_schema_version: "2.0" } },
      },
    });
    invokeMock.mockResolvedValueOnce(result);

    render(<ReportViewer reportId="report-comparison-mismatch" onClose={() => {}} />);

    expect(await screen.findByText(/Schema versions do not match/)).toBeInTheDocument();
    expect(screen.getByText("1.0")).toBeInTheDocument();
    expect(screen.getByText("2.0")).toBeInTheDocument();
    expect(screen.queryByText(/"SchemaVersionMismatch"/)).not.toBeInTheDocument();
  });

  // Audit #3's other finding: Lineage's node/edge graph was illegible as
  // a raw JSON blob. Proves a real edge (including `DatasetDuplicated`,
  // called out explicitly in the task) renders as a readable row.
  it("renders a Lineage report's edges as a readable source->target list, never a raw JSON dump", async () => {
    const result = makeReportWithContent({
      report: makeLineageReport(),
      content: {
        nodes: [{ ImportedTable: "11111111-1111-4111-8111-111111111111" }, { Dataset: "66666666-6666-4666-8666-666666666666" }],
        edges: [
          { LoadIntoProject: { table_id: "11111111-1111-4111-8111-111111111111", dataset_id: "66666666-6666-4666-8666-666666666666" } },
          { DatasetDuplicated: { from_dataset_id: "66666666-6666-4666-8666-666666666666", to_dataset_id: "77777777-7777-4777-8777-777777777777" } },
        ],
        upstream_count: 2,
        downstream_count: null,
        archived_or_purged: [],
        reproducible: true,
      },
    });
    invokeMock.mockImplementation((cmd: string, args: { tableId?: string }) => {
      if (cmd === "open_report") return Promise.resolve(result);
      if (cmd === "open_table_information") return Promise.resolve(makeTable({ id: args.tableId, descriptive_metadata: { table_name: "orders_messy", data_dictionary_id: null } }));
      throw new Error(`unexpected invoke: ${cmd}`);
    });

    render(<ReportViewer reportId="report-lineage" onClose={() => {}} />);

    expect(await screen.findByRole("table", { name: "Lineage edges" })).toBeInTheDocument();
    // Stage 5c item 1: readable Type labels, not the raw Rust variant name.
    expect(screen.getByText("Loaded into Project")).toBeInTheDocument();
    expect(screen.getByText("Dataset duplicated")).toBeInTheDocument();
    expect(screen.queryByText("LoadIntoProject")).not.toBeInTheDocument();
    expect(screen.queryByText("DatasetDuplicated")).not.toBeInTheDocument();
    expect(screen.getByText("true", { exact: false })).toBeInTheDocument(); // reproducible
    // Never a raw dump of the `edges` array itself.
    expect(screen.queryByText(/"LoadIntoProject"/)).not.toBeInTheDocument();
    expect(screen.queryByText(/"DatasetDuplicated"/)).not.toBeInTheDocument();
    // Stage 5b item 2: readable "Imported Table — <name>" + short id,
    // never raw `{"ImportedTable":"..."}`, never the bare uuid alone.
    expect(await screen.findAllByText("Imported Table — orders_messy")).not.toHaveLength(0);
    expect(screen.getAllByTitle("11111111-1111-4111-8111-111111111111").length).toBeGreaterThan(0);
    expect(screen.queryByText(/"ImportedTable"/)).not.toBeInTheDocument();
    // A Dataset node/endpoint with no known name falls back to the
    // neutral type label, never a fabricated name.
    expect(screen.getAllByText("Dataset").length).toBeGreaterThan(0);
  });

  // Stage 5c item 1's explicit example: a TransformationRun edge's Type
  // column must read as real, readable wording, never the Rust Debug
  // string the backend actually stores on this field.
  it("renders a TransformationRun edge's DropDuplicates operation as readable wording, never the raw Debug string", async () => {
    const withSubset = makeReportWithContent({
      report: makeLineageReport(),
      content: {
        nodes: [],
        edges: [{ TransformationRun: { dataset_id: "66666666-6666-4666-8666-666666666666", operation_log_entry_id: "99999999-9999-4999-8999-999999999999", operation: "DropDuplicates { subset: None }" } }],
        upstream_count: 1,
        downstream_count: null,
        archived_or_purged: [],
        reproducible: true,
      },
    });
    invokeMock.mockImplementation((cmd: string) => (cmd === "open_report" ? Promise.resolve(withSubset) : Promise.reject(new Error(`unexpected invoke: ${cmd}`))));

    render(<ReportViewer reportId="report-lineage-dedupe" onClose={() => {}} />);

    // Stage 6 item 4: the graph's own node annotation repeats this
    // label alongside the existing details table — expect at least one.
    expect((await screen.findAllByText("Remove Duplicate Rows (all columns)")).length).toBeGreaterThan(0);
    expect(screen.queryByText(/DropDuplicates/)).not.toBeInTheDocument();
    expect(screen.queryByText(/subset/)).not.toBeInTheDocument();
  });

  // Stage 5b item 2's explicit regression case: `GeneratedReport.source`
  // used to render as `JSON.stringify({"Dataset": "..."})` verbatim.
  it("renders a GeneratedReport edge's source as a readable reference, never the raw {\"Dataset\":\"...\"} serde shape", async () => {
    const result = makeReportWithContent({
      report: makeLineageReport(),
      content: {
        nodes: [],
        edges: [{ GeneratedReport: { source: { Dataset: "66666666-6666-4666-8666-666666666666" }, report_id: "88888888-8888-4888-8888-888888888888" } }],
        upstream_count: 1,
        downstream_count: null,
        archived_or_purged: [],
        reproducible: true,
      },
    });
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "open_report") return Promise.resolve(result);
      throw new Error(`unexpected invoke: ${cmd}`);
    });

    render(<ReportViewer reportId="report-lineage-generated" onClose={() => {}} />);

    expect(await screen.findByRole("table", { name: "Lineage edges" })).toBeInTheDocument();
    expect(screen.queryByText(/\{"Dataset"/)).not.toBeInTheDocument();
    // Stage 6 item 4: the graph now also renders this same Dataset
    // reference as a node — expect at least one match, not exactly one.
    expect(screen.getAllByText("Dataset").length).toBeGreaterThan(0);
  });

  // Stage 3 item 2: INSPECTION_REPORT_DESIGN_SPEC.md §2.2 — a user must
  // be able to see that rows were excluded without reading raw JSON.
  it("shows a plain-language notice naming the count and row numbers when an Inspection Report's import_health has rejected rows", async () => {
    const result = makeReportWithContent({
      report: makeInspectionReport(),
      content: { import_health: { rows_read: 3, rows_rejected: 2, parse_error_count: 2, encoding: "utf-8", excluded_row_numbers: [3, 7] } },
    });
    invokeMock.mockResolvedValueOnce(result);

    render(<ReportViewer reportId="report-1" onClose={() => {}} />);

    expect(await screen.findByRole("status", { name: "Rows excluded at import notice" })).toHaveTextContent("2 row(s) were excluded as malformed/unreadable during import. First affected row number(s): 3, 7.");
  });

  it("shows no rows-excluded notice when import_health.rows_rejected is zero", async () => {
    const result = makeReportWithContent({
      report: makeInspectionReport(),
      content: { import_health: { rows_read: 3, rows_rejected: 0, parse_error_count: 0, encoding: "utf-8", excluded_row_numbers: [] } },
    });
    invokeMock.mockResolvedValueOnce(result);

    render(<ReportViewer reportId="report-1" onClose={() => {}} />);

    await screen.findAllByText("Inspection Report");
    expect(screen.queryByRole("status", { name: "Rows excluded at import notice" })).not.toBeInTheDocument();
  });

  it("shows the real error, not a fabricated fallback, when open_report rejects", async () => {
    invokeMock.mockRejectedValueOnce(new Error("not found"));
    render(<ReportViewer reportId="missing" onClose={() => {}} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("not found");
  });

  it("Close calls onClose", () => {
    const onClose = vi.fn();
    invokeMock.mockResolvedValueOnce(makeReportWithContent());
    render(<ReportViewer reportId="report-1" onClose={onClose} />);
    screen.getByRole("button", { name: "Close" }).click();
    expect(onClose).toHaveBeenCalled();
  });
});
