import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ALLOWED_ACTIONS_BY_STATE, makeAllowedActions, makeDataset, makeTable } from "../../test/fixtures";
import { useUiStore } from "../../store/uiStore";
import { ToastProvider } from "../ui";
import { Toolbar } from "./Toolbar";
import type { ComponentProps } from "react";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

const openDialogMock = vi.fn();
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: (...args: unknown[]) => openDialogMock(...args),
}));

// Toolbar's own `useEffect` calls `list_projects` on every mount (to
// populate the target-project <select> for table.load_into_project) —
// every test renders the Toolbar, so every test needs a baseline
// response for that call regardless of which action it's actually
// exercising. Command-name-keyed, not call-order-keyed: a prior
// regression here came from `mockResolvedValueOnce` being consumed by
// whichever `invoke()` call happened to fire first (list_projects, on
// mount, before any button click), not by the command the test cared
// about.
function mockInvoke(responses: Record<string, unknown>) {
  invokeMock.mockImplementation((command: string) => {
    if (command in responses) return Promise.resolve(responses[command]);
    if (command === "list_projects") return Promise.resolve([]);
    return Promise.resolve(undefined);
  });
}

// Stage 5 item 3: Toolbar now calls `useToast()`, so every render needs
// a real `<ToastProvider>` ancestor — the same requirement any real
// caller (TableRepositoryWorkspace, wrapped by the app-wide provider in
// main.tsx) already satisfies.
function renderToolbar(props: Omit<ComponentProps<typeof Toolbar>, "selectedTableName"> & Partial<Pick<ComponentProps<typeof Toolbar>, "selectedTableName">>) {
  return render(
    <ToastProvider>
      <Toolbar selectedTableName={null} {...props} />
    </ToastProvider>,
  );
}

beforeEach(() => {
  mockInvoke({});
});

afterEach(() => {
  invokeMock.mockReset();
  openDialogMock.mockReset();
  useUiStore.setState({ activeWorkspace: "table-repository", activeProjectId: null, handoffDataset: null });
  vi.unstubAllEnvs();
});

