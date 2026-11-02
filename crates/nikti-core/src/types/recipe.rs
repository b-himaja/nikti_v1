//! ADR 0011 / RECIPE_SYSTEM_DESIGN_SPEC.md §2.5-§2.8: the Reusable
//! Recipe object model — Knowledge Repository-owned, editable through
//! draft versions, versioned, created only via Duplicate from a
//! `ProjectRecipeSnapshot` (INV-006/INV-007, enforced one layer up in
//! `project_workspace::duplicate_project_recipe_snapshot` — this type
//! has no constructor that can originate a `RecipeVersion` any other
//! way: `source_project_recipe_snapshot_id` is a required field, not
//! optional or inferred).
//!
//! This replaces the old flat `Recipe { steps: Vec<TransformationOperation> }`
//! type entirely (ADR 0011's "migrate every use of the old flat Recipe"
//! instruction) — that type had no draft/active distinction, no
//! immutability after release, and no binding indirection, none of
//! which the frozen spec's two-object-class model can be built without.
//! Named `Recipe` here (not `ReusableRecipe`) to minimize call-site
//! churn across the crate; the "Reusable Recipe" name in the ADR/spec
//! refers to this exact type — the Project-owned proof object is the
//! separate `ProjectRecipeSnapshot` (project_recipe_snapshot.rs), so no
//! ambiguity results from keeping the shorter name.
//!
//! Built by copying the already-proven `ValidationRuleset`/
//! `AnalysisRuleset` draft/active/superseded/archived version-state
//! pattern, per the ADR's own stated discipline — `add_draft_version`/
//! `set_draft_steps` mirror `add_draft_version`/`set_draft_rules`,
//! `activate_version` supersedes the prior Active version exactly as
//! theirs does.

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::common::{ProjectId, RecipeId, Timestamp};
use super::transformation_operation::TransformationOperation;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RecipeState {
    Draft,
    Active,
    Archived,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RecipeVersionState {
    Draft,
    Active,
    Superseded,
    Archived,
}

/// §4.7 Amendment 6: a freshly-duplicated draft must never be hard-coded
/// as already-valid. `PendingValidation` is the only state a new draft
/// may start in; `validate_definition`/activation move it to `Valid`/
/// `Invalid` for real, never assumed.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum RecipeDefinitionStatus {
    PendingValidation,
    Valid,
    Invalid,
}

/// §4.9: a binding placeholder — never a resolved `DatasetId` at rest.
/// V1 minimal subset (ADR 0011): exactly one binding per Recipe,
/// `binding_name = "primary_dataset"`, `binding_role = "main_input"`,
/// always required — see `RecipeStep`'s own doc comment for why a
/// single binding is sufficient for every step a single-input
/// transformation chain can produce, and why a multi-input lineage
/// (`JoinDatasets`) is blocked at Duplicate rather than silently
/// mis-bound.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DatasetBinding {
    pub binding_name: String,
    pub binding_role: String,
    pub required: bool,
}

/// §2.7: the portable form of a step. `input_bindings`/`output_binding`
/// are binding *names*, never a `DatasetId` — the hard boundary the spec
/// repeats in every chapter (§2.7, §3.16 rule 12, §4.8, §4.13 rule 8).
///
/// V1 binding placement (a documented design decision, not a spec
/// violation — §2.7 marks `output_binding` itself "Conditional:
/// Required when operation creates output", not mandatory on every
/// step): execution (`project_workspace::apply_recipe_to_dataset`)
/// threads every step's content internally the same way
/// `run_transformation_steps` already does for a plain operation list —
/// no intermediate step ever re-resolves a Project Dataset. So only the
/// FIRST step in a Recipe Version carries a real `input_bindings`
/// (`["primary_dataset"]`, resolved once, at the start of the whole
/// chain); every other step's `input_bindings` is empty, because its
/// real input is the previous step's internal output, never a bindable
/// Project Dataset. Symmetrically, only the LAST step carries a real
/// `output_binding` (`Some("primary_output")`) — the one step whose
/// output is the chain's actual committed result.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RecipeStep {
    display_order: u32,
    enabled: bool,
    input_bindings: Vec<String>,
    output_binding: Option<String>,
    operation: TransformationOperation,
}

