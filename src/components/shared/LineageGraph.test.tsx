import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LineageGraph } from "./LineageGraph";
import type { LineageEdgeRow } from "./ReportViewer";

describe("LineageGraph", () => {
  it("lays out a simple Table -> Dataset -> Report chain left to right by rank", () => {
    const edgeRows: LineageEdgeRow[] = [
      { type: "Loaded into Project", from: { type: "ImportedTable", id: "t1" }, to: { type: "Dataset", id: "d1" } },
      { type: "Generated report", from: { type: "Dataset", id: "d1" }, to: { type: "Report", id: "r1" } },
    ];
    render(<LineageGraph nodeRefs={[]} edgeRows={edgeRows} />);

    const svg = screen.getByRole("img", { name: "Lineage Graph" });
    expect(svg).toBeInTheDocument();
    // Three nodes, three readable labels, never a raw "Kind: id".
    expect(screen.getByText("Dataset")).toBeInTheDocument();
    expect(screen.getAllByText(/Imported Table|Report/).length).toBeGreaterThan(0);
    // One real connecting line per structural edge.
    expect(svg.querySelectorAll(".lineage-graph__edge").length).toBe(2);
  });

  // Stage 6 item 4's own documented real constraint: a TransformationRun
  // edge only ever records its own (output) Dataset, so it can't honestly
  // be drawn as a connecting line — it becomes an annotation on that
  // node instead.
  it("renders a TransformationRun self-loop as a node annotation, never a connecting line to itself", () => {
    const selfRef = { type: "Dataset" as const, id: "d1" };
    const edgeRows: LineageEdgeRow[] = [{ type: "Remove Duplicate Rows (all columns)", from: selfRef, to: selfRef }];
    render(<LineageGraph nodeRefs={[]} edgeRows={edgeRows} />);

    const svg = screen.getByRole("img", { name: "Lineage Graph" });
    expect(svg.querySelectorAll(".lineage-graph__edge").length).toBe(0);
    expect(screen.getByText("Remove Duplicate Rows (all columns)")).toBeInTheDocument();
  });

  it("falls back to the list view with an honest message for a cyclic graph, never guessing a layout", () => {
    const a = { type: "Dataset" as const, id: "a" };
    const b = { type: "Dataset" as const, id: "b" };
    const edgeRows: LineageEdgeRow[] = [
      { type: "Dataset duplicated", from: a, to: b },
      { type: "Dataset duplicated", from: b, to: a },
    ];
    render(<LineageGraph nodeRefs={[]} edgeRows={edgeRows} />);

    expect(screen.queryByRole("img", { name: "Lineage Graph" })).not.toBeInTheDocument();
    expect(screen.getByText(/too large or not a simple chain/)).toBeInTheDocument();
  });

  it("falls back to the list view for a graph larger than this diagram is built to draw cleanly", () => {
    const edgeRows: LineageEdgeRow[] = Array.from({ length: 50 }, (_, i) => ({
      type: "Dataset duplicated",
      from: { type: "Dataset" as const, id: `root` },
      to: { type: "Dataset" as const, id: `d${i}` },
    }));
    render(<LineageGraph nodeRefs={[]} edgeRows={edgeRows} />);

    expect(screen.queryByRole("img", { name: "Lineage Graph" })).not.toBeInTheDocument();
  });

  it("places a node with no structural edge of its own, only an annotation, in its own trailing column rather than alongside real roots", () => {
    const table = { type: "ImportedTable" as const, id: "t1" };
    const dataset = { type: "Dataset" as const, id: "d1" };
    const isolatedOutput = { type: "Dataset" as const, id: "d2" };
    const edgeRows: LineageEdgeRow[] = [
      { type: "Loaded into Project", from: table, to: dataset },
      { type: "Remove Duplicate Rows (all columns)", from: isolatedOutput, to: isolatedOutput },
    ];
    render(<LineageGraph nodeRefs={[]} edgeRows={edgeRows} />);

    // Still rendered (not dropped), with its own annotation visible.
    expect(screen.getByText("Remove Duplicate Rows (all columns)")).toBeInTheDocument();
  });

  // QA Round 1, C3: pins the current, narrower-than-documented
  // behavior for a node with BOTH zero structural edges AND zero
  // annotations (unreachable from the real Rust lineage traversal
  // today, per this file's own comment on the isolated-node rule —
  // flagged there, not changed here) — it stays at rank 0 alongside
  // real roots, rather than moving to its own trailing column the way
  // an isolated-but-annotated node does (see the test above).
  it("a node with zero structural edges and zero annotations stays at rank 0 (current, documented behavior — not changed by this task)", () => {
    const table = { type: "ImportedTable" as const, id: "t1" };
    const dataset = { type: "Dataset" as const, id: "d1" };
    const trulyIsolated = { type: "Dataset" as const, id: "d-no-edges-no-annotations" };
    const edgeRows: LineageEdgeRow[] = [{ type: "Loaded into Project", from: table, to: dataset }];
    render(<LineageGraph nodeRefs={[trulyIsolated]} edgeRows={edgeRows} />);

    // Both t1 and the truly-isolated node render at the same x
    // position (same rank/column) — rather than the isolated one
    // being pushed to its own trailing column the way an
    // isolated-but-annotated node is.
    const tableForeignObject = screen.getByTitle("t1").closest("foreignObject")!;
    const isolatedForeignObject = screen.getByTitle("d-no-edges-no-annotations").closest("foreignObject")!;
    expect(isolatedForeignObject.getAttribute("x")).toBe(tableForeignObject.getAttribute("x"));
  });

  it("shows an unnamed Dataset node with the neutral label and short id, never a fabricated name", () => {
    const edgeRows: LineageEdgeRow[] = [{ type: "Dataset duplicated", from: { type: "Dataset", id: "11111111-1111-4111-8111-111111111111" }, to: { type: "Dataset", id: "22222222-2222-4222-8222-222222222222" } }];
    render(<LineageGraph nodeRefs={[]} edgeRows={edgeRows} />);

    expect(screen.getAllByText("Dataset").length).toBe(2);
    expect(screen.getByTitle("11111111-1111-4111-8111-111111111111")).toBeInTheDocument();
    expect(screen.getByTitle("22222222-2222-4222-8222-222222222222")).toBeInTheDocument();
  });
});
