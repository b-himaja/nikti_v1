# Prototype Readiness Audit — Stage 1

Audited by running the actual app (not inferring from the test suite),
2026-10-26. Scope: establish, part by part, what genuinely works today
versus what is backend-only, frontend-only, stubbed, or absent — ahead
of a 5-day Stage-2 build sprint (days 2–6) for an investor demo.

## What I actually did

- Built and launched the real app: `./dev.sh` (`tauri dev`), which starts
  the Vite dev server and `cargo run`s `nikti-app`. First build compiled
  657 crates from scratch in 2m56s with **zero errors** (53 pre-existing
  warnings, none new). The window rendered — confirmed with a real
  screenshot of the Table Repository Workspace — and the process stayed
  alive (checked via `ps` after it had been running several minutes).
- Clicked one button via synthetic X input (`python-xlib`/XTest) and
  discovered the click landed on an unrelated window, not the Nikti
  window — this is the sandbox's real, shared X display (it's also
  running a second, independent VS Code/Claude Code session the user
  has open on an unrelated project, `legacy/datawrangler`). Rather than
  keep firing blind coordinate clicks at a desktop that isn't isolated
  to this task, I stopped interactive GUI driving after that one
  misfire and left the Nikti window running for the user to drive
  themselves. **Everything below that isn't the one confirmed
  screenshot is therefore static-code tracing (file:line cited) plus
  the real automated test suite (the actual command-layer Rust
  functions the Tauri IPC bridge calls, run for real, not mocked) —
  weaker than UI click-through, and I'm flagging it as such per your
  instructions, not presenting it as equivalent.**
- Ran `cargo test -p nikti-core --lib` (370 passed, 0 failed),
  `cargo test -p nikti-core --tests` (13 passed/3 intentionally-ignored
  invariant tests passed; **the one real integration test,
  `sidecar_handshake_heartbeat_and_clean_shutdown`, FAILED live** — see
  Part 15), `npm run test` in `src/` (58 passed), `npx tsc --noEmit`
  (clean).
- Read every file cited below myself for the commands/report-repository
  layer and the Toolbar; delegated the remaining 11 parts' static
  tracing to three parallel read-only agents, each of which re-grepped
  and re-read the actual files rather than taking my claims on faith —
  their citations are folded into the detail sections below.

## Summary table

