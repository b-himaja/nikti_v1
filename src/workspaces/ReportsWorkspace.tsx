import { useEffect, useState } from "react";

import { listVisibleReports, REPORT_KINDS } from "../utils/ipc";
import type { AnyReport } from "../utils/ipc";
import { formatTimestamp } from "../utils/format";
import { ReportViewer } from "../components/shared/ReportViewer";
import { Button, DataTable, Panel, StatusPill } from "../components/ui";
import type { DataTableColumn } from "../components/ui";

interface ReportEntry {
  kind: string;
  reportId: string;
  title: string;
  state: string;
  createdAt: number;
}

function reportEntry(report: AnyReport): ReportEntry {
  const [kind, content] = Object.entries(report)[0] as [string, { report_id: string; report_title: string; report_state: string; created_at: number }];
  return { kind, reportId: content.report_id, title: content.report_title, state: content.report_state, createdAt: content.created_at };
}

// Stage 4C-lite item 0: the real cross-Project Report browser — now that
// `list_visible_reports` is wired to Tauri (see ipc_commands.rs), this
// calls it once per `REPORT_KINDS` entry (the command's own real
// signature takes one kind at a time) and merges the results, §1.8's
// "Available only" default view, across every Report kind. Opens the
// same shared `ReportViewer` every other screen uses (INV-022/023 —
// never a second report-rendering path).
export function ReportsWorkspace() {
  const [reports, setReports] = useState<AnyReport[] | null>(null);
  const [openReportId, setOpenReportId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all(REPORT_KINDS.map((kind) => listVisibleReports(kind))).then((results) => {
      if (!cancelled) setReports(results.flat());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const entries = (reports ?? []).map(reportEntry);

  const columns: DataTableColumn<ReportEntry>[] = [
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
    { key: "created_at", header: "Created", render: (entry) => formatTimestamp(entry.createdAt) },
  ];

  return (
    <div>
      <h1>Reports</h1>
      <Panel ariaLabel="Reports">
        <DataTable ariaLabel="Reports" columns={columns} rows={entries} rowKey={(entry) => entry.reportId} emptyMessage="No Reports yet." />
      </Panel>
      {openReportId && <ReportViewer reportId={openReportId} onClose={() => setOpenReportId(null)} />}
    </div>
  );
}
