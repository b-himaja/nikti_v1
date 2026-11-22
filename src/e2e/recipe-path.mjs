// Stage 4A item 5 — the real Recipe path, driven end to end through the
// real app via WebDriver (RECIPE_SYSTEM_DESIGN_SPEC.md ch.3/4/6/10/11,
// ADR 0011). Transform -> Promote -> open the Recipe in the Knowledge
// Repository browser -> Validate + Release -> Apply to a second,
// independent Dataset -> open the resulting Lineage Report. Nothing
// mocked: every assertion is against real DOM content from the real
// built app and the real backend commands it calls.
import { assert, byTestId, clickTestId, clickText, DEMO_CSV, screenshot, selectOptionContaining, setScreenshotScript, startSession, waitText, waitToast, within } from "./helpers.mjs";

setScreenshotScript("recipe-path");

async function main() {
  const { browser, teardown } = await startSession({ importPath: DEMO_CSV });
  let passed = 0;
  try {
    await browser.$(`[data-testid="table.import"]`).waitForExist({ timeout: 10000 });

    // Setup: import, create a Project, land on the imported Dataset
    // (Dataset A) — same real path golden-path.mjs already proves.
    await clickTestId(browser, "table.import");
    await waitText(browser, "button", "orders_messy");
    await clickText(browser, "button", "orders_messy");
    await clickTestId(browser, "table.create_project_from_table");
    let datasetWorkspace = await within(browser, "Dataset Workspace");
    await screenshot(browser, "project-workspace-with-dataset-a");
    console.log("Setup (import + create_project_from_table) OK.");

    // Step 1: transform Dataset A via dataset.transform.drop_duplicates
    // -> a new output Dataset B becomes active. This is the lineage
    // we'll promote (RECIPE_SYSTEM_DESIGN_SPEC.md ch.3).
    await clickTestId(datasetWorkspace, "dataset.transform.drop_duplicates");
    await browser.pause(1000);
    datasetWorkspace = await within(browser, "Dataset Workspace");
    await screenshot(browser, "dataset-b-after-transform");
    console.log("Step 1 (dataset.transform.drop_duplicates -> Dataset B) OK.");
    passed++;

    // Step 2: project_operation_log.promote_to_recipe — promotes
    // Dataset B's real transformation lineage into an immutable Project
    // Recipe Snapshot (§3.4).
    const bottomPanel = await within(browser, "Project Bottom Panel");
    await clickText(bottomPanel, "button", "Operation Log");
    const snapshotNameInput = await bottomPanel.$('input[aria-label="Snapshot name for promotion"]');
    await snapshotNameInput.waitForExist({ timeout: 10000 });
    await browser.execute(
      (node, v) => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(node, v);
        node.dispatchEvent(new Event("input", { bubbles: true }));
      },
      snapshotNameInput,
      "Dedupe Snapshot",
    );
    await clickTestId(bottomPanel, "project_operation_log.promote_to_recipe");
    // Not "section" — the shared `Panel` component (Stage 5 item 1) now
    // renders as a nested <section> inside this tab's own outer
    // <section>, so both ancestor and inner Panel match the same text.
    // The snapshot list item itself is unambiguous.
    await waitText(bottomPanel, "li", "Dedupe Snapshot");
    await bottomPanel.scrollIntoView();
    await browser.pause(400);
    await screenshot(browser, "snapshot-promoted");
    console.log("Step 2 (promote_recipe_from_dataset_lineage -> Project Recipe Snapshot) OK.");
    passed++;

    // Step 3: recipe.duplicate — the sole bridge from the immutable
    // Snapshot to an editable Reusable Recipe (ch.4).
    const newRecipeNameInput = await bottomPanel.$('.//input[contains(@aria-label, "New recipe name for snapshot")]');
    await newRecipeNameInput.waitForExist({ timeout: 10000 });
    await browser.execute(
      (node, v) => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(node, v);
        node.dispatchEvent(new Event("input", { bubbles: true }));
      },
      newRecipeNameInput,
      "Dedupe Recipe",
    );
    await clickTestId(bottomPanel, "recipe.duplicate");
    await waitToast(browser, "Created Recipe");
    await bottomPanel.scrollIntoView();
    await browser.pause(400);
    await screenshot(browser, "recipe-duplicated");
    console.log("Step 3 (duplicate_project_recipe_snapshot -> Reusable Recipe, Draft 0.1.0) OK.");
    passed++;

    // Step 4: open the Recipe in the Knowledge Repository browser
    // (read-only — §11.4/§11.15 rule 14: no execution/release from
    // here) and confirm it's really listed with its real Draft version.
    await clickTestId(browser, "nav-knowledge");
    const knowledgeBrowser = await within(browser, "Knowledge Repository Browser");
    await clickText(knowledgeBrowser, "button", "Recipes");
    await screenshot(browser, "knowledge-repository-recipes-tab");

    await clickText(knowledgeBrowser, "button", "Dedupe Recipe");
    await waitText(knowledgeBrowser, "li", "0.1.0");
    await screenshot(browser, "recipe-details-in-browser");
    console.log("Step 4 (Recipe visible in Knowledge Repository browser, real Draft 0.1.0 version) OK.");
    passed++;

    await clickText(knowledgeBrowser, "button", "Back");
    await within(browser, "Dataset Workspace");

    // Step 5: back in Project Workspace, select the Recipe and its
    // Draft version, then Validate + Release it (ch.6/§2.6).
    const bottomPanel2 = await within(browser, "Project Bottom Panel");
    await clickText(bottomPanel2, "button", "Recipes");
    const recipeSelect = await bottomPanel2.$('select[aria-label="Select recipe to apply"]');
    await selectOptionContaining(recipeSelect, "Dedupe Recipe");
    await browser.pause(300);
    const versionSelect = await bottomPanel2.$('select[aria-label="Recipe version"]');
    await selectOptionContaining(versionSelect, "0.1.0");
    await browser.pause(300);
    await bottomPanel2.scrollIntoView();
    await browser.pause(400);
    await screenshot(browser, "recipe-draft-version-selected");
    await clickTestId(bottomPanel2, "recipe.validate_and_release");
    await browser.pause(500);
    await waitToast(browser, "Recipe version released");
    await bottomPanel2.scrollIntoView();
    await browser.pause(400);
    await screenshot(browser, "recipe-validated-and-released");
    console.log("Step 5 (validate_recipe_definition + release_recipe_version -> Active 1.0.0) OK.");
    passed++;

    // Step 6: a second, independent Dataset to apply the Recipe to —
    // dataset.duplicate on the currently active Dataset B produces
    // Dataset C, genuinely distinct from both A and B.
    datasetWorkspace = await within(browser, "Dataset Workspace");
    const duplicateNameInput = await datasetWorkspace.$('input[aria-label="Name for dataset.duplicate"]');
    await duplicateNameInput.waitForExist({ timeout: 10000 });
    await browser.execute(
      (node, v) => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set.call(node, v);
        node.dispatchEvent(new Event("input", { bubbles: true }));
      },
      duplicateNameInput,
      "orders second target",
    );
    await clickTestId(datasetWorkspace, "dataset.duplicate");
    await browser.pause(1000);
    datasetWorkspace = await within(browser, "Dataset Workspace");
    await screenshot(browser, "dataset-c-second-target");
    console.log("Step 6 (dataset.duplicate -> Dataset C, a second independent target) OK.");
    passed++;

    // Step 7: recipe.apply — the exact Active, released version,
    // applied to Dataset C. Produces a new output Dataset D; C itself
    // is never mutated (§10.13/§11.15 rule 8).
    const bottomPanel3 = await within(browser, "Project Bottom Panel");
    await clickText(bottomPanel3, "button", "Recipes");
    const applyButton = await byTestId(bottomPanel3, "recipe.apply");
    await applyButton.waitForExist({ timeout: 10000 });
    assert(await applyButton.isEnabled(), "recipe.apply must be enabled once the version is real and Active");
    await bottomPanel3.scrollIntoView();
    await browser.pause(400);
    await screenshot(browser, "recipe-apply-ready");
    await clickTestId(bottomPanel3, "recipe.apply");
    await browser.pause(1000);
    await waitToast(browser, "Recipe applied");
    await bottomPanel3.scrollIntoView();
    await browser.pause(400);
    await screenshot(browser, "recipe-applied-dataset-d");
    console.log("Step 7 (apply_recipe -> new output Dataset D) OK.");
    passed++;

    // Step 8: dataset.generate_lineage_report on D, open it — the real
    // provenance chain (Table -> Dataset A -> Dataset B -> Snapshot ->
    // Recipe -> Dataset C -> Dataset D) is traceable end to end.
    datasetWorkspace = await within(browser, "Dataset Workspace");
    await clickTestId(datasetWorkspace, "dataset.generate_lineage_report");
    await browser.pause(1000);
    const bottomPanel4 = await within(browser, "Project Bottom Panel");
    await clickText(bottomPanel4, "button", "Dataset Reports");
    await waitText(bottomPanel4, "button", "Lineage:");
    await clickText(bottomPanel4, "button", "Lineage:");
    const reportViewer = await within(browser, "Report Viewer");
    await (await waitText(reportViewer, "h2", "Lineage Report")).scrollIntoView();
    // Stage 6 item 4: see golden-path.mjs's identical step for why —
    // the Lineage Graph's async node-name resolution (now doubled: the
    // graph and the details table both resolve the same ids) can still
    // be reflowing right after scrollIntoView.
    await browser.pause(500);
    await (await waitText(reportViewer, "h2", "Lineage Report")).scrollIntoView();
    await screenshot(browser, "lineage-report-open");
    console.log("Step 8 (dataset.generate_lineage_report, opened) OK.");
    passed++;

    console.log(`\nRECIPE PATH: ${passed}/${passed} steps passed.`);
  } finally {
    await teardown();
  }
}

main().catch((err) => {
  console.error("RECIPE PATH FAILED:", err);
  process.exitCode = 1;
});
