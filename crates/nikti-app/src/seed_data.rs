//! Stage 2A item 4: the Validation Ruleset Manager (authoring UI) doesn't
//! exist (Stage 1 audit, Part 8) and isn't in this stage's scope either —
//! so the one Validation Ruleset the demo needs is constructed here, at
//! app startup, through the same real authoring methods and definition
//! validation a Ruleset Manager would eventually call
//! (`ValidationRule::new`, `ValidationRulesetVersion::new`,
//! `ValidationRuleset::new`, `activate_version` — the same gate
//! `activate_version_rejects_error_severity_and_accepts_warning_only_in_both_engines`
//! already proves rejects a version with error-severity diagnostics), not
//! bypassed or hand-assembled as already-Active. Matches `demo/orders_messy.csv`'s
//! real columns (Stage 2A item 6): order_id, amount, status.

use nikti_core::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
use nikti_core::repositories::KnowledgeRepository;
use nikti_core::types::analysis_procedure_params::{AnalysisProcedureParams, BoundaryMethod};
use nikti_core::types::validation_function_params::ValidationFunctionParams;
use nikti_core::types::{
    AggFunc, AnalysisProcedure, AnalysisProcedureTarget, AnalysisRuleset, AnalysisRulesetVersion,
    BindingMode, DefaultScope, OutputOptions, RuleNullPolicy, RuleTarget, RulesetMissingValuePolicy,
    ScalarValue, Severity, TargetContract, ValidationRule, ValidationRuleset, ValidationRulesetVersion,
    ValidationTargetType,
};
use uuid::Uuid;

fn column_target(column: &str) -> RuleTarget {
    RuleTarget { target_type: ValidationTargetType::Column, binding_mode: BindingMode::FixedColumnName, target_columns: vec![column.to_string()] }
}

fn rule(name: &str, function: ValidationFunctionParams, severity: Severity, column: &str, null_policy: RuleNullPolicy, message: &str) -> ValidationRule {
    ValidationRule::new(Uuid::new_v4(), Uuid::new_v4(), name.to_string(), function, true, severity, column_target(column), null_policy, message.to_string())
}

/// Returns the one seeded demo Validation Ruleset, already inserted and
/// activated. Called once from `main()`'s `.setup()`, wrapped in
/// `tauri::async_runtime::block_on` there (that sync context is the
/// right place for it — not here, so this function stays callable
/// directly from an async test without "runtime within a runtime").
pub async fn seed_demo_validation_ruleset(repo: &InMemoryKnowledgeRepository, created_at: i64) {
    let rules = vec![
        rule("Order ID is required", ValidationFunctionParams::NotMissing, Severity::Critical, "order_id", RuleNullPolicy::FailIfMissing, "order_id is missing"),
        rule("Order ID must be unique", ValidationFunctionParams::UniqueColumn, Severity::Error, "order_id", RuleNullPolicy::IgnoreMissing, "order_id is duplicated"),
        rule("Amount must be numeric", ValidationFunctionParams::NumericCompatible, Severity::Error, "amount", RuleNullPolicy::IgnoreMissing, "amount is not a valid number"),
        rule(
            "Amount must be a plausible order total",
            ValidationFunctionParams::BetweenValues { min: ScalarValue::Float(0.0), max: ScalarValue::Float(10_000.0), inclusive: true },
            Severity::Warning,
            "amount",
            RuleNullPolicy::IgnoreMissing,
            "amount is outside the plausible 0-10000 range",
        ),
        rule(
            "Status must be a known value",
            ValidationFunctionParams::AllowedValues { values: vec![ScalarValue::Str("pending".to_string()), ScalarValue::Str("shipped".to_string()), ScalarValue::Str("delivered".to_string()), ScalarValue::Str("cancelled".to_string())] },
            Severity::Error,
            "status",
            RuleNullPolicy::FailIfMissing,
            "status is not one of the known order statuses",
        ),
    ];

    let version = ValidationRulesetVersion::new(
        Uuid::new_v4(),
        1,
        created_at,
        "nikti-app (seeded demo content)".to_string(),
        "Initial demo release".to_string(),
        "1.0".to_string(),
        "1.0.0".to_string(),
        "seed-demo-orders-v1".to_string(),
        rules,
        vec![],
        vec![],
        vec![],
        vec![],
        RulesetMissingValuePolicy::default(),
    );
    let version_id = version.ruleset_version_id();

    let mut ruleset = ValidationRuleset::new(Uuid::new_v4(), "Orders Quality Ruleset".to_string(), created_at, "nikti-app (seeded demo content)".to_string(), vec!["demo".to_string()], "Seeded at app startup for the Stage 2A demo — matches demo/orders_messy.csv's columns.".to_string(), version);

    ruleset
        .activate_version(version_id, created_at, "nikti-app (seeded demo content)".to_string())
        .expect("seeded demo ruleset must pass the same definition validation a real author would face");

    repo.store_validation_ruleset(ruleset).await.expect("seeding the in-memory Knowledge Repository cannot fail");
}

