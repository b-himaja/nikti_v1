import "./ReportDocument.css";

import { Badge, DataTable, IdChip, Notice, Panel, StatusPill } from "../ui";
import type { DataTableColumn } from "../ui";
import { formatTimestamp } from "../../utils/format";
import { ObjectRef } from "./ObjectRef";

// Mirrors `nikti_core::engines::analysis::mod::{AnalysisResult,
// AnalysisExecutionMetadata, ProcedureResult, Measure, Finding,
// AnalysisSummary}` exactly (read directly from the Rust source, not
// invented). Same choice as Validation/Inspection: built from `result`/
// `execution_metadata` directly, not the backend's own pre-rendered
// plain-text `sections` fallback.
type ExecutionStatus = "Queued" | "Preparing" | "Executing" | "Aggregating" | "SubmittingReportRequest" | "Completed" | "CompletedWithWarnings" | "Cancelled" | "Failed";
type ProcedureStatus = "Completed" | "CompletedWithWarnings" | "Skipped" | "NotExecutable" | "ExecutionError";
type FindingType = "MeasuredObservation" | "AssociationCandidate" | "DependencyCandidate" | "BoundaryCandidate" | "RetentionEvidence" | "RowAttentionEvidence" | "ProcedureWarning";
type AnalysisErrorCategory = "RequestError" | "TargetError" | "RulesetError" | "BindingError" | "DependencyError" | "ProcedureExecutionError" | "EngineError" | "ResourceError" | "ReportRequestError";
type TargetObjectType = "Table" | "Dataset";

interface Measure {
  measure_name: string;
  value: number;
  unit: string | null;
  input_columns: string[];
  method: string;
  missing_policy: string;
  denominator: number | null;
}

interface Finding {
  finding_id: string;
  finding_type: FindingType;
  statement: string;
  evidence_refs: string[];
  affected_columns: string[];
  affected_rows_ref: string | null;
}

interface OutputTableRef {
  name: string;
  reference: string;
  row_count: number;
  columns: string[];
}

interface VisualOutputRef {
  visual_type: string;
  reference: string;
}

interface ProcedureResult {
  procedure_result_id: string;
  procedure_id: string;
  procedure_type: string;
  procedure_name: string;
  status: ProcedureStatus;
  input_scope: string[];
  parameters_used: string;
  measures: Measure[];
  output_table_refs: OutputTableRef[];
  visual_output_refs: VisualOutputRef[];
  detail_refs: string[];
  findings: Finding[];
  warnings: string[];
  errors: string[];
}

interface AnalysisSummary {
  total_procedures: number;
  completed_procedures: number;
  completed_with_warnings: number;
  skipped_procedures: number;
  not_executable_procedures: number;
  execution_error_procedures: number;
  total_output_tables: number;
  total_visual_outputs: number;
  total_findings: number;
  total_warnings: number;
}

interface AnalysisResult {
  execution_status: ExecutionStatus;
  procedure_results: ProcedureResult[];
  analysis_summary: AnalysisSummary;
  findings: Finding[];
  fatal_error: [AnalysisErrorCategory, string] | null;
}

interface AnalysisExecutionMetadata {
  execution_id: string;
  target_object_type: TargetObjectType;
  target_object_id: string;
  project_id: string | null;
  analysis_ruleset_id: string;
  analysis_ruleset_version_id: string;
  ruleset_hash: string;
  analysis_procedure_catalogue_version: string;
  engine_version: { rust_core: string; python_env_hash: string | null };
  started_at: number;
  completed_at: number;
  actor: string;
}

export interface AnalysisReportContentShape {
  result?: AnalysisResult;
  execution_metadata?: AnalysisExecutionMetadata;
}

// ANALYSIS_DESIGN_SPEC.md §6.15: spaced-out words, never the raw
// PascalCase enum spelling verbatim.
function findingTypeLabel(t: FindingType): string {
  return t.replace(/([a-z])([A-Z])/g, "$1 $2");
}

const MEASURE_COLUMNS: DataTableColumn<Measure>[] = [
  { key: "name", header: "Measure", render: (m) => m.measure_name },
  { key: "value", header: "Value", numeric: true, render: (m) => m.value.toFixed(4) },
  { key: "unit", header: "Unit", render: (m) => m.unit ?? "—" },
  { key: "columns", header: "Columns", render: (m) => m.input_columns.join(", ") || "—" },
  { key: "method", header: "Method", render: (m) => m.method },
];

const FINDING_COLUMNS: DataTableColumn<Finding>[] = [
  { key: "type", header: "Finding Type", render: (f) => <Badge variant="neutral">{findingTypeLabel(f.finding_type)}</Badge> },
  { key: "statement", header: "Statement", render: (f) => f.statement },
  { key: "columns", header: "Columns", render: (f) => f.affected_columns.join(", ") || "—" },
];

