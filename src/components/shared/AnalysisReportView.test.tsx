import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeTable } from "../../test/fixtures";
import { AnalysisReportView } from "./AnalysisReportView";
import type { AnalysisReportContentShape } from "./AnalysisReportView";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

// A realistic AnalysisReportContent — built directly from
// `nikti_core::engines::analysis::mod::{AnalysisResult,
// AnalysisExecutionMetadata, ProcedureResult, Measure, Finding,
// AnalysisSummary}`'s own struct fields (verified against the Rust
// source, not invented): one completed procedure with a measure and an
// association-candidate finding.
function content(overrides: Partial<AnalysisReportContentShape> = {}): AnalysisReportContentShape {
  return {
    result: {
      execution_status: "Completed",
      procedure_results: [
        {
          procedure_result_id: "pr1",
          procedure_id: "proc1",
          procedure_type: "AP-017",
          procedure_name: "Association Strength Ranking",
          status: "Completed",
          input_scope: ["revenue", "discount"],
          parameters_used: "Pearson { threshold: 0.5 }",
          measures: [{ measure_name: "pearson_r", value: 0.82, unit: "coefficient", input_columns: ["revenue", "discount"], method: "pearson", missing_policy: "pairwise_complete", denominator: 125000.0 }],
          output_table_refs: [],
          visual_output_refs: [],
          detail_refs: [],
          findings: [
            {
              finding_id: "f1",
              finding_type: "AssociationCandidate",
              statement: "revenue and discount show a strong positive association (r=0.82).",
              evidence_refs: [],
              affected_columns: ["revenue", "discount"],
              affected_rows_ref: null,
            },
          ],
          warnings: [],
          errors: [],
        },
      ],
      analysis_summary: {
        total_procedures: 1,
        completed_procedures: 1,
        completed_with_warnings: 0,
        skipped_procedures: 0,
        not_executable_procedures: 0,
        execution_error_procedures: 0,
        total_output_tables: 0,
        total_visual_outputs: 0,
        total_findings: 1,
        total_warnings: 0,
      },
      findings: [],
      fatal_error: null,
    },
    execution_metadata: {
      execution_id: "e1",
      target_object_type: "Dataset",
      target_object_id: "d1",
      project_id: "p1",
      analysis_ruleset_id: "ars1",
      analysis_ruleset_version_id: "arsv1",
      ruleset_hash: "hash1",
      analysis_procedure_catalogue_version: "1.0.0",
      engine_version: { rust_core: "0.1.0", python_env_hash: null },
      started_at: 1_700_000_000_000,
      completed_at: 1_700_000_000_500,
      actor: "nikti-app",
    },
    ...overrides,
  };
}

describe("AnalysisReportView", () => {
  it("renders one Panel per real procedure with its real name, never a raw JSON dump", () => {
    render(<AnalysisReportView content={content()} />);

    expect(screen.getByLabelText("Association Strength Ranking")).toBeInTheDocument();
    expect(screen.getByText("revenue and discount show a strong positive association (r=0.82).")).toBeInTheDocument();
    expect(screen.queryByText(/"procedure_results"/)).not.toBeInTheDocument();
    expect(screen.queryByText(/"measures"/)).not.toBeInTheDocument();
  });

  it("shows the real measure value and the finding type in the closed, spaced-out vocabulary", () => {
    render(<AnalysisReportView content={content()} />);

    expect(screen.getByText("0.8200")).toBeInTheDocument();
    expect(screen.getByText("Association Candidate")).toBeInTheDocument();
    expect(screen.queryByText("AssociationCandidate")).not.toBeInTheDocument();
  });

  it("shows the real procedure summary counts", () => {
    render(<AnalysisReportView content={content()} />);
    expect(screen.getByLabelText("Procedure Summary")).toHaveTextContent("1");
  });

  it("shows a prominent abort notice and no procedure panels when fatal_error is set", () => {
    render(<AnalysisReportView content={content({ result: { ...content().result!, fatal_error: ["RulesetError", "ruleset not found"] } })} />);

    expect(screen.getByRole("alert", { name: "Analysis Run Aborted" })).toHaveTextContent("RulesetError");
    expect(screen.getByRole("alert", { name: "Analysis Run Aborted" })).toHaveTextContent("ruleset not found");
    expect(screen.queryByLabelText("Association Strength Ranking")).not.toBeInTheDocument();
  });

  it("shows a human date for started/completed, never a raw epoch number", () => {
    render(<AnalysisReportView content={content()} />);
    expect(screen.queryByText("1700000000000")).not.toBeInTheDocument();
  });

  // Stage 5b item 4: same Target-row fix as the Validation Report view
  // (same raw "Dataset: d1" shape, same shared `ObjectRef`).
  it("shows the Target as the real Dataset name with a short id, when the caller knows it", () => {
    render(<AnalysisReportView content={content()} datasetNames={{ d1: "Orders (deduped)" }} />);

    expect(screen.getByText("Dataset — Orders (deduped)")).toBeInTheDocument();
    expect(screen.queryByText("Dataset: d1")).not.toBeInTheDocument();
  });

  it("resolves a Table Target's real name via open_table_information", async () => {
    invokeMock.mockResolvedValueOnce(makeTable({ id: "t1", descriptive_metadata: { table_name: "orders_messy", data_dictionary_id: null } }));

    render(<AnalysisReportView content={content({ execution_metadata: { ...content().execution_metadata!, target_object_type: "Table", target_object_id: "t1" } })} />);

    expect(invokeMock).toHaveBeenCalledWith("open_table_information", { tableId: "t1" });
    expect(await screen.findByText("Table — orders_messy")).toBeInTheDocument();
  });
});