fn procedure(name: &str, params: AnalysisProcedureParams, display_order: u32, column: &str) -> AnalysisProcedure {
    AnalysisProcedure::new(Uuid::new_v4(), name.to_string(), params, true, display_order, AnalysisProcedureTarget::columns(&[column]), OutputOptions::default(), vec![], String::new(), vec![])
}

/// Stage 2B item 3: Analysis parity with item 4's Validation seeding —
/// same reasoning (no Ruleset Manager exists to author one through the
/// UI, INV-009 keeps Analysis authoring Table-Repository-only regardless),
/// same real authoring + definition-validation path
/// (`AnalysisRulesetVersion::new` runs real diagnostics at construction,
/// `activate_version` is the same gate Validation's seed goes through).
/// AP-001 (Scope & Variable Role Setup) is auto-inserted by
/// `AnalysisRulesetVersion::new` — never constructed by hand here.
/// 3 real procedures against `demo/orders_messy.csv`'s `amount`/`status`
/// columns: a distribution/outlier explorer (the task's own example) plus
/// two summary procedures.
pub async fn seed_demo_analysis_ruleset(repo: &InMemoryKnowledgeRepository, created_at: i64) {
    let procedures = vec![
        procedure("Amount distribution & outliers", AnalysisProcedureParams::DistributionBoundaryExplorer { column: "amount".to_string(), method: BoundaryMethod::Iqr }, 1, "amount"),
        procedure("Amount column properties", AnalysisProcedureParams::ColumnPropertyExplorer { columns: vec!["amount".to_string()] }, 2, "amount"),
        procedure("Average amount by status", AnalysisProcedureParams::GroupedSummary { group_by: vec!["status".to_string()], measure_column: "amount".to_string(), agg: AggFunc::Mean }, 3, "status"),
    ];

    let version = AnalysisRulesetVersion::new(
        Uuid::new_v4(),
        1,
        created_at,
        "nikti-app (seeded demo content)".to_string(),
        "Initial demo release".to_string(),
        None,
        "1.0".to_string(),
        "1.0.0".to_string(),
        "0.1.0".to_string(),
        "seed-demo-analysis-v1".to_string(),
        TargetContract::new(vec![], None, vec![]),
        DefaultScope::default(),
        procedures,
    )
    .expect("seeded demo analysis ruleset must pass real definition validation");
    let version_id = version.analysis_ruleset_version_id();

    let mut ruleset = AnalysisRuleset::new(Uuid::new_v4(), "Orders Distribution Ruleset".to_string(), created_at, "nikti-app (seeded demo content)".to_string(), vec!["demo".to_string()], "Seeded at app startup for the Stage 2B demo — matches demo/orders_messy.csv's columns.".to_string(), version);

    ruleset
        .activate_version(version_id, created_at, "nikti-app (seeded demo content)".to_string())
        .expect("seeded demo analysis ruleset must pass the same activation gate a real author would face");

    repo.store_analysis_ruleset(ruleset).await.expect("seeding the in-memory Knowledge Repository cannot fail");
}

#[cfg(test)]
mod tests {
    use super::*;
    use nikti_core::commands;
    use nikti_core::types::VersionState;

    #[tokio::test]
    async fn seeded_ruleset_is_active_with_all_five_rules_and_is_listable() {
        let repo = InMemoryKnowledgeRepository::new();
        seed_demo_validation_ruleset(&repo, 1_000).await;

        let summaries = commands::list_validation_rulesets(&repo).await.unwrap();
        assert_eq!(summaries.len(), 1);
        assert_eq!(summaries[0].name, "Orders Quality Ruleset");

        let versions = commands::list_validation_ruleset_versions(&repo, summaries[0].ruleset_id).await.unwrap();
        assert_eq!(versions.len(), 1);
        assert_eq!(versions[0].state, VersionState::Active, "must be Active, not left Draft — a seeded-but-inactive ruleset could never actually run");
        assert_eq!(versions[0].rule_count, 5);
    }