| # | Part | Backend | Commands | Frontend | End-to-end | Blocker | Slice effort |
|---|---|---|---|---|---|---|---|
| 1 | File import | Partial (CSV real, Excel absent) | Real, no stub | Renders, but **non-functional** (hardcoded `""` URI, no file picker) | **No — breaks here first** | No file-picker UI | ~4h |
| 2 | Table Repository | Real | Real (`open_table` is a harmless unreached `todo!()`) | Real, full navigator | Yes | None material | 0h |
| 3 | Inspection | Automatic path real; manual re-inspect is `todo!()` | `inspect_table`/`route_table_inspection` **panic if called** | Button is live and enabled-by-state | Automatic: yes. Manual: **crashes** | Live `todo!()` behind an enabled button | ~3h |
| 4 | Report Repository/Viewer | Real (archive/restore intentionally gated, Phase 3) | `generate_comparison` name **mismatch**; archive/restore/list/load_table_as_dataset have no frontend wrapper | Viewer handles all 6 kinds | Inspection/Validation/Analysis/Audit: yes. Comparison: no (broken name). Archive/restore: no (by design) | Name-mismatch fix; rest is intentional | ~0.25h |
| 5 | Project Workspace | Real | Real | "Create Project" has **zero UI entry point**; `load_table_as_dataset` **fully unreachable** | Partial — only via Table Repository hand-off | No create-project control | ~2h |
| 6 | Transformation | Real, no "preview" concept anywhere (back or front) | Real | Real, applies immediately | Yes | None for a demo | 0h |
| 7 | Recipes | Promotion logic real but **wired to a different `todo!()` stub** | `promote_recipe` **panics**; apply/load real | Promote button hardcoded disabled (honest); apply/load real; no browse UI | Apply/load: yes. Promote: disabled, so not clickable, but live landmine if re-enabled | Stub mismatch | ~2h |
| 8 | Validation | Real runtime + storage; authoring methods exist on the type but **no command exposes them** | `run_validation_on_dataset` real; zero authoring/listing commands | Runtime Manager real but blind UUID text boxes; no Ruleset Manager screen at all | Only if you already know a raw ruleset/version UUID | No authoring or listing surface | ~4h (seeded approach) |
| 9 | Analysis | Same pattern as 8 | Same pattern as 8 | Same pattern as 8 | Same pattern as 8 | Same | ~4h (seeded approach) |
| 10 | Knowledge Repository browser | Repository exists | **Zero listing commands registered** | None | No | Complete gap, top to bottom | ~3h |
| 11 | Lineage Report | Real, correctly wired | Real, correctly named | Viewer real; **zero callers of the generator anywhere** | No — nothing triggers it | No button exists | ~1.5h |
| 12 | Comparison Report | Real | Real backend name | Wrapper calls the **wrong command name**; zero callers | No | Name fix + a trigger button | ~2h |
| 13 | Audit | (a) report type: real, automatic. (b) governance (archive/restore): intentionally gated | (a) works. (b) gated by design, tracked prerequisite | (a) viewable via ReportViewer. (b) no wrapper | (a) yes. (b) no, by design | None for (a); (b) is out of scope by design | 0h |
| 14 | Ruleset/Recipe import-export packages | **Does not exist anywhere** — zero hits for the concept | None | None | No | Not started | Cut from scope |
| 15 | Python sidecar | Skeleton real but **zero production callers**; `analyse_python` is `todo!()`; exception lists are empty by design; **handshake test fails live in this sandbox** (python3 here has neither `pyarrow` nor `nikti_sidecar` installed) | `analyse_python` panics if called, but nothing calls it | Wrapper exists, zero callers | No, and genuinely dormant, not reachable | Fully inert — not a demo risk, just not real | Cut from demo |

## Per-part detail

### 1 — File import → Table registration
**Backend:** `nikti_core::commands::import_table` (`crates/nikti-core/src/commands/commands.rs:128-138`) is real: `run_import_pipeline` (commands.rs:39-77) → `repositories::table_import::read_csv` (`crates/nikti-core/src/repositories/table_import.rs:124`). CSV only — no `.xlsx`/Excel handling anywhere in `repositories/`; `ImportSource`'s own doc comment (commands.rs:23-24) acknowledges this as a later-task gap, not an oversight. Registration (fingerprint, content-addressed Parquet, event log append, admin-state transition) is real (commands.rs:375-463).
**Tauri commands:** `import_table`, `reimport_table_as_new` — both wired to the real pipeline, no stub.
**Frontend:** `Toolbar.tsx:74` renders `table.import`, reachable from the live render tree — but it calls `importTableWorkspace("")`, a **hardcoded empty-string URI** (`Toolbar.tsx:74`). There is no `<input type="file">`, no `@tauri-apps/plugin-dialog` dependency, no native file dialog anywhere in `src/` (checked directly). Every click imports the same nonexistent path, by design — the code comment at `Toolbar.tsx:60-62` calls this "honest incompleteness... until a CSV-parsing pipeline exists" (the pipeline does now exist; the comment is slightly stale, but the practical result — always errors — is unchanged).
**This is where the golden path breaks first.** The backend can genuinely import a real CSV if given a real path; the UI has no way to produce one.

### 2 — Table Repository
Real end to end. `search_tables`, `clear_table_search`, `refresh_table_repository`, `open_table_readonly`, `open_table_information`, `open_table_dictionary`, `open_table_event_log`, `open_table_reports`, `table_allowed_actions`, `archive_table`, `restore_table`, `retry_table_availability_check` are all implemented and wired (commands.rs:168-533). `TableRepositoryWorkspace.tsx` renders `TableNavigator`, `TableSummary`, `TableInformationInspector`, `EventLogReportsPanel`, all driven by real calls. Only blemish: `open_table` (commands.rs:547-549) is `todo!()`, but nothing in the UI calls it — real screens use `openTableReadonly`/`openTableInformation` instead. Harmless.

