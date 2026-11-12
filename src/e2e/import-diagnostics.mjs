// Stage 3 item 2's own explicit requirement: "Add a golden test: import
// a CSV with ragged rows through the UI path in item 1 and assert the
// notice is visible." demo/orders_messy.csv turned out to have zero
// malformed rows (confirmed in golden-path.mjs), so this uses a small,
// deliberately ragged, dedicated fixture instead — real WebDriver
// automation against the real built app, same as golden-path.mjs.
import { writeFileSync } from "node:fs";
import { assert, clickText, clickTestId, screenshot, setScreenshotScript, startSession, waitText, within } from "./helpers.mjs";

setScreenshotScript("import-diagnostics");

const RAGGED_CSV_PATH = "/tmp/nikti-e2e-ragged.csv";
// 4 data rows; row 3 ("3,carol") is missing the amount field — a real,
// genuinely ragged row, same shape as table_import_tests.rs's own fixture.
writeFileSync(RAGGED_CSV_PATH, "id,name,amount\n1,alice,10.5\n2,bob,20.0\n3,carol\n4,dave,40.0\n");

async function main() {
  const { browser, teardown } = await startSession({ importPath: RAGGED_CSV_PATH });
  try {
    await browser.$(`[data-testid="table.import"]`).waitForExist({ timeout: 10000 });
    await clickTestId(browser, "table.import");
    await waitText(browser, "button", "nikti-e2e-ragged");
    await screenshot(browser, "ragged-csv-imported");

    await clickText(browser, "button", "nikti-e2e-ragged");
    const reportsPanel = await within(browser, "Event Log and Reports");
    await clickTestId(reportsPanel, "tab-reports");
    await waitText(reportsPanel, "button", "Inspection Report");
    await clickText(reportsPanel, "button", "Inspection Report");
    const reportViewer = await within(browser, "Report Viewer");
    await (await waitText(reportViewer, "h2", "Inspection Report")).scrollIntoView();

    const notice = await waitText(reportViewer, "p", "row(s) were excluded as malformed/unreadable during import");
    const noticeText = await notice.getText();
    assert(noticeText.includes("1 row(s)"), `expected "1 row(s)" in the notice, got: "${noticeText}"`);
    assert(noticeText.includes("row number(s): 3"), `expected the real row number 3 in the notice, got: "${noticeText}"`);
    await screenshot(browser, "ragged-csv-notice-visible");
    console.log("Notice text:", noticeText);

    await clickText(reportViewer, "button", "Close");

    // Also verify the Table Event Log itself got the real second entry
    // (not just the Inspection Report content).
    await clickTestId(reportsPanel, "tab-event-log");
    const eventLogText = await reportsPanel.getText();
    assert(eventLogText.includes("rows_excluded_at_import"), `expected the real Table Event Log entry, got: "${eventLogText}"`);
    assert(eventLogText.includes("affected rows: 3"), `event log entry must name the real affected row number, got: "${eventLogText}"`);
    await screenshot(browser, "ragged-csv-event-log-entry");

    console.log("\nIMPORT DIAGNOSTICS GOLDEN TEST: PASSED.");
  } finally {
    await teardown();
  }
}

main().catch((err) => {
  console.error("IMPORT DIAGNOSTICS TEST FAILED:", err);
  process.exitCode = 1;
});
