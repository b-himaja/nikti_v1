# ADR 0010: Persistence layer design — repository boundary, atomicity, immutability enforcement, schema versioning, phasing

## Status
Proposed (Section 7 lists specific points needing explicit owner sign-off before this moves to Accepted)

## Context
Phase 2 item 5 established, with file:line evidence, that every object
this codebase's own invariants classify as evidence or knowledge —
Table, Table Event Log, Project Operation Log, all six Report kinds,
Validation Ruleset, Analysis Ruleset, Recipe — is durable nowhere today:
every repository implementation is `Mutex<HashMap<...>>`, lost on
process restart. Only `ParquetContentStore`/`DetailTableStore` (raw
Table/Dataset content bytes, detail/affected-rows tables) write real
files to disk.

CLAUDE.md's Frozen technology decisions table names the target:
> "Metadata storage | Embedded relational store (Rust-native),
> insert-only/append-only at the schema level where possible"

This ADR is the design record for actually building that store —
repository boundary, transaction/atomicity design, immutability
enforcement, schema versioning, and a phased build-and-test plan. It
does not implement anything; per this task's own instruction, no code
changes accompany it.

---

## 1. Storage choice — already decided (ADR 0002), re-checked, not re-opened

**ADR 0002 ("Metadata store — sqlx + SQLite") already made this
decision**, Accepted: `sqlx` with the `sqlite` and `runtime-tokio`
features, for Table/Report metadata, Recipes, Rulesets, and
Project/Dataset state, with content-addressed Parquet remaining
separate (unchanged) for actual table content. This ADR does not
re-decide the engine or crate — it builds on top of ADR 0002's decision
and checks it once more, directly, against the one invariant this
task's own Question 1 names:

**INV-024 — Local-First Operation Is Assumed:**
> "v1 executes core processing, evidence generation, transformation,
> and repository management locally. The Python sidecar, if used, is a
> local child process, not a remote/cloud service. Cloud collaboration
> and remote execution are outside v1."

SQLite via `sqlx` is an embedded, file-backed engine with no server
process and no network component — "repository management locally" is
satisfied as directly as a storage engine can satisfy it, more simply
than even the sidecar's own "local child process" framing (SQLite needs
no second process at all). No conflict found. Checked against the
Rust/Tauri stack specifically: `sqlx`'s `runtime-tokio` feature matches
the async posture every repository trait already uses (every method
below is `async fn`, confirmed by inspection, anticipated explicitly by
ADR 0002's own "Consequences" section); the Tauri app
(`crates/nikti-app`, per ADR 0001) is the one process that would own
the actual connection pool and on-disk file path, consistent with
`nikti-core` carrying no Tauri dependency.

**Conclusion: no new decision needed here, no ambiguity found. ADR 0002
stands.**

---

## 2. Repository boundary — the trait surface, and where it genuinely does and doesn't stay unchanged

Every existing repository is already a trait (`TableRepository`,
`DatasetRepository`, `ProjectRepository`, `ReportRepository`,
`KnowledgeRepository`, `PendingPlanRepository`), with every caller in
`commands/` taking `&impl XRepository` generically — never naming
`InMemoryXRepository` concretely. This means **a durable
`SqlxXRepository` implementing the same trait drops in as a second,
parallel implementation with zero change to any command-layer caller
that only ever calls one repository method at a time** — this is the
overwhelming majority of the surface below.

Full method surface, as it exists today (checked directly against each
`repositories/*.rs` file, not reconstructed from memory):

| Repository | Methods |
|---|---|
| `TableRepository` | `register_table`, `get`, `list`, `append_event`, `event_log`, `set_admin_state`, `set_descriptive_metadata`, `purge`, `get_purged_ref` |
| `DatasetRepository` | `insert`, `get`, `list_by_project`, `save` |
| `ProjectRepository` | `insert`, `get`, `list`, `save`, `archive` |
| `ReportRepository` | `register_{audit,inspection,validation,analysis,lineage,comparison}_report` (×6), `get_{audit,inspection,validation,analysis,lineage,comparison}_report` (×6), `is_source_navigable`, `archive_report`, `restore_report`, `get`, `list_by_kind`, `get_content` |
| `KnowledgeRepository` | `insert_recipe`, `get_recipe`, `list_recipes`, `update_recipe`, `store_validation_ruleset`, `get_validation_ruleset`, `list_validation_rulesets`, `store_analysis_ruleset`, `get_analysis_ruleset`, `list_analysis_rulesets` |
| `PendingPlanRepository` | `save`, `get`, `list_by_project` |

**Where it is NOT a free drop-in, found by checking real call sites, not
assumed:** several command-layer functions call two repository methods
— sometimes across two different repositories — that must become
atomic once persistence is real, because nothing commits independently
today (every write just mutates a `Mutex<HashMap>` in place, so
"atomicity" has never been a real question before now). Concretely,
`table_workspace.rs` calls `table_repo.register_table(request)` and
then, as a separate call, `table_repo.append_event(registered_table_id,
...)` (lines 401 and 417) — today nothing rolls either back if the
other fails. The same pattern repeats for every pairing in Section 3
below. **This means the repository boundary needs one addition, not a
redesign:** a `UnitOfWork`/transaction handle that a command function
can obtain once and use to construct short-lived, transaction-bound
repository handles for the span of one logical multi-write operation —
e.g. `let txn = pool.begin().await?; let tables = SqlxTableRepository::within(&txn); let events = SqlxTableRepository::within(&txn); /* both calls, same txn */ txn.commit().await?;`
— while the trait methods themselves (`register_table`,
`append_event`, ...) keep their exact current signatures. Single-method
callers (the majority) are unaffected; the handful of paired-write
callers gain one extra `let txn = ...` line and pass the same handle to
both calls instead of using two independently-pooled connections. This
is stated plainly rather than claimed away: a few real command
functions change, even though the trait surface itself does not.

---

## 3. Atomicity — the transaction boundary per paired operation, spec text quoted

Both frozen specs that name a durable-persistence contract state the
**identical** two-tier rule — quoted exactly, not paraphrased:

REPORT_REPOSITORY_DESIGN_SPEC.md §7.8:
> "State-changing governance actions must persist the audit event and
> the state change atomically where storage supports transactions... If
> atomic persistence is not available, the required sequence is: 1.
> Validate action. 2. Write a state-change-attempt audit event. 3.
> Apply the administrative state change. 4. Write a completion or
> failure audit event... Hard rule: do not apply archive, restore, mark
> unavailable or mark available without durable audit coverage."

TABLE_REPOSITORY_DESIGN_SPEC.md §7.8 (same structure, Table-scoped):
> "State-changing governance actions (archive, restore, mark
> unavailable, mark available) must persist state change and audit
> coverage atomically where storage supports transactions... Required
> transactional behaviour: 1. Validate action. 2. Prepare governance
> event. 3. Persist governance event and state change atomically. 4.
> Return updated `table_state`... Hard rules: do not apply archive,
> restore, mark unavailable or mark available without durable audit
> coverage."

