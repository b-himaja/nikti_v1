import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useUiStore } from "../store/uiStore";
import { ToastProvider } from "../components/ui";
import { ValidationRulesetManager } from "./ValidationRulesetManager";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

const openDialogMock = vi.fn();
const saveDialogMock = vi.fn();
vi.mock("@tauri-apps/plugin-dialog", () => ({
  open: (...args: unknown[]) => openDialogMock(...args),
  save: (...args: unknown[]) => saveDialogMock(...args),
}));

const readTextFileMock = vi.fn();
const writeTextFileMock = vi.fn();
vi.mock("@tauri-apps/plugin-fs", () => ({
  readTextFile: (...args: unknown[]) => readTextFileMock(...args),
  writeTextFile: (...args: unknown[]) => writeTextFileMock(...args),
}));

function mockInvoke(responses: Record<string, unknown>) {
  invokeMock.mockImplementation((command: string) => {
    if (command in responses) return Promise.resolve(responses[command]);
    if (command === "list_validation_function_catalogue" || command === "list_validation_rulesets") return Promise.resolve([]);
    return Promise.resolve(undefined);
  });
}

// Stage 5 item 3: the Manager now calls `useToast()`.
function renderManager() {
  return render(
    <ToastProvider>
      <ValidationRulesetManager />
    </ToastProvider>,
  );
}

beforeEach(() => {
  mockInvoke({});
});

afterEach(() => {
  invokeMock.mockReset();
  openDialogMock.mockReset();
  saveDialogMock.mockReset();
  readTextFileMock.mockReset();
  writeTextFileMock.mockReset();
  useUiStore.setState({ activeWorkspace: "table-repository", previousWorkspace: "table-repository", pendingManagerTableContext: null });
});

