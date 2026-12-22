use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::common::{DatasetId, LogEntryId, RecipeId, ReportId, ReportKind, Timestamp};
use super::dataset::Dataset;
use super::report_registration::{ReportState, SourceContext, SourceEventRef};
use super::transformation_operation::TransformationOperation;

/// One real Transformation step within the run this report covers — the
/// same `TransformationOperation` the Project Operation Log entry for
/// this step carries (`ProjectOperationLogEntry::transformation_operation`),
/// paired with the real before/after counts already computed at the
/// point this step ran (`run_transformation`'s own loop) — never a
/// second, independently-recomputed measurement.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AuditStep {
    pub operation: TransformationOperation,
    pub operation_log_entry_id: LogEntryId,
    pub row_count_before: u64,
    pub row_count_after: u64,
    pub column_count_before: usize,
    pub column_count_after: usize,
}

/// INV-001: every field here traces to a real value the Transformation
/// Engine/command layer already computed for this run — see
/// `commands::project_workspace::run_transformation_steps`'s own doc
/// comment for exactly where each one comes from.
///
/// `input_dataset_id`/`output_dataset_id` (and their `_name` pairs) now
/// genuinely differ. This used to say they were always equal, because
/// `run_transformation` mutated a Dataset in place rather than producing
/// a new `DatasetId` — that was true when this comment was written and
/// became false once PROJECT_WORKSPACE_DESIGN_SPEC.md §1.7/§1.14's
/// "creates one new output Dataset" rule was conformed to
/// (SPEC_DIVERGENCES.md#P-1). Both fields were always carried
/// separately, per this report's required shape, anticipating exactly
/// this.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditContent {
    pub run_summary: String,
    pub input_dataset_id: DatasetId,
    pub input_dataset_name: String,
    pub output_dataset_id: DatasetId,
    pub output_dataset_name: String,
    pub recipe_id: Option<RecipeId>,
    // ADR 0011: version_number is a String ("0.1.0"/"1.0.0", Amendment
    // 5), not an integer counter — see ProjectOperationLogEntry's
    // identical field for the same reasoning.
    pub recipe_version: Option<String>,
    pub steps: Vec<AuditStep>,
    pub row_count_before: u64,
    pub row_count_after: u64,
    pub column_count_before: usize,
    pub column_count_after: usize,
    pub transformation_catalogue_version: String,
    pub input_schema_fingerprint: String,
    pub operation_log_entry_ids: Vec<LogEntryId>,
}

/// Category A evidence (Rule 5 / INV-004): no write method, ever. Same
/// baseline shape as every other report kind (Inspection/Validation/
/// Analysis/Lineage/Comparison) — not the old `ReportMeta` + bare
/// `{covered_entry_ids, summary_lines}` shape this type used before this
/// task, which had no `report_state`/`source_context`/`source_event_ref`
/// and so could never go through the same idempotent, state-machine-
/// gated registration flow every other report kind uses. Safe to change
/// field-for-field here: `insert_audit` was `todo!()` and no
/// `AuditReport` value has ever actually been constructed or persisted
/// anywhere in this codebase (confirmed directly, not assumed, before
/// this task started) — there is no existing evidence instance this
/// change could be mutating.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditReport {
    report_id: ReportId,
    report_type: ReportKind,
    report_title: String,
    report_state: ReportState,
    report_schema_version: String,
    created_at: Timestamp,
    created_by: String,
    generated_by_engine: String,
    source_context: SourceContext,
    source_event_ref: SourceEventRef,
    content_ref: String,
    content_format: String,
    content_hash: String,
    repository_registered_at: Option<Timestamp>,
    knowledge_refs: Vec<Uuid>,
    log_refs: Vec<LogEntryId>,
    /// See `InspectionReport`'s identical fields' doc comment
    /// (REPORT_REPOSITORY_DESIGN_SPEC.md §7.3, Phase 2 item 3).
    archived_at: Option<Timestamp>,
    archived_by: Option<String>,
    archive_reason: Option<String>,
}

