//! Stage 2B item 4: the Validation Ruleset Manager's command layer.
//! Server-side enforcement is the point of these tests, not just "the
//! happy path works" — VALIDATION_DESIGN_SPEC.md §1.18/§2.16 require
//! that released versions cannot be edited and that release requires
//! passing definition validation, and both must hold even if a future UI
//! bug tried to bypass them.

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::commands::{self, CommandError, ValidationRuleInput};
    use crate::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
    use crate::types::{DiagnosticSeverity, RuleNullPolicy, Severity, VersionState};

    fn rule(name: &str, function: serde_json::Value, target_columns: Vec<&str>) -> ValidationRuleInput {
        ValidationRuleInput {
            rule_name: name.to_string(),
            parameters: function,
            enabled: true,
            severity: Severity::Error,
            target_columns: target_columns.into_iter().map(String::from).collect(),
            null_policy: RuleNullPolicy::FailIfMissing,
            failure_message: format!("{name} failed"),
        }
    }

    #[tokio::test]
    async fn create_validation_ruleset_produces_a_real_draft_ruleset_immediately_listable() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_validation_ruleset(&repo, "My New Ruleset".to_string(), "a description".to_string(), vec!["demo".to_string()], 1_000, "author".to_string()).await.unwrap();

        assert_eq!(summary.name, "My New Ruleset");
        let listed = commands::list_validation_rulesets(&repo).await.unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].ruleset_id, summary.ruleset_id);

        let versions = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap();
        assert_eq!(versions.len(), 1, "one empty-rules Draft version, ready to edit");
        assert_eq!(versions[0].state, VersionState::Draft);
        assert_eq!(versions[0].rule_count, 0);
    }

    #[tokio::test]
    async fn save_draft_adds_a_real_rule_from_the_catalogue_and_returns_fresh_diagnostics() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_validation_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;

        let diagnostics = commands::save_validation_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![rule("Order ID required", json!("NotMissing"), vec!["order_id"])], 2_000, "author".to_string()).await.unwrap();

        assert!(diagnostics.iter().all(|d| d.severity != DiagnosticSeverity::Error), "a real, valid rule must save with zero blocking diagnostics");
        let versions = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap();
        assert_eq!(versions[0].rule_count, 1);
    }

    #[tokio::test]
    async fn save_draft_rejects_an_unsupported_function_id_with_a_specific_error_never_a_silent_no_op() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_validation_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;

        let result = commands::save_validation_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![rule("bad", json!({"TotallyMadeUpFunction": {}}), vec!["x"])], 2_000, "author".to_string()).await;

        assert!(matches!(result, Err(CommandError::InvalidRuleParameters(_))));
        let versions = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap();
        assert_eq!(versions[0].rule_count, 0, "the rejected save must not have partially applied");
    }

    #[tokio::test]
    async fn validate_definition_surfaces_a_real_blocking_error_for_a_rule_targeting_zero_columns() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_validation_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;

        commands::save_validation_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![rule("broken", json!("NotMissing"), vec![])], 2_000, "author".to_string()).await.unwrap();

        let diagnostics = commands::validate_validation_ruleset_definition(&repo, summary.ruleset_id, version_id).await.unwrap();
        assert!(diagnostics.iter().any(|d| d.severity == DiagnosticSeverity::Error), "a target naming zero columns is a real missing_required_column error");
    }

    #[tokio::test]
    async fn release_blocks_when_definition_has_errors_and_succeeds_once_fixed() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_validation_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;

        commands::save_validation_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![rule("broken", json!("NotMissing"), vec![])], 2_000, "author".to_string()).await.unwrap();
        let blocked = commands::release_validation_ruleset_version(&repo, summary.ruleset_id, version_id, 3_000, "author".to_string()).await;
        assert!(blocked.is_err(), "errors.len() > 0 must block release — VALIDATION_DESIGN_SPEC.md §2.15");

        commands::save_validation_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![rule("fixed", json!("NotMissing"), vec!["order_id"])], 4_000, "author".to_string()).await.unwrap();
        commands::release_validation_ruleset_version(&repo, summary.ruleset_id, version_id, 5_000, "author".to_string()).await.unwrap();

        let versions = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap();
        assert_eq!(versions[0].state, VersionState::Active);
    }

    #[tokio::test]
    async fn an_active_released_version_cannot_be_edited_in_place_server_side_enforced() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_validation_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;
        commands::save_validation_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![rule("r1", json!("NotMissing"), vec!["order_id"])], 2_000, "author".to_string()).await.unwrap();
        commands::release_validation_ruleset_version(&repo, summary.ruleset_id, version_id, 3_000, "author".to_string()).await.unwrap();

        let result = commands::save_validation_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![rule("sneaky edit", json!("NotMissing"), vec!["order_id"])], 4_000, "author".to_string()).await;

        assert!(matches!(result, Err(CommandError::ValidationRuleset(_))), "editing an Active version in place must be refused server-side, not merely hidden by the UI");
    }

    #[tokio::test]
    async fn editing_a_released_version_creates_a_new_draft_copying_its_rules_never_mutating_the_original() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_validation_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let v1_id = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;
        commands::save_validation_ruleset_draft(&repo, summary.ruleset_id, v1_id, vec![rule("r1", json!("NotMissing"), vec!["order_id"])], 2_000, "author".to_string()).await.unwrap();
        commands::release_validation_ruleset_version(&repo, summary.ruleset_id, v1_id, 3_000, "author".to_string()).await.unwrap();

        let v2_id = commands::create_new_draft_validation_ruleset_version(&repo, summary.ruleset_id, v1_id, 4_000, "author".to_string()).await.unwrap();
        assert_ne!(v2_id, v1_id);

        let versions = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap();
        assert_eq!(versions.len(), 2, "the released version is preserved, never overwritten");
        let v1_after = versions.iter().find(|v| v.ruleset_version_id == v1_id).unwrap();
        assert_eq!(v1_after.state, VersionState::Active, "v1 untouched by the new draft's creation");
        let v2_after = versions.iter().find(|v| v.ruleset_version_id == v2_id).unwrap();
        assert_eq!(v2_after.state, VersionState::Draft);
        assert_eq!(v2_after.rule_count, 1, "copied v1's one rule as the new draft's starting point");
    }

    #[tokio::test]
    async fn get_version_rules_returns_the_real_current_rules_for_the_rule_editor() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_validation_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_validation_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;
        commands::save_validation_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![rule("Order ID required", json!("NotMissing"), vec!["order_id"])], 2_000, "author".to_string()).await.unwrap();

        let rules = commands::get_validation_ruleset_version_rules(&repo, summary.ruleset_id, version_id).await.unwrap();

        assert_eq!(rules.len(), 1);
        assert_eq!(rules[0].rule_name(), "Order ID required");
        assert_eq!(rules[0].function_id(), "not_missing");
    }

    #[tokio::test]
    async fn the_real_30_function_catalogue_is_listable_and_matches_the_frozen_count() {
        let catalogue = commands::list_validation_function_catalogue().await;
        assert_eq!(catalogue.len(), 30, "VALIDATION_DESIGN_SPEC.md §3.2: frozen at 30 functions");
        assert!(catalogue.iter().any(|f| f.function_id == "not_missing"));
        assert!(catalogue.iter().any(|f| f.function_id == "between_values"));
    }
}