impl RecipeStep {
    pub fn new(display_order: u32, enabled: bool, input_bindings: Vec<String>, output_binding: Option<String>, operation: TransformationOperation) -> Self {
        Self { display_order, enabled, input_bindings, output_binding, operation }
    }

    pub fn display_order(&self) -> u32 {
        self.display_order
    }

    pub fn enabled(&self) -> bool {
        self.enabled
    }

    pub fn input_bindings(&self) -> &[String] {
        &self.input_bindings
    }

    pub fn output_binding(&self) -> Option<&str> {
        self.output_binding.as_deref()
    }

    pub fn operation(&self) -> &TransformationOperation {
        &self.operation
    }
}

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum RecipeError {
    #[error("recipe version {0} is not Draft — editing a released/superseded/archived version in place is forbidden; create a new version instead")]
    VersionNotEditable(Uuid),
    #[error("recipe version {0} not found on this recipe")]
    VersionNotFound(Uuid),
    #[error("only a Draft version may be activated (found {0:?})")]
    OnlyDraftVersionsCanActivate(RecipeVersionState),
    /// §5.11/ch.6 minimal V1 diagnostic (ADR 0011: only "has at least
    /// one enabled step" is implemented, not the full §5.12 ten-type
    /// diagnostic catalogue).
    #[error("recipe version {0} has no enabled steps and cannot be activated")]
    DefinitionInvalid(Uuid),
}

/// §2.6: belongs only to a Reusable Recipe — Project Recipe Snapshots do
/// not have versions (§2.6's own opening line).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecipeVersion {
    recipe_version_id: Uuid,
    /// Amendment 5's version numbering convention: `"0.1.0"` for the
    /// initial duplicate draft, `"1.0.0"` for the first released
    /// version — a `String`, never the integer counter
    /// Validation/Analysis use, because the spec fixes this exact
    /// textual convention.
    version_number: String,
    version_state: RecipeVersionState,
    created_at: Timestamp,
    created_by: String,
    change_summary: String,
    steps: Vec<RecipeStep>,
    dataset_bindings: Vec<DatasetBinding>,
    recipe_hash: String,
    definition_status: RecipeDefinitionStatus,
}

impl RecipeVersion {
    pub fn new(
        recipe_version_id: Uuid,
        version_number: String,
        created_at: Timestamp,
        created_by: String,
        change_summary: String,
        steps: Vec<RecipeStep>,
        dataset_bindings: Vec<DatasetBinding>,
        recipe_hash: String,
    ) -> Self {
        Self {
            recipe_version_id,
            version_number,
            // Every new version (draft or the initial one created by
            // Duplicate) is born Draft — activation is a separate,
            // explicit step (`Recipe::activate_version`).
            version_state: RecipeVersionState::Draft,
            created_at,
            created_by,
            change_summary,
            steps,
            dataset_bindings,
            recipe_hash,
            // §4.7 Amendment 6: never hard-coded valid.
            definition_status: RecipeDefinitionStatus::PendingValidation,
        }
    }

    pub fn recipe_version_id(&self) -> Uuid {
        self.recipe_version_id
    }

    pub fn version_number(&self) -> &str {
        &self.version_number
    }

    pub fn version_state(&self) -> RecipeVersionState {
        self.version_state
    }

    pub fn created_at(&self) -> Timestamp {
        self.created_at
    }

    pub fn created_by(&self) -> &str {
        &self.created_by
    }

    pub fn change_summary(&self) -> &str {
        &self.change_summary
    }

    pub fn steps(&self) -> &[RecipeStep] {
        &self.steps
    }

    pub fn dataset_bindings(&self) -> &[DatasetBinding] {
        &self.dataset_bindings
    }

    pub fn recipe_hash(&self) -> &str {
        &self.recipe_hash
    }

    pub fn definition_status(&self) -> RecipeDefinitionStatus {
        self.definition_status
    }

    /// ch.6 Recipe Definition Validation, V1 minimal subset per ADR
    /// 0011: only "has at least one enabled step" (not the full §5.12
    /// ten-diagnostic-type catalogue — a named, deferred gap, same
    /// discipline as Validation/Analysis's own definition-diagnostics
    /// scope note). Recomputed on demand, not only at construction —
    /// callable again after a draft's steps change.
    pub fn validate_definition(&mut self) {
        self.definition_status = if self.steps.iter().any(|s| s.enabled) { RecipeDefinitionStatus::Valid } else { RecipeDefinitionStatus::Invalid };
    }

