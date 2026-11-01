# Nikti Demo Script

For the investor demo (target: Nov 9). Updated through Stage 2B item 9 —
read `docs/PROTOTYPE_READINESS.md` (Stage 1) first if you want the full
picture of what's real versus not yet built.

## Before the demo

1. `nvm use 24 && ./dev.sh` from the repo root (the system-default `node`
   here is too old for `vite`/`@tauri-apps/cli` — always activate a Node
   ≥20 first; there is no `.nvmrc` pinning this yet).
2. Have `demo/orders_messy.csv` (committed in this repo) ready to pick in
   the file dialog — this is the one file this script uses throughout.
3. **State resets on every restart.** Everything is in-memory (Phase 4
   persistence is deferred); the app now shows a visible yellow banner
   saying so at all times. If anything gets into a confusing state mid-
   rehearsal, just relaunch — the seeded Validation Ruleset reappears
   automatically on every startup.

## Click path

1. **Table Repository Workspace** (the default screen). Click
   `table.import` — a real native file dialog opens. Pick
   `demo/orders_messy.csv`. If you pick an `.xlsx`/`.xls` file instead,
   the app says so honestly ("Excel import is not available in this
   version") rather than attempting it.
   *Proves:* real file picker, real CSV parsing, content-addressed
   storage, no more hardcoded empty-path button.
2. The new Table appears in the Table Navigator. Open its Reports tab —
   the **Inspection Report** is already there, generated automatically at
   import (not a separate step you trigger).
   *Proves:* Inspection is automatic and evidence-based; the report will
   show the real completeness/duplicate/type issues this CSV was built
   to contain.
3. Click `table.create_project_from_table`. This creates a Project and
   loads the Table in as a Dataset in one action, and navigates straight
   to the Project Workspace.
   *Proves:* Project creation + Table-to-Dataset hand-off through real,
   visible UI controls — no manual "create project" step needed.
4. In the Dataset Workspace's `dataset.run_validation` panel, the
   **Validation Ruleset** dropdown already lists "Orders Quality Ruleset
   (Active)" — seeded at app startup through the real authoring API,
   since no Ruleset Manager exists yet for a demo operator to build one
   live. Select it; the **Version** dropdown auto-fills with its one
   Active version (5 rules, v1). Click `dataset.run_validation`.
   *Proves:* Validation is ruleset-driven with a real picker, not blind
   UUID text boxes.
5. Open the resulting **Validation Report** (via the Dataset Reports tab
   at the bottom of Project Workspace). It genuinely shows rule failures
   — the CSV has a duplicate `order_id`, a non-numeric `amount`, an
   amount far outside the plausible range, and other deliberately messy
   values — each with a real failed-row count, not a clean pass.
6. Run a transformation: click `dataset.transform.drop_duplicates`. The
   CSV has 6 deliberate exact-duplicate rows; this removes them, keeping
   the first occurrence of each and preserving row order, producing a new
   output Dataset (the original is never mutated in place — INV-003).
7. In the `dataset.run_analysis` panel, the **Analysis Ruleset** dropdown
   lists "Orders Distribution Ruleset (Active)" (seeded the same way as
   Validation's, v1, 3 procedures + the always-present AP-001). Select
   it, the Version dropdown auto-fills, click `dataset.run_analysis`, open
   the **Analysis Report**. It shows a real distribution/outlier read on
   `amount`, column properties, and the average amount by `status`.
8. Click `dataset.generate_lineage_report` on the transformed Dataset,
   then open the **Lineage Report** from the Dataset Reports tab.
   *Proves:* the full provenance chain — Table → Dataset → Transformation
   → Report — is real and traceable end to end.
9. Back on the original Table's **Reports** tab, run `dataset.run_analysis`
   a second time — once on the Dataset from before step 6's dedupe, once
   after — so two real **Analysis Reports** of the same kind exist. Tick
   both in the Reports list and click **Compare Selected Reports**. A real
   **Comparison Report** is generated and opens in the Report Viewer,
   showing the structural diff between the two (e.g. the average `amount`
   by `status` shifting once duplicates are removed). With only one report
   of a kind present, the button is disabled with an explicit message
   instead of silently doing nothing.
   *Proves:* INV-016 (same-type-only comparison) is enforced server-side,
   not just by the picker — and the whole Comparison Report flow, which
   previously had a real backend command with zero UI caller, is now
   reachable end to end.

## What this demo does not show (say so plainly if asked)

- **Live Analysis Ruleset authoring, optionally** — the seeded "Orders
  Distribution Ruleset" used in the main path is still pre-seeded at
  startup for speed, but a real, minimal **Analysis Ruleset Manager** now
  exists (mirrors the Validation Ruleset Manager): from the **Table
  Repository Workspace**, click "Open Analysis Ruleset Manager" to
  create a ruleset, add/edit/delete/enable-disable real procedures from
  the 19-procedure catalogue (AP-001 through AP-019), validate the
  definition, and release a version — all server-enforced (an Active
  version cannot be edited in place; release is blocked while
  definition errors exist). Deliberately reachable only from the Table
  Repository, never from Project/Dataset context — ANALYSIS_DESIGN_SPEC.md
  §3.3/§3.4 and INV-009's amendment keep Analysis authoring there, unlike
  Validation.
- **Ruleset/Recipe export/import for Analysis** — item 6 built this for
  Validation only; Analysis has no export/import flow yet.
- **Excel import** — CSV only.
- **Persistence** — everything is in-memory; a restart loses all data
  (the app says so in its banner).
- **The Python sidecar** — dormant; every Analysis procedure runs
  natively today.
- **Archive/restore on Reports** — intentionally gated pending a real
  audit-event system (a deliberate design decision, not a bug).
- **Recipe promotion/Apply Recipe** — the frozen spec (ch. 2-5, 10-11)
  defines a full two-object model (immutable Project Recipe Snapshot +
  versioned, binding-based Reusable Recipe) that the current `Recipe`
  type does not implement at all (it's a single flat, directly-editable
  object with raw steps). This is a real object-model build, not a
  signature fix; `promote_recipe` still returns an honest "not available
  yet" error if attempted, never a crash.

## Rehearsal status

The full path above (import → Inspection Report → create Project from
Table → Validation with the real seeded ruleset → Validation Report with
real rule failures → a transformation → Lineage Report) was run against
the real, committed `demo/orders_messy.csv`, end to end, through the real
command layer — not mocked. See
`crates/nikti-app/src/golden_path_rehearsal_tests.rs`
(`golden_path_import_through_lineage_report_against_the_real_demo_csv`),
which passes.

**What this does not include:** live, click-driven UI screenshots. An
isolated `Xephyr :99` display was set up specifically so synthetic input
would never touch the real desktop, but Auto Mode's own permission
classifier blocked sending synthetic mouse input even there ("Interfere
With Workloads"). The one screenshot that *was* taken (the app launching
cleanly on `:99`) is in the Stage 2A report. A live, operator-driven
run-through on the actual demo machine before Nov 9 is still recommended
— this rehearsal proves the backend path is genuinely sound, not that
every click lands exactly where expected on screen.

**Real finding from this rehearsal, already fixed:** the first draft of
`demo/orders_messy.csv` had two rows (an unescaped comma inside a date
value, and a European-style decimal written without quoting) that broke
CSV parsing entirely rather than degrading gracefully — Polars' default
`truncate_ragged_lines=false` rejects a row with more fields than the
header outright; it does not silently tolerate it the way a single bad
*value* in an otherwise well-shaped row does. Both were fixed in the
committed file (proper quoting). Worth remembering if anyone edits this
CSV by hand later: a genuinely messy real-world file can defeat the
import pipeline this same way, and that failure mode is a real
difference from "a cell has a weird value."
