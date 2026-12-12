// Stage 3 item 1 — the "additional paths" beyond the main demo script:
// author+release a Validation ruleset live in the Manager then run it;
// Knowledge Repository browser's load-into-Manager/load-into-Run
// hand-offs; opening the Analysis Ruleset Manager from the Table
// Repository. Real WebDriver automation against the real built app,
// same harness as golden-path.mjs.
//
// Deliberately NOT attempted here: the ruleset export/import round
// trip. Its UI entry point is real (ValidationRulesetManager.tsx's
// ruleset.export/ruleset.import fieldsets, built in Stage 2B item 6),
// but it uses `@tauri-apps/plugin-dialog`'s save()/open() directly in
// the component rather than through a Tauri command — the same
// WebDriver-undrivable-native-dialog problem table.import had, but the
// task's test-only-env-var sanction was scoped specifically to the
// import CSV path, not every dialog in the app. Extending the same
// pattern here would mean adding two more test-only backend commands
// and frontend branches for a dialog flow already covered by real
// command-layer tests (validation_ruleset_import_export_tests.rs) — a
// judgment call to not do that within this task's time budget, named
// honestly here rather than silently skipped.
import { assert, byText, clickTestId, clickText, DEMO_CSV, screenshot, selectOptionContaining, setScreenshotScript, setValueEl, startSession, waitText, waitToast, within } from "./helpers.mjs";

setScreenshotScript("additional-paths");