    /// Draft-only write path — editing a released/superseded/archived
    /// version in place is exactly what §2.10/§2.6's rules forbid.
    /// Recomputes `definition_status` on every call, same discipline as
    /// `ValidationRulesetVersion::set_rules`.
    pub fn set_steps(&mut self, steps: Vec<RecipeStep>) -> Result<(), RecipeError> {
        if self.version_state != RecipeVersionState::Draft {
            return Err(RecipeError::VersionNotEditable(self.recipe_version_id));
        }
        self.steps = steps;
        self.validate_definition();
        Ok(())
    }
}

/// Amendment 4 (shared with Validation/Analysis's own precedent): the
/// top-level Knowledge Object. `recipe_id` is permanent — renaming
/// never changes it. `state` is tracked independently of any individual
/// version's `version_state`.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Recipe {
    recipe_id: RecipeId,
    recipe_name: String,
    state: RecipeState,
    /// §1.8/§2.9: permanent, never-mutated reference to the Project
    /// Recipe Snapshot this Recipe was created from — Duplicate is the
    /// only constructor, so this field is never optional/inferred.
    source_project_recipe_snapshot_id: Uuid,
    source_project_id: ProjectId,
    current_version_id: Uuid,
    created_at: Timestamp,
    created_by: String,
    last_modified_at: Timestamp,
    last_modified_by: String,
    description: String,
    tags: Vec<String>,
    versions: Vec<RecipeVersion>,
}

impl Recipe {
    /// INV-006/007/009: intended to be called only from
    /// `project_workspace::duplicate_project_recipe_snapshot` — not
    /// enforced by this type (Rust has no notion of "caller context"),
    /// but by the command layer that is the only place authorized to
    /// call it. There is no other constructor anywhere on this type.
    #[allow(clippy::too_many_arguments)]
    pub fn new(
        recipe_id: RecipeId,
        recipe_name: String,
        source_project_recipe_snapshot_id: Uuid,
        source_project_id: ProjectId,
        created_at: Timestamp,
        created_by: String,
        tags: Vec<String>,
        description: String,
        initial_version: RecipeVersion,
    ) -> Self {
        let current_version_id = initial_version.recipe_version_id();
        Self {
            recipe_id,
            recipe_name,
            state: RecipeState::Draft,
            source_project_recipe_snapshot_id,
            source_project_id,
            current_version_id,
            created_at,
            created_by: created_by.clone(),
            last_modified_at: created_at,
            last_modified_by: created_by,
            description,
            tags,
            versions: vec![initial_version],
        }
    }

    pub fn id(&self) -> RecipeId {
        self.recipe_id
    }

    pub fn name(&self) -> &str {
        &self.recipe_name
    }

    pub fn state(&self) -> RecipeState {
        self.state
    }

    pub fn source_project_recipe_snapshot_id(&self) -> Uuid {
        self.source_project_recipe_snapshot_id
    }

    pub fn source_project_id(&self) -> ProjectId {
        self.source_project_id
    }

    pub fn current_version_id(&self) -> Uuid {
        self.current_version_id
    }

    pub fn created_at(&self) -> Timestamp {
        self.created_at
    }

    pub fn created_by(&self) -> &str {
        &self.created_by
    }

    pub fn last_modified_at(&self) -> Timestamp {
        self.last_modified_at
    }

    pub fn last_modified_by(&self) -> &str {
        &self.last_modified_by
    }

    pub fn description(&self) -> &str {
        &self.description
    }

    pub fn tags(&self) -> &[String] {
        &self.tags
    }

    pub fn versions(&self) -> &[RecipeVersion] {
        &self.versions
    }

    pub fn version(&self, recipe_version_id: Uuid) -> Option<&RecipeVersion> {
        self.versions.iter().find(|v| v.recipe_version_id() == recipe_version_id)
    }

