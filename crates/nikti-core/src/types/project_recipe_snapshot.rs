//! ADR 0011 / RECIPE_SYSTEM_DESIGN_SPEC.md §2.3-§2.4, §1.6: the
//! immutable, Project-owned proof object Promotion creates. INV-004
//! Category A (zero mutation after creation): no write method exists on
//! either type here beyond construction — never editable, reorderable,
//! disabled or versioned (§2.10's "Never Mutable After Creation" list;
//! those capabilities belong only to the Reusable Recipe, see recipe.rs).
//! INV-006/INV-007: this is knowledge-adjacent proof, not evidence and
//! not itself a Reusable Recipe — Duplicate (recipe.rs) is the only
//! bridge to a Knowledge Repository object.

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::common::{DatasetId, LogEntryId, ProjectId, Timestamp};
use super::transformation_operation::TransformationOperation;

/// §2.8: two states only — no draft/superseded, which are Reusable
/// Recipe Version concepts. Archive/restore for snapshots is explicitly
/// deferred (ADR 0011's "Explicitly deferred" list, §2.9/Amendment 8) —
/// this field exists so the shape matches the spec, but nothing in this
/// build ever transitions it away from `Active`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SnapshotState {
    Active,
    Archived,
}

/// §2.4/§3.11: the immutable, project-specific form of one promoted
/// step. Carries real, resolved `DatasetId`s (never binding names) —
/// legitimate here specifically because a Snapshot is project-owned
/// proof, not portable knowledge (§3.11's own note: "Snapshot Steps may
/// contain resolved Project Dataset IDs because they are project-owned
/// proof objects"). Contrast with `RecipeStep` (recipe.rs), which uses
/// binding names and must never carry a resolved `DatasetId`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SnapshotStep {
    display_order: u32,
    source_log_entry_id: LogEntryId,
    resolved_input_dataset_ids: Vec<DatasetId>,
    resolved_output_dataset_id: DatasetId,
    operation: TransformationOperation,
}

impl SnapshotStep {
    pub fn new(
        display_order: u32,
        source_log_entry_id: LogEntryId,
        resolved_input_dataset_ids: Vec<DatasetId>,
        resolved_output_dataset_id: DatasetId,
        operation: TransformationOperation,
    ) -> Self {
        Self { display_order, source_log_entry_id, resolved_input_dataset_ids, resolved_output_dataset_id, operation }
    }

    pub fn display_order(&self) -> u32 {
        self.display_order
    }

    pub fn source_log_entry_id(&self) -> LogEntryId {
        self.source_log_entry_id
    }

    pub fn resolved_input_dataset_ids(&self) -> &[DatasetId] {
        &self.resolved_input_dataset_ids
    }

    pub fn resolved_output_dataset_id(&self) -> DatasetId {
        self.resolved_output_dataset_id
    }

    pub fn operation(&self) -> &TransformationOperation {
        &self.operation
    }
}

/// §2.3/§1.6: immutable, Project-owned proof of the deterministic
/// transformation lineage that produced one `output_dataset_id`. INV-004
/// Category A, INV-007: the only legitimate origin is Promotion from the
/// Project Operation Log (`project_workspace::promote_recipe_from_dataset_lineage`)
/// — this type has no constructor that could originate it any other way.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectRecipeSnapshot {
    project_recipe_snapshot_id: Uuid,
    project_id: ProjectId,
    snapshot_name: String,
    snapshot_state: SnapshotState,
    source_log_entry_ids: Vec<LogEntryId>,
    output_dataset_id: DatasetId,
    steps: Vec<SnapshotStep>,
    snapshot_hash: String,
    created_at: Timestamp,
    created_by: String,
}

impl ProjectRecipeSnapshot {
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        project_recipe_snapshot_id: Uuid,
        project_id: ProjectId,
        snapshot_name: String,
        source_log_entry_ids: Vec<LogEntryId>,
        output_dataset_id: DatasetId,
        steps: Vec<SnapshotStep>,
        snapshot_hash: String,
        created_at: Timestamp,
        created_by: String,
    ) -> Self {
        Self {
            project_recipe_snapshot_id,
            project_id,
            snapshot_name,
            snapshot_state: SnapshotState::Active,
            source_log_entry_ids,
            output_dataset_id,
            steps,
            snapshot_hash,
            created_at,
            created_by,
        }
    }

    pub fn id(&self) -> Uuid {
        self.project_recipe_snapshot_id
    }

    pub fn project_id(&self) -> ProjectId {
        self.project_id
    }

    pub fn snapshot_name(&self) -> &str {
        &self.snapshot_name
    }

    pub fn snapshot_state(&self) -> SnapshotState {
        self.snapshot_state
    }

    pub fn source_log_entry_ids(&self) -> &[LogEntryId] {
        &self.source_log_entry_ids
    }

    pub fn output_dataset_id(&self) -> DatasetId {
        self.output_dataset_id
    }

    pub fn steps(&self) -> &[SnapshotStep] {
        &self.steps
    }

    pub fn snapshot_hash(&self) -> &str {
        &self.snapshot_hash
    }

    pub fn created_at(&self) -> Timestamp {
        self.created_at
    }

    pub fn created_by(&self) -> &str {
        &self.created_by
    }
}
