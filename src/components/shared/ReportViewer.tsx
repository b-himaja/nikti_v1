import { useEffect, useState } from "react";

import "./ReportDocument.css";
import { openReport } from "../../utils/ipc";
import type { AnyReport, AnyReportKind, ReportWithContent } from "../../utils/ipc";
import { formatTimestamp, humanizeSnakeCase } from "../../utils/format";
import { Button, DataTable, IdChip, Notice, Panel } from "../ui";
import type { DataTableColumn } from "../ui";
import { InspectionReportView } from "./InspectionReportView";
import type { InspectionResultsShape } from "./InspectionReportView";
import { ValidationReportView } from "./ValidationReportView";
import type { ValidationReportContentShape } from "./ValidationReportView";
import { AnalysisReportView } from "./AnalysisReportView";
import type { AnalysisReportContentShape } from "./AnalysisReportView";
import { ObjectRef, useResolvedObjectName } from "./ObjectRef";
import type { ObjectRefType } from "./ObjectRef";
import { fieldLabel } from "../../utils/reportFieldLabels";
import { edgeTypeLabel } from "../../utils/activityLabels";
import { ReportHeadline } from "./ReportHeadline";
import { LineageGraph } from "./LineageGraph";

interface Props {
  reportId: string;
  onClose: () => void;
  // Stage 5b item 2: the real Dataset name, when the caller already has
  // it in hand (see ObjectRef's own doc comment for why this can't be
  // resolved generically) — keyed by Dataset id, so a Lineage graph that
  // touches more than one Dataset can label whichever ones the caller
  // happens to know.
  datasetNames?: Record<string, string>;
}

// `source_context` is serialized on every report kind except Comparison
// (`SourceContext::default()`, every field `None` — Comparison's two
// subjects are other reports, not a table/dataset). Read directly, same
// as every other shape in this file — never invented.
interface ReportSourceContextShape {
  table_id?: string | null;
  project_dataset_id?: string | null;
}

function reportEntry(
  report: AnyReport,
): { kind: AnyReportKind; title: string; state: string; engine: string; createdBy: string; createdAt: number; sourceContext?: ReportSourceContextShape } {
  const [kind, content] = Object.entries(report)[0] as [
    AnyReportKind,
    { report_title: string; report_state: string; generated_by_engine: string; created_by: string; created_at: number; source_context?: ReportSourceContextShape },
  ];
  return {
    kind,
    title: content.report_title,
    state: content.report_state,
    engine: content.generated_by_engine,
    createdBy: content.created_by,
    createdAt: content.created_at,
    sourceContext: content.source_context,
  };
}

// Stage 5b item 4: the Report Engine's own title is always
// "<wording> — <id>" (confirmed directly in `engines/report.rs` — every
// `format!("... — {id}")` call site uses this exact separator). Splits
// off the trailing id so it can be replaced with a resolved name without
// touching the rest of the Report Engine's own wording (e.g.
// "Transformation Audit Report" must stay intact) — never a change to
// what's actually stored in `report_title` itself.
function splitTrailingId(title: string): { prefix: string; idPart: string } | null {
  const idx = title.lastIndexOf(" — ");
  if (idx === -1) return null;
  return { prefix: title.slice(0, idx), idPart: title.slice(idx + 3) };
}

function ReportTitle({ title, sourceContext, datasetNames }: { title: string; sourceContext?: ReportSourceContextShape; datasetNames?: Record<string, string> }) {
  const split = splitTrailingId(title);
  const tableId = sourceContext?.table_id ?? null;
  const datasetId = sourceContext?.project_dataset_id ?? null;
  const subjectType: ObjectRefType | null = tableId && split?.idPart === tableId ? "ImportedTable" : datasetId && split?.idPart === datasetId ? "Dataset" : null;

  if (!split || !subjectType) {
    return <h2>{title}</h2>;
  }
  return <ReportTitleResolved prefix={split.prefix} type={subjectType} id={split.idPart} datasetName={subjectType === "Dataset" ? datasetNames?.[split.idPart] : undefined} />;
}

function ReportTitleResolved({ prefix, type, id, datasetName }: { prefix: string; type: ObjectRefType; id: string; datasetName?: string }) {
  const resolved = useResolvedObjectName(type, id, datasetName);
  return (
    <h2>
      {prefix} — {resolved ?? (type === "Dataset" ? "Dataset" : "…")} <IdChip value={id} />
    </h2>
  );
}