**SQLite via `sqlx` always supports transactions** — the "if atomic
persistence is not available" fallback sequence in both quotes above is
therefore dead code for this specific stack; the design always takes
the atomic path, never the sequenced fallback. One `sqlx::Transaction`
per paired operation, committed once, with every write inside it rolled
back together on any failure:

| Paired operation | Today | Transaction boundary |
|---|---|---|
| Report registration + its Project Operation Log / Table Event Log entry | Two separate repository calls (e.g. `run_validation_on_dataset`: register report, then append log entry) | One transaction: register-report INSERT + log-entry INSERT, commit together. A registration that succeeds with no log entry (or vice versa) must never be observable. |
| Archive/restore + governance audit event | §7.6-§7.9's audit event system does not exist yet (Phase 3 item 3 gated the command layer off entirely for exactly this reason) | Once built: one transaction per §7.8's own 4-step sequence — audit event INSERT + report_state change, same commit. |
| Ruleset version release + §9.6 Ruleset History entry | §9.6 ("Ruleset History Requirements") names append-only history entries for create/draft-save/release/etc., but no history-log method exists anywhere on `KnowledgeRepository` today — checked directly, this pairing is currently entirely aspirational, not merely un-atomic | Once built: one transaction — new-version INSERT + history-entry INSERT, same commit. |
| Table registration + first Table Event Log entry | Two separate calls, confirmed above (`table_workspace.rs:401,417`) | One transaction: `register_table` INSERT + `append_event` INSERT, commit together. |

---

## 4. Immutability enforcement at the storage layer

Two enforcement layers, recommended together, not as alternatives:

**(a) API-only, already true today.** No repository trait method
exists that updates or deletes an existing Table row, an existing log
entry, or an existing Report's content/identity fields — confirmed by
the method list in Section 2. A SQL implementation simply never issues
`UPDATE`/`DELETE` against these tables, because no method asks it to.

**(b) A SQL-level trigger backstop, recommended as defense-in-depth.**
Relying solely on "no method exists" is weaker once a real SQL file
exists that any future migration script, debug tool, or careless
contributor could open directly with a raw connection. SQLite supports
`CREATE TRIGGER ... BEFORE UPDATE/DELETE ON <table> BEGIN SELECT
RAISE(ABORT, '...'); END;` — a genuine, application-code-independent
guarantee. Recommended: every Category A table (Tables, all six Report
kinds) and every Category B log table gets a trigger that aborts any
`UPDATE`/`DELETE` attempt outright.

