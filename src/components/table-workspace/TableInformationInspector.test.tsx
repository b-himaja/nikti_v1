import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeTable } from "../../test/fixtures";
import { TableInformationInspector } from "./TableInformationInspector";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

describe("TableInformationInspector", () => {
  it("calls table.open_information and table.open_dictionary, and renders every required nested section read-only", async () => {
    const table = makeTable();
    invokeMock.mockImplementation((command: string) => {
      if (command === "open_table_information") return Promise.resolve(table);
      if (command === "open_table_dictionary") return Promise.resolve("NoDictionaryReferenced");
      throw new Error(`unexpected command ${command}`);
    });

    render(<TableInformationInspector tableId={table.id} />);

    await screen.findByText("Open Table Information");
    expect(invokeMock).toHaveBeenCalledWith("open_table_information", { tableId: table.id });
    expect(invokeMock).toHaveBeenCalledWith("open_table_dictionary", { tableId: table.id });

    // Part B's required sections — every one present, nothing editable.
    for (const section of [
      "Identity",
      "State",
      "Creation Source",
      "Source Provenance",
      "Data Reference",
      "Schema Reference",
      "Data Dictionary Reference",
      "Table Event Log Reference",
      "Report References",
      "Version Information",
      "Administrative State",
    ]) {
      expect(screen.getByLabelText(section)).toBeInTheDocument();
    }

    expect(screen.getByText("No dictionary referenced")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit|delete|reorder/i })).not.toBeInTheDocument();
  });

  /// TABLE_REPOSITORY_DESIGN_SPEC.md SS2.4/SS2.9/SS2.10
  /// (SPEC_DIVERGENCES.md#T-2, conformed by the Phase 1 task):
  /// source_project_id/source_dataset_id render under Creation Source,
  /// source_type renders under Source Provenance — the opposite of
  /// where they used to live. Uses a real export-shaped Table (a kind
  /// no other test in this file exercises) so each value is
  /// distinguishable from the default import-shaped fixture.
  it("renders source_project_id/source_dataset_id under Creation Source and source_type under Source Provenance", async () => {
    const table = makeTable({
      creation_source: { creation_source_type: "ProjectDatasetExport", source_project_id: "77777777-7777-4777-8777-777777777777", source_dataset_id: "66666666-6666-4666-8666-666666666666" },
      source_provenance: { source_label: "orders", source_type: "ProjectDataset" },
    });
    invokeMock.mockImplementation((command: string) => {
      if (command === "open_table_information") return Promise.resolve(table);
      if (command === "open_table_dictionary") return Promise.resolve("NoDictionaryReferenced");
      throw new Error(`unexpected command ${command}`);
    });

    render(<TableInformationInspector tableId={table.id} />);
    await screen.findByText("Open Table Information");

    // Query each <dt>/<dd> pair directly, not whole-section text (the
    // real values here — "ProjectDatasetExport" vs "ProjectDataset",
    // "source_type" vs "creation_source_type" — overlap as substrings,
    // so section-wide text matching is unreliable; this is the real
    // proof the component reads each field from the right struct).
    const ddAfter = (dtText: string) => screen.getByText(dtText).nextElementSibling;

    expect(ddAfter("source_project_id")).toHaveTextContent("77777777-7777-4777-8777-777777777777");
    expect(ddAfter("source_dataset_id")).toHaveTextContent("66666666-6666-4666-8666-666666666666");
    expect(ddAfter("source_type")).toHaveTextContent("ProjectDataset");
    // Exact match rules out "ProjectDatasetExport" (creation_source_type's
    // own value) being mistaken for this field.
    expect(ddAfter("source_type")?.textContent).toBe("ProjectDataset");
  });

  it("reflects a referenced-but-not-yet-available dictionary without touching table_state", async () => {
    const table = makeTable({ descriptive_metadata: { table_name: "orders", data_dictionary_id: "66666666-6666-4666-8666-666666666666" } });
    invokeMock.mockImplementation((command: string) => {
      if (command === "open_table_information") return Promise.resolve(table);
      if (command === "open_table_dictionary") return Promise.resolve({ ServiceNotYetAvailable: { data_dictionary_id: "66666666-6666-4666-8666-666666666666" } });
      throw new Error(`unexpected command ${command}`);
    });

    render(<TableInformationInspector tableId={table.id} />);

    expect(await screen.findByText(/Data Dictionary Service not yet available/)).toBeInTheDocument();
    expect(screen.getByText(table.admin_state.table_state)).toBeInTheDocument();
  });

  it("Stage 5 item 4: shows created_at/archived_at as human-readable dates, never raw epoch numbers", async () => {
    const table = makeTable({ created_at: 1_700_000_000_000, admin_state: { table_state: "Archived", table_event_log_id: "e", archived_at: 1_700_000_000_000 } });
    invokeMock.mockImplementation((command: string) => {
      if (command === "open_table_information") return Promise.resolve(table);
      if (command === "open_table_dictionary") return Promise.resolve("NoDictionaryReferenced");
      throw new Error(`unexpected command ${command}`);
    });

    render(<TableInformationInspector tableId={table.id} />);
    await screen.findByText("Open Table Information");

    expect(screen.queryByText("1700000000000")).not.toBeInTheDocument();
  });
});
