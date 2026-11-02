use thiserror::Error;
use uuid::Uuid;

use crate::commands::table_workspace::TableWorkspaceError;
use crate::engines::{ReportEngineError, TransformError};
use crate::repositories::RepositoryError;
use crate::types::common::ReportId;
use crate::types::report_registration::{RegistrationError, ReportState};
use crate::types::{AnalysisRulesetError, AnalysisVersionState, DatasetError, RecipeError, ValidationRulesetError, VersionState};

#[derive(Debug, Error)]
pub enum CommandError {
    #[error("not found")]
    NotFound,
    #[error(transparent)]
    Repository(#[from] RepositoryError),
    #[error(transparent)]
    Report(#[from] ReportEngineError),
    #[error(transparent)]
    Transform(#[from] TransformError),
    #[error(transparent)]
    Dataset(#[from] DatasetError),
    #[error(transparent)]
    TableWorkspace(#[from] TableWorkspaceError),
    #[error(transparent)]
    ReportRegistration(#[from] RegistrationError),
    /// INV-007: Recipe promotion accepts only a Project Operation Log
    /// reference; any other source type is rejected with this.
    #[error("recipe promotion source must be a Project Operation Log entry")]
    InvalidRecipeSource,
    /// Execution-time gate for Validation: `version_state` must be
    /// `Active` for a version to run — a bare `ruleset.version(id)`
    /// lookup alone does not imply this (see `definition_diagnostics`
    /// ADR 0008's acknowledged gap).
    #[error("validation ruleset version {version_id} cannot run: state is {state:?}, must be Active")]
    ValidationVersionNotActive { version_id: Uuid, state: VersionState },
    /// Execution-time gate for Validation: `definition_status` must be
    /// `Valid` even on an `Active` version, since `version_state ==
    /// Active` does not structurally guarantee it (no post-deserialize
    /// validation hook exists on this type).
    #[error("validation ruleset version {version_id} cannot run: definition status is Invalid")]
    ValidationVersionDefinitionInvalid { version_id: Uuid },
    /// Execution-time gate for Analysis: same reasoning as
    /// `ValidationVersionNotActive`.
    #[error("analysis ruleset version {version_id} cannot run: state is {state:?}, must be Active")]
    AnalysisVersionNotActive { version_id: Uuid, state: AnalysisVersionState },
    /// Execution-time gate for Analysis: same reasoning as
    /// `ValidationVersionDefinitionInvalid`.
    #[error("analysis ruleset version {version_id} cannot run: definition status is Invalid")]
    AnalysisVersionDefinitionInvalid { version_id: Uuid },
    /// REPORT_REPOSITORY_DESIGN_SPEC.md §4.14/Freeze Rule 22
    /// (SPEC_DIVERGENCES.md#RR-1, conformed by the Phase 1 task): "Open
    /// Report | `report_state = available` and `content_ref` loadable" —
    /// only an `Available` Report may be opened. `Registered` and
    /// `Unavailable` are both rejected with this, distinct from
    /// `NotFound` (the Report genuinely exists, it just isn't openable
    /// yet/anymore) and distinct from a missing-*source* condition
    /// (which per Freeze Rules 27-28 must never affect `report_state` or
    /// block opening the Report's own content at all).
    #[error("report {report_id} cannot be opened: state is {state:?}, must be Available")]
    ReportNotOpenable { report_id: ReportId, state: ReportState },
    /// REPORT_REPOSITORY_DESIGN_SPEC.md §7.4: `available -> archived` is
    /// the only allowed transition into `Archived` (Phase 2 item 3).
    #[error("report {report_id} cannot be archived: state is {state:?}, must be Available")]
    ReportNotArchivable { report_id: ReportId, state: ReportState },
    /// §7.4/§7.10: `archived -> available` requires both that product
    /// policy allow restore and that content be loadable — this variant
    /// covers the state/policy half; a content-load failure surfaces as
    /// `Repository(RepositoryError::NotFound)` via `restore_report`'s own
    /// content-store check instead, so the two failure reasons stay
    /// distinguishable rather than collapsed into one generic error.
    #[error("report {report_id} cannot be restored: state is {state:?} (must be Archived) or policy does not allow restore")]
    ReportNotRestorable { report_id: ReportId, state: ReportState },
    /// Phase 3 item 3: archive/restore are gated off entirely at this
    /// command layer until the REPORT_REPOSITORY_DESIGN_SPEC.md §7
    /// (Report Repository Governance) audit-event system exists. §7.8's
    /// Atomic/Durable Audit Rule (Amendment 12) requires the audit event
    /// and the state change to persist together, and states its own
    /// Hard rule in exactly these words: "do not apply archive, restore,
    /// mark unavailable or mark available without durable audit
    /// coverage" — durable audit coverage is a precondition of the
    /// transition itself, not an afterthought that could be added later
    /// without touching anything already shipped. The
    /// `ReportRepository::archive_report`/`restore_report` state-
    /// transition methods themselves are NOT removed — this error is
    /// returned before they are ever called, so the state change simply
    /// cannot happen through this command layer until the audit system
    /// is built (tracked prerequisite, not implemented in this task).
    #[error("report {report_id} cannot be archived/restored yet: REPORT_REPOSITORY_DESIGN_SPEC.md §7's governance audit-event system (the §7.8 atomic audit-plus-state-change rule) is not implemented — this is a tracked prerequisite, not a permanent restriction")]
    ReportGovernanceAuditNotImplemented { report_id: ReportId },
    /// Stage 2A item 2: replaces every `todo!()` previously reachable from
    /// a registered Tauri command (`commands_delegation_tests.rs`'s
    /// `none_of_the_nineteen_table_commands_contain_todo_any_more` and
    /// `sweep_wiring_tests.rs`'s `ALLOWED_TODO_COMMANDS` both already
    /// named these 8 as genuine, deliberate gaps — this is Rule 9's "not
    /// executed, with a reason" discipline applied to that same list at
    /// the command layer, not new discovery). `feature` is the
    /// human-readable action that was attempted; `reason` explains why it
    /// doesn't exist yet and, where one exists, cites the spec section
    /// the real implementation would need to satisfy. Never a panic — an
    /// unmet precondition is always a typed, reported outcome.
    #[error("{feature} is not available yet: {reason}")]
    NotImplemented { feature: String, reason: String },
    /// Stage 2B item 4: every `ValidationRuleset`-level error the
    /// Manager's own methods (`set_draft_rules`, `activate_version`) can
    /// raise — "editing a released version in place is forbidden",
    /// "version not found", "only Draft may be activated", "release
    /// blocked by definition-diagnostic errors". Surfaced as-is, never
    /// collapsed into a generic failure.
    #[error(transparent)]
    ValidationRuleset(#[from] ValidationRulesetError),
    /// Stage 2B item 4: a rule's submitted `parameters` JSON did not
    /// deserialize into a real `ValidationFunctionParams` — an
    /// unsupported `function_id`-equivalent shape or a genuinely
    /// malformed parameter value. A real, specific rejection, never a
    /// silent fallback to a different function or a no-op save.
    #[error("rule parameters are invalid: {0}")]
    InvalidRuleParameters(String),
    /// Stage 2B item 6: VALIDATION_DESIGN_SPEC.md §6.9/§6.14's blocking
    /// package-envelope checks — wrong package_type, unsupported
    /// package_schema_version, or a package_hash mismatch (a corrupt or
    /// tampered package). Distinct from ruleset-content issues
    /// (unsupported catalogue version, duplicate rule IDs), which are
    /// never blocking — those become real diagnostics on the imported
    /// Draft instead.
    #[error("invalid Validation Ruleset package: {0}")]
    InvalidPackage(String),
    /// Stage 2B item 6: §6.8's import-mode rule, enforced server-side —
    /// New Ruleset only when `ruleset_id` has no local conflict; New
    /// Version/Duplicate only when it does. The UI learns which modes
    /// are legal from `preview_validation_ruleset_package_import`, but
    /// this is checked again here rather than trusted blindly.
    #[error("invalid import mode: {0}")]
    InvalidImportMode(String),
    /// Stage 2B item 9: mirrors `ValidationRuleset` above, for every
    /// `AnalysisRuleset`-level error the Analysis Ruleset Manager's own
    /// methods (`set_draft_procedures`, `activate_version`) can raise —
    /// AP-001 cannot be disabled/duplicated, version not found/not
    /// editable, release blocked by definition-diagnostic errors.
    #[error(transparent)]
    AnalysisRuleset(#[from] AnalysisRulesetError),
    /// Stage 2B item 9: mirrors `InvalidRuleParameters` above — a
    /// procedure's submitted `parameters` JSON did not deserialize into a
    /// real `AnalysisProcedureParams` shape.
    #[error("procedure parameters are invalid: {0}")]
    InvalidProcedureParameters(String),
    /// ADR 0011 / Stage 4A: every `Recipe`-level error
    /// `activate_version`/`set_draft_steps`/`validate_version_definition`
    /// can raise — version not found/not editable, release blocked by a
    /// still-`PendingValidation`/`Invalid` definition.
    #[error(transparent)]
    Recipe(#[from] RecipeError),
}
