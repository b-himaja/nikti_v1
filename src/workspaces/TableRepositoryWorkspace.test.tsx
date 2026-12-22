import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeAllowedActions, makeTable } from "../test/fixtures";
import { ToastProvider } from "../components/ui";
import { TableRepositoryWorkspace } from "./TableRepositoryWorkspace";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

function mockInvoke(responses: Record<string, unknown>) {
  invokeMock.mockImplementation((command: string) => {
    if (command in responses) return Promise.resolve(responses[command]);
    if (command === "list_projects") return Promise.resolve([]);
    return Promise.resolve(undefined);
  });
}

afterEach(() => {
  invokeMock.mockReset();
});

describe("TableRepositoryWorkspace", () => {
  // Stage 6 item 1: the twelve-greyed-out-button first-run screen is
  // replaced with a single, calm empty state plus the one primary
  // Import CSV action.
  it("shows a single empty state with one primary Import CSV action when no Table has ever been imported", async () => {
    mockInvoke({ refresh_table_repository: [] });
    render(
      <ToastProvider>
        <TableRepositoryWorkspace />
      </ToastProvider>,
    );

    expect(await screen.findByText("No Tables yet")).toBeInTheDocument();
    const importButton = await screen.findByTestId("table.import");
    expect(importButton.className).toContain("ui-button--primary");
    // None of the contextual, table-scoped actions render at all.
    expect(screen.queryByTestId("table.archive")).not.toBeInTheDocument();
    expect(screen.queryByTestId("table.copy_id")).not.toBeInTheDocument();
    // The unrelated "Open Analysis Ruleset Manager" navigation entry and
    // the Table Navigator's own browsing UI (search/views) don't add
    // clutter to a screen with nothing to search or browse yet.
    expect(screen.queryByText("Open Analysis Ruleset Manager")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Table Navigator")).not.toBeInTheDocument();
  });

  it("shows the normal Table Navigator and actions once at least one real Table exists", async () => {
    const table = makeTable();
    mockInvoke({ refresh_table_repository: [table] });
    render(
      <ToastProvider>
        <TableRepositoryWorkspace />
      </ToastProvider>,
    );

    expect(await screen.findByRole("navigation", { name: "Table Navigator" })).toBeInTheDocument();
    expect(screen.getByText("Open Analysis Ruleset Manager")).toBeInTheDocument();
    expect(screen.queryByText("No Tables yet")).not.toBeInTheDocument();
  });

  // QA Round 1, F5: Event Log/Reports moved directly under the Table
  // Navigator, in the same narrow column, instead of full-width below
  // the whole row (where it left a large dead area beside it and
  // pushed Event Log/Reports out of view without scrolling).
  it("places Event Log and Reports in the same column as the Table Navigator, directly beneath it", async () => {
    const table = makeTable({ id: "t1" });
    mockInvoke({ refresh_table_repository: [table], table_allowed_actions: makeAllowedActions(), open_table_event_log: { entries: [] } });
    render(
      <ToastProvider>
        <TableRepositoryWorkspace />
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: table.descriptive_metadata.table_name }));
    const navigator = await screen.findByRole("navigation", { name: "Table Navigator" });
    const eventLogReports = await screen.findByLabelText("Event Log and Reports");

    const column = navigator.closest(".table-navigator-column");
    expect(column).not.toBeNull();
    expect(column).toContainElement(eventLogReports);
  });

  // QA Round 1, F4: table.open_readonly now opens a real, visible,
  // distinctly-triggered view — not just a Toast coincidentally
  // identical to the already-shown selection panels.
  it("table.open_readonly opens a real read-only view of the Table, cleared again when a different Table is selected", async () => {
    const tableA = makeTable({ id: "t1", descriptive_metadata: { table_name: "orders", data_dictionary_id: null } });
    const tableB = makeTable({ id: "t2", descriptive_metadata: { table_name: "customers", data_dictionary_id: null } });
    mockInvoke({
      refresh_table_repository: [tableA, tableB],
      table_allowed_actions: makeAllowedActions({ open_readonly: true }),
      open_table_readonly: tableA,
      open_table_information: tableA,
      open_table_dictionary: "NoDictionaryReferenced",
    });
    render(
      <ToastProvider>
        <TableRepositoryWorkspace />
      </ToastProvider>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "orders" }));
    expect(screen.queryByLabelText("Table (Read-Only)")).not.toBeInTheDocument();

    fireEvent.click(await screen.findByTestId("table.open_readonly"));
    expect(await screen.findByLabelText("Table (Read-Only)")).toBeInTheDocument();

    // CLAUDE.md ground rule 3: viewing must never write. Every command
    // actually invoked while opening this view is one of the real,
    // read-only ones already mocked above — none of them a log-
    // appending command (ReadOnlyTableView itself makes no invoke()
    // call at all; it only ever renders the Table object it's handed).
    const calledCommands = new Set(invokeMock.mock.calls.map(([command]) => command));
    for (const command of calledCommands) {
      expect([
        "refresh_table_repository",
        "table_allowed_actions",
        "open_table_readonly",
        "open_table_information",
        "open_table_dictionary",
        "open_table_event_log",
        "open_table_reports",
        "list_projects",
      ]).toContain(command);
    }

    fireEvent.click(await screen.findByRole("button", { name: "customers" }));
    expect(screen.queryByLabelText("Table (Read-Only)")).not.toBeInTheDocument();
  });
});
