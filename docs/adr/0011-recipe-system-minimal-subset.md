# ADR 0011: Recipe system — minimal spec-faithful subset for Stage 3

## Status
Accepted (design only — see "Build status" below; the build phase was
not reached within this task's time budget).

## Context
Stage 2B item 7 stopped at the design-reading stage: RECIPE_SYSTEM_DESIGN_SPEC.md
requires a two-object-class model (`Project Recipe Snapshot` + `Reusable
Recipe`/`Recipe Version`/`Recipe Step`, the latter using dataset
*bindings*, not fixed IDs) with a real version state machine
(`draft`/`active`/`superseded`/`archived`), while the current codebase's
`Recipe` type (`crates/nikti-core/src/types/recipe.rs`) is one flat
struct: a name, a bare `u32` version counter, and raw
`Vec<TransformationOperation>` steps with no binding indirection, no
snapshot/reusable split, and no state machine at all.

Stage 3 item 4 asks for: (a) this design note, naming the minimal
subset, what's deferred, and the migration of existing `Recipe` usages;
(b) building it — promotion from output-Dataset lineage (manual
step-range promotion discarded), the Promote button enabled, a Recipe
entry in the Knowledge Repository browser, Apply Recipe working end to
end on a second Dataset with binding resolution, a new output Dataset,
preserved lineage and audit trail; (c) tests at the command layer plus
an end-to-end UI path; with explicit permission to stop at a coherent
committed state and report exactly what works if time runs out
mid-build.

Chapters read in full for this ADR: 1 (Master Contract), 2 (Object
Model), 3 (Promotion), 4 (Duplicate), 5 (Recipe Manager UI), 10
(Runtime Contract), 11 (Apply Recipe UI). Chapters 6–9 (believed to
cover Load Recipe into Project, Archive/Restore, Search, and Recipe
history — not yet read) are out of scope for this minimal subset by
construction (see §4 below) and were not required to design it.

## What the current code actually does today (verified, not assumed)
- `crates/nikti-core/src/types/recipe.rs`: `Recipe { id, name, version:
  u32, steps: Vec<TransformationOperation>, source_operation_log_entry,
  updated_at }`. `set_steps` bumps `version` by 1 and replaces `steps`
  outright — no draft/active distinction, no immutability after
  "release" (there is no release), no step bindings.
- `commands::promote_recipe(source_operation_log_entry: LogEntryId)` —
  always returns `CommandError::NotImplemented`. The spec's own ch.10
  cross-reference note (line 1798) independently names this exact gap.
- `project_workspace::promote_operation_log_to_recipe` — real and
  tested, but takes `project_id` + a manual `step_range` over the
  Project Operation Log, the discarded design ch.3's freeze statement
  explicitly supersedes ("An earlier draft of this chapter allowed
  manual selection of arbitrary log entries... superseded and discarded
  in its entirety").
- `commands::apply_recipe` → `project_workspace::apply_recipe_to_dataset`
  → `run_transformation_steps`: resolves a `Recipe` by id, builds a
  `RecipeContext { recipe_id, version, steps }`, and replays
  `steps` (raw `TransformationOperation`s, captured against whatever
  Dataset id they originally ran against) against the *target*
  `dataset_id` directly — this only works today because the original
  promotion source and the apply target are conflated; there is no
  binding-resolution step at all. Most single-input `TransformationOperation`
  variants are already dataset-id-free (they operate on "whichever
  single Dataset the command names"), so a 1-binding model covers them —
  but this is not universal: `JoinDatasets { keys, how, suffix }` is a
  genuine multi-input operation, routed through the engine's separate
  multi-dataset `transform_many` path (`crates/nikti-core/src/engines/transformation/mod.rs`,
  confirmed by reading it, not assumed) — see the binding-model
  limitation noted in "Explicitly deferred" below; this is a real gap in
  the minimal subset, not a moot one.
- `ProjectOperationLogEntry` (`crates/nikti-core/src/types/project_operation_log.rs`)
  is considerably more structured than a bare free-text label already:
  alongside `operation: String` it carries `transformation_operation:
  Option<TransformationOperation>` (the real, already-executed operation
  — populated by `run_transformation`, read by `promote_operation_log_to_recipe`
  today to get replayable steps without re-parsing anything),
  `recipe_id`/`recipe_version: Option<...>` (populated only when the
  step came from `apply_recipe_to_dataset`, never inferred from shape),
  and — the directly relevant precedent for this ADR — a whole second
  family of optional fields added specifically for Validation run
  evidence: `ruleset_id`, `ruleset_version_id`, `execution_id`,
  `report_id`, `result_status`, `actor`, each `Some` only for a
  `new_validation_run` entry. This is real prior art for "add typed
  optional fields to this one shared log entry type for a specific
  subsystem's execution evidence" — corrected from an earlier draft of
  this ADR, which wrongly assumed free-text was the only established
  pattern (see the corrected §10.12 question below).
- `ProjectBottomPanel.tsx`'s "project_operation_log.promote_to_recipe"
  button is permanently disabled with a "not yet available" title.
  `KnowledgeRepositoryBrowser.tsx`'s Recipes tab lists the old flat
  `Recipe` via `list_recipes`/`RecipeSummary` (id, name, version,
  steps, source_operation_log_entry, updated_at).

## Decision — the minimal subset

### In scope
1. **New types** (additive, `crates/nikti-core/src/types/project_recipe_snapshot.rs`
   and a rewritten `recipe.rs`):
   - `ProjectRecipeSnapshot` (§2.3) + `SnapshotStep` (§2.4) — immutable,
     Project-owned. **Storage decision**: stored directly on `Project`
     (a new `snapshots: Vec<ProjectRecipeSnapshot>` field), the same
     pattern `Project` already uses for `operation_log` — not a new
     top-level repository. Reason: a Snapshot's whole reason to exist is
     "this Project's proof," identical in spirit to the Operation Log it
     already owns inline; inventing a fifth repository for one
     Project-scoped collection would be the kind of unnecessary
     abstraction CLAUDE.md's own engineering charter rules out.
   - `Recipe` (renamed internally to make the split unambiguous:
     `ReusableRecipe`) + `RecipeVersion` + `RecipeStep` (§2.5–2.7),
     Knowledge-Repository-owned, with the real `draft`/`active`/
     `superseded`/`archived` version state machine — **built by copying
     the already-proven `ValidationRuleset`/`AnalysisRuleset` pattern
     exactly** (`add_draft_version`, `set_draft_steps` mirroring
     `set_draft_rules`/`set_draft_procedures`, `activate_version`
     superseding the prior Active version, `archive`). This is the same
     "reuse the proven shape" discipline item 9's ADR-equivalent
     reasoning already established for Analysis vs. Validation.
   - `RecipeStep` uses `input_bindings: Vec<String>`/`output_binding:
     Option<String>` (binding *names*, §2.7), never a `DatasetId` — the
     hard boundary the spec repeats in every chapter (§2.7, §3.16 rule
     12, §4.8, §4.13 rule 8).
2. **Promotion** (ch.3): `commands::promote_recipe_from_dataset_lineage(project_id,
   output_dataset_id, snapshot_name, ...)`, replacing the disabled
   `promote_recipe(LogEntryId)` entirely (not bridging it — the spec's
   own freeze statement forbids the step-range design it was built
   against). Derives the ordered transformation-entry subset of the
   Project Operation Log whose `output_dataset_id` matches, walking
   backward from the target via each entry's real `dataset_id`/
   `transformation_operation` fields (the same traversal shape
   `LineageReport` already performs for its own upstream walk — reused,
   not reinvented) and reading each entry's real `transformation_operation`
   field directly for the step's content — never re-deriving it from the
   free-text `operation` label, since the structured field already
   exists precisely for this (`promote_operation_log_to_recipe` already
   does this today; the new promotion keeps that part, only replacing
   *how the target entries are selected*, per §3.16 rule 3's "uses the
   transformation lineage of a selected output Dataset," not the
   discarded manual range). Maps each entry to a `SnapshotStep` per
   §3.11's table, computes `snapshot_hash` (same `sha256`-over-
   canonical-fields pattern `validation_ruleset_import_export.rs`'s
   `compute_package_hash` already established), and appends the result
   to `Project.snapshots`. Non-deterministic/non-transform/failed/
   cancelled entries are excluded per §3.5/§3.6 (every entry this
   codebase's Project Operation Log can contain today is already a
   completed, deterministic transformation — there is no "failed
   transformation" entry type yet, so this exclusion is close to a
   no-op in practice, honestly noted rather than overstated as real
   coverage of a case the codebase can't yet produce).
3. **Duplicate** (ch.4): `commands::duplicate_project_recipe_snapshot(snapshot_id,
   new_recipe_name, ...)` — converts `SnapshotStep`s to `RecipeStep`s
   per §4.8's table (the `resolved_input_dataset_ids`/
   `resolved_output_dataset_id` fields become `input_bindings`/
   `output_binding` *names*, not copied IDs), generates one binding
   named `primary_dataset` (`main_input`, required) for the common case
   where every Snapshot Step in the lineage takes exactly one input
   Dataset — real, but not universal (`JoinDatasets` is a genuine
   multi-input operation; see "Explicitly deferred" below for how a
   lineage containing one is handled: blocked with a diagnostic, not
   silently mis-promoted), creates the `ReusableRecipe` + its `0.1.0`
   draft `RecipeVersion` with `definition_status = pending_validation`
   (§4.7's Amendment 6 rule — never hard-coded as already-valid),
   atomically (§4.10).
4. **Release**: `activate_version`, identical in shape to Validation's/
   Analysis's, gating on "no blocking diagnostics" (§5.11) — diagnostics
   themselves are minimal for V1: "has at least one step" is the only
   one implemented (not the full §5.12 diagnostic-type catalogue —
   named as a deferred item below).
5. **Apply Recipe** (ch.10/11, minimal UI): a real binding-resolution
   step is now needed where today's `apply_recipe` has none — resolve
   `primary_dataset` to a caller-chosen second Dataset id, substitute it
   as the input to the first step, and thread outputs step-to-step the
   same way `run_transformation_steps` already does internally. Only
   `commit_mode = create_new_dataset` (§10.5) — the only mode V1
   supports anyway. Project Operation Log gets real start/completion
   evidence for the execution (§10.12) via the same optional-fields-on-
   the-shared-entry-type pattern `ProjectOperationLogEntry` already uses
   for Validation run evidence (`ruleset_id`/`execution_id`/etc.) — not
   a new strongly-typed log-entry-kind enum (still out of scope, see
   below).
6. **UI, minimal**: enable the Promote button in `ProjectBottomPanel.tsx`
   with an output-Dataset picker (replacing its current log-entry-range
   assumption entirely, since that assumption is exactly what's
   discarded); a Recipes list in `KnowledgeRepositoryBrowser.tsx`
   reading the new `ReusableRecipe` shape; a minimal Apply Recipe
   control (version picker restricted to Active versions per §10.2,
   one binding input, Run) replacing today's bare `recipe_id` text box
   in `ProjectBottomPanel.tsx`'s Recipes tab.

### Explicitly deferred (named, not silently dropped)
- Snapshot View UI (§5.4) beyond what's needed to pick a snapshot to
  Duplicate — no dedicated read-only Snapshot viewer screen.
- The full Reusable Recipe Editor (§5.5–5.9): step-level editing (add/
  edit/delete/reorder/duplicate a step, the canonical per-operation-type
  dialog binding of §5.8) — V1 here only supports Promote → Duplicate →
  Release, never hand-authoring a Recipe step by step the way the
  Validation/Analysis Ruleset Managers support hand-authored rules/
  procedures. This is the single biggest cut from the full spec.
- The full §5.12 diagnostic-type catalogue (ten diagnostic types) —
  only "has at least one enabled step" is implemented.
- Archive/restore for Reusable Recipes and Project Recipe Snapshots
  (§4.9's Amendment 8 explicitly defers this to "Project administration
  context," itself out of scope).
- A dedicated, strongly-typed Project Operation Log entry *kind* enum
  for recipe-execution evidence (§10.12's three JSON shapes are
  conceptually `recipe_execution_started`/`_completed`/`_failed`) — V1
  follows the existing optional-fields-on-the-shared-entry-type pattern
  (see the corrected spec question below) rather than introducing a new
  enum/variant family.
- Chapters 6–9 in their entirety (not yet read — believed to cover Load
  Recipe into Project outside Apply Recipe, Archive/Restore, Search,
  recipe history events).
- Multi-input bindings (joins/unions) — a real gap, not a moot one:
  `JoinDatasets` is a genuine multi-input `TransformationOperation`,
  confirmed routed through the engine's separate `transform_many` path.
  A Snapshot/Recipe whose lineage includes a join would need more than
  one binding (`dataset_binding_contract`'s real §4.9 shape supports an
  arbitrary binding list), which this minimal subset's hard-coded
  single `primary_dataset` binding does not handle — promotion for such
  a lineage should be blocked with a clear diagnostic (per §3.8's
  "operation maps to a canonical Transformation Object" / "parameters
  are complete" validation checks) rather than silently promoting a
  Recipe that can never resolve its second input, not silently
  attempted.

## Spec questions / genuine ambiguities (resolved with the most
conservative reading, per this task's own instruction, not left
blocking)
1. **§3.4's lineage traversal direction.** The spec says "the system
   derives the effective successful transformation sequence from the
   Project Operation Log lineage of that output Dataset" but does not
   give the traversal algorithm. Read conservatively as: walk backward
   from `output_dataset_id` via each entry's own `input_dataset_ids`/
   `output_dataset_id` link until no further transformation entry
   produces the current frontier's input — i.e. exactly the backward
   walk `LineageReport`'s `build_lineage_content` already performs,
   reused rather than reinvented, and never including branches that
   don't terminate at the chosen `output_dataset_id`.
2. **§4.9's "expected columns" for the auto-generated `primary_dataset`
   binding.** Not specified how to compute them from a Snapshot's
   steps. Conservative reading: omit `expected_columns` (spec marks the
   field as "may be stored," not required) rather than guess at a
   column list from step parameters that could be wrong.
3. **§10.12's log entry schema vs. this codebase's real
   `ProjectOperationLogEntry` shape.** The real type already carries
   `recipe_id`/`recipe_version: Option<...>` and, as prior art for
   exactly this situation, a second family of optional fields added
   specifically for Validation run evidence (`ruleset_id`,
   `ruleset_version_id`, `execution_id`, `report_id`, `result_status`,
   `actor`). Conservative reading, corrected from an earlier draft of
   this ADR: follow that established precedent rather than inventing a
   new pattern — add the handful of §10.12 fields this subsystem
   genuinely needs (e.g. `recipe_hash`, an execution id, a status
   string) as the same kind of `Some`-only-for-this-entry-kind optional
   fields, not a new strongly-typed log-entry-kind enum (still out of
   scope) and not free-text-only (which would be a step backward from
   the Validation precedent already set).

## Build status
**Not built within this task's time budget.** Per this task's own
explicit permission ("if time runs out mid-build, stop at a coherent
committed state and report exactly what works"), this ADR is the
coherent stopping point: items 1–3 of this Stage 3 task (real WebDriver
E2E harness, importer diagnostics visibility, confirming the ruleset
export/import entry point) were completed with real, verified evidence
first, per the task's own stated priority order, before this item was
reached. No code for this item exists yet — `promote_recipe` still
returns `NotImplemented`, `apply_recipe` still runs on the old flat
`Recipe` type, and the Knowledge Repository Browser's Recipes tab still
reads the old shape. This ADR is sized to be directly implementable by
a future task without re-deriving the design questions above.

## Consequences
- The existing `Recipe`/`RecipeContext`/`apply_recipe`/
  `promote_operation_log_to_recipe` code paths and their tests
  (`project_workspace_tests.rs`'s `promote_operation_log_to_recipe_*`
  tests, `not_implemented_tests.rs`'s `promote_recipe_returns_a_typed_not_implemented_error_never_panics`)
  remain exactly as they are until a future task actually implements
  this ADR — this document does not itself change any code or remove
  any test.
- A future implementer should treat `not_implemented_tests.rs`'s
  `promote_recipe_returns_a_typed_not_implemented_error_never_panics`
  as the one test that *must* be deleted/rewritten as part of the real
  build (it asserts the exact not-implemented behavior this ADR
  replaces) — named here so it isn't mistaken for a regression when
  that happens.
- `SPEC_DIVERGENCES.md#R-1` (referenced in `commands.rs`'s own doc
  comment on `promote_recipe`) should be re-checked against this ADR
  when the build happens — it was not re-read as part of writing this
  ADR and may describe the step-range design's own divergences, which
  become moot once that design is replaced.