**The one real complication, surfaced rather than smoothed over:**
REPORT_REPOSITORY_DESIGN_SPEC.md §7.3's own "Governed Fields" —
`report_state`, `archived_at`, `archived_by`, `archive_reason`,
`unavailable_reason` — are explicitly spec-permitted to change after
registration (TABLE_REPOSITORY_DESIGN_SPEC.md's equivalent governance
fields the same way for Tables). A blanket "no UPDATE, ever" trigger
would make the already-built, spec-required archive/restore transition
impossible at the SQL layer. Two ways to reconcile this, both real
options, not a false choice:

- **Scoped-UPDATE trigger:** the trigger inspects `OLD` vs `NEW` and
  aborts only if a *frozen* column (content_ref, content_hash,
  source_context, ...) differs — governed columns are allowed to
  change. Precise, but the trigger logic itself becomes a second place
  "which fields are frozen" has to be kept in sync with the Rust type
  definitions.
- **Versioned-snapshot rows, no UPDATE ever (recommended):** mirror
  what the in-memory repositories already do today — `with_archived`/
  `with_state` construct a brand-new Rust value and the repository
  *replaces which value an id maps to*, never mutates the old one in
  place. The literal SQL equivalent: every state transition `INSERT`s a
  new full-snapshot row for the same `report_id`/`table_id`, and reads
  take the latest row per id (e.g. `ORDER BY recorded_at DESC LIMIT 1`,
  or a `current` boolean flag maintained by the same transaction that
  inserts the new row). This needs a true "no UPDATE/DELETE, ever, full
  stop" trigger with zero column-aware logic — simpler to write,
  simpler to prove correct, and closer in spirit to "evidence is
  immutable; a correction is a new record" (Rule 5) than a trigger that
  has to know which columns are exempt.

**Recommendation: versioned-snapshot rows.** Flagged in Section 7 for
explicit sign-off, since it is a real schema-shape commitment across
every Category A table, not a free choice.

Log tables (Category B) need no such nuance — pure `INSERT`-only,
`BEFORE UPDATE/DELETE` trigger with no exceptions, plus an explicit
`sequence_number` (or autoincrement rowid used as one) per log so
append order is well-defined independent of wall-clock timestamp ties.

---

## 5. Schema versioning and migration approach

Two independent versioning concerns, kept separate deliberately:

**(a) DB schema version** — the SQL tables' own structure (columns,
types), tracked by `sqlx`'s migrator against plain SQL files (ADR
0002's own stated Consequence: "Migrations will be plain SQL files run
through sqlx's migrator, not ORM-managed schema — schema changes stay
auditable as raw DDL"). This ADR does not change that decision.

**(b) Domain schema version** — `report_schema_version`,
`ruleset_schema_version`, `function_catalogue_version`, already carried
as *data* on individual records, independent of the DB's own DDL. A
report's `content_ref` column (`TEXT`) never needs a DDL migration just
because the JSON its content_ref points at gains a field — the record's
own `report_schema_version` value is what a reader branches on.

**The rule this ADR adds:** DB-level migrations must be additive and
backward-compatible wherever a table holds Category A/B evidence —
new nullable columns, new tables — never a migration that rewrites or
reinterprets an already-registered row's domain content. A domain
schema change that needs existing rows read differently (the exact
shape of Phase 1 item 5's Table `CreationSource`/`SourceProvenance`
field-nesting swap, judged safe *only* because nothing was persisted
yet) must, once real data exists, either (i) have reading code branch
on the record's own `report_schema_version`/`ruleset_schema_version`
forever, for both old and new shapes, or (ii) run as a reviewed,
explicitly audited one-time backfill migration script — never silently
folded into an ordinary schema migration. (i) is strongly preferred;
(ii) should be rare and requires its own sign-off each time, not a
standing default.

---

## 6. Phasing — build order and test strategy

Ordered by how invariant-constrained each repository is (Category A
evidence first) and by dependency (nothing meaningfully persists
Datasets/Reports before the Tables they reference are durable):

1. **Table Repository + Table Event Log.** Most Category-A-constrained;
   the foundation every other repository's lineage/provenance depends
   on being real.
2. **Report Repository** (all six kinds, including the Archived-state
   governance fields Phase 2/3 already built and proved correct at the
   Rust level).
3. **Knowledge Repository** (Validation/Analysis Rulesets, Recipes) —
   Category B knowledge; needed before a Validation/Analysis run's
   provenance can be meaningfully durable end to end.
