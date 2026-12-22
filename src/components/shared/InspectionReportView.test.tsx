import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { InspectionReportView } from "./InspectionReportView";
import type { InspectionResultsShape } from "./InspectionReportView";

// A realistic, fully-populated InspectionResults shape — built directly
// from `nikti_core::engines::inspection::{mod::InspectionResults,
// sections::*}`'s own struct fields (verified against the Rust source,
// not invented), for a small 3-row, 2-column dataset with one numeric
// and one string column, no sampling.
function fullContent(overrides: Partial<InspectionResultsShape> = {}): InspectionResultsShape {
  return {
    dataset_identity: { table_id: "t-1", row_count: 3, column_count: 2, content_fingerprint: "fp-abc123def456" },
    import_health: { rows_read: 3, rows_rejected: 0, parse_error_count: 0, encoding: "UTF-8", excluded_row_numbers: [] },
    dataset_shape: { row_count: 3, column_count: 2, estimated_memory_bytes: 2048 },
    completeness: { overall_missing_ratio: 0, completeness_map: [{ column: "id", missing_ratio: 0 }, { column: "name", missing_ratio: 0 }], high_missingness_columns: [] },
    data_types: { per_column: [["id", "Int64"], ["name", "String"]] },
    values_and_cardinality: {
      per_column: [{ column: "id", distinct_count: 3, distinct_ratio: 1 }, { column: "name", distinct_count: 3, distinct_ratio: 1 }],
      columns_with_100pct_uniqueness: ["id", "name"],
      high_cardinality_columns: ["id", "name"],
    },
    duplicates_and_matches: { exact_duplicate_row_count: 0, duplicate_row_ratio: 0 },
    number_profile: { per_column: [{ column: "id", min: 1, max: 3, mean: 2, std_dev: 1, quartiles: { q1: 1, q2_median: 2, q3: 3, iqr: 2 } }] },
    category_profile: { per_column: [{ column: "name", top_values: [["alice", 1], ["bob", 1]], rare_value_count: 0 }] },
    date_time_profile: { per_column: [] },
    text_profile: { per_column: [{ column: "name", min_length: 3, max_length: 5, mean_length: 4, long_text_count: 0 }] },
    format_patterns: { per_column: [{ column: "name", distinct_format_count: 2, dominant_format_ratio: 0.5 }] },
    whitespace_and_hidden_characters: { character_condition_table: [] },
    row_profile: { row_condition_index: [], rows_flagged_high_missingness: 0 },
    column_cards: [
      { column: "id", dtype: "Int64", missing_ratio: 0, distinct_count: 3, sample_values: ["1", "2", "3"] },
      { column: "name", dtype: "String", missing_ratio: 0, distinct_count: 3, sample_values: ["alice", "bob", "carol"] },
    ],
    column_relationships: { pairwise_numeric_coefficients: [] },
    distribution_views: { per_column: [{ column: "id", bins: [{ range_start: 1, range_end: 2, count: 2 }, { range_start: 2, range_end: 3, count: 1 }] }] },
    data_checks: {
      checks: [
        { check_name: "high_missingness_columns", detected_condition_count: 0 },
        { check_name: "exact_duplicate_rows", detected_condition_count: 0 },
        { check_name: "leading_or_trailing_whitespace_values", detected_condition_count: 0 },
        { check_name: "rows_flagged_high_missingness", detected_condition_count: 0 },
      ],
      total_detected_condition_count: 0,
    },
    metadata_coverage: { columns_with_type_metadata: 0, total_columns: 2 },
    evidence_trail: { table_id: "t-1", content_fingerprint: "fp-abc123def456", inspected_at: 1_700_000_000_000, engine_version: "0.1.0" },
    sampling: null,
    ...overrides,
  };
}

