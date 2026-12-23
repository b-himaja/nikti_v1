import { create } from "zustand";

import type { Dataset } from "../utils/ipc";

// Frozen technology decision: Zustand holds UI-only state (toasts,
// in-flight progress) — never domain state. Domain state lives behind
// commands (utils/ipc.ts) and is fetched/refetched, not cached here.
//
// `activeWorkspace`/`activeProjectId` are that same kind of state: WHICH
// screen is showing and WHICH already-fetched entity it's looking at is a
// UI concern, not a domain fact.
//
// `handoffDataset` is a deliberate, narrow exception, not a domain cache:
// Table Repository and Project Workspace are two separately-mounted
// top-level trees (switched by App.tsx), so there is no React prop path
// between "the Dataset load_into_project/create_project_from_table just
// returned" and "the screen that navigates to next." This field exists
// ONLY to carry that one already-fetched value across that mount
// boundary — ProjectWorkspace reads it once on mount and clears it
// immediately (see `consumeHandoffDataset`); nothing re-reads it later,
// nothing treats it as authoritative after that point, and every
// subsequent view of Dataset data goes back through a real command, same
// as everywhere else in this app. This is standard SPA "navigation
// state" (the same idea as React Router's `navigate(to, { state })`), not
// a second copy of backend truth.
//
// It also plugs a real gap found while wiring this: there is no
// "get_dataset(id)" or "list Project's Datasets with full detail" command
// anywhere in the command layer — only actions that themselves return a
// fresh Dataset (load_table_as_dataset, duplicate_dataset,
// transform_dataset, apply_recipe, run_pending_plan) ever produce one.
// Without this hand-off, landing in Project Workspace after
// load_into_project would have no way to show the new Dataset at all.
interface Toast {
  id: string;
  message: string;
}

export type ActiveWorkspace = "table-repository" | "project" | "validation-ruleset-manager" | "knowledge-repository-browser" | "analysis-ruleset-manager" | "reports";

interface UiState {
  toasts: Toast[];
  commandInFlight: boolean;
  activeWorkspace: ActiveWorkspace;
  // Stage 2B item 4: the Validation Ruleset Manager is reachable from
  // both Project Workspace's Dataset context and a standalone entry
  // point (VALIDATION_DESIGN_SPEC.md §2.3's Entry Points) — remembering
  // which screen opened it is the simplest real "Back" target, same
  // narrow UI-only-state exception handoffDataset already establishes.
  previousWorkspace: ActiveWorkspace;
  activeProjectId: string | null;
  // Stage 5 item 2: the app shell's breadcrumb needs a human-readable
  // name for the active Project, not just its id — set alongside
  // `activeProjectId` everywhere that id is set. UI-only display state,
  // same category as `activeDataset`: never read back as authoritative
  // Project data (ProjectWorkspace still fetches the real `Project` via
  // `openProject` for anything that matters).
  activeProjectName: string | null;
  handoffDataset: Dataset | null;
  // Stage 3 item 1 (real defect found via the genuine WebDriver E2E
  // run): Project Workspace's active Dataset used to live in that
  // component's own `useState`, which React resets to its initial value
  // on every remount — and navigating to the Validation Ruleset Manager
  // or Knowledge Repository Browser and back DOES remount Project
  // Workspace (App.tsx swaps the whole top-level component tree per
  // `activeWorkspace`). The result: picking a Dataset, then opening
  // either of those screens and clicking Back, silently lost the
  // selection — and ProjectNavigator's own Dataset list has no click
  // handler to reselect it (its own doc comment: "no command resolves
  // an arbitrary id into a Dataset"), so there was no way back short of
  // returning to the Table Repository and reloading it from scratch.
  // Unlike `handoffDataset` (one-shot, consumed and cleared), this is a
  // continuously-updated UI-only "last known active Dataset for Project
  // Workspace" value: read on every mount, written on every change,
  // never cleared automatically — the same category as `activeProjectId`
  // itself (which screen is showing WHICH already-fetched entity).
  activeDataset: Dataset | null;
  // Stage 2B item 5: the Knowledge Repository browser's "Load into
  // Manager"/"Load into Run" actions (VALIDATION_DESIGN_SPEC.md §7) —
  // same one-shot hand-off pattern as handoffDataset, for the same
  // reason: the browser and the Manager/Runtime panel are separately-
  // mounted trees with no React prop path between them. "Load into Run"
  // never executes anything — it only preselects a ruleset id on
  // whichever picker the target screen already has.
  pendingManagerRulesetId: string | null;
  pendingRunRuleset: { kind: "validation" | "analysis"; rulesetId: string } | null;
  // QA Round 3, N1/N2: same one-shot hand-off pattern as
  // pendingManagerRulesetId, but carrying which Table routed here (per
  // VALIDATION_DESIGN_SPEC.md §2.3 and ANALYSIS_DESIGN_SPEC.md §3.4,
  // both of which name the Table Repository Toolbar as a real entry
  // point to the Manager, carrying Table context) — displayed by the
  // Manager as the visible "current target context" §2.5/§3.x already
  // calls for, not a backend-write of any kind.
  pendingManagerTableContext: { tableId: string; tableName: string } | null;
  pushToast: (message: string) => void;
  dismissToast: (id: string) => void;
  setCommandInFlight: (inFlight: boolean) => void;
  navigateToTableRepository: () => void;
  navigateToReports: () => void;
  navigateToProject: (projectId: string, projectName: string, dataset: Dataset) => void;
  setActiveProject: (projectId: string, projectName: string) => void;
  setActiveDataset: (dataset: Dataset | null) => void;
  navigateToValidationRulesetManager: () => void;
  navigateToKnowledgeRepositoryBrowser: () => void;
  // Stage 2B item 9: unlike Validation, this has exactly one real entry
  // point (the Table Repository Workspace) — INV-009/ANALYSIS_DESIGN_SPEC.md
  // §3.3/§3.4 deliberately keep Analysis authoring out of Project/Dataset
  // context, so there is no second caller to this the way
  // navigateToValidationRulesetManager has.
  navigateToAnalysisRulesetManager: () => void;
  // Generic "restore whichever screen navigated here" — both the
  // Validation Ruleset Manager and the Knowledge Repository browser use
  // this same one-shot-adjacent (but not one-shot: previousWorkspace is
  // read, not cleared, so returning and leaving again still works) back
  // target.
  navigateBack: () => void;
  loadRulesetIntoManager: (rulesetId: string) => void;
  loadRulesetIntoRun: (kind: "validation" | "analysis", rulesetId: string) => void;
  // QA Round 3, N1/N2: the real navigation Table Repository's "Validate"/
  // "Analyze" Toolbar buttons were missing entirely — they used to call
  // the backend's route_table_validation/route_table_analysis (which
  // only returns a RulesetManagerNavigation value; it does not navigate
  // or write anything itself) and then just showed a success Toast,
  // never switching screens at all.
  routeTableToValidationManager: (tableId: string, tableName: string) => void;
  routeTableToAnalysisManager: (tableId: string, tableName: string) => void;
  consumeHandoffDataset: () => Dataset | null;
  consumePendingManagerRulesetId: () => string | null;
  consumePendingRunRuleset: () => { kind: "validation" | "analysis"; rulesetId: string } | null;
  consumePendingManagerTableContext: () => { tableId: string; tableName: string } | null;
}

