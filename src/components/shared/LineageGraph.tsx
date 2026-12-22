import { ObjectRef } from "./ObjectRef";
import type { ObjectRefType } from "./ObjectRef";
import type { LineageEdgeRow } from "./ReportViewer";

// Stage 6 item 4: a left-to-right graph (Imported Table -> Dataset ->
// transformations -> reports) built entirely from this report's own
// already-parsed nodes/edges — never a second, invented data source.
//
// Real constraint in the current data model, found while building
// this: `TransformationRun` records only the OUTPUT Dataset's id (see
// `nikti_core::types::report_lineage::LineageEdge::TransformationRun`'s
// own doc comment — the real input dataset is `Dataset.source_
// dataset_id`, walked by the traversal but never placed on this edge).
// `describeLineageEdge` therefore has to report this edge as a
// self-loop (`from === to`, the same Dataset both ends) — there is no
// line this graph could honestly draw from an input Dataset to this
// one for a transformation step, only an annotation on the node
// itself. Drawing a connecting line here anyway would assert a
// provenance fact the backend never gave us. This is flagged in the
// Stage 6 report as a real gap a future backend change (an explicit
// `input_dataset_id` field) could close, not something to route around
// in the frontend.
const LARGE_GRAPH_NODE_THRESHOLD = 40;

const COLUMN_WIDTH = 240;
const NODE_WIDTH = 208;
const NODE_HEIGHT = 56;
const ANNOTATION_LINE_HEIGHT = 16;
const ROW_GAP = 16;
const PADDING = 24;

// A node with one or more annotations (e.g. a transformation's own
// label) needs more height than a plain reference — computed once
// here so layout and rendering always agree on the same number.
function nodeHeight(annotationCount: number): number {
  return NODE_HEIGHT + annotationCount * ANNOTATION_LINE_HEIGHT;
}

interface NodeRef {
  type: ObjectRefType;
  id: string;
}

function nodeKey(ref: NodeRef): string {
  return `${ref.type}:${ref.id}`;
}

function isSameNode(a: NodeRef | null, b: NodeRef | null): boolean {
  return !!a && !!b && a.type === b.type && a.id === b.id;
}

interface LayoutResult {
  // null return means "degrade to the list view" (a real cycle, or too
  // large to lay out cleanly) — never a best-effort guess at a shape
  // that might be wrong.
  columns: NodeRef[][];
  positions: Map<string, { x: number; y: number; height: number }>;
  structuralEdges: { from: NodeRef; to: NodeRef; label: string }[];
  annotations: Map<string, string[]>;
  width: number;
  height: number;
}