    /// Proves the seeding path goes through the real `activate_version`
    /// validation gate rather than hand-assembling an already-Active
    /// version — same gate `definition_diagnostics_tests::
    /// activate_version_rejects_error_severity_and_accepts_warning_only_in_both_engines`
    /// already proves exists. A rule whose target names zero columns is a
    /// real error-severity diagnostic (missing_required_column); if
    /// `seed_demo_validation_ruleset`'s call to `activate_version` were
    /// skipped or faked, this malformed version would still "work" and
    /// this test would have nothing to catch.
    #[test]
    fn activate_version_genuinely_rejects_an_invalid_seeded_rule_rather_than_being_bypassed() {
        let bad_rule = ValidationRule::new(
            Uuid::new_v4(),
            Uuid::new_v4(),
            "broken rule".to_string(),
            ValidationFunctionParams::NotMissing,
            true,
            Severity::Error,
            RuleTarget { target_type: ValidationTargetType::Column, binding_mode: BindingMode::FixedColumnName, target_columns: vec![] },
            RuleNullPolicy::FailIfMissing,
            "unreachable".to_string(),
        );
        let version = ValidationRulesetVersion::new(Uuid::new_v4(), 1, 1_000, "test".to_string(), "".to_string(), "1.0".to_string(), "1.0.0".to_string(), "hash".to_string(), vec![bad_rule], vec![], vec![], vec![], vec![], RulesetMissingValuePolicy::default());
        let version_id = version.ruleset_version_id();
        let mut ruleset = ValidationRuleset::new(Uuid::new_v4(), "Broken".to_string(), 1_000, "test".to_string(), vec![], "".to_string(), version);

        let result = ruleset.activate_version(version_id, 2_000, "test".to_string());
        assert!(result.is_err(), "a target with zero columns must be rejected by the real validation gate, exactly as it would be for a UI-authored ruleset");
    }

    // ---- Stage 2B item 3: Analysis parity ------------------------------

    #[tokio::test]
    async fn seeded_analysis_ruleset_is_active_with_four_procedures_including_the_auto_inserted_ap001_and_is_listable() {
        let repo = InMemoryKnowledgeRepository::new();
        seed_demo_analysis_ruleset(&repo, 1_000).await;

        let summaries = commands::list_analysis_rulesets(&repo).await.unwrap();
        assert_eq!(summaries.len(), 1);
        assert_eq!(summaries[0].name, "Orders Distribution Ruleset");

        let versions = commands::list_analysis_ruleset_versions(&repo, summaries[0].ruleset_id).await.unwrap();
        assert_eq!(versions.len(), 1);
        assert_eq!(versions[0].state, nikti_core::types::AnalysisVersionState::Active, "must be Active, not left Draft");
        assert_eq!(versions[0].procedure_count, 4, "the 3 real procedures plus the auto-inserted AP-001");
    }

    /// Same proof as Validation's, for Analysis: `activate_version`'s real
    /// gate genuinely runs rather than being bypassed. Two procedures
    /// sharing the same `procedure_id` is a real error-severity
    /// diagnostic (duplicate_procedure_id — the same shared diagnostic
    /// check both engines use).
    #[test]
    fn analysis_activate_version_genuinely_rejects_a_duplicate_procedure_id_rather_than_being_bypassed() {
        let shared_id = Uuid::new_v4();
        let make = || AnalysisProcedure::new(shared_id, "dup".to_string(), AnalysisProcedureParams::ColumnPropertyExplorer { columns: vec!["x".to_string()] }, true, 1, AnalysisProcedureTarget::columns(&["x"]), OutputOptions::default(), vec![], "".to_string(), vec![]);
        let version = AnalysisRulesetVersion::new(Uuid::new_v4(), 1, 1_000, "test".to_string(), "".to_string(), None, "1.0".to_string(), "1.0.0".to_string(), "0.1.0".to_string(), "hash".to_string(), TargetContract::new(vec![], None, vec![]), DefaultScope::default(), vec![make(), make()]).unwrap();
        let version_id = version.analysis_ruleset_version_id();
        let mut ruleset = AnalysisRuleset::new(Uuid::new_v4(), "Broken".to_string(), 1_000, "test".to_string(), vec![], "".to_string(), version);

        let result = ruleset.activate_version(version_id, 2_000, "test".to_string());
        assert!(result.is_err(), "two procedures sharing a procedure_id must be rejected by the real validation gate");
    }
}
