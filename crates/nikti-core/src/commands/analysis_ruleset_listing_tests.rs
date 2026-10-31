//! Stage 2B item 3: `list_analysis_rulesets`/`list_analysis_ruleset_versions`
//! — Analysis parity with Stage 2A item 4's Validation listing commands.

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use crate::commands;
    use crate::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
    use crate::repositories::KnowledgeRepository;
    use crate::types::analysis_procedure_params::AnalysisProcedureParams;
    use crate::types::{
        AnalysisProcedure, AnalysisProcedureTarget, AnalysisRuleset, AnalysisRulesetState, AnalysisRulesetVersion,
        AnalysisVersionState, DefaultScope, OutputOptions, TargetContract,
    };

    fn procedure(name: &str) -> AnalysisProcedure {
        AnalysisProcedure::new(Uuid::new_v4(), name.to_string(), AnalysisProcedureParams::ColumnPropertyExplorer { columns: vec!["x".to_string()] }, true, 1, AnalysisProcedureTarget::columns(&["x"]), OutputOptions::default(), vec![], "".to_string(), vec![])
    }

    fn draft_version(procedures: Vec<AnalysisProcedure>) -> AnalysisRulesetVersion {
        AnalysisRulesetVersion::new(Uuid::new_v4(), 1, 1_000, "author".to_string(), "initial".to_string(), None, "1.0".to_string(), "1.0.0".to_string(), "0.1.0".to_string(), "hash-1".to_string(), TargetContract::new(vec![], None, vec![]), DefaultScope::default(), procedures).unwrap()
    }

    #[tokio::test]
    async fn list_analysis_rulesets_returns_a_flattened_summary_of_every_ruleset_regardless_of_state() {
        let repo = InMemoryKnowledgeRepository::new();
        let v1 = draft_version(vec![procedure("p1")]);
        let draft_ruleset = AnalysisRuleset::new(Uuid::new_v4(), "Draft Ruleset".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), v1);
        repo.store_analysis_ruleset(draft_ruleset.clone()).await.unwrap();

        let v2 = draft_version(vec![procedure("p1"), procedure("p2")]);
        let v2_id = v2.analysis_ruleset_version_id();
        let mut active_ruleset = AnalysisRuleset::new(Uuid::new_v4(), "Active Ruleset".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), v2);
        active_ruleset.activate_version(v2_id, 2_000, "author".to_string()).unwrap();
        repo.store_analysis_ruleset(active_ruleset.clone()).await.unwrap();

        let summaries = commands::list_analysis_rulesets(&repo).await.unwrap();
        assert_eq!(summaries.len(), 2);

        let draft_summary = summaries.iter().find(|s| s.ruleset_id == draft_ruleset.analysis_ruleset_id()).unwrap();
        assert_eq!(draft_summary.name, "Draft Ruleset");
        assert_eq!(draft_summary.state, AnalysisRulesetState::Draft);

        let active_summary = summaries.iter().find(|s| s.ruleset_id == active_ruleset.analysis_ruleset_id()).unwrap();
        assert_eq!(active_summary.name, "Active Ruleset");
        assert_eq!(active_summary.state, AnalysisRulesetState::Active);
    }

    #[tokio::test]
    async fn list_analysis_ruleset_versions_returns_version_number_state_and_real_procedure_count_including_the_auto_inserted_ap001() {
        let repo = InMemoryKnowledgeRepository::new();
        let v1 = draft_version(vec![procedure("p1")]);
        let v1_id = v1.analysis_ruleset_version_id();
        let mut ruleset = AnalysisRuleset::new(Uuid::new_v4(), "R".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), v1);
        ruleset.activate_version(v1_id, 2_000, "author".to_string()).unwrap();

        let v2 = draft_version(vec![procedure("p1"), procedure("p2"), procedure("p3")]);
        let v2_id = v2.analysis_ruleset_version_id();
        ruleset.add_draft_version(v2, 3_000, "author".to_string());
        ruleset.activate_version(v2_id, 4_000, "author".to_string()).unwrap();
        let ruleset_id = ruleset.analysis_ruleset_id();
        repo.store_analysis_ruleset(ruleset).await.unwrap();

        let versions = commands::list_analysis_ruleset_versions(&repo, ruleset_id).await.unwrap();
        assert_eq!(versions.len(), 2);

        let v1_summary = versions.iter().find(|v| v.ruleset_version_id == v1_id).unwrap();
        assert_eq!(v1_summary.state, AnalysisVersionState::Superseded);
        assert_eq!(v1_summary.procedure_count, 2, "the 1 explicit procedure plus AP-001, auto-inserted");

        let v2_summary = versions.iter().find(|v| v.ruleset_version_id == v2_id).unwrap();
        assert_eq!(v2_summary.state, AnalysisVersionState::Active);
        assert_eq!(v2_summary.procedure_count, 4, "3 explicit procedures plus AP-001");
    }

    #[tokio::test]
    async fn list_analysis_ruleset_versions_errors_not_found_for_an_unknown_ruleset_id() {
        let repo = InMemoryKnowledgeRepository::new();
        let result = commands::list_analysis_ruleset_versions(&repo, Uuid::new_v4()).await;
        assert!(matches!(result, Err(commands::CommandError::NotFound)));
    }
}