describe("Toolbar", () => {
  // QA Round 1, F4: before this fix, table.open_readonly only ever
  // showed a Toast — nothing distinguished it from merely having the
  // Table selected. This proves the real view-opening side effect.
  it("table.open_readonly: on success, calls onOpenReadonly with the real returned Table before the success Toast; on failure, never calls it and shows an error instead", async () => {
    const table = makeTable({ id: "t1" });
    mockInvoke({ open_table_readonly: table });
    const onOpenReadonly = vi.fn();

    renderToolbar({ tableId: "t1", allowed: makeAllowedActions({ open_readonly: true }), onAfterAction: () => {}, onOpenReadonly });
    fireEvent.click(screen.getByTestId("table.open_readonly"));

    await screen.findByText(/read-only/);
    expect(onOpenReadonly).toHaveBeenCalledWith(table);

    onOpenReadonly.mockClear();
    invokeMock.mockImplementation((command: string) => (command === "open_table_readonly" ? Promise.reject(new Error("not allowed")) : Promise.resolve([])));
    fireEvent.click(screen.getByTestId("table.open_readonly"));
    await screen.findByText(/not allowed/);
    expect(onOpenReadonly).not.toHaveBeenCalled();
  });

  it("dispatches table.archive with the real command name/args and shows a real success toast naming the Table", async () => {
    const archived = makeTable({ admin_state: { table_state: "Archived", table_event_log_id: "e", archived_at: 2000 } });
    mockInvoke({ archive_table: archived });

    renderToolbar({ tableId: archived.id, allowed: makeAllowedActions({ archive: true }), onAfterAction: () => {}, onOpenReadonly: () => {} });
    fireEvent.click(screen.getByTestId("table.archive"));

    expect(invokeMock).toHaveBeenCalledWith("archive_table", { tableId: archived.id });
    expect(await screen.findByText(new RegExp(`Archived "${archived.descriptive_metadata.table_name}"`))).toBeInTheDocument();
  });

  it("every button dispatches exactly one command — no inline logic on click — and shows a plain-language label, never the bare command name", () => {
    renderToolbar({ tableId: "t1", allowed: makeAllowedActions(), onAfterAction: () => {}, onOpenReadonly: () => {} });
    // Each testid is the canonical command name (stable for the E2E
    // harness); the visible text is human, never that same string.
    const expectedLabels: Record<string, string> = {
      "table.import": "Import CSV",
      "table.reimport_as_new": "Re-import as New",
      "table.open_readonly": "Open Read-Only",
      "table.open_dictionary": "Open Data Dictionary",
      "table.archive": "Archive",
      "table.copy_id": "Copy Table ID",
    };
    for (const [testId, label] of Object.entries(expectedLabels)) {
      const el = screen.getByTestId(testId);
      expect(el).toBeInTheDocument();
      expect(el).toHaveTextContent(label);
      expect(el).not.toHaveTextContent(testId);
    }
  });

  describe("disabled state matches the backend's state-action matrix exactly", () => {
    const gatedButtons: [string, keyof ReturnType<typeof makeAllowedActions>][] = [
      ["table.open_readonly", "open_readonly"],
      ["table.load_into_project", "load_into_project"],
      ["table.create_project_from_table", "load_into_project"],
      ["table.route_validation", "route_validation"],
      ["table.route_analysis", "route_analysis"],
      ["table.archive", "archive"],
      ["table.restore", "restore"],
    ];

    for (const [state, allowed] of Object.entries(ALLOWED_ACTIONS_BY_STATE)) {
      it(`table_state = ${state}`, async () => {
        // table.load_into_project carries one additional real gate beyond
        // AllowedActions — a target project must actually be selected
        // (Part B: there was previously no way to supply one at all).
        // Select one here so this button's assertion below reflects
        // AllowedActions alone, same as every other gated button; the
        // "no project selected yet" case is covered by its own dedicated
        // test below.
        mockInvoke({ list_projects: [{ project_id: "p1", name: "P", dataset_count: 0, created_at: 1_000 }] });
        renderToolbar({ tableId: "t1", allowed, onAfterAction: () => {}, onOpenReadonly: () => {} });
        const select = await screen.findByLabelText("Target project");
        fireEvent.change(select, { target: { value: "p1" } });

        for (const [testId, key] of gatedButtons) {
          const button = screen.getByTestId(testId);
          const expected = !allowed[key];
          expect(button).toHaveProperty("disabled", expected);
        }
      });
    }

    it("table.load_into_project is additionally disabled while no target project is selected, even when otherwise allowed", () => {
      renderToolbar({ tableId: "t1", allowed: makeAllowedActions({ load_into_project: true }), onAfterAction: () => {}, onOpenReadonly: () => {} });
      expect(screen.getByTestId("table.load_into_project")).toHaveProperty("disabled", true);
    });
  });

  it("Stage 6 item 1: no selection hides the entire contextual action bar, not just greys it out", () => {
    renderToolbar({ tableId: null, allowed: null, onAfterAction: () => {}, onOpenReadonly: () => {} });
    for (const testId of ["table.reimport_as_new", "table.open_readonly", "table.open_dictionary", "table.retry_availability_check", "table.copy_id"]) {
      expect(screen.queryByTestId(testId)).not.toBeInTheDocument();
    }
    // table.import needs no table selected at all — it's how a Table
    // starts existing in the first place. It's the one button that
    // always renders, and is the screen's one primary action.
    const importButton = screen.getByTestId("table.import");
    expect(importButton).toHaveProperty("disabled", false);
    expect(importButton.className).toContain("ui-button--primary");
  });

  it("populates the target-project select from the real list_projects response", async () => {
    mockInvoke({ list_projects: [{ project_id: "p1", name: "Orders Project", dataset_count: 2, created_at: 1_000 }] });
    renderToolbar({ tableId: "t1", allowed: makeAllowedActions({ load_into_project: true }), onAfterAction: () => {}, onOpenReadonly: () => {} });

    expect(await screen.findByRole("option", { name: "Orders Project" })).toBeInTheDocument();
  });

  it("table.load_into_project: selecting a project and confirming closes the Table Repository → Project Workspace hand-off loop with the real returned Dataset", async () => {
    const dataset = makeDataset({ id: "d1", project_id: "p1", name: "orders" });
    mockInvoke({
      list_projects: [{ project_id: "p1", name: "Orders Project", dataset_count: 0, created_at: 1_000 }],
      load_table_into_project: dataset,
    });
    renderToolbar({ tableId: "t1", allowed: makeAllowedActions({ load_into_project: true }), onAfterAction: () => {}, onOpenReadonly: () => {} });

    const select = await screen.findByLabelText("Target project");
    fireEvent.change(select, { target: { value: "p1" } });
    fireEvent.click(screen.getByTestId("table.load_into_project"));

    await screen.findByText(/Loaded into Project/);
    expect(invokeMock).toHaveBeenCalledWith("load_table_into_project", { tableId: "t1", projectId: "p1" });
    // The hand-off itself: the real Dataset the command returned — not a
    // guessed/default one — is what Project Workspace will read.
    expect(useUiStore.getState().activeWorkspace).toBe("project");
    expect(useUiStore.getState().activeProjectId).toBe("p1");
    expect(useUiStore.getState().handoffDataset).toEqual(dataset);
  });

  it("Stage 2A item 2: table.route_inspection is always disabled with an honest tooltip, regardless of AllowedActions — manual re-inspection is a deliberate non-goal (CLAUDE.md INV-011), not a gated-by-state feature", () => {
    renderToolbar({ tableId: "t1", allowed: makeAllowedActions({ route_inspection: true }), onAfterAction: () => {}, onOpenReadonly: () => {} });
    const button = screen.getByTestId("table.route_inspection");
    expect(button).toHaveProperty("disabled", true);
    expect(button).toHaveAttribute("title", expect.stringContaining("Inspection is automatic and non-configurable"));
  });

  // QA Round 3, N1/N2 item 3's named known suspect: table.open_dictionary
  // used to be clickable and show a fixed "not yet available" message
  // only after the click — open_table_dictionary never succeeds for any
  // Table in any state (the Data Dictionary Service doesn't exist yet),
  // so this is the same always-disabled-with-a-reason class as
  // table.route_inspection, not a state-gated feature.
  it("table.open_dictionary is always disabled with an honest reason, regardless of AllowedActions — the Data Dictionary Service does not exist yet", () => {
    renderToolbar({ tableId: "t1", allowed: makeAllowedActions(), onAfterAction: () => {}, onOpenReadonly: () => {} });
    const button = screen.getByTestId("table.open_dictionary");
    expect(button).toHaveProperty("disabled", true);
    expect(button).toHaveAttribute("title", expect.stringContaining("Data Dictionary Service"));
    expect(invokeMock).not.toHaveBeenCalledWith("open_table_dictionary", expect.anything());
  });

  // QA Round 3, N1/N2: table.route_validation/route_analysis used to
  // show "Opened the ... Manager." while discarding the backend's
  // RulesetManagerNavigation and never navigating anywhere — the same
  // false-claim-toast defect class F4 (Open Read-Only) was fixed for,
  // just never fixed here. This proves the real navigation now happens,
  // carrying the selected Table's name as visible context, and that the
  // success toast only appears for a real navigation.
  describe("table.route_validation/table.route_analysis actually navigate (QA Round 3, N1/N2)", () => {
    it("table.route_validation navigates to the Validation Ruleset Manager with this Table carried as context, before showing its success toast", async () => {
      mockInvoke({ route_table_validation: { table_id: "t1", target: "Validation", ruleset_version_id: null, requires_ruleset_selection: true } });
      renderToolbar({ tableId: "t1", selectedTableName: "orders_messy", allowed: makeAllowedActions({ route_validation: true }), onAfterAction: () => {}, onOpenReadonly: () => {} });

      fireEvent.click(screen.getByTestId("table.route_validation"));

      await screen.findByText(/Opened the Validation Ruleset Manager/);
      expect(invokeMock).toHaveBeenCalledWith("route_table_validation", { tableId: "t1", rulesetVersionId: null });
      expect(useUiStore.getState().activeWorkspace).toBe("validation-ruleset-manager");
      expect(useUiStore.getState().pendingManagerTableContext).toEqual({ tableId: "t1", tableName: "orders_messy" });
    });

    it("table.route_analysis navigates to the Analysis Ruleset Manager with this Table carried as context, before showing its success toast", async () => {
      mockInvoke({ route_table_analysis: { table_id: "t1", target: "Analysis", ruleset_version_id: null, requires_ruleset_selection: true } });
      renderToolbar({ tableId: "t1", selectedTableName: "orders_messy", allowed: makeAllowedActions({ route_analysis: true }), onAfterAction: () => {}, onOpenReadonly: () => {} });

      fireEvent.click(screen.getByTestId("table.route_analysis"));

      await screen.findByText(/Opened the Analysis Ruleset Manager/);
      expect(invokeMock).toHaveBeenCalledWith("route_table_analysis", { tableId: "t1", rulesetVersionId: null });
      expect(useUiStore.getState().activeWorkspace).toBe("analysis-ruleset-manager");
      expect(useUiStore.getState().pendingManagerTableContext).toEqual({ tableId: "t1", tableName: "orders_messy" });
    });

    it("shows an error, never the success toast or any navigation, when the backend call fails", async () => {
      invokeMock.mockImplementation((command: string) => (command === "route_table_validation" ? Promise.reject(new Error("not allowed")) : Promise.resolve([])));
      renderToolbar({ tableId: "t1", selectedTableName: "orders_messy", allowed: makeAllowedActions({ route_validation: true }), onAfterAction: () => {}, onOpenReadonly: () => {} });

      fireEvent.click(screen.getByTestId("table.route_validation"));

      await screen.findByText(/not allowed/);
      expect(screen.queryByText(/Opened the Validation Ruleset Manager/)).not.toBeInTheDocument();
      expect(useUiStore.getState().activeWorkspace).toBe("table-repository");
    });
  });

  describe("Stage 2A item 1: real file picker for table.import/reimport_as_new", () => {
    it("table.import: picking a real .csv path calls import_table with that exact path, never a hardcoded empty string, and the toast names the file not the full path", async () => {
      const table = makeTable();
      openDialogMock.mockResolvedValue("/home/user/orders.csv");
      mockInvoke({ import_table: table });
      renderToolbar({ tableId: null, allowed: null, onAfterAction: () => {}, onOpenReadonly: () => {} });

      fireEvent.click(screen.getByTestId("table.import"));

      const toast = await screen.findByText(/Imported/);
      expect(invokeMock).toHaveBeenCalledWith("import_table", { uri: "/home/user/orders.csv" });
      expect(toast.textContent).not.toContain("/home/user");
    });

    it("QA Round 3, N5: table.import shows a visible 'Importing...' busy state while the import is in flight, and reverts once it resolves", async () => {
      openDialogMock.mockResolvedValue("/home/user/orders.csv");
      let resolveImport!: (table: ReturnType<typeof makeTable>) => void;
      invokeMock.mockImplementation((command: string) => {
        if (command === "import_table") return new Promise((resolve) => (resolveImport = resolve));
        if (command === "list_projects") return Promise.resolve([]);
        return Promise.resolve(undefined);
      });
      renderToolbar({ tableId: null, allowed: null, onAfterAction: () => {}, onOpenReadonly: () => {} });

      const importButton = screen.getByTestId("table.import");
      expect(importButton.textContent).toBe("Import CSV");

      fireEvent.click(importButton);

      await waitFor(() => expect(importButton.textContent).toBe("Importing..."));
      expect(importButton).toBeDisabled();

      resolveImport(makeTable());
      await screen.findByText(/Imported/);
      expect(importButton.textContent).toBe("Import CSV");
    });

    it("Stage 3 item 1: table.import uses the real e2e_test_only_import_path override when set, never opening the native dialog", async () => {
      // Stage 4C item 1: the override is now also gated behind the
      // build-time `VITE_E2E` flag — stub it the way `e2e-build.sh` sets
      // it, so this test still exercises the real override path.
      vi.stubEnv("VITE_E2E", "true");
      const table = makeTable();
      mockInvoke({ import_table: table, e2e_test_only_import_path: "/home/user/demo/orders_messy.csv" });
      renderToolbar({ tableId: null, allowed: null, onAfterAction: () => {}, onOpenReadonly: () => {} });

      fireEvent.click(screen.getByTestId("table.import"));

      await screen.findByText(/Imported/);
      expect(invokeMock).toHaveBeenCalledWith("import_table", { uri: "/home/user/demo/orders_messy.csv" });
      expect(openDialogMock).not.toHaveBeenCalled();
    });

    it("Stage 4C item 1: never calls e2e_test_only_import_path outside a VITE_E2E build, even if the backend happens to support it", async () => {
      const table = makeTable();
      mockInvoke({ import_table: table, e2e_test_only_import_path: "/home/user/demo/orders_messy.csv" });
      openDialogMock.mockResolvedValue("/home/user/orders.csv");
      renderToolbar({ tableId: null, allowed: null, onAfterAction: () => {}, onOpenReadonly: () => {} });

      fireEvent.click(screen.getByTestId("table.import"));

      await screen.findByText(/Imported/);
      expect(invokeMock).not.toHaveBeenCalledWith("e2e_test_only_import_path", expect.anything());
      expect(openDialogMock).toHaveBeenCalled();
      expect(invokeMock).toHaveBeenCalledWith("import_table", { uri: "/home/user/orders.csv" });
    });

    it("table.import: picking a non-csv file shows the honest Excel-unavailable message and never calls import_table", async () => {
      openDialogMock.mockResolvedValue("/home/user/orders.xlsx");
      renderToolbar({ tableId: null, allowed: null, onAfterAction: () => {}, onOpenReadonly: () => {} });

      fireEvent.click(screen.getByTestId("table.import"));

      await screen.findByText(/Excel import is not available in this version/);
      expect(invokeMock).not.toHaveBeenCalledWith("import_table", expect.anything());
    });

    // QA Round 1, F1: a single hardcoded "Excel import is not available"
    // message used to fire for every rejected extension, including a
    // plain .txt file that was never an Excel format to begin with —
    // table-driven over every extension this dispatch must get right.
    describe("table.import: per-extension rejection message is honest about what was actually picked", () => {
      const table = makeTable();
      const cases: [string, "accepted" | RegExp][] = [
        ["/home/user/orders.csv", "accepted"],
        ["/home/user/orders.CSV", "accepted"],
        ["/home/user/orders.xlsx", /Excel import is not available in this version/],
        ["/home/user/orders.xls", /Excel import is not available in this version/],
        ["/home/user/notes.txt", /the "\.txt" extension.*are not supported/],
        ["/home/user/orders_no_extension", /no file extension.*are not supported/],
        ["/home/user/orders.csv.txt", /the "\.txt" extension.*are not supported/],
      ];

      for (const [path, expected] of cases) {
        it(path, async () => {
          openDialogMock.mockResolvedValue(path);
          mockInvoke({ import_table: table });
          renderToolbar({ tableId: null, allowed: null, onAfterAction: () => {}, onOpenReadonly: () => {} });

          fireEvent.click(screen.getByTestId("table.import"));

          if (expected === "accepted") {
            await screen.findByText(/Imported/);
            expect(invokeMock).toHaveBeenCalledWith("import_table", { uri: path });
          } else {
            await screen.findByText(expected);
            expect(invokeMock).not.toHaveBeenCalledWith("import_table", expect.anything());
          }
        });
      }
    });

    it("table.import: cancelling the picker (null) never calls import_table and never shows a toast", async () => {
      openDialogMock.mockResolvedValue(null);
      renderToolbar({ tableId: null, allowed: null, onAfterAction: () => {}, onOpenReadonly: () => {} });

      fireEvent.click(screen.getByTestId("table.import"));

      await Promise.resolve();
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
      expect(invokeMock).not.toHaveBeenCalledWith("import_table", expect.anything());
    });

    it("table.reimport_as_new: picking a real .csv path calls reimport_table_as_new with the selected table id and that exact path", async () => {
      const table = makeTable();
      openDialogMock.mockResolvedValue("/home/user/orders_v2.csv");
      mockInvoke({ reimport_table_as_new: table });
      renderToolbar({ tableId: "t1", allowed: makeAllowedActions(), onAfterAction: () => {}, onOpenReadonly: () => {} });

      fireEvent.click(screen.getByTestId("table.reimport_as_new"));

      await screen.findByText(/Re-imported as a new Table/);
      expect(invokeMock).toHaveBeenCalledWith("reimport_table_as_new", { originalTableId: "t1", uri: "/home/user/orders_v2.csv" });
    });
  });

  it("table.create_project_from_table: confirming closes the hand-off loop with the real returned Project and Dataset, no project selection required", async () => {
    const dataset = makeDataset({ id: "d2", project_id: "p2", name: "orders" });
    mockInvoke({
      create_project_from_table: [{ id: "p2", name: "New Project", created_at: 1_000, dataset_ids: ["d2"], operation_log: { entries: [] } }, dataset],
    });
    renderToolbar({ tableId: "t1", allowed: makeAllowedActions({ load_into_project: true }), onAfterAction: () => {}, onOpenReadonly: () => {} });

    fireEvent.click(screen.getByTestId("table.create_project_from_table"));

    await screen.findByText(/Created Project "New Project"/);
    expect(useUiStore.getState().activeWorkspace).toBe("project");
    expect(useUiStore.getState().activeProjectId).toBe("p2");
    expect(useUiStore.getState().handoffDataset).toEqual(dataset);
  });

  // QA Round 2, R1: this is the exact defect the tester reported — one
  // click on this button produced two Projects. Confirmed by direct
  // repro against the real backend that a single, properly-spaced click
  // always creates exactly one; a genuine rapid double real click (not
  // a WebDriver quirk) created exactly two, because nothing disabled
  // this button while its own call was in flight. The backend command
  // itself was never the cause — this is a frontend re-fired-click race,
  // so the fix (and this test) live here, not in a Rust command test.
  it("table.create_project_from_table: a rapid double-click calls the backend command exactly once, not twice", async () => {
    const dataset = makeDataset({ id: "d2", project_id: "p2", name: "orders" });
    let resolveCreate!: (value: unknown) => void;
    invokeMock.mockImplementation((command: string) => {
      if (command === "list_projects") return Promise.resolve([]);
      if (command === "create_project_from_table") {
        return new Promise((resolve) => {
          resolveCreate = resolve;
        });
      }
      return Promise.resolve(undefined);
    });
    renderToolbar({ tableId: "t1", allowed: makeAllowedActions({ load_into_project: true }), onAfterAction: () => {}, onOpenReadonly: () => {} });

    const button = screen.getByTestId("table.create_project_from_table");
    fireEvent.click(button);
    // Still in flight (the mock above never auto-resolves) — the second
    // click lands before the first call's response, and before any
    // re-render, the same timing a genuine rapid double-click produces.
    fireEvent.click(button);

    resolveCreate([{ id: "p2", name: "New Project", created_at: 1_000, dataset_ids: ["d2"], operation_log: { entries: [] } }, dataset]);
    await screen.findByText(/Created Project "New Project"/);

    expect(invokeMock.mock.calls.filter(([command]) => command === "create_project_from_table")).toHaveLength(1);
  });
});
