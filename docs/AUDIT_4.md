# Stage 4B — Independent Read-Only Audit

Auditor: an independent instance with no authorship stake in the prior work,
operating strictly read-only against the repository except for this one file.
Audited commit: `331797f` (HEAD, "Stage 4A item 5: real WebDriver proof of the
full Recipe path"). Stage boundary used throughout: `d2aa910` ("Stage 2A item
6: demo data, demo script, prototype-data banner, rehearsal") is the last
commit of Stage 2A; everything after it through `331797f` is Stage 2B/3/4A.

All findings below were produced by reading the referenced files and running
the referenced commands myself, in this environment, during this session. No
prior completion report, summary, or audit was consulted or found in the
repository; none should be treated as evidence for anything stated here.

---

## Summary table

| # | Check | Status | Evidence pointer | Severity |
|---|---|---|---|---|
| 1 | Test-only import hook is release-inert | **False** | `crates/nikti-app/src/ipc_commands.rs:78-81`, `main.rs:144` — no `cfg`/feature gate at all | **Demo-blocking** (trust claim is false; low exploit impact) |
| 2 | Validation Ruleset Manager server-side enforcement | **Verified** | `validation_ruleset_manager_tests.rs` (9/9 pass) | — |
| 3 | Analysis Ruleset Manager / AP-001 enforcement | **Verified** | `analysis_ruleset_tests.rs`, `analysis_ruleset_manager_tests.rs` (21/21 pass); entry point confirmed Table-Repository-only | — |
| 4 | Export/import tamper + conflict-mode testing | **Partly** | `validation_ruleset_import_export_tests.rs` (9/9 pass); real UI exists (`ValidationRulesetManager.tsx`), but zero E2E coverage (honestly disclosed in `additional-paths.mjs`) | Should-fix |
| 5 | Importer exclusions (ragged rows, logs, counts) | **Verified** | `table_import_tests.rs` (15/15 pass); event log + report wiring in `table_workspace.rs:433-446` | — |
| 6 | DropDuplicates (new Dataset, deterministic, logged, spec gap) | **Verified** | `record_ops.rs:165-169`, `project_workspace.rs:346-384`; 50/50 identical runs observed | — |
| 7 | Seeded rulesets go through real authoring/validation | **Verified** | `seed_data.rs` tests (5/5 pass) | — |
| 8 | Panic landmines in registered commands | **Partly** | `todo!()` present but structurally unreachable (sole trait defaults, always overridden); scattered `unwrap()`/`expect()` reviewed, all guarded or internally-safe at sites checked; scan not exhaustive | Should-fix (tracking only) |
| 9 | E2E honesty (4 scripts) vs. screenshots | **Partly** | Most assertions are real; one near-tautological OR assertion found (`additional-paths.mjs:58`); export/import round-trip has no E2E proof at all | Should-fix |
| 10 | Evidence rules (banned vocabulary, same-kind comparison) | **Verified** | banned-word tests 3/3 pass; `report.rs:719-747` is the sole choke point, enforced server-side, tests 8/8 pass | — |
| 11 | Invariant regression since Stage 2A | **Verified** (no regression found) | `tests/invariants.rs` diff is a justified rewrite (API replaced per ADR 0011), not a weakening; INV-009/011/016 spot-checked directly | — |
| 12 | Test integrity (no deletions/weakenings) + totals | **Verified** | No test files deleted; one test removed is tied 1:1 to a retired stub API, documented in-file. Full totals below. | — |

---

## 1. Test-only import hook (`e2e_test_only_import_path`)

**Claim under test:** cannot be activated in a release build; gating is compile-time.

**What I read:**
- `crates/nikti-app/src/ipc_commands.rs:78-81`:
  ```rust
  #[tauri::command]
  pub async fn e2e_test_only_import_path() -> Option<String> {
      std::env::var("NIKTI_E2E_IMPORT_PATH").ok()
  }
  ```
  No `#[cfg(debug_assertions)]`, no `#[cfg(feature = ...)]`, no attribute of any
  kind beyond `#[tauri::command]`.
- `crates/nikti-app/src/main.rs:144`: the command is registered unconditionally
  inside the single `generate_handler!` list used for every build profile —
  there is no `#[cfg(not(debug_assertions))]` branch around it, and no feature
  flag in `crates/nikti-app/Cargo.toml` or `crates/nikti-core/Cargo.toml`
  (`grep -n "feature\|e2e" crates/nikti-app/Cargo.toml crates/nikti-core/Cargo.toml`
  returned only unrelated `tauri`/`strum` feature lines).
- `src/components/table-workspace/Toolbar.tsx:97-101`: the frontend calls
  `e2eTestOnlyImportPath()` **unconditionally on every click** of the import
  button, in every build, falling back to the native dialog only if the env
  var is unset:
  ```ts
  async function pickImportPath(): Promise<string | null> {
    const testPath = await e2eTestOnlyImportPath();
    if (testPath) return testPath;
    return pickDataFilePath();
  }
  ```

**What this means:** the gating the doc comments describe ("never reachable
in a normal run — the env var is never set outside that harness") is real in
practice only because nobody sets `NIKTI_E2E_IMPORT_PATH` when running the
shipped app — it is **not enforced by the compiler or the build profile** the
way the task explicitly asked me to check. A release binary launched with
`NIKTI_E2E_IMPORT_PATH=/some/path` will skip the native file dialog exactly
as in test mode. This is a real, if low-severity, gap between the claim ("the
one test-only escape hatch... gated on an environment variable... never
reachable in a normal run") and the mechanism actually used (an env-var check
with no compile-time backstop).

**Commands run:**
```
grep -rn "e2e_test_only_import_path" --include="*.rs" --include="*.ts" --include="*.tsx" .
grep -n "cfg" crates/nikti-app/src/ipc_commands.rs crates/nikti-app/src/main.rs
grep -n "feature\|e2e" crates/nikti-app/Cargo.toml crates/nikti-core/Cargo.toml
```
I attempted `cargo build --release -p nikti-app` to empirically confirm the
symbol survives a release build; the build was still running when its
background timeout fired and it was killed (exit 143) before completing — I
did not get a release binary to invoke directly. The finding above rests on
source-level evidence only (absence of any `cfg`/feature gate), which I
consider sufficient to answer the specific question asked ("check that the
gating is compile-time") — it is not compile-time gating, full stop,
independent of what a release binary would do at runtime.

**Severity:** Demo-blocking as a *trust* issue (the claim is false), low as a
*security* issue (requires launching the binary from a shell with a crafted
env var — not a remote/network vector, and does not touch Table immutability
or any evidence object).

---

## 2. Validation Ruleset Manager — server-side enforcement

Read: `crates/nikti-core/src/commands/validation_ruleset_manager.rs`,
`crates/nikti-core/src/types/validation_ruleset.rs:430-760`,
`crates/nikti-core/src/commands/validation_ruleset_manager_tests.rs`.

Enforcement lives at the **type** layer, not just the command layer:
- `ValidationRulesetVersion::set_rules` (validation_ruleset.rs:589-597) refuses
  any non-Draft version with `ValidationRulesetError::VersionNotEditable`.
- `ValidationRuleset::activate_version` (validation_ruleset.rs:727-754) refuses
  non-Draft versions (`OnlyDraftVersionsCanActivate`) and refuses activation
  when `definition_status == DefinitionStatus::Invalid`
  (`DefinitionInvalid`).
- `create_new_draft_validation_ruleset_version` always copies rules into a
  **new** Draft version; the original Active version is never touched.
- No code path in `validation_ruleset_manager.rs` calls `validate_table` or
  any validation-engine entry point — the Manager only reads/writes Ruleset
  state, never executes.

**Command run:**
```
cargo test -p nikti-core --lib validation_ruleset_manager_tests
```
**Output:** `test result: ok. 9 passed; 0 failed`, including
`an_active_released_version_cannot_be_edited_in_place_server_side_enforced`
and `release_blocks_when_definition_has_errors_and_succeeds_once_fixed`, both
of which call the commands directly (bypassing any UI) and assert on the
returned `CommandError`.

Required rule fields per `docs/specs/VALIDATION_DESIGN_SPEC.md:137`
(`rule_id, rule_instance_id, rule_name, rule_type, enabled, severity, target,
parameters, null_policy, failure_message_template`) are all present on
`ValidationRule` (rule_type is carried via the tagged `ValidationFunctionParams`
enum rather than a separate string field — confirmed via
`rules[0].function_id()` in the test file, which already derives it).
Group/display-order/tags/corrective-note are honestly scoped out in the
module's own doc comment as a disclosed simplification, consistent with the
spec's "optional" classification for those fields.

**Status: Verified.**

---

## 3. Analysis Ruleset Manager / AP-001

Read: `crates/nikti-core/src/types/analysis_ruleset.rs:565-601`,
`crates/nikti-core/src/types/analysis_ruleset_tests.rs`,
`crates/nikti-core/src/commands/analysis_ruleset_manager_tests.rs`.

`normalize_procedures` (analysis_ruleset.rs:582-601) is called from both
`AnalysisRulesetVersion::new` and `set_procedures` — there is no code path
that constructs or edits a version's procedure list without going through it.
It:
- Returns `Ap001CannotBeDisabled` if AP-001 is present but `enabled() == false`.
- Returns `DuplicateAp001` if more than one AP-001 entry is submitted.
- **Silently re-inserts** a fresh, enabled AP-001 if the submitted list omits
  it entirely — i.e. "deleting" AP-001 is structurally impossible; the test
  `ap001_cannot_be_deleted_via_set_procedures` proves the delete attempt
  results in AP-001 reappearing, never in an error and never in its absence.

Entry point: I grepped the frontend for every caller of ruleset-authoring
commands. `create_analysis_ruleset`/`AnalysisRulesetManager.tsx` are wired
only from `TableRepositoryWorkspace.tsx`. `DatasetWorkspace.tsx` (Project
context) only calls `runAnalysisOnDataset` — it has no authoring entry point
at all, matching `ANALYSIS_DESIGN_SPEC.md §3.4`'s and CLAUDE.md's amendment
log's explicit statement that Analysis was deliberately *not* widened the
way Validation was.

**Command run:**
```
cargo test -p nikti-core --lib analysis_ruleset
```
**Output:** `test result: ok. 21 passed; 0 failed`, including
`ap001_cannot_be_constructed_disabled`, `ap001_cannot_be_deleted_via_set_procedures`,
`an_active_released_version_cannot_be_edited_in_place_server_side_enforced`.

**Status: Verified.**

---

## 4. Export/import (.nikti-vruleset)

Read: `crates/nikti-core/src/commands/validation_ruleset_import_export.rs`,
`..._tests.rs`, `src/workspaces/ValidationRulesetManager.tsx:268-293` (export)
and `:180-250` (import), `src/e2e/additional-paths.mjs:1-20`.

**Package integrity:** `compute_package_hash` (import_export.rs:74-84) hashes
`ruleset_id || ruleset_name || serde_json(versions)`. Any manifest field that
participates in the hash is covered by the hash-tamper test; I confirmed this
by reading `validate_package_envelope` (import_export.rs:114-126), which
recomputes and compares the hash on every import, rejecting any mismatch with
`CommandError::InvalidPackage` before any repository write. The existing test
`a_tampered_package_hash_is_rejected_and_nothing_is_imported` tampers
`manifest.ruleset_name` specifically; it did not individually re-tamper every
other field, but since all of them (`ruleset_id`, `ruleset_name`, and the full
`versions` payload) feed the same hash, the mechanism generalizes — I did not
hand-tamper each field myself but verified the hash construction covers them.

**Conflict modes:** all three (`NewRuleset`, `NewVersion`, `Duplicate`) have
dedicated tests, including the actually-adversarial case
(`new_ruleset_mode_is_rejected_server_side_when_the_ruleset_id_already_exists_even_if_the_ui_tried_it_anyway`)
proving the mode check is enforced in the command, not just offered by
`preview_validation_ruleset_package_import`.

**Draft-only / never-overwrites:** `import_validation_ruleset_package` always
constructs new versions via `ValidationRulesetVersion::new` (which is always
born `Draft`), and only ever appends new versions (`add_draft_version`) —
never calls `activate_version` and never replaces an existing version object.
Proven by `imported_content_always_lands_as_draft_never_pre_released` and
`import_as_new_version_adds_a_draft_under_the_existing_local_ruleset_without_touching_its_released_version`.

**Unsupported schema:** tested via `package_type` tamper
(`an_unsupported_package_type_or_schema_version_is_blocked`); I did not find a
distinct test that tampers `package_schema_version` specifically (only
`SUPPORTED_PACKAGE_SCHEMA_VERSIONS` is checked in the same function), but the
code path is identical (`validate_package_envelope` checks both fields with
the same early-return pattern), so I assess this as covered in substance, not
literally by a second dedicated test.

**Duplicate rule IDs:** not re-tested inside the import/export test file
specifically, but `an_unsupported_function_in_an_imported_rule_lands_as_a_real_diagnostic_not_a_block`
proves that content diagnostics (the same family `DuplicateRuleId` belongs to,
per `definition_diagnostics.rs:75`) survive the reconstruction round-trip
intact, and `duplicate_rule_id_fires_when_two_rules_share_an_id`
(`definition_diagnostics_tests.rs:55`) proves the diagnostic itself fires
correctly at the type level that import reuses.

**UI / E2E:** contrary to my first (wrong) assumption from a narrower grep, a
real UI **does** exist —
`ValidationRulesetManager.tsx` has genuine `ruleset.export` (writes a real
`.nikti-vruleset` file via `@tauri-apps/plugin-dialog`'s `save()` +
`writeTextFile`) and `ruleset.import` (`open()` + `readTextFile`) fieldsets,
wired to the real backend commands. However, **no E2E/WebDriver script
exercises this path at all** — `additional-paths.mjs:8-20` names this gap
explicitly and honestly ("Deliberately NOT attempted here... a judgment call
to not do that within this task's time budget, named honestly here rather
than silently skipped"), and no `demo/screenshots/` subdirectory shows it. So
the round trip is proven at the command layer (real tests, real I/O-free
logic) but has zero browser-level or screenshot evidence.

**Commands run:**
```
cargo test -p nikti-core --lib validation_ruleset_import_export
```
**Output:** `test result: ok` — all 9 tests in that module passed (verified as
part of the broader `cargo test -p nikti-core` run below; individually
re-confirmed by name match in that output).

**Status: Partly verified** — mechanism and command-layer tests are solid and
real; UI exists; E2E/visual proof of the export/import path is the one gap,
and it is self-disclosed rather than hidden.

**Severity: Should-fix** (not demo-blocking by itself unless the demo script
plans to show export/import live — it currently doesn't, per `additional-paths.mjs`).

---

## 5. Importer exclusions

Read: `crates/nikti-core/src/repositories/table_import.rs:94-239`,
`table_import_tests.rs`, `crates/nikti-core/src/commands/table_workspace.rs:370-446`.

- Ragged/malformed rows are detected with the real `csv` crate in
  `.flexible(true)` mode (not the earlier naive `line.split(',')`, which
  misfired on quoted commas — confirmed fixed, with a regression test
  `a_quoted_comma_inside_a_field_is_never_miscounted_as_a_ragged_row`).
- Excluded rows are **never retained as content** — only counts
  (`malformed_row_count`, never truncated) and up to the first 10 row
  *numbers* (`excluded_row_numbers`, capped, never unbounded) propagate
  outward. No raw row content appears anywhere in the returned structs.
- Table Event Log gets a real `append_event` call
  (`table_workspace.rs:436`) with text `"rows_excluded_at_import: N
  malformed row(s) skipped (first affected rows: …)"` — row numbers only.
- The Inspection Report's `ImportSummary` carries `rows_rejected` /
  `parse_error_count` = the real `malformed_row_count`, and
  `excluded_row_numbers` for display.
- Hand-made fixture test `reading_a_real_csv_produces_real_row_and_column_counts_and_a_malformed_row_count`
  (table_import_tests.rs:36-55) uses a 4-row CSV with row 3 ragged, and
  asserts `column_count == 3`, `malformed_row_count == 1`, `row_count == 3`
  (the 3 genuinely well-formed rows), `excluded_row_numbers == [3]` — exact
  numbers, not just "some error happened."

**Command run:**
```
cargo test -p nikti-core --lib table_import_tests
```
**Output:** `test result: ok. 15 passed; 0 failed`.

**Status: Verified.**

---

## 6. DropDuplicates

Read: `crates/nikti-core/src/engines/transformation/record_ops.rs:145-169`,
`crates/nikti-core/src/commands/project_workspace.rs:333-409`.

- Implementation uses Polars `unique_stable(subset, UniqueKeepStrategy::First)`
  — a genuinely order-preserving, deterministic dedup, not plain `unique`
  (which the code's own comment notes "does not promise to preserve row
  order").
- `transform_dataset`/`run_transformation_steps` (project_workspace.rs)
  **always** creates exactly one new output `Dataset` per call
  (`output_dataset.id() != input_dataset.id()`), inserts it via
  `dataset_repo.insert`, and — critically — the comment at line 382-384 states
  and the code confirms: `project_repo.save(project)` is the only save call;
  the input Dataset object is never passed to any write method. `DropDuplicates`
  goes through this exact same path as every other transformation operation —
  there is no special-cased mutation for it.
- Every transformation step (including DropDuplicates) appends a
  `ProjectOperationLogEntry::new_transformation`/`new_recipe_transformation`
  entry (project_workspace.rs:336-340) before the project is saved — this is
  the audit trail / Project Operation Log requirement.
- **Spec gap honestly disclosed**: `record_ops.rs:145-157`'s own comment
  states plainly that no spec chapter enumerates a full Transformation
  Operation Catalogue including this operation, and that it was "built anyway,
  at this task's explicit direction... Flagged as a spec question, not
  silently invented."

**Determinism — personally run, not merely read:** I built the lib test
binary once (`cargo build -p nikti-core --lib --tests`) and then invoked the
same compiled binary **50 times** in a bash loop against the existing
drop-duplicates test module (`drop_duplicates_whole_row_removes_exact_duplicates_and_keeps_the_first_occurrence`,
`drop_duplicates_with_a_subset_only_considers_the_named_columns`,
`drop_duplicates_on_already_distinct_data_is_a_no_op`), each of which asserts
exact expected output rows via `assert_eq!`:
```
BIN=target/debug/deps/nikti_core-da210f79bf253ebe
for i in $(seq 1 50); do "$BIN" drop_duplicates; done
```
**Observed:** all 50 runs printed `test result: ok. 3 passed; 0 failed; 0 ignored; 0 measured; 428 filtered out` with no variation in timing class or outcome.

**Status: Verified** on every sub-claim (new output Dataset, input untouched,
audit trail + Project Operation Log entry, deterministic across 50 runs,
cited as a spec gap).

---

## 7. Seeded rulesets

Read: `crates/nikti-app/src/seed_data.rs`.

Both `seed_demo_validation_ruleset` and `seed_demo_analysis_ruleset` build a
real `ValidationRulesetVersion`/`AnalysisRulesetVersion` from real rule/
procedure objects and call the real `.activate_version(...)`, with `.expect(...)`
on the result — if the seeded content ever failed real definition validation,
app startup would panic, not silently ship an invalid "Active" ruleset. The
dedicated test
`activate_version_genuinely_rejects_an_invalid_seeded_rule_rather_than_being_bypassed`
(seed_data.rs:168-186) constructs a deliberately invalid rule (zero target
columns) outside the seeding path and proves `activate_version` rejects it —
i.e. proves the gate the seeding path depends on is real, not a rubber stamp.
No fabricated results: seeded content is rule/procedure definitions only
(knowledge objects), never pre-baked report content.

**Command run:**
```
cargo test -p nikti-app
```
**Output:** `test result: ok. 5 passed; 0 failed`, including both
`seeded_ruleset_is_active_...` tests and
`activate_version_genuinely_rejects_an_invalid_seeded_rule_rather_than_being_bypassed`.

**Status: Verified.**

---

## 8. Panic landmines

**todo!()/unimplemented!()** — `grep -rn "todo!\|unimplemented!" crates/nikti-core/src crates/nikti-app/src --include="*.rs"` (excluding `*_tests.rs`) found real `todo!()` bodies at:
- `sidecar/client.rs:32` (`PythonAnalysisClient::call` trait default)
- `engines/validation/mod.rs:221` (`ValidationEngine::validate` trait default)
- `engines/analysis/mod.rs:318` (`AnalysisEngine::analyse` trait default)
- `engines/transformation/mod.rs:81,92` (`TransformationEngine::transform`/`transform_many` trait defaults)
- `engines/inspection/mod.rs:102` (`InspectionEngine::inspect` trait default)
- `engines/report.rs:355,369,388,399,417,441` (`ReportEngine` trait defaults)

For every one of these traits I confirmed there is **exactly one** concrete
implementor (`Native*Engine`), and that implementor **overrides every method**
that has a `todo!()` default (confirmed by reading each `impl … for Native…`
block directly — e.g. `ValidationEngine for NativeValidationEngine` at
validation/mod.rs:227 overrides `validate` with a real call to
`validate_standard`). Since Rust has no dynamic dispatch happening here
(these are called through the concrete type, not a trait object, in every
command-layer call site I checked), the default `todo!()` bodies are
**structurally unreachable** from any registered Tauri command today. They
exist, per the engines' own doc comments, purely so a hypothetical second
engine implementation wouldn't be forced to implement every method at once —
a documented design affordance, not a disguised stub.

**unwrap()/expect() scan** (targeted at `commands/*.rs`, `engines/*.rs` and
`engines/*/*.rs`, excluding test files; `ipc_commands.rs` checked directly):
- `ipc_commands.rs` has exactly one `.expect()` — on `SystemTime::now()`
  before `UNIX_EPOCH`, not reachable by any user input.
- `commands/project_workspace.rs` and `commands/validation_ruleset_import_export.rs`
  — all `.expect()` calls are on `serde_json::to_vec` of internally-typed,
  always-serializable structs, or (import_export.rs:238) on an `Option`
  already proven `Some` by an explicit `match` arm three lines above.
- `engines/transformation/column_ops.rs` — the two `schema.get(column).unwrap()`
  call sites I inspected (lines 81, 589) are both immediately preceded by
  `require_column(&schema, column)?`, which returns an error first if the
  column is absent — the unwraps are reachable only after that guard passes.
  `build_case`'s `iter.next().unwrap()` (line 447) is guarded by an explicit
  empty-check three lines above. The `discretise_column` `Fixed` bin sort
  (`b.sort_by(|a,b| a.partial_cmp(b).unwrap())`, line 124) would panic on a
  `NaN` bin edge; `bins` arrives as `Vec<f64>` via `serde_json` deserialization
  of user-authored transformation parameters, and standard `serde_json` does
  not accept `NaN`/`Infinity` JSON literals by default, so this looks
  difficult to trigger via the IPC boundary as currently wired, but I did not
  exhaustively prove it impossible (e.g. via a crafted float that becomes NaN
  through some other arithmetic path before reaching the sort).
- `engines/analysis/mod.rs:260` and `engines/validation/mod.rs:190` both
  `.expect("project_id is mandatory for a Dataset target")` on a value that,
  by the surrounding type's own construction rules, should always be `Some`
  for a Dataset target — I did not trace every call site that constructs this
  metadata to rule out a bug reaching this with `None`, given time constraints.

**Severity assessment:** no reachable panic-on-user-input was *found and
confirmed exploitable* in the scope I covered; the `NaN`-via-`Fixed`-bins path
and the two `project_id`-mandatory `.expect()`s are latent, low-likelihood
items worth closing defensively rather than confirmed landmines.

**What I did not do:** this was a targeted scan (`engines/`, `commands/`,
`ipc_commands.rs`), not an exhaustive line-by-line review of all ~28,500 lines
of `nikti-core`/`nikti-app` source, nor of the sidecar Python code or the
frontend TypeScript. I did not fuzz the IPC boundary.

**Status: Partly verified** — the structural `todo!()` concern is fully
resolved (unreachable by design); the `unwrap`/`expect` concern is addressed
for the sites I checked, with two low-confidence latent items named above
rather than silently dropped.

**Severity: Should-fix** (track the two latent items; not demo-blocking).

---

## 9. E2E honesty

Read all four scripts in full: `src/e2e/golden-path.mjs`,
`src/e2e/import-diagnostics.mjs`, `src/e2e/additional-paths.mjs`,
`src/e2e/recipe-path.mjs`. Compared screenshots against claimed content by
opening sample PNGs (not just trusting filenames/console.log):
- `demo/screenshots/import-diagnostics/02-ragged-csv-notice-visible.png`:
  shows the real Inspection Report body, "1 row(s) were excluded as
  malformed/unreadable during import. First affected row number(s): 3." —
  matches the script's own assertion text at `import-diagnostics.mjs:35-36`
  exactly.
- `demo/screenshots/recipe-path/08-recipe-validated-and-released.png`: shows
  "Version v1.0.0 — Active — 1 step(s)" and "recipe.release: released" —
  matches `recipe-path.mjs:111-117`'s claim that the version is renumbered to
  `1.0.0` and becomes `Active` on release.

Both sampled images are genuine, matching evidence, not staged/mismatched
screenshots.

**Assertion quality — real, substantive examples:**
- `golden-path.mjs:44-45`: asserts the Inspection Report body literally
  contains `'"rows_rejected": 0'` and does *not* contain "were excluded as
  malformed" — a real content check, not just element-presence.
- `golden-path.mjs:94`: asserts `/fail/i.test(validationBody)` against the
  real Validation Report text.
- `import-diagnostics.mjs:35-36,46-47`: asserts exact row-number text in both
  the report and the Table Event Log.
- `recipe-path.mjs:148`: asserts `applyButton.isEnabled()` before clicking,
  and `:154` waits for literal text "produced new Dataset" afterward.

**Weak spot found:** `additional-paths.mjs:58`:
```js
assert(managerBody.includes("Active") || managerBody.includes("v1"), ...)
```
This is a near-tautological OR — the version selector already displays the
literal text "v1" *before* release succeeds (it's the version label shown
regardless of state), so this assertion would still pass even if
`ruleset.release` silently failed to flip the state to Active. This is the
one clearly weak assertion I found across all four scripts.

**Other soft spots:** several steps (golden-path.mjs steps 3, 6, 7, 8;
recipe-path.mjs step 8) wait for a heading/element to appear and screenshot,
without a deeper content assertion (e.g. step 7's second Analysis Report is
never diffed against the first to prove the numbers actually changed after
dedup; the Lineage Report's content is never asserted to actually list all
provenance hops). These are not tautological, but they are shallower than the
strong examples above — acceptable as smoke-level navigation proof, not as
full content proof.

**Known, disclosed gap:** export/import has zero E2E coverage at all (see
check 4).

**What I could not do:** I did not execute the WebDriver suite myself. This
environment has no `webkitwebdriver` binary (`which webkitwebdriver` returned
nothing) and no `wdio`/e2e script wired into `package.json` for a one-command
run; building and launching the full Tauri desktop app under a virtual
display and driving it via WebDriver was outside this audit's practical time
budget. My conclusions on checks 9 rest on reading the scripts plus comparing
two sampled screenshots against their claimed content, not on a fresh run.

**Status: Partly verified.**

**Severity: Should-fix** (the one weak assertion; export/import E2E gap
already counted under check 4).

---

## 10. Evidence rules

**Banned vocabulary grep** across non-test engine/UI source:
```
grep -rniE "quality[ _]?score|confidence[ _]?score|healthScore|isGood|recommend|AI-generated|business interpretation" crates/nikti-core/src crates/nikti-app/src src --include="*.rs" --include="*.tsx" --include="*.ts"
```
Every hit is inside a test's own `BANNED_WORDS` constant or a comment
*naming* the discipline (e.g. `procedures.rs:7` lists banned words in a
comment explaining what AP-017 must never say) — none appear in actual
generated content strings.

**Command run:**
```
cargo test -p nikti-core --lib banned
```
**Output:** `test result: ok. 3 passed; 0 failed` —
`results_never_contain_banned_evaluative_language` (Validation),
`generated_results_contain_no_banned_vocabulary_and_ap017_never_says_feature_importance`
(Analysis), `results_never_contain_banned_evaluative_or_superseded_vocabulary`
(Inspection).

**Comparison trigger, server-side:** `engines/report.rs:719-747`
(`generate_comparison_report`) is the single function that constructs a
`ComparisonReport`; it checks `kind_a != kind_b` and returns
`ReportEngineError::MismatchedReportKinds` *before* any diffing or
registration happens — this is not a UI-only guard.

**Command run:**
```
cargo test -p nikti-core --lib report_comparison
```
**Output:** `test result: ok. 8 passed; 0 failed`, including
`a_cross_type_pair_is_rejected_with_a_specific_error` and
`comparison_report_is_only_ever_constructed_by_the_report_engine_and_its_registration_algorithm`.

**Status: Verified.**

---

## 11. Invariants vs. the diff since Stage 2A

Changed files since `d2aa910` (Stage 2A's last commit) through HEAD: 116 files
(`git diff --stat d2aa910..HEAD | wc -l`); `.rs`/`.ts`/`.tsx` subset is 67
files, +6,426/-504 lines.

**INV-009 (amended):** spot-checked directly — Validation Ruleset authoring
entry points are exactly ADR 0009/spec §2.3's list (confirmed via
`additional-paths.mjs` exercising Table Repository, Knowledge Repository
"load into Manager", and the Manager itself); Analysis Ruleset authoring
remains Table-Repository-only, with Project/Dataset context wired only to
*run* analysis (`DatasetWorkspace.tsx` imports `runAnalysisOnDataset`, never
an authoring command) — matches the amendment log's explicit statement that
Analysis was deliberately not widened. No regression found.

**INV-011 (Inspection fixed/non-configurable):**
`grep -rn "InspectionRuleset|inspection_ruleset" crates/nikti-core/src` (excluding tests) returned nothing — no user-defined Inspection Ruleset concept
exists anywhere in the diff. No regression found.

**INV-016 (same-type comparison only):** see check 10 — enforced at the one
Report Engine choke point, tested. No regression found.

**INV-003 (Datasets are working objects, Transformation never targets a
Table):** `inv013_transformation_engine_rejects_table_targets` passed (see
check 12's full run below); `TransformationEngine::transform` takes
`DatasetContent`, never a Table handle, confirmed by reading the trait
signature (`engines/transformation/mod.rs:74-79`).

**`tests/invariants.rs` diff (the only invariant-test file touched since
Stage 2A):** rewritten once, in the Stage 4A Recipe commit (`c17687f`), to
track a real, intentional API replacement — the old
`promote_operation_log_to_recipe(project_id, name, step_range, at)` was
**discarded per ADR 0011's own explicit freeze statement** ("superseded and
discarded in its entirety, not bridged") and replaced by
`promote_recipe_from_dataset_lineage`, which resolves real Dataset lineage
rather than a manual step range. The rewritten test
(`inv007_recipe_promotion_rejects_non_operation_log_sources`) asserts the
same underlying guarantee against the new API and is, if anything, more
thorough (it now constructs real `Dataset` objects with real
`DatasetCreationProvenance` rather than a bare log entry). I read the full
diff (`git show c17687f -- tests/invariants.rs`) and found no weakening —
this is a tracked API-change rewrite, not a loosened assertion.

**Status: Verified — no invariant regression found in the diff.**

---

## 12. Test integrity

**Deleted test files since Stage 2A:**
```
git log --oneline d2aa910..HEAD --diff-filter=D --name-only | grep -E "_tests\.rs|\.test\.(ts|tsx)$"
```
**Output:** empty — no test file was deleted.

**Per-file diff stat** (`git diff --stat d2aa910..HEAD -- '*_tests.rs' '*.test.tsx' '*.test.ts'`):
27 files changed, 1,959 insertions(+), 147 deletions(-) — net growth, no file
reduced to zero.

**The one individual test removed:** `not_implemented_tests.rs` lost
`promote_recipe_returns_a_typed_not_implemented_error_never_panics`. I read
the diff directly (`git diff d2aa910..HEAD -- crates/nikti-core/src/commands/not_implemented_tests.rs`)
— the removal is accompanied by an in-file comment citing ADR 0011's explicit
direction that this is "the one test that must be deleted/rewritten as part
of the real build," because the stub function it tested
(`promote_recipe(LogEntryId)`) was itself deleted (replaced by the real,
tested `promote_recipe_from_dataset_lineage`). This is a 1:1, documented,
spec-directed removal tied to a retired stub API — not a weakening of
coverage.

**`tests/invariants.rs`:** see check 11 — one rewrite, justified, not a
weakening.

**Full suites, run by me, this session:**

```
cargo test -p nikti-core --lib
```
`test result: ok. 431 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out`

```
cargo test -p nikti-core
```
- `nikti_core` lib: 431 passed
- `tests/invariants.rs`: **13 passed, 0 failed, 3 ignored** (all 3 ignores are
  pre-existing — confirmed via `git show d2aa910:tests/invariants.rs | grep ignore`,
  all three `#[ignore = "..."]` reasons already present at the end of Stage
  2A, naming real not-yet-built features: sidecar call implementation, crash
  simulation, and the ReportEngine env-hash cache — no new ignores were added
  since)
- `tests/sidecar_supervisor.rs`: 1 passed
- Doc-tests: 0 (none exist)

```
cargo test -p nikti-app
```
`test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out`

```
cd src && source ~/.nvm/nvm.sh && nvm use default && npx vitest run
```
`Test Files  19 passed (19)` / `Tests  103 passed (103)`

**Grand total I personally observed passing:** 431 + 13 + 1 + 5 + 103 = **553
tests passing**, 0 failing, 3 pre-existing honestly-documented ignores.

I did not run `cargo check --workspace --tests` as a separate step (the test
runs above already imply a clean compile for every crate they touch), and did
not attempt `cargo build --release` to completion (see check 1's note on the
killed background build).

**Status: Verified — no test deletions, no weakenings found; totals above are
first-hand.**

---

## Ranked fix list

1. **(Demo-blocking, trust)** Gate `e2e_test_only_import_path` at compile time
   — e.g. `#[cfg(debug_assertions)]` on the command function itself, plus
   omitting it from the `generate_handler!` list (or guarding that one line)
   for release builds — and/or gate the frontend's call to
   `e2eTestOnlyImportPath()` so it is never invoked outside a build explicitly
   compiled for E2E. Today the claim "cannot be activated in a release build"
   is not true of the mechanism as built, only of the fact that nobody sets
   the env var in practice.
2. **(Should-fix)** Add at least one E2E/WebDriver script (or extend
   `additional-paths.mjs`) covering the Validation Ruleset export/import round
   trip, since it is the one authoring surface with a real UI and zero visual
   proof. The team already named this gap honestly; closing it removes the
   last "trust the comment" item in the E2E suite.
3. **(Should-fix)** Fix `additional-paths.mjs:58`'s near-tautological
   `includes("Active") || includes("v1")` assertion to check only for
   "Active" (or a state badge that cannot already be true pre-release),
   so a silent release failure would actually be caught.
4. **(Should-fix, low-likelihood)** Replace the `partial_cmp(b).unwrap()` in
   `discretise_column`'s `Fixed`-bins path (`column_ops.rs:124`) with a
   `total_cmp`/explicit-NaN-rejection, and audit the two
   `project_id.expect("... is mandatory for a Dataset target")` call sites
   (`engines/analysis/mod.rs:260`, `engines/validation/mod.rs:190`) to confirm
   no construction path can reach them with `None` — both are currently
   low-likelihood but unconfirmed-safe rather than confirmed-safe.
5. **(Cosmetic)** Deepen a few existing E2E assertions (golden-path.mjs steps
   3/6/7/8, recipe-path.mjs step 8) to check real content deltas (e.g. the
   second Analysis Report actually differs after dedup; the Lineage Report
   actually lists every hop) rather than just element/heading presence —
   these steps are not tautological today, just shallower than the suite's
   stronger examples.

---

## What I could not verify, and why

- **Check 1, empirically:** I could not finish a `cargo build --release
  -p nikti-app` to produce an actual release binary and invoke it with
  `NIKTI_E2E_IMPORT_PATH` set (the background build was killed by its own
  timeout before completing). The finding rests on source-level evidence
  (absence of any compile-time gate), which directly answers the question
  asked, but I did not additionally confirm it at the binary level.
- **Check 9, execution:** I did not run any of the four WebDriver scripts
  myself. No `webkitwebdriver` binary is present in this environment and no
  one-command E2E runner is wired into `package.json`; standing up the full
  Tauri app under a virtual display and driving it via WebDriver was outside
  this audit's practical time budget. I verified by reading the scripts and
  opening two sampled screenshots against their claimed content instead.
- **Check 4, exhaustive field tamper:** I verified the hash mechanism covers
  every manifest field that matters (by reading `compute_package_hash`), but
  did not personally hand-tamper every individual field (only `ruleset_name`
  and `package_type`, matching the existing tests) — I did not write new
  tests, per my read-only mandate, so I could not add the missing ones
  myself.
- **Check 8:** the `unwrap()`/`expect()` scan was targeted (engines/, commands/,
  ipc_commands.rs), not exhaustive over all ~28,500 lines of Rust plus the
  sidecar Python and frontend TypeScript. I did not fuzz the IPC boundary.
