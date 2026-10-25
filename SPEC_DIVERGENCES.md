# Spec Divergences — Tracked Gaps Between Code and the Frozen V1 Design Specs

This file tracks every place the reconciliation pass (the task that committed
`docs/specs/` and rewrote "per the spec" citations to name real files/sections)
found a genuine mismatch between what a frozen spec in `docs/specs/` says and
what the code actually does — or a citation that could not be traced to any
of the seven specs at all. A gap listed here has been **seen and named**, not
scheduled, not fixed, and not silently resolved in either direction. Do not
close an entry by editing code or spec wording without a human decision on
which side is authoritative.

**Correction to this file's own earlier claim:** this reconciliation pass
found that `ANALYSIS_CATALOGUE_KNOWN_GAPS.md` — which `ANALYSIS_DESIGN_SPEC.md`
line 396 itself names as the place AP-013/AP-018's deferrals are tracked, and
which `docs/specs/README.md` was written describing as already populated — was
actually **empty (1 byte)** at the time this pass ran. It has been populated
for real as part of this pass (see the Analysis section below); this file's
intro previously implied it already contained real content, which was itself
a divergence between what this project's documentation claimed and what was
actually on disk.

Each entry cites the exact code location and the exact spec section compared.

## Classification and status (Phase 1 inventory)

