import { formatTimestamp } from "../../utils/format";
import type { AnyReportKind } from "../../utils/ipc";
import { StatusPill, TrustLabelPill } from "../ui";
import { ObjectRef } from "./ObjectRef";
import type { ObjectRefType } from "./ObjectRef";

// Stage 6 item 3: a compact strip at the top of every report — what it
// is, its subject, when, trust label, and two or three key numbers —
// so the facts that matter are visible without scrolling into the
// detail content below. Every value here is read directly off this
// same report's own already-fetched content; nothing is computed,
// estimated, or invented for a report kind that doesn't carry it (a
// kind with no real trust-label or key-number concept simply omits
// that part of the strip, rather than showing a fabricated one).

interface HeadlineStat {
  label: string;
  value: string | number;
}

function num(value: unknown): number | null {
  return typeof value === "number" ? value : null;
}

function inspectionStats(content: Record<string, unknown>): HeadlineStat[] {
  const identity = content.dataset_identity as { row_count?: number; column_count?: number } | undefined;
  const importHealth = content.import_health as { rows_rejected?: number } | undefined;
  const stats: HeadlineStat[] = [];
  if (num(identity?.row_count) !== null) stats.push({ label: "Rows", value: identity!.row_count! });
  if (num(identity?.column_count) !== null) stats.push({ label: "Columns", value: identity!.column_count! });
  if (num(importHealth?.rows_rejected) !== null) stats.push({ label: "Rows Rejected", value: importHealth!.rows_rejected! });
  return stats;
}

function validationStats(content: Record<string, unknown>): HeadlineStat[] {
  const summary = (content.results as { summary?: Record<string, unknown> } | undefined)?.summary;
  if (!summary) return [];
  const stats: HeadlineStat[] = [];
  if (num(summary.total_rules) !== null) stats.push({ label: "Rules", value: summary.total_rules as number });
  if (num(summary.passed_rules) !== null) stats.push({ label: "Passed", value: summary.passed_rules as number });
  if (num(summary.failed_rules) !== null) stats.push({ label: "Failed", value: summary.failed_rules as number });
  return stats;
}

function analysisStats(content: Record<string, unknown>): HeadlineStat[] {
  const summary = (content.result as { analysis_summary?: Record<string, unknown> } | undefined)?.analysis_summary;
  if (!summary) return [];
  const stats: HeadlineStat[] = [];
  if (num(summary.total_procedures) !== null) stats.push({ label: "Procedures", value: summary.total_procedures as number });
  if (num(summary.total_findings) !== null) stats.push({ label: "Findings", value: summary.total_findings as number });
  if (num(summary.total_warnings) !== null) stats.push({ label: "Warnings", value: summary.total_warnings as number });
  return stats;
}

function auditStats(content: Record<string, unknown>): HeadlineStat[] {
  const stats: HeadlineStat[] = [];
  if (num(content.row_count_before) !== null) stats.push({ label: "Rows Before", value: content.row_count_before as number });
  if (num(content.row_count_after) !== null) stats.push({ label: "Rows After", value: content.row_count_after as number });
  if (Array.isArray(content.steps)) stats.push({ label: "Steps", value: content.steps.length });
  return stats;
}

function lineageStats(content: Record<string, unknown>): HeadlineStat[] {
  const stats: HeadlineStat[] = [];
  if (Array.isArray(content.nodes)) stats.push({ label: "Nodes", value: content.nodes.length });
  if (Array.isArray(content.edges)) stats.push({ label: "Edges", value: content.edges.length });
  if (num(content.upstream_count) !== null) stats.push({ label: "Upstream", value: content.upstream_count as number });
  return stats;
}

function comparisonStats(content: Record<string, unknown>): HeadlineStat[] {
  const outcome = content.outcome as { Diffed?: unknown[] } | undefined;
  if (outcome && Array.isArray(outcome.Diffed)) return [{ label: "Differences", value: outcome.Diffed.length }];
  return [];
}

function keyStats(kind: AnyReportKind, content: Record<string, unknown>): HeadlineStat[] {
  switch (kind) {
    case "Inspection":
      return inspectionStats(content);
    case "Validation":
      return validationStats(content);
    case "Analysis":
      return analysisStats(content);
    case "Audit":
      return auditStats(content);
    case "Lineage":
      return lineageStats(content);
    case "Comparison":
      return comparisonStats(content);
  }
}

interface SourceContextShape {
  table_id?: string | null;
  project_dataset_id?: string | null;
}

interface Props {
  kind: AnyReportKind;
  state: string;
  createdAt: number;
  sourceContext?: SourceContextShape;
  datasetNames?: Record<string, string>;
  content: Record<string, unknown>;
}

export function ReportHeadline({ kind, state, createdAt, sourceContext, datasetNames, content }: Props) {
  const tableId = sourceContext?.table_id ?? null;
  const datasetId = sourceContext?.project_dataset_id ?? null;
  const subjectType: ObjectRefType | null = tableId ? "ImportedTable" : datasetId ? "Dataset" : null;
  const subjectId = tableId ?? datasetId;

  // Trust label is a real Inspection-only concept (sampled vs. full
  // data) — no other report kind in this codebase has one, so none of
  // them show a fabricated stand-in.
  const showTrustLabel = kind === "Inspection";
  const sampling = content.sampling;

  const stats = keyStats(kind, content);

  return (
    <div className="rpt-headline" aria-label="Report Headline">
      <div className="rpt-headline__row">
        <span className="rpt-headline__kind">{kind} Report</span>
        {subjectType && subjectId && <ObjectRef type={subjectType} id={subjectId} datasetName={subjectType === "Dataset" ? datasetNames?.[subjectId] : undefined} />}
        <span className="rpt-headline__when">{formatTimestamp(createdAt)}</span>
        <StatusPill state={state} />
        {showTrustLabel && <TrustLabelPill label={sampling ? "Sampled" : "FullData"} />}
      </div>
      {stats.length > 0 && (
        <div className="rpt-headline__stats">
          {stats.map((s) => (
            <div className="rpt-headline__stat" key={s.label}>
              <span className="rpt-headline__stat-value mono">{s.value}</span>
              <span className="rpt-headline__stat-label">{s.label}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
