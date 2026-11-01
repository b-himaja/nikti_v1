//! Stage 2B item 9: the Analysis Ruleset Manager's command layer. Same
//! server-side-enforcement discipline as item 4's
//! `validation_ruleset_manager_tests.rs` — ANALYSIS_DESIGN_SPEC.md
//! §3.14/§3.15 require that released versions cannot be edited and that
//! release requires passing definition validation, and both must hold
//! even if a future UI bug tried to bypass them. AP-001's mandatory,
//! auto-inserted, un-disableable presence (§3.9/Amendment 5) means every
//! "empty" procedure list actually ends up with one procedure, not zero
//! — every assertion below accounts for that rather than mirroring
//! Validation's rule_count literally.

#[cfg(test)]
mod tests {
    use serde_json::json;

    use crate::commands::{self, AnalysisProcedureInput, CommandError};
    use crate::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
    use crate::types::{AnalysisVersionState, DiagnosticSeverity};

    fn procedure(name: &str, params: serde_json::Value, target_columns: Vec<&str>) -> AnalysisProcedureInput {
        AnalysisProcedureInput {
            procedure_name: name.to_string(),
            parameters: params,
            enabled: true,
            target_columns: target_columns.into_iter().map(String::from).collect(),
            description: String::new(),
        }
    }

    #[tokio::test]
    async fn create_analysis_ruleset_produces_a_real_draft_ruleset_with_the_mandatory_ap001_already_present() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_analysis_ruleset(&repo, "My New Ruleset".to_string(), "a description".to_string(), vec!["demo".to_string()], 1_000, "author".to_string()).await.unwrap();