### 3 — Inspection and Inspection Report
**Automatic path (import-time): real.** Inside `register_content_as_table` (commands.rs:425-461): `NativeInspectionEngine::inspect` → `NativeReportEngine::generate_inspection_report` → `ReportRepository::register_inspection_report`. An Inspection Report genuinely is generated and stored on every successful import.
**Manual re-inspect: a live crash risk.** `commands::inspect_table` (commands.rs:558-560) is `todo!()` — a documented "GENUINE GAP," not wiring debt. The registered Tauri command `inspect_table` and `route_table_inspection` (which just re-calls it, commands.rs:481-483) both reach this `todo!()`. **Critically, this is not dead code the way `open_table` is**: `Toolbar.tsx:134` renders an enabled-by-state `table.route_inspection` button that calls it directly. If a demo table's `allowed.route_inspection` is true and someone clicks it, the command panics. I did not trigger this live (it requires a Table to exist first, which Part 1's gap currently prevents through the UI alone), but a `todo!()` macro unconditionally panics — that part needs no further proof. I could not determine from static reading alone whether this would crash the whole native process or surface as a recoverable IPC error (Tauri's async-command dispatch typically catches a panicking task rather than killing the process, but I did not verify this specific case by actually triggering it) — flagging that as unverified rather than guessing.

### 4 — Report Repository and Report Viewer
**Backend:** real for Inspection/Validation/Analysis/Lineage/Comparison/Audit reads (`open_report`, commands.rs:245-269, exhaustively matches all 6 `ReportKind`s). `archive_report`/`restore_report` unconditionally return `CommandError::ReportGovernanceAuditNotImplemented` — intentional, from Phase 3 item 3, tracked in `SPEC_DIVERGENCES.md#RR-2` and `docs/adr/0010-persistence-layer-design.md`, not a new finding.
**Frontend:** `ReportViewer.tsx` renders all 6 kinds (lines 223-235, with an `assertNeverReportKind` exhaustiveness guard) and is reached from both real workspaces. But: `src/utils/ipc.ts:157` calls `invoke("generate_comparison", ...)` while the registered command is `generate_comparison_report` — a real name mismatch that would fail at runtime as "command not found." `archive_report`, `restore_report`, `list_archived_reports`, and `load_table_as_dataset` have **no wrapper function in `ipc.ts` at all**, confirmed by `grep -n "^export function" src/utils/ipc.ts` — unreachable from any frontend code, not just unused.

### 5 — Project Workspace
**Backend:** `create_project`, `create_project_from_table`, `load_table_into_project`, `run_validation_on_dataset`, `run_analysis_on_dataset` are all real.
**Frontend:** `ProjectWorkspace.tsx` renders `ProjectNavigator`, `DatasetWorkspace`, `ProjectProperties`, `PendingPlanPanel`, `ProjectBottomPanel` — all real. But: the only caller of `createProject` anywhere in `src/` is `CommandLayerCheck.tsx:20`, and that component **is never imported by `App.tsx`, `ProjectWorkspace.tsx`, or anything reachable from either** — dead code. The only real way a Project gets created in the live app is implicitly, via Table Repository's `table.create_project_from_table` button. `load_table_as_dataset` has zero callers and zero wrapper — `ProjectNavigator.tsx:29-37` and `uiStore.ts:30` both document this gap in comments. Dataset list (`ProjectNavigator.tsx:68-81`) and Operation Log view (`ProjectBottomPanel.tsx:64`, `ProjectProperties.tsx:30-31`) are real.

### 6 — Transformation
Real, immediate-apply only — there is no "preview" concept anywhere in the codebase (backend or frontend; grepped). `DatasetWorkspace.tsx:111-113` calls `transformDataset` directly and replaces the active Dataset in place on success. No UI for naming/choosing a distinct output Dataset from a transform (only `dataset.duplicate`, a separate action, lets the user name a new Dataset). Fine for a demo given INV-003 makes Datasets freely re-creatable/discardable.

### 7 — Recipes
**A genuine stub landmine, distinct from wiring debt.** The real promotion logic, `promote_operation_log_to_recipe` (`crates/nikti-core/src/commands/project_workspace.rs:592`), works. But the function the registered `promote_recipe` Tauri command actually calls is a **different function**, `commands::commands::promote_recipe` (commands.rs:680-682), which is `pub async fn promote_recipe(...) -> Result<Recipe, CommandError> { todo!() }`. Documented as a known signature-incompatibility gap (`RECIPE_SYSTEM_DESIGN_SPEC.md §10.16`, `SPEC_DIVERGENCES.md#R-1`), not new. `apply_recipe`/`load_recipe_into_project` are real and wired. Frontend: the "Promote to Recipe" button is **hardcoded `disabled`** with an honest explanatory `title` (`ProjectBottomPanel.tsx:76-78`) — so it cannot be clicked today, unlike Part 3's landmine. No Recipe management/browse screen exists anywhere.

### 8 — Validation: Ruleset Manager, Runtime Manager, Validation Report
**Backend:** `ValidationRuleset` (`types/validation_ruleset.rs`) has real authoring methods (`add_draft_version`/`activate_version`/`set_rules`) and real storage (`KnowledgeRepository::store_validation_ruleset`/`get`/`list`). **No Tauri command exposes any of this** — not authoring, not even listing. `run_validation_on_dataset` is real.
**Frontend:** No file or component named anything like a Ruleset Manager exists anywhere. `routeTableValidation`'s result (a navigation-target struct) only sets a status message (`Toolbar.tsx:142`) — there is nowhere for it to navigate to. The Runtime Manager (`DatasetWorkspace.tsx:150-159`) is real but is two plain text boxes for `ruleset_id`/`ruleset_version_id` — a user would have to already know raw UUIDs. Validation Report viewing is real (`ReportViewer.tsx` case `"Validation"`).

### 9 — Analysis: Ruleset Manager, Runtime Manager, Analysis Report
Identical pattern to Part 8 — `engines/analysis/mod.rs`, `types/analysis_ruleset.rs`, same `KnowledgeRepository` storage, same complete absence of an authoring or listing command, same blind-UUID Runtime Manager (`DatasetWorkspace.tsx:163-179`), same real report viewing (`ReportViewer.tsx` case `"Analysis"`).

### 10 — Knowledge Repository browser
Backend-only, with a real gap even at the backend-to-IPC boundary: none of `list_recipes`, `list_validation_rulesets`, `list_analysis_rulesets`, or any `get_*` equivalent appear among the 46 registered Tauri commands. No component named anything like a Knowledge Repository browser exists. This is the root cause of Parts 8/9's blind-UUID problem and Part 7's missing recipe browser.

### 11 — Lineage Report
Fully real on both ends — and still unreachable. `generate_lineage_report` is correctly registered and correctly named in `ipc.ts:152-153`. `ReportViewer.tsx` has a working `LineageContentView` (lines 160-212). But grepping all of `src/` for callers of the generator function finds **none** — no button, anywhere, triggers generation.

### 12 — Comparison Report
Same shape as Lineage, plus a genuine bug: `ipc.ts:157` calls `invoke("generate_comparison", {a, b})` against a backend registered as `generate_comparison_report` — wrong name, would fail at runtime if ever called. Also zero callers, same as Lineage. `ComparisonContentView` (`ReportViewer.tsx:57-130`) is real and would render a comparison once one existed.

### 13 — Audit
Two distinct things share this name. **(a) The Audit report type** (automatic transformation trail): real. `generate_and_register_audit_report` (`project_workspace.rs:403-459`) fires automatically, non-publicly, whenever a transformation or recipe runs (`project_workspace.rs:372`) — not a standalone command, an implicit side effect. Viewable via `ReportViewer.tsx` case `"Audit"`. **(b) Report Repository governance** (archive/restore audit events): intentionally gated, per Part 4 — not a new finding.

### 14 — Ruleset/Recipe import and export packages
Does not exist. Grepped `crates/` and `src/` for `ImportPackage|ExportPackage|RulesetPackage|RecipePackage` and equivalents — zero hits, in either direction. This is a feature that has not been started, not one with partial wiring.

### 15 — Python sidecar path
Confirmed dormant, and confirmed dormant **live**, not just by reading code. `SidecarSupervisor::spawn` (`sidecar/supervisor.rs:45-59`) is a real `std::process::Command` + Arrow-IPC implementation, but has zero production call sites — only exercised by one integration test. `commands::analyse_python` (commands.rs:596-602) is `todo!()`; its Tauri wrapper calls it unconditionally, so invoking it would panic — but nothing in the frontend ever calls it (`analysePython` in `ipc.ts` has zero callers), so this landmine, unlike Part 3's, is not reachable from the live UI at all. `PYTHON_BACKED_PROCEDURES`/`PYTHON_BACKED_OPERATIONS` are both explicitly empty `&[]` by design (ADR 0006/0007 — every current procedure has a native equivalent). The Python package itself (`sidecar/nikti_sidecar/main.py`) is an explicit skeleton (its own docstring says so) — handshake/heartbeat/shutdown only, no compute.
**Live-verified:** I ran the repo's one existing sidecar test, `sidecar_handshake_heartbeat_and_clean_shutdown`. It **failed in this sandbox**:
```
thread 'sidecar_handshake_heartbeat_and_clean_shutdown' panicked at crates/nikti-core/tests/sidecar_supervisor.rs:19:10:
sidecar should spawn and complete the Arrow IPC handshake: Arrow(IoError("failed to fill whole buffer", ...))
```
Root cause, confirmed directly: `python3` on this machine's `PATH` resolves to an unrelated virtualenv that has neither `pyarrow` nor the `nikti_sidecar` package installed (`python3 -m nikti_sidecar.main` fails immediately with `ModuleNotFoundError: No module named 'pyarrow'`). Not a code defect — an environment-setup gap. Not demo-relevant either way, since nothing routes to this path today.

## Golden path check

Attempted: import → Table → Inspection Report → load into Project →
Validation → Validation Report → transformation → Lineage Report, using
only what's reachable in the running app.

**It breaks at step 1.** The only import control calls the backend with
a hardcoded empty-string file path; there is no file picker anywhere in
the frontend. Every later step in the chain (automatic Inspection,
Project hand-off, Validation run, Transformation, Lineage generation)
has a real, working backend — confirmed independently by the static
trace above and, for Inspection/Validation/Transformation specifically,
by the passing `commands_delegation_tests.rs`/`import_flow_tests.rs`/
`transform_flow_tests.rs`/`report_lineage_tests.rs` suites — but I could
not drive any of it through the actual running UI, because nothing
after step 1 is reachable without a real Table existing first, and step
1 cannot produce one as built.

## Demo data

No sample dataset exists anywhere in the repository (checked — every
`.csv` hit in the tree belongs to the unrelated `legacy/datawrangler`
Python venv's third-party packages, not to Nikti itself). Proposed (not
created, per instructions): a small orders CSV — ~200 rows, deliberately
including a handful of exact-duplicate rows, missing values concentrated
in one optional column, one numeric column with values stored as
strings for a few rows, a couple of inconsistent date formats, and one
clear numeric outlier. This single file would exercise Inspection's
missing-value/type profiling, a Validation rule (duplicate / missing
check), an Analysis procedure (outlier or aggregate), and a
Transformation (dedupe or type-coercion) in one pass.

## Seed content needed

Since no Ruleset authoring UI exists (Parts 8–9) and no Knowledge
Repository browser exists (Part 10), at least one Validation Ruleset and
one Analysis Ruleset must be constructed directly via the real
`ValidationRuleset`/`AnalysisRuleset` authoring methods and inserted
into the in-memory `KnowledgeRepository` at app startup (in `main.rs`'s
`.setup()`), with their ids surfaced somewhere in the UI — there is
currently no other way for a demo operator to produce or discover one.

## Build and run

`./dev.sh` from the repo root. Requires: `nvm` with Node ≥20 active
(the shell's system-default `node` here is v12.22.9, far too old for
`vite`^5/`@tauri-apps/cli`^2 — no `.nvmrc` exists anywhere in the repo
to pin this, so I had to discover and work around it manually with
`nvm use 24`); `webkit2gtk-4.1`/GTK3 present (confirmed via `ldconfig`);
an X display (confirmed reachable). First build: 657 crates, 2m56s,
**zero errors**. Subsequent `cargo check`-only runs are seconds, not
minutes — only a first-ever `cargo run` in dev profile pays the full
cost. Clean launch confirmed with a real screenshot of the rendered
Table Repository Workspace.

## Stability risks

1. **`table.route_inspection` is a live, enabled-by-state button wired
   directly to a `todo!()`.** This is the single highest demo-crash risk
   found — unlike every other stub identified, it sits behind a button a
   demo operator could plausibly click with no special setup, the moment
   a Table exists. Recommend disabling it with an honest "not yet
   available" message (same pattern already used for the Promote-to-
   Recipe and Data-Dictionary buttons) before any live demo, even though
   fixing the stub properly is out of this audit's scope.