    /// The only way to acquire a new version: append a fresh Draft.
    /// Never mutates an existing version's steps — that is
    /// `RecipeVersion::set_steps`'s job, which already refuses anything
    /// but Draft.
    pub fn add_draft_version(&mut self, version: RecipeVersion, modified_at: Timestamp, modified_by: String) {
        self.versions.push(version);
        self.last_modified_at = modified_at;
        self.last_modified_by = modified_by;
    }

    /// ch.6 "Validate Definition" — recomputes and returns the named
    /// version's `definition_status` without changing its steps. The
    /// one path that moves a freshly-duplicated `PendingValidation`
    /// draft to `Valid`/`Invalid` for real (Amendment 6: never hard-coded).
    pub fn validate_version_definition(&mut self, recipe_version_id: Uuid) -> Result<RecipeDefinitionStatus, RecipeError> {
        let version = self.versions.iter_mut().find(|v| v.recipe_version_id() == recipe_version_id).ok_or(RecipeError::VersionNotFound(recipe_version_id))?;
        version.validate_definition();
        Ok(version.definition_status())
    }

    /// Routes to the matching version's own `set_steps` (which already
    /// refuses anything but Draft and recomputes `definition_status` on
    /// every call) — the only way `Recipe` exposes mutating a version's
    /// step list from outside this module.
    pub fn set_draft_steps(&mut self, recipe_version_id: Uuid, steps: Vec<RecipeStep>, modified_at: Timestamp, modified_by: String) -> Result<(), RecipeError> {
        let version = self.versions.iter_mut().find(|v| v.recipe_version_id() == recipe_version_id).ok_or(RecipeError::VersionNotFound(recipe_version_id))?;
        version.set_steps(steps)?;
        self.last_modified_at = modified_at;
        self.last_modified_by = modified_by;
        Ok(())
    }

    /// Promotes a Draft version to Active (§2.6/§10.2: "Executable
    /// version condition: recipe_version.version_state = active").
    /// Whatever version was previously Active becomes `Superseded` — a
    /// version-level transition only; `self.state` becomes/stays
    /// `Active` separately (Amendment 4).
    pub fn activate_version(&mut self, recipe_version_id: Uuid, at: Timestamp, by: String) -> Result<(), RecipeError> {
        let target = self.versions.iter().find(|v| v.recipe_version_id() == recipe_version_id).ok_or(RecipeError::VersionNotFound(recipe_version_id))?;
        if target.version_state != RecipeVersionState::Draft {
            return Err(RecipeError::OnlyDraftVersionsCanActivate(target.version_state));
        }
        // §4.7 Amendment 6 / ch.6 freeze: "release readiness is
        // determined only by Recipe Definition Validation" — a version
        // still `PendingValidation` (never explicitly checked) is
        // blocked exactly like one that failed validation; only a
        // version that has actually run `validate_definition()` and
        // come back `Valid` may activate.
        if target.definition_status != RecipeDefinitionStatus::Valid {
            return Err(RecipeError::DefinitionInvalid(recipe_version_id));
        }

        for v in self.versions.iter_mut() {
            if v.version_state == RecipeVersionState::Active {
                v.version_state = RecipeVersionState::Superseded;
            }
            if v.recipe_version_id == recipe_version_id {
                v.version_state = RecipeVersionState::Active;
                // Amendment 5's version-numbering convention, found
                // while preparing this task's own E2E script (re-
                // checking §2.6/§4.7 against what `duplicate_project_
                // recipe_snapshot` actually hard-codes): "the first
                // released (active) version is version_number = 1.0.0"
                // — the initial duplicate draft is only ever "0.1.0"
                // before its first release, so this rename applies
                // exactly once, here, never to a later draft's own
                // version_number (which this minimal subset never
                // creates in the first place — out of scope per the
                // ADR's own "Explicitly deferred" list).
                if v.version_number == "0.1.0" {
                    v.version_number = "1.0.0".to_string();
                }
            }
        }
        self.current_version_id = recipe_version_id;
        self.state = RecipeState::Active;
        self.last_modified_at = at;
        self.last_modified_by = by;
        Ok(())
    }

    pub fn archive(&mut self, at: Timestamp, by: String) {
        self.state = RecipeState::Archived;
        self.last_modified_at = at;
        self.last_modified_by = by;
    }
}
