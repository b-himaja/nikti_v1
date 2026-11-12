# Nikti Demo Script

For the investor demo (target: Nov 9). Updated through Stage 4A item 5 —
every step below, including the full Recipe path, has now been run end
to end through real WebDriver automation against the real built app
(not mocked, not a manual click-through claim) — see "Rehearsal status"
for the scripts and screenshots. Read `docs/PROTOTYPE_READINESS.md`
(Stage 1) first if you want the full picture of what's real versus not
yet built.

## Before the demo

1. `nvm use 24 && ./dev.sh` from the repo root (the system-default `node`
   here is too old for `vite`/`@tauri-apps/cli` — always activate a Node
   ≥20 first; there is no `.nvmrc` pinning this yet).
2. Have `demo/orders_messy.csv` (committed in this repo) ready to pick in
   the file dialog — this is the one file this script uses throughout.
3. **State resets on every restart.** Everything is in-memory (Phase 4
   persistence is deferred); the app shows a visible yellow banner
   saying so at all times. If anything gets into a confusing state mid-
   rehearsal, just relaunch — the seeded Validation and Analysis
   Rulesets reappear automatically on every startup.

## Click path (golden path — `src/e2e/golden-path.mjs`, 10/10 steps pass)

Screenshots: `demo/screenshots/golden-path/01` through `14`.

1. **Table Repository Workspace** (the default screen). Click
   `table.import` — a real native file dialog opens. Pick
   `demo/orders_messy.csv`. If you pick an `.xlsx`/`.xls` file instead,
   the app says so honestly ("Excel import is not available in this
   version") rather than attempting it.
   *Proves:* real file picker, real CSV parsing, content-addressed
   storage.
   (`01-table-repository-empty.png`, `02-table-imported.png`)
2. The new Table appears in the Table Navigator. Open its Reports tab —
   the **Inspection Report** is already there, generated automatically
   at import.
   *Proves:* Inspection is automatic and evidence-based. **Real
   finding, worth saying out loud if asked:** `demo/orders_messy.csv`'s
   194 data rows are all genuinely well-formed CSV — `import_health.rows_rejected`
   is honestly `0` for this file, and no "rows excluded" notice appears.
   The file's deliberate messiness is duplicate rows, implausible
   values and missing fields, never ragged/unparseable rows — see item
   2's own golden test below for the notice itself, proven against a
   file that actually has ragged rows.
   (`03-inspection-report-listed.png`, `04-inspection-report-open.png`)
3. Click `table.create_project_from_table`. This creates a Project and
   loads the Table in as a Dataset in one action, and navigates straight
   to the Project Workspace.
   *Proves:* Project creation + Table-to-Dataset hand-off.
   (`05-project-workspace-with-dataset.png`)
4. In the Dataset Workspace's `dataset.run_validation` panel, the
   **Validation Ruleset** dropdown already lists "Orders Quality Ruleset
   (Active)" — seeded at app startup. Select it; the **Version** dropdown
   auto-fills with its one Active version (5 rules, v1). Click
   `dataset.run_validation`.
   *Proves:* Validation is ruleset-driven with a real picker.
   (`06-validation-run.png`)
4b. In the `dataset.run_analysis` panel, select the seeded **"Orders
   Distribution Ruleset (Active)"** and click `dataset.run_analysis` —
   **before** the dedupe step below, on the original Dataset. This is
   deliberately out of the Stage 2B script's original order: running
   Analysis once now and once again after dedupe (step 7) is what gives
   step 9's Comparison two genuinely different real reports to diff,
   instead of two near-identical runs on the same data.
   (`07-analysis-run-before-dedupe.png`)
5. Open the Dataset Reports tab at the bottom of Project Workspace, open
   the resulting **Validation Report**. It genuinely shows rule failures
   — this CSV has a duplicate `order_id`, a non-numeric `amount`, an
   amount far outside the plausible range, and other deliberately messy
   values — each with a real failed-row count.
   (`08-dataset-reports-tab.png`, `09-validation-report-open.png`)
6. Run a transformation: click `dataset.transform.drop_duplicates`. The
   CSV has 6 deliberate exact-duplicate rows; this removes them, keeping
   the first occurrence of each and preserving row order, producing a
   new output Dataset (the original is never mutated in place — INV-003).
   (`10-dedupe-run.png`)
7. Run `dataset.run_analysis` again, now on the deduped Dataset — the
   second of the two comparable Analysis Reports.
   (`11-analysis-run-after-dedupe.png`)
8. Click `dataset.generate_lineage_report`, then open the **Lineage
   Report** from the Dataset Reports tab.
   *Proves:* the full provenance chain — Table → Dataset → Transformation
   → Report — is real and traceable end to end.
   (`12-lineage-report-open.png`)
9. Still in the Dataset Reports tab, tick the two **Analysis** reports
   (one from before dedupe, one after) and click **Compare Selected
   Reports**. A real **Comparison Report** opens, showing the structural
   diff between the two — e.g. "Scope resolved to 194 rows and 6
   columns" on one side vs. the deduped row count on the other. With
   fewer than two same-kind reports present, the button is disabled with
   an explicit message instead of silently doing nothing.
   *Proves:* INV-016 (same-type-only comparison) is enforced
   server-side, not just by the picker. This control exists in **both**
   the Table Repository's Reports tab (`EventLogReportsPanel.tsx`) and
   Project Workspace's Dataset Reports tab (`ProjectBottomPanel.tsx`) —
   the latter was a real gap this task's E2E run found and fixed (see
   Stage 3 item 1's report): the Compare feature originally existed only
   in the former, so it was unreachable from where Analysis/Validation
   reports actually appear during a real session.
   (`13-two-analysis-reports-selected.png`, `14-comparison-report-open.png`)

## Recipe path (`src/e2e/recipe-path.mjs`, 8/8 steps pass)

Separate from the golden path above — RECIPE_SYSTEM_DESIGN_SPEC.md
ch.3/4/6/10-11, built per ADR 0011's minimal subset (Promote → Duplicate
→ Validate/Release → Apply; no step-level Recipe editor in V1).
Screenshots: `demo/screenshots/recipe-path/01` through `12`.

