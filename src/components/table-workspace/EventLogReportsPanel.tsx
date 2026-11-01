import { useEffect, useState } from "react";

import { ReportViewer } from "../shared/ReportViewer";
import { generateComparison, openTableEventLog, openTableReports } from "../../utils/ipc";
import type { AnyReport, RegistrationOutcome, TableEventLog } from "../../utils/ipc";

type Tab = "Event Log" | "Reports";

interface Props {
  tableId: string;
}

function reportEntry(report: AnyReport): { kind: string; reportId: string; title: string; state: string } {
  const [kind, content] = Object.entries(report)[0] as [string, { report_id: string; report_title: string; report_state: string }];
  return { kind, reportId: content.report_id, title: content.report_title, state: content.report_state };
}

function reportIdFromOutcome(outcome: RegistrationOutcome): string {
  return Object.values(outcome)[0].report_id;
}

// Single tabbed bottom panel — Event Log | Reports — each tab calling its
// own canonical command (table.open_event_log / table.open_reports).
// Every list here is read-only: no edit/delete/reorder affordance on any
// entry, matching INV-021.
export function EventLogReportsPanel({ tableId }: Props) {
  const [tab, setTab] = useState<Tab>("Event Log");
  const [eventLog, setEventLog] = useState<TableEventLog | null>(null);
  const [reports, setReports] = useState<AnyReport[] | null>(null);
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const [compareMessage, setCompareMessage] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (tab === "Event Log") {
      openTableEventLog(tableId).then((log) => {
        if (!cancelled) setEventLog(log);
      });
    } else {
      openTableReports(tableId).then((r) => {
        if (!cancelled) setReports(r);
      });
    }
    return () => {
      cancelled = true;
    };
  }, [tableId, tab]);

  const entries = (reports ?? []).map(reportEntry);
  const kindCounts = new Map<string, number>();
  for (const entry of entries) kindCounts.set(entry.kind, (kindCounts.get(entry.kind) ?? 0) + 1);
  const hasComparablePair = [...kindCounts.values()].some((count) => count >= 2);
  const selectedKinds = selectedForCompare.map((id) => entries.find((e) => e.reportId === id)?.kind);
  const canCompare = selectedForCompare.length === 2 && selectedKinds[0] !== undefined && selectedKinds[0] === selectedKinds[1];

  function toggleSelectedForCompare(reportId: string) {
    setCompareMessage(null);
    setSelectedForCompare((prev) => {
      if (prev.includes(reportId)) return prev.filter((id) => id !== reportId);
      // Stage 2B item 8: picking a third report swaps out the oldest
      // selection rather than growing past a pair — a Comparison Report
      // always has exactly two inputs (INV-016).
      if (prev.length >= 2) return [prev[1], reportId];
      return [...prev, reportId];
    });
  }

  async function handleCompare() {
    const [reportAId, reportBId] = selectedForCompare;
    try {
      const outcome = await generateComparison(reportAId, reportBId);
      setOpenReportId(reportIdFromOutcome(outcome));
      setSelectedForCompare([]);
      setCompareMessage(null);
    } catch (err) {
      setCompareMessage(String(err));
    }
  }

  return (
    <section aria-label="Event Log and Reports">
      <div role="tablist" aria-label="Event Log and Reports tabs">
        <button type="button" role="tab" aria-selected={tab === "Event Log"} onClick={() => setTab("Event Log")}>
          Event Log
        </button>
        <button type="button" role="tab" aria-selected={tab === "Reports"} onClick={() => setTab("Reports")}>
          Reports
        </button>
      </div>
      {tab === "Event Log" && (
        <ul aria-label="Table Event Log">
          {(eventLog?.entries ?? []).map((entry) => (
            <li key={entry.id}>
              {entry.recorded_at}: {entry.event}
            </li>
          ))}
        </ul>
      )}
      {tab === "Reports" && (
        <>
          <ul aria-label="Reports">
            {entries.map((entry) => (
              <li key={entry.reportId}>
                <label>
                  <input
                    type="checkbox"
                    aria-label={`Select ${entry.kind} report "${entry.title}" for comparison`}
                    checked={selectedForCompare.includes(entry.reportId)}
                    disabled={!hasComparablePair}
                    onChange={() => toggleSelectedForCompare(entry.reportId)}
                  />
                </label>
                <button type="button" onClick={() => setOpenReportId(entry.reportId)}>
                  {entry.kind}: {entry.title} ({entry.state})
                </button>
              </li>
            ))}
          </ul>

          {/* Stage 2B item 8: pick two same-kind reports, generate a real
             Comparison Report (INV-016-enforced server-side by
             `generate_comparison_report`), and open it in the same
             Report Viewer every other report uses. Disabled, with an
             explanatory message, whenever no same-kind pair exists at
             all — not just when the wrong two are picked. */}
          <section aria-label="Compare Reports">
            <button type="button" disabled={!canCompare} onClick={handleCompare}>
              Compare Selected Reports
            </button>
            {!hasComparablePair && <p>Need at least two reports of the same kind to compare.</p>}
            {hasComparablePair && selectedForCompare.length > 0 && !canCompare && <p>Select two reports of the same kind to compare.</p>}
            {compareMessage && <p role="alert">{compareMessage}</p>}
          </section>
        </>
      )}

      {openReportId && <ReportViewer reportId={openReportId} onClose={() => setOpenReportId(null)} />}
    </section>
  );
}
