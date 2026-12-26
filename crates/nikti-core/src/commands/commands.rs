use std::path::Path;

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::commands::{project_workspace, table_workspace};
use crate::engines::{NativeReportEngine, ReportEngine};
use crate::repositories::table_import::read_csv;
use crate::repositories::{DatasetRepository, DetailTableStore, KnowledgeRepository, ParquetContentStore, PendingPlanRepository, ProjectRepository, ReportRepository, TableRepository};
use crate::sidecar::ComputeBackend;
use crate::types::common::{
    AnalysisRulesetId, DatasetId, LogEntryId, ProjectId, RecipeId, ReportId, TableId, Timestamp,
    ValidationRulesetId,
};
use crate::types::{
    AnalysisReport, CreationSource, CreationSourceType, Dataset, InspectionReport, LineageContent, LineageEdge, LineageNode,
    PendingTransformationPlan, Project, ProjectOperationLogEntry, ProvenanceInconsistency, Recipe, RegistrationOutcome, ReportKind, ReportRegistrationRequest, ReportState, SourceContext, SourceContextKind, SourceProvenance, SourceType, Table,
    TableEventLog, TableState, TransformationOperation, TransformationResult, ValidationReport,
};

use super::errors::CommandError;
use crate::repositories::AnyReport;

/// Where `import_table` reads raw content from — CSV first (Part A of the
/// import-pipeline task); other formats are a later task's variants.
pub struct ImportSource {
    pub uri: String,
}

fn table_name_from_uri(uri: &str) -> String {
    Path::new(uri).file_stem().and_then(|s| s.to_str()).unwrap_or("table").to_string()
}

/// Steps (1)-(5) of `import_table`'s documented sequence, shared by
/// `import_table` and `reimport_table_as_new` (Part F: the same pipeline,
/// just with a caller-supplied `idempotency_key`/`table_id` and,
/// optionally, a `version_family_id` inherited from an original Table —
/// never a second, parallel implementation of this sequence).
#[allow(clippy::too_many_arguments)]
async fn run_import_pipeline(
    table_repo: &impl TableRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    source: &ImportSource,
    idempotency_key: String,
    table_id: TableId,
    version_family_id: Uuid,
    created_at: Timestamp,
    created_by: String,
) -> Result<Table, CommandError> {
    // Part A: real lazy CSV scan + collect (streaming above the configured
    // threshold) — never silently drops/coerces malformed rows; their
    // count is recorded, not discarded.
    let path = Path::new(&source.uri);
    let outcome = read_csv(path).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;

    // Parts B-E (fingerprinting, content-addressed storage, the
    // Amendment 7/10 registration sequence, and the Inspection/Report
    // trigger) are shared with `project_workspace::export_dataset_as_table`
    // — see `table_workspace::register_content_as_table`'s doc comment for
    // why this is one implementation, not two.
    table_workspace::register_content_as_table(
        table_repo,
        report_repo,
        content_store,
        outcome.frame,
        CreationSource { creation_source_type: CreationSourceType::Import, source_project_id: None, source_dataset_id: None },
        SourceProvenance { source_label: source.uri.clone(), source_type: SourceType::Csv },
        table_name_from_uri(&source.uri),
        idempotency_key,
        table_id,
        version_family_id,
        created_at,
        created_by,
        outcome.malformed_row_count,
        outcome.excluded_row_numbers,
        Some(outcome.schema_fingerprint),
        Some(outcome.data_fingerprint),
    )
    .await
}

/// Rule 9 / frozen sidecar contract: `analyse_python` cannot always produce
/// a report — a down/timed-out/crashed/unimplemented sidecar resolves to
/// `NotExecuted` with a reason, never a partial `AnalysisReport`.
#[derive(Debug)]
pub enum AnalysisCommandOutcome {
    Completed(AnalysisReport),
    NotExecuted { reason: String },
}

/// INV-023: every user-accessible action maps to exactly one canonical
/// command below; menus, toolbars, shortcuts, and buttons all invoke the
/// same function, never a separate implementation per UI surface.
/// INV-022: components call these, never engines or repositories directly.
/// INV-010: cross-engine work is routed through this layer.

/// INV-011/INV-023: on successful import, this command must run, as one
/// canonical sequence (never three separately user-triggered actions):
/// (1) register the Table via `TableRepository::register_table`
///     (Amendment 10: idempotency is checked on the
///     `data_fingerprint`+`schema_fingerprint` *pair*, never
///     `data_fingerprint` alone — a same-key/different-schema retry is
///     rejected, not silently deduplicated), inserted at
///     `TableState::Registered`,
/// (2) append a `TableEventLogEntry` recording the import,
/// (3) transition the Table's `admin_state` via
///     `TableRepository::set_admin_state` — Amendment 7: `Available` only
///     if (2) succeeded, with `table_event_log_id` set to that entry's
///     id; `Unavailable` (no log id) if (2) failed — a Table must never
///     reach `Available` without a `table_event_log_id`,
/// (4) invoke `NativeInspectionEngine::inspect` unconditionally,
/// (5) build the report via `NativeReportEngine::generate_inspection_report`
///     and register it via `ReportRepository::register_inspection_report`.
///
/// Steps (1)-(3) succeeding is what makes the import itself successful —
/// this function's `Result` reflects only that. Steps (4)+(5) failing is
/// a degraded-but-recoverable state, never a reason to fail the whole
/// import or roll back (1)-(3): the Table exists, is valid, and is
/// logged either way. See `commands::import_flow_tests` for this exact
/// sequence, including both failure modes and the Part 0 consistency
/// checks (Amendment 7/10), exercised against real (non-`todo!()`)
/// engine/type/repository-test-double code.
///
/// Real, end to end: reads `source.uri` as CSV (Part A), computes both
/// fingerprints from actual content (Part B), writes/dedups content-
/// addressed Parquet (Part C), and hands off to the already-corrected
/// registration sequence (Part D) — same `idempotency_key` (here, the
/// source URI itself: re-importing the same file twice must hit the
/// idempotency path, per Amendment 10) across repeated calls is what
/// makes retried imports of the same file idempotent rather than
/// duplicative.
pub async fn import_table(
    table_repo: &impl TableRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    source: ImportSource,
    created_at: Timestamp,
    created_by: String,
) -> Result<Table, CommandError> {
    let idempotency_key = source.uri.clone();
    run_import_pipeline(table_repo, report_repo, content_store, &source, idempotency_key, Uuid::new_v4(), Uuid::new_v4(), created_at, created_by).await
}

/// `table.reimport_as_new` (Part I/Part F) — routes to the Import Flow
/// with `original_table_id` as reference context. Reads `original_table_id`
/// ONCE, read-only, only to inherit its `version_family_id`; never writes
/// to it, never re-checks its fingerprints, never touches its Project
/// references. Runs the identical Parts A-D pipeline against `source`
/// with a freshly generated `table_id` and a freshly generated
/// `idempotency_key` (never the original's), so this always produces a
/// new Table registration, even if `source`'s content is byte-identical
/// to the original — the content store still dedups the Parquet write
/// (Part C), but the Table record is always new (Part F).
pub async fn reimport_table_as_new(
    table_repo: &impl TableRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    original_table_id: TableId,
    source: ImportSource,
    created_at: Timestamp,
    created_by: String,
) -> Result<Table, CommandError> {
    let original = table_repo.get(original_table_id).await?.ok_or(CommandError::NotFound)?;
    let version_family_id = original.version_info().version_family_id;
    let idempotency_key = format!("reimport:{original_table_id}:{}", Uuid::new_v4());
    run_import_pipeline(table_repo, report_repo, content_store, &source, idempotency_key, Uuid::new_v4(), version_family_id, created_at, created_by).await
}

/// `table.search` — Table Navigator search, over the flattened/indexed
/// fields derived from the canonical Table object (Part C) only, never a
/// second competing object model.
pub async fn search_tables(table_repo: &impl TableRepository, query: String) -> Result<Vec<Table>, CommandError> {
    Ok(table_workspace::search_tables(table_repo, &query).await?)
}

/// `table.clear_search` — returns the Navigator to its unfiltered view.
pub async fn clear_table_search(table_repo: &impl TableRepository) -> Result<Vec<Table>, CommandError> {
    Ok(table_repo.list().await?)
}

/// `table.refresh_repository` — re-reads the Table Navigator's list/index
/// views (`All Available Tables`, `Recent Tables`, `Archived Tables`,
/// `Registered/Unavailable Tables`). Never writes anything (INV-018).
pub async fn refresh_table_repository(table_repo: &impl TableRepository) -> Result<Vec<Table>, CommandError> {
    Ok(table_repo.list().await?)
}

