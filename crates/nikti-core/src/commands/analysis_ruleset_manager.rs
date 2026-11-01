//! Stage 2B item 9: the Analysis Ruleset Manager — mirrors item 4's
//! Validation Ruleset Manager exactly, per ANALYSIS_DESIGN_SPEC.md §3.19's
//! own "Developer Reuse Note": "Reuse the Validation Ruleset Manager
//! shell... and change only the edited child object: Validation Ruleset
//! -> Validation Rules; Analysis Ruleset -> Analysis Procedures." Same
//! two deliberate simplifications as item 4, same reasoning:
//! - **Whole-list procedure replace, not granular per-procedure
//!   endpoints.** `save_analysis_ruleset_draft` takes the Manager's full
//!   intended procedure list for a Draft version and routes it through
//!   the real `AnalysisRuleset::set_draft_procedures` (itself routing to
//!   `AnalysisRulesetVersion::set_procedures` — Draft-only, AP-001
//!   normalization and diagnostics recomputed on every call).
//! - **Parameters are the real `AnalysisProcedureParams` JSON shape
//!   directly**, not a bespoke per-procedure-type dynamic form — every
//!   one of the 19 real procedure types is fully authorable (the JSON a
//!   procedure's `parameters` field takes IS `AnalysisProcedureParams`'s
//!   own real serde shape), just via a JSON field. An unsupported/
//!   malformed shape fails deserialization with a real, specific error.
//!
//! INV-009/Amendment (CLAUDE.md): unlike Validation, Analysis Ruleset
//! authoring is NOT widened beyond the Table Repository context —
//! ANALYSIS_DESIGN_SPEC.md §3.3/§3.4 keeps Project/Dataset context as a
//! place to *run* Analysis only. This module itself has no notion of
//! "context" (that's a command-layer/UI concern), but the UI entry point
//! wired for it in this task is the Table Repository Workspace, never
//! Project/Dataset — a deliberate difference from item 4, not an
//! oversight.

use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::repositories::KnowledgeRepository;
use crate::types::common::{AnalysisRulesetId, Timestamp};
use crate::types::analysis_procedure_params::AnalysisProcedureParams;
use crate::types::{
    AnalysisProcedure, AnalysisProcedureTarget, AnalysisRuleset, AnalysisRulesetVersion, DefaultScope, Diagnostic,
    OutputOptions, TargetContract,
};

use super::errors::CommandError;

/// Read-only catalogue summary for the IPC boundary — the real, frozen
/// 19-procedure catalogue (ANALYSIS_DESIGN_SPEC.md §2.3), names taken
/// verbatim from that table. There is no runtime `FUNCTION_CATALOGUE`-
/// style array on the Analysis side the way Validation has one, so this
/// list is built directly from the spec table and cross-checked against
/// `AnalysisProcedureParams::procedure_type`'s own match arms (every
/// `AP-xxx` string here appears there too).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnalysisProcedureCatalogueEntrySummary {
    pub procedure_type: String,
    pub display_name: String,
}

const ANALYSIS_PROCEDURE_CATALOGUE: &[(&str, &str)] = &[
    ("AP-001", "Scope & Variable Role Setup"),
    ("AP-002", "Derived Measure Definition"),
    ("AP-003", "Column Property Explorer"),
    ("AP-004", "Grouped Summary"),
    ("AP-005", "Segment / Subset Comparison"),
    ("AP-006", "Cross-Tabulation"),
    ("AP-007", "Category-to-Numeric Comparison"),
    ("AP-008", "Numeric Relationship & Association"),
    ("AP-009", "Distribution & Boundary Explorer"),
    ("AP-010", "Missingness Structure Explorer"),
    ("AP-011", "Repetition / Duplicate Structure Explorer"),
    ("AP-012", "Pattern / Format Structure Explorer"),
    ("AP-013", "Date / Time & Trend Explorer"),
    ("AP-014", "Pareto / Concentration Explorer"),
    ("AP-015", "Text Measurement Explorer"),
    ("AP-016", "Target Lens"),
    ("AP-017", "Association Strength Ranking"),
    ("AP-018", "Dependency Candidate Explorer"),
    ("AP-019", "Feature & Row Attention Screen"),
];

