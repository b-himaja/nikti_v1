import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ValidationReportView } from "./ValidationReportView";
import type { ValidationReportContentShape } from "./ValidationReportView";

// A realistic ValidationReportContent — built directly from
// `nikti_core::engines::validation::mod::{ValidationResults,
// ValidationExecutionMetadata, RuleExecutionResult, ValidationSummary}`'s
// own struct fields (verified against the Rust source, not invented):
// one passed rule, one failed rule.
function content(overrides: Partial<ValidationReportContentShape> = {}): ValidationReportContentShape {
  return {
    results: {
      rule_results: [
        {
          rule_result_id: "r1",
          rule_id: "rl1",
          rule_instance_id: "ri1",
          function_id: "not_missing",
          outcome: "Passed",
          severity: "Error",
          evaluated_count: 194,
          passed_count: 194,
          failed_count: 0,
          affected_columns: ["order_id"],
          affected_rows_ref: null,
          message: "order_id is required",
          diagnostics: [],
        },
        {
          rule_result_id: "r2",
          rule_id: "rl2",
          rule_instance_id: "ri2",
          function_id: "in_range",
          outcome: "Failed",
          severity: "Warning",
          evaluated_count: 194,
          passed_count: 180,
          failed_count: 14,
          affected_columns: ["amount"],
          affected_rows_ref: { reference: "validation-failed-rows/r2.parquet", failed_row_count: 14 },
          message: "amount must be between 0 and 10000",
          diagnostics: [],
        },
      ],
      summary: {
        total_rules: 2,
        enabled_rules: 2,
        executed_rules: 2,
        passed_rules: 1,
        failed_rules: 1,
        not_executable_rules: 0,
        skipped_rules: 0,
        execution_error_rules: 0,
        critical_failures: 0,
        error_failures: 0,
        warning_failures: 1,
        information_failures: 0,
        overall_status: "Failed",
      },
      request_error: null,
    },
    execution_metadata: {
      execution_id: "e1",
      target_object_type: "Dataset",
      target_object_id: "d1",
      project_id: "p1",
      target_fingerprint: null,
      ruleset_id: "vr1",
      ruleset_version_id: "vrv1",
      ruleset_hash: "hash1",
      function_catalogue_version: "1.0.0",
      engine_version: "0.1.0",
      started_at: 1_700_000_000_000,
      completed_at: 1_700_000_000_500,
      actor: "nikti-app",
    },
    ...overrides,
  };
}

describe("ValidationReportView", () => {
  it("renders the real findings as a table, never a raw JSON dump of rule_results", () => {
    render(<ValidationReportView content={content()} />);

    const table = screen.getByRole("table", { name: "Validation findings" });
    expect(table).toHaveTextContent("not_missing");
    expect(table).toHaveTextContent("in_range");
    expect(table).toHaveTextContent("amount must be between 0 and 10000");
    expect(table).toHaveTextContent("7.2%"); // 14/194 failure rate

    expect(screen.queryByText(/"rule_results"/)).not.toBeInTheDocument();
    expect(screen.queryByText(/"affected_columns"/)).not.toBeInTheDocument();
  });

  it("shows the real rule-authored message in Corrective Notes only for failed rules", () => {
    render(<ValidationReportView content={content()} />);

    const notes = screen.getByLabelText("Corrective Notes");
    expect(notes).toHaveTextContent("amount must be between 0 and 10000");
    expect(notes).not.toHaveTextContent("order_id is required");
  });

  it("shows the real summary counts and overall status", () => {
    render(<ValidationReportView content={content()} />);

    const summary = screen.getByLabelText("Rule and Severity Summary");
    expect(summary).toHaveTextContent("2"); // total_rules
    expect(screen.getByLabelText("Execution Summary")).toHaveTextContent("Failed");
  });

  it("shows a prominent abort notice and no findings table when request_error is set", () => {
    render(<ValidationReportView content={content({ results: { rule_results: [], summary: content().results!.summary, request_error: "ruleset not found" } })} />);

    expect(screen.getByRole("alert", { name: "Validation Run Aborted" })).toHaveTextContent("ruleset not found");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows a human date for started/completed, never a raw epoch number", () => {
    render(<ValidationReportView content={content()} />);
    expect(screen.queryByText("1700000000000")).not.toBeInTheDocument();
  });
});