/// `table.open_readonly` — displays Table data read-only. Part H: gated
/// by `table_workspace::table_action_allowed(state, TableWorkspaceAction::OpenReadonly, ..)`;
/// never writes to the Table or an existing log entry (INV-018/019).
pub async fn open_table_readonly(table_repo: &impl TableRepository, table_id: TableId, archived_open_policy: bool) -> Result<Table, CommandError> {
    Ok(table_workspace::open_table_readonly(table_repo, table_id, archived_open_policy).await?)
}

/// `table.open_information` — "Open Table Information" (Part A: not
/// "Properties"/"Open Table Metadata"). Unconditionally available given a
/// selected Table, regardless of `table_state` — the Information
/// Inspector is metadata display, not the Part H matrix's "Open
/// read-only" data view.
pub async fn open_table_information(table_repo: &impl TableRepository, table_id: TableId) -> Result<Table, CommandError> {
    table_repo.get(table_id).await?.ok_or(CommandError::NotFound)
}

/// `table.open_dictionary` — routes to the (separate, future) Data
/// Dictionary Service. Part D: disabled with a "not yet available" state
/// when `data_dictionary_id` is `None` or the service doesn't exist yet —
/// never silently missing, and never affects `table_state`.
pub async fn open_table_dictionary(table_repo: &impl TableRepository, table_id: TableId) -> Result<table_workspace::DictionaryNavigation, CommandError> {
    let table = table_repo.get(table_id).await?.ok_or(CommandError::NotFound)?;
    Ok(table_workspace::open_table_dictionary(&table))
}

pub async fn open_table_event_log(table_repo: &impl TableRepository, table_id: TableId) -> Result<TableEventLog, CommandError> {
    Ok(table_repo.event_log(table_id).await?)
}

pub async fn open_table_reports(report_repo: &impl ReportRepository, table_id: TableId) -> Result<Vec<AnyReport>, CommandError> {
    Ok(table_workspace::open_table_reports(report_repo, table_id).await?)
}

/// The Report Viewer task's own command-layer piece: `ReportRepository::
/// get(id)` (pre-existing) resolves only a Report's metadata baseline —
/// nothing anywhere resolved the actual content a `content_ref` points
/// at. This is the one canonical command every Report Viewer instance
/// calls, regardless of which workspace opened it (Table Repository's
/// Reports tab, Project Workspace's Dataset Reports tab, and eventually
/// the Report Repository workspace) — INV-022/023: one command, reused,
/// never a per-workspace variant.
///
/// Content is returned as parsed JSON rather than a typed struct per
/// report kind: each report kind's body has its own distinct shape
/// (`rule_results` for Validation, `procedure_results` for Analysis,
/// etc. — see `report_validation.rs`/`report_analysis.rs`), and building
/// three separate typed content models is a larger, separate task than
/// "make report content readable at all." `serde_json::Value` here is
/// the same honest, generic representation `detail_storage_tests.rs`
/// already uses to assert on real report content.
///
/// SPEC DIVERGENCE CONFORMED (was SPEC_DIVERGENCES.md#RR-1; per the
/// owner's "the frozen specs win" ruling, Phase 1 of the conform-to-spec
/// task fixed this): now enforces `report_state` gating per
/// REPORT_REPOSITORY_DESIGN_SPEC.md §4.14/Freeze Rule 22 before
/// returning content — see the check right below. The historical gap
/// this comment used to describe (a `Registered` report, reachable via
/// an index-write failure/`CoreOutcome::StaysRegistered`, still had
/// fully fetchable content and `open_report` returned it anyway) is
/// closed; see this task's own completion report for the
/// failing-before/passing-after proof.
pub async fn open_report(report_repo: &impl ReportRepository, report_id: ReportId, archived_open_policy: bool) -> Result<ReportWithContent, CommandError> {
    let report = report_repo.get(report_id).await?.ok_or(CommandError::NotFound)?;
    // Per REPORT_REPOSITORY_DESIGN_SPEC.md §4.14/Freeze Rule 22
    // (SPEC_DIVERGENCES.md#RR-1, conformed here): only `Available`
    // Reports may be opened. This is deliberately a `report_state`
    // check only — never conflated with a missing-*source* condition,
    // which Freeze Rules 27-28 require to stay confined to disabling
    // source navigation, never report_state or openability itself (see
    // `is_source_navigable`, which this function does not touch and
    // does not need to: a Report can be fully openable while its source
    // Table/Dataset is separately unreachable).
    //
    // Phase 2 item 3: §7.10/Amendment 13 — an `Archived` Report may ALSO
    // open read-only, but only if product policy allows it. Same
    // `archived_open_policy` concept and the same fixed-at-the-app-layer
    // decision already established for Tables (`open_table_readonly`) —
    // never a per-call choice the caller makes.
    let state = any_report_state(&report);
    let openable = state == ReportState::Available || (state == ReportState::Archived && archived_open_policy);
    if !openable {
        return Err(CommandError::ReportNotOpenable { report_id, state });
    }
    let content = fetch_report_content(report_repo, &report).await?;
    Ok(ReportWithContent { report, content })
}

/// REPORT_REPOSITORY_DESIGN_SPEC.md §7.4/§7.10 (Phase 2 item 3):
/// `available -> archived` only. Never touches report content — see
/// `ReportRepository::archive_report`'s own doc comment.
///
/// **Phase 3 item 3: gated off entirely, deliberately, before the
/// repository is ever touched.** §7.8's Atomic/Durable Audit Rule
/// requires the governance audit event and this state change to persist
/// together — that audit-event system (REPORT_REPOSITORY_DESIGN_SPEC.md
/// §7.6-§7.9) does not exist yet anywhere in this codebase. Until it
/// does, this function always returns
/// `CommandError::ReportGovernanceAuditNotImplemented` and never calls
/// `report_repo.archive_report` — so the one real caller
/// (`ipc_commands::archive_report`, reachable from any Tauri
/// `invoke("archive_report", ...)` call, and therefore from a UI action
/// the moment anyone wires one up without noticing this gap) cannot
/// produce an un-audited state change. `ReportRepository::archive_report`
/// itself is untouched — its own tests (Phase 2) keep proving the real
/// transition logic is correct; this gate exists one layer above it, in
/// the command layer that owns cross-cutting business rules (INV-008).
/// Re-enabling this requires building §7.6-§7.9's audit-event system
/// first, not just deleting this early return.
pub async fn archive_report(_report_repo: &impl ReportRepository, report_id: ReportId, _archived_at: Timestamp, _archived_by: String, _archive_reason: Option<String>) -> Result<(), CommandError> {
    Err(CommandError::ReportGovernanceAuditNotImplemented { report_id })
}

/// §7.4/§7.10: `archived -> available` only, and only if BOTH product
/// policy allows restore AND content is still loadable.
///
/// **Phase 3 item 3: gated off entirely — see `archive_report`'s own
/// doc comment for the full reasoning, identical here.** Always returns
/// `CommandError::ReportGovernanceAuditNotImplemented` and never calls
/// `report_repo.restore_report` or even `report_repo.get`.
pub async fn restore_report(_report_repo: &impl ReportRepository, report_id: ReportId, _archived_open_policy: bool) -> Result<(), CommandError> {
    Err(CommandError::ReportGovernanceAuditNotImplemented { report_id })
}

/// REPORT_REPOSITORY_DESIGN_SPEC.md §4.9 (Archived Reports View): the
/// one dedicated, named view this spec requires beyond the generic
/// `list_by_kind`. Deliberately additive — `list_by_kind` itself keeps
/// returning every report of a kind regardless of state (Lineage
/// attachment and other internal callers rely on that), so this is a
/// new, separate filter rather than a behavior change to an existing one.
pub async fn list_archived_reports(report_repo: &impl ReportRepository, kind: ReportKind) -> Result<Vec<AnyReport>, CommandError> {
    let reports = report_repo.list_by_kind(kind).await?;
    Ok(reports.into_iter().filter(|r| any_report_state(r) == ReportState::Archived).collect())
}

/// §1.8: "archived: Preserved but hidden from default views." With no
/// navigation UI shell built yet (SPEC_DIVERGENCES.md#RR-6), this is the
/// one real, testable "default view" primitive available today —
/// `Available` only, since `Registered`/`Unavailable` are each their own
/// dedicated, non-default view per Amendment 14, and `Archived` is this
/// rule's whole reason for existing.
pub async fn list_visible_reports(report_repo: &impl ReportRepository, kind: ReportKind) -> Result<Vec<AnyReport>, CommandError> {
    let reports = report_repo.list_by_kind(kind).await?;
    Ok(reports.into_iter().filter(|r| any_report_state(r) == ReportState::Available).collect())
}

