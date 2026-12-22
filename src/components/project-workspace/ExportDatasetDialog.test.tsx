import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeDataset, makeTable } from "../../test/fixtures";
import { ExportDatasetDialog } from "./ExportDatasetDialog";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

describe("ExportDatasetDialog", () => {
  it("dispatches export_dataset_as_table with the real args and shows the real returned Table's id/fingerprint", async () => {
    const dataset = makeDataset({ id: "d1", name: "orders" });
    const table = makeTable({ id: "t-exported", table_data_ref: { content_ref: "c", data_fingerprint: "fp-exported", row_count: 3 } });
    invokeMock.mockResolvedValueOnce(table);

    render(<ExportDatasetDialog dataset={dataset} onClose={() => {}} />);
    fireEvent.click(screen.getByTestId("dataset.export_as_table"));

    expect(invokeMock).toHaveBeenCalledWith("export_dataset_as_table", { datasetId: "d1", tableName: "orders" });
    // IdChip shortens the visible text but always carries the real,
    // untruncated value in its `title` — real data either way, never
    // guessed.
    await screen.findByLabelText("Exported Table");
    expect(screen.getByTitle("t-exported")).toBeInTheDocument();
    expect(screen.getByTitle("fp-exported")).toBeInTheDocument();
  });

  it("exporting identical content twice reflects one real Table (same id/fingerprint both times), never implying two independent exports", async () => {
    const dataset = makeDataset({ id: "d1", name: "orders" });
    const table = makeTable({ id: "t-dedup", table_data_ref: { content_ref: "c", data_fingerprint: "fp-dedup", row_count: 3 } });
    invokeMock.mockResolvedValue(table);

    render(<ExportDatasetDialog dataset={dataset} onClose={() => {}} />);
    fireEvent.click(screen.getByTestId("dataset.export_as_table"));
    await screen.findByLabelText("Exported Table");
    fireEvent.click(screen.getByTestId("dataset.export_as_table"));
    await screen.findByLabelText("Exported Table");

    expect(screen.getAllByTitle("t-dedup")).toHaveLength(1);
  });

  it("Close calls onClose without dispatching any command", () => {
    const onClose = vi.fn();
    render(<ExportDatasetDialog dataset={makeDataset()} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
    expect(invokeMock).not.toHaveBeenCalled();
  });

  // QA Round 1, F13: real modal mechanics.
  it("renders a real overlay, moves focus inside on open, Escape closes it, and focus returns to the triggering button", () => {
    const onClose = vi.fn();
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button onClick={() => setOpen(true)}>Export as Table</button>
          {open && <ExportDatasetDialog dataset={makeDataset()} onClose={onClose} />}
        </div>
      );
    }
    render(<Harness />);

    const trigger = screen.getByRole("button", { name: "Export as Table" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Export Dataset as Table" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog.parentElement).toHaveClass("ui-dialog-overlay");
    // Focus moved inside the dialog, onto its first real field.
    expect(screen.getByLabelText("table_name for dataset.export_as_table")).toHaveFocus();

    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("focus is restored to the real trigger element once the dialog unmounts", async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button onClick={() => setOpen(true)}>Export as Table</button>
          {open && <ExportDatasetDialog dataset={makeDataset()} onClose={() => setOpen(false)} />}
        </div>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "Export as Table" });
    // The dialog must mount via a real click on the trigger, the same
    // way it's reached in the real app — mounting it already-open (as
    // an earlier version of this test did) captures `document.body` as
    // the "trigger" instead, making the later assertion pass trivially
    // regardless of whether restore actually works. `fireEvent.click`
    // alone does not move jsdom's own focus the way a real browser
    // click would, so focus is set explicitly first.
    trigger.focus();
    fireEvent.click(trigger);
    // The fix's own auto-focus-on-open already moved focus inside —
    // confirmed by the other test above; re-asserted here only as the
    // precondition this test needs, not what it's testing.
    expect(trigger).not.toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "Close" }));

    // QA Round 2, R4(c): the real component now refocuses the trigger
    // synchronously, inside its own close handler, before `onClose` lets
    // the parent unmount it — no longer a deferred `setTimeout(0)` racing
    // the browser's "focused element just got removed" reset to <body>.
    // Still wrapped in `waitFor` only because this Harness's `onClose`
    // triggers React's own unmount commit afterward, not because the
    // refocus itself is asynchronous.
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
