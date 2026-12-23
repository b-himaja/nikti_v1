import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useUiStore } from "../store/uiStore";
import { ToastProvider } from "../components/ui";
import { AnalysisRulesetManager } from "./AnalysisRulesetManager";

// Stage 5 item 3: the Manager now calls `useToast()`.
function renderManager() {
  return render(
    <ToastProvider>
      <AnalysisRulesetManager />
    </ToastProvider>,
  );
}

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

function mockInvoke(responses: Record<string, unknown>) {
  invokeMock.mockImplementation((command: string) => {
    if (command in responses) return Promise.resolve(responses[command]);
    if (command === "list_analysis_procedure_catalogue" || command === "list_analysis_rulesets") return Promise.resolve([]);
    return Promise.resolve(undefined);
  });
}

beforeEach(() => {
  mockInvoke({});
});

afterEach(() => {
  invokeMock.mockReset();
  useUiStore.setState({ activeWorkspace: "table-repository", previousWorkspace: "table-repository", pendingManagerTableContext: null });
});

describe("AnalysisRulesetManager", () => {
  // QA Round 3, N1/N2: the Table Repository Toolbar's "Analyze" button
  // now actually routes here, carrying which Table it was opened for.
  it("shows which Table it was opened for when routed in with table context, consumed once, and the no-context message otherwise", () => {
    useUiStore.setState({ pendingManagerTableContext: { tableId: "t1", tableName: "orders_messy" } });
    renderManager();

    expect(screen.getByText('Opened for Table "orders_messy".')).toBeInTheDocument();
    expect(useUiStore.getState().pendingManagerTableContext).toBeNull();
  });

  it("shows no target context selected when opened with no pending Table context", () => {
    renderManager();
    expect(screen.getByText("No target context selected.")).toBeInTheDocument();
  });

  it("Back dispatches the real navigateBack action, returning to whichever screen opened it", () => {
    useUiStore.setState({ activeWorkspace: "analysis-ruleset-manager", previousWorkspace: "table-repository" });
    renderManager();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(useUiStore.getState().activeWorkspace).toBe("table-repository");
  });

  it("lists the real procedure catalogue (shown once a Draft version is open, in the add-procedure form)", async () => {
    mockInvoke({
      list_analysis_procedure_catalogue: [{ procedure_type: "AP-003", display_name: "Column Property Explorer" }],
      list_analysis_rulesets: [{ ruleset_id: "r1", name: "R", state: "Draft" }],
      list_analysis_ruleset_versions: [{ ruleset_version_id: "v1", version_number: 1, state: "Draft", procedure_count: 1 }],
      get_analysis_ruleset_version_procedures: [],
    });
    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Ruleset version"), { target: { value: "v1" } });

    expect(await screen.findByRole("option", { name: "Column Property Explorer (AP-003)" })).toBeInTheDocument();
  });

  it("ruleset.create dispatches create_analysis_ruleset with the real name/description and selects the newly created ruleset", async () => {
    const created = { ruleset_id: "r1", name: "New Ruleset", state: "Draft" };
    mockInvoke({ create_analysis_ruleset: created, list_analysis_ruleset_versions: [] });
    renderManager();

    fireEvent.change(screen.getByLabelText("New ruleset name"), { target: { value: "New Ruleset" } });
    fireEvent.change(screen.getByLabelText("New ruleset description"), { target: { value: "a desc" } });
    fireEvent.click(screen.getByTestId("ruleset.create"));

    expect(invokeMock).toHaveBeenCalledWith("create_analysis_ruleset", { name: "New Ruleset", description: "a desc", tags: [] });
    await waitFor(() => expect((screen.getByLabelText("Open existing ruleset") as HTMLSelectElement).value).toBe("r1"));
  });

  it("selecting a ruleset then a version lists its real procedures, and ruleset.add_procedure dispatches save_analysis_ruleset_draft with the new procedure appended, rendering returned diagnostics", async () => {
    const rulesets = [{ ruleset_id: "r1", name: "R", state: "Draft" }];
    const versions = [{ ruleset_version_id: "v1", version_number: 1, state: "Draft", procedure_count: 1 }];
    const existingProcedures = [
      {
        procedure_id: "p1",
        procedure_name: "Existing Procedure",
        params: "ScopeAndVariableRoleSetup",
        enabled: true,
        display_order: 0,
        target: { target_type: "TableScope", binding_mode: "FixedColumnName", target_columns: [], target_roles: [], target_expression: null },
        output_options: { detail_level: "Standard", include_visual_outputs: true, include_detail_refs: false },
        dependency_refs: [],
        description: "",
        tags: [],
      },
    ];
    const diagnostics = [{ diagnostic_type: "InvalidParameter", severity: "Error", subject_id: "p2", message: "amount procedure needs a valid column" }];

    mockInvoke({
      list_analysis_rulesets: rulesets,
      list_analysis_ruleset_versions: versions,
      get_analysis_ruleset_version_procedures: existingProcedures,
      save_analysis_ruleset_draft: diagnostics,
    });

    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Ruleset version"), { target: { value: "v1" } });

    expect(await screen.findByText("Existing Procedure")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("New procedure name"), { target: { value: "New Procedure" } });
    fireEvent.change(screen.getByLabelText("Procedure parameters JSON"), { target: { value: '{"ColumnPropertyExplorer":{"columns":["amount"]}}' } });
    fireEvent.change(screen.getByLabelText("Procedure target columns"), { target: { value: "amount" } });
    fireEvent.click(screen.getByTestId("ruleset.add_procedure"));

    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("save_analysis_ruleset_draft", {
        rulesetId: "r1",
        rulesetVersionId: "v1",
        procedures: [
          { procedure_name: "Existing Procedure", parameters: "ScopeAndVariableRoleSetup", enabled: true, target_columns: [], description: "" },
          { procedure_name: "New Procedure", parameters: { ColumnPropertyExplorer: { columns: ["amount"] } }, enabled: true, target_columns: ["amount"], description: "" },
        ],
      }),
    );
    expect(await screen.findByText("amount procedure needs a valid column")).toBeInTheDocument();
  });

  it("ruleset.add_procedure with invalid JSON parameters shows an honest error and never calls save_analysis_ruleset_draft", async () => {
    mockInvoke({
      list_analysis_rulesets: [{ ruleset_id: "r1", name: "R", state: "Draft" }],
      list_analysis_ruleset_versions: [{ ruleset_version_id: "v1", version_number: 1, state: "Draft", procedure_count: 1 }],
      get_analysis_ruleset_version_procedures: [],
    });
    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Ruleset version"), { target: { value: "v1" } });
    await screen.findByText("No definition errors detected.");

    fireEvent.change(screen.getByLabelText("New procedure name"), { target: { value: "Bad procedure" } });
    fireEvent.change(screen.getByLabelText("Procedure parameters JSON"), { target: { value: "not valid json" } });
    fireEvent.click(screen.getByTestId("ruleset.add_procedure"));

    expect(await screen.findByText(/Parameters must be valid JSON/)).toBeInTheDocument();
    expect(invokeMock).not.toHaveBeenCalledWith("save_analysis_ruleset_draft", expect.anything());
  });

  it("ruleset.release is disabled once the version is Active, and ruleset.new_draft_from_version is disabled while it's still Draft", async () => {
    mockInvoke({
      list_analysis_rulesets: [{ ruleset_id: "r1", name: "R", state: "Active" }],
      list_analysis_ruleset_versions: [{ ruleset_version_id: "v1", version_number: 1, state: "Active", procedure_count: 1 }],
      get_analysis_ruleset_version_procedures: [],
    });
    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Ruleset version"), { target: { value: "v1" } });

    expect(await screen.findByTestId("ruleset.release")).toHaveProperty("disabled", true);
    expect(screen.getByTestId("ruleset.new_draft_from_version")).toHaveProperty("disabled", false);
  });

  // Stage 3 item 1: same real defect as ValidationRulesetManager.test.tsx's
  // identical test — `release_analysis_ruleset_version` resolves `void`,
  // which real Tauri IPC serializes as literal JSON `null`, and the old
  // `if (ok !== null)` guard silently skipped the post-release refresh
  // on every success, not just on error.
  it("ruleset.release refreshes the version list after a real success, even though the real IPC round trip resolves it to literal null", async () => {
    let versionState: "Draft" | "Active" = "Draft";
    invokeMock.mockImplementation((command: string) => {
      if (command === "list_analysis_procedure_catalogue") return Promise.resolve([]);
      if (command === "list_analysis_rulesets") return Promise.resolve([{ ruleset_id: "r1", name: "R", state: "Draft" }]);
      if (command === "list_analysis_ruleset_versions") return Promise.resolve([{ ruleset_version_id: "v1", version_number: 1, state: versionState, procedure_count: 1 }]);
      if (command === "get_analysis_ruleset_version_procedures") return Promise.resolve([]);
      if (command === "release_analysis_ruleset_version") {
        versionState = "Active";
        return Promise.resolve(null);
      }
      return Promise.resolve(undefined);
    });

    renderManager();
    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Ruleset version"), { target: { value: "v1" } });
    expect(await screen.findByTestId("ruleset.release")).toHaveProperty("disabled", false);

    fireEvent.click(screen.getByTestId("ruleset.release"));

    await waitFor(() => expect(screen.getByTestId("ruleset.release")).toHaveProperty("disabled", true));
  });

  it("AP-001's enable/delete controls are disabled even on a Draft version — the UI never invites a request the server would reject anyway", async () => {
    const procedures = [
      {
        procedure_id: "ap001",
        procedure_name: "Scope & Variable Role Setup",
        params: "ScopeAndVariableRoleSetup",
        enabled: true,
        display_order: 0,
        target: { target_type: "TableScope", binding_mode: "FixedColumnName", target_columns: [], target_roles: [], target_expression: null },
        output_options: { detail_level: "Standard", include_visual_outputs: true, include_detail_refs: false },
        dependency_refs: [],
        description: "",
        tags: [],
      },
    ];
    mockInvoke({
      list_analysis_rulesets: [{ ruleset_id: "r1", name: "R", state: "Draft" }],
      list_analysis_ruleset_versions: [{ ruleset_version_id: "v1", version_number: 1, state: "Draft", procedure_count: 1 }],
      get_analysis_ruleset_version_procedures: procedures,
    });
    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Ruleset version"), { target: { value: "v1" } });
    await screen.findByText("Scope & Variable Role Setup");

    expect(screen.getByRole("button", { name: "enabled" })).toHaveProperty("disabled", true);
    expect(screen.getByTestId("ruleset.delete_procedure")).toHaveProperty("disabled", true);
  });
});