pub async fn list_analysis_procedure_catalogue() -> Vec<AnalysisProcedureCatalogueEntrySummary> {
    ANALYSIS_PROCEDURE_CATALOGUE
        .iter()
        .map(|(procedure_type, display_name)| AnalysisProcedureCatalogueEntrySummary { procedure_type: procedure_type.to_string(), display_name: display_name.to_string() })
        .collect()
}

/// §3.6 "New Ruleset" — a fresh Draft ruleset with one Draft version.
/// `AnalysisRulesetVersion::new` always inserts AP-001 itself (B.7), so
/// the initial procedure list starts empty here, same as
/// `create_validation_ruleset` starts with an empty rule list.
pub async fn create_analysis_ruleset(
    knowledge_repo: &impl KnowledgeRepository,
    name: String,
    description: String,
    tags: Vec<String>,
    created_at: Timestamp,
    created_by: String,
) -> Result<super::AnalysisRulesetSummary, CommandError> {
    let ruleset_id = Uuid::new_v4();
    let version = AnalysisRulesetVersion::new(
        Uuid::new_v4(),
        1,
        created_at,
        created_by.clone(),
        "Initial draft".to_string(),
        None,
        "1.0".to_string(),
        "1.0.0".to_string(),
        "0.1.0".to_string(),
        format!("draft-{ruleset_id}"),
        TargetContract::new(vec![], None, vec![]),
        DefaultScope::default(),
        vec![],
    )?;
    let ruleset = AnalysisRuleset::new(ruleset_id, name.clone(), created_at, created_by, tags, description, version);
    let state = ruleset.state();
    knowledge_repo.store_analysis_ruleset(ruleset).await?;
    Ok(super::AnalysisRulesetSummary { ruleset_id, name, state })
}

/// The Manager's Procedure Editor fields (§3.10), minus the ones this
/// minimal implementation doesn't expose: group membership, roles,
/// shared parameters, dependency refs, tags. `parameters` is the real
/// `AnalysisProcedureParams` serde shape — see this module's doc comment.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnalysisProcedureInput {
    pub procedure_name: String,
    pub parameters: serde_json::Value,
    pub enabled: bool,
    pub target_columns: Vec<String>,
    pub description: String,
}

fn procedure_from_input(input: AnalysisProcedureInput, display_order: u32) -> Result<AnalysisProcedure, CommandError> {
    let params: AnalysisProcedureParams = serde_json::from_value(input.parameters).map_err(|e| CommandError::InvalidProcedureParameters(e.to_string()))?;
    let target = if input.target_columns.is_empty() {
        AnalysisProcedureTarget::table_scope()
    } else {
        let columns: Vec<&str> = input.target_columns.iter().map(String::as_str).collect();
        AnalysisProcedureTarget::columns(&columns)
    };
    Ok(AnalysisProcedure::new(Uuid::new_v4(), input.procedure_name, params, input.enabled, display_order, target, OutputOptions::default(), vec![], input.description, vec![]))
}

/// §3.6 "Save Draft" — allowed even if incomplete; returns the version's
/// freshly recomputed real definition diagnostics (same ones
/// `set_procedures` always recomputes).
pub async fn save_analysis_ruleset_draft(
    knowledge_repo: &impl KnowledgeRepository,
    ruleset_id: AnalysisRulesetId,
    ruleset_version_id: Uuid,
    procedures: Vec<AnalysisProcedureInput>,
    modified_at: Timestamp,
    modified_by: String,
) -> Result<Vec<Diagnostic>, CommandError> {
    let mut ruleset = knowledge_repo.get_analysis_ruleset(ruleset_id).await?.ok_or(CommandError::NotFound)?;
    let real_procedures: Vec<AnalysisProcedure> = procedures.into_iter().enumerate().map(|(i, p)| procedure_from_input(p, i as u32)).collect::<Result<_, _>>()?;
    ruleset.set_draft_procedures(ruleset_version_id, real_procedures, modified_at, modified_by)?;
    let diagnostics = ruleset.version(ruleset_version_id).ok_or(CommandError::NotFound)?.definition_diagnostics().to_vec();
    knowledge_repo.store_analysis_ruleset(ruleset).await?;
    Ok(diagnostics)
}

