import type { TransformationOperation } from "./ipc";

// Stage 5c: the one place both of this task's label mappings live —
// Lineage edge types (item 1) and Project Operation Log entries
// (item 2) both turn an internal Rust-side name into readable text, so
// they're kept together here rather than split across files. Display
// only — never changes what any report/log records.

// PascalCase Rust variant name -> spaced words, e.g. "DropColumns" ->
// "Drop Columns". Used as the generic, honest fallback for any
// TransformationOperation variant this file doesn't special-case below
// — derived directly from the real variant name, never fabricated, and
// never the raw `{ field: value }` Debug syntax.
function humanizeVariantName(variant: string): string {
  return variant.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
}

function dropDuplicatesLabel(subset: string[] | null | undefined): string {
  return subset && subset.length > 0 ? `Remove Duplicate Rows (by ${subset.join(", ")})` : "Remove Duplicate Rows (all columns)";
}

/** The real, structured `TransformationOperation` — available directly
 * on a Project Operation Log entry (`entry.transformation_operation`). */
export function transformationOperationLabel(op: TransformationOperation): string {
  const [variant] = Object.keys(op);
  if (!variant) return "Transformation step";
  if (variant === "DropDuplicates") {
    const subset = (op as { DropDuplicates: { subset: string[] | null } }).DropDuplicates.subset;
    return dropDuplicatesLabel(subset);
  }
  return humanizeVariantName(variant);
}

// The Lineage Report's `TransformationRun.operation` is, unlike the
// Operation Log entry, only ever a pre-formatted Rust `Debug` string
// (`format!("{operation:?}")` on the Rust side — see
// `commands::project_workspace`'s own comment on why) — there is no
// structured object to read here, so this parses just enough of that
// string's shape (`VariantName` or `VariantName { field: value, ... }`)
// to reuse the exact same wording as `transformationOperationLabel`
// above, without ever showing the raw `{ ... }` syntax itself.
export function transformationOperationDebugLabel(debugStr: string): string {
  const match = debugStr.match(/^(\w+)(?:\s*\{([\s\S]*)\})?$/);
  if (!match) return "Transformation step";
  const [, variant, fieldsText] = match;
  if (variant === "DropDuplicates") {
    const subsetMatch = fieldsText?.match(/subset:\s*Some\(\s*\[([\s\S]*?)\]\s*\)/);
    const subset = subsetMatch
      ? subsetMatch[1]
          .split(",")
          .map((s) => s.trim().replace(/^"(.*)"$/, "$1"))
          .filter(Boolean)
      : null;
    return dropDuplicatesLabel(subset);
  }
  return humanizeVariantName(variant);
}

/** Item 1: a Lineage edge's "Type" column. `kind` is the edge's own
 * Rust enum variant name (`LoadIntoProject`, `TransformationRun`, …);
 * `operationDebugStr` is only present for `TransformationRun`. An
 * unrecognized `kind` (a shape this view wasn't built for) falls back
 * to a neutral label, never raw Debug/JSON. */
export function edgeTypeLabel(kind: string, operationDebugStr?: string): string {
  switch (kind) {
    case "LoadIntoProject":
      return "Loaded into Project";
    case "TransformationRun":
      return operationDebugStr ? transformationOperationDebugLabel(operationDebugStr) : "Transformation run";
    case "RecipeApplied":
      return "Recipe applied";
    case "DatasetDuplicated":
      return "Dataset duplicated";
    case "GeneratedReport":
      return "Generated report";
    case "ExportAsTable":
      return "Exported as Table";
    default:
      return "(unrecognized edge)";
  }
}

interface OperationLogEntryShape {
  operation: string;
  transformation_operation: TransformationOperation | null;
}

/** Item 2: a Project Operation Log entry's action. Returns the readable
 * label, plus the entry's own raw `operation` string only when the
 * label is the neutral fallback (an action this file doesn't
 * recognize) — the caller shows that raw string as secondary/tooltip
 * text, never as the primary label. */
export function operationLogActionLabel(entry: OperationLogEntryShape): { label: string; raw?: string } {
  if (entry.transformation_operation) {
    return { label: transformationOperationLabel(entry.transformation_operation) };
  }
  if (entry.operation === "load") return { label: "Loaded into Project" };
  if (entry.operation === "duplicate") return { label: "Dataset duplicated" };
  if (entry.operation === "create_project_from_table") return { label: "Project created from table" };
  if (entry.operation.startsWith("export_as_table:")) return { label: "Exported as Table" };
  if (entry.operation.startsWith("promote_recipe_snapshot:")) return { label: "Promoted to Recipe" };
  if (entry.operation === "run_validation") return { label: "Validation run" };
  if (entry.operation === "run_analysis") return { label: "Analysis run" };
  return { label: "Other operation", raw: entry.operation };
}