Per the owner's "the frozen specs win" ruling, Phase 1's Part B conformed
five *behavioral* divergences to the spec directly, one commit each
(P-1, RR-1, V-5, V-6, T-2 — see the per-entry table below for which ID
maps to which of the five). Phase 1's Part A commit separately resolved
three more items that were citation/comment/invariant fixes, not
behavior changes (V-1, V-2, plus the broader classification work
itself) — these are real fixes, just not among "the five Part B items,"
and are labelled that way below rather than folded into the Part B count.
Everything else is unchanged from the original reconciliation pass —
named, not fixed. Classification key: **code-wrong** (the code should
change to match the spec — the default call unless noted otherwise) /
**spec-ambiguous** (the spec text itself is unclear, self-contradictory,
or conflicts with another spec/CLAUDE.md — cited both passages, no fix
attempted) / **needs-owner-review** (rests on a chapter flagged as
reconstructed rather than present in the raw draft) / **uncitable** (no
section in any of the seven specs supports the claim at all — not
deleted or extended, per the owner's explicit instruction).

**Exact resolved count, corrected:** 13 entries are fully **RESOLVED**
(I-1, A-0, A-1, T-1, T-2, P-1, RR-1, RR-3, V-1, V-2, V-4, V-5, V-6) and 2
more are **PARTIALLY RESOLVED** (RR-0, V-0 — only the specific
function/comment each Part B commit actually touched; the rest of each
one's systemic pattern is still open). That is 15 entries touched in
some way, not "10," and not all of them came from the five Part B
commits — see the "Resolved by commit" column added to the per-entry
table below for exactly which commit resolved which entry; several
(I-1, A-0, A-1, T-1, RR-3) were actually resolved earlier, during the
prior reconciliation task's own commit `f4d6cb8`, not during Phase 1 at
all, and are listed here only because this file's classification pass
is the first place that fact was recorded explicitly.

**Exact total entry count, corrected:** this file holds exactly **52**
named entries (I-1–I-5, R-1–R-7, A-0–A-6, T-1–T-10, P-1–P-7, RR-0–RR-6,
V-0–V-8 — counted directly by grepping every `### X-N —` header). This
count is **identical** between the prior reconciliation task's commit
(`f4d6cb8`) and the current HEAD — `git show f4d6cb8:SPEC_DIVERGENCES.md`
and the current file produce the exact same 52-line list of headers,
byte-for-byte, with zero diff. Phase 1's Part A commit (`4191920`) added
classification/count/amendment text to this file but did not add or
remove a single divergence entry. The "inventory grew from ~49 to 59"
premise does not hold against this file's actual history; stating the
real number (52, unchanged) rather than forcing it to match an assumed
growth that didn't happen in this file.

Exact counts, by subsystem, of every citation the original reconciliation
pass actually checked (content matches are not separately listed as
their own entries below — they are what's left after subtracting
divergences/uncitable from each subsystem's total):

| Subsystem | Citations checked | Content matches | Divergences | Uncitable |
|---|---|---|---|---|
| Inspection | 17 | 11 | 5 (I-1–I-5; I-2/I-3/I-4/I-5 are the substantive ones, I-1 is the citation-key pattern underlying all 17) | 0 |
| Report Repository | ~50 (every "B.N"/"Part A-F"-style label found, one systemic pattern) | ~40 | 6 (RR-0–RR-6, minus RR-6 which is a scope note not a divergence) | 2 (within RR-0/RR-5: comparison content-fetching mechanics, Lineage content schema) |
| Validation | ~32 (systemic label pattern) + 2 mis-citations to the wrong real section | ~25 | 7 (V-1, V-3, V-4, V-5, V-6; V-0 is the citation-key pattern; V-2 is the INV-009 conflict) | 0 |
| Analysis | 6 explicit citations + a full output-table/method diff across all 19 procedures | matches: the 3 header claims' content, the AP-013/AP-018 disclosure, 7 "clean match" items (error/state enums, Measure object, log routing, report sections) | 6 (A-0–A-5) | 0 (A-6 is correctly uncitable against this spec but correctly cites CLAUDE.md instead — not an open gap) |
| Table Repository | ~12 explicit + the full state-action matrix/19-canonical-commands cross-check | matches: the state matrix, the 19 commands, idempotency-pair registration, reimport-as-new, content dedup, INV-022 enforcement | 9 (T-2–T-9, T-10 is a wording tension not a clear divergence) | 1 (T-9, `purge_table`/`PurgedRef`) |
| Project Workspace | ~9 explicit + structural facts checked (Project/Dataset/log-entry shapes) | the append-only contract itself (P-7's first half) | 6 (P-1–P-5, P-7) | within P-5 ("Supporting Objects") |
| Recipe System | 12 (the agent's own numbered list) | 4 (#2/#8/#10/#11 in that numbering — R-1 through R-7 below cover the other 8, with R-7 split) | 7 (R-1–R-6, plus R-7's "Recipe references" half) | 1 (within R-7, "Supporting Objects") |

**Note on these counts' provenance:** they are reconstructed from each
subsystem's own reconciliation-pass report (each agent numbered its own
findings; the counts above tally those numbered items directly), not
re-derived from a fresh independent recount in this pass. Where a report
gave an approximate figure for a systemic pattern (e.g. "~50 B.N/Part
labels" for Report Repository), that approximation is preserved rather
than invented a false precision — the exact per-entry citations
(file:line + spec section) remain exact throughout, only the *count of
near-identical fabricated-label instances* is approximate for Report
Repository and Validation specifically, where the pattern recurs across
dozens of near-identical sites.

**Limits check performed, not just assumed:** `ANALYSIS_DESIGN_SPEC.md`
Chapter 5 ("Analysis Engine Runtime Contract", lines 1052-1109) is
explicitly marked in its own text as "missing from earlier drafts...
added per Amendment 3 of the closing audit" — exactly the reconstructed-
chapter case the task's Limits flagged. Checked directly: none of A-0
through A-6 above rest on Chapter 5 at all (they cite Chapter 1 and
Chapter 2 exclusively). The Chapter-5-sourced findings from the original
reconciliation pass (the `AnalysisErrorCategory`/`ExecutionStatus` enum
matches) were confirmed *matches*, not divergences, and Part B did not
touch Analysis at all — so this Limit was checked and found not to gate
any actual decision, rather than silently assumed not to apply.

### Per-entry classification

| Entry | Subsystem | Classification | Status | Resolved by commit |
|---|---|---|---|---|
| I-1 | Inspection | code-wrong (citation provenance) | **RESOLVED** — fabricated labels corrected to real sections | `f4d6cb8` |
| I-2 | Inspection | code-wrong | open | — |
| I-3 | Inspection | code-wrong | open | — |
| I-4 | Inspection | code-wrong | open (two sections spot-checked, not all 20) | — |
| I-5 | Inspection | code-wrong (absence) | open | — |
| R-1 | Recipe System | code-wrong | open — Part C: recorded as design target, not built | — |
| R-2 | Recipe System | code-wrong | open | — |
| R-3 | Recipe System | code-wrong | open | — |
| R-4 | Recipe System | code-wrong | open | — |
| R-5 | Recipe System | code-wrong | open | — |
| R-6 | Recipe System | code-wrong | open | — |
| R-7 | Recipe System | code-wrong ("Recipe references" half) / uncitable ("Supporting Objects" half) | open | — |
| A-0 | Analysis | code-wrong (tracking-file gap) | **RESOLVED** — file populated | `f4d6cb8` |
| A-1 | Analysis | code-wrong (citation provenance) | **RESOLVED** — headers corrected | `f4d6cb8` |
| A-2 | Analysis | code-wrong, already honestly disclosed | open, accurately disclosed | — |
| A-3 | Analysis | code-wrong | open — newly disclosed by this pass, not tracked anywhere before it | — |
| A-4 | Analysis | code-wrong | open — newly disclosed | — |
| A-5 | Analysis | code-wrong | open — newly disclosed | — |
| A-6 | Analysis | uncitable against this spec; correct against CLAUDE.md | not an open gap | — |
| A-7 | Analysis | code-wrong (the 6-field parity half); code-wrong, newly disclosed, still open (the broader §9.7 field set, for both engines) | **PARTIALLY RESOLVED** — parity with Validation's 6 fields fixed; §9.7's larger field set (engine_version, started_at/completed_at, output_detail_level, sample_policy, failure_reason) remains open for both Analysis and Validation | `085f8e2` (Phase 2 item 2) |
| T-1 | Table Repository | code-wrong (citation provenance) | **RESOLVED** — header corrected | `f4d6cb8` |
| T-2 | Table Repository | code-wrong | **RESOLVED** — field nesting conformed | `cb94e43` (Part B item 5; `f4d6cb8` fixed only the citation, not the structural swap) |
| T-3 | Table Repository | code-wrong | open | — |
| T-4 | Table Repository | code-wrong | open | — |
| T-5 | Table Repository | code-wrong | open | — |
| T-6 | Table Repository | code-wrong | open | — |
| T-7 | Table Repository | code-wrong | open | — |
| T-8 | Table Repository | code-wrong | open | — |
| T-9 | Table Repository | uncitable | open — do not delete/extend, per the owner's explicit instruction | — |
| T-10 | Table Repository | spec-ambiguous (wording tension, not a clear violation) | open, flagged for a maintainer's confirmation | — |
| P-1 | Project Workspace | code-wrong | **RESOLVED** — Dataset mutation conformed | `0ae0a09` (Part B item 1) |
| P-2 | Project Workspace | code-wrong | open — Part C: recorded as design target, not built | — |
| P-3 | Project Workspace | code-wrong | open — Part C: recorded as design target, not built | — |
| P-4 | Project Workspace | code-wrong, already honestly disclosed | open, accurately disclosed | — |
| P-5 | Project Workspace | code-wrong ("Recipe references" half) / uncitable ("Supporting Objects" half) | open | — |
| P-6 | Project Workspace | not a spec violation — spec is silent here | not an open gap | — |
| P-7 | Project Workspace | code-wrong (structural gap, no false citation to correct) | open | — |
| RR-0 | Report Repository | code-wrong (citation provenance, systemic) | **PARTIALLY RESOLVED** — open_report's own citation fixed in Part B; the dozens of other sites across report_repository.rs/report.rs/report_*.rs are still open (see "Remaining stale citations" below) | `b1a92fa` (Part B item 2, `open_report` only) |
| RR-1 | Report Repository | code-wrong | **RESOLVED** — open_report state gating conformed | `b1a92fa` (Part B item 2) |
| RR-2 | Report Repository | code-wrong (absence) | open | — |
| RR-3 | Report Repository | code-wrong (false claim, not a spec divergence) | **RESOLVED** — comment corrected | `f4d6cb8` |
| RR-4 | Report Repository | code-wrong (citation provenance, wrong document) | open — not yet rewritten | — |
| RR-5 | Report Repository | uncitable | open | — |
| RR-6 | Report Repository | not a divergence — scope fact, no false claim anywhere | not an open gap | — |
| V-0 | Validation | code-wrong (citation provenance, systemic + 2 wrong-content mis-citations) | **PARTIALLY RESOLVED** — the labels directly in Part B's own fixed functions are corrected; the broader file-by-file relabeling is still open | `f4d6cb8` (broad pass) + `b1a92fa`/`4cff409`/`4696675` (Part B's own touched functions) |
| V-1 | Validation | code-wrong (false claim, not a spec divergence) | **RESOLVED** — comment corrected | `4191920` (Phase 1's Part A commit — **not** one of the five Part B items) |
| V-2 | Validation | spec-ambiguous / conflicts with CLAUDE.md INV-009 | **RESOLVED per the owner's explicit ruling** — INV-009 amended, see below | `4191920` (Part A — INV-009/ADR 0009, not a Part B item) |
| V-3 | Validation | code-wrong (narrower parameter shapes) | open | — |
| V-4 | Validation | code-wrong (citation provenance) | **RESOLVED** — headers corrected | `f4d6cb8` |
| V-5 | Validation | code-wrong | **RESOLVED** — reference-unresolved check added (the `RuntimeColumnMapping` half was found, on inspection, to need no separate fix — see the commit) | `4cff409` (Part B item 3) |
| V-6 | Validation | code-wrong | **RESOLVED** — log entry enriched | `4696675` (Part B item 4) |
| V-7 | Validation | not a gap — satisfied structurally, just not via the mechanism the spec implies | not an open gap | — |
| V-8 | Validation | not a divergence — no UI exists yet to check against the spec | not an open gap | — |

### Remaining stale citations (Part A step 3 — honest accounting of what this pass did and did not reach)

Rewriting *every* fabricated "B.N"/"Part A-F"/"A.N" label to a real
`§N.N` citation, project-wide, is a large mechanical pass across many
files (Report Repository and Validation alone carry dozens of
near-identical instances, per the counts above). This pass fixed the
labels on every function/type Part B's five behavior fixes actually
touched (`open_report`, `run_validation_on_dataset`,
`validate_standard`'s rule-execution loop, `definition_diagnostics.rs`,
`validation_ruleset.rs`'s relevant doc comments) plus the module headers
across Inspection/Analysis/Table Repository/Validation
(I-1/A-1/T-1/V-0/V-4). It did **not** reach the remaining fabricated
labels in: `repositories/report_repository.rs` (most of RR-0's table),
`engines/report.rs` (the "Part D"/"Part C"/"Amendment 9"-as-wrong-topic
instances), `types/report_registration.rs`, `types/report_inspection.rs`/
`report_analysis.rs`/`report_comparison.rs`/`report_lineage.rs`'s
remaining boilerplate doc comments, `engines/validation/catalogue.rs`,
`engines/validation/functions.rs`, `commands/project_workspace.rs`'s
"Part A/B/C" labels outside the five functions already touched, and the
internal-task-history references in `report_audit_tests.rs`/
`report_lineage_tests.rs`/`report_comparison_tests.rs` (most of which are
UNCITABLE anyway, not just mislabeled — see RR-0/RR-5). Stated plainly
rather than silently left implied as done: this is a real, separately
schedulable follow-up, not completed in this pass.

---

## Inspection

**Reconciled against:** `docs/specs/INSPECTION_REPORT_DESIGN_SPEC.md`

### I-1 — Fabricated citation keys throughout the Inspection engine (not a behavior bug, a provenance bug)
Every `A.1`–`A.6` and `Amendment 2`/`Amendment 3`/`Amendment 4` label used across
`crates/nikti-core/src/engines/inspection/{mod.rs,sections.rs,metric_dictionary.rs,threshold_registry.rs,reserved.rs}`
does not exist anywhere in the real spec. The real spec has exactly two
numbered amendments: **Amendment 1** (§6.11, heatmap/box-plot/correlation-matrix
restriction) and **Amendment 7** (§6.13, trust-label vocabulary) — confirmed
directly via `grep -n "Amendment" docs/specs/INSPECTION_REPORT_DESIGN_SPEC.md`.
The engine's own module header (`mod.rs:1-4`) self-discloses why: it was
written "as summarized in the governing task prompt — the full source spec
was unavailable in this repository at implementation time." The underlying
*behavior* behind most of these fake citation keys does genuinely match a
real section of the spec (see below) — the citation KEYS have been corrected
to point at the real section numbers as part of this reconciliation pass;
this entry exists so the fact that they were ever wrong is not lost.

### I-2 — "Column Relationships" never renamed to "Column Pair Measurements" in code/schema
`docs/specs/INSPECTION_REPORT_DESIGN_SPEC.md` §2.16 (line 198-200), §7 (line 915),
and Implementation Doctrine item 9 (line 939) require the "Column Relationships
→ Column Pair Measurements" terminology correction to bind "throughout the
report, its UI labels, **and its underlying schema**" — the same way
`columns_with_100pct_uniqueness`, `completeness_map`, `QuartileIqrSummary`, etc.
were correctly renamed elsewhere in the same engine. This one rename was never
applied. Confirmed directly, still present as of this writing:
- `crates/nikti-core/src/engines/inspection/sections.rs:710` — `pub struct ColumnRelationships`
- `crates/nikti-core/src/engines/inspection/sections.rs:714,719,729,733` — fn/field names
- `crates/nikti-core/src/engines/inspection/mod.rs:77,153,171,195` — `InspectionResults.column_relationships` field, and the literal string `"Column Relationships"` in the sampling-disclosure `affected_sections` list
- `crates/nikti-core/src/engines/inspection/metric_dictionary.rs:84` — metric `section` field still `"Column Relationships"`
- `crates/nikti-core/src/engines/inspection/tests.rs:233,235,238,239` — test name and comment

The engine's own regression test for superseded vocabulary
(`tests.rs:296-308`, `BANNED_CORRECTED_TERMS`) does **not** include "column
relationships" in its list (`["candidate key", "correlation matrix", "box
plot", "heatmap", "issue index", "issue table"]`), so this divergence is
invisible to the engine's own test suite as it stands — not fixed here, since
that would require either a 7th banned term (which would immediately fail
against the real, uncorrected code) or the rename itself, and either is a
code change this task does not make unilaterally.

### I-3 — Threshold Registry missing 2 of 9 required threshold categories
`docs/specs/INSPECTION_REPORT_DESIGN_SPEC.md` §3.2 (lines 314-328) names 9
required threshold categories. `ThresholdRegistry`
(`crates/nikti-core/src/engines/inspection/threshold_registry.rs:13-47`) has
fields for 7 of them (rare values, high missingness, high cardinality, very
long text, row high-missingness, format variation, pattern dominance).
Missing: **"values outside fixed numeric boundary"** (no IQR-outlier-boundary
field, and no corresponding count anywhere in `NumberProfile`, spec §2.8 line
120) and **"type stability"** (no field, and no type-stability percentage
anywhere in `DataTypes`, spec §2.5 line 90).

### I-4 — Cross-cutting: per-section field coverage falls short of the spec's own "V1 Essential + Signature, nothing deferred" claim
`sections.rs:1-3`'s own header comment ("the 20 V1 Essential + V1 Signature
sections... every computed value here is exact/full-data unless...") echoes
the spec's §2 intro (line 45: "Signature items are not deferred") but two
spot-checked sections fall well short of even their own V1 Essential list:
- **Completeness** (§2.4 line 78 requires: total missing values, missing %,
  missing by column, missing by row, null count, empty-string count,
  blank-string count, complete row count, incomplete row count, columns
  ranked by missingness). Code's `Completeness` struct
  (`sections.rs:141-180`) has only `overall_missing_ratio`,
  `completeness_map`, `high_missingness_columns` — no row-level counts, no
  null-vs-empty-string distinction, no complete/incomplete row counts, no
  explicit ranking.
- **Number Profile** (§2.8 line 118 requires: count, missing count, zero
  count, positive count, negative count, min, max, range, mean, median,
  std dev, quartiles). Code's `NumericColumnProfile`
  (`sections.rs:281-342`) has only `min, max, mean, std_dev, quartiles`.

Not claimed to be exhaustive across all 20 sections — these two were
spot-checked directly; a full per-section audit against every one of
§2.1–§2.20's field lists is follow-up work, not done here.

### I-5 — Zero implementation of the Visual Design System (Chapter 6) in the frontend
`docs/specs/INSPECTION_REPORT_DESIGN_SPEC.md` Chapter 6 (~370 lines) specifies
the DataSutra-based visual design system: Column Cards, the five-layer report
architecture, the Inspection Snapshot page, and per-table/chart/export-format
visual rules. `src/components/shared/ReportViewer.tsx`'s `GenericContentView`
renders Inspection content as a raw `Object.entries`/`JSON.stringify` dump —
no Column Card component, no DataSutra tokens, no Snapshot page, no
five-layer structure exist anywhere under `src/`. This is a flagged absence,
not a wording mismatch: there is no code or comment claiming otherwise to
correct.

---

## Recipe System

**Reconciled against:** `docs/specs/RECIPE_SYSTEM_DESIGN_SPEC.md` (sister spec: `docs/specs/PROJECT_WORKSPACE_DESIGN_SPEC.md`)

### R-1 — `promote_operation_log_to_recipe`'s selection mechanism is the discarded design pattern, just not byte-for-byte
The spec's own introduction (line 5) and Chapter 3 (line 435) explicitly flag
an earlier draft's "manual, arbitrary selection of individual Project
Operation Log entries (`selected_log_entry_ids`)" as **superseded and
discarded**, replacing it with: promotion must always be derived from "the
transformation lineage of one selected output Dataset" (line 483, "Amendment
1 / hard rule").

`crates/nikti-core/src/commands/project_workspace.rs:489-510`
(`promote_operation_log_to_recipe`) takes `step_range: Range<usize>` — a
caller-supplied, manually-chosen numeric window over the log — with **no
`output_dataset_id` parameter and no lineage derivation at all**. This is not
a literal `selected_log_entry_ids: Vec<LogEntryId>` field, but it is the same
discarded category the spec calls out by name: manual/arbitrary selection,
never derived from an output Dataset's real transformation lineage. Test
evidence that the selection really is arbitrary, not lineage-derived:
`project_workspace_tests.rs:227` promotes range `1..2`, `:436` promotes
`0..1`, `:444` promotes `0..99` — callers pick an arbitrary numeric window,
never "the output Dataset this snapshot proves."

**DESIGN TARGET (Part C — recorded, not built, in the "Conform the Code
to the Frozen Specs" task):** promotion must derive its eligible entries
from `RECIPE_SYSTEM_DESIGN_SPEC.md` Chapter 3's output-Dataset-lineage
model (an `output_dataset_id` parameter, walking that Dataset's real
transformation history backward via `source_dataset_id`/the Project
Operation Log — the same traversal `generate_lineage_report` already
performs for a different purpose) — never a raw `step_range` over the
log. `commands::promote_recipe`'s bridging to
`promote_operation_log_to_recipe` is **blocked** on this redesign and
must not be attempted until it lands; bridging to the current
`step_range`-based signature would just wire the discarded pattern up to
a public command, not fix it.

The doc comment directly above the function (lines 484-488) is accurate
about the narrower thing it claims (INV-007: no Table/Report/TableEventLog id
can reach this signature) but does not mention this deeper divergence — a
reader could come away believing the function is spec-correct once bridged
to `promote_recipe`, when the selection mechanism itself needs to change
first. Flagged as the major, specifically-named divergence the task's prompt
anticipated, not a minor one.

### R-2 — `apply_recipe_to_dataset` executes any Recipe version with no active/released gating
`docs/specs/RECIPE_SYSTEM_DESIGN_SPEC.md` §6.7 (line 1059), §10.2 (line 1595),
§10.4 (lines 1605-1608), and Final Freeze rules 9-10 (lines 1983-1984) require
that only an **active**, released Recipe Version may execute; draft,
superseded, and archived versions must not. `Recipe`
(`crates/nikti-core/src/types/recipe.rs`) has no version-state field at all —
only a plain `version: u32` that increments on every `set_steps` call — and
`apply_recipe_to_dataset` (`project_workspace.rs:470-482`) runs unconditionally
with no state check, no hash comparison, against whatever version is loaded.
Every Recipe version this codebase can load is unconditionally executable.

### R-3 — `Recipe` carries a single `source_operation_log_entry`, not the spec's `source_log_entry_ids` list
`docs/specs/RECIPE_SYSTEM_DESIGN_SPEC.md` Chapter 2 §2.3 (line 183, example
at line 160) requires a Project Recipe Snapshot to carry the full list of
promoted log entries (`source_log_entry_ids`, plus `source_log_fingerprint`,
`snapshot_hash`). `Recipe::new`/`promote_operation_log_to_recipe` keep only
`slice[0].id()` — the first entry in the promoted range — discarding every
other promoted entry's id and the fingerprint/hash fields entirely.

### R-4 — `steps: Vec<TransformationOperation>` has no Recipe Step object model
`docs/specs/RECIPE_SYSTEM_DESIGN_SPEC.md` Chapter 2 §2.7 (lines 321-367)
defines a Reusable Recipe Step contract with `recipe_step_id`,
`display_order`, `operation_catalogue_id`, `input_bindings`/`output_binding`,
`editor_binding`, `validation_status`. The codebase stores bare
`TransformationOperation` enum values directly — no such object model exists
anywhere.

### R-5 — No draft/released immutability on Recipe versions
`docs/specs/RECIPE_SYSTEM_DESIGN_SPEC.md` Chapter 2 §2.6 (lines 313-319) and
§2.10 (lines 393-398): "Only draft versions are editable. Released active
versions are immutable. Editing an active version creates a new draft
version." `Recipe::rename`/`set_steps`
(`crates/nikti-core/src/types/recipe.rs:63-75`) mutate the same object in
place regardless of version, and `KnowledgeRepository::update_recipe`
(`crates/nikti-core/src/repositories/knowledge_repository.rs:14`) is an
unscoped full-object replace with no draft/version distinction at all — there
is no "released" state to protect in the first place.

### R-6 — No Recipe execution start/completed/failed log-entry types
`docs/specs/RECIPE_SYSTEM_DESIGN_SPEC.md` §10.12 (lines 1701-1753) requires
distinct `recipe_execution_started`/`recipe_execution_completed`/
`recipe_execution_failed` log-entry types carrying `execution_id`,
`recipe_hash`, `input_binding_summary`, `executed_step_count`. Confirmed via
grep: none of these strings or fields exist anywhere in `crates/`. The
codebase instead tags ordinary per-operation transformation log entries with
an optional `recipe_id`/`recipe_version` pair — real data, but not the
separate execution-lifecycle evidence entries the spec's runtime contract
requires.

### R-7 — "Supporting Objects" section in `ProjectNavigator.tsx` cites nothing that exists in any of the seven specs
`src/components/project-workspace/ProjectNavigator.tsx:18-27`'s comment
describes "Recipe references" and "Supporting Objects" as "part of the
product spec's own section list for this panel." Checked: `RECIPE_SYSTEM_DESIGN_SPEC.md`
never uses the phrase "Recipe References" and has no Project Navigator panel
section at all. "Recipe references" loosely matches
`PROJECT_WORKSPACE_DESIGN_SPEC.md` §3.10's "Reusable Recipe References"
required section (not an exact name match, but close enough to trace). **"Supporting
Objects" does not appear in any of the seven frozen specs at all** (grepped
all seven, case-insensitive, zero hits) — this citation cannot be traced to
any design document now in this repository. It may mean the relevant design
chat was never captured, or the concept was invented independently.

---

## Analysis

**Reconciled against:** `docs/specs/ANALYSIS_DESIGN_SPEC.md`

### A-0 — `ANALYSIS_CATALOGUE_KNOWN_GAPS.md` was empty
Confirmed directly (`wc -c` = 1 byte, just a newline) despite `ANALYSIS_DESIGN_SPEC.md`
line 396 naming it as the place AP-013/AP-018's deferrals are tracked, and
`docs/specs/README.md` describing it as already populated. Populated for
real as part of this pass with the two gaps the spec itself names (A-2
below); the broader, previously *undisclosed* gaps found by this pass (A-3,
A-4, A-5) are tracked here instead, since they go beyond what either the
spec's own implementation-status note or that file's name anticipated.

### A-1 — Stale "spec unavailable" module headers
`crates/nikti-core/src/types/analysis_procedure_params.rs:1-3`,
`crates/nikti-core/src/types/analysis_ruleset.rs:1-2`, and
`crates/nikti-core/src/engines/analysis/mod.rs:1-4` each state the source
spec "was unavailable in this repository at implementation time." Now
stale — fixed to cite `docs/specs/ANALYSIS_DESIGN_SPEC.md` directly as part
of this pass. The content written against the informal summary turned out
to faithfully match the real spec everywhere spot-checked (AP-001
mandatory/un-disableable — Amendment 5, §1.12 ¶234; `AnalysisResult`
transience — Amendment 2, §1.18/§6.2; AP-019's "retention review" language
rule — Amendment 6, lines 677/688) — this was a citation-provenance problem,
not a behavior problem, for the parts checked.

### A-2 — AP-013/AP-018: the two gaps the spec already names, confirmed still accurate
`procedures.rs:728-734` (AP-013 `date_gap_table`) and `:995-999` (AP-018
`fd_exception_table`) both still match `ANALYSIS_DESIGN_SPEC.md`'s own §2.3
implementation-status note (line 396) and §2.6's per-procedure Outputs rows
(lines 588, 668) exactly — genuinely absent, exactly as both the spec and
the code comments say. Also confirmed: AP-012's regex table and AP-016's
segment breakdown, named in the same code's module header
(`procedures.rs:14-20`) as past gaps, have since been fixed for real (both
now have genuine computations) — the header is honest about this, not
stale.

### A-3 — Undisclosed output-table gaps beyond AP-013/AP-018 (new finding)
Diffing every procedure's actual `output_table(...)` calls in `procedures.rs`
against §2.6's per-procedure Outputs row turned up output tables the spec
requires that the code silently never produces, with no comment, warning,
or ledger entry disclosing any of them (confirmed absent from
`detail_storage_tests.rs`'s 13-row `ANALYSIS_PROCEDURES_WITH_FLAGGED_TABLES`
ledger too):

| Procedure | Spec requires (line) | Code produces | Missing |
|---|---|---|---|
| AP-001 | `scope_summary_table`, `variable_role_table` (434) | `scope_summary_table` only | `variable_role_table` |
| AP-002 | `derived_measure_summary_table`, `formula_lineage_table` (447) | first only | `formula_lineage_table` |
| AP-003 | `column_property_table` + type-specific summary tables (460-472) | `column_property_table` with only `distinct_count`/`null_count` | all type-specific tables and nearly all type-specific measures |
| AP-008 | 3 tables (525) | 2 | `pairwise_completeness_table` |
| AP-010 | 4 tables (549) | 3 | `missingness_by_group_table` |
| AP-011 | 3 tables (562) | 2 | `repeated_value_table` |
| AP-012 | 3 tables (575) | 2 | `pattern_by_group_table` |
| AP-015 | 4 tables (612) | 3 | `regex_frequency_table` |
| AP-018 | 4 tables (668) | 2 (plus the already-disclosed `fd_exception_table`) | `copresence_table` (undisclosed) |
| AP-019 | 4 tables (681) | 2 | `redundancy_group_table`, `attention_indicator_summary_table` |

(AP-004–AP-007, AP-009, AP-013, AP-014, AP-016, AP-017 produce exactly the
tables the spec lists, modulo the already-tracked gaps above.)

### A-4 — AP-017 and AP-009: undisclosed method-coverage gaps
`procedures.rs:934-953` (AP-017 Association Strength Ranking): only the
Numeric/Numeric case (Pearson) is implemented; the `else` branch
(`:946-948`) returns `(0.0, "unavailable")` for every other type
combination. `ANALYSIS_DESIGN_SPEC.md` §2.6 AP-017 "Default methods" table
(lines 648-656) requires distinct techniques for Numeric/Numeric,
Numeric/Categorical, Binary/Numeric, Binary/Categorical, and
Categorical/Categorical — 1 of 5 implemented. `analysis_procedure_params.rs:20-25`
(AP-009 `BoundaryMethod`): 3 variants (`Iqr, ZScore, Percentile`); spec §2.6
AP-009 (line 539) requires 5 (`IQR_1_5x, IQR_3x, z_score, percentile,
date_boundary`), and `procedures.rs:491` hardcodes only the 1.5× IQR
multiplier — no `IQR_3x` or `date_boundary` path exists. Neither gap is
flagged anywhere.

### A-5 — AP-018's dependency-type parameter is also narrower than disclosed
`AnalysisProcedureParams::DependencyCandidateExplorer { columns: Vec<String> }`
(`analysis_procedure_params.rs:89-90`) has no `dependency_type`,
`missing_policy`, or `condition_expression` parameter at all, vs. spec
`ANALYSIS_DESIGN_SPEC.md` line 666 ("Parameters | dependency type, missing
policy, condition expression"). 4 of the spec's 5 "supported dependency
measurements" (line 671: `functional_dependency_candidate`,
`conditional_dependency_candidate`, `co_presence_dependency`, and arguably
`candidate_key`) have no implementation path at all — only
`composite_uniqueness` does.

### A-6 — Python sidecar/exception-list comments are correctly uncitable against this spec
`docs/adr/0004-...md`, `docs/adr/0007-...md`, and
`crates/nikti-core/src/engines/analysis/python_ops.rs:1-18` all cite
CLAUDE.md INV-010/INV-029 by name, never this spec — confirmed correct:
`ANALYSIS_DESIGN_SPEC.md` never mentions "sidecar" or "python" anywhere in
its 1814 lines (grepped, zero hits). No action needed; noted so this isn't
mistaken for an unchecked gap. Separately (not spec-related): ADR 0007
line 57-58 says `python_ops.rs` "does not exist... because there is nothing
to register" — but the file demonstrably exists; stale ADR prose from
before the file was added, not a functional bug.

### A-7 — `run_analysis_on_dataset`'s Project Operation Log entry was as thin as Validation's used to be (real functional gap, now resolved — plus a larger disclosed gap)
`project_workspace.rs`'s `run_analysis_on_dataset` appended a bare
`ProjectOperationLogEntry::new(..., "run_analysis")` with no identifiers at
all — the same gap V-6 named for Validation before Phase 1 item 4 fixed
it. `ANALYSIS_DESIGN_SPEC.md` §9.3 ("Dataset analysis → Project Operation
Log"), §9.7 ("Execution Audit Requirements"), §9.9 ("Log Immutability
Rules") require real identifiers, matching Validation's own §4.20/§5.14/
§9.9 citations for the identical concept.

**RESOLVED** (Phase 2 item 2): added
`ProjectOperationLogEntry::new_analysis_run`, reusing the exact six
fields `new_validation_run` already established
(`ruleset_id`/`ruleset_version_id`/`execution_id`/`report_id`/
`result_status`/`actor`) rather than inventing a second, divergent shape
— both engines' specs name the same identifier set for this log entry.
`execution_id`/`execution_status` are captured from the real
`AnalysisResult` returned by `analyse_standard`, before it moves into
`generate_analysis_report`.

**Still open, newly disclosed by this pass:** §9.7's own Execution Audit
Requirements list MORE fields than Validation's §4.20/§5.14/§9.9 ever
named for the log entry: `engine_version`, `started_at`/`completed_at`,
`requested_by` (redundant with `actor` as implemented — not a gap),
`output_detail_level`, `sample_policy` (if used), `failure_reason` (if
failed). None of these are recorded on `ProjectOperationLogEntry` today,
for either engine. This task's scope was explicitly "give Analysis runs
the equivalent fields Validation got" — parity, not full §9.7
compliance — so the six-field parity is resolved and this larger,
asymmetric gap (present for Validation too, just never named until this
pass compared the two specs directly) is recorded here rather than
silently implied closed.

---

## Table Repository

**Reconciled against:** `docs/specs/TABLE_REPOSITORY_DESIGN_SPEC.md`

### T-1 — Stale "source document does not exist" header
`crates/nikti-core/src/types/table.rs:1-8` claims the source document
doesn't exist in this repo. Now stale — fixed to cite the real spec
(Chapter 2, "Table Object Model"). Not itself a behavior bug, but feeds
directly into T-2/T-3 below, where the object shape it describes does
diverge.

### T-2 — `CreationSource`/`SourceProvenance` field nesting is swapped vs. spec
`ANALYSIS_DESIGN_SPEC.md` — no, `TABLE_REPOSITORY_DESIGN_SPEC.md` §2.4
canonical object (lines 337-351), §2.9/§2.10, requires `source_type` to
live under `source_provenance` and `source_project_id`/`source_dataset_id`
to live under `creation_source`. Confirmed directly:
`crates/nikti-core/src/types/table.rs:47-60` has it backwards — `CreationSource`
carries `source_type`, `SourceProvenance` carries `source_project_id`/
`source_dataset_id`. The *value pairing* Amendment 4 cares about
(`creation_source_type=import` ↔ `source_type=csv`, etc.) is correct; only
which object each field lives under is swapped. Consistent across the Rust
type, every real call site (`commands.rs:66-67`, `project_workspace.rs:190-191`),
and the TS mirror (`src/utils/ipc.ts:205-214`) — a systemic, not isolated,
divergence. Also missing entirely (not misplaced, simply absent):
`import_record_id`, `export_record_id`, `source_system`, `source_fingerprint`,
`source_modified_at`.

### T-3 — `Table`/`AdminState` missing required/conditional fields
`table.rs:142-153` has no `table_object_schema_version`, `registered_at`,
or `registered_by` (spec §2.4/§2.5 required fields, lines 330-336, 393-394).
`AdminState` (`table.rs:112-117`) has no `archived_by`, `archive_reason`,
or `unavailable_reason` (spec §2.4/§2.7/§7.3, lines 382-387, 412-415,
1556-1563) — confirmed via repo-wide grep, all three strings appear zero
times in `crates/` or `src/`. This cascades into T-5 below (archive/restore
take no reason) and T-6 (Recent Tables view has no `registered_at` to sort
by).

### T-4 — `retry_table_availability_check` only handles `Unavailable`, not `Registered`
`table_workspace.rs:269-287` no-ops for any state but `Unavailable`. Spec
§4.16 (line 947) and §5.15 (line 1175) both name eligibility as
`table_state in {registered, unavailable}` — a `Registered` Table stuck
mid-sequence is explicitly one of the two states this action should cover.

### T-5 — `archive_table`/`restore_table` take no reason; `restore_table` doesn't check content-loadability
`commands.rs:397-407` / `table_workspace.rs:256-267`. Spec §1.22 (257),
§3.15 (688-690), §7.4 (1571), §7.10 (1665) all require: Archive accepts an
optional reason; Restore requires confirmation AND "content loadable."
Neither exists — `restore_table` unconditionally flips `Archived→Available`
with no check that `content_ref`/`data_fingerprint` can actually load, and
no code path anywhere stores an archive reason. `src/components/table-workspace/Toolbar.tsx:154-169`
compounds this on the frontend: no confirmation modal, no reason field,
for either action.

### T-6 — "Recent Tables" view: wrong sort field, missing state filter
`src/components/table-workspace/TableNavigator.tsx:27-40` sorts by
`created_at` and applies no `table_state` filter. Spec §4.5 (lines 822-828,
839) requires `table_state = available` and sort by `registered_at` desc —
and `registered_at` doesn't exist in the object model at all (T-3), so this
can't be fixed without that field existing first. Unguarded by any test
(`TableNavigator.test.tsx` has zero "Recent Tables" assertions).

### T-7 — `table.open_dictionary` never disabled when no dictionary exists
`Toolbar.tsx:88-90` enables the button for any selected Table. Spec
§3.16/§4.17/§5.18 (Disabled Action Rules, all three) and §4.16 (line 937)
require disabling when `data_dictionary_id` is absent. The backend gating
primitive (`dictionary_action_allowed`, `table_workspace.rs:91-93`) exists
but nothing in the UI consults it before enabling the click. Non-destructive
(clicking just returns a `NoDictionaryReferenced` navigation value) but a
precise divergence from three separate spec tables.

### T-8 — `table.retry_availability_check` button not state-gated
`Toolbar.tsx:170-172` only checks `noSelection`. Same eligibility rule as
T-4 (`table_state in {registered, unavailable}`) — button is clickable for
Available/Archived Tables too, where it silently no-ops per T-4.

### T-9 — `purge_table`/`PurgedRef`: UNCITABLE against all seven specs
`commands.rs:909-920`, `types/purged_ref.rs`. Grepped all seven specs for
"purge" — zero matches anywhere. `TABLE_REPOSITORY_DESIGN_SPEC.md` instead
repeatedly states "No destructive Table delete exists in V1" (freeze rule
88 and six other locations) with no carve-out for a content-reclaim/
tombstone mechanism. The code's own comment argues compatibility with
INV-002 (identity/metadata survive; only bytes are reclaimed) — a plausible
reading, but one the spec text doesn't support or contemplate anywhere.
Invented without textual basis in the now-authoritative document. Also
consumed by the Lineage engine's `archived_or_purged` concept
(`commands.rs:704-706`), compounding exposure if this concept needs rework.

### T-10 — One caveat on an otherwise-confirmed match
The core state-action matrix (`table_action_allowed`, `table_workspace.rs:68-86`)
genuinely matches spec §4.16/freeze rules 59-64, verified against real
behavior and an exhaustive test (`table_workspace_tests.rs:50-77`), not just
the comment. One wording tension worth a maintainer's confirmation, not a
clear divergence: spec §4.16 lists "policy allows" as a condition on
Archive (945) and Restore (946) themselves, but the code's
`archived_open_policy` parameter governs only the Archived+OpenReadonly
cell — Archive-from-Available and Restore-from-Archived are unconditionally
`true` regardless of the policy flag.

---

## Project Workspace

**Reconciled against:** `docs/specs/PROJECT_WORKSPACE_DESIGN_SPEC.md`

### P-1 — Transformation mutates the Dataset in place instead of creating a new output Dataset
The single biggest divergence in this subsystem, confirmed consistently
across 6 files. Spec §1.7 "Dataset mutability precision" (line 86): "Project
Dataset *data content* must not be mutated in place by transformations in
V1. Transformation and Recipe execution create new derived output
Datasets." Also §6.7 (1016-1023) and §1.14 Hard Rules 6-7 (166-167):
"Input Datasets must not be overwritten"; "Successful Transformation or
Recipe execution creates one new output Dataset." Confirmed directly:
`crates/nikti-core/src/types/dataset.rs:198-229` (`apply_change`) mutates
`self.content_ref`/`schema`/`row_count` on the *same* `Dataset`, same id, in
place (only taking a snapshot of the prior state first, bounded to
`MAX_SNAPSHOTS`). `crates/nikti-core/src/commands/project_workspace.rs:264`
(inside `run_transformation_steps`) calls exactly this, then
`dataset_repo.save(dataset.clone())` (line 287) — saving the same
`dataset_id` back, never constructing a new `Dataset::new(...)`.
`engines/transformation/mod.rs:24-29`'s doc comment frames in-place-vs-new
as a free "command-layer decision" — per spec it is not a choice in V1;
only `create_new_dataset` is the allowed commit mode (§6.7 line 1021), and
the command layer in fact implements the disallowed option.

This single fact is also why `types/report_audit.rs:29-36` and
`types/report_lineage.rs:25-54` both independently, honestly self-document
that `input_dataset_id == output_dataset_id` always, and why
`LineageEdge::TransformationRun` is a self-referencing edge (see
SPEC_DIVERGENCES.md's Recipe System section, R-1/R-2, which this same fact
also underlies — `apply_recipe_to_dataset` can't create a second Dataset id
either, for the identical reason).

### P-2 — No "Project Recipe Snapshot" evidence object; Recipe Promotion writes straight into the Knowledge Repository
Confirmed via exhaustive grep: zero occurrences of `RecipeSnapshot`,
`project_recipe_snapshot`, or any duplicate-to-reusable-recipe function
anywhere in the codebase. Spec §1.11 "Recipe Lineage Boundary" (119-128):
"Correct lineage flow: Transformation execution → Project Operation Log
evidence → selected output Dataset lineage → **Project Recipe Snapshot** →
**Duplicate** → Reusable Recipe." `promote_operation_log_to_recipe`
(`project_workspace.rs:489-510`) collapses this entire two-stage pipeline
into one step that calls `knowledge_repo.insert_recipe(...)` directly — no
Project-owned Recipe Snapshot evidence object is ever created. (This is the
same function as Recipe System's R-1/R-3.)

### P-3 — Recipe Promotion operates on an arbitrary log-index range, not one output Dataset's lineage
Spec §5.12 "Promotable Lineage Rules" (894-899): "Hard rule: Recipe
Promotion must derive eligible entries from the lineage of one selected
`output_dataset_id`." §1.11 (125): "must not promote arbitrary disconnected
log entries." `promote_operation_log_to_recipe`'s only selection mechanism
is `step_range: Range<usize>` — no `output_dataset_id` parameter anywhere,
no lineage-derivation check. Test evidence it's genuinely arbitrary:
`project_workspace_tests.rs:227,436,444` promote ranges `1..2`, `0..1`,
`0..99` — callers pick an arbitrary numeric window, never "the lineage of
one output Dataset." (Identical underlying fact to Recipe System's R-1.)

### P-4 — `PendingTransformationPlan` predates the spec and now diverges from it (self-acknowledged)
`types/pending_transformation_plan.rs:1-10` explicitly says this type "did
not exist anywhere in this codebase before this task" and was "the minimal,
reasonable reading" before any real spec existed. Spec §6.8 (1025-1030)
requires `input_dataset_id`, per-operation enabled/disabled state,
diagnostics, and output Dataset name; the real struct
(`pending_transformation_plan.rs:18-26`) has only `id, project_id,
dataset_id, name, operations, created_at` — missing enabled/disabled
state, diagnostics, output Dataset name, and uses `dataset_id` rather than
`input_dataset_id`. `src/components/project-workspace/PendingPlanPanel.tsx:12-17`
already self-discloses this gap in its own comment ("it has NO
`plan_state`/`definition_status` field, unlike the product spec's
description of this panel... nothing is fabricated to match the spec's
wording") — confirmed accurate against the real spec text now checked in;
no action needed beyond confirming the self-report is still true.

### P-5 — "Project Navigator" naming and "Recipe References"/"Supporting Objects": UNCITABLE
`src/components/project-workspace/ProjectNavigator.tsx:13-16` claims
"Project Navigator" (not "Explorer") is "per the product spec's own
naming." Checked: `PROJECT_WORKSPACE_DESIGN_SPEC.md` never uses either
"Navigator" or "Explorer" as a naming contrast — §2.7 "Left Project
Navigation" is the actual spec term, and the spec never contrasts it with
"Explorer." Checked the other six specs too: "Navigator"/"Explorer" appear
only in unrelated contexts (Analysis/Validation Ruleset Manager panels;
AP-003 "Column Property Explorer"). **UNCITABLE as worded.** Separately,
lines 18-21's "Recipe references"/"Supporting Objects" claim: "Recipe
references" loosely matches §3.10's "Reusable Recipe References" (a
different panel — the Recipes Panel, not the left nav); "Supporting
Objects" has zero hits in any of the seven specs. (Same underlying finding
as Recipe System's R-7 — reported independently by both subsystem passes.)

### P-6 — `transform_dataset_many`/`promote_recipe` reachability gaps: honestly self-disclosed, spec is silent
`commands.rs:523-537` (`transform_dataset_many`) and the `promote_recipe`
entry above are both openly `todo!()` with accurate comments describing
exactly what's missing, and both are in `sweep_wiring_tests.rs`'s
allow-list. Spec §6.3 (986) explicitly puts "Transformation Object Model;
Transformation Operation Catalogue" out of scope for this chapter, and
nothing elsewhere defines a multi-Dataset command-layer contract. **Not a
spec violation** — the spec is silent here, and the gap is honestly
self-documented, unlike P-1 through P-5.

### P-7 — Structural gaps noted but not independently "found" as mis-citations
`types/project_operation_log.rs:151-154`'s append-only claim genuinely
matches spec §5.4 (730-742) and is structurally enforced (`ProjectOperationLog`
exposes only `new()`/`append()`/`entries()`). But the entry *shape* itself
(`id, project_id, dataset_id, recorded_at, operation: String,
transformation_operation, recipe_id, recipe_version`) is far thinner than
spec §5.5's required envelope (`event_type`, `event_category`, `actor_id`,
`source_module`, `status`, `summary`, `entry_hash`, split
`input_dataset_id`/`output_dataset_id`). No comment claims conformance to
§5.5, so this isn't a "found citation" to correct, but it's directly
relevant to Validation's P-7-equivalent gap (see Validation V-5 below —
`run_validation_on_dataset`'s log entry has the identical thinness problem)
and to anyone implementing §5.5/§5.9-§5.15 next. Similarly, `types/project.rs`
(61 lines) is missing `project_state`, `created_by`, `last_modified_at/by`,
`referenced_table_ids`, `project_recipe_snapshot_ids`, and a Project-level
`report_refs` from spec §1.6's Minimum Project Object Contract — no comment
claims conformance, so not a mis-citation, but it's the reason no
archived-Project / disabled-action enforcement exists anywhere in the
command layer (only Table-level archiving exists).

---

## Report Repository

**Reconciled against:** `docs/specs/REPORT_REPOSITORY_DESIGN_SPEC.md` (with cross-references into `VALIDATION_DESIGN_SPEC.md` and `ANALYSIS_DESIGN_SPEC.md` where the real citation belongs there instead)

### RR-0 — Fabricated section labels throughout, systemic
`REPORT_REPOSITORY_DESIGN_SPEC.md` uses only decimal section numbers
(1.1–8) and "Amendment N" callouts — confirmed via grep, zero matches for
`"Part [A-Z]"`/`"B.[0-9]"`/`"nine-step"` anywhere in the file. The codebase
is nonetheless saturated with "B.1"/"B.3"/"B.4"/"B.5"/"C.7"/"Part A"–"Part F"
labels across `repositories/report_repository.rs`, `types/report_registration.rs`,
`types/report.rs`, `engines/report.rs`, every `types/report_*.rs` file, and
`src/components/shared/ReportViewer.tsx`. In the large majority of cases
spot-checked, the *content* behind the fabricated label genuinely matches a
real (differently-numbered) section — real mappings found:

| Fabricated label | Real section |
|---|---|
| B.1 | §2.5 (Amendment 9), §2.4/§2.8/§2.9 nested shape |
| B.3 | §6.5 Idempotency Rule, §6.7 Registration State Sequence |
| B.4 | §2.8/§6.17/§7.11 Amendment 2 (source-missing ≠ state change) |
| B.5 | §2.18 Hard Rule 10 (must not modify source objects) |
| C.7 | §2.11 Log References, §6.10 Log Integration |
| Part D (Validation report fields/sections) | `VALIDATION_DESIGN_SPEC.md` §5.8/§5.9 — wrong spec document entirely |
| Part F/F.1/F.2/F.5 (Analysis report fields/sections) | `ANALYSIS_DESIGN_SPEC.md` §6.10-6.17 — wrong spec document entirely |

Two labels have **no real match anywhere in any of the seven specs** at
all: the "Part A/B/C" comments describing comparison content-fetching
mechanics (`engines/report.rs:391-428`) and Lineage's node/edge
taxonomy/traversal rules (`types/report_lineage.rs`, whole file) — both are
implementation details / internal-task artifacts with no spec-level backing
anywhere, confirmed by checking all seven documents, not just this one.
`report_lineage.rs`'s comments openly cite "the Lineage Report task's own
Output" and "status audit 3" — i.e. admit their own non-spec origin, which
is honest but means they still point at chat history nobody can open,
exactly the problem this whole reconciliation pass exists to fix. Not
resolved here (would require either inventing spec text or redesigning the
comments' framing, neither of which this task does unilaterally) — flagged
as its own entry, RR-5.

### RR-1 — `open_report` does not enforce `report_state` gating before returning content (functional, not just a comment issue)
Spec §4.14 Action Eligibility Matrix: "Open Report | `report_state =
available` AND `content_ref` loadable." Freeze Rule 22 (line 1464):
"`registered` Reports cannot be opened, exported, printed or compared."
§3.10 step 2/4 require verifying `report_state` and `content_hash` before
opening. `commands::open_report` (`commands.rs:234-238`) does neither — it
calls `report_repo.get(report_id)` (returns the report regardless of
state) then unconditionally fetches content. Confirmed this is reachable in
practice: `run_registration_core` (`report_repository.rs:190-219`) writes
content into `content_store` (line 212) *before* checking
`fail_index_write`, so a report that stays `Registered` (index-write
failure, `CoreOutcome::StaysRegistered`) still has fully fetchable content
— `open_report` will successfully return it, directly violating the Freeze
Rule. No test exercises this (`report_viewer_tests.rs`, 70 lines, covers
only the happy-path Available case and an unknown-id rejection). The
frontend compounds this: `EventLogReportsPanel.tsx`/`ReportViewer.tsx`
render an "Open" affordance for every report regardless of `report_state`
— no disabled-state UI exists for registered/unavailable/archived reports.
Not fixed here (would require adding the state check plus a rejection test)
— this is the single most consequential functional finding in this
subsystem's pass.

### RR-2 — `ReportState` has no `Archived` variant; Chapter 7 (Archive/Restore) is entirely unimplemented
Spec §2.6 (283-295) lists six allowed state transitions including
`available ↔ archived`. `ReportState` (`report_registration.rs:20-24`) has
only three variants: `Registered`, `Available`, `Unavailable` — no
`Archived`. No `archive_report`/`restore_report` method exists on
`ReportRepository` anywhere. Not flagged as a known gap by any comment, so
a reader would not learn from the code that this is unimplemented.
Consistent with RR-6 below (the whole Report Repository UI Shell/Chapters
3-4 are also unbuilt) — this is the backend half of that same absence.

**RESOLVED (Phase 2 item 3) — the state, transitions, governed metadata,
open-gating, and search/visibility effects, NOT the full §7.6-§7.9
governance audit trail.** Added `ReportState::Archived`,
`archived_at`/`archived_by`/`archive_reason` governed fields (§7.3) on
all six Report types, `ReportRepository::archive_report`/`restore_report`
(`available -> archived`, `archived -> available`, §7.4/§7.10),
`commands::archive_report`/`restore_report`/`list_archived_reports`
(§4.9)/`list_visible_reports` (§1.8 "hidden from default views"), and
`open_report`'s `archived_open_policy` gate for opening an Archived
Report read-only (§7.10/Amendment 13) — the exact same fixed-at-the-
app-layer `ARCHIVED_OPEN_POLICY` concept already established for Tables,
reused rather than re-invented.

**Still explicitly NOT built, disclosed rather than implied done:**
§7.6-§7.9's dedicated Report Repository Governance Audit event log (its
own `audit_event_id`/`event_type`/atomic-with-state-change persistence
contract, separate from the Project Operation Log and Table Event Log)
— this item implemented the state and its direct effects, not a second
audit-log subsystem, which is a materially larger, separate piece of
work. `list_by_kind` itself was deliberately left untouched (still
returns every report of a kind regardless of state) rather than folding
the "hidden from default views" rule into it, since other real callers
(Lineage's `attach_report_edges`) depend on seeing archived reports too.
One restore failure path — `RestoreOutcome::ContentNotLoadable` — is
real code with no reachable test: the in-memory repository never loses
previously-stored content once registered, so there is no way, in this
test double specifically, to put a Report into a state where it's
`Archived` AND its content is unloadable. Stated here rather than
claiming a test that wasn't actually written.

**GATED (Phase 3 item 3) — `commands::archive_report`/`restore_report`
disabled until the audit trail named above exists.** Confirmed reachable:
`commands::archive_report`/`restore_report` are called by
`ipc_commands::archive_report`/`restore_report` (`crates/nikti-app/src/ipc_commands.rs`),
both registered as real Tauri commands in `main.rs`'s handler list — no
frontend code calls either yet (grepped `src/`, zero hits), but a
registered Tauri command is callable the moment anyone wires a UI
action to it, or by `invoke(...)` directly, with no further review
required. REPORT_REPOSITORY_DESIGN_SPEC.md §7.8's Atomic/Durable Audit
Rule states its own Hard rule in exactly these words: "do not apply
archive, restore, mark unavailable or mark available without durable
audit coverage." Since §7.6-§7.9's governance audit-event system is not
built (the gap this entry already named), that precondition can never
be satisfied today — so `commands::archive_report`/`restore_report` now
always return `CommandError::ReportGovernanceAuditNotImplemented`
before ever calling the repository, making an un-audited state change
through this command layer structurally impossible rather than merely
unlikely. `ReportRepository::archive_report`/`restore_report`
themselves are untouched, fully functional, and still covered by their
own tests (now called directly rather than through the gated command
layer) — only the command-layer entry point is disabled.

**Tracked prerequisite for re-enabling (not implemented in this task,
by explicit instruction):** build REPORT_REPOSITORY_DESIGN_SPEC.md
§7.6-§7.9's Report Repository Governance Audit event log — its own
`audit_event_id`/`event_type`/`previous_report_state`/`new_report_state`
shape (§7.6), the four approved state-change event types (§7.7:
`report_archived`, `report_restored`, `report_marked_unavailable`,
`report_marked_available`), and §7.8's atomic-or-sequenced persistence
rule (write a state-change-attempt audit event, apply the state change,
write a completion/failure audit event — in that order, if true
atomicity isn't available) — then remove this gate's two early
`return Err(...)` lines in `commands::archive_report`/`restore_report`
and restore their real delegation to `ReportRepository::archive_report`/
`restore_report` (visible in this file's own history, prior to the
Phase 3 item 3 commit, as a ready-made reference for what the
delegation looked like).

### RR-3 — `report_analysis_tests.rs:137`'s claim that comparison "remains `todo!()`... for every report kind" is factually false
Corrected in this pass (not merely re-cited) since it is a demonstrably
false statement about current behavior, not a stale citation label:
`NativeReportEngine::generate_comparison_report` (`engines/report.rs:719-790`)
is a full, real, tested implementation (kind-mismatch rejection,
schema-version-mismatch handling, structural diff, content hashing, report
construction), exercised in `commands/report_comparison_tests.rs` (348
lines) and backed by a real `register_comparison_report`
(`report_repository.rs:637-700`). This is a second, independent instance of
the exact staleness bug `engines/report.rs`'s own module doc already
describes catching once (status audit 3) — the fix evidently never
propagated to this sibling test file.

### RR-4 — `ValidationReport`/Validation-specific fields belong to the wrong spec in several comments
Several comments (e.g. `report_validation.rs:7-18`, `report_registration.rs:103-109`)
cite "Part D" for `report_template_version`/`source_validation_result_id`/
`execution_id` as if `REPORT_REPOSITORY_DESIGN_SPEC.md` defined them — it
doesn't (confirmed: that spec's Required Fields list, §2.5 line 277, and
Registration Request, §6.4 line 1060, are generic across all report
kinds). The real, correct source is `VALIDATION_DESIGN_SPEC.md` §5.8
(lines 604-621), which lists exactly these three fields. Content is
real and correct; only the cited document was wrong. Fixed in this pass
where the comment's primary subject was clearly the Report Repository
module (the field *definitions* themselves are Validation's own spec's
responsibility to cite, addressed in that subsystem's section instead).

### RR-5 — Comparison content-fetching mechanics and Lineage's content schema: genuinely uncitable against any of the seven specs
See RR-0's table — `REPORT_REPOSITORY_DESIGN_SPEC.md` explicitly disclaims
"Report content section schema" as out of scope (§2.1 line 205, §3.3), and
no other spec defines a Data Lineage Report's node/edge taxonomy either
(confirmed: `data_lineage_report` is named as a canonical report *type* in
§1.9/§2.7/Amendment 6, but its content is never defined by any of the seven
documents). These are legitimate engineering decisions, just not
spec-derived — the comments citing internal task history ("the Lineage
Report task's own Output," "status audit 3") are honest about this but
still point at unopenable chat history. Not resolved here.

### RR-6 — The Report Repository Workspace (Chapters 3-4: list/filter/archive/restore/compare UI) is entirely unbuilt
No component in `src/` implements the UI Shell, panels/views, or any
`report.*` canonical command names from §3.6 Amendment 18.
`ReportViewer.tsx:239-243`'s own comment already anticipates this ("and,
once it exists, the Report Repository workspace") — an honest forward
reference, not a false claim of completeness. Noted as a scope fact, not a
divergence, since nothing claims otherwise.

---

## Validation

**Reconciled against:** `docs/specs/VALIDATION_DESIGN_SPEC.md`

### V-0 — Fabricated section labels throughout, systemic (same pattern as Report Repository's RR-0)
Every Validation module's header states the real spec was unavailable at
implementation time (`types/validation_ruleset.rs:1-3`,
`engines/validation/mod.rs:1-4`, `types/validation_function_params.rs:1-4`),
and under that gap the implementers invented "Part A/B/C/D",
"A.N/B.N/C.N" shorthand that **does not exist anywhere in the real
spec** (which uses only `§N.N` and "Amendment N", confirmed by grep — real
Amendment numbers present: 1,2,3,4,5,6,7,9,10,11,12,13,14,16,17,18,19; no
8 or 15, those belong to other specs' own independent numbering). Two
specific mis-citations go beyond simple fabrication and actively point at
the *wrong real content*:
- `engines/validation/mod.rs:343` cites "Amendment 3" for catalogue
  rejection/unsupported `function_id` — the real Amendment 3 (§1.5 line
  102) is about Table/Dataset execution-metadata distinctness, unrelated.
  The real home for the catalogue-rejection rule is §3.4/§3.6 (lines
  387,393).
- `engines/validation/tests.rs:339` cites "Amendment 8" for "no
  `severity_threshold` gating exists in this engine" — **confirmed
  Validation's spec has no Amendment 8 at all** (grep, zero hits); "Amendment
  8" exists only in other specs with unrelated content. `severity_threshold`
  appears exactly once in the whole spec (§4.14 line 463, a Runtime-Manager
  execution-request field) and is notably absent from §8.4's engine-level
  Execution Request JSON — suggestive but not a sentence that directly
  supports the code's claim either way.

Where the underlying behavioral claim was independently verifiable against
a real section regardless of the fabricated label, it matched: Amendment 4
(ruleset-state vs. version-state separation, §1.3 line 59) — exact match,
correct Amendment number too, the one clean exception.

### V-1 — `RulesetMissingValuePolicy`'s "construction-time domain error" claim is false
`validation_ruleset.rs:84-87` claims `default_null_policy` must not be
`InheritRulesetDefault` and that violating this "is a construction-time
domain error, not merely a documentation note." Checked directly: the
struct (lines 88-94) has fully `pub` fields and no validating constructor;
nothing anywhere rejects this value (confirmed via
`grep -rn InheritRulesetDefault`). This is exactly the "merely a
documentation note" the comment claims it isn't — a behavioral
divergence from the comment's own claim, independent of any spec-label
question.

### V-2 — INV-009 (CLAUDE.md) vs. the spec's own entry points: a real tension, flagged per Rule 12, not resolved
CLAUDE.md's INV-009 states Validation Rulesets are "authored/edited only in
the Table Repository." `VALIDATION_DESIGN_SPEC.md` §2.3 "Entry Points"
(lines 260-261) lists Project Workspace and a Dataset context menu as
entry points into the Validation Ruleset Manager (the authoring/editing
screen, per §2.1) — directly in tension with INV-009's exclusivity claim.
Surfaced here per CLAUDE.md's own Rule 12 ("ask before guessing on anything
touching... layering... if a prior ADR is ambiguous") rather than resolved
either direction — this is a conflict between the standing behavioral
contract and the newly-frozen spec that needs a human decision, not a code
fix.

### V-3 — Several Validation function parameter shapes are narrower than §3.2's per-function spec
Cross-checked all 30 catalogue functions' parameter shapes
(`validation_function_params.rs`) against §3.2's explicit per-function
parameter lists (lines 351-374):
- `between_values`: spec wants separate `inclusive_min`/`inclusive_max`;
  code has one `inclusive` flag for both bounds.
- `allowed_values`/`disallowed_values`: spec wants optional
  `case_sensitive`/`trim_before_compare`; code has neither.
- `character_pattern_match`: **semantic divergence, not just a missing
  parameter** — spec (line 360) describes a positional template
  (`"AAA-9999"`, letter/digit/literal per character position); code
  (`functions.rs:253-257`) implements charset-membership instead (builds
  `^[{allowed_chars}]*$` — "every character is drawn from this set"). The
  function behaves differently from what its own catalogue `function_id`
  implies.
- `unique_column_set`/`no_duplicate_rows`: spec wants optional
  `ignore_rows_with_missing` / `include_columns`+`exclude_columns`; code
  has neither (column-scoping is done only via `RuleTarget.target_columns`,
  an include-only list with no exclude equivalent).
- `required_if`: spec wants a configurable `operator`; code hardcodes
  equality only. `mutually_exclusive`: spec wants optional
  `max_present_count` (default 1); code hardcodes `<= 1`
  (`functions.rs:312-318`).
- `exists_in_reference`/`not_exists_in_reference`: spec wants a
  repository-resolved reference object (`reference_binding_id` +
  `reference_column`); code takes a literal pre-resolved value list
  instead — **self-disclosed honestly** in the adjacent comment
  (`validation_function_params.rs:69-75`: "No repository-backed
  reference-object loading exists anywhere in this codebase yet"), so this
  one is MATCHES-in-honesty even though the feature gap itself is real.
- `expression_true`: spec wants `expression` + `expression_language_version`
  (version-pinning for reproducibility); code's `ExpressionTrue{formula}`
  has neither field nor name.

### V-4 — `definition_diagnostics.rs` and ADR 0008 both still claim "no spec exists" — the spec itself anticipated this exact follow-up
`definition_diagnostics.rs:10-22` and `docs/adr/0008-definition-diagnostic-severities.md:4-5,18-28`
both state no document defining a diagnostic-type vocabulary exists in
this repository. ADR 0008 itself (lines 83-95) explicitly asks for this
exact check: "If real spec text is ever committed... a follow-up task
should audit every ADR and inline 'per the spec' comment written under
this gap." Now stale — `VALIDATION_DESIGN_SPEC.md` §2.15 (line 299) does
define a diagnostic-type vocabulary (missing mandatory fields, duplicate
rule IDs, missing parameters, invalid parameter types, invalid
regex/expressions, unresolved bindings/references, unavailable rule
functions, invalid severity, undefined null policy, circular dependencies)
— it just doesn't assign a severity to each type individually, only the
binary "Errors block Save New Version." Both files should be updated per
ADR 0008's own recommendation; this pass fixes the header citations but
does not redesign the severity model itself.

### V-5 — No definition-diagnostic check for "unresolved bindings/references" (real functional gap, not just stale docs)
§2.15 explicitly requires checking for "unresolved bindings/references."
Validation rules have genuine binding/reference concepts that could be
unresolved (`BindingMode::RuntimeColumnMapping`/`ReferenceBinding`,
`validation_ruleset.rs:58-63`; the `ExistsInReference`/`NotExistsInReference`
value lists) — but no diagnostic check anywhere validates these are
resolved before `activate_version()` (confirmed:
`diagnose_validation_ruleset_version`, lines 392-398, runs only
`diagnose_items` plus two catalogue-version checks; `Diagnosable for
ValidationRule::extra_diagnostics()`, lines 226-232, has no
binding/reference check). This means §1.9's "Unresolved bindings must be
resolved before execution" and §2.11's "Unresolved bindings block release
unless explicitly marked runtime-bound" are unenforced at the Draft→Active
gate — a real, functionally significant gap, not merely a citation
problem.

**Phase 2 item 4 update — the runtime half conformed; a new adjacent
tension found, not resolved.** `ExistsInReference`/`NotExistsInReference`
now carry an explicit `resolved: bool` (set at construction, the one
real "binding" point this codebase has), and the Phase 1 item 3 runtime
check in `engines/validation/mod.rs` keys on it instead of on
`reference_values.is_empty()` — a resolved-but-genuinely-empty reference
now executes normally (spec-correct: `ExistsInReference` fails every
row, `NotExistsInReference` passes every row) instead of being wrongly
marked `NotExecutable`. Proven via temporary-revert:
`resolved_but_empty_reference_executes_normally_for_both_directions`
failed with `NotExecutable` when the check was reverted to the old
emptiness-keyed logic; passes with the fix.

Found but NOT resolved, flagged rather than silently fixed in either
direction: `validation_ruleset.rs`'s `validation_function_parameter_diagnostics`
(the DEFINITION-time diagnostic, separate from the runtime check above)
still unconditionally flags `reference_values.is_empty()` as an
`InvalidParameter` Error — which blocks Save New Version (line 299) —
with no `resolved`-aware exception. This means a Ruleset author could
never actually author the legitimate "resolved to empty" case this
item's runtime fix now handles correctly: Draft validation would reject
it before it ever reached a Dataset/Table run. Not fixed here, since
(a) it's a different check (`validation_ruleset.rs`, not `engines/validation/mod.rs`)
than Phase 1 item 3/Phase 2 item 4 named, and (b) the real spec shape
for these two functions (`reference_binding_id`/`reference_column`, per
§3.2 line 368) doesn't have a raw value list to check emptiness against
at all — this is downstream of V-3's already-disclosed narrower-
parameter-shape gap, not a new one.

### V-6 — `run_validation_on_dataset`'s Project Operation Log entry is far thinner than the spec requires (real functional gap)
`project_workspace.rs:512-517`'s comment claims the function "appends the
Project Operation Log's own 'run_validation' entry" — technically true
(line 573 does append an entry with `operation == "run_validation"") but
materially misleading about what that entry contains. Spec §4.20 (491-507),
§5.14 (651-666), §9.4 (967-986), §9.9 (1003-1021) all require the
Dataset-target log/audit entry to carry `ruleset_id`, `ruleset_version_id`,
`execution_id`, `result_status`, `validation_report_id`, `started_at`,
`completed_at`, `actor`. `ProjectOperationLogEntry::new`
(`types/project_operation_log.rs:46-63`) only ever stores `id, project_id,
dataset_id, recorded_at, operation` (a bare string) plus always-`None`
`transformation_operation`/`recipe_id`/`recipe_version` — none of the
provenance fields the spec (and CLAUDE.md's own INV-001) require exist on
this entry at all. The single most consequential functional finding in
this subsystem's pass (same underlying shape as Project Workspace's P-7).

### V-7 — "Invalid severity"/"undefined null policy" checks: satisfied structurally, not via the mechanism the spec implies
`Severity` and `RuleNullPolicy` (`validation_ruleset.rs:38-44,76-82`) are
closed Rust enums with no "invalid"/"undefined" variant representable at
all — these two of §2.15's checks are satisfied by construction rather than
a runtime `Diagnostic`, unlike every other item in that list. Not a gap,
but means a user's Diagnostics table can never show an "invalid
severity"/"undefined null policy" row even though §2.15 lists them as
checkable — worth knowing if someone checks the UI against the spec's
literal check list.

### V-8 — No Validation Ruleset Manager/Runtime Manager/Knowledge Repository Browser UI exists yet
Confirmed via `grep -rli "ruleset" src` — only `fixtures.ts`, `ipc.ts`, and
`DatasetWorkspace.tsx` (a bare `<input>`-field IPC-wiring harness, no spec
claims of its own beyond field-name mirroring already covered by V-6).
Chapters 2, 4, 7 (Manager, Runtime Manager, Browser UI) have no
implementing UI code to check against — a scope fact, not a divergence,
since nothing claims otherwise.

---

## Cross-Cutting: Persistence / Durability (Phase 2 item 5 — investigated and recorded, not built)

**(a) What's actually persisted, checked directly, object type by object
type** (every repository's real storage structure read, not assumed):

| Object type | Real storage | Durable (survives process restart)? |
|---|---|---|
| Table (metadata/object) | `table_repository.rs` testing module: `Mutex<Inner>` where `Inner.tables: HashMap<TableId, Table>` | **No** — RAM only |
| Table Event Log | Same `Inner.event_logs: HashMap<TableId, TableEventLog>`, same struct | **No** |
| `PurgedRef` | Same `Inner.purged: HashMap<TableId, PurgedRef>` | **No** |
| Table/Dataset raw **content bytes** (not metadata) | `ParquetContentStore`/`DetailTableStore` (`table_import.rs`) — real `fs::File::create` + real Parquet writes to a real `root: PathBuf` directory | **Yes** — the one real exception |
| Dataset (metadata/object) | `dataset_repository.rs`: `Mutex<HashMap<DatasetId, Dataset>>` | **No** |
| Project (container) | `project_repository.rs`: `Mutex<HashMap<ProjectId, Project>>` | **No** |
| Project Operation Log | Embedded *inside* `Project` (a field on the `Project` struct, not a separate repository) — durable only if `Project` is | **No** |
| Report (all 6 kinds: Inspection/Validation/Analysis/Lineage/Comparison/Audit) | `report_repository.rs`: six separate `HashMap<ReportId, _>` fields inside one `Mutex<Inner>` | **No** |
| Validation Ruleset | `knowledge_repository.rs`: `Mutex<HashMap<ValidationRulesetId, ValidationRuleset>>` | **No** |
| Analysis Ruleset | Same file: `Mutex<HashMap<AnalysisRulesetId, AnalysisRuleset>>` | **No** |
| Recipe | Same file: `Mutex<HashMap<RecipeId, Recipe>>` | **No** |
| `PendingTransformationPlan` | `pending_plan_repository.rs`: `Mutex<HashMap<Uuid, PendingTransformationPlan>>` | **No** |

Confirmed via the same repo-wide grep the Phase 1 task already ran, re-run
directly rather than trusted from memory: zero `sqlx::`/`rusqlite`/`diesel::`
usage anywhere in `crates/` (one `sqlx::` hit is a doc-comment mention in
`types/table.rs:62`, not real code), and the only real
`fs::File::create`/`serde_json::to_*` writes anywhere in `repositories/`
are inside `table_import.rs`'s `ParquetContentStore`/`DetailTableStore` —
content bytes, never the structured metadata objects above.

**(b) Does CLAUDE.md or a spec state a persistence/durability
requirement? Quoted, not paraphrased.**

CLAUDE.md, Part 2, INV-024:
> "v1 executes core processing, evidence generation, transformation, and
> repository management locally. The Python sidecar, if used, is a local
> child process, not a remote/cloud service. Cloud collaboration and
> remote execution are outside v1."

This states WHERE processing happens (not cloud), not explicitly that
state must survive a restart — "local-first" here is about execution
location, and the word "restart" never appears in CLAUDE.md at all
(confirmed by grep). The stronger, more direct textual anchor is
CLAUDE.md's "Frozen technology decisions" table:
> "| Metadata storage | Embedded relational store (Rust-native),
> insert-only/append-only at the schema level where possible |"

An "embedded relational store" (the existing doc comments across
`project_repository.rs`/`table_repository.rs`/`report_repository.rs`
all independently name this as "real sqlx+SQLite-backed implementation")
inherently implies on-disk durability — this is the actual frozen
commitment the current `InMemory*` structs stand in for, not a restart
guarantee stated in those exact words.

Checked across all seven frozen specs directly (grep for "local-first"/
"local first"): **zero hits anywhere.** The specs never use this phrase
or make a restart-durability claim in their own text — INV-024 is a
CLAUDE.md-only concept. What the specs DO say repeatedly is narrower:
state-changing governance actions must persist their audit event and
the state change "atomically where storage supports transactions"
(e.g. REPORT_REPOSITORY_DESIGN_SPEC.md §7.8/Amendment 12, TABLE_REPOSITORY_DESIGN_SPEC.md
§7-equivalent) — this is a consistency requirement BETWEEN two writes
within one storage backend, not a claim that the backend itself must be
disk-durable. Conflating these two would overstate what the specs
actually require; stated precisely rather than collapsed into one claim.

**(c) Is the in-memory repository labelled as a placeholder anywhere?**
Checked each one directly: `project_repository.rs`, `table_repository.rs`,
and `report_repository.rs` all explicitly disclose this in their own doc
comments (e.g. table_repository.rs: "not the frozen embedded-relational-
store tech decision, but real (non-`todo!()`) logic...";
project_repository.rs: nearly identical wording).
`knowledge_repository.rs` discloses it by cross-reference ("same status
as `table_repository::testing::InMemoryTableRepository`"). **`dataset_repository.rs`
and `pending_plan_repository.rs` carry NO such disclosure anywhere** —
their module/struct doc comments describe only the trait's
update-permissive shape, never mentioning non-durability at all.

**Important distinction found while checking this, not blurred over:**
Dataset and `PendingTransformationPlan` not being durable is *not*
actually a gap against either CLAUDE.md or the specs — INV-003 states
Datasets "may be freely created, modified, and discarded," and
PROJECT_WORKSPACE_DESIGN_SPEC.md line 453 states "Pending Plans are
working state, not evidence." Both are explicitly non-evidence working
objects; the specs never ask for them to be durable. Their missing
placeholder comment is a minor documentation inconsistency (worth fixing
for a future task), not a functional divergence — listed above for
completeness, not counted as a durability gap below.

**The real durability gap, stated precisely:** every object type this
codebase's own invariants classify as **evidence or knowledge** — Table,
Table Event Log, Project Operation Log, every Report kind, Validation
Ruleset, Analysis Ruleset, Recipe — currently has **zero** durability,
against: INV-002 (Tables "frozen... by any code path, ever" — a
guarantee with no force if the Table itself vanishes on restart),
INV-004/005 (append-only evidence logs — the Table Event Log and Project
Operation Log are specifically named as the two examples of this
category in Rule 5 itself), INV-006/007 (Recipes/Rulesets as reusable
knowledge, implicitly meant to outlive one process), and the "Embedded
relational store" frozen tech decision quoted above. This is a real,
functionally significant, previously-undisclosed-at-this-scope gap —
not implemented here per this item's explicit "do not implement
persistence in this task" instruction.

**Phase 3 item 4 follow-up:** the design (repository boundary,
transaction/atomicity design, immutability enforcement, schema
versioning, phased build order) for actually closing this gap is now
recorded in `docs/adr/0010-persistence-layer-design.md` — a design
record only, no code, per that item's own "design and decision record
only; build nothing" instruction.
