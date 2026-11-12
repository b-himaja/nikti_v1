# Stage 5 — Investor-Grade UI Polish: Verification Report

Produced by Stage 5 item 10 ("Verification"), covering items 1-9. This
file is the deliverable the item's own task description requires: per-item
status/commit/evidence/files/spec citations, exact test totals and
commands, backend changes identified but not made, and remaining visual
debt ranked by demo visibility.

**Scope discipline, confirmed for every item below:** no command, IPC
signature, data-model, or backend behavior changed anywhere in Stage 5.
Every item is presentation-only — new or restyled components reading the
same data the existing commands already returned. The one exception that
needed a decision was Badge.tsx's `statusVariant()` (item 6/7), extended
to cover new closed-vocabulary strings using the app's own pre-existing
accent roles, not a new judgment scheme (see item 6 below).

## Items 1-9: status, evidence, files, spec citations

### Item 1 — Design tokens and shared component library
**Commit:** `bc2f057`. **Status:** done.
Introduced the full DataSutra token set (`styles/tokens.css`,
INSPECTION_REPORT_DESIGN_SPEC.md §6.3-6.7/§6.9/§6.10/§6.17, applied
app-wide per the spec's own framing of §6 as the shared visual
foundation) and the `components/ui/` library: `Button`, `Toolbar`,
`Panel`, `DataTable`, `Badge`/`StatusPill`/`TrustLabelPill`, `Notice`,
`EmptyState`, `FormField`, `Tabs`, `Toast`, `IdChip`. Fonts bundled
locally via `@fontsource/source-sans-3` and `@fontsource/jetbrains-mono`
(no CDN, no runtime network fetch — satisfies the task's local-first
rule). 9 new component test files, `ui.test.tsx` (9 tests).

### Item 2 — App shell and navigation
**Commit:** `90a6e51`. **Status:** done.
`components/AppShell.tsx`: persistent left nav rail (Tables/Projects/
Knowledge/Reports), the original status banner wording kept verbatim,
breadcrumbs derived from real `uiStore` state. `workspaces/
ReportsWorkspace.tsx` is an honest stub (see "Backend changes identified"
below — this is the one place Stage 5 found a real missing command).
Removed two redundant in-page nav buttons from `ProjectWorkspace.tsx`
now that the rail covers Tables/Projects/Knowledge. `AppShell.test.tsx`
(3 tests).