/// §3.15 "Validate Definition" — a pure read of the version's current,
/// already-computed diagnostics.
pub async fn validate_analysis_ruleset_definition(knowledge_repo: &impl KnowledgeRepository, ruleset_id: AnalysisRulesetId, ruleset_version_id: Uuid) -> Result<Vec<Diagnostic>, CommandError> {
    let ruleset = knowledge_repo.get_analysis_ruleset(ruleset_id).await?.ok_or(CommandError::NotFound)?;
    let version = ruleset.version(ruleset_version_id).ok_or(CommandError::NotFound)?;
    Ok(version.definition_diagnostics().to_vec())
}

/// The Procedure Navigator/Editor needs the version's actual current
/// procedures to display and edit. Returns `AnalysisProcedure` directly
/// — it already derives Serialize.
pub async fn get_analysis_ruleset_version_procedures(knowledge_repo: &impl KnowledgeRepository, ruleset_id: AnalysisRulesetId, ruleset_version_id: Uuid) -> Result<Vec<AnalysisProcedure>, CommandError> {
    let ruleset = knowledge_repo.get_analysis_ruleset(ruleset_id).await?.ok_or(CommandError::NotFound)?;
    let version = ruleset.version(ruleset_version_id).ok_or(CommandError::NotFound)?;
    Ok(version.procedures().to_vec())
}

/// §3.14 "Save New Version (release)" — wraps the real `activate_version`,
/// which already enforces "errors block release" and "only a Draft may
/// be activated."
pub async fn release_analysis_ruleset_version(knowledge_repo: &impl KnowledgeRepository, ruleset_id: AnalysisRulesetId, ruleset_version_id: Uuid, at: Timestamp, by: String) -> Result<(), CommandError> {
    let mut ruleset = knowledge_repo.get_analysis_ruleset(ruleset_id).await?.ok_or(CommandError::NotFound)?;
    ruleset.activate_version(ruleset_version_id, at, by)?;
    knowledge_repo.store_analysis_ruleset(ruleset).await?;
    Ok(())
}

/// §3.14's "editing a released version creates a new Draft" — copies the
/// named version's current procedures (and its target contract/default
/// scope) into a brand-new Draft version. Returns the new Draft's
/// `analysis_ruleset_version_id`.
pub async fn create_new_draft_analysis_ruleset_version(
    knowledge_repo: &impl KnowledgeRepository,
    ruleset_id: AnalysisRulesetId,
    based_on_version_id: Uuid,
    at: Timestamp,
    by: String,
) -> Result<Uuid, CommandError> {
    let mut ruleset = knowledge_repo.get_analysis_ruleset(ruleset_id).await?.ok_or(CommandError::NotFound)?;
    let based_on = ruleset.version(based_on_version_id).ok_or(CommandError::NotFound)?;
    let next_version_number = ruleset.versions().iter().map(|v| v.version_number()).max().unwrap_or(0) + 1;
    let new_version = AnalysisRulesetVersion::new(
        Uuid::new_v4(),
        next_version_number,
        at,
        by.clone(),
        format!("New draft based on version {}", based_on.version_number()),
        Some(based_on_version_id),
        based_on.ruleset_schema_version().to_string(),
        based_on.analysis_procedure_catalogue_version().to_string(),
        based_on.analysis_engine_min_version().to_string(),
        format!("draft-{ruleset_id}-v{next_version_number}"),
        based_on.target_contract().clone(),
        based_on.default_scope().clone(),
        based_on.procedures().to_vec(),
    )?;
    let new_version_id = new_version.analysis_ruleset_version_id();
    ruleset.add_draft_version(new_version, at, by);
    knowledge_repo.store_analysis_ruleset(ruleset).await?;
    Ok(new_version_id)
}