/// Exhaustive by construction (no wildcard arm) — a 7th `ReportKind`
/// variant fails to compile here until handled, the same discipline
/// `content_ref_of` below already applies.
fn any_report_state(report: &AnyReport) -> crate::types::report_registration::ReportState {
    match report {
        AnyReport::Inspection(r) => r.report_state(),
        AnyReport::Validation(r) => r.report_state(),
        AnyReport::Analysis(r) => r.report_state(),
        AnyReport::Lineage(r) => r.report_state(),
        AnyReport::Comparison(r) => r.report_state(),
        AnyReport::Audit(r) => r.report_state(),
    }
}

/// Shared by `open_report` (Report Viewer) and `generate_comparison_report`
/// below — the one place this codebase resolves a Report's real content
/// bytes into parsed JSON, reused rather than duplicated.
fn content_ref_of(report: &AnyReport) -> Result<&str, CommandError> {
    match report {
        AnyReport::Inspection(r) => Ok(r.content_ref()),
        AnyReport::Validation(r) => Ok(r.content_ref()),
        AnyReport::Analysis(r) => Ok(r.content_ref()),
        AnyReport::Lineage(r) => Ok(r.content_ref()),
        AnyReport::Comparison(r) => Ok(r.content_ref()),
        // Real as of the Audit Report task — this match was never
        // updated when Lineage/Comparison became real, the exact class
        // of bug Part E of this task added a dedicated test for
        // (`every_reportkind_variant_is_openable_via_open_report`).
        AnyReport::Audit(r) => Ok(r.content_ref()),
    }
}

async fn fetch_report_content(report_repo: &impl ReportRepository, report: &AnyReport) -> Result<serde_json::Value, CommandError> {
    let content_ref = content_ref_of(report)?;
    let bytes = report_repo.get_content(content_ref).await?;
    serde_json::from_slice(&bytes).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))
}

/// The Report Viewer's response shape — real metadata (`AnyReport`,
/// exactly what `open_table_reports` already returns per entry) plus the
/// real parsed content body. Never constructed anywhere except by
/// `open_report` above — no workspace/component builds one itself.
#[derive(Debug, serde::Serialize)]
pub struct ReportWithContent {
    pub report: AnyReport,
    pub content: serde_json::Value,
}

/// `table.load_into_project` — loads the Table as a Dataset into an
/// EXISTING, already-selected Project. Distinct from
/// `create_project_from_table_command` (Part F correction: two commands,
/// not one) — this one requires the caller to supply a `project_id` that
/// already resolves via `ProjectRepository::get`, and never constructs a
/// Project. See `table_workspace::load_into_project` for the real Dataset-
/// construction logic; gated by Part H's matrix.
///
/// BUG FIX (Project Workspace UI wiring task, Part B): this function
/// constructed a `Dataset` and recorded its id on the Project, but never
/// took a `dataset_repo` parameter at all, so the Dataset itself was
/// never persisted to `DatasetRepository` — `project.dataset_ids()` would
/// contain an id `DatasetRepository::get` could never resolve, silently
/// breaking every subsequent Dataset-targeted command
/// (transform/duplicate/export/validate/analyse) on it. Found while
/// verifying the Table Repository -> Project Workspace hand-off actually
/// works end to end, not assumed from the two sides' separately-passing
/// tests. Fixed here rather than left for a future task: the intended
/// behavior was never ambiguous (every other Dataset-creating path in
/// this same file inserts into `dataset_repo`; this was the one
/// outlier), so this is a root-cause correction of a found defect, not
/// new business logic.
pub async fn load_table_into_project(
    table_repo: &impl TableRepository,
    project_repo: &impl ProjectRepository,
    dataset_repo: &impl DatasetRepository,
    table_id: TableId,
    project_id: ProjectId,
    created_at: Timestamp,
) -> Result<Dataset, CommandError> {
    let table = table_repo.get(table_id).await?.ok_or(CommandError::NotFound)?;
    if !table_workspace::table_action_allowed(table.table_state(), table_workspace::TableWorkspaceAction::LoadIntoProject, false) {
        return Err(table_workspace::TableWorkspaceError::ActionNotAllowed(table.table_state()).into());
    }
    let mut project = project_repo.get(project_id).await?.ok_or(CommandError::NotFound)?;
    let dataset = table_workspace::load_into_project(&project, &table, Uuid::new_v4(), created_at);
    dataset_repo.insert(dataset.clone()).await?;
    project.add_dataset(dataset.id());
    // Stale Comment Fix + Load-Path Gating Gap task: this call previously
    // never logged the load event at all, unlike the equivalent
    // `project_workspace::load_table_as_dataset` (`operation: "load"`) —
    // a genuine evidence-completeness gap (INV-001/INV-013's spirit:
    // materializing a Dataset from a Table is exactly the kind of
    // command-layer event the Project Operation Log exists to record),
    // not a cosmetic one. Same `"load"` operation string as that
    // function, so both real "load a table into a project" paths now
    // produce the same kind of log entry.
    project.operation_log_mut().append(ProjectOperationLogEntry::new(Uuid::new_v4(), project_id, dataset.id(), created_at, "load".to_string()));
    project_repo.save(project).await?;
    Ok(dataset)
}

/// `table.create_project_from_table` — creates a NEW Project and a
/// Dataset reference to this Table in one action. Distinct from
/// `load_table_into_project` — this one takes only a name, never an
/// existing `project_id`, and always inserts a brand-new Project. See
/// `table_workspace::create_project_from_table`.
///
/// Same bug fix as `load_table_into_project` above, same reason: the
/// Dataset it constructs was never persisted to `DatasetRepository`.
pub async fn create_project_from_table_command(
    table_repo: &impl TableRepository,
    project_repo: &impl ProjectRepository,
    dataset_repo: &impl DatasetRepository,
    table_id: TableId,
    new_project_name: String,
    created_at: Timestamp,
) -> Result<(Project, Dataset), CommandError> {
    let table = table_repo.get(table_id).await?.ok_or(CommandError::NotFound)?;
    if !table_workspace::table_action_allowed(table.table_state(), table_workspace::TableWorkspaceAction::LoadIntoProject, false) {
        return Err(table_workspace::TableWorkspaceError::ActionNotAllowed(table.table_state()).into());
    }
    let (mut project, dataset) = table_workspace::create_project_from_table(Uuid::new_v4(), new_project_name, Uuid::new_v4(), &table, created_at);
    dataset_repo.insert(dataset.clone()).await?;
    project.add_dataset(dataset.id());
    // Same gap `load_table_into_project` had (Stale Comment Fix + Load-
    // Path Gating Gap task) and the same fix — but NOT the same
    // operation label. The Dataset-level fact ("a Table was loaded to
    // produce this Dataset") is identical between the two commands, but
    // this command's own doc comment above already treats it as
    // "distinct from `load_table_into_project`" for a real reason: this
    // is the founding event of a brand-new Project (no prior history to
    // load into), not one load among an existing Project's history — a
    // reader of this Project's very first log entry benefits from being
    // able to tell "this project was created from a table" apart from
    // "a table was loaded into an established project" without having
    // to separately check whether it's entry #1. No existing code reads
    // `operation()`'s string value to branch behavior (checked directly
    // — Lineage's `LoadIntoProject` edge derives from
    // `Dataset.source_table_id()`, never from this string), so choosing
    // a distinct label here doesn't risk breaking anything that already
    // depends on "load".
    let new_project_id = project.id();
    project.operation_log_mut().append(ProjectOperationLogEntry::new(Uuid::new_v4(), new_project_id, dataset.id(), created_at, "create_project_from_table".to_string()));
    project_repo.insert(project.clone()).await?;
    Ok((project, dataset))
}

/// `table.route_inspection` — a convenience re-run wrapper around
/// `inspect_table`; same command, not a second code path (unchanged from
/// the earlier version of this prompt). `inspect_table` itself remains
/// `todo!()` — implementing it for real is that command's own task, not
/// this one's; this function correctly inherits that status rather than
/// working around it with a second code path.
pub async fn route_table_inspection(table_id: TableId) -> Result<InspectionReport, CommandError> {
    inspect_table(table_id).await
}

/// `table.route_validation`/`table.route_analysis` (Amendment 13/14) —
/// OPENS the Ruleset/Runtime Manager in Table context; never executes
/// anything and never writes a Table Event Log entry by itself — only
/// actual execution (`validate_table`/`analyse_native`/`analyse_python`)
/// does. Takes no repository handle at all (see
/// `table_workspace::route_to_ruleset_manager`), so it cannot write
/// evidence even by accident.
pub async fn route_table_validation(table_id: TableId, ruleset_version_id: Option<ValidationRulesetId>) -> Result<table_workspace::RulesetManagerNavigation, CommandError> {
    Ok(table_workspace::route_to_ruleset_manager(table_id, table_workspace::RulesetManagerTarget::Validation, ruleset_version_id))
}