// The generic, by-top-level-key rendering every report kind used before
// this task — still exactly what Inspection/Validation/Analysis/Audit
// get (Part B.4: their rendering path is untouched). Content genuinely
// varies in shape per kind (rule_results for Validation, procedure_results
// for Analysis, and so on — see `open_report`'s own doc comment), and
// this remains the honest way to render a body whose exact shape isn't
// assumed — it's just no longer the ONLY rendering path, now that
// Comparison and Lineage have shapes specific enough to read as JSON
// blobs (status audit 3's finding).
function GenericContentView({ contentObj }: { contentObj: Record<string, unknown> }) {
  return (
    <>
      {Object.entries(contentObj).map(([key, value]) => (
        <div key={key}>
          <h4>{key}</h4>
          <pre>{JSON.stringify(value, null, 2)}</pre>
        </div>
      ))}
      {Object.keys(contentObj).length === 0 && <p>(no content body)</p>}
    </>
  );
}

// Mirrors `nikti_core::types::report_comparison::{ComparisonContent,
// ComparisonOutcome, DiffEntry}` exactly (read directly, not invented) —
// serde's default externally-tagged representation for both enums.
interface ComparisonDiffEntryShape {
  Added?: { path: string; value: unknown };
  Removed?: { path: string; value: unknown };
  Changed?: { path: string; before: unknown; after: unknown };
}
interface ComparisonContentShape {
  report_a_id: string;
  report_b_id: string;
  report_kind: string;
  outcome: { Diffed: ComparisonDiffEntryShape[] } | { SchemaVersionMismatch: { report_a_schema_version: string; report_b_schema_version: string } };
}

interface DiffRow {
  change: "Added" | "Removed" | "Changed";
  path: string;
  before: string;
  after: string;
}

function diffRows(entries: ComparisonDiffEntryShape[]): DiffRow[] {
  return entries.map((entry) => {
    if (entry.Added) return { change: "Added", path: entry.Added.path, before: "—", after: JSON.stringify(entry.Added.value) };
    if (entry.Removed) return { change: "Removed", path: entry.Removed.path, before: JSON.stringify(entry.Removed.value), after: "—" };
    const changed = entry.Changed!;
    return { change: "Changed", path: changed.path, before: JSON.stringify(changed.before), after: JSON.stringify(changed.after) };
  });
}

const DIFF_COLUMNS: DataTableColumn<DiffRow>[] = [
  { key: "change", header: "Change", render: (r) => r.change },
  { key: "path", header: "Path", render: (r) => <span className="mono">{r.path}</span> },
  { key: "before", header: "Before", render: (r) => <span className="mono">{r.before}</span> },
  { key: "after", header: "After", render: (r) => <span className="mono">{r.after}</span> },
];

function ComparisonContentView({ contentObj }: { contentObj: Record<string, unknown> }) {
  const content = contentObj as unknown as Partial<ComparisonContentShape>;
  if (!content.outcome) {
    return <p>(no comparison outcome)</p>;
  }
  if ("SchemaVersionMismatch" in content.outcome) {
    const { report_a_schema_version, report_b_schema_version } = content.outcome.SchemaVersionMismatch;
    return (
      <p>
        Schema versions do not match — report A is <code>{report_a_schema_version}</code>, report B is <code>{report_b_schema_version}</code>. No diff was computed; comparing incompatible
        shapes would not be honest.
      </p>
    );
  }
  const entries = content.outcome.Diffed;
  if (entries.length === 0) {
    return <p>No differences — the two reports&apos; content is identical.</p>;
  }
  return <DataTable ariaLabel="Comparison diff" columns={DIFF_COLUMNS} rows={diffRows(entries)} rowKey={(r, i) => `${r.path}:${i}`} />;
}

// Mirrors `nikti_core::types::report_lineage::{LineageContent,
// LineageEdge}` exactly (read directly) — struct-like enum variants
// serialize as `{"VariantName": {field: value, ...}}`.
interface LineageEdgeShape {
  LoadIntoProject?: { table_id: string; dataset_id: string };
  TransformationRun?: { dataset_id: string; operation_log_entry_id: string; operation: string };
  RecipeApplied?: { from_dataset_id: string; to_dataset_id: string; recipe_id: string };
  DatasetDuplicated?: { from_dataset_id: string; to_dataset_id: string };
  GeneratedReport?: { source: unknown; report_id: string };
  ExportAsTable?: { dataset_id: string; table_id: string };
}
interface LineageContentShape {
  nodes: unknown[];
  edges: LineageEdgeShape[];
  upstream_count: number;
  downstream_count: number | null;
  archived_or_purged: unknown[];
  reproducible: boolean;
}

