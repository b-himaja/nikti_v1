import { useEffect, useState } from "react";

import { openReport } from "../../utils/ipc";
import type { AnyReport, AnyReportKind, ReportWithContent } from "../../utils/ipc";
import { formatTimestamp } from "../../utils/format";
import { Button, DataTable, Notice, Panel } from "../ui";
import type { DataTableColumn } from "../ui";
import { InspectionReportView } from "./InspectionReportView";
import type { InspectionResultsShape } from "./InspectionReportView";
import { ValidationReportView } from "./ValidationReportView";
import type { ValidationReportContentShape } from "./ValidationReportView";
import { AnalysisReportView } from "./AnalysisReportView";
import type { AnalysisReportContentShape } from "./AnalysisReportView";

interface Props {
  reportId: string;
  onClose: () => void;
}

function reportEntry(report: AnyReport): { kind: AnyReportKind; title: string; state: string; engine: string; createdBy: string; createdAt: number } {
  const [kind, content] = Object.entries(report)[0] as [
    AnyReportKind,
    { report_title: string; report_state: string; generated_by_engine: string; created_by: string; created_at: number },
  ];
  return { kind, title: content.report_title, state: content.report_state, engine: content.generated_by_engine, createdBy: content.created_by, createdAt: content.created_at };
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

function describeLineageEdge(edge: LineageEdgeShape): { type: string; from: string; to: string } {
  if (edge.LoadIntoProject) return { type: "LoadIntoProject", from: `table:${edge.LoadIntoProject.table_id}`, to: `dataset:${edge.LoadIntoProject.dataset_id}` };
  if (edge.TransformationRun) return { type: `TransformationRun (${edge.TransformationRun.operation})`, from: `dataset:${edge.TransformationRun.dataset_id}`, to: `dataset:${edge.TransformationRun.dataset_id}` };
  if (edge.RecipeApplied) return { type: "RecipeApplied", from: `dataset:${edge.RecipeApplied.from_dataset_id}`, to: `dataset:${edge.RecipeApplied.to_dataset_id}` };
  if (edge.DatasetDuplicated) return { type: "DatasetDuplicated", from: `dataset:${edge.DatasetDuplicated.from_dataset_id}`, to: `dataset:${edge.DatasetDuplicated.to_dataset_id}` };
  if (edge.GeneratedReport) return { type: "GeneratedReport", from: JSON.stringify(edge.GeneratedReport.source), to: `report:${edge.GeneratedReport.report_id}` };
  if (edge.ExportAsTable) return { type: "ExportAsTable", from: `dataset:${edge.ExportAsTable.dataset_id}`, to: `table:${edge.ExportAsTable.table_id}` };
  return { type: "(unrecognized edge)", from: "?", to: "?" };
}

interface LineageEdgeRow {
  type: string;
  from: string;
  to: string;
}

const EDGE_COLUMNS: DataTableColumn<LineageEdgeRow>[] = [
  { key: "type", header: "Type", render: (r) => r.type },
  { key: "from", header: "From", render: (r) => <span className="mono">{r.from}</span> },
  { key: "to", header: "To", render: (r) => <span className="mono">{r.to}</span> },
];

// Mirrors `nikti_core::types::report_lineage::LineageNode` exactly — a
// 3-variant tuple enum, serializing the same externally-tagged way as
// `LineageEdge` above (`{"Dataset": "id"}`, never a 4th variant).
function describeLineageNode(node: unknown): string {
  const [kind, id] = Object.entries(node as Record<string, string>)[0] ?? ["(unrecognized node)", "?"];
  return `${kind}: ${id}`;
}

function LineageContentView({ contentObj }: { contentObj: Record<string, unknown> }) {
  const content = contentObj as unknown as Partial<LineageContentShape>;
  const nodes = content.nodes ?? [];
  const edges = content.edges ?? [];
  return (
    <>
      <Panel ariaLabel="Lineage Summary">
        <dl>
          <dt>reproducible</dt>
          <dd>{String(content.reproducible ?? false)}</dd>
          <dt>upstream_count</dt>
          <dd className="mono">{content.upstream_count ?? 0}</dd>
          <dt>downstream_count</dt>
          <dd>{content.downstream_count ?? "not checked (forward traversal out of scope)"}</dd>
          <dt>archived_or_purged</dt>
          <dd>{(content.archived_or_purged?.length ?? 0) === 0 ? "none" : JSON.stringify(content.archived_or_purged)}</dd>
        </dl>
      </Panel>
      <h4>Nodes ({nodes.length})</h4>
      <ul>
        {nodes.map((node, i) => (
          <li className="mono" key={i}>
            {describeLineageNode(node)}
          </li>
        ))}
      </ul>
      <h4>Edges ({edges.length})</h4>
      {edges.length === 0 ? <p>(no edges)</p> : <DataTable ariaLabel="Lineage edges" columns={EDGE_COLUMNS} rows={edges.map(describeLineageEdge)} rowKey={(r, i) => `${r.type}:${i}`} />}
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
function renderReportContent(kind: AnyReportKind, contentObj: Record<string, unknown>) {
  switch (kind) {
    case "Comparison":
      return <ComparisonContentView contentObj={contentObj} />;
    case "Lineage":
      return <LineageContentView contentObj={contentObj} />;
    case "Inspection":
      return <InspectionReportView content={contentObj as InspectionResultsShape} />;
    case "Validation":
      return <ValidationReportView content={contentObj as ValidationReportContentShape} />;
    case "Analysis":
      return <AnalysisReportView content={contentObj as AnalysisReportContentShape} />;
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
export function ReportViewer({ reportId, onClose }: Props) {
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
              <h2>{entry.title}</h2>
              <Panel ariaLabel="Report Metadata">
                <dl>
                  <dt>report_type</dt>
                  <dd>{entry.kind}</dd>
                  <dt>report_state</dt>
                  <dd>{entry.state}</dd>
                  <dt>generated_by_engine</dt>
                  <dd>{entry.engine}</dd>
                  <dt>created_by</dt>
                  <dd>{entry.createdBy}</dd>
                  <dt>created_at</dt>
                  <dd>{formatTimestamp(entry.createdAt)}</dd>
                </dl>
              </Panel>

              <section aria-label="Report Content">
                <h3>Content</h3>
                {renderReportContent(entry.kind, contentObj)}
              </section>
            </>
          );
        })()}
    </div>
  );
}
