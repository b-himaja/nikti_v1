import { useEffect, useState } from "react";

import { ReportViewer } from "../shared/ReportViewer";
import { generateComparison, openTableEventLog, openTableReports } from "../../utils/ipc";
import type { AnyReport, RegistrationOutcome, TableEventLog, TableEventLogEntry } from "../../utils/ipc";
import { formatTimestamp } from "../../utils/format";
import { Button, DataTable, Panel, StatusPill, Tabs, useToast, usePendingGuard } from "../ui";
import type { DataTableColumn, TabDef } from "../ui";

type Tab = "event-log" | "reports";
const TABS: TabDef<Tab>[] = [
  { id: "event-log", label: "Event Log", testId: "tab-event-log" },
  { id: "reports", label: "Reports", testId: "tab-reports" },
];

interface Props {
  tableId: string;
}

interface ReportEntry {
  kind: string;
  reportId: string;
  title: string;
  state: string;
}

function reportEntry(report: AnyReport): ReportEntry {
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
  const [tab, setTab] = useState<Tab>("event-log");
  const [eventLog, setEventLog] = useState<TableEventLog | null>(null);
  const [reports, setReports] = useState<AnyReport[] | null>(null);
  const [openReportId, setOpenReportId] = useState<string | null>(null);
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);
  const { show } = useToast();
  // QA Round 2, R1: same guard pattern as ProjectBottomPanel.tsx's
  // identical Compare feature.
  const { busy, guard } = usePendingGuard();

  useEffect(() => {
    let cancelled = false;
    if (tab === "event-log") {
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
    await guard(async () => {
      try {
        const outcome = await generateComparison(reportAId, reportBId);
        setOpenReportId(reportIdFromOutcome(outcome));
        setSelectedForCompare([]);
      } catch (err) {
        show(String(err), "error");
      }
    });
  }

  const eventLogColumns: DataTableColumn<TableEventLogEntry>[] = [
    { key: "recorded_at", header: "Recorded At", render: (entry) => formatTimestamp(entry.recorded_at) },
    { key: "event", header: "Event", render: (entry) => entry.event },
  ];

  const reportColumns: DataTableColumn<ReportEntry>[] = [
    {
      key: "select",
      header: "",
      render: (entry) => (
        <input
          type="checkbox"
          aria-label={`Select ${entry.kind} report "${entry.title}" for comparison`}
          checked={selectedForCompare.includes(entry.reportId)}
          disabled={!hasComparablePair}
          onChange={() => toggleSelectedForCompare(entry.reportId)}
        />
      ),
    },
    { key: "kind", header: "Kind", render: (entry) => entry.kind },
    {
      key: "title",
      header: "Title",
      render: (entry) => (
        <Button variant="quiet" onClick={() => setOpenReportId(entry.reportId)}>
          {entry.title}
        </Button>
      ),
    },
    { key: "state", header: "State", render: (entry) => <StatusPill state={entry.state} /> },
  ];

  return (
    <section aria-label="Event Log and Reports">
      <Tabs ariaLabel="Event Log and Reports tabs" tabs={TABS} active={tab} onChange={setTab} />
      {tab === "event-log" && (
        <Panel ariaLabel="Table Event Log">
          <DataTable ariaLabel="Table Event Log" columns={eventLogColumns} rows={eventLog?.entries ?? []} rowKey={(entry) => entry.id} emptyMessage="No events yet." />
        </Panel>
      )}
      {tab === "reports" && (
        <>
          <Panel ariaLabel="Reports">
            <DataTable ariaLabel="Reports" columns={reportColumns} rows={entries} rowKey={(entry) => entry.reportId} emptyMessage="No Reports yet." />
          </Panel>

          {/* Stage 2B item 8: pick two same-kind reports, generate a real
             Comparison Report (INV-016-enforced server-side by
             `generate_comparison_report`), and open it in the same
             Report Viewer every other report uses. Disabled, with an
             explanatory message, whenever no same-kind pair exists at
             all — not just when the wrong two are picked. */}
          <section aria-label="Compare Reports">
            <Button disabled={!canCompare || busy} onClick={handleCompare}>
              Compare Selected Reports
            </Button>
            {!hasComparablePair && <p>Need at least two reports of the same kind to compare.</p>}
            {hasComparablePair && selectedForCompare.length > 0 && !canCompare && <p>Select two reports of the same kind to compare.</p>}
          </section>
        </>
      )}

      {openReportId && <ReportViewer reportId={openReportId} onClose={() => setOpenReportId(null)} />}
    </section>
  );
}
