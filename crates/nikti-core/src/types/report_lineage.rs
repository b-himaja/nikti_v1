use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::common::{DatasetId, LogEntryId, RecipeId, ReportId, ReportKind, TableId, Timestamp};
use super::report_registration::{ReportState, SourceContext, SourceEventRef};

/// A single addressable object a lineage graph can reference. Kept to
/// exactly the three kinds this data model actually has independently
/// addressable identity for — there is no fourth "Project" node type
/// because a Project is never itself a lineage endpoint anywhere else in
/// this app.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum LineageNode {
    ImportedTable(TableId),
    Dataset(DatasetId),
    Report(ReportId),
}

/// Every edge here corresponds to exactly one real, checkable fact
/// already sitting in this project's data model.
///
/// **Update (Phase 2 conform-to-spec task, item 1 — the Lineage
/// double-labelling fix):** Phase 1 item 1 made `run_transformation`/
/// `apply_recipe_to_dataset` create a real new output Dataset with
/// `source_dataset_id` set, which meant the traversal (keyed purely off
/// that field being set) started labelling every transformation-produced
/// Dataset as `DatasetDuplicated` too, alongside the correct
/// `TransformationRun` edge — a real false fact in evidence (INV-001/
/// Rule 5), not just a misnomer, since `DatasetDuplicated` specifically
/// asserts "this Dataset came from `duplicate_dataset`," which was untrue
/// for a transformation output. Fixed: the traversal now checks the
/// Project Operation Log first — `duplicate_dataset` appends a plain
/// entry with no `transformation_operation`; `run_transformation`/
/// `apply_recipe_to_dataset` always append one with
/// `transformation_operation.is_some()` on this exact output
/// `dataset_id`. `DatasetDuplicated` is now emitted only when no such
/// transformation entry exists for the link — so a transformation output
/// gets `TransformationRun` only, a true duplicate gets `DatasetDuplicated`
/// only, and the two are mutually exclusive per link. See
/// `commands::build_lineage_content`'s own comment for the exact check.
///
/// No section in any of the seven frozen specs defines this edge
/// taxonomy at all (confirmed: SPEC_DIVERGENCES.md#RR-5 — `data_lineage_report`
/// is named as a canonical report *type*, but its content/node-edge
/// schema is never defined anywhere). This fix is therefore justified
/// directly by INV-001/Rule 5 (evidence must not assert a false fact),
/// not by a spec citation that doesn't exist — stated plainly rather than
/// inventing one.
///
/// `RecipeApplied` remains never constructed by the real traversal.
/// Whether a recipe-driven run should produce `RecipeApplied` instead of
/// `TransformationRun`/`DatasetDuplicated` is a real design decision
/// this comment continues to flag but does not make —
/// `no_transformation_edge_is_ever_labeled_recipe_applied` in the test
/// suite still passes and still accurately describes current behavior.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum LineageEdge {
    /// `Dataset.source_table_id` — real.
    LoadIntoProject { table_id: TableId, dataset_id: DatasetId },
    /// One real `ProjectOperationLogEntry` with
    /// `transformation_operation.is_some()`, tagged with the Dataset it
    /// helped produce. Named `dataset_id` (singular) from when
    /// transformation mutated in place and this was genuinely
    /// self-referencing; now that transformation produces a new output
    /// Dataset (SPEC_DIVERGENCES.md#P-1), this field holds the OUTPUT
    /// Dataset's id specifically — the real input→output link itself is
    /// carried by `Dataset.source_dataset_id`, which the traversal walks
    /// separately (see this enum's own doc comment: this edge and
    /// `DatasetDuplicated` are mutually exclusive per link, as of Phase 2
    /// item 1).
    TransformationRun { dataset_id: DatasetId, operation_log_entry_id: LogEntryId, operation: String },
    /// Still never constructed by the real traversal — see this enum's
    /// own doc comment for why, and why that reason has changed.
    RecipeApplied { from_dataset_id: DatasetId, to_dataset_id: DatasetId, recipe_id: RecipeId },
    /// `Dataset.source_dataset_id`, emitted only when the traversal finds
    /// no `TransformationRun`-qualifying log entry for this exact link —
    /// i.e. only for a real `duplicate_dataset` call, never for a
    /// transformation/recipe output (Phase 2 item 1; see this enum's own
    /// doc comment).
    DatasetDuplicated { from_dataset_id: DatasetId, to_dataset_id: DatasetId },
    /// A real `AnyReport` whose `source_context` resolves to `source`.
    GeneratedReport { source: LineageNode, report_id: ReportId },
    /// `Table.source_provenance.source_dataset_id`, populated for real by
    /// `export_dataset_as_table` — see this task's Output for the
    /// confirmation this field is genuinely set, not just described as
    /// such.
    ExportAsTable { dataset_id: DatasetId, table_id: TableId },
}