export const useUiStore = create<UiState>((set, get) => ({
  toasts: [],
  commandInFlight: false,
  activeWorkspace: "table-repository",
  previousWorkspace: "table-repository",
  activeProjectId: null,
  activeProjectName: null,
  handoffDataset: null,
  activeDataset: null,
  pendingManagerRulesetId: null,
  pendingRunRuleset: null,
  pendingManagerTableContext: null,
  pushToast: (message) =>
    set((state) => ({
      toasts: [...state.toasts, { id: crypto.randomUUID(), message }],
    })),
  dismissToast: (id) =>
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
  setCommandInFlight: (inFlight) => set({ commandInFlight: inFlight }),
  navigateToTableRepository: () => set({ activeWorkspace: "table-repository" }),
  navigateToReports: () => set({ activeWorkspace: "reports" }),
  // Part B: the real hand-off — Table Repository's
  // load_into_project/create_project_from_table actions call this with
  // the real Project id and the real, freshly-returned Dataset object,
  // never a guessed or default one.
  navigateToProject: (projectId, projectName, dataset) => set({ activeWorkspace: "project", activeProjectId: projectId, activeProjectName: projectName, handoffDataset: dataset }),
  setActiveProject: (projectId, projectName) => set({ activeProjectId: projectId, activeProjectName: projectName }),
  setActiveDataset: (dataset) => set({ activeDataset: dataset }),
  navigateToValidationRulesetManager: () => set((state) => ({ previousWorkspace: state.activeWorkspace, activeWorkspace: "validation-ruleset-manager" })),
  navigateToKnowledgeRepositoryBrowser: () => set((state) => ({ previousWorkspace: state.activeWorkspace, activeWorkspace: "knowledge-repository-browser" })),
  navigateToAnalysisRulesetManager: () => set((state) => ({ previousWorkspace: state.activeWorkspace, activeWorkspace: "analysis-ruleset-manager" })),
  navigateBack: () => set((state) => ({ activeWorkspace: state.previousWorkspace })),
  loadRulesetIntoManager: (rulesetId) => set((state) => ({ previousWorkspace: state.activeWorkspace, activeWorkspace: "validation-ruleset-manager", pendingManagerRulesetId: rulesetId })),
  loadRulesetIntoRun: (kind, rulesetId) => set({ activeWorkspace: "project", pendingRunRuleset: { kind, rulesetId } }),
  routeTableToValidationManager: (tableId, tableName) => set((state) => ({ previousWorkspace: state.activeWorkspace, activeWorkspace: "validation-ruleset-manager", pendingManagerTableContext: { tableId, tableName } })),
  routeTableToAnalysisManager: (tableId, tableName) => set((state) => ({ previousWorkspace: state.activeWorkspace, activeWorkspace: "analysis-ruleset-manager", pendingManagerTableContext: { tableId, tableName } })),
  consumeHandoffDataset: () => {
    const dataset = get().handoffDataset;
    set({ handoffDataset: null });
    return dataset;
  },
  consumePendingManagerRulesetId: () => {
    const id = get().pendingManagerRulesetId;
    set({ pendingManagerRulesetId: null });
    return id;
  },
  consumePendingRunRuleset: () => {
    const pending = get().pendingRunRuleset;
    set({ pendingRunRuleset: null });
    return pending;
  },
  consumePendingManagerTableContext: () => {
    const context = get().pendingManagerTableContext;
    set({ pendingManagerTableContext: null });
    return context;
  },
}));