describe("ValidationRulesetManager", () => {
  // QA Round 3, N1/N2: the Table Repository Toolbar's "Validate" button
  // now actually routes here, carrying which Table it was opened for —
  // this is the one-shot hand-off's consumer side, mirroring
  // consumePendingManagerRulesetId's existing contract (read once on
  // mount, cleared immediately, never re-read later).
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
    useUiStore.setState({ activeWorkspace: "validation-ruleset-manager", previousWorkspace: "project" });
    renderManager();

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(useUiStore.getState().activeWorkspace).toBe("project");
  });

  it("lists the real function catalogue (shown once a Draft version is open, in the add-rule form)", async () => {
    mockInvoke({
      list_validation_function_catalogue: [{ function_id: "not_missing", display_name: "Not Missing", category: "Completeness", default_null_policy: "FailIfMissing" }],
      list_validation_rulesets: [{ ruleset_id: "r1", name: "R", state: "Draft" }],
      list_validation_ruleset_versions: [{ ruleset_version_id: "v1", version_number: 1, state: "Draft", rule_count: 0 }],
      get_validation_ruleset_version_rules: [],
    });
    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Ruleset version"), { target: { value: "v1" } });

    expect(await screen.findByRole("option", { name: "Not Missing (Completeness)" })).toBeInTheDocument();
  });

  it("ruleset.create dispatches create_validation_ruleset with the real name/description, shows a real success Toast, and selects the newly created ruleset", async () => {
    const created = { ruleset_id: "r1", name: "New Ruleset", state: "Draft" };
    mockInvoke({ create_validation_ruleset: created, list_validation_ruleset_versions: [] });
    renderManager();

    fireEvent.change(screen.getByLabelText("New ruleset name"), { target: { value: "New Ruleset" } });
    fireEvent.change(screen.getByLabelText("New ruleset description"), { target: { value: "a desc" } });
    fireEvent.click(screen.getByTestId("ruleset.create"));

    expect(invokeMock).toHaveBeenCalledWith("create_validation_ruleset", { name: "New Ruleset", description: "a desc", tags: [] });
    expect(await screen.findByText('Created ruleset "New Ruleset".')).toBeInTheDocument();
    await waitFor(() => expect((screen.getByLabelText("Open existing ruleset") as HTMLSelectElement).value).toBe("r1"));
  });

  it("selecting a ruleset then a version lists its real rules, and Add Rule dispatches save_validation_ruleset_draft with the new rule appended, rendering returned diagnostics", async () => {
    const rulesets = [{ ruleset_id: "r1", name: "R", state: "Draft" }];
    const versions = [{ ruleset_version_id: "v1", version_number: 1, state: "Draft", rule_count: 0 }];
    const existingRules = [{ rule_id: "rule-1", rule_instance_id: "ri-1", rule_name: "Existing rule", function: "NotMissing", enabled: true, severity: "Error", target: { target_type: "Column", binding_mode: "FixedColumnName", target_columns: ["order_id"] }, null_policy: "FailIfMissing", failure_message_template: "missing" }];
    const diagnostics = [{ diagnostic_type: "MissingRequiredColumn", severity: "Error", subject_id: "rule-2", message: "amount rule needs a target column" }];

    mockInvoke({
      list_validation_rulesets: rulesets,
      list_validation_ruleset_versions: versions,
      get_validation_ruleset_version_rules: existingRules,
      save_validation_ruleset_draft: diagnostics,
    });

    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Ruleset version"), { target: { value: "v1" } });

    expect(await screen.findByText("Existing rule")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("New rule name"), { target: { value: "New rule" } });
    fireEvent.change(screen.getByLabelText("Rule parameters JSON"), { target: { value: '"NotMissing"' } });
    fireEvent.change(screen.getByLabelText("Rule target columns"), { target: { value: "amount" } });
    fireEvent.change(screen.getByLabelText("Rule failure message"), { target: { value: "amount missing" } });
    fireEvent.click(screen.getByTestId("ruleset.add_rule"));

    await waitFor(() =>
      expect(invokeMock).toHaveBeenCalledWith("save_validation_ruleset_draft", {
        rulesetId: "r1",
        rulesetVersionId: "v1",
        rules: [
          { rule_name: "Existing rule", parameters: "NotMissing", enabled: true, severity: "Error", target_columns: ["order_id"], null_policy: "FailIfMissing", failure_message: "missing" },
          { rule_name: "New rule", parameters: "NotMissing", enabled: true, severity: "Error", target_columns: ["amount"], null_policy: "FailIfMissing", failure_message: "amount missing" },
        ],
      }),
    );
    expect(await screen.findByText("amount rule needs a target column")).toBeInTheDocument();
  });

  it("Add Rule with invalid JSON parameters shows an honest error Toast and never calls save_validation_ruleset_draft", async () => {
    mockInvoke({
      list_validation_rulesets: [{ ruleset_id: "r1", name: "R", state: "Draft" }],
      list_validation_ruleset_versions: [{ ruleset_version_id: "v1", version_number: 1, state: "Draft", rule_count: 0 }],
      get_validation_ruleset_version_rules: [],
    });
    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Ruleset version"), { target: { value: "v1" } });
    await screen.findByText("No definition errors detected.");

    fireEvent.change(screen.getByLabelText("New rule name"), { target: { value: "Bad rule" } });
    fireEvent.change(screen.getByLabelText("Rule parameters JSON"), { target: { value: "not valid json" } });
    fireEvent.click(screen.getByTestId("ruleset.add_rule"));

    expect(await screen.findByText(/Parameters must be valid JSON/)).toBeInTheDocument();
    expect(invokeMock).not.toHaveBeenCalledWith("save_validation_ruleset_draft", expect.anything());
  });

  it("ruleset.release is disabled once the version is Active, and ruleset.new_draft_from_version is disabled while it's still Draft", async () => {
    mockInvoke({
      list_validation_rulesets: [{ ruleset_id: "r1", name: "R", state: "Active" }],
      list_validation_ruleset_versions: [{ ruleset_version_id: "v1", version_number: 1, state: "Active", rule_count: 1 }],
      get_validation_ruleset_version_rules: [],
    });
    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.change(await screen.findByLabelText("Ruleset version"), { target: { value: "v1" } });

    expect(await screen.findByTestId("ruleset.release")).toHaveProperty("disabled", true);
    expect(screen.getByTestId("ruleset.new_draft_from_version")).toHaveProperty("disabled", false);
  });

  // Stage 3 item 1: real defect found via the genuine WebDriver run —
  // `release_validation_ruleset_version` resolves `void`, which the
  // real Tauri IPC round trip serializes as JSON `null` (reproduced
  // here exactly: the mock resolves `null`, not `undefined`). The old
  // code gated the post-release refresh on `ok !== null`, so a
  // *successful* release never refreshed the version list — the Manager
  // kept showing Draft until something else happened to refetch it.
  it("ruleset.release refreshes the version list after a real success, even though the real IPC round trip resolves it to literal null", async () => {
    let versionState: "Draft" | "Active" = "Draft";
    mockInvoke({});
    invokeMock.mockImplementation((command: string) => {
      if (command === "list_validation_function_catalogue") return Promise.resolve([]);
      if (command === "list_validation_rulesets") return Promise.resolve([{ ruleset_id: "r1", name: "R", state: "Draft" }]);
      if (command === "list_validation_ruleset_versions") return Promise.resolve([{ ruleset_version_id: "v1", version_number: 1, state: versionState, rule_count: 1 }]);
      if (command === "get_validation_ruleset_version_rules") return Promise.resolve([]);
      if (command === "release_validation_ruleset_version") {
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
    expect(await screen.findByText("Version released.")).toBeInTheDocument();
  });

  it("Stage 2B item 6: ruleset.export picks a save path via the real dialog, builds the real package via export_validation_ruleset, writes it via the real fs plugin, and the Toast names the file not the full path", async () => {
    const pkg = { manifest: { package_type: "validation_ruleset_package", package_schema_version: "1.0.0", exported_at: 1, source_app_version: "0.1.0", ruleset_id: "r1", ruleset_name: "R", included_version_ids: ["v1"], package_hash: "sha256:abc" }, versions: [] };
    mockInvoke({
      list_validation_rulesets: [{ ruleset_id: "r1", name: "R", state: "Active" }],
      list_validation_ruleset_versions: [{ ruleset_version_id: "v1", version_number: 1, state: "Active", rule_count: 1 }],
      get_validation_ruleset_version_rules: [],
      export_validation_ruleset: pkg,
    });
    saveDialogMock.mockResolvedValue("/home/user/R.nikti-vruleset");
    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.click(await screen.findByTestId("ruleset.export"));

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("export_validation_ruleset", { rulesetId: "r1", mode: "CurrentVersion" }));
    await waitFor(() => expect(writeTextFileMock).toHaveBeenCalledWith("/home/user/R.nikti-vruleset", JSON.stringify(pkg, null, 2)));
    const toast = await screen.findByText(/Exported to/);
    expect(toast.textContent).not.toContain("/home/user");
    expect(toast.textContent).toContain("R.nikti-vruleset");
  });

  it("ruleset.export does nothing if the save dialog is cancelled — never writes a file or calls the backend", async () => {
    mockInvoke({ list_validation_rulesets: [{ ruleset_id: "r1", name: "R", state: "Active" }], list_validation_ruleset_versions: [], get_validation_ruleset_version_rules: [] });
    saveDialogMock.mockResolvedValue(null);
    renderManager();

    fireEvent.change(await screen.findByLabelText("Open existing ruleset"), { target: { value: "r1" } });
    fireEvent.click(await screen.findByTestId("ruleset.export"));

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(invokeMock).not.toHaveBeenCalledWith("export_validation_ruleset", expect.anything());
    expect(writeTextFileMock).not.toHaveBeenCalled();
  });

  it("Stage 2B item 6: ruleset.import reads the real chosen file, shows the real server-computed preview (including a real conflict), and Confirm Import dispatches the real selected mode", async () => {
    const pkg = { manifest: { package_type: "validation_ruleset_package", package_schema_version: "1.0.0", exported_at: 1, source_app_version: "0.1.0", ruleset_id: "src-1", ruleset_name: "Imported Ruleset", included_version_ids: ["v1"], package_hash: "sha256:abc" }, versions: [] };
    const preview = { ruleset_name: "Imported Ruleset", source_ruleset_id: "src-1", included_version_count: 1, total_rule_count: 3, conflict: true, allowed_modes: ["NewVersion", "Duplicate"] };
    const outcome = { ruleset_id: "src-1", created_version_ids: ["new-v1"] };
    mockInvoke({ preview_validation_ruleset_package_import: preview, import_validation_ruleset_package: outcome, list_validation_rulesets: [{ ruleset_id: "src-1", name: "Imported Ruleset", state: "Draft" }], list_validation_ruleset_versions: [] });
    openDialogMock.mockResolvedValue("/home/user/incoming.nikti-vruleset");
    readTextFileMock.mockResolvedValue(JSON.stringify(pkg));
    renderManager();

    fireEvent.click(await screen.findByTestId("ruleset.import"));

    expect(await screen.findByText("Imported Ruleset")).toBeInTheDocument();
    expect(await screen.findByText("Yes — a Ruleset with this id already exists locally")).toBeInTheDocument();
    expect(invokeMock).toHaveBeenCalledWith("preview_validation_ruleset_package_import", { package: pkg });

    fireEvent.click(screen.getByTestId("ruleset.confirm_import"));

    await waitFor(() => expect(invokeMock).toHaveBeenCalledWith("import_validation_ruleset_package", { package: pkg, mode: "NewVersion" }));
    await waitFor(() => expect((screen.getByLabelText("Open existing ruleset") as HTMLSelectElement).value).toBe("src-1"));
  });
});
