use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::common::{LogEntryId, ReportId, ReportKind, Timestamp};
use super::report_registration::{ReportState, SourceContext, SourceEventRef};

/// Report Object Model v1.0 (Validation), Part D. Same immutability
/// contract as `InspectionReport` (Rule 5 / INV-004) — private fields,
/// read accessors only, `with_state` returns an independent value rather
/// than mutating `self`. See `InspectionReport`'s doc comment for the
/// full reasoning; not repeated here.
///
/// Beyond Inspection's baseline schema: `report_template_version`
/// (section *layout* — independent of `report_schema_version`, the
/// field *structure*, per Part D), `source_validation_result_id`,
/// `execution_id`. `knowledge_refs` carries exactly one entry: the
/// specific `ValidationRulesetVersion` used — never a bare ruleset id
/// without its version.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationReport {
    report_id: ReportId,
    report_type: ReportKind,
    report_title: String,
    report_state: ReportState,
    report_schema_version: String,
    report_template_version: String,
    created_at: Timestamp,
    created_by: String,
    generated_by_engine: String,
    source_context: SourceContext,
    source_event_ref: SourceEventRef,
    source_validation_result_id: Uuid,
    execution_id: Uuid,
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

impl ValidationReport {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        report_id: ReportId,
        report_title: String,
        report_state: ReportState,
        report_schema_version: String,
        report_template_version: String,
        created_at: Timestamp,
        created_by: String,
        source_context: SourceContext,
        source_event_ref: SourceEventRef,
        source_validation_result_id: Uuid,
        execution_id: Uuid,
        content_ref: String,
        content_format: String,
        content_hash: String,
        repository_registered_at: Option<Timestamp>,
        knowledge_refs: Vec<Uuid>,
        log_refs: Vec<LogEntryId>,
    ) -> Self {
        Self {
            report_id,
            report_type: ReportKind::Validation,
            report_title,
            report_state,
            report_schema_version,
            report_template_version,
            created_at,
            created_by,
            generated_by_engine: "report_engine".to_string(),
            source_context,
            source_event_ref,
            source_validation_result_id,
            execution_id,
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

    pub fn report_template_version(&self) -> &str {
        &self.report_template_version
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

    pub fn source_validation_result_id(&self) -> Uuid {
        self.source_validation_result_id
    }

    pub fn execution_id(&self) -> Uuid {
        self.execution_id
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
