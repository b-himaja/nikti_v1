import { describe, expect, it } from "vitest";

import { edgeTypeLabel, operationLogActionLabel, transformationOperationDebugLabel, transformationOperationLabel } from "./activityLabels";

describe("transformationOperationLabel (structured TransformationOperation)", () => {
  it("labels DropDuplicates with no subset as 'all columns'", () => {
    expect(transformationOperationLabel({ DropDuplicates: { subset: null } })).toBe("Remove Duplicate Rows (all columns)");
  });

  it("labels DropDuplicates with a subset by column name", () => {
    expect(transformationOperationLabel({ DropDuplicates: { subset: ["order_id", "customer_id"] } })).toBe("Remove Duplicate Rows (by order_id, customer_id)");
  });

  it("humanizes any other variant from its real name, never raw Debug/JSON", () => {
    expect(transformationOperationLabel({ DropColumns: { columns: ["x"] } } as never)).toBe("Drop Columns");
    expect(transformationOperationLabel({ ChangeDtype: { column: "x", target_type: "Int", format: null } } as never)).toBe("Change Dtype");
  });
});

describe("transformationOperationDebugLabel (Lineage's pre-formatted Debug string)", () => {
  it("parses DropDuplicates{subset:None} to the 'all columns' label", () => {
    expect(transformationOperationDebugLabel("DropDuplicates { subset: None }")).toBe("Remove Duplicate Rows (all columns)");
  });

  it("parses a DropDuplicates subset out of the Debug string's Some([...]) shape", () => {
    expect(transformationOperationDebugLabel('DropDuplicates { subset: Some(["order_id", "customer_id"]) }')).toBe("Remove Duplicate Rows (by order_id, customer_id)");
  });

  it("humanizes a variant with no fields at all (no braces in Debug output)", () => {
    expect(transformationOperationDebugLabel("IntersectDatasets")).toBe("Intersect Datasets");
  });

  it("humanizes any other variant's Debug string without ever showing the raw { field: value } syntax", () => {
    const label = transformationOperationDebugLabel('RenameColumns { mapping: [("a", "b")] }');
    expect(label).toBe("Rename Columns");
    expect(label).not.toContain("{");
    expect(label).not.toContain("mapping");
  });

  it("falls back to a neutral label for a string that doesn't match the expected Debug shape at all", () => {
    expect(transformationOperationDebugLabel("<unresolved: no matching Project Operation Log entry>")).toBe("Transformation step");
  });
});

describe("edgeTypeLabel (Lineage edge Type column, item 1)", () => {
  it("maps every real LineageEdge kind to a readable label", () => {
    expect(edgeTypeLabel("LoadIntoProject")).toBe("Loaded into Project");
    expect(edgeTypeLabel("RecipeApplied")).toBe("Recipe applied");
    expect(edgeTypeLabel("DatasetDuplicated")).toBe("Dataset duplicated");
    expect(edgeTypeLabel("GeneratedReport")).toBe("Generated report");
    expect(edgeTypeLabel("ExportAsTable")).toBe("Exported as Table");
  });

  it("maps TransformationRun through the Debug-string operation parser", () => {
    expect(edgeTypeLabel("TransformationRun", "DropDuplicates { subset: None }")).toBe("Remove Duplicate Rows (all columns)");
  });

  it("falls back to a neutral label for an edge kind this view wasn't built for, never raw Debug/JSON", () => {
    const label = edgeTypeLabel("SomeFutureEdgeKind");
    expect(label).toBe("(unrecognized edge)");
    expect(label).not.toContain("{");
  });
});

describe("operationLogActionLabel (Project Operation Log entry, item 2)", () => {
  it("prefers the real structured transformation_operation when present", () => {
    expect(operationLogActionLabel({ operation: "DropDuplicates { subset: None }", transformation_operation: { DropDuplicates: { subset: null } } })).toEqual({
      label: "Remove Duplicate Rows (all columns)",
    });
  });

  it("maps every known non-transformation action string", () => {
    expect(operationLogActionLabel({ operation: "load", transformation_operation: null })).toEqual({ label: "Loaded into Project" });
    expect(operationLogActionLabel({ operation: "duplicate", transformation_operation: null })).toEqual({ label: "Dataset duplicated" });
    expect(operationLogActionLabel({ operation: "create_project_from_table", transformation_operation: null })).toEqual({ label: "Project created from table" });
    expect(operationLogActionLabel({ operation: "export_as_table:t1", transformation_operation: null })).toEqual({ label: "Exported as Table" });
    expect(operationLogActionLabel({ operation: "promote_recipe_snapshot:s1", transformation_operation: null })).toEqual({ label: "Promoted to Recipe" });
    expect(operationLogActionLabel({ operation: "run_validation", transformation_operation: null })).toEqual({ label: "Validation run" });
    expect(operationLogActionLabel({ operation: "run_analysis", transformation_operation: null })).toEqual({ label: "Analysis run" });
  });

  it("falls back to a neutral label with the raw action name attached, never shown as the primary label", () => {
    const result = operationLogActionLabel({ operation: "some_future_action", transformation_operation: null });
    expect(result.label).toBe("Other operation");
    expect(result.raw).toBe("some_future_action");
  });
});