// Mirrors `nikti_core::types::report_lineage::LineageNode` exactly — a
// 3-variant tuple enum, serializing externally-tagged (`{"Dataset":
// "id"}`). Returns `null` for anything else, so a caller can fall back
// to a neutral label instead of a raw JSON dump — never a 4th variant
// in practice, but defensive against a shape this view wasn't built for.
export function parseLineageNode(node: unknown): { type: ObjectRefType; id: string } | null {
  const entries = Object.entries(node as Record<string, string>);
  if (entries.length !== 1) return null;
  const [kind, id] = entries[0];
  if (kind !== "ImportedTable" && kind !== "Dataset" && kind !== "Report") return null;
  return { type: kind, id };
}

// Named `nodeRef`, never `ref` — `ref` is a reserved prop name React
// strips before a plain function component ever sees it (it's only
// delivered via `forwardRef`), so a prop actually called `ref` here
// would silently always read as `undefined`.
function LineageRef({ nodeRef, datasetNames }: { nodeRef: { type: ObjectRefType; id: string } | null; datasetNames?: Record<string, string> }) {
  if (!nodeRef) return <span>(unrecognized reference)</span>;
  return <ObjectRef type={nodeRef.type} id={nodeRef.id} datasetName={nodeRef.type === "Dataset" ? datasetNames?.[nodeRef.id] : undefined} />;
}

export interface LineageEdgeRow {
  type: string;
  from: { type: ObjectRefType; id: string } | null;
  to: { type: ObjectRefType; id: string } | null;
}

function describeLineageEdge(edge: LineageEdgeShape): LineageEdgeRow {
  if (edge.LoadIntoProject) return { type: edgeTypeLabel("LoadIntoProject"), from: { type: "ImportedTable", id: edge.LoadIntoProject.table_id }, to: { type: "Dataset", id: edge.LoadIntoProject.dataset_id } };
  if (edge.TransformationRun) {
    const ref = { type: "Dataset" as const, id: edge.TransformationRun.dataset_id };
    return { type: edgeTypeLabel("TransformationRun", edge.TransformationRun.operation), from: ref, to: ref };
  }
  if (edge.RecipeApplied) return { type: edgeTypeLabel("RecipeApplied"), from: { type: "Dataset", id: edge.RecipeApplied.from_dataset_id }, to: { type: "Dataset", id: edge.RecipeApplied.to_dataset_id } };
  if (edge.DatasetDuplicated) return { type: edgeTypeLabel("DatasetDuplicated"), from: { type: "Dataset", id: edge.DatasetDuplicated.from_dataset_id }, to: { type: "Dataset", id: edge.DatasetDuplicated.to_dataset_id } };
  if (edge.GeneratedReport) return { type: edgeTypeLabel("GeneratedReport"), from: parseLineageNode(edge.GeneratedReport.source), to: { type: "Report", id: edge.GeneratedReport.report_id } };
  if (edge.ExportAsTable) return { type: edgeTypeLabel("ExportAsTable"), from: { type: "Dataset", id: edge.ExportAsTable.dataset_id }, to: { type: "ImportedTable", id: edge.ExportAsTable.table_id } };
  return { type: edgeTypeLabel("Unrecognized"), from: null, to: null };
}

function edgeColumns(datasetNames?: Record<string, string>): DataTableColumn<LineageEdgeRow>[] {
  return [
    { key: "type", header: "Type", render: (r) => r.type },
    { key: "from", header: "From", render: (r) => <LineageRef nodeRef={r.from} datasetNames={datasetNames} /> },
    { key: "to", header: "To", render: (r) => <LineageRef nodeRef={r.to} datasetNames={datasetNames} /> },
  ];
}

function LineageContentView({ contentObj, datasetNames }: { contentObj: Record<string, unknown>; datasetNames?: Record<string, string> }) {
  const content = contentObj as unknown as Partial<LineageContentShape>;
  const nodes = content.nodes ?? [];
  const edges = content.edges ?? [];
  const nodeRefs = nodes.map(parseLineageNode);
  const edgeRows = edges.map(describeLineageEdge);
  return (
    <>
      <Panel ariaLabel="Lineage Summary">
        <dl>
          <dt>{fieldLabel("reproducible")}</dt>
          <dd>{String(content.reproducible ?? false)}</dd>
          <dt>{fieldLabel("upstream_count")}</dt>
          <dd className="mono">{content.upstream_count ?? 0}</dd>
          <dt>{fieldLabel("downstream_count")}</dt>
          <dd>{content.downstream_count ?? "not checked (forward traversal out of scope)"}</dd>
          <dt>{fieldLabel("archived_or_purged")}</dt>
          <dd>{(content.archived_or_purged?.length ?? 0) === 0 ? "none" : JSON.stringify(content.archived_or_purged)}</dd>
        </dl>
      </Panel>
      {/* Stage 6 item 4: the graph is now the primary Lineage view —
         the node list and edge table that used to be the only view
         move below, as a secondary, collapsed-by-default details
         disclosure. */}
      <LineageGraph nodeRefs={nodeRefs} edgeRows={edgeRows} datasetNames={datasetNames} />
      <details className="lineage-graph__details">
        <summary>Node and edge details</summary>
        <h4>Nodes ({nodes.length})</h4>
        <ul>
          {nodes.map((node, i) => (
            <li key={i}>
              <LineageRef nodeRef={parseLineageNode(node)} datasetNames={datasetNames} />
            </li>
          ))}
        </ul>
        <h4>Edges ({edges.length})</h4>
        {edges.length === 0 ? <p>(no edges)</p> : <DataTable ariaLabel="Lineage edges" columns={edgeColumns(datasetNames)} rows={edgeRows} rowKey={(r, i) => `${r.type}:${i}`} />}
      </details>
    </>
  );
}