1. Import `orders_messy.csv`, `table.create_project_from_table` —
   Dataset A active (same setup as the golden path).
   (`01-project-workspace-with-dataset-a.png`)
2. `dataset.transform.drop_duplicates` on Dataset A produces a new
   output Dataset B — this is the lineage that gets promoted.
   (`02-dataset-b-after-transform.png`)
3. In the Operation Log tab, name a Snapshot and click
   `project_operation_log.promote_to_recipe`. The system derives the
   real transformation lineage of Dataset B (one `DropDuplicates` step)
   into an immutable **Project Recipe Snapshot**, listed read-only
   right there with its real output-Dataset id.
   *Proves:* ch.3 promotion — lineage-derived, never a manually
   assembled log-entry range (the design the frozen spec explicitly
   discards).
   (`03-snapshot-promoted.png`)
4. `recipe.duplicate` on that Snapshot — the sole bridge to a
   **Reusable Recipe** (ch.4). Created as Draft, version `0.1.0`,
   `definition_status: pending_validation` — never hard-coded valid.
   (`04-recipe-duplicated.png`)
5. "Open Knowledge Repository" → Recipes tab → the new Recipe is really
   there, draft version `0.1.0` listed. View-only here per §11.4/§11.15
   rule 14 — no release or execution from the Knowledge Repository.
   (`05-knowledge-repository-recipes-tab.png`, `06-recipe-details-in-browser.png`)
6. Back in Project Workspace's Recipes tab, select the Recipe and its
   Draft version, click `recipe.validate_and_release`. The real
   definition check passes (one enabled step), and release renumbers
   the version `0.1.0` → `1.0.0` per Amendment 5 — real finding, fixed
   during this task: the renumbering wasn't implemented until this E2E
   run's own prep surfaced it against the frozen spec text.
   (`07-recipe-draft-version-selected.png`, `08-recipe-validated-and-released.png`)
