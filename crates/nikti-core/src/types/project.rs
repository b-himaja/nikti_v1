use serde::{Deserialize, Serialize};

use super::common::{DatasetId, ProjectId, Timestamp};
use super::project_operation_log::ProjectOperationLog;
use super::project_recipe_snapshot::ProjectRecipeSnapshot;

/// A Project is the authoring/execution context for Datasets and Recipes
/// (INV-003/INV-009). Not an evidence object itself, but it owns the
/// Project Operation Log, which is (see ProjectOperationLog).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Project {
    id: ProjectId,
    name: String,
    created_at: Timestamp,
    dataset_ids: Vec<DatasetId>,
    operation_log: ProjectOperationLog,
    /// ADR 0011 / RECIPE_SYSTEM_DESIGN_SPEC.md §1.6/§2.3: stored
    /// directly on Project, the same pattern Project already uses for
    /// `operation_log` — not a new top-level repository, since a
    /// Snapshot's whole reason to exist is "this Project's proof,"
    /// identical in spirit to the Operation Log it already owns inline.
    /// INV-004 Category A: every entry here is immutable after
    /// `add_snapshot` appends it — no update/remove method exists.
    snapshots: Vec<ProjectRecipeSnapshot>,
}

impl Project {
    pub fn new(id: ProjectId, name: String, created_at: Timestamp) -> Self {
        Self {
            id,
            name,
            created_at,
            dataset_ids: Vec::new(),
            operation_log: ProjectOperationLog::new(),
            snapshots: Vec::new(),
        }
    }

    pub fn snapshots(&self) -> &[ProjectRecipeSnapshot] {
        &self.snapshots
    }

    pub fn snapshot(&self, id: uuid::Uuid) -> Option<&ProjectRecipeSnapshot> {
        self.snapshots.iter().find(|s| s.id() == id)
    }

    /// The only write path — appends a new, already-immutable Snapshot.
    /// No update/remove method exists (INV-004 Category A: once
    /// promoted, a Snapshot's own fields never change again, and this
    /// method cannot be used to replace or delete one already present).
    pub fn add_snapshot(&mut self, snapshot: ProjectRecipeSnapshot) {
        self.snapshots.push(snapshot);
    }

    pub fn id(&self) -> ProjectId {
        self.id
    }

    pub fn name(&self) -> &str {
        &self.name
    }

    pub fn created_at(&self) -> Timestamp {
        self.created_at
    }

    pub fn dataset_ids(&self) -> &[DatasetId] {
        &self.dataset_ids
    }

    pub fn operation_log(&self) -> &ProjectOperationLog {
        &self.operation_log
    }

    pub fn operation_log_mut(&mut self) -> &mut ProjectOperationLog {
        &mut self.operation_log
    }

    pub fn add_dataset(&mut self, dataset_id: DatasetId) {
        self.dataset_ids.push(dataset_id);
    }

    pub fn remove_dataset(&mut self, dataset_id: DatasetId) {
        self.dataset_ids.retain(|id| *id != dataset_id);
    }
}