async function main() {
  const { browser, teardown } = await startSession({ importPath: DEMO_CSV });
  let passed = 0;
  try {
    // Setup: import + create a Project (not the point of this script,
    // just the real precondition every path below needs).
    await browser.$(`[data-testid="table.import"]`).waitForExist({ timeout: 10000 });
    await clickTestId(browser, "table.import");
    await waitText(browser, "button", "orders_messy");
    await clickText(browser, "button", "orders_messy");
    await clickTestId(browser, "table.create_project_from_table");
    await within(browser, "Dataset Workspace");
    console.log("Setup (import + create project) OK.");

    // Path A: author + release a real Validation ruleset in the Manager.
    await clickTestId(browser, "project.open_validation_ruleset_manager");
    const manager = await within(browser, "Validation Ruleset Manager");
    await setValueEl(await manager.$('input[aria-label="New ruleset name"]'), "E2E Authored Ruleset");
    await clickTestId(manager, "ruleset.create");
    const versionSelect = await manager.$('select[aria-label="Ruleset version"]');
    await versionSelect.waitForExist({ timeout: 10000 });
    await selectOptionContaining(versionSelect, "v1");
    await browser.pause(500);
    await setValueEl(await manager.$('input[aria-label="New rule name"]'), "Order ID required");
    await setValueEl(await manager.$('textarea[aria-label="Rule parameters JSON"]'), '"NotMissing"');
    await setValueEl(await manager.$('input[aria-label="Rule target columns"]'), "order_id");
    await setValueEl(await manager.$('input[aria-label="Rule failure message"]'), "order_id is required");
    await clickTestId(manager, "ruleset.add_rule");
    await waitText(manager, "td", "Order ID required");
    await screenshot(browser, "validation-manager-rule-added");
    await clickTestId(manager, "ruleset.release");
    await browser.pause(500);
    // Stage 5B audit finding: the prior assertion here
    // (`managerBody.includes("Active") || managerBody.includes("v1")`)
    // was a near-tautological OR — "v1" is the version's own label and
    // is present whether or not release actually succeeded, so a
    // silently-failed release would still have passed this check.
    // Fixed to read the real signal: the Version <select>'s own
    // selected-option text, which only reads "— Active —" once the
    // backend has genuinely re-reported this version's state.
    const versionSelectedText = await browser.execute((sel) => sel.options[sel.selectedIndex]?.text ?? "", versionSelect);
    assert(versionSelectedText.includes("— Active —"), `expected the version select's own option text to show Active after release, got: "${versionSelectedText}"`);
    // Stage 4C item 3: strengthens this further per the task's own ask —
    // assert the real Active StatusPill badge (Stage 5 item 7) next to
    // the version picker, and that the Release control itself is now
    // disabled (only a Draft version can be released) — two more
    // independent signals a silently-failed release could not fake.
    const versionBadge = await manager.$("span.ui-badge--active");
    await versionBadge.waitForExist({ timeout: 5000 });
    assert((await versionBadge.getText()) === "Active", `expected the real Active StatusPill badge next to the version picker, got: "${await versionBadge.getText()}"`);
    const releaseButton = await manager.$('[data-testid="ruleset.release"]');
    assert(!(await releaseButton.isEnabled()), "expected the Release control to be disabled after a real release — only a Draft version can be released");
    await screenshot(browser, "validation-manager-released");
    console.log("Path A (author + release a Validation ruleset) OK.");
    passed++;

    // Path A (cont'd): back in Project Workspace, run the newly-released
    // ruleset for real.
    await clickText(manager, "button", "Back");
    const datasetWorkspace = await within(browser, "Dataset Workspace");
    const validationSelect = await datasetWorkspace.$('select[aria-label="Validation Ruleset for dataset.run_validation"]');
    await selectOptionContaining(validationSelect, "E2E Authored Ruleset");
    await browser.pause(500);
    await clickTestId(datasetWorkspace, "dataset.run_validation");
    await browser.pause(1000);
    // Stage 5 item 3: the old debug-line assertion here
    // (`runMessage.includes("dataset.run_validation:")`) depended on a
    // raw "command: JSON" status line that no longer exists — results
    // are real Toasts now. Waits on the actual real success Toast text
    // instead.
    await waitToast(browser, "Validation complete.");
    await screenshot(browser, "validation-run-with-authored-ruleset");
    console.log("Path A (run the authored ruleset) OK.");
    passed++;

    // Path B: Knowledge Repository browser -> load into Manager.
    await clickTestId(browser, "nav-knowledge");
    const kb = await within(browser, "Knowledge Repository Browser");
    await waitText(kb, "button", "E2E Authored Ruleset");
    await clickText(kb, "button", "E2E Authored Ruleset");
    await clickTestId(kb, "knowledge.load_into_manager");
    const manager2 = await within(browser, "Validation Ruleset Manager");
    await browser.pause(500);
    const preselected = await manager2.$('select[aria-label="Open existing ruleset"]');
    const preselectedLabel = await preselected.$("option:checked").then((o) => o.getText());
    assert(preselectedLabel.includes("E2E Authored Ruleset"), `expected the real ruleset preselected after Load into Manager, got: "${preselectedLabel}"`);
    await screenshot(browser, "knowledge-browser-load-into-manager");
    console.log("Path B (Knowledge Repository -> Load into Manager) OK.");
    passed++;

    // Path B (cont'd): Load into Run. `manager2`'s own "Back" returns to
    // whichever screen opened it — here, correctly, the Knowledge
    // Repository Browser itself (not Project Workspace), since that's
    // where `loadRulesetIntoManager` was invoked from. No need to
    // reopen it via Project Workspace's button.
    await clickText(manager2, "button", "Back");
    const kb2 = await within(browser, "Knowledge Repository Browser");
    await waitText(kb2, "button", "E2E Authored Ruleset");
    await clickText(kb2, "button", "E2E Authored Ruleset");
    await clickTestId(kb2, "knowledge.load_into_run");
    const datasetWorkspace2 = await within(browser, "Dataset Workspace");
    await browser.pause(500);
    const preselectedRun = await datasetWorkspace2.$('select[aria-label="Validation Ruleset for dataset.run_validation"]');
    const preselectedRunLabel = await preselectedRun.$("option:checked").then((o) => o.getText());
    assert(preselectedRunLabel.includes("E2E Authored Ruleset"), `expected Load into Run to preselect the real ruleset in the picker (never executing anything), got: "${preselectedRunLabel}"`);
    await screenshot(browser, "knowledge-browser-load-into-run");
    console.log("Path B (Knowledge Repository -> Load into Run) OK.");
    passed++;

    // Path D: Analysis Ruleset Manager from the Table Repository.
    // Stage 5 item 2: the old "Back to Table Repository" in-page button
    // was removed (redundant with the app shell's persistent nav rail);
    // use the rail's own "Tables" entry instead.
    await clickTestId(browser, "nav-tables");
    await clickText(browser, "button", "Open Analysis Ruleset Manager");
    await within(browser, "Analysis Ruleset Manager");
    await waitText(browser, "h1", "Analysis Ruleset Manager");
    await screenshot(browser, "analysis-ruleset-manager-from-table-repository");
    console.log("Path D (Open Analysis Ruleset Manager from Table Repository) OK.");
    passed++;

    // Path E: QA Round 1, F10/F11/F12 — a real Project mutation
    // (duplicating the active Dataset) must show up in the Datasets
    // sidebar and the Operation Log with NO navigation away and back.
    // Before the fix, `Project` was only ever re-fetched when
    // `activeProjectId` itself changed, so this would fail here and only
    // pass after switching projects — this script deliberately never
    // does that switch, so it's a real proof, not a tautology.
    await clickTestId(browser, "nav-projects");
    const datasetWorkspace3 = await within(browser, "Dataset Workspace");
    const projectNav = await within(browser, "Project Navigator");
    const opLog = await within(browser, "Project Operation Log");
    const beforeLogRows = await opLog.$$("li");
    const beforeLogCount = beforeLogRows.length;
    await setValueEl(await datasetWorkspace3.$('input[aria-label="Name for dataset.duplicate"]'), "e2e-duplicate-check");
    await clickTestId(datasetWorkspace3, "dataset.duplicate");
    // Matched without the message's own embedded quote characters —
    // XPath 1.0's `contains(., "...")` has no escape for a literal `"`
    // inside a double-quoted string, so including them here produces
    // an invalid-selector error from the WebDriver server, not a
    // real UI finding (found and fixed while writing this script).
    await waitToast(browser, "e2e-duplicate-check");
    const sidebarEntry = await byText(projectNav, "li", "e2e-duplicate-check");
    await sidebarEntry.waitForExist({ timeout: 8000 });
    await screenshot(browser, "f10-f12-dataset-duplicate-sidebar-updates-without-navigation");
    const afterLogRows = await opLog.$$("li");
    assert(afterLogRows.length > beforeLogCount, `expected a new Operation Log row with no navigation (before: ${beforeLogCount}, after: ${afterLogRows.length})`);
    await screenshot(browser, "f10-f12-operation-log-updates-without-navigation");
    console.log("Path E (duplicate Dataset updates sidebar + Operation Log with no navigation) OK.");
    passed++;

    // Path H: QA Round 1, F14 — a real list of saved Pending Plans
    // replaces the blind plan_id box; saving shows it in the list with
    // no navigation, and Load from that list (never a typed id) loads
    // the exact same plan back. Run here, still in the one unambiguous
    // Project this script has created so far (Path F below creates a
    // second, similarly-named Project — reusing the already-active
    // Dataset Workspace from Path E sidesteps needing to re-select a
    // Project by name at all).
    const pendingPlanPanel = await within(browser, "Pending Plan Panel");
    await setValueEl(await pendingPlanPanel.$('input[aria-label="name for pending_plan.save"]'), "E2E saved plan");
    const dropColumnSelect = await pendingPlanPanel.$('select[aria-label="column for pending_plan.save"]');
    await selectOptionContaining(dropColumnSelect, "amount");
    await clickTestId(pendingPlanPanel, "pending_plan.save");
    await waitToast(browser, "E2E saved plan");
    const savedPlansList = await within(browser, "Saved Pending Plans");
    await byText(savedPlansList, "li", "E2E saved plan").then((el) => el.waitForExist({ timeout: 8000 }));
    await screenshot(browser, "f14-saved-plan-appears-in-list-no-navigation");
    await clickTestId(savedPlansList, "pending_plan.load");
    const loadedPlan = await within(browser, "Loaded Pending Plan");
    await waitText(loadedPlan, "dd", "E2E saved plan");
    await screenshot(browser, "f14-loaded-plan-matches-saved-plan");
    console.log("Path H (Pending Plan: save shows in list with no navigation, Load from the list matches) OK.");
    passed++;

    // Path F: QA Round 1, F9 — the real, previously-unreachable
    // create_project command now has a real standalone entry point.
    const projectNav2 = await within(browser, "Project Navigator");
    await setValueEl(await projectNav2.$('input[aria-label="Name for project.create"]'), "E2E New Project");
    await clickTestId(projectNav2, "project.create");
    await waitToast(browser, "E2E New Project"); // see the Path E comment above re: embedded quotes
    const newProjectButton = await byText(projectNav2, "button", "E2E New Project");
    await newProjectButton.waitForExist({ timeout: 8000 });
    assert((await newProjectButton.getAttribute("aria-current")) === "true", "expected the newly-created Project to be selected (aria-current) with no navigation");
    await screenshot(browser, "f9-new-project-created-and-selected");
    console.log("Path F (New Project creates, lists, and selects a real Project) OK.");
    passed++;

    // Path G: QA Round 1, F4 — table.open_readonly now opens a real,
    // distinctly-triggered view, not just a Toast indistinguishable
    // from merely having the Table selected.
    await clickTestId(browser, "nav-tables");
    await clickText(browser, "button", "orders_messy");
    await clickTestId(browser, "table.open_readonly");
    await within(browser, "Table (Read-Only)");
    await screenshot(browser, "f4-table-read-only-view-opens");
    console.log("Path G (table.open_readonly opens a real read-only view) OK.");
    passed++;

    console.log(`\nADDITIONAL PATHS: ${passed}/${passed} passed.`);
  } finally {
    await teardown();
  }
}

main().catch((err) => {
  console.error("ADDITIONAL PATHS FAILED:", err);
  process.exitCode = 1;
});