7. `dataset.duplicate` on Dataset B produces Dataset C — a second,
   genuinely independent target for the Recipe (a different Dataset
   than the one that was promoted).
   (`09-dataset-c-second-target.png`)
8. `recipe.apply` — enabled only because the selected version is really
   Active (Draft/Superseded/Archived are blocked server-side, §10.2/
   §10.4) — applies the exact released version to Dataset C, producing
   a new output Dataset D. C itself is never mutated.
   (`10-recipe-apply-ready.png`, `11-recipe-applied-dataset-d.png`)
9. `dataset.generate_lineage_report` on D, opened. The full provenance
   chain — Table → Dataset A → Dataset B → Project Recipe Snapshot →
   Reusable Recipe → Dataset C → Dataset D — is real and traceable.
   (`12-lineage-report-open.png`)

**Explicitly deferred, named in ADR 0011, not silently missing:** a
step-level Reusable Recipe Editor (hand-authoring/reordering/disabling
steps — V1 only supports Promote → Duplicate → Release); the full §5.12
ten-diagnostic-type catalogue (only "has ≥1 enabled step" is checked);
multi-input Recipe steps (a lineage containing a join is blocked at
Duplicate with a diagnostic, not silently mis-bound — there is no real
multi-dataset transformation command yet to actually produce one);
Project Recipe Snapshot archive/restore.

## Importer diagnostics golden test (`src/e2e/import-diagnostics.mjs`)