pub async fn route_table_analysis(table_id: TableId, ruleset_version_id: Option<AnalysisRulesetId>) -> Result<table_workspace::RulesetManagerNavigation, CommandError> {
    Ok(table_workspace::route_to_ruleset_manager(table_id, table_workspace::RulesetManagerTarget::Analysis, ruleset_version_id))
}

/// `table.archive` — Part H: allowed only from `Available`. Non-
/// destructive: never touches Table content, only `admin_state` (see
/// `TableRepository::set_admin_state`).
pub async fn archive_table(table_repo: &impl TableRepository, table_id: TableId, archived_at: Timestamp) -> Result<Table, CommandError> {
    Ok(table_workspace::archive_table(table_repo, table_id, archived_at).await?)
}

/// `table.restore` — Part H: allowed only from `Archived`.
pub async fn restore_table(table_repo: &impl TableRepository, table_id: TableId) -> Result<Table, CommandError> {
    Ok(table_workspace::restore_table(table_repo, table_id).await?)
}

/// `table.retry_availability_check` — re-attempts whatever made a Table
/// `Unavailable` (e.g. a missing `table_event_log_id`, Amendment 7);
/// never fabricates `Available` without satisfying the same ordering
/// `import_table` enforces.
pub async fn retry_table_availability_check(table_repo: &impl TableRepository, table_id: TableId) -> Result<Table, CommandError> {
    Ok(table_workspace::retry_table_availability_check(table_repo, table_id).await?)
}

pub async fn copy_table_id(table_id: TableId) -> Result<String, CommandError> {
    Ok(table_id.to_string())
}

/// Not one of the 19 canonical `table.*` action commands — a read-only
/// query the UI uses to *reflect* Part H's state-action matrix (disabled
/// buttons, tooltips) without any TypeScript conditional re-deriving the
/// rule. Adds no new decision logic: it fetches the Table and returns
/// `table_workspace::allowed_actions`, the same already-tested function
/// every gated command above calls internally.
pub async fn table_allowed_actions(table_repo: &impl TableRepository, table_id: TableId, archived_open_policy: bool) -> Result<table_workspace::AllowedActions, CommandError> {
    let table = table_repo.get(table_id).await?.ok_or(CommandError::NotFound)?;
    Ok(table_workspace::allowed_actions(table.table_state(), archived_open_policy))
}

/// AMBIGUOUS — neither wired nor a straightforward genuine gap; see this
/// task's Output. INV-018/019: Open = display; never writes to a Table
/// or log entry. This command predates the Table Repository Workspace
/// task's Part A naming correction, which replaced this single generic
/// concept with two distinct, more precise commands:
/// `open_table_readonly` (data view, state-gated) and
/// `open_table_information` (metadata view, ungated) — both real and
/// wired. There is no way to tell which one `open_table`'s callers meant
/// without guessing at product intent, and this command has zero call
/// sites in the current UI (confirmed: `src/utils/ipc.ts`/`src/workspaces`
/// only ever call the two specific successors). Left as `todo!()` rather
/// than arbitrarily picking one.
pub async fn open_table(_table_id: TableId) -> Result<Table, CommandError> {
    Err(CommandError::NotImplemented {
        feature: "table.open_table".to_string(),
        reason: "superseded by two more precise commands before it was ever wired to a caller — TABLE_REPOSITORY_DESIGN_SPEC.md's Part A naming correction split this into open_table_readonly (data view) and open_table_information (metadata view); use one of those instead".to_string(),
    })
}

/// Stage 2A item 2: Inspection is automatic and non-configurable
/// (CLAUDE.md INV-011; the real, unconditional import-time trigger is
/// `table_workspace::register_content_as_table`) — a standalone "re-run
/// Inspection on demand" command is a deliberate non-goal, not a missing
/// feature, so this returns `NotImplemented` rather than ever being built
/// out. `table.route_inspection`'s UI button is disabled for the same
/// reason (see Toolbar.tsx).
pub async fn inspect_table(_table_id: TableId) -> Result<InspectionReport, CommandError> {
    Err(CommandError::NotImplemented {
        feature: "table.route_inspection".to_string(),
        reason: "manual re-inspection is intentionally unsupported — CLAUDE.md INV-011 (\"Inspection Is Fixed and Non-Configurable\"); every Table already receives its one Inspection Report automatically at import time".to_string(),
    })
}

/// GENUINE GAP — see this task's Output. `validate_standard`/
/// `ValidationTarget::Table` are real and tested at the engine level, but
/// no command-layer orchestration exists for a TABLE target (fetch
/// Table, load content, resolve ruleset version, call the engine,
/// register the report, append a Table Event Log entry) — only the
/// Dataset-target orchestration (`project_workspace::run_validation_on_dataset`)
/// was built.
pub async fn validate_table(
    _table_id: TableId,
    _ruleset_id: ValidationRulesetId,
) -> Result<ValidationReport, CommandError> {
    Err(CommandError::NotImplemented {
        feature: "validate_table (Run Validation against a Table target)".to_string(),
        reason: "VALIDATION_DESIGN_SPEC.md §4 (Run Validation) specifies both Table and Dataset targets, but only the Dataset-target orchestration was ever built (project_workspace::run_validation_on_dataset) — run validation against a Dataset instead".to_string(),
    })
}

/// GENUINE GAP — see this task's Output. Same shape as `validate_table`:
/// `analyse_standard`/`AnalysisTarget::Table` are real and tested, but no
/// command-layer orchestration exists for a TABLE target — only the
/// Dataset-target orchestration (`project_workspace::run_analysis_on_dataset`)
/// was built. INV-010/029: same Analysis engine as `analyse_python`, run
/// with `ComputeBackend::Native`.
pub async fn analyse_native(
    _table_id: TableId,
    _ruleset_id: AnalysisRulesetId,
) -> Result<AnalysisReport, CommandError> {
    Err(CommandError::NotImplemented {
        feature: "analyse_native (Run Analysis against a Table target)".to_string(),
        reason: "ANALYSIS_DESIGN_SPEC.md §4 (Run Analysis) specifies both Table and Dataset targets, but only the Dataset-target orchestration was ever built (project_workspace::run_analysis_on_dataset) — run analysis against a Dataset instead".to_string(),
    })
}

/// GENUINE GAP — see this task's Output. Same Table-target orchestration
/// gap as `analyse_native`, plus a second, independent gap:
/// `PythonAnalysisClient::call` (the sidecar dispatch itself) is also
/// `todo!()`, with zero concrete implementations anywhere in the crate.
/// INV-029: requires `ComputeBackend::Python { status: Ready }`; any other
/// status yields `AnalysisCommandOutcome::NotExecuted`, never an error
/// that hides the reason and never a partial report (Rule 9).
pub async fn analyse_python(
    _table_id: TableId,
    _ruleset_id: AnalysisRulesetId,
    _backend: ComputeBackend,
) -> Result<AnalysisCommandOutcome, CommandError> {
    Err(CommandError::NotImplemented {
        feature: "analyse_python (Python-sidecar-backed Analysis)".to_string(),
        reason: "two independent gaps, not one: the Table-target orchestration this command would need is the same missing piece as analyse_native, and ADR 0007 separately concluded the Python-backed exception list is empty for all 19 frozen V1 procedures (no PythonAnalysisClient implementation exists to call) — native Analysis is the only real path today".to_string(),
    })
}

/// INV-013: Dataset targets only — there is no Table-accepting overload,
/// and none may ever be added. Wired to the real sequence this sweep
/// found already built and tested as `project_workspace::run_transformation`
/// (load real content, call `NativeTransformationEngine::transform`, call
/// `Dataset::apply_change`, append a `ProjectOperationLogEntry` — with no
/// exception for "trivial" operations) — a single operation is just a
/// one-element sequence to that function, not a second implementation.
/// See `commands::transform_flow_tests` for the sequence itself, proven
/// end to end against the real engine/type layer.
pub async fn transform_dataset(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    dataset_id: DatasetId,
    operation: TransformationOperation,
    created_at: Timestamp,
    created_by: String,
) -> Result<TransformationResult, CommandError> {
    project_workspace::run_transformation(dataset_repo, project_repo, report_repo, content_store, dataset_id, vec![operation], created_at, created_by).await
}

/// GENUINE GAP (not a wiring gap) — see this task's Output.
/// `TransformationEngine::transform_many` is real and tested at the
/// engine level (`transform_flow_tests::a_multi_dataset_operation_
/// produces_a_new_dataset_not_an_in_place_mutation`), but no command-
/// layer orchestration exists anywhere that fetches multiple Datasets,
/// calls it, and logs the result the way `run_transformation` does for
/// the single-Dataset case — that orchestration itself was never built,
/// not merely left unwired.
pub async fn transform_dataset_many(
    dataset_ids: Vec<DatasetId>,
    operation: TransformationOperation,
) -> Result<Dataset, CommandError> {
    let _ = (dataset_ids, operation);
    Err(CommandError::NotImplemented {
        feature: "transform_dataset_many (multi-Dataset transformation operations, e.g. join/append)".to_string(),
        reason: "PROJECT_WORKSPACE_DESIGN_SPEC.md §1.7 (Project Dataset Rule) covers single-Dataset transformation; the engine-level multi-Dataset operation itself is real and tested (TransformationEngine::transform_many), but the command-layer orchestration that fetches several Datasets, calls it, and logs the result was never built — single-Dataset transform_dataset is the only wired path today".to_string(),
    })
}

