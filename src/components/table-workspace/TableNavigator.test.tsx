import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeTable } from "../../test/fixtures";
import { TableNavigator } from "./TableNavigator";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

describe("TableNavigator", () => {
  it("buckets the required V1 views by table_state without calling any command (display-only)", () => {
    const tables = [
      makeTable({ id: "a", descriptive_metadata: { table_name: "available-table", data_dictionary_id: null } }),
      makeTable({ id: "b", descriptive_metadata: { table_name: "archived-table", data_dictionary_id: null }, admin_state: { table_state: "Archived", table_event_log_id: "e", archived_at: 1 } }),
      makeTable({ id: "c", descriptive_metadata: { table_name: "registered-table", data_dictionary_id: null }, admin_state: { table_state: "Registered", table_event_log_id: null, archived_at: null } }),
    ];

    render(<TableNavigator tables={tables} selectedTableId={null} onSelect={() => {}} onTablesChanged={() => {}} />);

    expect(screen.getByText(/available-table/)).toBeInTheDocument();
    expect(screen.queryByText(/archived-table/)).not.toBeInTheDocument();
    expect(screen.queryByText(/registered-table/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Archived Tables" }));
    expect(screen.getByText(/archived-table/)).toBeInTheDocument();
    expect(screen.queryByText(/available-table/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Registered/Unavailable Tables" }));
    expect(screen.getByText(/registered-table/)).toBeInTheDocument();

    expect(invokeMock).not.toHaveBeenCalled();
  });

  // QA Round 2, R5(1): the outer <nav> landmark and the inner Panel region
  // used to share the same accessible name ("Table Navigator"), which
  // showed up as two identically-named landmarks to assistive tech. Only
  // the <nav> should carry that name now; the visible heading is unchanged.
  it("gives the nav landmark and its inner panel region distinct accessible names", () => {
    render(<TableNavigator tables={[]} selectedTableId={null} onSelect={() => {}} onTablesChanged={() => {}} />);

    expect(screen.getByRole("navigation", { name: "Table Navigator" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Table Navigator" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Table Navigator contents" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Table Navigator" })).toBeInTheDocument();
  });

  it("calls table.search with the query and switches to Search Results with the real response", async () => {
    const searchResult = [makeTable({ id: "z", descriptive_metadata: { table_name: "matched", data_dictionary_id: null } })];
    invokeMock.mockResolvedValueOnce(searchResult);

    render(<TableNavigator tables={[]} selectedTableId={null} onSelect={() => {}} onTablesChanged={() => {}} />);

    fireEvent.change(screen.getByLabelText("Search tables"), { target: { value: "matched" } });
    fireEvent.click(screen.getByTestId("table.search"));

    expect(await screen.findByText(/matched/)).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith("search_tables", { query: "matched" });
    expect(screen.getByRole("tab", { name: "Search Results", selected: true })).toBeInTheDocument();
  });

  it("calls table.clear_search and table.refresh_repository as distinct commands", async () => {
    invokeMock.mockResolvedValueOnce([]); // clear_table_search
    const onTablesChanged = vi.fn();

    render(<TableNavigator tables={[]} selectedTableId={null} onSelect={() => {}} onTablesChanged={onTablesChanged} />);

    fireEvent.click(screen.getByTestId("table.clear_search"));
    expect(invokeMock).toHaveBeenCalledWith("clear_table_search", {});
    await waitFor(() => expect(onTablesChanged).toHaveBeenCalledTimes(1));

    invokeMock.mockResolvedValueOnce([]); // refresh_table_repository
    fireEvent.click(screen.getByTestId("table.refresh_repository"));
    expect(invokeMock).toHaveBeenCalledWith("refresh_table_repository", {});
    await waitFor(() => expect(onTablesChanged).toHaveBeenCalledTimes(2));
  });

  it("Stage 5 item 4: shows the spec's minimum columns, including a human date, never a raw epoch number", () => {
    const table = makeTable({
      id: "a",
      descriptive_metadata: { table_name: "orders", data_dictionary_id: null },
      source_provenance: { source_label: "orders.csv", source_type: "Csv" },
      table_data_ref: { content_ref: "ref", data_fingerprint: "fp", row_count: 42 },
      created_at: 1_700_000_000_000,
    });

    render(<TableNavigator tables={[table]} selectedTableId={null} onSelect={() => {}} onTablesChanged={() => {}} />);

    expect(screen.getByText("Available")).toBeInTheDocument();
    expect(screen.getByText("Csv")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
    expect(screen.queryByText("1700000000000")).not.toBeInTheDocument();
  });

  // QA Round 1, F3: the selected Table row must be visibly marked, not
  // just carry `aria-current` on a button buried inside one of its
  // cells with nothing styling it.
  it("marks the selected Table's row with aria-current, and only that row", () => {
    const tables = [
      makeTable({ id: "a", descriptive_metadata: { table_name: "orders", data_dictionary_id: null } }),
      makeTable({ id: "b", descriptive_metadata: { table_name: "customers", data_dictionary_id: null } }),
    ];
    render(<TableNavigator tables={tables} selectedTableId="b" onSelect={() => {}} onTablesChanged={() => {}} />);

    const rows = screen.getByRole("table").querySelectorAll("tbody tr");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute("aria-current", "false");
    expect(rows[1]).toHaveAttribute("aria-current", "true");
  });
});
