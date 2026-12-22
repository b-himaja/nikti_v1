import "./ReportDocument.css";
import "./InspectionReportView.css";

import type { ReactNode } from "react";

import { DataTable, IdChip, Panel, TrustLabelPill } from "../ui";
import type { DataTableColumn } from "../ui";

// Mirrors `nikti_core::engines::inspection::{mod::InspectionResults,
// sections::*}` exactly (read directly from the Rust source, not
// invented) — the real, unwrapped shape `open_report` returns as
// `content` for an Inspection Report. Every field is optional here only
// because this view must render something sane even for partial/future
// content; the backend itself always populates the full struct.
interface ColumnCompleteness {
  column: string;
  missing_ratio: number;
}
interface Completeness {
  overall_missing_ratio: number;
  completeness_map: ColumnCompleteness[];
  high_missingness_columns: string[];
}
interface DatasetIdentity {
  table_id: string;
  row_count: number;
  column_count: number;
  content_fingerprint: string;
}
interface ImportHealthShape {
  rows_read: number;
  rows_rejected: number;
  parse_error_count: number;
  encoding: string | null;
  excluded_row_numbers: number[];
}
interface DatasetShape {
  row_count: number;
  column_count: number;
  estimated_memory_bytes: number;
}
interface DataTypes {
  per_column: [string, string][];
}
interface ColumnCardinality {
  column: string;
  distinct_count: number;
  distinct_ratio: number;
}
interface ValuesAndCardinality {
  per_column: ColumnCardinality[];
  columns_with_100pct_uniqueness: string[];
  high_cardinality_columns: string[];
}
interface DuplicatesAndMatches {
  exact_duplicate_row_count: number;
  duplicate_row_ratio: number;
}
interface QuartileIqrSummary {
  q1: number;
  q2_median: number;
  q3: number;
  iqr: number;
}
interface NumericColumnProfile {
  column: string;
  min: number;
  max: number;
  mean: number;
  std_dev: number | null;
  quartiles: QuartileIqrSummary;
}
interface NumberProfile {
  per_column: NumericColumnProfile[];
}
interface CategoryColumnProfile {
  column: string;
  top_values: [string, number][];
  rare_value_count: number;
}
interface CategoryProfile {
  per_column: CategoryColumnProfile[];
}
interface DateTimeColumnProfile {
  column: string;
  min: string;
  max: string;
  distinct_count: number;
}
interface DateTimeProfile {
  per_column: DateTimeColumnProfile[];
}
interface TextColumnProfile {
  column: string;
  min_length: number;
  max_length: number;
  mean_length: number;
  long_text_count: number;
}
interface TextProfile {
  per_column: TextColumnProfile[];
}
interface FormatPatternProfile {
  column: string;
  distinct_format_count: number;
  dominant_format_ratio: number;
}
interface FormatPatterns {
  per_column: FormatPatternProfile[];
}
interface CharacterConditionEntry {
  column: string;
  leading_or_trailing_whitespace_count: number;
  control_char_count: number;
  non_ascii_count: number;
}
interface WhitespaceAndHiddenCharacters {
  character_condition_table: CharacterConditionEntry[];
}
interface RowCondition {
  row_index: number;
  missing_field_count: number;
}
interface RowProfile {
  row_condition_index: RowCondition[];
  rows_flagged_high_missingness: number;
}
interface ColumnCard {
  column: string;
  dtype: string;
  missing_ratio: number;
  distinct_count: number;
  sample_values: string[];
}
interface PairwiseCoefficient {
  column_a: string;
  column_b: string;
  pearson_coefficient: number;
}
interface ColumnRelationships {
  pairwise_numeric_coefficients: PairwiseCoefficient[];
}
interface HistogramBin {
  range_start: number;
  range_end: number;
  count: number;
}
interface ColumnHistogram {
  column: string;
  bins: HistogramBin[];
}
interface DistributionViews {
  per_column: ColumnHistogram[];
}
interface DataCheckResult {
  check_name: string;
  detected_condition_count: number;
}
interface DataChecks {
  checks: DataCheckResult[];
  total_detected_condition_count: number;
}
interface MetadataCoverage {
  columns_with_type_metadata: number;
  total_columns: number;
}
interface EvidenceTrail {
  table_id: string;
  content_fingerprint: string;
  inspected_at: number;
  engine_version: string;
}
interface SamplingDisclosure {
  sample_size: number;
  sampling_method: string;
  seed: number | null;
  full_row_count: number;
  sampled_row_count: number;
  affected_sections: string[];
}