2. `promote_recipe` is the same class of landmine but currently
   unreachable (button hardcoded disabled) — safe today, but a risk if
   anyone re-enables it without also fixing the handler.
3. `analyse_python`/`inspect_table`-via-`open_table` are `todo!()` too,
   but confirmed to have zero live UI callers — essentially no risk.
4. The Python sidecar cannot even complete its handshake in this sandbox
   (missing `pyarrow`); if a demo machine's `python3` has the same gap
   it would only matter if something is later wired to call it, which
   nothing currently is.

## Recommended Stage 2 build order (clusters, 5-day budget = ~40
agent-hours)

1. **Unblock the golden path (do first — everything else is dead
   weight without it):** real file-picker for `table.import`/
   `reimport_as_new` (~4h); fix the `generate_comparison` name typo
   (~0.25h); add a "Create Project" button + wire `load_table_as_dataset`
   (~2h). **Subtotal ~6.25h.**
2. **Remove the stability risk:** implement `inspect_table` for real
   (reuse the same `NativeInspectionEngine`/`NativeReportEngine` call
   sequence already proven at import time) or disable its button with an
   honest message (~3h). Fix `promote_recipe`'s signature mismatch and
   re-enable its button (~2h). **Subtotal ~5h.**
3. **Make Validation/Analysis demoable without building real authoring
   UIs:** seed 1 Ruleset of each kind at startup, add the minimal
   `list_validation_rulesets`/`list_analysis_rulesets` commands plus a
   simple id-picker in place of the blind text boxes (~4h each, ~8h
   total), reuse the same list commands for a bare-bones Knowledge
   Repository browser (~3h). **Subtotal ~11h.**
