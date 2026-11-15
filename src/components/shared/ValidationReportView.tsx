import "./ReportDocument.css";

import { DataTable, IdChip, Notice, Panel, StatusPill } from "../ui";
import type { DataTableColumn } from "../ui";
import { formatTimestamp } from "../../utils/format";
import { ObjectRef } from "./ObjectRef";

// Mirrors `nikti_core::engines::validation::mod::{ValidationResults,
// ValidationExecutionMetadata, RuleExecutionResult, ValidationSummary}`
// exactly (read directly from the Rust source, not invented). The
// backend's own `sections: Vec<{name, body}>` pre-rendered plain-text
// fallback is deliberately not used here — each `body` is a `format!()`/
// Rust-Debug string, not structured data a real UI should build on; this
// view renders `results`/`execution_metadata` directly instead, the same
// choice `InspectionReportView` made over `emitted_metrics`.
type RuleOutcome = "Passed" | "Failed" | "NotExecutable" | "Skipped" | "ExecutionError";
type Severity = "Critical" | "Error" | "Warning" | "Information";
type OverallStatus = "Passed" | "Failed" | "CompletedWithErrors" | "Cancelled" | "FailedExecution";
type TargetObjectType = "Table" | "Dataset";

interface AffectedRowsRef {
  reference: string;
  failed_row_count: number;
}

interface RuleExecutionResult {
  rule_result_id: string;
  rule_id: string;
  rule_instance_id: string;
  function_id: string;
  outcome: RuleOutcome;
  severity: Severity;
  evaluated_count: number;
  passed_count: number;
  failed_count: number;
  affected_columns: string[];
  affected_rows_ref: AffectedRowsRef | null;
  message: string;
  diagnostics: string[];
}

interface ValidationSummary {
  total_rules: number;
  enabled_rules: number;
  executed_rules: number;
  passed_rules: number;
  failed_rules: number;
  not_executable_rules: number;
  skipped_rules: number;
  execution_error_rules: number;
  critical_failures: number;
  error_failures: number;
  warning_failures: number;
  information_failures: number;
  overall_status: OverallStatus;
}

interface ValidationResults {
  rule_results: RuleExecutionResult[];
  summary: ValidationSummary;
  request_error: string | null;
}

interface ValidationExecutionMetadata {
  execution_id: string;
  target_object_type: TargetObjectType;
  target_object_id: string;
  project_id: string | null;
  target_fingerprint: string | null;
  ruleset_id: string;
  ruleset_version_id: string;
  ruleset_hash: string;
  function_catalogue_version: string;
  engine_version: string;
  started_at: number;
  completed_at: number;
  actor: string;
}

export interface ValidationReportContentShape {
  results?: ValidationResults;
  execution_metadata?: ValidationExecutionMetadata;
}

function pct(numerator: number, denominator: number): string {
  return denominator === 0 ? "—" : `${((numerator / denominator) * 100).toFixed(1)}%`;
}

const FINDINGS_COLUMNS: DataTableColumn<RuleExecutionResult>[] = [
  { key: "function", header: "Function", render: (r) => <span className="mono">{r.function_id}</span> },
  { key: "severity", header: "Severity", render: (r) => <StatusPill state={r.severity} /> },
  { key: "outcome", header: "Outcome", render: (r) => <StatusPill state={r.outcome} /> },
  { key: "columns", header: "Columns", render: (r) => r.affected_columns.join(", ") || "—" },
  { key: "evaluated", header: "Evaluated", numeric: true, render: (r) => r.evaluated_count.toLocaleString() },
  { key: "failed", header: "Failed", numeric: true, render: (r) => r.failed_count.toLocaleString() },
  { key: "failure_rate", header: "Failure Rate", numeric: true, render: (r) => pct(r.failed_count, r.evaluated_count) },
  { key: "message", header: "Message", render: (r) => r.message },
];