/// ADR 0011 / Stage 4A: wired directly to
/// `project_workspace::apply_recipe_to_dataset` — the Recipe/version
/// resolution now happens inside that function (against the real
/// `RecipeVersionState::Active` gate), not here.
#[allow(clippy::too_many_arguments)]
pub async fn apply_recipe(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    knowledge_repo: &impl KnowledgeRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    dataset_id: DatasetId,
    recipe_id: RecipeId,
    recipe_version_id: Uuid,
    created_at: Timestamp,
    created_by: String,
) -> Result<TransformationResult, CommandError> {
    project_workspace::apply_recipe_to_dataset(dataset_repo, project_repo, knowledge_repo, report_repo, content_store, dataset_id, recipe_id, recipe_version_id, created_at, created_by).await
}

/// ADR 0011 / Stage 4A: replaces the old `promote_recipe(LogEntryId)`
/// stub entirely — RECIPE_SYSTEM_DESIGN_SPEC.md ch.3's own freeze
/// statement discards the step-range/log-entry-reference design this
/// stub was built against, so there is no signature to "fix," only a
/// different command to build. `output_dataset_id` is the real
/// Promotion target per §3.4.
pub async fn promote_recipe_from_dataset_lineage(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    project_id: ProjectId,
    output_dataset_id: DatasetId,
    snapshot_name: String,
    created_at: Timestamp,
    created_by: String,
) -> Result<crate::types::ProjectRecipeSnapshot, CommandError> {
    project_workspace::promote_recipe_from_dataset_lineage(dataset_repo, project_repo, project_id, output_dataset_id, snapshot_name, created_at, created_by).await
}

/// ADR 0011 / Stage 4A ch.4: Duplicate, the sole bridge from a
/// `ProjectRecipeSnapshot` to an editable Reusable Recipe.
pub async fn duplicate_project_recipe_snapshot(
    project_repo: &impl ProjectRepository,
    knowledge_repo: &impl KnowledgeRepository,
    project_id: ProjectId,
    snapshot_id: Uuid,
    new_recipe_name: String,
    created_at: Timestamp,
    created_by: String,
) -> Result<Recipe, CommandError> {
    project_workspace::duplicate_project_recipe_snapshot(project_repo, knowledge_repo, project_id, snapshot_id, new_recipe_name, created_at, created_by).await
}

/// ADR 0011 / Stage 4A ch.6: recomputes and returns a Recipe Version's
/// `definition_status` — the step a freshly-duplicated
/// `pending_validation` draft must pass before `release_recipe_version`
/// will accept it.
pub async fn validate_recipe_definition(knowledge_repo: &impl KnowledgeRepository, recipe_id: RecipeId, recipe_version_id: Uuid) -> Result<crate::types::RecipeDefinitionStatus, CommandError> {
    project_workspace::validate_recipe_definition(knowledge_repo, recipe_id, recipe_version_id).await
}

/// ADR 0011 / Stage 4A: "Save New Version (release)" for a Recipe
/// Version — mirrors `release_validation_ruleset_version`/
/// `release_analysis_ruleset_version`.
pub async fn release_recipe_version(knowledge_repo: &impl KnowledgeRepository, recipe_id: RecipeId, recipe_version_id: Uuid, at: Timestamp, by: String) -> Result<(), CommandError> {
    project_workspace::release_recipe_version(knowledge_repo, recipe_id, recipe_version_id, at, by).await
}

/// The starting point for a lineage query — either a Table or a Dataset,
/// per Part A/B of the Lineage Report task. No third variant: a Report
/// or a Project has never been requested as a lineage query object
/// anywhere in this project's history.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LineageQueryObject {
    Table(TableId),
    Dataset(DatasetId),
}

/// Every `AnyReport` variant this codebase can actually construct today
/// (all six, as of the Audit Report task) shares the same baseline
/// `report_id`/`source_context` accessors. One small helper, not a
/// per-call-site match repeated six times. Always `Some` now — kept
/// returning `Option` rather than a bare tuple since callers
/// (`attach_report_edges`) still reasonably want a uniform "resolve or
/// skip" shape for whatever the next report kind turns out to need.
fn any_report_identity(report: &AnyReport) -> Option<(ReportId, SourceContext)> {
    match report {
        AnyReport::Inspection(r) => Some((r.report_id(), r.source_context().clone())),
        AnyReport::Validation(r) => Some((r.report_id(), r.source_context().clone())),
        AnyReport::Analysis(r) => Some((r.report_id(), r.source_context().clone())),
        AnyReport::Lineage(r) => Some((r.report_id(), r.source_context().clone())),
        AnyReport::Comparison(r) => Some((r.report_id(), r.source_context().clone())),
        AnyReport::Audit(r) => Some((r.report_id(), r.source_context().clone())),
    }
}

/// Part B's "report references" step: every Report whose `source_context`
/// genuinely points at `node`, attached as a `GeneratedReport` edge. Same
/// scan-and-filter shape `table_workspace::open_table_reports` already
/// uses (real precedent in this codebase for this exact tradeoff, not a
/// new one introduced here) — bounded by the number of reports that
/// exist, not by anything unbounded.
async fn attach_report_edges(report_repo: &impl ReportRepository, node: LineageNode, nodes: &mut Vec<LineageNode>, edges: &mut Vec<LineageEdge>) -> Result<(), CommandError> {
    // Deliberately excludes `ReportKind::Lineage` itself: a Lineage
    // Report describing the same node would otherwise become a new
    // `generated_report` edge the NEXT lineage generation for that node
    // picks up, which the one after that would pick up too — an
    // unbounded, self-referential graph growth that also breaks Part D's
    // idempotency (each call would produce a graph one edge bigger than
    // the last, purely from lineage generation being run before, not
    // from any real change to the underlying data). `Comparison` isn't
    // listed either, but harmlessly rather than deliberately: its
    // `source_context` is always a neutral placeholder (see
    // `ComparisonReport`'s own doc comment), so it could never match
    // `points_at_node` below even if scanned.
    //
    // `ReportKind::Audit` was added here by the Audit Report task — its
    // `source_context` is a real `project_dataset` reference (Part D of
    // that task), so an Audit Report genuinely does belong in a
    // Dataset's lineage graph, same as Inspection/Validation/Analysis.
    // This is the same "keep this scan's kind-list in sync with which
    // kinds are actually real" maintenance as `open_report`'s match arm
    // needed — not a revisit of the separate `RecipeApplied` exclusion
    // decision, which this task leaves untouched.
    for kind in [ReportKind::Inspection, ReportKind::Validation, ReportKind::Analysis, ReportKind::Audit] {
        for report in report_repo.list_by_kind(kind).await? {
            let Some((report_id, source_context)) = any_report_identity(&report) else { continue };
            let points_at_node = match node {
                LineageNode::ImportedTable(table_id) => source_context.table_id == Some(table_id),
                LineageNode::Dataset(dataset_id) => source_context.project_dataset_id == Some(dataset_id),
                LineageNode::Report(_) => false,
            };
            if points_at_node {
                edges.push(LineageEdge::GeneratedReport { source: node, report_id });
                let report_node = LineageNode::Report(report_id);
                if !nodes.contains(&report_node) {
                    nodes.push(report_node);
                }
            }
        }
    }
    Ok(())
}

