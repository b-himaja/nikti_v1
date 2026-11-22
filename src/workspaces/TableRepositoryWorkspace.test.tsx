import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeTable } from "../test/fixtures";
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
});
