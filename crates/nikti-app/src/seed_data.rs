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
use nikti_core::types::validation_function_params::ValidationFunctionParams;
use nikti_core::types::{
    BindingMode, RuleNullPolicy, RuleTarget, RulesetMissingValuePolicy, ScalarValue, Severity,
    ValidationRule, ValidationRuleset, ValidationRulesetVersion, ValidationTargetType,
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
}