function layoutGraph(nodeRefs: (NodeRef | null)[], edgeRows: LineageEdgeRow[]): LayoutResult | null {
  const byKey = new Map<string, NodeRef>();
  for (const ref of nodeRefs) {
    if (ref) byKey.set(nodeKey(ref), ref);
  }

  const structuralEdges: { from: NodeRef; to: NodeRef; label: string }[] = [];
  const annotations = new Map<string, string[]>();
  for (const edge of edgeRows) {
    if (!edge.from || !edge.to) continue;
    byKey.set(nodeKey(edge.from), edge.from);
    byKey.set(nodeKey(edge.to), edge.to);
    if (isSameNode(edge.from, edge.to)) {
      const key = nodeKey(edge.from);
      const existing = annotations.get(key) ?? [];
      existing.push(edge.type);
      annotations.set(key, existing);
    } else {
      structuralEdges.push({ from: edge.from, to: edge.to, label: edge.type });
    }
  }

  const allKeys = [...byKey.keys()];
  if (allKeys.length === 0) return null;
  if (allKeys.length > LARGE_GRAPH_NODE_THRESHOLD) return null;

  const adjacency = new Map<string, string[]>();
  const inDegree = new Map<string, number>();
  for (const key of allKeys) {
    adjacency.set(key, []);
    inDegree.set(key, 0);
  }
  for (const edge of structuralEdges) {
    const fromKey = nodeKey(edge.from);
    const toKey = nodeKey(edge.to);
    adjacency.get(fromKey)!.push(toKey);
    inDegree.set(toKey, (inDegree.get(toKey) ?? 0) + 1);
  }

  const originalInDegree = new Map(inDegree);
  const rank = new Map<string, number>();
  const queue: string[] = allKeys.filter((k) => inDegree.get(k) === 0);
  for (const k of queue) rank.set(k, 0);
  let head = 0;
  let processed = 0;
  while (head < queue.length) {
    const u = queue[head++];
    processed++;
    for (const v of adjacency.get(u) ?? []) {
      inDegree.set(v, (inDegree.get(v) ?? 0) - 1);
      if (inDegree.get(v) === 0) {
        rank.set(v, (rank.get(u) ?? 0) + 1);
        queue.push(v);
      }
    }
  }
  // A real cycle: some node never reached indegree 0. Degrade to the
  // list view rather than guess at a layout for a shape this graph
  // isn't built to draw.
  if (processed < allKeys.length) return null;

  // QA Round 1, C3: stated precisely, not just "a node with no
  // structural edges" (this comment's own earlier, broader wording) —
  // the code below only relocates a node that is BOTH structurally
  // isolated AND carries an annotation (today, always a
  // TransformationRun annotation target, per this file's own doc
  // comment elsewhere). A node with zero structural edges and zero
  // annotations would stay at rank 0 alongside true roots instead,
  // misreading as "this is also an origin." The real Rust lineage
  // traversal never actually produces that combination today (every
  // Dataset/Table/Report node it emits is paired with a real edge or a
  // TransformationRun self-loop annotation) — confirmed unreachable,
  // not just assumed — so this is flagged, not changed; see
  // LineageGraph.test.tsx's own pinning test for this exact case.
  const maxConnectedRank = Math.max(0, ...[...rank.values()]);
  for (const key of allKeys) {
    const isIsolated = (originalInDegree.get(key) ?? 0) === 0 && (adjacency.get(key)?.length ?? 0) === 0;
    if (isIsolated && annotations.has(key)) {
      rank.set(key, maxConnectedRank + 1);
    }
  }

  const columns: NodeRef[][] = [];
  for (const key of allKeys) {
    const r = rank.get(key) ?? 0;
    columns[r] = columns[r] ?? [];
    columns[r].push(byKey.get(key)!);
  }
  for (let i = 0; i < columns.length; i++) {
    if (!columns[i]) columns[i] = [];
  }

  const positions = new Map<string, { x: number; y: number; height: number }>();
  let maxColumnHeight = 0;
  columns.forEach((col, colIndex) => {
    let y = PADDING;
    for (const ref of col) {
      const key = nodeKey(ref);
      const height = nodeHeight(annotations.get(key)?.length ?? 0);
      positions.set(key, { x: PADDING + colIndex * COLUMN_WIDTH, y, height });
      y += height + ROW_GAP;
    }
    maxColumnHeight = Math.max(maxColumnHeight, y - ROW_GAP);
  });

  return {
    columns,
    positions,
    structuralEdges,
    annotations,
    width: PADDING * 2 + columns.length * COLUMN_WIDTH - (COLUMN_WIDTH - NODE_WIDTH),
    height: maxColumnHeight + PADDING,
  };
}

interface Props {
  nodeRefs: (NodeRef | null)[];
  edgeRows: LineageEdgeRow[];
  datasetNames?: Record<string, string>;
}

export function LineageGraph({ nodeRefs, edgeRows, datasetNames }: Props) {
  const layout = layoutGraph(nodeRefs, edgeRows);

  if (!layout) {
    return (
      <p className="rpt-section-subtitle">
        This graph is too large or not a simple chain to draw cleanly as a diagram — see the Nodes and Edges details below for the complete list.
      </p>
    );
  }

  return (
    <div className="lineage-graph-wrap">
      <svg role="img" aria-label="Lineage Graph" width={layout.width} height={layout.height}>
        {layout.structuralEdges.map((edge, i) => {
          const from = layout.positions.get(nodeKey(edge.from));
          const to = layout.positions.get(nodeKey(edge.to));
          if (!from || !to) return null;
          const x1 = from.x + NODE_WIDTH;
          const y1 = from.y + from.height / 2;
          const x2 = to.x;
          const y2 = to.y + to.height / 2;
          const midX = (x1 + x2) / 2;
          return <path key={i} className="lineage-graph__edge" d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`} fill="none" />;
        })}
        {[...layout.positions.entries()].map(([key, pos]) => {
          const ref = layout.columns.flat().find((n) => nodeKey(n) === key)!;
          const nodeAnnotations = layout.annotations.get(key) ?? [];
          return (
            <foreignObject key={key} x={pos.x} y={pos.y} width={NODE_WIDTH} height={pos.height}>
              <div className="lineage-graph__node">
                <ObjectRef type={ref.type} id={ref.id} datasetName={ref.type === "Dataset" ? datasetNames?.[ref.id] : undefined} />
                {nodeAnnotations.length > 0 && (
                  <div className="lineage-graph__annotations">
                    {nodeAnnotations.map((a, i) => (
                      <span className="lineage-graph__annotation" key={i}>
                        {a}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </foreignObject>
          );
        })}
      </svg>
    </div>
  );
}