/// Part B's real backward traversal — a direct, targeted walk of the
/// known reference fields, not a generic graph-traversal engine (the
/// task's own "must not" section). See this task's Output for the full
/// accounting of which of the product spec's named edge types this
/// traversal can and cannot honestly produce, and why.
///
/// Forward (downstream) traversal is explicitly out of scope — see
/// `LineageContent::downstream_count`'s own doc comment.
async fn build_lineage_content(
    table_repo: &impl TableRepository,
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    report_repo: &impl ReportRepository,
    query: LineageQueryObject,
) -> Result<LineageContent, CommandError> {
    enum Item {
        Table(TableId),
        Dataset(DatasetId),
    }

    let mut nodes: Vec<LineageNode> = match query {
        LineageQueryObject::Table(id) => vec![LineageNode::ImportedTable(id)],
        LineageQueryObject::Dataset(id) => vec![LineageNode::Dataset(id)],
    };
    let mut edges: Vec<LineageEdge> = Vec::new();
    let mut archived_or_purged: Vec<LineageNode> = Vec::new();
    let mut provenance_inconsistencies: Vec<ProvenanceInconsistency> = Vec::new();
    let mut upstream_count: u64 = 0;
    let mut reproducible = true;
    let mut visited_tables: std::collections::HashSet<TableId> = Default::default();
    let mut visited_datasets: std::collections::HashSet<DatasetId> = Default::default();

    let mut queue: Vec<Item> = match query {
        LineageQueryObject::Table(id) => vec![Item::Table(id)],
        LineageQueryObject::Dataset(id) => vec![Item::Dataset(id)],
    };

    while let Some(item) = queue.pop() {
        match item {
            Item::Table(table_id) => {
                if !visited_tables.insert(table_id) {
                    continue;
                }
                let Some(table) = table_repo.get(table_id).await? else {
                    // A reference points at a Table that no longer
                    // resolves — never silently drop this from
                    // `reproducible`'s verdict.
                    reproducible = false;
                    continue;
                };

                // Part C: stop traversing past an archived/purged node —
                // its own further references may not be trustworthy or
                // loadable. Only Tables have this concept in the current
                // data model (see `LineageContent::archived_or_purged`'s
                // own doc comment).
                let is_purged = table_repo.get_purged_ref(table_id).await?.is_some();
                if table.table_state() == TableState::Archived || is_purged {
                    archived_or_purged.push(LineageNode::ImportedTable(table_id));
                    reproducible = false;
                    continue;
                }

                // Backward from an exported Table.
                if table.creation_source().creation_source_type == CreationSourceType::ProjectDatasetExport {
                    match table.creation_source().source_dataset_id {
                        Some(source_dataset_id) => {
                            edges.push(LineageEdge::ExportAsTable { dataset_id: source_dataset_id, table_id });
                            upstream_count += 1;
                            if !nodes.contains(&LineageNode::Dataset(source_dataset_id)) {
                                nodes.push(LineageNode::Dataset(source_dataset_id));
                            }
                            queue.push(Item::Dataset(source_dataset_id));
                        }
                        // The historical gap this task's own Part B asked
                        // to check: if this field is ever unpopulated on
                        // a real ProjectDatasetExport-sourced Table,
                        // never fabricate the edge — just mark the graph
                        // non-reproducible past this point.
                        None => reproducible = false,
                    }
                }

                attach_report_edges(report_repo, LineageNode::ImportedTable(table_id), &mut nodes, &mut edges).await?;
            }
            Item::Dataset(dataset_id) => {
                if !visited_datasets.insert(dataset_id) {
                    continue;
                }
                let Some(dataset) = dataset_repo.get(dataset_id).await? else {
                    reproducible = false;
                    continue;
                };

                // Phase 3 item 2 (SPEC_DIVERGENCES.md, Lineage evidence
                // integrity): Phase 2 item 1 fixed the DatasetDuplicated/
                // TransformationRun double-labelling by inferring the
                // edge type from whether a matching log entry existed —
                // absence-inference, which would silently mislabel a real
                // transformation output as a duplicate if its log write
                // were ever missing or failed (and, found while fixing
                // this: the OLD `source_table_id()`-based check just below
                // had the identical problem one level up — `source_table_id`
                // is carried forward across a transformation/duplicate to
                // preserve the dataset's ultimate imported-Table origin,
                // so ANY downstream dataset in a chain would also get a
                // `LoadIntoProject` edge, falsely claiming it was loaded
                // directly from that Table). Both are fixed the same way
                // here: `Dataset.creation_provenance()` — set once,
                // immutably, at the single real place each Dataset kind is
                // actually created — is now the sole source of truth for
                // which edge type this Dataset's own creation produced.
                // The log is still consulted, but only to resolve a
                // `TransformationOutput`'s *claimed* log entries for their
                // real `operation` label, and to detect (not silently
                // hide) a disagreement — never to decide the edge type
                // itself.
                match dataset.creation_provenance() {
                    crate::types::DatasetCreationProvenance::Imported { table_id } => {
                        let table_id = *table_id;
                        edges.push(LineageEdge::LoadIntoProject { table_id, dataset_id });
                        upstream_count += 1;
                        if !nodes.contains(&LineageNode::ImportedTable(table_id)) {
                            nodes.push(LineageNode::ImportedTable(table_id));
                        }
                        queue.push(Item::Table(table_id));
                    }
                    crate::types::DatasetCreationProvenance::TransformationOutput { input_dataset_id, operation_log_entry_ids } => {
                        let input_dataset_id = *input_dataset_id;
                        let real_entries: std::collections::HashMap<LogEntryId, String> = match project_repo.get(dataset.project_id()).await? {
                            Some(project) => project.operation_log().entries().iter().map(|e| (e.id(), e.operation().to_string())).collect(),
                            None => {
                                reproducible = false;
                                Default::default()
                            }
                        };
                        for claimed_id in operation_log_entry_ids {
                            match real_entries.get(claimed_id) {
                                Some(operation) => {
                                    edges.push(LineageEdge::TransformationRun { dataset_id, operation_log_entry_id: *claimed_id, operation: operation.clone() });
                                }
                                None => {
                                    // The creation record is authoritative
                                    // for the edge TYPE regardless — never
                                    // silently reclassified as a duplicate
                                    // just because the log write is
                                    // missing. The specific missing
                                    // reference is surfaced, not hidden.
                                    edges.push(LineageEdge::TransformationRun {
                                        dataset_id,
                                        operation_log_entry_id: *claimed_id,
                                        operation: "<unresolved: no matching Project Operation Log entry>".to_string(),
                                    });
                                    provenance_inconsistencies.push(ProvenanceInconsistency {
                                        dataset_id,
                                        detail: format!("creation_provenance names operation_log_entry_id {claimed_id}, which does not exist in the Project Operation Log"),
                                    });
                                    reproducible = false;
                                }
                            }
                            upstream_count += 1;
                        }
                        if !nodes.contains(&LineageNode::Dataset(input_dataset_id)) {
                            nodes.push(LineageNode::Dataset(input_dataset_id));
                        }
                        queue.push(Item::Dataset(input_dataset_id));
                    }
                    crate::types::DatasetCreationProvenance::Duplicate { source_dataset_id } => {
                        let source_dataset_id = *source_dataset_id;
                        edges.push(LineageEdge::DatasetDuplicated { from_dataset_id: source_dataset_id, to_dataset_id: dataset_id });
                        upstream_count += 1;
                        if !nodes.contains(&LineageNode::Dataset(source_dataset_id)) {
                            nodes.push(LineageNode::Dataset(source_dataset_id));
                        }
                        queue.push(Item::Dataset(source_dataset_id));
                    }
                }

                attach_report_edges(report_repo, LineageNode::Dataset(dataset_id), &mut nodes, &mut edges).await?;
            }
        }
    }

    Ok(LineageContent { nodes, edges, upstream_count, downstream_count: None, archived_or_purged, reproducible, provenance_inconsistencies })
}

/// Real, end to end: `build_lineage_content` above queries already-real,
/// already-tracked references (never computes or infers anything —
/// Rule 8/INV-010, this is not a sixth processing engine); the result is
/// handed to `NativeReportEngine::generate_lineage_report`, the one
/// place permitted to construct the `LineageReport` object (INV-015);
/// registration goes through the same idempotent, state-machine-gated
/// `ReportRepository::register_lineage_report` flow every other report
/// kind uses (Part D). Idempotency key: the query object's identity plus
/// a hash of the resulting graph content (the report's own
/// `content_hash`, already computed from that exact content by the
/// engine) — regenerating lineage for unchanged underlying data hits the
/// idempotent path rather than duplicating, same discipline as
/// `import_table`'s own idempotency key.
pub async fn generate_lineage_report(
    table_repo: &impl TableRepository,
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    report_repo: &impl ReportRepository,
    query: LineageQueryObject,
    created_at: Timestamp,
    created_by: String,
) -> Result<RegistrationOutcome, CommandError> {
    let content = build_lineage_content(table_repo, dataset_repo, project_repo, report_repo, query).await?;

    let (source_context, subject) = match query {
        LineageQueryObject::Table(id) => (SourceContext { source_context_type: SourceContextKind::Table, table_id: Some(id), project_dataset_id: None, project_id: None }, format!("table:{id}")),
        LineageQueryObject::Dataset(id) => (SourceContext { source_context_type: SourceContextKind::ProjectDataset, table_id: None, project_dataset_id: Some(id), project_id: None }, format!("dataset:{id}")),
    };

    let report_engine = NativeReportEngine;
    let generated = report_engine.generate_lineage_report(content, source_context, Uuid::new_v4(), created_by.clone(), created_at);

    let content_bytes = serde_json::to_vec(&generated.content).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;
    let idempotency_key = format!("{subject}:lineage_report:{}", generated.report.content_hash());

    let request = ReportRegistrationRequest {
        report_registration_request_id: Uuid::new_v4(),
        idempotency_key,
        report_id: generated.report.report_id(),
        report_title: generated.report.report_title().to_string(),
        report_schema_version: generated.report.report_schema_version().to_string(),
        created_at: generated.report.created_at(),
        created_by: generated.report.created_by().to_string(),
        source_context: generated.report.source_context().clone(),
        source_event_ref: generated.report.source_event_ref().clone(),
        content_format: generated.report.content_format().to_string(),
        content_hash: generated.report.content_hash().to_string(),
        content_bytes,
        knowledge_refs: generated.report.knowledge_refs().to_vec(),
        log_refs: Vec::new(),
    };

    Ok(report_repo.register_lineage_report(request).await?)
}