function assertNeverReportKind(kind: never): never {
  throw new Error(`ReportViewer: unhandled report kind ${JSON.stringify(kind)} — a new ReportKind variant needs a render case added here`);
}

// The kind-specific render switch (Part B of the Audit #3 cleanup task).
// Switches on `AnyReportKind` — the same compiler-derived key union
// `ipc.ts` already ties to `AnyReport`'s real variant keys — so a 7th
// report kind added later fails to compile here (the `default` branch's
// `kind` stops narrowing to `never`) rather than silently falling
// through to generic rendering unnoticed, the same discipline the
// Rust-side exhaustiveness tests apply.
function renderReportContent(kind: AnyReportKind, contentObj: Record<string, unknown>, datasetNames?: Record<string, string>) {
  switch (kind) {
    case "Comparison":
      return <ComparisonContentView contentObj={contentObj} />;
    case "Lineage":
      return <LineageContentView contentObj={contentObj} datasetNames={datasetNames} />;
    case "Inspection":
      return <InspectionReportView content={contentObj as InspectionResultsShape} />;
    case "Validation":
      return <ValidationReportView content={contentObj as ValidationReportContentShape} datasetNames={datasetNames} />;
    case "Analysis":
      return <AnalysisReportView content={contentObj as AnalysisReportContentShape} datasetNames={datasetNames} />;
    case "Audit":
      return <GenericContentView contentObj={contentObj} />;
    default:
      return assertNeverReportKind(kind);
  }
}

// The one, shared Report Viewer — reused verbatim by Table Repository's
// Reports tab and Project Workspace's Dataset Reports tab (and, once it
// exists, the Report Repository workspace). Per INV-022/023 this is a
// single component instance imported by every caller, never a
// per-workspace reimplementation.
export function ReportViewer({ reportId, onClose, datasetNames }: Props) {
  const [result, setResult] = useState<ReportWithContent | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setResult(null);
    setError(null);
    openReport(reportId)
      .then((r) => {
        if (!cancelled) setResult(r);
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [reportId]);

  return (
    <div role="dialog" aria-label="Report Viewer">
      <Button testId="report.close" variant="quiet" onClick={onClose}>
        Close
      </Button>

      {error && <Notice kind="error">{error}</Notice>}
      {!result && !error && <p className="ui-loading">Loading…</p>}

      {result &&
        (() => {
          const entry = reportEntry(result.report);
          const contentObj = typeof result.content === "object" && result.content !== null ? (result.content as Record<string, unknown>) : {};
          return (
            <>
              <ReportHeadline kind={entry.kind} state={entry.state} createdAt={entry.createdAt} sourceContext={entry.sourceContext} datasetNames={datasetNames} content={contentObj} />
              <ReportTitle title={entry.title} sourceContext={entry.sourceContext} datasetNames={datasetNames} />
              <Panel ariaLabel="Report Metadata">
                <dl>
                  <dt>{fieldLabel("report_type")}</dt>
                  <dd>{entry.kind}</dd>
                  <dt>{fieldLabel("report_state")}</dt>
                  <dd>{entry.state}</dd>
                  <dt>{fieldLabel("generated_by_engine")}</dt>
                  <dd>{humanizeSnakeCase(entry.engine)}</dd>
                  <dt>{fieldLabel("created_by")}</dt>
                  <dd>{entry.createdBy}</dd>
                  <dt>{fieldLabel("created_at")}</dt>
                  <dd>{formatTimestamp(entry.createdAt)}</dd>
                </dl>
              </Panel>

              <section aria-label="Report Content">
                <h3>Content</h3>
                {renderReportContent(entry.kind, contentObj, datasetNames)}
              </section>
            </>
          );
        })()}
    </div>
  );
}
