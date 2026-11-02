use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::common::{DatasetId, LogEntryId, ProjectId, RecipeId, ReportId, Timestamp};
use super::transformation_operation::TransformationOperation;

/// INV-004/005 Category B: once appended, an entry is itself zero-mutation.
/// No `&mut self` method may ever be added to this struct.
///
/// INV-007: only entries in this log (never Table Event Log entries,
/// Reports, or Tables) are eligible sources for Recipe promotion.
///
/// `transformation_operation` is `Some` only for entries that actually
/// are a Transformation step (`run_transformation`/`apply_recipe_to_dataset`)
/// — `Recipe` promotion reads this field to reconstruct real, executable
/// `steps`. Entries for non-transformation Project actions (`load`,
/// `duplicate`, `run_validation`, `run_analysis`, ...) carry `None` here;
/// `operation` remains a human-readable label for every entry regardless.
///
/// `recipe_id`/`recipe_version` (Audit Report task, Part A): the actual
/// root-cause fix for a gap the Lineage Report task found and routed
/// around — `apply_recipe_to_dataset` previously forwarded straight into
/// `run_transformation` with no trace of which Recipe (if any) drove the
/// step, so a recipe-applied transformation and a manually-run one were
/// indistinguishable after the fact. Both `Some` only when this specific
/// step came from `apply_recipe_to_dataset`; `None` for a manual
/// `run_transformation` call, including one whose `operations` happen to
/// match a Recipe's steps by coincidence — this records *how the step
/// was actually invoked*, never inferred from its shape.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectOperationLogEntry {
    id: LogEntryId,
    project_id: ProjectId,
    dataset_id: DatasetId,
    recorded_at: Timestamp,
    operation: String,
    transformation_operation: Option<TransformationOperation>,
    recipe_id: Option<RecipeId>,
    // ADR 0011: the Reusable Recipe object model's version_number is a
    // String (Amendment 5's "0.1.0"/"1.0.0" convention), not the u32
    // counter Validation/Analysis use — this field's type follows that
    // directly rather than inventing a parallel integer scheme.
    recipe_version: Option<String>,
    // Phase 1 conform-to-spec task (SPEC_DIVERGENCES.md#V-6):
    // VALIDATION_DESIGN_SPEC.md §4.20/§5.14/§9.9 require a validation
    // run's log entry to carry its ruleset/version/execution/report
    // identifiers and who ran it — `Some` only for `new_validation_run`
    // entries, `None` everywhere else, same precedent as
    // `recipe_id`/`recipe_version` above. Deliberately identifiers and
    // a status string only, never raw result data (rule results, failed
    // row content) — the log entry is evidence that a run happened and
    // where to find its Report, not a second copy of the Report itself.
    ruleset_id: Option<Uuid>,
    ruleset_version_id: Option<Uuid>,
    execution_id: Option<Uuid>,
    report_id: Option<ReportId>,
    result_status: Option<String>,
    actor: Option<String>,
}

impl ProjectOperationLogEntry {
    /// Constructs a new entry to hand to `ProjectOperationLog::append()`.
    /// Not a write path against an existing entry — there is no way to
    /// obtain a `&mut ProjectOperationLogEntry` for one already appended
    /// (see `entries()` below, which returns an immutable slice).
    pub fn new(
        id: LogEntryId,
        project_id: ProjectId,
        dataset_id: DatasetId,
        recorded_at: Timestamp,
        operation: String,
    ) -> Self {
        Self {
            id,
            project_id,
            dataset_id,
            recorded_at,
            operation,
            transformation_operation: None,
            recipe_id: None,
            recipe_version: None,
            ruleset_id: None,
            ruleset_version_id: None,
            execution_id: None,
            report_id: None,
            result_status: None,
            actor: None,
        }
    }

    /// Same as `new`, but carrying the real `TransformationOperation` this
    /// entry records — used by `run_transformation` (manual, no Recipe)
    /// so `promote_operation_log_to_recipe` has real, replayable steps to
    /// promote, not just a string label. `recipe_id`/`recipe_version` are
    /// always `None` here — see `new_recipe_transformation` for the
    /// Recipe-driven case.
    pub fn new_transformation(
        id: LogEntryId,
        project_id: ProjectId,
        dataset_id: DatasetId,
        recorded_at: Timestamp,
        operation: String,
        transformation_operation: TransformationOperation,
    ) -> Self {
        Self {
            id,
            project_id,
            dataset_id,
            recorded_at,
            operation,
            transformation_operation: Some(transformation_operation),
            recipe_id: None,
            recipe_version: None,
            ruleset_id: None,
            ruleset_version_id: None,
            execution_id: None,
            report_id: None,
            result_status: None,
            actor: None,
        }
    }

    /// Same as `new_transformation`, for the one case that's actually
    /// distinguishable at the point of invocation: `apply_recipe_to_dataset`
    /// knows which Recipe (and which specific version) it was given, so
    /// this constructor is the one real place that fact gets recorded.
    #[allow(clippy::too_many_arguments)]
    pub fn new_recipe_transformation(
        id: LogEntryId,
        project_id: ProjectId,
        dataset_id: DatasetId,
        recorded_at: Timestamp,
        operation: String,
        transformation_operation: TransformationOperation,
        recipe_id: RecipeId,
        recipe_version: String,
    ) -> Self {
        Self {
            id,
            project_id,
            dataset_id,
            recorded_at,
            operation,
            transformation_operation: Some(transformation_operation),
            recipe_id: Some(recipe_id),
            recipe_version: Some(recipe_version),
            ruleset_id: None,
            ruleset_version_id: None,
            execution_id: None,
            report_id: None,
            result_status: None,
            actor: None,
        }
    }