4. **Project Repository + Project Operation Log.** The one real schema-
   shape decision this phase forces: the Operation Log is currently a
   field *embedded inside* the in-memory `Project` struct, not a
   separate addressable collection the way the Table Event Log already
   is. The SQL design must split it into its own
   `project_operation_log_entries` table, foreign-keyed to
   `project_id` — never one JSON blob column on the `projects` row,
   since (per Section 4) a JSON blob column makes the DB-level
   append-only trigger guarantee unenforceable for this one object
   type (a trigger can trivially forbid `UPDATE`/`DELETE` on a
   dedicated table; it cannot meaningfully police "nothing was removed
   from inside this JSON blob").
5. **Dataset Repository + Pending Plan Repository — last, and
   genuinely lower-urgency, not merely lower-priority.** INV-003 states
   Datasets "may be freely created, modified, and discarded"; the
   Project Workspace spec calls Pending Plans "working state, not
   evidence." Neither invariant nor spec asks for these to survive a
   restart at all — they could reasonably stay `Mutex<HashMap>`
   indefinitely without violating anything this codebase's own rules
   require, which is a materially different situation from items 1-4
   and is stated as such rather than defaulted into "do it anyway for
   consistency."

**Test strategy, per phase, three kinds — all new, since none of this
is testable against an in-memory repository today:**

- **Restart-survival:** write through the repository, drop the
  connection (simulating process exit), open a fresh connection to the
  same file, read back, assert byte-for-byte equality with what was
  written — the one test category that is categorically impossible
  against `InMemoryXRepository` and is the actual point of this whole
  ADR.
- **Atomicity-failure-injection:** for each paired operation in Section
  3, inject a failure between the two writes (e.g. a `sqlx` connection
  drop or a deliberate constraint violation on the second `INSERT`) and
  assert *neither* write is observable afterward — the transactional
  equivalent of this session's established "temporary-revert" proof
  methodology, applied to a rollback instead of a code revert.
- **Immutability-violation:** open a raw connection (bypassing every
  repository method entirely) and issue a literal `UPDATE`/`DELETE`
  against a Table/Report/log table; assert the trigger rejects it. This
  is the one test category that proves the Section 4 guarantee holds
  independent of application-code discipline, not just "no method
  happens to expose this."

**Recommended, not required for Phase 1 of the build:** make the
existing, already-extensive `*_tests.rs` behavior-correctness suites
(proven throughout this whole session's prior tasks) generic over `impl
XRepository` rather than hardcoded to `InMemoryXRepository`, so the
exact same test bodies run against both implementations — one assertion
set, two backends, rather than a second, drifting copy of the same
coverage.

---

## 7. Open questions for explicit owner decision

1. **Governed-fields mutation strategy (Section 4):** scoped-UPDATE
   trigger vs. versioned-snapshot rows with latest-wins. Recommendation:
   versioned-snapshot rows, for the simpler, column-logic-free
   enforcement guarantee — but this is a real schema-shape commitment
   across every Category A table and needs sign-off before Phase 1 of
   the build starts, since changing it later means a destructive
   re-migration of whatever has already shipped.
2. **Project Operation Log's SQL shape (Section 6, phase 4):** a
   dedicated per-entry table (recommended) vs. one JSON blob column on
   the `projects` row. Recommendation: dedicated table — the JSON-blob
   alternative is not just a style preference, it makes this ADR's own
   Section 4 append-only guarantee unenforceable at the SQL layer for
   this one object type specifically.
3. **Test-suite strategy (Section 6):** generify the existing
   behavior-correctness suites to run against both `InMemory*` and the
   new `Sqlx*` implementations, vs. a wholly separate SQL-specific test
   suite. Recommendation: generify — avoids a second copy of the same
   coverage that can silently drift from the first.
4. **Sequencing against the two already-identified, still-unbuilt
   audit systems** — REPORT_REPOSITORY_DESIGN_SPEC.md §7.6-§7.9
   (Phase 3 item 3's tracked prerequisite) and §9.6's Ruleset History —
   build them before this persistence migration, or as part of it.
   Building them first avoids adding new tables/columns to a
   freshly-migrated schema almost immediately after it ships, but this
   is a team-priority and sequencing call the owner should make, not
   one this document can settle on its own.

## Consequences
- No code changes accompany this ADR, by this task's own instruction —
  Section 7's four questions need explicit sign-off before Phase 1 of
  the build (Table Repository + Table Event Log, per Section 6) starts.
- ADR 0002 remains the accepted storage-engine decision; this ADR does
  not supersede it, only builds the design on top of it.
- Once Section 7 is resolved, the build order in Section 6 and the
  transaction boundaries in Section 3 are intended to be followed
  directly, not re-derived.
