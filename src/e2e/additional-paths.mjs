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
import { assert, clickTestId, clickText, DEMO_CSV, screenshot, selectOptionContaining, setScreenshotScript, setValueEl, startSession, waitText, waitToast, within } from "./helpers.mjs";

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

    console.log(`\nADDITIONAL PATHS: ${passed}/${passed} passed.`);
  } finally {
    await teardown();
  }
}

main().catch((err) => {
  console.error("ADDITIONAL PATHS FAILED:", err);
  process.exitCode = 1;
});
