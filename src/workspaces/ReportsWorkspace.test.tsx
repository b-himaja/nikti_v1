import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeInspectionReport, makeReportWithContent } from "../test/fixtures";
import { ReportsWorkspace } from "./ReportsWorkspace";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

describe("ReportsWorkspace", () => {
  it("Stage 4C-lite item 0: calls the real list_visible_reports once per report kind and merges the results", async () => {
    const report = makeInspectionReport();
    invokeMock.mockImplementation((command: string, args: { kind: string }) => {
      if (command === "list_visible_reports" && args.kind === "Inspection") return Promise.resolve([report]);
      if (command === "list_visible_reports") return Promise.resolve([]);
      return Promise.resolve(undefined);
    });

    render(<ReportsWorkspace />);

    expect(await screen.findByText("Inspection Report")).toBeInTheDocument();
    // One real call per kind, never a fabricated "all kinds" command.
    for (const kind of ["Inspection", "Validation", "Analysis", "Audit", "Lineage", "Comparison"]) {
      expect(invokeMock).toHaveBeenCalledWith("list_visible_reports", { kind });
    }
  });

  it("shows an honest empty state, not a crash, when nothing is visible", async () => {
    invokeMock.mockResolvedValue([]);
    render(<ReportsWorkspace />);
    expect(await screen.findByText("No Reports yet.")).toBeInTheDocument();
  });

  it("opens the real shared ReportViewer when a report is clicked, never a second report-rendering path", async () => {
    const report = makeInspectionReport();
    invokeMock.mockImplementation((command: string, args?: { kind: string }) => {
      if (command === "list_visible_reports" && args?.kind === "Inspection") return Promise.resolve([report]);
      if (command === "list_visible_reports") return Promise.resolve([]);
      if (command === "open_report") return Promise.resolve(makeReportWithContent({ report }));
      return Promise.resolve(undefined);
    });

    render(<ReportsWorkspace />);
    fireEvent.click(await screen.findByText("Inspection Report"));

    expect(await screen.findByRole("dialog", { name: "Report Viewer" })).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith("open_report", { reportId: expect.any(String) });
  });
});