describe("InspectionReportView", () => {
  // QA Round 1, F6: IdChip's default `truncate={true}` elided these two
  // values to 8 characters + "…" — the full value was only ever in the
  // hover title, so a reader had to copy-paste just to read it. This
  // proves the report-specific fix: the full, untruncated value is now
  // the rendered text, not a slice, for both fields — using real
  // UUID-length ids (36 and 64 chars) where the old 8-char truncation
  // would otherwise be unambiguous and this test would catch it.
  it("shows the full Table ID and full Content Fingerprint, never truncated, in Dataset Identity and Evidence Trail", () => {
    const tableId = "11111111-2222-4333-8444-555555555555";
    const fingerprint = "a".repeat(64);
    render(<InspectionReportView content={fullContent({ dataset_identity: { table_id: tableId, row_count: 3, column_count: 2, content_fingerprint: fingerprint }, evidence_trail: { table_id: tableId, content_fingerprint: fingerprint, inspected_at: 1_700_000_000_000, engine_version: "0.1.0" } })} />);

    const identitySection = screen.getByLabelText("Dataset Identity");
    expect(identitySection).toHaveTextContent(tableId);
    expect(identitySection).toHaveTextContent(fingerprint);
    const evidenceSection = screen.getByLabelText("Evidence Trail");
    expect(evidenceSection).toHaveTextContent(tableId);
    expect(evidenceSection).toHaveTextContent(fingerprint);
    // Never just the old 8-char-elided prefix form anywhere in the report.
    expect(screen.queryByText(`${tableId.slice(0, 8)}…`)).not.toBeInTheDocument();
    expect(screen.queryByText(`${fingerprint.slice(0, 8)}…`)).not.toBeInTheDocument();
  });

  it("renders the Snapshot tiles from real measured fields, never a raw JSON dump of any section", () => {
    render(<InspectionReportView content={fullContent()} />);

    const snapshot = screen.getByLabelText("Inspection Snapshot");
    expect(snapshot).toHaveTextContent("3"); // rows
    expect(snapshot).toHaveTextContent("2"); // columns
    expect(snapshot).toHaveTextContent("6"); // cells = 3 * 2

    // No raw JSON of any section's own object shape anywhere in the document.
    expect(screen.queryByText(/"dataset_identity"/)).not.toBeInTheDocument();
    expect(screen.queryByText(/"completeness_map"/)).not.toBeInTheDocument();
    expect(screen.queryByText(/"per_column"/)).not.toBeInTheDocument();
  });

  it("shows the closed trust-label vocabulary, never Inferred or Calculated", () => {
    render(<InspectionReportView content={fullContent()} />);

    expect(screen.getAllByText("Full Data").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Measured").length).toBeGreaterThan(0);
    expect(screen.queryByText("Inferred")).not.toBeInTheDocument();
    expect(screen.queryByText("Calculated")).not.toBeInTheDocument();
  });

  it("renders Number Profile and Completeness as real tables with real values", () => {
    render(<InspectionReportView content={fullContent()} />);

    const numberTable = screen.getByRole("table", { name: "Number profile by column" });
    expect(numberTable).toBeInTheDocument();
    expect(screen.getByRole("table", { name: "Completeness by column" })).toBeInTheDocument();
    expect(numberTable).toHaveTextContent("1.00"); // min
    expect(numberTable).toHaveTextContent("3.00"); // max
  });

  it("renders one Column Card per column, with its real sample values", () => {
    render(<InspectionReportView content={fullContent()} />);

    const cards = screen.getByLabelText("Column Cards");
    expect(cards).toHaveTextContent("id");
    expect(cards).toHaveTextContent("Int64");
    expect(screen.getByText("alice, bob, carol")).toBeInTheDocument();
  });

  it("shows an honest empty state, not a crash, for a dtype with no matching columns", () => {
    render(<InspectionReportView content={fullContent({ date_time_profile: { per_column: [] } })} />);
    expect(screen.getByText("No date/time columns in this Table.")).toBeInTheDocument();
  });

  it("names the real sampled sections and real sample size when sampling occurred, labeling only those sections Sampled", () => {
    render(
      <InspectionReportView
        content={fullContent({
          sampling: { sample_size: 10000, sampling_method: "random, seed=0", seed: 0, full_row_count: 50000, sampled_row_count: 10000, affected_sections: ["Category Profile"] },
        })}
      />,
    );

    expect(screen.getByLabelText("Sampling Disclosure")).toHaveTextContent("10,000 of 50,000 rows were sampled");
    expect(screen.getByLabelText("Sampling Disclosure")).toHaveTextContent("Category Profile");
    // The Snapshot's Full Inspection tile reflects the real sampled state.
    expect(screen.getByLabelText("Inspection Snapshot")).toHaveTextContent("Sampled");
  });

  it("shows the plain-language rows-excluded notice when import_health reports rejected rows", () => {
    render(<InspectionReportView content={fullContent({ import_health: { rows_read: 10, rows_rejected: 1, parse_error_count: 1, encoding: "UTF-8", excluded_row_numbers: [4] } })} />);
    expect(screen.getByRole("status", { name: "Rows excluded at import notice" })).toHaveTextContent("1 row(s) were excluded as malformed/unreadable during import. First affected row number(s): 4.");
  });
});
