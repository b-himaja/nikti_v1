import { useEffect, useState } from "react";

import { openReport, openTableInformation } from "../../utils/ipc";
import { IdChip } from "../ui";

// Stage 5b item 2/4: a readable label for an object a report refers to
// by id only (a Lineage node/edge endpoint, a Validation report's
// Target). Never changes what any report records (INV-004/014) — it
// only resolves a friendlier label for display, via commands that
// already exist and already return real, current data:
//   - ImportedTable/Table: `open_table_information`'s
//     `descriptive_metadata.table_name` (immutable once set, INV-002 —
//     safe to cache for the life of the session).
//   - Report: `open_report`'s own report kind (also immutable, INV-004).
//   - Dataset: no command resolves an arbitrary Dataset id (see
//     ProjectNavigator's own doc comment for the same gap) — a caller
//     that already has the real Dataset object in hand may pass its
//     name via `datasetName`; otherwise this honestly falls back to a
//     short descriptive label rather than inventing one.
export type ObjectRefType = "ImportedTable" | "Table" | "Dataset" | "Report";

const tableNameCache = new Map<string, string>();
const reportKindCache = new Map<string, string>();

async function resolveTableName(tableId: string): Promise<string | null> {
  if (tableNameCache.has(tableId)) return tableNameCache.get(tableId)!;
  try {
    const table = await openTableInformation(tableId);
    const name = table.descriptive_metadata.table_name;
    tableNameCache.set(tableId, name);
    return name;
  } catch {
    return null;
  }
}

async function resolveReportKind(reportId: string): Promise<string | null> {
  if (reportKindCache.has(reportId)) return reportKindCache.get(reportId)!;
  try {
    const result = await openReport(reportId);
    const [kind] = Object.keys(result.report);
    if (kind) reportKindCache.set(reportId, kind);
    return kind ?? null;
  } catch {
    return null;
  }
}

function typeLabel(type: ObjectRefType): string {
  switch (type) {
    case "ImportedTable":
      return "Imported Table";
    case "Table":
      return "Table";
    case "Dataset":
      return "Dataset";
    case "Report":
      return "Report";
  }
}

/** The raw resolved name/kind only (no "Imported Table — " prefix) —
 * `null` while resolving or if it can't be resolved. Shared by `ObjectRef`
 * below and `ReportViewer`'s title, which needs the bare name to splice
 * into the Report Engine's own title wording rather than replacing it. */
export function useResolvedObjectName(type: ObjectRefType, id: string, datasetName?: string): string | null {
  const [resolved, setResolved] = useState<string | null>(type === "Dataset" ? datasetName ?? null : null);

  useEffect(() => {
    let cancelled = false;
    if (type === "Dataset") {
      setResolved(datasetName ?? null);
      return;
    }
    setResolved(null);
    const resolve = type === "Report" ? resolveReportKind(id) : resolveTableName(id);
    resolve.then((value) => {
      if (!cancelled) setResolved(value);
    });
    return () => {
      cancelled = true;
    };
  }, [type, id, datasetName]);

  return resolved;
}

interface Props {
  type: ObjectRefType;
  id: string;
  /** Only meaningful for `type: "Dataset"` — see this file's doc comment. */
  datasetName?: string;
}

/** Stage 5b items 2/4: `{readable label} {IdChip}` for any object a
 * report refers to by id only. One place, reused by the Lineage Report
 * view and the Validation/Analysis Report's Target row. */
export function ObjectRef({ type, id, datasetName }: Props) {
  const resolved = useResolvedObjectName(type, id, datasetName);
  const label = type === "Report" ? (resolved ? `${resolved} Report` : "Report") : resolved ? `${typeLabel(type)} — ${resolved}` : typeLabel(type);

  return (
    <span>
      {label} <IdChip value={id} />
    </span>
  );
}
