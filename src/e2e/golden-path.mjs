// Stage 3 item 1 — the scripted golden path from demo/DEMO_SCRIPT.md,
// driven end to end through the real app via WebDriver. Every assertion
// here is against real DOM content returned by the real built app and
// the real backend commands it calls — nothing mocked.
import { assert, byText, clickEl, clickTestId, clickText, DEMO_CSV, screenshot, selectOptionContaining, setScreenshotScript, startSession, waitTestId, waitText, waitToast, within } from "./helpers.mjs";

// QA Round 1, C1: waits until a real <select>'s value is no longer the
// placeholder empty string — the concrete condition behind every
// former "let the version auto-select effect run" fixed pause below.
async function waitForSelectValue(selectEl, { timeout = 5000 } = {}) {
  await selectEl.waitUntil(async function () {
    return (await this.getValue()) !== "";
  }, { timeout, timeoutMsg: "expected the <select> to auto-populate a non-empty value" });
}

setScreenshotScript("golden-path");

async function main() {
  const { browser, teardown } = await startSession({ importPath: DEMO_CSV });
  let passed = 0;
  try {
    await browser.$(`[data-testid="table.import"]`).waitForExist({ timeout: 10000 });
    await screenshot(browser, "table-repository-empty");

    // Step 1: table.import (real file, via the test-only env override —
    // native dialogs are not WebDriver-drivable).
    await clickTestId(browser, "table.import");
    await waitText(browser, "button", "orders_messy");
    await screenshot(browser, "table-imported");
    console.log("Step 1 (table.import) OK.");
    passed++;

    // QA Round 1, F2: the Table Navigator's own width must stay
    // constant across every view/tab — before the fix, an empty view
    // ("No Tables in this view.") was visibly narrower than one showing
    // a real row, resizing the whole column on every tab switch.
    //
    // Selected by its `.table-navigator` class, not `within(..., "Table
    // Navigator")`: the outer <nav> and the Panel it wraps both carry
    // that exact aria-label (a pre-existing duplicate-landmark naming
    // issue, unrelated to this task's findings — see
    // TableNavigator.tsx's <nav> and Panel's own aria-label default),
    // so a strict aria-label lookup resolves to two elements. The class
    // is unique and already added for this exact width check.
    const tableNav = await browser.$(".table-navigator");
    await tableNav.waitForExist({ timeout: 10000 });
    const viewTabs = ["All Available Tables", "Recent Tables", "Archived Tables", "Registered/Unavailable Tables", "Search Results"];
    const widths = [];
    for (const viewName of viewTabs) {
      await clickText(tableNav, "button", viewName);
      // Reconstructed as a plain object: DOMRect's own properties are
      // prototype getters, which don't survive the WebDriver round-trip's
      // JSON serialization as-is.
      const { width } = await browser.execute((node) => ({ width: node.getBoundingClientRect().width }), tableNav);
      widths.push(width);
    }
    assert(new Set(widths).size === 1, `expected the Table Navigator's width to stay constant across every view, got: ${JSON.stringify(widths)}`);
    await clickText(tableNav, "button", "All Available Tables");
    console.log(`Step 1b (F2: Table Navigator width constant across all ${viewTabs.length} views, ${widths[0]}px) OK.`);
    passed++;

    // Step 2: select the Table, open its Reports tab, see the real
    // automatic Inspection Report.
    await clickText(browser, "button", "orders_messy");

    // QA Round 1, F5: Event Log/Reports must be visible, with no large
    // dead area below the Table Navigator, at both common window sizes
    // — captured here, with a Table selected (the state F5's own
    // complaint was about), before switching tabs.
    await browser.setWindowSize(1280, 800);
    await within(browser, "Event Log and Reports");
    await screenshot(browser, "f5-event-log-reports-visible-1280x800");
    await browser.setWindowSize(1920, 1080);
    await within(browser, "Event Log and Reports");
    await screenshot(browser, "f5-event-log-reports-visible-1920x1080");
    await browser.setWindowSize(1280, 1024); // restore for the rest of this script

    const reportsPanel = await within(browser, "Event Log and Reports");
    await clickText(reportsPanel, "button", "Reports");
    await waitText(reportsPanel, "button", "Inspection Report");
    await screenshot(browser, "inspection-report-listed");
    await clickText(reportsPanel, "button", "Inspection Report");
    const reportViewer1 = await within(browser, "Report Viewer");
    await (await waitText(reportViewer1, "h2", "Inspection Report")).scrollIntoView();
    // Real finding from this very run: demo/orders_messy.csv is 194
    // genuinely well-formed data rows (195 lines - 1 header; confirmed
    // via `wc -l`), not 200 with 6 malformed as an earlier draft of this
    // script wrongly assumed before actually checking — its "messiness"
    // is duplicate rows, implausible values, and missing fields, never
    // ragged/unparseable rows. So import_health.rows_rejected is
    // genuinely 0 here, and Stage 3 item 2's new notice correctly does
    // NOT appear — see import-diagnostics.mjs for the real golden test
    // of that notice, against a deliberately ragged CSV.
    const inspectionBody = await reportViewer1.getText();
    assert(!inspectionBody.includes("were excluded as malformed"), "this real CSV has zero malformed rows — the notice must not appear for it");
    const importHealthPanel = await within(reportViewer1, "Import Health");
    const importHealthText = await importHealthPanel.getText();
    assert(importHealthText.includes("Rows Rejected0"), "import_health.rows_rejected must be the real, honest 0 for this file");
    await screenshot(browser, "inspection-report-open");
    await clickText(reportViewer1, "button", "Close");
    console.log("Step 2 (Inspection Report; real rows_rejected=0 for this well-formed CSV) OK.");
    passed++;

    // Step 3: table.create_project_from_table -> navigates to Project
    // Workspace with the new Dataset already active.
    await clickTestId(browser, "table.create_project_from_table");
    await within(browser, "Dataset Workspace");
    await screenshot(browser, "project-workspace-with-dataset");
    console.log("Step 3 (table.create_project_from_table) OK.");
    passed++;

    // Step 4: dataset.run_validation with the real seeded "Orders
    // Quality Ruleset (Active)".
    const datasetWorkspace = await within(browser, "Dataset Workspace");
    const validationRulesetSelect = await datasetWorkspace.$('select[aria-label="Validation Ruleset for dataset.run_validation"]');
    const validationVersionSelect = await datasetWorkspace.$('select[aria-label="Validation Ruleset Version for dataset.run_validation"]');
    await selectOptionContaining(validationRulesetSelect, "Orders Quality Ruleset");
    await waitForSelectValue(validationVersionSelect); // the real condition behind the old "let the version auto-select effect run" pause
    await clickTestId(datasetWorkspace, "dataset.run_validation");
    await waitToast(browser, "Validation complete.");
    await screenshot(browser, "validation-run");
    console.log("Step 4 (dataset.run_validation) OK.");
    passed++;

    // Step 4b (Stage 3 item 1 reorder vs. the old DEMO_SCRIPT — see the
    // item 5 commit for why): run Analysis BEFORE the dedupe too, so two
    // genuinely different Analysis Reports exist later for Compare.
    const analysisRulesetSelect = await datasetWorkspace.$('select[aria-label="Analysis Ruleset for dataset.run_analysis"]');
    const analysisVersionSelect = await datasetWorkspace.$('select[aria-label="Analysis Ruleset Version for dataset.run_analysis"]');
    await selectOptionContaining(analysisRulesetSelect, "Orders Distribution Ruleset");
    await waitForSelectValue(analysisVersionSelect);
    await clickTestId(datasetWorkspace, "dataset.run_analysis");
    await waitToast(browser, "Analysis complete.");
    await screenshot(browser, "analysis-run-before-dedupe");
    console.log("Step 4b (dataset.run_analysis, before dedupe) OK.");
    passed++;

    // Step 5: open the Dataset Reports tab, open the real Validation
    // Report, see real rule failures (this CSV was built to contain
    // them).
    const bottomPanel = await within(browser, "Project Bottom Panel");
    await clickText(bottomPanel, "button", "Dataset Reports");
    await waitText(bottomPanel, "button", "Validation:");
    await screenshot(browser, "dataset-reports-tab");
    await clickText(bottomPanel, "button", "Validation:");
    const reportViewer2 = await within(browser, "Report Viewer");
    await (await waitText(reportViewer2, "h2", "Validation Report")).scrollIntoView();
    const validationBody = await reportViewer2.getText();
    assert(/fail/i.test(validationBody), "the seeded Validation Ruleset must show real rule failures against this deliberately messy CSV");
    await screenshot(browser, "validation-report-open");
    await clickText(reportViewer2, "button", "Close");
    console.log("Step 5 (Validation Report, real failures) OK.");
    passed++;

    // Step 6: dataset.transform.drop_duplicates — removes the 6 real
    // deliberate exact-duplicate rows, producing a new output Dataset.
    await clickTestId(datasetWorkspace, "dataset.transform.drop_duplicates");
    await waitToast(browser, "Duplicate rows removed.");
    await screenshot(browser, "dedupe-run");
    // QA Round 1, F15: the automatic Audit Report this transform
    // generates server-side used to be structurally unreachable from
    // here — proves the fix directly, with no navigation away and back.
    await clickText(bottomPanel, "button", "Dataset Reports");
    await waitText(bottomPanel, "button", "Audit:");
    console.log("Step 6 (dataset.transform.drop_duplicates) OK, Audit Report now visible (F15).");
    passed++;

    // Step 7: dataset.run_analysis again, now on the deduped Dataset —
    // the second of the two comparable Analysis Reports.
    const analysisRulesetSelect2 = await datasetWorkspace.$('select[aria-label="Analysis Ruleset for dataset.run_analysis"]');
    const analysisVersionSelect2 = await datasetWorkspace.$('select[aria-label="Analysis Ruleset Version for dataset.run_analysis"]');
    await selectOptionContaining(analysisRulesetSelect2, "Orders Distribution Ruleset");
    await waitForSelectValue(analysisVersionSelect2);
    await clickTestId(datasetWorkspace, "dataset.run_analysis");
    await waitToast(browser, "Analysis complete.");
    await screenshot(browser, "analysis-run-after-dedupe");
    console.log("Step 7 (dataset.run_analysis, after dedupe) OK.");
    passed++;

    // Step 8: dataset.generate_lineage_report, open it.
    await clickTestId(datasetWorkspace, "dataset.generate_lineage_report");
    await waitToast(browser, "Lineage Report generated.");
    await clickText(bottomPanel, "button", "Dataset Reports");
    await waitText(bottomPanel, "button", "Lineage:");
    await clickText(bottomPanel, "button", "Lineage:");
    const reportViewer3 = await within(browser, "Report Viewer");
    await (await waitText(reportViewer3, "h2", "Lineage Report")).scrollIntoView();
    // QA Round 1, C1: the Lineage Graph resolves each node's real name
    // asynchronously (Stage 6 item 4's own doc comment — now doubled,
    // graph + details both resolve the same ids), so the reflow once
    // they settle can still be in progress right after scrollIntoView.
    // The concrete condition behind the old fixed settle pause: wait
    // for the real node name this script already knows (the imported
    // Table) to actually resolve somewhere in the graph, then scroll
    // again — a graph node label resolved, not a guessed duration.
    // Checked via plain textContent, not a `waitText`/strict-selector
    // lookup: more than one graph node can legitimately resolve to a
    // name containing "orders_messy" (e.g. a Dataset named after its
    // source Table), and a search across the whole Report Viewer also
    // matches the details table below, which resolves the same ids.
    const lineageGraphSvg = await reportViewer3.$('[aria-label="Lineage Graph"]');
    await browser.waitUntil(async () => browser.execute((svg) => svg.textContent.includes("orders_messy"), lineageGraphSvg), {
      timeout: 10000,
      timeoutMsg: "expected a Lineage Graph node's real name to resolve",
    });
    await (await waitText(reportViewer3, "h2", "Lineage Report")).scrollIntoView();
    await screenshot(browser, "lineage-report-open");
    await clickText(reportViewer3, "button", "Close");
    console.log("Step 8 (Lineage Report) OK.");
    passed++;

    // Step 9: the Stage 3 item 1 defect fix — pick the two real Analysis
    // Reports and Compare them, right here in Project Workspace.
    await clickText(bottomPanel, "button", "Dataset Reports");
    assert((await bottomPanel.$$("li")).length > 0, "report list must be non-empty");
    const items = await bottomPanel.$$("li");
    let ticked = 0;
    for (const item of items) {
      const label = await item.getText();
      if (label.startsWith("Analysis:") && ticked < 2) {
        await clickEl(await item.$("input[type=checkbox]"));
        ticked++;
      }
    }
    assert(ticked === 2, `expected to tick exactly 2 Analysis report checkboxes, ticked ${ticked}`);
    await screenshot(browser, "two-analysis-reports-selected");
    const compareButton = await byText(bottomPanel, "button", "Compare Selected Reports");
    assert(await compareButton.isEnabled(), "Compare Selected Reports must be enabled once two same-kind reports are ticked");
    await clickEl(compareButton);
    // QA Round 1, C1: no fixed pause needed — `within()` already waits
    // for the "Report Viewer" region to exist, and `waitText` below
    // already polls for its real content.
    const reportViewer4 = await within(browser, "Report Viewer");
    await (await waitText(reportViewer4, "h2", "Comparison Report")).scrollIntoView();
    await screenshot(browser, "comparison-report-open");
    console.log("Step 9 (Compare two Analysis Reports) OK.");
    passed++;

    // Step 10 (Stage 4C-lite item 0): the real cross-Project Reports
    // browser — list_visible_reports, newly wired to Tauri — must show
    // the real Inspection Report from Step 2 and open it through the
    // same shared Report Viewer every other screen uses.
    await clickText(reportViewer4, "button", "Close");
    await clickTestId(browser, "nav-reports");
    await waitText(browser, "button", "Inspection Report");
    await screenshot(browser, "reports-workspace-listed");
    await clickText(browser, "button", "Inspection Report");
    const reportViewer5 = await within(browser, "Report Viewer");
    await (await waitText(reportViewer5, "h2", "Inspection Report")).scrollIntoView();
    await screenshot(browser, "reports-workspace-opened");
    await clickText(reportViewer5, "button", "Close");
    console.log("Step 10 (Reports workspace lists and opens a real Report) OK.");
    passed++;

    console.log(`\nGOLDEN PATH: ${passed}/${passed} steps passed.`);
  } finally {
    await teardown();
  }
}

main().catch((err) => {
  console.error("GOLDEN PATH FAILED:", err);
  process.exitCode = 1;
});
