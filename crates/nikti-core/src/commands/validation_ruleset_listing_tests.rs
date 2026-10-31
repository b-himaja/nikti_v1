//! Stage 2A item 4: `list_validation_rulesets`/`list_validation_ruleset_versions`
//! — the commands the Runtime Manager picker needs instead of blind UUID
//! text boxes (Stage 1 audit, Part 8).

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use crate::commands;
    use crate::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
    use crate::repositories::KnowledgeRepository;
    use crate::types::validation_function_params::ValidationFunctionParams;
    use crate::types::{
        BindingMode, RuleNullPolicy, RuleTarget, RulesetMissingValuePolicy, RulesetState, Severity, ValidationRule,
        ValidationRuleset, ValidationRulesetVersion, ValidationTargetType, VersionState,
    };

    fn target(column: &str) -> RuleTarget {
        RuleTarget { target_type: ValidationTargetType::Column, binding_mode: BindingMode::FixedColumnName, target_columns: vec![column.to_string()] }
    }

    fn rule(name: &str) -> ValidationRule {
        ValidationRule::new(Uuid::new_v4(), Uuid::new_v4(), name.to_string(), ValidationFunctionParams::NotMissing, true, Severity::Error, target("x"), RuleNullPolicy::FailIfMissing, "x is missing".to_string())
    }

    fn draft_version(rules: Vec<ValidationRule>) -> ValidationRulesetVersion {
        ValidationRulesetVersion::new(Uuid::new_v4(), 1, 1_000, "author".to_string(), "initial".to_string(), "1.0".to_string(), "1.0.0".to_string(), "hash-1".to_string(), rules, vec![], vec![], vec![], vec![], RulesetMissingValuePolicy::default())
    }

    #[tokio::test]
    async fn list_validation_rulesets_returns_a_flattened_summary_of_every_ruleset_regardless_of_state() {
        let repo = InMemoryKnowledgeRepository::new();
        let v1 = draft_version(vec![rule("r1")]);
        let draft_ruleset = ValidationRuleset::new(Uuid::new_v4(), "Draft Ruleset".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), v1);
        repo.store_validation_ruleset(draft_ruleset.clone()).await.unwrap();

        let v2 = draft_version(vec![rule("r1"), rule("r2")]);
        let v2_id = v2.ruleset_version_id();
        let mut active_ruleset = ValidationRuleset::new(Uuid::new_v4(), "Active Ruleset".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), v2);
        active_ruleset.activate_version(v2_id, 2_000, "author".to_string()).unwrap();
        repo.store_validation_ruleset(active_ruleset.clone()).await.unwrap();

        let summaries = commands::list_validation_rulesets(&repo).await.unwrap();
        assert_eq!(summaries.len(), 2);

        let draft_summary = summaries.iter().find(|s| s.ruleset_id == draft_ruleset.ruleset_id()).unwrap();
        assert_eq!(draft_summary.name, "Draft Ruleset");
        assert_eq!(draft_summary.state, RulesetState::Draft);

        let active_summary = summaries.iter().find(|s| s.ruleset_id == active_ruleset.ruleset_id()).unwrap();
        assert_eq!(active_summary.name, "Active Ruleset");
        assert_eq!(active_summary.state, RulesetState::Active);
    }

    #[tokio::test]
    async fn list_validation_ruleset_versions_returns_version_number_state_and_real_rule_count() {
        let repo = InMemoryKnowledgeRepository::new();
        let v1 = draft_version(vec![rule("r1")]);
        let v1_id = v1.ruleset_version_id();
        let mut ruleset = ValidationRuleset::new(Uuid::new_v4(), "R".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), v1);
        ruleset.activate_version(v1_id, 2_000, "author".to_string()).unwrap();

        let v2 = draft_version(vec![rule("r1"), rule("r2"), rule("r3")]);
        let v2_id = v2.ruleset_version_id();
        ruleset.add_draft_version(v2, 3_000, "author".to_string());
        ruleset.activate_version(v2_id, 4_000, "author".to_string()).unwrap();
        let ruleset_id = ruleset.ruleset_id();
        repo.store_validation_ruleset(ruleset).await.unwrap();

        let versions = commands::list_validation_ruleset_versions(&repo, ruleset_id).await.unwrap();
        assert_eq!(versions.len(), 2);

        let v1_summary = versions.iter().find(|v| v.ruleset_version_id == v1_id).unwrap();
        assert_eq!(v1_summary.version_number, 1);
        assert_eq!(v1_summary.state, VersionState::Superseded, "v1 was superseded when v2 activated");
        assert_eq!(v1_summary.rule_count, 1);

        let v2_summary = versions.iter().find(|v| v.ruleset_version_id == v2_id).unwrap();
        assert_eq!(v2_summary.version_number, 1, "draft_version always builds version_number=1 in this fixture — the real distinguishing field under test is rule_count/state, not sequencing");
        assert_eq!(v2_summary.state, VersionState::Active);
        assert_eq!(v2_summary.rule_count, 3);
    }

    #[tokio::test]
    async fn list_validation_ruleset_versions_errors_not_found_for_an_unknown_ruleset_id() {
        let repo = InMemoryKnowledgeRepository::new();
        let result = commands::list_validation_ruleset_versions(&repo, Uuid::new_v4()).await;
        assert!(matches!(result, Err(commands::CommandError::NotFound)));
    }
}
