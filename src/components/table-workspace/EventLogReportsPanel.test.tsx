import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeComparisonReport, makeEventLog, makeInspectionReport } from "../../test/fixtures";
import { ToastProvider } from "../ui";
import { EventLogReportsPanel } from "./EventLogReportsPanel";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

describe("EventLogReportsPanel", () => {
  it("defaults to the Event Log tab, calling table.open_event_log and rendering real entries read-only", async () => {
    invokeMock.mockResolvedValueOnce(makeEventLog());

    render(<ToastProvider><EventLogReportsPanel tableId="t1" /></ToastProvider>);

    expect(await screen.findByText(/imported/)).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith("open_table_event_log", { tableId: "t1" });
    expect(screen.queryByRole("button", { name: /edit|delete/i })).not.toBeInTheDocument();
    // Stage 5 item 4: a human date, never the entry's raw epoch number.
    expect(screen.queryByText("1700000000000")).not.toBeInTheDocument();
  });

  it("switching to the Reports tab calls table.open_reports and renders the real AnyReport shape", async () => {
    invokeMock.mockResolvedValueOnce(makeEventLog());
    render(<ToastProvider><EventLogReportsPanel tableId="t1" /></ToastProvider>);
    await screen.findByText(/imported/);

    invokeMock.mockResolvedValueOnce([makeInspectionReport()]);
    fireEvent.click(screen.getByRole("tab", { name: "Reports" }));

    expect(await screen.findByText(/Inspection Report/)).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith("open_table_reports", { tableId: "t1" });
  });

  it("is a single tabbed region — only one tablist for both Event Log and Reports", async () => {
    invokeMock.mockResolvedValueOnce(makeEventLog());
    render(<ToastProvider><EventLogReportsPanel tableId="t1" /></ToastProvider>);
    await screen.findByText(/imported/);
    expect(screen.getAllByRole("tablist")).toHaveLength(1);
  });

  it("disables Compare, with a message, when fewer than two same-kind reports exist", async () => {
    invokeMock.mockResolvedValueOnce(makeEventLog());
    render(<ToastProvider><EventLogReportsPanel tableId="t1" /></ToastProvider>);
    await screen.findByText(/imported/);

    invokeMock.mockResolvedValueOnce([makeInspectionReport(), makeComparisonReport()]);
    fireEvent.click(screen.getByRole("tab", { name: "Reports" }));
    await screen.findByText(/Inspection Report/);

    expect(screen.getByRole("button", { name: "Compare Selected Reports" })).toBeDisabled();
    expect(screen.getByText(/Need at least two reports of the same kind/)).toBeInTheDocument();
  });

  it("picking two same-kind reports and comparing calls generate_comparison_report and opens the result", async () => {
    const reportA = makeInspectionReport("44444444-4444-4444-8444-444444444444");
    const reportB = makeInspectionReport("99999999-9999-4999-8999-999999999999");
    invokeMock.mockResolvedValueOnce(makeEventLog());
    render(<ToastProvider><EventLogReportsPanel tableId="t1" /></ToastProvider>);
    await screen.findByText(/imported/);

    invokeMock.mockResolvedValueOnce([reportA, reportB]);
    fireEvent.click(screen.getByRole("tab", { name: "Reports" }));
    await screen.findAllByText(/Inspection Report/);

    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[0]);
    fireEvent.click(checkboxes[1]);

    const compareButton = screen.getByRole("button", { name: "Compare Selected Reports" });
    expect(compareButton).toBeEnabled();

    invokeMock.mockResolvedValueOnce({ Registered: { report_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc" } });
    invokeMock.mockResolvedValueOnce({ report: makeComparisonReport(), content: {} });
    fireEvent.click(compareButton);

    expect(invokeMock).toHaveBeenCalledWith("generate_comparison_report", { a: "44444444-4444-4444-8444-444444444444", b: "99999999-9999-4999-8999-999999999999" });
    // Stage 6 item 3: the headline strip now also says "Comparison
    // Report" alongside the existing title — expect at least one match.
    await screen.findAllByText("Comparison Report");
  });
});