        assert_eq!(summary.name, "My New Ruleset");
        let listed = commands::list_analysis_rulesets(&repo).await.unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].ruleset_id, summary.ruleset_id);

        let versions = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap();
        assert_eq!(versions.len(), 1, "one Draft version, ready to edit");
        assert_eq!(versions[0].state, AnalysisVersionState::Draft);
        assert_eq!(versions[0].procedure_count, 1, "AP-001 is auto-inserted even into an otherwise-empty version");

        let procedures = commands::get_analysis_ruleset_version_procedures(&repo, summary.ruleset_id, versions[0].ruleset_version_id).await.unwrap();
        assert_eq!(procedures[0].procedure_type(), "AP-001");
        assert!(procedures[0].enabled(), "AP-001 can never be created disabled");
    }

    #[tokio::test]
    async fn save_draft_adds_a_real_procedure_from_the_catalogue_and_returns_fresh_diagnostics() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_analysis_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;

        let diagnostics = commands::save_analysis_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![procedure("Amount Properties", json!({"ColumnPropertyExplorer": {"columns": ["amount"]}}), vec!["amount"])], 2_000, "author".to_string()).await.unwrap();

        assert!(diagnostics.iter().all(|d| d.severity != DiagnosticSeverity::Error), "a real, valid procedure must save with zero blocking diagnostics");
        let versions = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap();
        assert_eq!(versions[0].procedure_count, 2, "the new procedure plus the auto-inserted AP-001");
    }

    #[tokio::test]
    async fn save_draft_rejects_an_unsupported_procedure_shape_with_a_specific_error_never_a_silent_no_op() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_analysis_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;

        let result = commands::save_analysis_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![procedure("bad", json!({"TotallyMadeUpProcedure": {}}), vec!["x"])], 2_000, "author".to_string()).await;

        assert!(matches!(result, Err(CommandError::InvalidProcedureParameters(_))));
        let versions = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap();
        assert_eq!(versions[0].procedure_count, 1, "the rejected save must not have partially applied — still just the original AP-001");
    }

    #[tokio::test]
    async fn validate_definition_surfaces_a_real_blocking_error_for_a_procedure_with_incomplete_parameters() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_analysis_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;

        commands::save_analysis_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![procedure("broken", json!({"GroupedSummary": {"group_by": [], "measure_column": "", "agg": "Mean"}}), vec![])], 2_000, "author".to_string()).await.unwrap();

        let diagnostics = commands::validate_analysis_ruleset_definition(&repo, summary.ruleset_id, version_id).await.unwrap();
        assert!(diagnostics.iter().any(|d| d.severity == DiagnosticSeverity::Error), "an empty group_by/measure_column is a real invalid_parameter error");
    }

    #[tokio::test]
    async fn release_blocks_when_definition_has_errors_and_succeeds_once_fixed() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_analysis_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;

        commands::save_analysis_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![procedure("broken", json!({"GroupedSummary": {"group_by": [], "measure_column": "", "agg": "Mean"}}), vec![])], 2_000, "author".to_string()).await.unwrap();
        let blocked = commands::release_analysis_ruleset_version(&repo, summary.ruleset_id, version_id, 3_000, "author".to_string()).await;
        assert!(blocked.is_err(), "errors.len() > 0 must block release — ANALYSIS_DESIGN_SPEC.md §3.14");

        commands::save_analysis_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![procedure("fixed", json!({"GroupedSummary": {"group_by": ["status"], "measure_column": "amount", "agg": "Mean"}}), vec![])], 4_000, "author".to_string()).await.unwrap();
        commands::release_analysis_ruleset_version(&repo, summary.ruleset_id, version_id, 5_000, "author".to_string()).await.unwrap();

        let versions = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap();
        assert_eq!(versions[0].state, AnalysisVersionState::Active);
    }

    #[tokio::test]
    async fn an_active_released_version_cannot_be_edited_in_place_server_side_enforced() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_analysis_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;
        commands::save_analysis_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![procedure("p1", json!({"ColumnPropertyExplorer": {"columns": ["amount"]}}), vec!["amount"])], 2_000, "author".to_string()).await.unwrap();
        commands::release_analysis_ruleset_version(&repo, summary.ruleset_id, version_id, 3_000, "author".to_string()).await.unwrap();

        let result = commands::save_analysis_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![procedure("sneaky edit", json!({"ColumnPropertyExplorer": {"columns": ["amount"]}}), vec!["amount"])], 4_000, "author".to_string()).await;

        assert!(matches!(result, Err(CommandError::AnalysisRuleset(_))), "editing an Active version in place must be refused server-side, not merely hidden by the UI");
    }

    #[tokio::test]
    async fn editing_a_released_version_creates_a_new_draft_copying_its_procedures_never_mutating_the_original() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_analysis_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let v1_id = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;
        commands::save_analysis_ruleset_draft(&repo, summary.ruleset_id, v1_id, vec![procedure("p1", json!({"ColumnPropertyExplorer": {"columns": ["amount"]}}), vec!["amount"])], 2_000, "author".to_string()).await.unwrap();
        commands::release_analysis_ruleset_version(&repo, summary.ruleset_id, v1_id, 3_000, "author".to_string()).await.unwrap();

        let v2_id = commands::create_new_draft_analysis_ruleset_version(&repo, summary.ruleset_id, v1_id, 4_000, "author".to_string()).await.unwrap();
        assert_ne!(v2_id, v1_id);

        let versions = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap();
        assert_eq!(versions.len(), 2, "the released version is preserved, never overwritten");
        let v1_after = versions.iter().find(|v| v.ruleset_version_id == v1_id).unwrap();
        assert_eq!(v1_after.state, AnalysisVersionState::Active, "v1 untouched by the new draft's creation");
        let v2_after = versions.iter().find(|v| v.ruleset_version_id == v2_id).unwrap();
        assert_eq!(v2_after.state, AnalysisVersionState::Draft);
        assert_eq!(v2_after.procedure_count, 2, "copied v1's procedure (plus AP-001) as the new draft's starting point");
    }

    #[tokio::test]
    async fn get_version_procedures_returns_the_real_current_procedures_for_the_procedure_editor() {
        let repo = InMemoryKnowledgeRepository::new();
        let summary = commands::create_analysis_ruleset(&repo, "R".to_string(), "".to_string(), vec![], 1_000, "author".to_string()).await.unwrap();
        let version_id = commands::list_analysis_ruleset_versions(&repo, summary.ruleset_id).await.unwrap()[0].ruleset_version_id;
        commands::save_analysis_ruleset_draft(&repo, summary.ruleset_id, version_id, vec![procedure("Amount Properties", json!({"ColumnPropertyExplorer": {"columns": ["amount"]}}), vec!["amount"])], 2_000, "author".to_string()).await.unwrap();

        let procedures = commands::get_analysis_ruleset_version_procedures(&repo, summary.ruleset_id, version_id).await.unwrap();

        assert_eq!(procedures.len(), 2);
        assert!(procedures.iter().any(|p| p.procedure_name() == "Amount Properties" && p.procedure_type() == "AP-003"));
    }

    #[tokio::test]
    async fn the_real_19_procedure_catalogue_is_listable_and_matches_the_frozen_count() {
        let catalogue = commands::list_analysis_procedure_catalogue().await;
        assert_eq!(catalogue.len(), 19, "ANALYSIS_DESIGN_SPEC.md §2.2: frozen at 19 procedures");
        assert!(catalogue.iter().any(|p| p.procedure_type == "AP-001"));
        assert!(catalogue.iter().any(|p| p.procedure_type == "AP-019"));
    }
}