/// INV-001: the full provenance graph for a Table or Dataset — every
/// node and edge here is resolved from an already-real, already-tracked
/// reference; nothing is computed or inferred. See
/// `commands::generate_lineage_report` for the traversal that builds
/// this — this type only describes the resulting shape.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LineageContent {
    pub nodes: Vec<LineageNode>,
    pub edges: Vec<LineageEdge>,
    /// A real count of edges traversed backward (toward origins) from
    /// the query object — never an estimate.
    pub upstream_count: u64,
    /// `None`, not `0`: forward (downstream) traversal is explicitly
    /// out of scope for this task (see its Output) — no efficient
    /// reverse index exists for "what was produced from this node," and
    /// reporting `0` would falsely claim a confirmed absence of
    /// downstream consumers rather than "not checked."
    pub downstream_count: Option<u64>,
    /// Any node the backward traversal reached that turned out to be
    /// archived or purged — traversal stops at that node rather than
    /// following any reference past it (Part C). Only `ImportedTable`
    /// nodes can appear here: neither `Dataset` nor `Report` has an
    /// archived/purged concept anywhere in this data model.
    pub archived_or_purged: Vec<LineageNode>,
    /// `true` only when the entire traversed graph is intact and
    /// loadable: no archived/purged node encountered, and no edge left
    /// unresolved. `false` otherwise — never asserted `true` by default.
    pub reproducible: bool,
    /// Phase 3 item 2: every case the traversal found where a Dataset's
    /// own, immutable `creation_provenance` and the real Project
    /// Operation Log disagree — specifically, a `TransformationOutput`
    /// provenance naming an `operation_log_entry_id` that does not
    /// actually exist in the log (a missing or failed log write). Lineage
    /// never silently picks one side or the other when this happens: the
    /// edge still reports `TransformationRun` (the creation record is
    /// authoritative for *what kind* of edge this is — never re-inferred
    /// from the log), and the specific unresolved reference is recorded
    /// here instead of being hidden. Empty in the overwhelmingly common
    /// case where the record and the log agree. `#[serde(default)]` so a
    /// deserializer reading content from before this field existed still
    /// succeeds — nothing has ever actually been persisted this way
    /// (Phase 2 item 5: `LineageContent` lives only in-memory today), but
    /// this keeps the shape change serde-compatible regardless.
    #[serde(default)]
    pub provenance_inconsistencies: Vec<ProvenanceInconsistency>,
}

/// Phase 3 item 2: one specific disagreement between a Dataset's
/// `creation_provenance` and the real Project Operation Log, found during
/// traversal. `dataset_id` is always the Dataset whose OWN provenance
/// record is the one being checked — never the parent/input side.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProvenanceInconsistency {
    pub dataset_id: DatasetId,
    pub detail: String,
}

/// Category A evidence (Rule 5 / INV-004): no write method, ever. Same
/// baseline shape as `InspectionReport`/`AnalysisReport` (Report Object
/// Model v1.0) — not the older bare `ReportMeta`+content shape this type
/// used before this task, which had no `report_state`/`source_context`/
/// `source_event_ref` and so could never go through the same idempotent,
/// state-machine-gated registration flow every other report kind uses.
/// Safe to change field-for-field here: `insert_lineage` was `todo!()`
/// and no `LineageReport` value has ever actually been constructed or
/// persisted anywhere in this codebase, so there is no existing evidence
/// instance this change could be mutating.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LineageReport {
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

impl LineageReport {
    /// Intended to be called only from within the Report Engine
    /// (`generate_lineage_report`, INV-015) and the Report Repository's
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
            report_type: ReportKind::Lineage,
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