### Item 3 — Human labels, no debug output
**Commit:** `f3c5314`. **Status:** done.
Every interactive control across `Toolbar`, `DatasetWorkspace`,
`ProjectBottomPanel`, `PendingPlanPanel`, `ExportDatasetDialog`,
`EventLogReportsPanel`, `ValidationRulesetManager`,
`AnalysisRulesetManager`, `KnowledgeRepositoryBrowser`, `TableNavigator`,
`TableSummary` got a plain-language visible label, with the pre-polish
command name preserved as a stable `data-testid`. Command results now
surface through the new `Toast` system instead of a per-screen
`command: JSON` line. Local filesystem paths reduced to file names via a
`fileNameOf()` helper wherever a path could render verbatim.
`helpers.mjs` gained `byTestId`/`clickTestId`/`waitTestId` for the
WebDriver scripts. Two real defects this item's own WebDriver run found
and fixed: `ProjectWorkspace`'s "Open Validation Ruleset Manager" button
had no `data-testid` (ambiguous against the Dataset-level button with
the same text); `recipe-path.mjs` still matched the literal pre-polish
button text `"recipe.apply"` and the Stage 4B audit's own flagged
near-tautological `"Active" || "v1"` assertion (replaced with a real
check of the version `<select>`'s own selected-option text).

### Item 4 — Table Repository
**Commit:** `9b361a8`. **Status:** done. Spec: TABLE_REPOSITORY_DESIGN_
SPEC.md §3.8 (Main Table List minimum columns), §3.9 (Information
Inspector required sections).
The Main Table List now renders through `DataTable` with §3.8's minimum
columns (table_name, table_state, source_type, row_count, column_count,
created_at) instead of one flattened name string per row. View-switch
buttons became the shared `Tabs`. `TableSummary`/
`TableInformationInspector` wrap each §3.9 section in a `Panel` with
`StatusPill` for state and `IdChip` for every opaque id. New
`utils/format.ts` (`formatTimestamp`) replaced every raw epoch-millis
number with a human date, here and in `ProjectProperties`/
`ProjectBottomPanel`. A new app-wide `dl`/`dt`/`dd` grid rule in
`global.css` turns every existing definition list into an aligned
label/value layout (zero DOM changes, pure CSS).

### Item 5 — Inspection Report document rendering (highest visual priority)
**Commit:** `718031f`. **Status:** done. Spec: INSPECTION_REPORT_DESIGN_
SPEC.md §2 (all 20 sections), §4.6 (section order), §6.7 (section header
convention), §6.8 (Snapshot tiles), §6.13 (closed trust-label vocabulary).
New `components/shared/InspectionReportView.tsx` (586 lines) replaces the
generic indented-JSON dump with a real structured document: a Snapshot
tile grid, numbered section cards with the correct `TrustLabelPill` per
section (sourced directly from each section's own `sink.emit(...,
TrustLabel::X, ...)` call in the Rust engine — not guessed), per-column
`DataTable`s for every section that has one, a Column Cards grid, and a
Sampling Disclosure notice. Sections with no matching-dtype columns show
an honest "No … columns in this Table" state. The pre-existing
`ImportHealthNotice` (Stage 3 item 2) is preserved byte-for-byte so
`e2e/import-diagnostics.mjs` keeps matching it unchanged.
`InspectionReportView.test.tsx` (7 tests) proves real Snapshot numbers,
the closed vocabulary, real tables, Column Cards, the per-dtype empty
state, and the Sampling Disclosure — and that no raw JSON of any section
appears anywhere.

### Item 6 — Validation and Analysis flows
**Commit:** `9bb7965`. **Status:** done. Spec: VALIDATION_DESIGN_SPEC.md
§5.9-§5.14, ANALYSIS_DESIGN_SPEC.md §6.12-§6.16.
New `ValidationReportView.tsx` and `AnalysisReportView.tsx` give
Validation/Analysis Reports the same structured treatment: Execution
Summary, a summary tile grid, a real findings/procedure table (not the
backend's own pre-rendered plain-text `sections` fallback, which is
`format!()`/Rust-Debug text, not structured data), and Execution
Metadata. `FindingType` renders in §6.15's spaced-out vocabulary
("Association Candidate", never "AssociationCandidate"). A
`fatal_error`/`request_error` renders as a prominent `Notice` with no
results table beneath it, per §6.16. `Badge.tsx`'s `statusVariant()` is
extended to cover `RuleOutcome`/`Severity`/`OverallStatus`/
`ProcedureStatus`/`ExecutionStatus` — applying the app's own existing
accent roles (Oxide Red = error, Amber = technical warning, Muted Teal =
informational completion) to these closed-vocabulary strings, not a new
judgment scheme (every string was already a real value the backend
produced). Lineage/Comparison views moved from hand-rolled
`<table>`/`<dl>` to the shared `DataTable`/`Panel`; Lineage's Nodes list
now reads "Dataset: `<id>`" instead of raw `{"Dataset":"<id>"}`. The
shared Snapshot-tile/section-stack CSS was factored out of
`InspectionReportView.css` into `ReportDocument.css` so all three
structured views share one layout system. 10 new tests across the two
new view components.

### Item 7 — Ruleset Managers
**Commit:** `d83243e`. **Status:** done, with one explicit, checked gap
(see "Backend changes identified" below).
Rules/Procedures lists, Definition Validation diagnostics, and the
Create/Import/Export fieldsets now wrap in `Panel` cards; the
Validate/Release/New-Draft toolbar uses the shared `ui/Toolbar`; the
selected version's state shows as a `StatusPill` beside the version
picker (version badges, per the item's own wording); a rule's Severity
and each diagnostic's Level render as `StatusPill` badges.

### Item 8 — Knowledge Repository
**Commit:** `7050d51`. **Status:** done.
The three tabs' list/details layout moved from inline
`style={{display:"flex"}}` to the shared `.ui-columns` utility (item 4);
both panes wrap in `Panel`; every id renders through `IdChip`; each
version's state shows as a `StatusPill`.

### Item 9 — Empty states, errors, and loading
**Commit:** `0f35ef5`. **Status:** done.
`ProjectProperties`/`DatasetWorkspace`'s "nothing selected" states now
use the shared `EmptyState` (title + concrete next action, not just "No
data"). Every raw `<p role="alert">` (`ExportDatasetDialog`,
`ReportViewer`) now renders through `Notice`. Every bare "Loading…"
string gets a new shared `.ui-loading` secondary-text treatment (no
spinner/animation, per the task's own rule). The Knowledge Repository's
three list panels now show an honest "No … found." message instead of a
silently empty list.

## Backend changes identified but not made

Per the task's own rule ("If a UI change needs a backend change, stop
and list it"), two real gaps were found and deliberately not worked
around:

1. **Reports workspace / `list_visible_reports`** (item 2). The nav
   rail's "Reports" area has no backend command to list Reports across
   Projects/Tables — `ReportsWorkspace.tsx` is an honest `EmptyState`
   naming this gap rather than a browser built against fabricated or
   wrong data.
2. **Catalogue-driven dynamic parameter forms** (item 7).
   `FunctionCatalogueEntrySummary`/`AnalysisProcedureCatalogueEntrySummary`
   (`utils/ipc.ts`) expose only `function_id`/`display_name`/`category` —
   never a parameter schema — so the frontend has no way to know what
   fields a given function/procedure actually takes. Building a form that
   changes shape per function needs the catalogue command to return each
   function's parameter shape. The function/procedure picker stays
   reference-only; parameters stay a JSON textarea, exactly as Stage 2B's
   original implementation already documented as a deliberate, known
   limitation.

## Test totals and exact commands

```
cd src && source ~/.nvm/nvm.sh && nvm use default && npx tsc --noEmit
# clean, zero errors

cd src && source ~/.nvm/nvm.sh && nvm use default && npx vitest run
# Test Files  25 passed (25)
# Tests  138 passed (138)
```

WebDriver E2E (real built app, Xvfb, `tauri-driver` + WebKitWebDriver —
not mocked):
```
cd crates/nikti-app && cargo tauri build --debug
cd src && xvfb-run -a node e2e/golden-path.mjs         # 10/10 steps
cd src && xvfb-run -a node e2e/import-diagnostics.mjs  # PASSED
cd src && xvfb-run -a node e2e/additional-paths.mjs    # 5/5 paths
cd src && xvfb-run -a node e2e/recipe-path.mjs         # 8/8 steps
```
All four re-verified against a fresh build immediately before this
report was written. Full screenshot set (33 screenshots across all four
scripts, covering every `demo/DEMO_SCRIPT.md` step) refreshed in
`demo/screenshots/{golden-path,import-diagnostics,additional-paths,
recipe-path}/`. A representative before/after set (Table Repository
empty and populated, Inspection Report, Project Workspace with dataset,
Validation Report, Lineage Report) is in `demo/screenshots/polish/
{before,after}/` — `before/` pulled from `854ccb3` (the commit
immediately preceding Stage 5 item 1).

## Remaining visual debt, ranked by demo visibility

1. **Visual Output references in the Analysis Report (low).**
   `VisualOutputRef` is reference-only in the real backend (no chart data
   returned, just `{visual_type, reference}`) — rendered honestly as
   "Bar Chart — see reference" rather than a fabricated chart. A real
   chart render is out of scope without a backend change to return chart
   data.
2. **`CommandLayerCheck.tsx` (very low, not demo-visible).** Confirmed
   dead/orphaned — never imported anywhere in the app, unreachable from
   any real screen. Left untouched: Stage 5's "presentation only" scope
   doesn't license unrequested dead-code removal, and nothing in the demo
   path ever renders it. Noted here rather than silently deleted or
   silently ignored.
3. **Format Patterns / Whitespace & Hidden Characters sections (low).**
   The real backend computes less than the design spec's own example
   tables show (e.g. no per-pattern breakdown, no separate tab/newline/
   zero-width-space counts — only aggregate counts). The UI renders
   exactly what the backend returns, honestly, rather than fabricating
   the extra granularity the spec's illustrative example implies.
4. **Version dropdowns can't carry a colored badge inline (cosmetic,
   not fixable without replacing `<select>` with a custom listbox).**
   Native `<option>` elements cannot contain a styled `StatusPill`, so
   the version picker's own options stay plain text ("v1 — Active — 5
   rules"); the badge is shown immediately beside the dropdown instead
   (item 7). A custom listbox component would fix this but is a larger,
   out-of-scope redesign for a cosmetic gap.
5. **Minor native-dialog paths remain WebDriver-undrivable (not a
   visual defect).** Ruleset export/import file dialogs use
   `@tauri-apps/plugin-dialog` directly (same limitation noted in
   `additional-paths.mjs` since Stage 3) — these are exercised by
   command-layer Rust tests, not the WebDriver harness; nothing about
   Stage 5 changed this.
