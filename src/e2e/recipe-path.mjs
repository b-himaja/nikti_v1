// Stage 4A item 5 — the real Recipe path, driven end to end through the
// real app via WebDriver (RECIPE_SYSTEM_DESIGN_SPEC.md ch.3/4/6/10/11,
// ADR 0011). Transform -> Promote -> open the Recipe in the Knowledge
// Repository browser -> Validate + Release -> Apply to a second,
// independent Dataset -> open the resulting Lineage Report. Nothing
// mocked: every assertion is against real DOM content from the real
// built app and the real backend commands it calls.
import { assert, byTestId, clickTestId, clickText, DEMO_CSV, screenshot, selectOptionContaining, setScreenshotScript, startSession, waitText, waitToast, within } from "./helpers.mjs";

// QA Round 1, C1: polls a <select>'s real <option> list for one whose
// visible text contains `text` — the concrete condition behind a fixed
// pause inserted to let an async version-list fetch populate options
// before `selectOptionContaining` reads them. Unlike waiting for a
// non-empty *value*, this is still correct even when no option is
// auto-selected (e.g. a Draft-only Recipe has no Active version yet).
// Re-resolves the <select> fresh on every poll rather than holding a
// single Element reference across the wait: selecting the Recipe just
// before this is called can itself re-render (and so recreate) the
// version <select>'s DOM node, which would otherwise make an
// already-resolved reference go stale mid-wait.
async function waitForOptionContaining(browser, container, selectorInContainer, text, { timeout = 5000 } = {}) {
  await browser.waitUntil(
    async () => {
      const sel = await container.$(selectorInContainer);
      if (!(await sel.isExisting())) return false;
      const optionTexts = await browser.execute((node) => Array.from(node.options).map((o) => o.text), sel);
      return optionTexts.some((t) => t.includes(text));
    },
    { timeout, timeoutMsg: `expected an <option> containing "${text}" to appear` },
  );
}

// QA Round 3, N3 item 4: same re-resolve-every-poll reasoning as
// waitForOptionContaining above, for the concrete condition behind
// golden-path.mjs's identically-named helper — a <select>'s real value
// is no longer the placeholder empty string.
async function waitForSelectValue(browser, container, selectorInContainer, { timeout = 5000 } = {}) {
  await browser.waitUntil(
    async () => {
      const sel = await container.$(selectorInContainer);
      if (!(await sel.isExisting())) return false;
      return (await sel.getValue()) !== "";
    },
    { timeout, timeoutMsg: "expected the <select> to auto-populate a non-empty value" },
  );
}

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
    await waitToast(browser, "Duplicate rows removed.");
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

    // QA Round 3, N3 item 5: the real discoverability fix — the Recipes
    // tab used to be two bare <select>s with no visible list at all, so
    // a first-time user had no way to find recipe.validate_and_release.
    // This asserts the real fix is visible using only visible text and
    // role (no test-ids), proving a user — not just this harness — can
    // find it: the Recipe row shows its own state and a plainly labeled
    // release action right on the row.
    const recipesList = await bottomPanel2.$(`.//table[@aria-label="Recipes list"]`);
    await recipesList.waitForExist({ timeout: 10000 });
    await waitText(recipesList, "td", "Dedupe Recipe");
    const draftRow = await recipesList.$(`.//tr[.//td[contains(., "Dedupe Recipe")]]`);
    await waitText(draftRow, "td", "Draft");
    await waitText(draftRow, "button", "Validate & Release");
    await recipesList.scrollIntoView();
    await screenshot(browser, "recipes-list-row-discoverable");

    const recipeSelect = await bottomPanel2.$('select[aria-label="Select recipe to apply"]');
    await selectOptionContaining(recipeSelect, "Dedupe Recipe");
    // QA Round 3, N3 item 4: now genuinely auto-selected — a freshly
    // selected Recipe with exactly one version (its own Draft, here)
    // has its lone version auto-selected the same way an Active one
    // already was, so this is a real non-empty-value wait again (C1's
    // usual replacement), not the "no auto-select happens yet" case a
    // prior version of this comment described.
    await waitForSelectValue(browser, bottomPanel2, 'select[aria-label="Recipe version"]');
    await bottomPanel2.scrollIntoView();
    await screenshot(browser, "recipe-draft-version-selected");
    await clickTestId(bottomPanel2, "recipe.validate_and_release");
    await waitToast(browser, "Recipe version released");
    await bottomPanel2.scrollIntoView();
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
    // Matched without the message's own embedded quote characters — see
    // additional-paths.mjs's identical comment on this exact gotcha.
    await waitToast(browser, "orders second target");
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
    await screenshot(browser, "recipe-apply-ready");
    await clickTestId(bottomPanel3, "recipe.apply");
    await waitToast(browser, "Recipe applied");
    await bottomPanel3.scrollIntoView();
    await screenshot(browser, "recipe-applied-dataset-d");
    console.log("Step 7 (apply_recipe -> new output Dataset D) OK.");
    passed++;

    // Step 8: dataset.generate_lineage_report on D, open it — the real
    // provenance chain (Table -> Dataset A -> Dataset B -> Snapshot ->
    // Recipe -> Dataset C -> Dataset D) is traceable end to end.
    datasetWorkspace = await within(browser, "Dataset Workspace");
    await clickTestId(datasetWorkspace, "dataset.generate_lineage_report");
    await waitToast(browser, "Lineage Report generated.");
    const bottomPanel4 = await within(browser, "Project Bottom Panel");
    await clickText(bottomPanel4, "button", "Dataset Reports");
    await waitText(bottomPanel4, "button", "Lineage:");
    await clickText(bottomPanel4, "button", "Lineage:");
    const reportViewer = await within(browser, "Report Viewer");
    await (await waitText(reportViewer, "h2", "Lineage Report")).scrollIntoView();
    // QA Round 1, C1: see golden-path.mjs's identical step for why —
    // the Lineage Graph's async node-name resolution (Stage 6 item 4's
    // own doc comment — now doubled, the graph and the details table
    // both resolve the same ids) can still be reflowing right after
    // scrollIntoView. The concrete condition behind the old fixed
    // settle pause: wait for a real node's name to actually resolve.
    // Checked via plain textContent, not a `waitText`/strict-selector
    // lookup — see golden-path.mjs's identical fix for why more than
    // one match (and a viewer-wide search) is expected here.
    const lineageGraphSvg = await reportViewer.$('[aria-label="Lineage Graph"]');
    await browser.waitUntil(async () => browser.execute((svg) => svg.textContent.includes("orders_messy"), lineageGraphSvg), {
      timeout: 10000,
      timeoutMsg: "expected a Lineage Graph node's real name to resolve",
    });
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