4. **Surface the reports nothing currently triggers:** a
   "Generate Lineage Report" button (~1.5h) and a "Compare Reports"
   button/picker (~2h, shares the Part 1 name fix already done in
   cluster 1). **Subtotal ~3.5h.**
5. **Demo rehearsal buffer:** build the real messy demo CSV, run the
   full golden path start to finish, fix whatever the rehearsal turns
   up. **Budget ~6h.**

**Total: ~31.75h against a ~40h budget — ~8h of slack.** Cut first if
the budget tightens further: cluster 4 (Lineage/Comparison triggers) —
both reports are real and viewable if something else ever populates
them, so this is presentation polish, not a capability gap, unlike
clusters 1–3. Parts 14 (import/export packages) and real sidecar compute
(Part 15) are already excluded from this plan — both are multi-day,
from-scratch features, not demo-week scope.

## What I could not verify

- Whether a panicking async Tauri command crashes the whole native
  process or surfaces as a recoverable IPC error — I did not trigger
  `inspect_table`'s `todo!()` live (it requires a Table to already exist,
  which Part 1's gap prevents through the UI). Treat Stability Risk #1
  as confirmed-will-panic, severity-unconfirmed.
- Any genuine click-through evidence beyond the one launch screenshot —
  stopped after one misdirected click revealed this is a real, shared
  desktop with another unrelated session open on it, not an isolated
  sandbox. Left the Nikti window running for direct inspection.
- Excel import support was checked by absence (no `.xlsx` handling
  found anywhere), not by attempting one and watching it fail, since no
  file can currently reach the import pipeline through the UI at all.