// INSPECTION_REPORT_DESIGN_SPEC.md-style document rendering applied to
// VALIDATION_DESIGN_SPEC.md §5.9-§5.14's real structure: Execution
// Summary, Rule & Severity Summary, Validation Findings, Corrective
// Notes (§5.11 — rule-authored `message` text only, never engine-
// invented wording), Execution Metadata. §5.12's interactive
// requirements (outline nav, filter, open failed-row/source/ruleset
// detail, export) all depend on commands that don't exist yet — this
// renders a clean read-only document instead, the same posture
// InspectionReportView took for its own out-of-scope interactivity.
export function ValidationReportView({ content, datasetNames }: { content: ValidationReportContentShape; datasetNames?: Record<string, string> }) {
  const { results, execution_metadata: meta } = content;

  if (results?.request_error) {
    return (
      <Notice kind="error" ariaLabel="Validation Run Aborted">
        The validation run did not complete: {results.request_error}
      </Notice>
    );
  }

  const failedRules = (results?.rule_results ?? []).filter((r) => r.outcome === "Failed" && r.message);

  return (
    <div className="rpt-sections">
      <Panel title="Execution Summary" ariaLabel="Execution Summary">
        <dl>
          <dt>Overall Status</dt>
          <dd>{results ? <StatusPill state={results.summary.overall_status} /> : "—"}</dd>
          <dt>Target</dt>
          <dd>{meta ? <ObjectRef type={meta.target_object_type} id={meta.target_object_id} datasetName={datasetNames?.[meta.target_object_id]} /> : "—"}</dd>
          <dt>Started</dt>
          <dd>{meta ? formatTimestamp(meta.started_at) : "—"}</dd>
          <dt>Completed</dt>
          <dd>{meta ? formatTimestamp(meta.completed_at) : "—"}</dd>
          <dt>Actor</dt>
          <dd>{meta?.actor ?? "—"}</dd>
        </dl>
      </Panel>

      <Panel title="Rule & Severity Summary" ariaLabel="Rule and Severity Summary">
        <div className="rpt-snapshot-grid">
          {[
            { label: "Total Rules", value: results?.summary.total_rules },
            { label: "Executed", value: results?.summary.executed_rules },
            { label: "Passed", value: results?.summary.passed_rules },
            { label: "Failed", value: results?.summary.failed_rules },
            { label: "Not Executable", value: results?.summary.not_executable_rules },
            { label: "Skipped", value: results?.summary.skipped_rules },
            { label: "Critical Failures", value: results?.summary.critical_failures },
            { label: "Error Failures", value: results?.summary.error_failures },
            { label: "Warning Failures", value: results?.summary.warning_failures },
            { label: "Information Failures", value: results?.summary.information_failures },
          ].map((t) => (
            <div className="rpt-tile" key={t.label}>
              <span className="rpt-tile__value">{t.value?.toLocaleString() ?? "—"}</span>
              <span className="rpt-tile__label">{t.label}</span>
            </div>
          ))}
        </div>
      </Panel>

      <Panel title="Validation Findings" ariaLabel="Validation Findings">
        {results && results.rule_results.length > 0 ? (
          <DataTable ariaLabel="Validation findings" columns={FINDINGS_COLUMNS} rows={results.rule_results} rowKey={(r) => r.rule_result_id} />
        ) : (
          <p>No rules were evaluated.</p>
        )}
      </Panel>

      <Panel title="Corrective Notes" ariaLabel="Corrective Notes">
        <p className="rpt-section-subtitle">Rule-authored corrective notes, where available.</p>
        {failedRules.length > 0 ? (
          <ul>
            {failedRules.map((r) => (
              <li key={r.rule_result_id}>{r.message}</li>
            ))}
          </ul>
        ) : (
          <p>No failed rules.</p>
        )}
      </Panel>

      <Panel title="Execution Metadata" ariaLabel="Execution Metadata">
        <dl>
          <dt>Execution ID</dt>
          <dd>{meta ? <IdChip value={meta.execution_id} /> : "—"}</dd>
          <dt>Ruleset ID</dt>
          <dd>{meta ? <IdChip value={meta.ruleset_id} /> : "—"}</dd>
          <dt>Ruleset Version ID</dt>
          <dd>{meta ? <IdChip value={meta.ruleset_version_id} /> : "—"}</dd>
          <dt>Ruleset Hash</dt>
          <dd className="mono">{meta?.ruleset_hash ?? "—"}</dd>
          <dt>Function Catalogue Version</dt>
          <dd className="mono">{meta?.function_catalogue_version ?? "—"}</dd>
          <dt>Engine Version</dt>
          <dd className="mono">{meta?.engine_version ?? "—"}</dd>
        </dl>
      </Panel>
    </div>
  );
}