/// Real, end to end: fetches both reports' real metadata and real
/// content bytes (the same `fetch_report_content` the Report Viewer
/// uses — one mechanism, not a second one for comparison specifically),
/// hands both to `NativeReportEngine::generate_comparison_report` — the
/// one place permitted to construct a `ComparisonReport` (INV-015) and
/// the one canonical choke point that enforces INV-016 (same-type only;
/// mismatched kinds yield
/// `CommandError::Report(ReportEngineError::MismatchedReportKinds)`) —
/// then registers through the same idempotent, state-machine-gated
/// `ReportRepository::register_comparison_report` flow every other
/// report kind uses (Part D). Idempotency key: both input report ids
/// (order-independent — comparing (A,B) and (B,A) hits the same key)
/// plus both their real `content_hash`es, so re-comparing an unchanged
/// pair returns the existing comparison rather than duplicating one.
pub async fn generate_comparison_report(
    report_repo: &impl ReportRepository,
    report_a_id: ReportId,
    report_b_id: ReportId,
    created_at: Timestamp,
    created_by: String,
) -> Result<RegistrationOutcome, CommandError> {
    // Order-independence, for real: the diff itself is asymmetric
    // (comparing A->B swaps Added/Removed relative to B->A), so
    // "comparing (A,B) and (B,A) is the same comparison" requires
    // normalizing WHICH report plays "a" and which plays "b" before any
    // fetching/diffing happens — sorting only the idempotency key
    // string while still diffing in caller-supplied order was found,
    // during this task's own testing, to still produce two genuinely
    // different `ComparisonContent` values (and so two different
    // registrations) for the same pair.
    let (report_a_id, report_b_id) = if report_a_id <= report_b_id { (report_a_id, report_b_id) } else { (report_b_id, report_a_id) };

    let report_a = report_repo.get(report_a_id).await?.ok_or(CommandError::NotFound)?;
    let report_b = report_repo.get(report_b_id).await?.ok_or(CommandError::NotFound)?;
    let content_a = fetch_report_content(report_repo, &report_a).await?;
    let content_b = fetch_report_content(report_repo, &report_b).await?;

    let report_engine = NativeReportEngine;
    let generated = report_engine.generate_comparison_report(&report_a, &report_b, content_a, content_b, Uuid::new_v4(), created_by.clone(), created_at)?;

    let content_bytes = serde_json::to_vec(&generated.content).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;
    // Already normalized above, so this alone is order-independent.
    let idempotency_key = format!("{report_a_id}:{report_b_id}:comparison_report:{}", generated.report.content_hash());

    let request = ReportRegistrationRequest {
        report_registration_request_id: Uuid::new_v4(),
        idempotency_key,
        report_id: generated.report.report_id(),
        report_title: generated.report.report_title().to_string(),
        report_schema_version: generated.report.report_schema_version().to_string(),
        created_at: generated.report.created_at(),
        created_by: generated.report.created_by().to_string(),
        source_context: generated.report.source_context().clone(),
        source_event_ref: generated.report.source_event_ref().clone(),
        content_format: generated.report.content_format().to_string(),
        content_hash: generated.report.content_hash().to_string(),
        content_bytes,
        knowledge_refs: generated.report.knowledge_refs().to_vec(),
        log_refs: Vec::new(),
    };

    Ok(report_repo.register_comparison_report(request, generated.report.compared_report_a_id(), generated.report.compared_report_b_id()).await?)
}

/// Produces a `PurgedRef` content tombstone; never removes the Table's
/// identity/metadata (see PurgedRef, INV-002). Wired to the real
/// `TableRepository::purge`/`get_purged_ref` primitives (implemented,
/// though previously never called from any command) — this function is
/// the thin assembly this sweep's Method calls for: fetch the Table for
/// its real fingerprint, construct the `PurgedRef` its own documented
/// contract already fully specifies, record it.
pub async fn purge_table(table_repo: &impl TableRepository, table_id: TableId, reason: String, purged_at: Timestamp) -> Result<crate::types::PurgedRef, CommandError> {
    let table = table_repo.get(table_id).await?.ok_or(CommandError::NotFound)?;
    let purged_ref = crate::types::PurgedRef::new(table_id, table.table_data_ref().data_fingerprint.clone(), purged_at, reason);
    table_repo.purge(purged_ref.clone()).await?;
    Ok(purged_ref)
}

/// Wired to the real implementation this sweep found sitting unwired:
/// `project_workspace::create_project` (built, and tested, in the
/// Project Workspace backend task) — the second confirmed instance of
/// the `import_table`-shaped pattern this task exists to sweep for.
pub async fn create_project(project_repo: &impl ProjectRepository, name: String, created_at: Timestamp) -> Result<Project, CommandError> {
    Ok(project_workspace::create_project(project_repo, name, created_at).await?)
}

/// GENUINE GAP (not a wiring gap) — see this task's Output. No real
/// implementation exists anywhere for the `source_table_id: None` case
/// (a Dataset created with no ancestor at all); `project_workspace::
/// load_table_as_dataset` only covers the `Some(table_id)` case, and
/// wiring only that half would silently succeed for one branch and
/// `todo!()` the other — the same "looks wired, isn't really" shape this
/// whole line of tasks exists to catch, not something to introduce here.
pub async fn create_dataset(
    _project_id: ProjectId,
    _source_table_id: Option<TableId>,
    _name: String,
) -> Result<Dataset, CommandError> {
    Err(CommandError::NotImplemented {
        feature: "create_dataset (a blank Dataset with no Table ancestor)".to_string(),
        reason: "PROJECT_WORKSPACE_DESIGN_SPEC.md §1.7 (Project Dataset Rule) describes Datasets as derived from an imported Table; no real implementation exists for the source_table_id: None case — project_workspace::load_table_as_dataset only covers Datasets created from an existing Table".to_string(),
    })
}

/// Project Workspace UI wiring task, Part A: `open_project`,
/// `list_projects`, `load_table_as_dataset`, `duplicate_dataset`,
/// `export_dataset_as_table`, `save_pending_plan`/`load_pending_plan`/
/// `run_pending_plan`, `load_recipe_into_project`,
/// `run_validation_on_dataset`, `run_analysis_on_dataset` had no
/// `commands.rs` presence at all before this task — not `todo!()`, just
/// absent — so the sweep's "wire the todo!()" shape doesn't literally
/// apply, but the underlying finding is the same: a real, already-tested
/// `project_workspace::*` implementation existed with no canonical
/// command-layer entry point (INV-023) for the UI to call. Each function
/// below is exactly the one-line delegation shape the sweep already
/// established for `create_project`/`transform_dataset`/`apply_recipe` —
/// no added logic, no new decision, just the missing canonical entry
/// point.
pub async fn open_project(project_repo: &impl ProjectRepository, project_id: ProjectId) -> Result<Project, CommandError> {
    project_workspace::open_project(project_repo, project_id).await
}

pub async fn list_projects(project_repo: &impl ProjectRepository) -> Result<Vec<project_workspace::ProjectSummary>, CommandError> {
    project_workspace::list_projects(project_repo).await
}

#[allow(clippy::too_many_arguments)]
pub async fn load_table_as_dataset(
    table_repo: &impl TableRepository,
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    project_id: ProjectId,
    table_id: TableId,
    name: String,
    created_at: Timestamp,
) -> Result<Dataset, CommandError> {
    project_workspace::load_table_as_dataset(table_repo, dataset_repo, project_repo, project_id, table_id, name, created_at).await
}

pub async fn duplicate_dataset(dataset_repo: &impl DatasetRepository, project_repo: &impl ProjectRepository, dataset_id: DatasetId, name: String, created_at: Timestamp) -> Result<Dataset, CommandError> {
    project_workspace::duplicate_dataset(dataset_repo, project_repo, dataset_id, name, created_at).await
}

