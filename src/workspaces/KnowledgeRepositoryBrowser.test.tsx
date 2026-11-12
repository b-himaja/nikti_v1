import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useUiStore } from "../store/uiStore";
import { KnowledgeRepositoryBrowser } from "./KnowledgeRepositoryBrowser";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

function mockInvoke(responses: Record<string, unknown>) {
  invokeMock.mockImplementation((command: string) => {
    if (command in responses) return Promise.resolve(responses[command]);
    return Promise.resolve([]);
  });
}

beforeEach(() => {
  mockInvoke({});
});

afterEach(() => {
  invokeMock.mockReset();
  useUiStore.setState({ activeWorkspace: "table-repository", previousWorkspace: "table-repository", pendingManagerRulesetId: null, pendingRunRuleset: null });
});

describe("KnowledgeRepositoryBrowser", () => {
  it("Stage 5 item 9: shows an honest empty-state message, not a silently blank list, when there is nothing to show", async () => {
    render(<KnowledgeRepositoryBrowser />);
    expect(await screen.findByText("No Validation Rulesets found.")).toBeInTheDocument();
  });

  it("Back dispatches the real navigateBack action, returning to whichever screen opened it", () => {
    useUiStore.setState({ activeWorkspace: "knowledge-repository-browser", previousWorkspace: "project" });
    render(<KnowledgeRepositoryBrowser />);

    fireEvent.click(screen.getByRole("button", { name: "Back" }));

    expect(useUiStore.getState().activeWorkspace).toBe("project");
  });

  it("lists real Validation rulesets, Analysis rulesets and Recipes from their real list commands, never fabricated rows", async () => {
    mockInvoke({
      list_validation_rulesets: [{ ruleset_id: "v1", name: "Orders Quality Ruleset", state: "Active" }],
      list_analysis_rulesets: [{ ruleset_id: "a1", name: "Orders Distribution Ruleset", state: "Active" }],
      list_recipes: [{ recipe_id: "r1", name: "Drop amount", state: "Draft", source_project_recipe_snapshot_id: "snap-1" }],
    });
    render(<KnowledgeRepositoryBrowser />);

    expect(await screen.findByRole("tab", { name: "Validation Rulesets (1)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Analysis Rulesets (1)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Recipes (1)" })).toBeInTheDocument();

    expect(await screen.findByText("Orders Quality Ruleset (Active)")).toBeInTheDocument();
  });

  it("search filters by name — client-side, over the already-fetched real list, never a fabricated search result", async () => {
    mockInvoke({
      list_validation_rulesets: [
        { ruleset_id: "v1", name: "Orders Quality Ruleset", state: "Active" },
        { ruleset_id: "v2", name: "Customer Checks", state: "Draft" },
      ],
    });
    render(<KnowledgeRepositoryBrowser />);

    await screen.findByText("Orders Quality Ruleset (Active)");
    fireEvent.change(screen.getByLabelText("Search Knowledge Repository"), { target: { value: "orders" } });

    expect(screen.getByText("Orders Quality Ruleset (Active)")).toBeInTheDocument();
    expect(screen.queryByText("Customer Checks (Draft)")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Validation Rulesets (1)" })).toBeInTheDocument();
  });

  it("selecting a Validation Ruleset shows its real version list and details; knowledge.load_into_manager dispatches the real hand-off", async () => {
    mockInvoke({
      list_validation_rulesets: [{ ruleset_id: "v1", name: "Orders Quality Ruleset", state: "Active" }],
      list_validation_ruleset_versions: [{ ruleset_version_id: "vv1", version_number: 1, state: "Active", rule_count: 5 }],
    });
    render(<KnowledgeRepositoryBrowser />);

    fireEvent.click(await screen.findByRole("button", { name: "Orders Quality Ruleset (Active)" }));
    // The version's state renders as its own StatusPill element, so the
    // full line only appears in the panel's real (recursive) textContent,
    // not via getByText (which only looks at an element's direct text).
    const details = await screen.findByLabelText("Validation Ruleset details");
    expect(details).toHaveTextContent(/v1 — Active — 5 rules/);

    fireEvent.click(screen.getByTestId("knowledge.load_into_manager"));

    expect(useUiStore.getState().activeWorkspace).toBe("validation-ruleset-manager");
    expect(useUiStore.getState().pendingManagerRulesetId).toBe("v1");
  });

  it("knowledge.load_into_run (Analysis) dispatches the real hand-off without executing anything", async () => {
    mockInvoke({
      list_analysis_rulesets: [{ ruleset_id: "a1", name: "Orders Distribution Ruleset", state: "Active" }],
      list_analysis_ruleset_versions: [{ ruleset_version_id: "av1", version_number: 1, state: "Active", procedure_count: 4 }],
    });
    render(<KnowledgeRepositoryBrowser />);

    fireEvent.click(await screen.findByRole("tab", { name: "Analysis Rulesets (1)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Orders Distribution Ruleset (Active)" }));
    fireEvent.click(await screen.findByTestId("knowledge.load_into_run"));

    expect(useUiStore.getState().activeWorkspace).toBe("project");
    expect(useUiStore.getState().pendingRunRuleset).toEqual({ kind: "analysis", rulesetId: "a1" });
    expect(invokeMock).not.toHaveBeenCalledWith("run_analysis_on_dataset", expect.anything());
  });

  it("recipe details show the real recipe shape, never fabricated usage/dependency data", async () => {
    mockInvoke({
      list_recipes: [{ recipe_id: "r1", name: "Drop amount", state: "Active", source_project_recipe_snapshot_id: "snap-1" }],
      list_recipe_versions: [{ recipe_version_id: "rv1", version_number: "1.0.0", state: "Active", step_count: 1, definition_status: "Valid" }],
    });
    render(<KnowledgeRepositoryBrowser />);

    fireEvent.click(await screen.findByRole("tab", { name: "Recipes (1)" }));
    fireEvent.click(await screen.findByRole("button", { name: "Drop amount (Active)" }));

    // IdChip always carries the real, untruncated value in its `title`.
    expect(await screen.findByTitle("snap-1")).toBeInTheDocument();
    // The version's state renders as its own StatusPill element, so the
    // full line only appears in the panel's real (recursive) textContent,
    // not via getByText (which only looks at an element's direct text).
    expect(screen.getByLabelText("Recipe details")).toHaveTextContent(/v1\.0\.0 — Active — 1 step\(s\) — Valid/);
    expect(screen.getAllByText("not tracked").length).toBeGreaterThan(0);
  });
});