impl AuditReport {
    /// Intended to be called only from within the Report Engine
    /// (`generate_audit_report`, INV-015) and the Report Repository's
    /// registration algorithm (B.3).
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        report_id: ReportId,
        report_title: String,
        report_state: ReportState,
        report_schema_version: String,
        created_at: Timestamp,
        created_by: String,
        source_context: SourceContext,
        source_event_ref: SourceEventRef,
        content_ref: String,
        content_format: String,
        content_hash: String,
        repository_registered_at: Option<Timestamp>,
        knowledge_refs: Vec<Uuid>,
        log_refs: Vec<LogEntryId>,
    ) -> Self {
        Self {
            report_id,
            report_type: ReportKind::Audit,
            report_title,
            report_state,
            report_schema_version,
            created_at,
            created_by,
            generated_by_engine: "report_engine".to_string(),
            source_context,
            source_event_ref,
            content_ref,
            content_format,
            content_hash,
            repository_registered_at,
            knowledge_refs,
            log_refs,
            archived_at: None,
            archived_by: None,
            archive_reason: None,
        }
    }

    pub fn report_id(&self) -> ReportId {
        self.report_id
    }

    pub fn report_type(&self) -> ReportKind {
        self.report_type
    }

    pub fn report_title(&self) -> &str {
        &self.report_title
    }

    pub fn report_state(&self) -> ReportState {
        self.report_state
    }

    pub fn report_schema_version(&self) -> &str {
        &self.report_schema_version
    }

    pub fn created_at(&self) -> Timestamp {
        self.created_at
    }

    pub fn created_by(&self) -> &str {
        &self.created_by
    }

    pub fn generated_by_engine(&self) -> &str {
        &self.generated_by_engine
    }

    pub fn source_context(&self) -> &SourceContext {
        &self.source_context
    }

    pub fn source_event_ref(&self) -> &SourceEventRef {
        &self.source_event_ref
    }

    pub fn content_ref(&self) -> &str {
        &self.content_ref
    }

    pub fn content_format(&self) -> &str {
        &self.content_format
    }

    pub fn content_hash(&self) -> &str {
        &self.content_hash
    }

    pub fn repository_registered_at(&self) -> Option<Timestamp> {
        self.repository_registered_at
    }

    pub fn knowledge_refs(&self) -> &[Uuid] {
        &self.knowledge_refs
    }

    pub fn log_refs(&self) -> &[LogEntryId] {
        &self.log_refs
    }

    pub fn archived_at(&self) -> Option<Timestamp> {
        self.archived_at
    }

    pub fn archived_by(&self) -> Option<&str> {
        self.archived_by.as_deref()
    }

    pub fn archive_reason(&self) -> Option<&str> {
        self.archive_reason.as_deref()
    }

    /// Not a mutation of `self` — see `InspectionReport::with_state`.
    pub fn with_state(&self, report_state: ReportState, repository_registered_at: Option<Timestamp>) -> Self {
        Self { report_state, repository_registered_at, ..self.clone() }
    }

    /// See `InspectionReport::with_archived`.
    pub fn with_archived(&self, archived_at: Timestamp, archived_by: String, archive_reason: Option<String>) -> Self {
        Self { report_state: ReportState::Archived, archived_at: Some(archived_at), archived_by: Some(archived_by), archive_reason, ..self.clone() }
    }

    /// See `InspectionReport::with_restored`.
    pub fn with_restored(&self) -> Self {
        Self { report_state: ReportState::Available, ..self.clone() }
    }
}

/// QA Round 2, R2: what actually happened to the automatic Audit Report
/// attempt that always follows a successful Transformation/Recipe/Plan
/// run (`run_transformation_steps`). Not a judgment-carrying field
/// (Rule 11) — it never evaluates the output Dataset itself; it reports
/// the real, closed outcome of one already-attempted automatic sub-step,
/// the same category of fact `RegistrationOutcome` already reports for
/// Validation/Analysis. `reason` is this process's own `CommandError`
/// message — a real cause, never an invented or generic one.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum AuditReportOutcome {
    /// Zero operations ran (nothing to transform) — no output Dataset
    /// was produced, so there is nothing to audit either.
    NotApplicable,
    Generated { report_id: ReportId },
    NotGenerated { reason: String },
}

/// `run_transformation`/`apply_recipe_to_dataset`/`run_pending_plan`'s
/// real return shape. Round 1's F15 fix made a successful Audit Report
/// reachable via `dataset.report_refs()` with no frontend change; this
/// closes the other half — a FAILED attempt is no longer invisible
/// (previously `eprintln!`-only, per Round 1's own doc comment on
/// `run_transformation_steps`) by carrying the real outcome alongside
/// the Dataset the transformation itself always still returns,
/// regardless of what happened to the Audit Report.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransformationResult {
    pub dataset: Dataset,
    pub audit_report: AuditReportOutcome,
}

/// Every pre-existing call site (commands and tests alike) only ever
/// read the output Dataset's own accessors from this function's old,
/// bare-`Dataset` return value — none of them are testing or consuming
/// `audit_report`. `Deref` lets that large set of call sites keep
/// calling straight through (`result.id()`, `result.schema()`, ...)
/// unchanged, so this type's introduction stays the one concern it is:
/// the audit outcome is additive, not a reason to rewrite every
/// pre-existing Dataset-only assertion across the codebase.
impl std::ops::Deref for TransformationResult {
    type Target = Dataset;
    fn deref(&self) -> &Dataset {
        &self.dataset
    }
}