export interface InspectionResultsShape {
  dataset_identity?: DatasetIdentity;
  import_health?: ImportHealthShape;
  dataset_shape?: DatasetShape;
  completeness?: Completeness;
  data_types?: DataTypes;
  values_and_cardinality?: ValuesAndCardinality;
  duplicates_and_matches?: DuplicatesAndMatches;
  number_profile?: NumberProfile;
  category_profile?: CategoryProfile;
  date_time_profile?: DateTimeProfile;
  text_profile?: TextProfile;
  format_patterns?: FormatPatterns;
  whitespace_and_hidden_characters?: WhitespaceAndHiddenCharacters;
  row_profile?: RowProfile;
  column_cards?: ColumnCard[];
  column_relationships?: ColumnRelationships;
  distribution_views?: DistributionViews;
  data_checks?: DataChecks;
  metadata_coverage?: MetadataCoverage;
  evidence_trail?: EvidenceTrail;
  sampling?: SamplingDisclosure | null;
}

function pct(ratio: number | undefined | null): string {
  return ratio === undefined || ratio === null ? "—" : `${(ratio * 100).toFixed(1)}%`;
}
function int(n: number | undefined | null): string {
  return n === undefined || n === null ? "—" : n.toLocaleString();
}
function dec(n: number | undefined | null, digits = 2): string {
  return n === undefined || n === null ? "—" : n.toFixed(digits);
}

// Stage 3 item 2: INSPECTION_REPORT_DESIGN_SPEC.md §2.2 (Import Health)
// lists "Rows skipped"/"Parse errors"/"Unreadable records" as V1
// Essential — a user should not have to read raw JSON to notice rows
// were excluded. Unchanged from the pre-item-5 version (same text, same
// `role="status"`) so the existing WebDriver proof
// (`e2e/import-diagnostics.mjs`) keeps matching it exactly.
export function ImportHealthNotice({ importHealth }: { importHealth: ImportHealthShape | undefined }) {
  if (!importHealth || !importHealth.rows_rejected) return null;
  const rowNumbers = importHealth.excluded_row_numbers ?? [];
  return (
    <p role="status" aria-label="Rows excluded at import notice">
      {importHealth.rows_rejected} row(s) were excluded as malformed/unreadable during import.
      {rowNumbers.length > 0 && ` First affected row number(s): ${rowNumbers.join(", ")}.`}
    </p>
  );
}

function Section({ index, title, subtitle, trustLabel, children }: { index: number; title: string; subtitle: string; trustLabel?: string; children: ReactNode }) {
  return (
    <Panel title={`${String(index).padStart(2, "0")}  ${title}`} ariaLabel={title}>
      <p className="rpt-section-subtitle">
        {subtitle} {trustLabel && <TrustLabelPill label={trustLabel} />}
      </p>
      {children}
    </Panel>
  );
}

function EmptyColumns({ dtype }: { dtype: string }) {
  return <p>No {dtype} columns in this Table.</p>;
}

// INSPECTION_REPORT_DESIGN_SPEC.md §6.8 — compact stat tiles, large
// JetBrains Mono value + small Slate label. "Mixed-Type Columns" from the
// spec's own example has no corresponding computed field (no section
// detects within-column type mixing) — substituted with the real
// high-missingness column count rather than fabricating a number.
function SnapshotTiles({ content }: { content: InspectionResultsShape }) {
  const identity = content.dataset_identity;
  const cells = identity ? identity.row_count * identity.column_count : null;
  const missingCells = cells !== null && content.completeness ? Math.round(content.completeness.overall_missing_ratio * cells) : null;
  const tiles: { label: string; value: ReactNode }[] = [
    { label: "Rows", value: int(identity?.row_count) },
    { label: "Columns", value: int(identity?.column_count) },
    { label: "Cells", value: int(cells) },
    { label: "Missing Cells", value: missingCells !== null ? `${int(missingCells)} (${pct(content.completeness?.overall_missing_ratio)})` : "—" },
    { label: "Duplicate Rows", value: int(content.duplicates_and_matches?.exact_duplicate_row_count) },
    { label: "High-Missingness Columns", value: int(content.completeness?.high_missingness_columns.length) },
    { label: "Parse Errors", value: int(content.import_health?.parse_error_count) },
    { label: "Full Inspection", value: <TrustLabelPill label={content.sampling ? "Sampled" : "FullData"} /> },
  ];
  return (
    <div className="rpt-snapshot-grid" aria-label="Inspection Snapshot">
      {tiles.map((t) => (
        <div className="rpt-tile" key={t.label}>
          <span className="rpt-tile__value">{t.value}</span>
          <span className="rpt-tile__label">{t.label}</span>
        </div>
      ))}
      {identity && (
        <div className="rpt-tile">
          <span className="rpt-tile__value">
            <IdChip value={identity.content_fingerprint} label="" truncate={false} />
          </span>
          <span className="rpt-tile__label">Dataset Fingerprint</span>
        </div>
      )}
    </div>
  );
}