#[allow(clippy::too_many_arguments)]
pub async fn export_dataset_as_table(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    table_repo: &impl TableRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    dataset_id: DatasetId,
    table_name: String,
    created_at: Timestamp,
    created_by: String,
) -> Result<Table, CommandError> {
    project_workspace::export_dataset_as_table(dataset_repo, project_repo, table_repo, report_repo, content_store, dataset_id, table_name, created_at, created_by).await
}

pub async fn save_pending_plan(
    plan_repo: &impl PendingPlanRepository,
    project_id: ProjectId,
    dataset_id: DatasetId,
    name: String,
    operations: Vec<TransformationOperation>,
    created_at: Timestamp,
) -> Result<PendingTransformationPlan, CommandError> {
    project_workspace::save_pending_plan(plan_repo, project_id, dataset_id, name, operations, created_at).await
}

pub async fn load_pending_plan(plan_repo: &impl PendingPlanRepository, plan_id: Uuid) -> Result<PendingTransformationPlan, CommandError> {
    project_workspace::load_pending_plan(plan_repo, plan_id).await
}

/// QA Round 1, F14.
pub async fn list_pending_plans(plan_repo: &impl PendingPlanRepository, project_id: ProjectId) -> Result<Vec<PendingTransformationPlan>, CommandError> {
    project_workspace::list_pending_plans(plan_repo, project_id).await
}

#[allow(clippy::too_many_arguments)]
pub async fn run_pending_plan(
    plan_repo: &impl PendingPlanRepository,
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    plan_id: Uuid,
    created_at: Timestamp,
    created_by: String,
) -> Result<TransformationResult, CommandError> {
    project_workspace::run_pending_plan(plan_repo, dataset_repo, project_repo, report_repo, content_store, plan_id, created_at, created_by).await
}

#[allow(clippy::too_many_arguments)]
pub async fn run_validation_on_dataset(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    knowledge_repo: &impl KnowledgeRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    detail_store: &DetailTableStore,
    dataset_id: DatasetId,
    ruleset_id: ValidationRulesetId,
    ruleset_version_id: Uuid,
    created_at: Timestamp,
    created_by: String,
) -> Result<RegistrationOutcome, CommandError> {
    project_workspace::run_validation_on_dataset(dataset_repo, project_repo, knowledge_repo, report_repo, content_store, detail_store, dataset_id, ruleset_id, ruleset_version_id, created_at, created_by).await
}

#[allow(clippy::too_many_arguments)]
pub async fn run_analysis_on_dataset(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    knowledge_repo: &impl KnowledgeRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    detail_store: &DetailTableStore,
    dataset_id: DatasetId,
    ruleset_id: AnalysisRulesetId,
    ruleset_version_id: Uuid,
    created_at: Timestamp,
    created_by: String,
) -> Result<RegistrationOutcome, CommandError> {
    project_workspace::run_analysis_on_dataset(dataset_repo, project_repo, knowledge_repo, report_repo, content_store, detail_store, dataset_id, ruleset_id, ruleset_version_id, created_at, created_by).await
}

/// Stage 2A item 4: `dataset.run_validation`'s Runtime Manager had no way
/// to list real Validation Rulesets (Stage 1 audit, Part 8) — only blind
/// text boxes for raw UUIDs. A flattened summary, same discipline as
/// `ProjectSummary`: every field derived from the canonical
/// `ValidationRuleset`, never a second competing object model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ValidationRulesetSummary {
    pub ruleset_id: ValidationRulesetId,
    pub name: String,
    pub state: crate::types::RulesetState,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ValidationRulesetVersionSummary {
    pub ruleset_version_id: Uuid,
    pub version_number: u32,
    pub state: crate::types::VersionState,
    pub rule_count: usize,
}

/// Read-only (INV-018/019: never writes). Lists every Validation Ruleset
/// in the Knowledge Repository, regardless of state — the Runtime
/// Manager picker itself is responsible for only allowing a run against
/// an Active version (see `list_validation_ruleset_versions`), same gate
/// `run_validation_on_dataset` already enforces server-side.
pub async fn list_validation_rulesets(knowledge_repo: &impl KnowledgeRepository) -> Result<Vec<ValidationRulesetSummary>, CommandError> {
    let rulesets = knowledge_repo.list_validation_rulesets().await?;
    Ok(rulesets.into_iter().map(|r| ValidationRulesetSummary { ruleset_id: r.ruleset_id(), name: r.ruleset_name().to_string(), state: r.state() }).collect())
}

/// Read-only. Every version of one specific Validation Ruleset, so the
/// picker can show version number/state/rule count and let the operator
/// pick the released one — never "the latest" (same discipline
/// `ValidationRulesetVersion`'s own execution contract already requires).
pub async fn list_validation_ruleset_versions(knowledge_repo: &impl KnowledgeRepository, ruleset_id: ValidationRulesetId) -> Result<Vec<ValidationRulesetVersionSummary>, CommandError> {
    let ruleset = knowledge_repo.get_validation_ruleset(ruleset_id).await?.ok_or(CommandError::NotFound)?;
    Ok(ruleset
        .versions()
        .iter()
        .map(|v| ValidationRulesetVersionSummary { ruleset_version_id: v.ruleset_version_id(), version_number: v.version_number(), state: v.version_state(), rule_count: v.rules().len() })
        .collect())
}

/// Stage 2B item 3: same pattern as `ValidationRulesetSummary`, mirrored
/// for Analysis — the Runtime Manager's Analysis side had no listing
/// command either (Stage 1 audit, Part 9). INV-009: Analysis Ruleset
/// *authoring* stays Table-Repository-only; this is read-only listing,
/// which is not authoring.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnalysisRulesetSummary {
    pub ruleset_id: AnalysisRulesetId,
    pub name: String,
    pub state: crate::types::AnalysisRulesetState,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnalysisRulesetVersionSummary {
    pub ruleset_version_id: Uuid,
    pub version_number: u32,
    pub state: crate::types::AnalysisVersionState,
    pub procedure_count: usize,
}

pub async fn list_analysis_rulesets(knowledge_repo: &impl KnowledgeRepository) -> Result<Vec<AnalysisRulesetSummary>, CommandError> {
    let rulesets = knowledge_repo.list_analysis_rulesets().await?;
    Ok(rulesets.into_iter().map(|r| AnalysisRulesetSummary { ruleset_id: r.analysis_ruleset_id(), name: r.analysis_ruleset_name().to_string(), state: r.state() }).collect())
}

pub async fn list_analysis_ruleset_versions(knowledge_repo: &impl KnowledgeRepository, ruleset_id: AnalysisRulesetId) -> Result<Vec<AnalysisRulesetVersionSummary>, CommandError> {
    let ruleset = knowledge_repo.get_analysis_ruleset(ruleset_id).await?.ok_or(CommandError::NotFound)?;
    Ok(ruleset
        .versions()
        .iter()
        .map(|v| AnalysisRulesetVersionSummary { ruleset_version_id: v.analysis_ruleset_version_id(), version_number: v.version_number(), state: v.version_state(), procedure_count: v.procedures().len() })
        .collect())
}

/// Stage 2B item 5 / ADR 0011: the Knowledge Repository browser's
/// Recipes list. Read-only (INV-018/019). A flattened summary, same
/// discipline as `ValidationRulesetSummary`/`AnalysisRulesetSummary` —
/// every field derived from the canonical `Recipe`, never a second
/// competing object model.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecipeSummary {
    pub recipe_id: RecipeId,
    pub name: String,
    pub state: crate::types::RecipeState,
    pub source_project_recipe_snapshot_id: Uuid,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RecipeVersionSummary {
    pub recipe_version_id: Uuid,
    pub version_number: String,
    pub state: crate::types::RecipeVersionState,
    pub step_count: usize,
    pub definition_status: crate::types::RecipeDefinitionStatus,
}

pub async fn list_recipes(knowledge_repo: &impl KnowledgeRepository) -> Result<Vec<RecipeSummary>, CommandError> {
    let recipes = knowledge_repo.list_recipes().await?;
    Ok(recipes.into_iter().map(|r| RecipeSummary { recipe_id: r.id(), name: r.name().to_string(), state: r.state(), source_project_recipe_snapshot_id: r.source_project_recipe_snapshot_id() }).collect())
}

pub async fn list_recipe_versions(knowledge_repo: &impl KnowledgeRepository, recipe_id: RecipeId) -> Result<Vec<RecipeVersionSummary>, CommandError> {
    let recipe = knowledge_repo.get_recipe(recipe_id).await?.ok_or(CommandError::NotFound)?;
    Ok(recipe
        .versions()
        .iter()
        .map(|v| RecipeVersionSummary { recipe_version_id: v.recipe_version_id(), version_number: v.version_number().to_string(), state: v.version_state(), step_count: v.steps().len(), definition_status: v.definition_status() })
        .collect())
}