    /// `run_validation_on_dataset`'s own entry — per
    /// VALIDATION_DESIGN_SPEC.md §4.20/§5.14/§9.9
    /// (SPEC_DIVERGENCES.md#V-6), the first entry on this log that
    /// actually records which Ruleset/version/execution produced it,
    /// which Report to open for the detail, and who ran it — not just a
    /// human-readable "run_validation" label.
    #[allow(clippy::too_many_arguments)]
    pub fn new_validation_run(
        id: LogEntryId,
        project_id: ProjectId,
        dataset_id: DatasetId,
        recorded_at: Timestamp,
        operation: String,
        ruleset_id: Uuid,
        ruleset_version_id: Uuid,
        execution_id: Uuid,
        report_id: Option<ReportId>,
        result_status: String,
        actor: String,
    ) -> Self {
        Self {
            id,
            project_id,
            dataset_id,
            recorded_at,
            operation,
            transformation_operation: None,
            recipe_id: None,
            recipe_version: None,
            ruleset_id: Some(ruleset_id),
            ruleset_version_id: Some(ruleset_version_id),
            execution_id: Some(execution_id),
            report_id,
            result_status: Some(result_status),
            actor: Some(actor),
        }
    }

    /// `run_analysis_on_dataset`'s own entry — Phase 2 item 2
    /// (SPEC_DIVERGENCES.md, Analysis log-entry parity): per
    /// ANALYSIS_DESIGN_SPEC.md §9.3/§9.7/§9.9, carries the real
    /// ruleset/version/execution/report identifiers and actor, not just
    /// a bare "run_analysis" label — the same fields `new_validation_run`
    /// already records, reused rather than diverging into a second shape,
    /// since both engines' spec requirements name the same identifier
    /// set (ruleset, version, execution, report, status, actor) for this
    /// log entry specifically. Kept as its own named constructor rather
    /// than literally calling `new_validation_run` from the Analysis call
    /// site — same precedent as `new_transformation`/
    /// `new_recipe_transformation` above: one constructor per real
    /// caller, sharing field shape, not sharing a misleadingly-named
    /// function across engines.
    ///
    /// Note: ANALYSIS_DESIGN_SPEC.md §9.7's own Execution Audit
    /// Requirements list more fields than this (`engine_version`,
    /// `started_at`/`completed_at`, `requested_by`, `output_detail_level`,
    /// `sample_policy`, `failure_reason`) — this constructor closes the
    /// parity gap with Validation's six fields specifically, which is
    /// this task's scope; the larger §9.7 field set is a separate,
    /// undisclosed-until-now gap, recorded in SPEC_DIVERGENCES.md rather
    /// than silently implied closed.
    #[allow(clippy::too_many_arguments)]
    pub fn new_analysis_run(
        id: LogEntryId,
        project_id: ProjectId,
        dataset_id: DatasetId,
        recorded_at: Timestamp,
        operation: String,
        ruleset_id: Uuid,
        ruleset_version_id: Uuid,
        execution_id: Uuid,
        report_id: Option<ReportId>,
        result_status: String,
        actor: String,
    ) -> Self {
        Self {
            id,
            project_id,
            dataset_id,
            recorded_at,
            operation,
            transformation_operation: None,
            recipe_id: None,
            recipe_version: None,
            ruleset_id: Some(ruleset_id),
            ruleset_version_id: Some(ruleset_version_id),
            execution_id: Some(execution_id),
            report_id,
            result_status: Some(result_status),
            actor: Some(actor),
        }
    }

    pub fn ruleset_id(&self) -> Option<Uuid> {
        self.ruleset_id
    }

    pub fn ruleset_version_id(&self) -> Option<Uuid> {
        self.ruleset_version_id
    }

    pub fn execution_id(&self) -> Option<Uuid> {
        self.execution_id
    }

    pub fn report_id(&self) -> Option<ReportId> {
        self.report_id
    }

    pub fn result_status(&self) -> Option<&str> {
        self.result_status.as_deref()
    }

    pub fn actor(&self) -> Option<&str> {
        self.actor.as_deref()
    }

    pub fn transformation_operation(&self) -> Option<&TransformationOperation> {
        self.transformation_operation.as_ref()
    }

    pub fn recipe_id(&self) -> Option<RecipeId> {
        self.recipe_id
    }

    pub fn recipe_version(&self) -> Option<&str> {
        self.recipe_version.as_deref()
    }

    pub fn id(&self) -> LogEntryId {
        self.id
    }

    pub fn project_id(&self) -> ProjectId {
        self.project_id
    }

    pub fn dataset_id(&self) -> DatasetId {
        self.dataset_id
    }

    pub fn recorded_at(&self) -> Timestamp {
        self.recorded_at
    }

    pub fn operation(&self) -> &str {
        &self.operation
    }
}

/// INV-004/005 Category B: the only legal write operation is `append()`.
/// No update/delete/clear/truncate/reorder method may ever be added here —
/// a correction is a new appended entry, never an edit of an existing one.
/// (Read-only accessors below are not writes and are not restricted by this.)
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ProjectOperationLog {
    entries: Vec<ProjectOperationLogEntry>,
}

impl ProjectOperationLog {
    pub fn new() -> Self {
        Self { entries: Vec::new() }
    }

    pub fn append(&mut self, entry: ProjectOperationLogEntry) {
        self.entries.push(entry);
    }

    pub fn entries(&self) -> &[ProjectOperationLogEntry] {
        &self.entries
    }
}