function SamplingNotice({ sampling }: { sampling: SamplingDisclosure | null | undefined }) {
  if (!sampling) return null;
  return (
    <Panel ariaLabel="Sampling Disclosure">
      <p>
        {sampling.sampled_row_count.toLocaleString()} of {sampling.full_row_count.toLocaleString()} rows were sampled ({sampling.sampling_method}) for: {sampling.affected_sections.join(", ")}.
        Every other section measured the full dataset.
      </p>
    </Panel>
  );
}

// The full, section-by-section Inspection Report document —
// INSPECTION_REPORT_DESIGN_SPEC.md §4.6's recommended order, §6.7's
// section header convention ("06  Completeness"), §6.10's table rules
// (via the shared DataTable), and §6.13's closed trust-label vocabulary
// (via TrustLabelPill). Replaces the generic indented-JSON dump that
// previously stood in for every one of these 20 sections.
export function InspectionReportView({ content }: { content: InspectionResultsShape }) {
  const dtCols: DataTableColumn<[string, string]>[] = [
    { key: "column", header: "Column", render: ([c]) => c },
    { key: "dtype", header: "Type", render: ([, d]) => d },
  ];
  const completenessCols: DataTableColumn<ColumnCompleteness>[] = [
    { key: "column", header: "Column", render: (r) => r.column },
    { key: "missing_ratio", header: "Missing", numeric: true, render: (r) => pct(r.missing_ratio) },
  ];
  const cardinalityCols: DataTableColumn<ColumnCardinality>[] = [
    { key: "column", header: "Column", render: (r) => r.column },
    { key: "distinct_count", header: "Distinct Values", numeric: true, render: (r) => int(r.distinct_count) },
    { key: "distinct_ratio", header: "Distinct Ratio", numeric: true, render: (r) => pct(r.distinct_ratio) },
  ];
  const numberCols: DataTableColumn<NumericColumnProfile>[] = [
    { key: "column", header: "Column", render: (r) => r.column },
    { key: "min", header: "Min", numeric: true, render: (r) => dec(r.min) },
    { key: "max", header: "Max", numeric: true, render: (r) => dec(r.max) },
    { key: "mean", header: "Mean", numeric: true, render: (r) => dec(r.mean) },
    { key: "std_dev", header: "Std Dev", numeric: true, render: (r) => dec(r.std_dev) },
    { key: "median", header: "Median", numeric: true, render: (r) => dec(r.quartiles.q2_median) },
    { key: "iqr", header: "IQR", numeric: true, render: (r) => dec(r.quartiles.iqr) },
  ];
  const categoryCols: DataTableColumn<CategoryColumnProfile>[] = [
    { key: "column", header: "Column", render: (r) => r.column },
    { key: "top_values", header: "Top Values", render: (r) => r.top_values.map(([v, c]) => `${v} (${c})`).join(", ") || "—" },
    { key: "rare_value_count", header: "Rare Values", numeric: true, render: (r) => int(r.rare_value_count) },
  ];
  const dateTimeCols: DataTableColumn<DateTimeColumnProfile>[] = [
    { key: "column", header: "Column", render: (r) => r.column },
    { key: "min", header: "Earliest", render: (r) => r.min },
    { key: "max", header: "Latest", render: (r) => r.max },
    { key: "distinct_count", header: "Distinct Values", numeric: true, render: (r) => int(r.distinct_count) },
  ];
  const textCols: DataTableColumn<TextColumnProfile>[] = [
    { key: "column", header: "Column", render: (r) => r.column },
    { key: "min_length", header: "Min Length", numeric: true, render: (r) => int(r.min_length) },
    { key: "max_length", header: "Max Length", numeric: true, render: (r) => int(r.max_length) },
    { key: "mean_length", header: "Mean Length", numeric: true, render: (r) => dec(r.mean_length, 1) },
    { key: "long_text_count", header: "Long Values", numeric: true, render: (r) => int(r.long_text_count) },
  ];
  const formatCols: DataTableColumn<FormatPatternProfile>[] = [
    { key: "column", header: "Column", render: (r) => r.column },
    { key: "distinct_format_count", header: "Distinct Formats", numeric: true, render: (r) => int(r.distinct_format_count) },
    { key: "dominant_format_ratio", header: "Dominant Format Share", numeric: true, render: (r) => pct(r.dominant_format_ratio) },
  ];
  const whitespaceCols: DataTableColumn<CharacterConditionEntry>[] = [
    { key: "column", header: "Column", render: (r) => r.column },
    { key: "whitespace", header: "Leading/Trailing Whitespace", numeric: true, render: (r) => int(r.leading_or_trailing_whitespace_count) },
    { key: "control", header: "Control Characters", numeric: true, render: (r) => int(r.control_char_count) },
    { key: "non_ascii", header: "Non-ASCII Characters", numeric: true, render: (r) => int(r.non_ascii_count) },
  ];
  const rowConditionCols: DataTableColumn<RowCondition>[] = [
    { key: "row_index", header: "Row", numeric: true, render: (r) => int(r.row_index) },
    { key: "missing_field_count", header: "Missing Fields", numeric: true, render: (r) => int(r.missing_field_count) },
  ];
  const pairwiseCols: DataTableColumn<PairwiseCoefficient>[] = [
    { key: "pair", header: "Column Pair", render: (r) => `${r.column_a} ↔ ${r.column_b}` },
    { key: "pearson", header: "Pearson Coefficient", numeric: true, render: (r) => dec(r.pearson_coefficient, 3) },
  ];
  const histogramCols = (col: ColumnHistogram): DataTableColumn<HistogramBin>[] => [
    { key: "range", header: `${col.column} range`, render: (b) => `${dec(b.range_start)} – ${dec(b.range_end)}` },
    { key: "count", header: "Count", numeric: true, render: (b) => int(b.count) },
  ];
  const checkCols: DataTableColumn<DataCheckResult>[] = [
    { key: "check_name", header: "Check", render: (r) => r.check_name },
    { key: "count", header: "Detected", numeric: true, render: (r) => int(r.detected_condition_count) },
  ];

  const sampled = (section: string) => content.sampling?.affected_sections.includes(section) ?? false;

  return (
    <div className="rpt-sections">
      <SnapshotTiles content={content} />
      <ImportHealthNotice importHealth={content.import_health} />
      <SamplingNotice sampling={content.sampling} />

      <Section index={1} title="Dataset Identity" subtitle="What this Inspection Report is about." trustLabel="Metadata">
        <dl>
          <dt>Table ID</dt>
          <dd>{content.dataset_identity ? <IdChip value={content.dataset_identity.table_id} truncate={false} /> : "—"}</dd>
          <dt>Row Count</dt>
          <dd className="mono">{int(content.dataset_identity?.row_count)}</dd>
          <dt>Column Count</dt>
          <dd className="mono">{int(content.dataset_identity?.column_count)}</dd>
          <dt>Content Fingerprint</dt>
          <dd>{content.dataset_identity ? <IdChip value={content.dataset_identity.content_fingerprint} truncate={false} /> : "—"}</dd>
        </dl>
      </Section>

      <Section index={2} title="Import Health" subtitle="What happened while reading the source file." trustLabel="Metadata">
        <dl>
          <dt>Rows Read</dt>
          <dd className="mono">{int(content.import_health?.rows_read)}</dd>
          <dt>Rows Rejected</dt>
          <dd className="mono">{int(content.import_health?.rows_rejected)}</dd>
          <dt>Parse Errors</dt>
          <dd className="mono">{int(content.import_health?.parse_error_count)}</dd>
          <dt>Encoding</dt>
          <dd>{content.import_health?.encoding ?? "—"}</dd>
        </dl>
      </Section>

      <Section index={3} title="Dataset Shape" subtitle="Overall size of the dataset in memory.">
        <dl>
          <dt>Row Count</dt>
          <dd className="mono">{int(content.dataset_shape?.row_count)}</dd>
          <dt>Column Count</dt>
          <dd className="mono">{int(content.dataset_shape?.column_count)}</dd>
          <dt>Estimated Memory</dt>
          <dd className="mono">{content.dataset_shape ? `${(content.dataset_shape.estimated_memory_bytes / 1024).toFixed(1)} KB` : "—"}</dd>
        </dl>
      </Section>

      <Section index={4} title="Completeness" subtitle="Where values are absent in the dataset." trustLabel="Measured">
        <p>
          Overall missing ratio: <span className="mono">{pct(content.completeness?.overall_missing_ratio)}</span>
        </p>
        {content.completeness && content.completeness.completeness_map.length > 0 ? (
          <DataTable ariaLabel="Completeness by column" columns={completenessCols} rows={content.completeness.completeness_map} rowKey={(r) => r.column} />
        ) : (
          <EmptyColumns dtype="" />
        )}
      </Section>

      <Section index={5} title="Data Types" subtitle="The real, native data type of every column.">
        {content.data_types && content.data_types.per_column.length > 0 ? (
          <DataTable ariaLabel="Data types by column" columns={dtCols} rows={content.data_types.per_column} rowKey={([c]) => c} />
        ) : (
          <EmptyColumns dtype="" />
        )}
      </Section>

      <Section index={6} title="Values & Cardinality" subtitle="How many distinct values each column holds." trustLabel="Derived">
        {content.values_and_cardinality && content.values_and_cardinality.per_column.length > 0 ? (
          <DataTable ariaLabel="Cardinality by column" columns={cardinalityCols} rows={content.values_and_cardinality.per_column} rowKey={(r) => r.column} />
        ) : (
          <EmptyColumns dtype="" />
        )}
      </Section>

      <Section index={7} title="Duplicates & Matches" subtitle="Exact duplicate rows across the whole dataset." trustLabel="Derived">
        <dl>
          <dt>Exact Duplicate Rows</dt>
          <dd className="mono">{int(content.duplicates_and_matches?.exact_duplicate_row_count)}</dd>
          <dt>Duplicate Row Ratio</dt>
          <dd className="mono">{pct(content.duplicates_and_matches?.duplicate_row_ratio)}</dd>
        </dl>
      </Section>

      <Panel title="15  Column Cards" ariaLabel="Column Cards">
        <p className="rpt-section-subtitle">One compact card per column.</p>
        {content.column_cards && content.column_cards.length > 0 ? (
          <div className="insp-column-cards">
            {content.column_cards.map((c) => (
              <div className="insp-column-card" key={c.column}>
                <p className="insp-column-card__name">{c.column}</p>
                <p className="insp-column-card__dtype">{c.dtype}</p>
                <dl>
                  <dt>Missing</dt>
                  <dd className="mono">{pct(c.missing_ratio)}</dd>
                  <dt>Distinct</dt>
                  <dd className="mono">{int(c.distinct_count)}</dd>
                  <dt>Samples</dt>
                  <dd className="mono">{c.sample_values.join(", ") || "—"}</dd>
                </dl>
              </div>
            ))}
          </div>
        ) : (
          <p>No columns.</p>
        )}
      </Panel>

      <Section index={8} title="Number Profile" subtitle="Summary statistics for every numeric column." trustLabel="Derived">
        {content.number_profile && content.number_profile.per_column.length > 0 ? (
          <DataTable ariaLabel="Number profile by column" columns={numberCols} rows={content.number_profile.per_column} rowKey={(r) => r.column} />
        ) : (
          <EmptyColumns dtype="numeric" />
        )}
      </Section>

      <Section index={9} title="Category Profile" subtitle="Most common values in categorical columns." trustLabel={sampled("Category Profile") ? "Sampled" : "Measured"}>
        {content.category_profile && content.category_profile.per_column.length > 0 ? (
          <DataTable ariaLabel="Category profile by column" columns={categoryCols} rows={content.category_profile.per_column} rowKey={(r) => r.column} />
        ) : (
          <EmptyColumns dtype="categorical" />
        )}
      </Section>

      <Section index={10} title="Date & Time Profile" subtitle="Range and distinct values of temporal columns." trustLabel="Measured">
        {content.date_time_profile && content.date_time_profile.per_column.length > 0 ? (
          <DataTable ariaLabel="Date and time profile by column" columns={dateTimeCols} rows={content.date_time_profile.per_column} rowKey={(r) => r.column} />
        ) : (
          <EmptyColumns dtype="date/time" />
        )}
      </Section>

      <Section index={11} title="Text Profile" subtitle="Length statistics for text columns." trustLabel={sampled("Text Profile") ? "Sampled" : "Measured"}>
        {content.text_profile && content.text_profile.per_column.length > 0 ? (
          <DataTable ariaLabel="Text profile by column" columns={textCols} rows={content.text_profile.per_column} rowKey={(r) => r.column} />
        ) : (
          <EmptyColumns dtype="text" />
        )}
      </Section>

      <Section index={12} title="Format Patterns" subtitle="Structural shape consistency within each column." trustLabel={sampled("Format Patterns") ? "Sampled" : "Pattern"}>
        {content.format_patterns && content.format_patterns.per_column.length > 0 ? (
          <DataTable ariaLabel="Format patterns by column" columns={formatCols} rows={content.format_patterns.per_column} rowKey={(r) => r.column} />
        ) : (
          <EmptyColumns dtype="" />
        )}
      </Section>

      <Section index={13} title="Whitespace & Hidden Characters" subtitle="Stray whitespace and non-printable characters." trustLabel={sampled("Whitespace & Hidden Characters") ? "Sampled" : "Detected"}>
        {content.whitespace_and_hidden_characters && content.whitespace_and_hidden_characters.character_condition_table.length > 0 ? (
          <DataTable ariaLabel="Whitespace and hidden characters by column" columns={whitespaceCols} rows={content.whitespace_and_hidden_characters.character_condition_table} rowKey={(r) => r.column} />
        ) : (
          <EmptyColumns dtype="" />
        )}
      </Section>

      <Section index={14} title="Row Profile" subtitle="Rows with an unusually high number of missing fields." trustLabel="Derived">
        <p>
          Rows flagged for high missingness: <span className="mono">{int(content.row_profile?.rows_flagged_high_missingness)}</span>
        </p>
        {content.row_profile && content.row_profile.row_condition_index.length > 0 ? (
          <DataTable ariaLabel="Flagged rows" columns={rowConditionCols} rows={content.row_profile.row_condition_index} rowKey={(r) => String(r.row_index)} />
        ) : (
          <p>No rows flagged.</p>
        )}
      </Section>

      <Section index={16} title="Column Pair Measurements" subtitle="Linear correlation between numeric column pairs." trustLabel={sampled("Column Relationships") ? "Sampled" : "Derived"}>
        {content.column_relationships && content.column_relationships.pairwise_numeric_coefficients.length > 0 ? (
          <DataTable ariaLabel="Column pair measurements" columns={pairwiseCols} rows={content.column_relationships.pairwise_numeric_coefficients} rowKey={(r) => `${r.column_a}:${r.column_b}`} />
        ) : (
          <p>Fewer than two numeric columns — no pairs to measure.</p>
        )}
      </Section>

      <Panel title="17  Distribution Views" ariaLabel="Distribution Views">
        <p className="rpt-section-subtitle">Histogram bins for every numeric column. {sampled("Distribution Views") && <TrustLabelPill label="Sampled" />}</p>
        {content.distribution_views && content.distribution_views.per_column.length > 0 ? (
          content.distribution_views.per_column.map((col) => <DataTable key={col.column} ariaLabel={`${col.column} distribution`} columns={histogramCols(col)} rows={col.bins} rowKey={(b) => `${b.range_start}`} compact />)
        ) : (
          <EmptyColumns dtype="numeric" />
        )}
      </Panel>

      <Section index={18} title="Data Checks" subtitle="Fixed, built-in checks run against this dataset." trustLabel="Derived">
        {content.data_checks && content.data_checks.checks.length > 0 ? (
          <>
            <DataTable ariaLabel="Data checks" columns={checkCols} rows={content.data_checks.checks} rowKey={(r) => r.check_name} />
            <p>
              Total detected conditions: <span className="mono">{int(content.data_checks.total_detected_condition_count)}</span>
            </p>
          </>
        ) : (
          <p>No checks recorded.</p>
        )}
      </Section>

      <Section index={19} title="Metadata Coverage" subtitle="How many columns carry Data Dictionary type metadata." trustLabel="Metadata">
        <p>
          <span className="mono">{int(content.metadata_coverage?.columns_with_type_metadata)}</span> of <span className="mono">{int(content.metadata_coverage?.total_columns)}</span> columns have type
          metadata.
        </p>
      </Section>

      <Section index={20} title="Evidence Trail" subtitle="Exactly what was inspected, when, and by which engine version." trustLabel="Metadata">
        <dl>
          <dt>Table ID</dt>
          <dd>{content.evidence_trail ? <IdChip value={content.evidence_trail.table_id} truncate={false} /> : "—"}</dd>
          <dt>Content Fingerprint</dt>
          <dd>{content.evidence_trail ? <IdChip value={content.evidence_trail.content_fingerprint} truncate={false} /> : "—"}</dd>
          <dt>Engine Version</dt>
          <dd className="mono">{content.evidence_trail?.engine_version ?? "—"}</dd>
        </dl>
      </Section>
    </div>
  );
}