Separate from the golden path above, since `orders_messy.csv` has no
malformed rows to demonstrate with (see step 2's note). Imports a small
dedicated fixture with one deliberately ragged row and proves: a plain-
language notice appears in the Inspection Report ("1 row(s) were
excluded as malformed/unreadable during import. First affected row
number(s): 3."), and the Table Event Log gets a real second, append-only
entry naming the same count and row number. Screenshots:
`demo/screenshots/import-diagnostics/01` through `03`.

## Additional live-authoring paths (`src/e2e/additional-paths.mjs`, 5/5 pass)

Not part of the main demo script, but real and demoable if there's time
or a specific question comes up. Screenshots:
`demo/screenshots/additional-paths/01` through `06`.

- **Author + release a Validation ruleset live, then run it.** From
  Project Workspace, "Open Validation Ruleset Manager" → `ruleset.create`
  → add a real rule from the 30-function catalogue → `ruleset.release`.
  The Version dropdown and Rules table update to show the new Active
  version immediately (a real bug this task's E2E run found and fixed —
  see below). Back in the Dataset Workspace, the newly-released ruleset
  is selectable and runs for real.
- **Knowledge Repository Browser's hand-offs.** "Open Knowledge
  Repository" → pick the authored ruleset → "knowledge.load_into_manager"
  opens the Validation Ruleset Manager with it preselected;
  "knowledge.load_into_run" instead preselects it in the Dataset
  Workspace's picker without executing anything.
- **Analysis Ruleset Manager from the Table Repository.** "Open
  Analysis Ruleset Manager" — deliberately the only entry point
  (ANALYSIS_DESIGN_SPEC.md §3.3/§3.4, INV-009's amendment): never
  reachable from Project/Dataset context, unlike Validation's Manager.

## What this demo does not show (say so plainly if asked)

- **Persistence** — everything is in-memory; a restart loses all data
  (the app says so in its banner).
- **Excel import** — CSV only.
- **Analysis Ruleset export/import** — Stage 2B item 6 built this for
  Validation only; Analysis has no export/import flow yet.
- **The Python sidecar** — dormant; every Analysis procedure runs
  natively today.
- **Archive/restore on Reports** — intentionally gated pending a real
  report-governance audit-event system (a deliberate design decision,
  not a bug).
- **Recipe step-level editing** — ADR 0011's minimal subset supports
  Promote → Duplicate → Validate/Release → Apply end to end (see the
  Recipe path above), but there is no UI to hand-author, reorder,
  enable/disable, or delete individual Recipe steps — a Recipe's steps
  come only from what was promoted. The full `docs/adr/0011-recipe-system-minimal-subset.md`
  names this and the other deferred pieces (full diagnostic catalogue,
  multi-input/join bindings, Snapshot archive/restore) explicitly.
- **Validation Ruleset export/import** works (Stage 2B item 6); Analysis
  Ruleset and Recipe export/import do not exist.

## Rehearsal status

**Real, click-driven, screenshotted evidence now exists** — the Stage
2A/2B limitation below is resolved. `webkit2gtk-driver` + `xvfb` (apt)
and `tauri-driver` (cargo) were installed (the sudo install needed an
interactive password this session couldn't supply; the project owner
ran it), and three WebDriver scripts drive the real built app
(`target/debug/nikti-app`, built via `cargo tauri build --debug`)
through a real (virtual) Xvfb display — never synthetic input to the
shared desktop:

- `src/e2e/golden-path.mjs` — 10/10 steps pass, 14 screenshots.
- `src/e2e/import-diagnostics.mjs` — passes, 3 screenshots.
- `src/e2e/additional-paths.mjs` — 5/5 paths pass, 6 screenshots.
- `src/e2e/recipe-path.mjs` (Stage 4A) — 8/8 steps pass, 12 screenshots.

Run any of them with `node e2e/<script>.mjs` from `src/` (after
`nvm use 24` and a fresh `cargo tauri build --debug` from
`crates/nikti-app/`).

**Two real defects were found and fixed while building the original
harness** (Stage 3 item 1 — each with its own commit and test; see git
log for "Stage 3 item 1 (defect found via real WebDriver run)"):
1. Navigating from Project Workspace to the Validation Ruleset Manager
   or Knowledge Repository Browser and back silently lost the active
   Dataset (no way to reselect it short of starting over from the Table
   Repository) — the Dataset now lives in `uiStore`, not component-local
   state that reset on remount.
2. `ruleset.release` succeeded for real but the Version dropdown never
   updated to show the new Active state — a `void`-returning command
   resolves to literal JSON `null` over real Tauri IPC, and the refresh
   was wrongly gated on `!== null`. Both the Validation and Analysis
   Ruleset Managers had this bug; both are fixed.

Both were caught only because the E2E run used the real app process and
real IPC round trip — no mocked unit test exercised either path this
way, which is exactly why this task's "mocked unit tests are not UI
evidence" rule mattered in practice, not just in principle.

**Stage 4A's own real finding** (found while preparing `recipe-path.mjs`,
by re-checking the frozen spec text against what had just been built,
not by the WebDriver run itself): Amendment 5's version-numbering
convention ("the first released version becomes `1.0.0`") was never
implemented — `release_recipe_version` only flipped `version_state`,
leaving a released version's number at its pre-release `0.1.0` forever.
Fixed with its own commit and a failing-before/passing-after test;
`08-recipe-validated-and-released.png` shows the real post-fix result
(`v1.0.0 — Active`).

**Older finding (Stage 2B), already fixed:** the first draft of
`demo/orders_messy.csv` had two rows (an unescaped comma inside a date
value, and a European-style decimal written without quoting) that broke
CSV parsing entirely rather than degrading gracefully. Both were fixed
in the committed file (proper quoting). Worth remembering if anyone
edits this CSV by hand later: a genuinely messy real-world file can
defeat the import pipeline this same way.

**Stage 5 — Investor-Grade UI Polish (items 1-10), complete.** Every
screen in this demo now runs through the DataSutra design system
(tokens, shared `components/ui/` library) instead of raw command
identifiers and indented-JSON dumps — the Inspection/Validation/Analysis
Report screenshots above are the real, current output, not a mockup. See
`docs/STAGE5_UI_POLISH_VERIFICATION.md` for the full per-item report
(commits, spec citations, backend gaps identified but not worked around,
and remaining visual debt ranked by demo visibility) and
`demo/screenshots/polish/{before,after}/` for a direct before/after
comparison.
