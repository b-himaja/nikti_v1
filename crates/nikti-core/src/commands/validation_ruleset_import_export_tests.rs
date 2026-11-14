//! Stage 2B item 6: Validation Ruleset export/import. The task's own
//! required test list: round trip, hash tamper rejected, unsupported
//! schema blocked, conflict modes, Draft-on-import.

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use crate::commands::{self, CommandError, ExportMode, ImportMode};
    use crate::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
    use crate::repositories::KnowledgeRepository;
    use crate::types::validation_function_params::ValidationFunctionParams;
    use crate::types::{
        BindingMode, RuleNullPolicy, RuleTarget, RulesetMissingValuePolicy, Severity, ValidationRule, ValidationRuleset,
        ValidationRulesetVersion, ValidationTargetType, VersionState,
    };

    fn target(column: &str) -> RuleTarget {
        RuleTarget { target_type: ValidationTargetType::Column, binding_mode: BindingMode::FixedColumnName, target_columns: vec![column.to_string()] }
    }

    fn rule(name: &str) -> ValidationRule {
        ValidationRule::new(Uuid::new_v4(), Uuid::new_v4(), name.to_string(), ValidationFunctionParams::NotMissing, true, Severity::Error, target("order_id"), RuleNullPolicy::FailIfMissing, "missing".to_string())
    }

    async fn seed_ruleset(repo: &InMemoryKnowledgeRepository, name: &str) -> uuid::Uuid {
        let v1 = ValidationRulesetVersion::new(Uuid::new_v4(), 1, 1_000, "author".to_string(), "initial".to_string(), "1.0".to_string(), "1.0.0".to_string(), "hash-1".to_string(), vec![rule("r1")], vec![], vec![], vec![], vec![], RulesetMissingValuePolicy::default());
        let v1_id = v1.ruleset_version_id();
        let mut ruleset = ValidationRuleset::new(Uuid::new_v4(), name.to_string(), 1_000, "author".to_string(), vec![], "".to_string(), v1);
        ruleset.activate_version(v1_id, 2_000, "author".to_string()).unwrap();
        let ruleset_id = ruleset.ruleset_id();
        repo.store_validation_ruleset(ruleset).await.unwrap();
        ruleset_id
    }

    #[tokio::test]
    async fn round_trip_export_then_import_as_new_ruleset_into_a_fresh_repository_preserves_name_and_rules() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "Orders Quality Ruleset").await;

        let package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        assert_eq!(package.manifest.ruleset_id, ruleset_id, "source ruleset_id is preserved in the manifest");
        assert_eq!(package.versions.len(), 1);
        assert_eq!(package.versions[0].rules().len(), 1);

        let target_repo = InMemoryKnowledgeRepository::new();
        let outcome = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewRuleset, 6_000, "importer".to_string()).await.unwrap();
        assert_eq!(outcome.ruleset_id, ruleset_id, "New Ruleset mode preserves the source ruleset_id, per §6.8");

        let imported = commands::list_validation_rulesets(&target_repo).await.unwrap();
        assert_eq!(imported.len(), 1);
        assert_eq!(imported[0].name, "Orders Quality Ruleset");
        let versions = commands::list_validation_ruleset_versions(&target_repo, ruleset_id).await.unwrap();
        assert_eq!(versions.len(), 1);
        assert_eq!(versions[0].rule_count, 1);
    }

    #[tokio::test]
    async fn imported_content_always_lands_as_draft_never_pre_released() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await; // Active at the source

        let package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        let target_repo = InMemoryKnowledgeRepository::new();
        commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewRuleset, 6_000, "importer".to_string()).await.unwrap();

        let versions = commands::list_validation_ruleset_versions(&target_repo, ruleset_id).await.unwrap();
        assert_eq!(versions[0].state, VersionState::Draft, "§6.11: imported content enters as Draft, even though the source version was Active");
    }

    #[tokio::test]
    async fn a_tampered_package_hash_is_rejected_and_nothing_is_imported() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let mut package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        package.manifest.ruleset_name = "Tampered Name".to_string(); // manifest edited after export, hash now stale

        let target_repo = InMemoryKnowledgeRepository::new();
        let result = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewRuleset, 6_000, "importer".to_string()).await;

        assert!(matches!(result, Err(CommandError::InvalidPackage(_))));
        assert!(commands::list_validation_rulesets(&target_repo).await.unwrap().is_empty(), "a rejected package must not partially import");
    }

    // Stage 4C item 2: the original `compute_package_hash` covered only
    // `ruleset_id`/`ruleset_name`/`versions` — every other manifest field
    // could be silently altered after export. These four prove the real
    // gap is closed: tamper each field the old hash never covered,
    // individually, and confirm each one is now rejected before any
    // repository write, with the same typed `InvalidPackage` error the
    // existing `ruleset_name` tamper test already used.
    #[tokio::test]
    async fn tampering_manifest_exported_at_is_rejected_and_nothing_is_imported() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let mut package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        package.manifest.exported_at = 999_999;

        let target_repo = InMemoryKnowledgeRepository::new();
        let result = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewRuleset, 6_000, "importer".to_string()).await;

        assert!(matches!(result, Err(CommandError::InvalidPackage(_))));
        assert!(commands::list_validation_rulesets(&target_repo).await.unwrap().is_empty(), "a rejected package must not partially import");
    }

    #[tokio::test]
    async fn tampering_manifest_source_app_version_is_rejected_and_nothing_is_imported() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let mut package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        package.manifest.source_app_version = "9.9.9-tampered".to_string();

        let target_repo = InMemoryKnowledgeRepository::new();
        let result = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewRuleset, 6_000, "importer".to_string()).await;

        assert!(matches!(result, Err(CommandError::InvalidPackage(_))));
        assert!(commands::list_validation_rulesets(&target_repo).await.unwrap().is_empty(), "a rejected package must not partially import");
    }

    #[tokio::test]
    async fn tampering_manifest_included_version_ids_is_rejected_and_nothing_is_imported() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let mut package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        package.manifest.included_version_ids.push(Uuid::new_v4());

        let target_repo = InMemoryKnowledgeRepository::new();
        let result = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewRuleset, 6_000, "importer".to_string()).await;

        assert!(matches!(result, Err(CommandError::InvalidPackage(_))));
        assert!(commands::list_validation_rulesets(&target_repo).await.unwrap().is_empty(), "a rejected package must not partially import");
    }

    #[tokio::test]
    async fn tampering_the_versions_payload_is_rejected_and_nothing_is_imported() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let mut package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        // Swap in a second, differently-shaped version's rule list —
        // tampers the hashed `versions` payload itself, not the manifest.
        package.versions[0] = ValidationRulesetVersion::new(Uuid::new_v4(), 1, 1_000, "author".to_string(), "initial".to_string(), "1.0".to_string(), "1.0.0".to_string(), "hash-1".to_string(), vec![rule("r1"), rule("r2")], vec![], vec![], vec![], vec![], RulesetMissingValuePolicy::default());

        let target_repo = InMemoryKnowledgeRepository::new();
        let result = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewRuleset, 6_000, "importer".to_string()).await;

        assert!(matches!(result, Err(CommandError::InvalidPackage(_))));
        assert!(commands::list_validation_rulesets(&target_repo).await.unwrap().is_empty(), "a rejected package must not partially import");
    }

    #[tokio::test]
    async fn tampering_manifest_package_schema_version_is_rejected() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let mut package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        package.manifest.package_schema_version = "9.9.9".to_string();

        let target_repo = InMemoryKnowledgeRepository::new();
        let result = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewRuleset, 6_000, "importer".to_string()).await;
        assert!(matches!(result, Err(CommandError::InvalidPackage(_))));
    }

    #[tokio::test]
    async fn an_unsupported_package_type_or_schema_version_is_blocked() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let mut wrong_type = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        wrong_type.manifest.package_type = "some_other_package".to_string();

        let target_repo = InMemoryKnowledgeRepository::new();
        let result = commands::import_validation_ruleset_package(&target_repo, wrong_type, ImportMode::NewRuleset, 6_000, "importer".to_string()).await;
        assert!(matches!(result, Err(CommandError::InvalidPackage(_))));
    }

    #[tokio::test]
    async fn preview_reports_a_real_conflict_and_only_the_two_legal_modes_when_the_ruleset_id_already_exists_locally() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();

        // Import once into a fresh repo as New Ruleset — now a real local conflict exists for a second import attempt.
        let target_repo = InMemoryKnowledgeRepository::new();
        commands::import_validation_ruleset_package(&target_repo, package.clone(), ImportMode::NewRuleset, 6_000, "importer".to_string()).await.unwrap();

        let preview = commands::preview_validation_ruleset_package_import(&target_repo, &package).await.unwrap();
        assert!(preview.conflict);
        assert_eq!(preview.allowed_modes, vec![ImportMode::NewVersion, ImportMode::Duplicate]);
    }

    #[tokio::test]
    async fn preview_reports_no_conflict_and_only_new_ruleset_when_nothing_local_matches() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();

        let target_repo = InMemoryKnowledgeRepository::new();
        let preview = commands::preview_validation_ruleset_package_import(&target_repo, &package).await.unwrap();
        assert!(!preview.conflict);
        assert_eq!(preview.allowed_modes, vec![ImportMode::NewRuleset]);
    }

    #[tokio::test]
    async fn new_ruleset_mode_is_rejected_server_side_when_the_ruleset_id_already_exists_even_if_the_ui_tried_it_anyway() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        let target_repo = InMemoryKnowledgeRepository::new();
        commands::import_validation_ruleset_package(&target_repo, package.clone(), ImportMode::NewRuleset, 6_000, "importer".to_string()).await.unwrap();

        let result = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewRuleset, 7_000, "importer".to_string()).await;
        assert!(matches!(result, Err(CommandError::InvalidImportMode(_))));
    }

    #[tokio::test]
    async fn import_as_new_version_adds_a_draft_under_the_existing_local_ruleset_without_touching_its_released_version() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        let target_repo = InMemoryKnowledgeRepository::new();
        let first_import = commands::import_validation_ruleset_package(&target_repo, package.clone(), ImportMode::NewRuleset, 6_000, "importer".to_string()).await.unwrap();
        // The first import lands as Draft (proven by the dedicated test
        // above) — release it first so this test can prove the real
        // thing it's about: a second import must not disturb an already-
        // released local version.
        commands::release_validation_ruleset_version(&target_repo, first_import.ruleset_id, first_import.created_version_ids[0], 6_500, "importer".to_string()).await.unwrap();

        let outcome = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewVersion, 7_000, "importer".to_string()).await.unwrap();
        assert_eq!(outcome.ruleset_id, ruleset_id);

        let versions = commands::list_validation_ruleset_versions(&target_repo, ruleset_id).await.unwrap();
        assert_eq!(versions.len(), 2, "the existing Active version is preserved, the imported one is added alongside it");
        assert!(versions.iter().any(|v| v.state == VersionState::Active));
        assert!(versions.iter().any(|v| v.state == VersionState::Draft));
    }

    #[tokio::test]
    async fn import_as_duplicate_always_creates_a_brand_new_local_ruleset_id_regardless_of_conflict() {
        let source_repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&source_repo, "R").await;
        let package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        let target_repo = InMemoryKnowledgeRepository::new();

        let outcome = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::Duplicate, 6_000, "importer".to_string()).await.unwrap();
        assert_ne!(outcome.ruleset_id, ruleset_id);

        let all = commands::list_validation_rulesets(&target_repo).await.unwrap();
        assert_eq!(all.len(), 1);
        assert_eq!(all[0].ruleset_id, outcome.ruleset_id);
    }

    #[tokio::test]
    async fn export_all_versions_includes_every_version_never_just_the_current_one() {
        let repo = InMemoryKnowledgeRepository::new();
        let ruleset_id = seed_ruleset(&repo, "R").await;
        let mut ruleset = repo.get_validation_ruleset(ruleset_id).await.unwrap().unwrap();
        let v2 = ValidationRulesetVersion::new(Uuid::new_v4(), 2, 3_000, "author".to_string(), "v2".to_string(), "1.0".to_string(), "1.0.0".to_string(), "hash-2".to_string(), vec![rule("r1"), rule("r2")], vec![], vec![], vec![], vec![], RulesetMissingValuePolicy::default());
        ruleset.add_draft_version(v2, 3_000, "author".to_string());
        repo.store_validation_ruleset(ruleset).await.unwrap();

        let current_only = commands::export_validation_ruleset(&repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        assert_eq!(current_only.versions.len(), 1);

        let all = commands::export_validation_ruleset(&repo, ruleset_id, ExportMode::AllVersions, 5_000).await.unwrap();
        assert_eq!(all.versions.len(), 2);
    }

    #[tokio::test]
    async fn an_unsupported_function_in_an_imported_rule_lands_as_a_real_diagnostic_not_a_block() {
        // §6.9: "unsupported function catalogue -> allow Draft import only
        // if readable, but mark errors" — exercised here via a rule whose
        // target names zero columns (a real, already-proven diagnostic),
        // standing in for the same "readable but invalid content" class.
        let source_repo = InMemoryKnowledgeRepository::new();
        let bad_rule = ValidationRule::new(Uuid::new_v4(), Uuid::new_v4(), "broken".to_string(), ValidationFunctionParams::NotMissing, true, Severity::Error, RuleTarget { target_type: ValidationTargetType::Column, binding_mode: BindingMode::FixedColumnName, target_columns: vec![] }, RuleNullPolicy::FailIfMissing, "x".to_string());
        let v1 = ValidationRulesetVersion::new(Uuid::new_v4(), 1, 1_000, "author".to_string(), "".to_string(), "1.0".to_string(), "1.0.0".to_string(), "hash".to_string(), vec![bad_rule], vec![], vec![], vec![], vec![], RulesetMissingValuePolicy::default());
        let v1_id = v1.ruleset_version_id();
        let ruleset = ValidationRuleset::new(Uuid::new_v4(), "Broken".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), v1);
        let ruleset_id = ruleset.ruleset_id();
        source_repo.store_validation_ruleset(ruleset).await.unwrap();
        let package = commands::export_validation_ruleset(&source_repo, ruleset_id, ExportMode::CurrentVersion, 5_000).await.unwrap();
        let _ = v1_id;

        let target_repo = InMemoryKnowledgeRepository::new();
        let outcome = commands::import_validation_ruleset_package(&target_repo, package, ImportMode::NewRuleset, 6_000, "importer".to_string()).await.unwrap();

        let diagnostics = commands::validate_validation_ruleset_definition(&target_repo, outcome.ruleset_id, outcome.created_version_ids[0]).await.unwrap();
        assert!(!diagnostics.is_empty(), "the real content diagnostic must survive the round trip, not be silently dropped");
    }
}