function ProcedurePanel({ procedure }: { procedure: ProcedureResult }) {
  return (
    <Panel title={procedure.procedure_name} ariaLabel={procedure.procedure_name}>
      <p className="rpt-section-subtitle">
        {procedure.procedure_type} <StatusPill state={procedure.status} />
      </p>
      <dl>
        <dt>Input Scope</dt>
        <dd>{procedure.input_scope.join(", ") || "—"}</dd>
        <dt>Parameters</dt>
        <dd className="mono">{procedure.parameters_used}</dd>
      </dl>
      {procedure.measures.length > 0 && <DataTable ariaLabel={`${procedure.procedure_name} measures`} columns={MEASURE_COLUMNS} rows={procedure.measures} rowKey={(m) => m.measure_name} compact />}
      {procedure.findings.length > 0 && (
        <DataTable ariaLabel={`${procedure.procedure_name} findings`} columns={FINDING_COLUMNS} rows={procedure.findings} rowKey={(f) => f.finding_id} compact />
      )}
      {procedure.output_table_refs.length > 0 && (
        <ul>
          {procedure.output_table_refs.map((t) => (
            <li className="mono" key={t.name}>
              Output table: {t.name} ({t.row_count.toLocaleString()} rows)
            </li>
          ))}
        </ul>
      )}
      {procedure.visual_output_refs.length > 0 && (
        <ul>
          {procedure.visual_output_refs.map((v, i) => (
            <li className="mono" key={i}>
              {v.visual_type} — see reference
            </li>
          ))}
        </ul>
      )}
      {procedure.warnings.length > 0 && (
        <Notice kind="warning" ariaLabel={`${procedure.procedure_name} warnings`}>
          {procedure.warnings.join(" ")}
        </Notice>
      )}
      {procedure.errors.length > 0 && (
        <Notice kind="error" ariaLabel={`${procedure.procedure_name} errors`}>
          {procedure.errors.join(" ")}
        </Notice>
      )}
    </Panel>
  );
}

// ANALYSIS_DESIGN_SPEC.md §6.12-§6.16 applied the same way
// InspectionReportView applied §2/§4.6/§6.7-§6.13: an Execution Summary,
// one Panel per real ProcedureResult (§6.13's field order), a flattened
// Findings table, and §6.16's rule that a `fatal_error` means the whole
// run aborted — rendered prominently, with no procedure table beneath it.
export function AnalysisReportView({ content, datasetNames }: { content: AnalysisReportContentShape; datasetNames?: Record<string, string> }) {
  const { result, execution_metadata: meta } = content;

  if (result?.fatal_error) {
    const [category, message] = result.fatal_error;
    return (
      <Notice kind="error" ariaLabel="Analysis Run Aborted">
        The analysis run did not complete ({category}): {message}
      </Notice>
    );
  }

  return (
    <div className="rpt-sections">
      <Panel title="Execution Summary" ariaLabel="Execution Summary">
        <dl>
          <dt>Execution Status</dt>
          <dd>{result ? <StatusPill state={result.execution_status} /> : "—"}</dd>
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

      <Panel title="Procedure Summary" ariaLabel="Procedure Summary">
        <div className="rpt-snapshot-grid">
          {[
            { label: "Total Procedures", value: result?.analysis_summary.total_procedures },
            { label: "Completed", value: result?.analysis_summary.completed_procedures },
            { label: "Completed With Warnings", value: result?.analysis_summary.completed_with_warnings },
            { label: "Skipped", value: result?.analysis_summary.skipped_procedures },
            { label: "Not Executable", value: result?.analysis_summary.not_executable_procedures },
            { label: "Total Findings", value: result?.analysis_summary.total_findings },
            { label: "Output Tables", value: result?.analysis_summary.total_output_tables },
            { label: "Visual Outputs", value: result?.analysis_summary.total_visual_outputs },
          ].map((t) => (
            <div className="rpt-tile" key={t.label}>
              <span className="rpt-tile__value">{t.value?.toLocaleString() ?? "—"}</span>
              <span className="rpt-tile__label">{t.label}</span>
            </div>
          ))}
        </div>
      </Panel>

      {(result?.procedure_results ?? []).map((p) => (
        <ProcedurePanel key={p.procedure_result_id} procedure={p} />
      ))}
      {(result?.procedure_results.length ?? 0) === 0 && <p>No procedures were run.</p>}

      <Panel title="Execution Metadata" ariaLabel="Execution Metadata">
        <dl>
          <dt>Execution ID</dt>
          <dd>{meta ? <IdChip value={meta.execution_id} /> : "—"}</dd>
          <dt>Analysis Ruleset ID</dt>
          <dd>{meta ? <IdChip value={meta.analysis_ruleset_id} /> : "—"}</dd>
          <dt>Analysis Ruleset Version ID</dt>
          <dd>{meta ? <IdChip value={meta.analysis_ruleset_version_id} /> : "—"}</dd>
          <dt>Ruleset Hash</dt>
          <dd className="mono">{meta?.ruleset_hash ?? "—"}</dd>
          <dt>Procedure Catalogue Version</dt>
          <dd className="mono">{meta?.analysis_procedure_catalogue_version ?? "—"}</dd>
          <dt>Engine Version</dt>
          <dd className="mono">{meta ? `${meta.engine_version.rust_core}${meta.engine_version.python_env_hash ? ` + ${meta.engine_version.python_env_hash}` : ""}` : "—"}</dd>
        </dl>
      </Panel>
    </div>
  );
}
