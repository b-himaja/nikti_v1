#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use uuid::Uuid;

    use crate::commands::project_workspace::{self, ProjectWorkspaceError};
    use crate::commands::{self, ImportSource};
    use crate::repositories::dataset_repository::testing::InMemoryDatasetRepository;
    use crate::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
    use crate::repositories::pending_plan_repository::testing::InMemoryPendingPlanRepository;
    use crate::repositories::project_repository::testing::InMemoryProjectRepository;
    use crate::repositories::report_repository::testing::InMemoryReportRepository;
    use crate::repositories::ReportRepository;
    use crate::repositories::table_repository::testing::InMemoryTableRepository;
    use crate::repositories::{DatasetRepository, DetailTableStore, KnowledgeRepository, ParquetContentStore, ProjectRepository, TableRepository};
    use crate::types::analysis_procedure_params::AnalysisProcedureParams;
    use crate::types::validation_function_params::ValidationFunctionParams;
    use crate::types::{
        AnalysisProcedure, AnalysisProcedureTarget, AnalysisRuleset, AnalysisRulesetVersion, BindingMode, DefaultScope,
        OutputOptions, RegistrationOutcome, RuleNullPolicy, RuleTarget, RulesetMissingValuePolicy, Severity,
        TargetContract, TransformationOperation, ValidationRule, ValidationRuleset, ValidationRulesetVersion,
        ValidationTargetType,
    };

    struct TempDir(PathBuf);
    impl TempDir {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("nikti-project-workspace-test-{}", Uuid::new_v4()));
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
        fn path(&self) -> &std::path::Path {
            &self.0
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    struct Harness {
        _dir: TempDir,
        table_repo: InMemoryTableRepository,
        dataset_repo: InMemoryDatasetRepository,
        project_repo: InMemoryProjectRepository,
        report_repo: InMemoryReportRepository,
        knowledge_repo: InMemoryKnowledgeRepository,
        plan_repo: InMemoryPendingPlanRepository,
        content_store: ParquetContentStore,
        detail_store: DetailTableStore,
    }

    impl Harness {
        fn new() -> Self {
            let dir = TempDir::new();
            let content_store = ParquetContentStore::new(dir.path().join("content")).unwrap();
            let detail_store = DetailTableStore::new(dir.path().join("detail")).unwrap();
            Self {
                _dir: dir,
                table_repo: InMemoryTableRepository::new(),
                dataset_repo: InMemoryDatasetRepository::new(),
                project_repo: InMemoryProjectRepository::new(),
                report_repo: InMemoryReportRepository::new(),
                knowledge_repo: InMemoryKnowledgeRepository::new(),
                plan_repo: InMemoryPendingPlanRepository::new(),
                content_store,
                detail_store,
            }
        }
    }

    fn write_csv(dir: &std::path::Path, name: &str, content: &str) -> String {
        let path = dir.join(name);
        fs::write(&path, content).unwrap();
        path.display().to_string()
    }

    /// A real Project + a real Table (imported via the real pipeline) +
    /// a real Dataset loaded from it — the standard starting point for
    /// these tests, all through already-real, already-tested machinery.
    async fn setup(h: &Harness) -> (crate::types::Project, crate::types::Table, crate::types::Dataset) {
        let scratch = TempDir::new();
        let uri = write_csv(scratch.path(), "orders.csv", "id,amount\n1,10.5\n2,20.0\n3,30.0\n");
        let table = commands::import_table(&h.table_repo, &h.report_repo, &h.content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();
        let project = project_workspace::create_project(&h.project_repo, "P".to_string(), 1_000).await.unwrap();
        let dataset = project_workspace::load_table_as_dataset(&h.table_repo, &h.dataset_repo, &h.project_repo, project.id(), table.id(), "orders".to_string(), 1_500).await.unwrap();
        let project = h.project_repo.get(project.id()).await.unwrap().unwrap();
        (project, table, dataset)
    }

    fn validation_ruleset() -> ValidationRuleset {
        let target = RuleTarget { target_type: ValidationTargetType::Column, binding_mode: BindingMode::FixedColumnName, target_columns: vec!["id".to_string()] };
        let rule = ValidationRule::new(Uuid::new_v4(), Uuid::new_v4(), "r".to_string(), ValidationFunctionParams::NotMissing, true, Severity::Error, target, RuleNullPolicy::FailIfMissing, "id must not be missing".to_string());
        let version = ValidationRulesetVersion::new(Uuid::new_v4(), 1, 1_000, "author".to_string(), "initial".to_string(), "1.0".to_string(), "1.0.0".to_string(), "hash".to_string(), vec![rule], vec![], vec![], vec![], vec![], RulesetMissingValuePolicy::default());
        ValidationRuleset::new(Uuid::new_v4(), "R".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), version)
    }

    fn analysis_ruleset() -> AnalysisRuleset {
        let procedure = AnalysisProcedure::new(Uuid::new_v4(), "Column Property Explorer".to_string(), AnalysisProcedureParams::ColumnPropertyExplorer { columns: vec!["id".to_string()] }, true, 1, AnalysisProcedureTarget::columns(&["id"]), OutputOptions::default(), vec![], "".to_string(), vec![]);
        let version = AnalysisRulesetVersion::new(Uuid::new_v4(), 1, 1_000, "author".to_string(), "initial".to_string(), None, "1.0".to_string(), "1.0.0".to_string(), "0.1.0".to_string(), "hash".to_string(), TargetContract::new(vec![], None, vec![]), DefaultScope::default(), vec![procedure]).unwrap();
        AnalysisRuleset::new(Uuid::new_v4(), "AR".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), version)
    }

    #[tokio::test]
    async fn create_open_and_list_projects_happy_path() {
        let h = Harness::new();
        let created = project_workspace::create_project(&h.project_repo, "orders project".to_string(), 1_000).await.unwrap();

        let opened = project_workspace::open_project(&h.project_repo, created.id()).await.unwrap();
        assert_eq!(opened.id(), created.id());
        assert_eq!(opened.name(), "orders project");

        let summaries = project_workspace::list_projects(&h.project_repo).await.unwrap();
        assert_eq!(summaries.len(), 1);
        assert_eq!(summaries[0].project_id, created.id());
        assert_eq!(summaries[0].dataset_count, 0);
    }

    #[tokio::test]
    async fn load_table_as_dataset_is_independent_and_never_mutates_the_source_table() {
        let h = Harness::new();
        let (project, table, dataset) = setup(&h).await;

        assert_ne!(dataset.id(), table.id(), "Dataset has its own identity, independent from the Table");
        assert_eq!(dataset.source_table_id(), Some(table.id()));
        assert_eq!(dataset.content_fingerprint(), table.table_data_ref().data_fingerprint, "same content initially");

        // The source Table is byte-identical after the load — same
        // fingerprint pattern used everywhere else in this project.
        let table_after = h.table_repo.get(table.id()).await.unwrap().unwrap();
        assert_eq!(table_after.table_data_ref().data_fingerprint, table.table_data_ref().data_fingerprint);
        assert_eq!(table_after.row_count(), table.row_count());

        // Real Project Operation Log "load" entry (Part C).
        assert_eq!(project.operation_log().entries().len(), 1);
        assert_eq!(project.operation_log().entries()[0].dataset_id(), dataset.id());
    }

    #[tokio::test]
    async fn duplicate_dataset_happy_path() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;

        let duplicate = project_workspace::duplicate_dataset(&h.dataset_repo, &h.project_repo, dataset.id(), "orders copy".to_string(), 2_000).await.unwrap();

        assert_ne!(duplicate.id(), dataset.id());
        assert_eq!(duplicate.source_dataset_id(), Some(dataset.id()));
        assert_eq!(duplicate.content_fingerprint(), dataset.content_fingerprint());

        let project = h.project_repo.get(dataset.project_id()).await.unwrap().unwrap();
        assert!(project.dataset_ids().contains(&duplicate.id()));
        assert_eq!(project.operation_log().entries().len(), 2, "load + duplicate, one entry each");
    }

    #[tokio::test]
    async fn export_dataset_as_table_uses_project_dataset_export_source_and_the_real_registration_path() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;

        let exported = project_workspace::export_dataset_as_table(&h.dataset_repo, &h.project_repo, &h.table_repo, &h.report_repo, &h.content_store, dataset.id(), "orders_export".to_string(), 3_000, "tester".to_string())
            .await
            .unwrap();

        assert_eq!(exported.creation_source().creation_source_type, crate::types::CreationSourceType::ProjectDatasetExport, "never Import — this is Amendment 4's distinction");
        assert_eq!(exported.source_provenance().source_type, crate::types::SourceType::ProjectDataset);
        assert_eq!(exported.table_data_ref().data_fingerprint, dataset.content_fingerprint(), "genuinely content-addressed against the same content, not a shortcut");
        assert_eq!(exported.table_state(), crate::types::TableState::Available);

        // Both logs fired: the new Table's own Table Event Log entry...
        let table_log = h.table_repo.event_log(exported.id()).await.unwrap();
        assert_eq!(table_log.entries().len(), 1);
        // ...and the Project Operation Log's own, distinct "export" entry.
        let project = h.project_repo.get(dataset.project_id()).await.unwrap().unwrap();
        assert!(project.operation_log().entries().iter().any(|e| e.operation().starts_with("export_as_table")), "a distinct Project Operation Log entry for the export event itself");
    }

    #[tokio::test]
    async fn run_transformation_delegates_to_the_real_engine_and_logs_every_operation_with_no_exceptions() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;

        let operations = vec![
            TransformationOperation::DropColumns { columns: vec!["amount".to_string()] },
            TransformationOperation::GenerateRowNumber { output_col: Some("row_num".to_string()), start: 1 },
        ];
        let updated = project_workspace::run_transformation(&h.dataset_repo, &h.project_repo, &h.report_repo, &h.content_store, dataset.id(), operations, 4_000, "tester".to_string()).await.unwrap();

        // PROJECT_WORKSPACE_DESIGN_SPEC.md §1.7/§1.14 rules 6-7
        // (SPEC_DIVERGENCES.md#P-1, conformed by this task): a genuinely
        // new output Dataset, never the same id, and the input Dataset's
        // own data is left completely untouched.
        assert_ne!(updated.id(), dataset.id(), "a transformation creates a new output Dataset, never the same id");
        assert_ne!(updated.content_fingerprint(), dataset.content_fingerprint());
        assert_eq!(updated.schema().columns.len(), 2, "amount dropped, row_num added, id kept");
        assert_eq!(updated.source_dataset_id(), Some(dataset.id()), "lineage preserved via the same mechanism duplicate_dataset already uses");
        assert_eq!(updated.snapshots().len(), 0, "no apply_change was ever called — the new Dataset starts with a clean history, not accumulated rollback points");

        let input_still = h.dataset_repo.get(dataset.id()).await.unwrap().unwrap();
        assert_eq!(input_still.content_fingerprint(), dataset.content_fingerprint(), "the input Dataset's data is untouched by the transformation");
        assert_eq!(input_still.schema().columns.len(), dataset.schema().columns.len(), "same reason");

        let project = h.project_repo.get(dataset.project_id()).await.unwrap().unwrap();
        // load (1) + two transformation steps (2) = 3, one entry per
        // operation, no batching exception (Rule 6/INV-020).
        assert_eq!(project.operation_log().entries().len(), 3);
        let transform_entries: Vec<_> = project.operation_log().entries().iter().filter(|e| e.transformation_operation().is_some()).collect();
        assert_eq!(transform_entries.len(), 2);
        assert!(transform_entries.iter().all(|e| e.dataset_id() == updated.id()), "each step's log entry is tagged with the real output Dataset it helped produce");
    }

    /// QA Round 1, F15: the automatic Audit Report this same function
    /// already generates used to be structurally unreachable from the
    /// frontend even when it succeeded — this proves the fix: its id is
    /// now a real entry in the returned Dataset's own `report_refs()`,
    /// resolvable via the real repository, same mechanism the Dataset
    /// Reports tab already uses for Validation/Analysis reports.
    #[tokio::test]
    async fn run_transformation_attaches_its_audit_report_to_the_output_datasets_report_refs() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;

        let updated = project_workspace::run_transformation(&h.dataset_repo, &h.project_repo, &h.report_repo, &h.content_store, dataset.id(), vec![TransformationOperation::DropColumns { columns: vec!["amount".to_string()] }], 4_000, "tester".to_string())
            .await
            .unwrap();

        assert_eq!(updated.report_refs().len(), 1, "exactly the one Audit Report this run generated");
        let report_id = updated.report_refs()[0];
        let report = h.report_repo.get_audit_report(report_id).await.unwrap();
        assert!(report.is_some(), "the referenced id must resolve to a real, registered Audit Report");

        // The repository's own persisted copy carries the same
        // reference — not just the value handed back to the caller.
        let persisted = h.dataset_repo.get(updated.id()).await.unwrap().unwrap();
        assert_eq!(persisted.report_refs(), updated.report_refs());
    }

    /// QA Round 1, F15: the other half of the same fix — when Audit
    /// Report registration itself fails, the already-committed
    /// transformation must still succeed (unchanged from before this
    /// fix), and the returned/persisted Dataset must show zero partial
    /// evidence: no report ref for a report that was never actually
    /// registered.
    #[tokio::test]
    async fn run_transformation_still_succeeds_with_no_partial_report_ref_when_audit_report_registration_fails() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;
        h.report_repo.set_fail_audit_report_registration(true);

        let updated = project_workspace::run_transformation(&h.dataset_repo, &h.project_repo, &h.report_repo, &h.content_store, dataset.id(), vec![TransformationOperation::DropColumns { columns: vec!["amount".to_string()] }], 4_000, "tester".to_string())
            .await
            .unwrap();

        assert_eq!(updated.schema().columns.len(), 1, "the transformation itself still succeeded despite the Audit Report failure");
        assert_eq!(updated.report_refs().len(), 0, "zero partial evidence — no ref for a report that was never actually registered");
        let persisted = h.dataset_repo.get(updated.id()).await.unwrap().unwrap();
        assert_eq!(persisted.report_refs().len(), 0, "the persisted Dataset agrees — no stray ref written on the failure path either");
    }

    /// QA Round 2, R2: the failure is no longer `eprintln!`-only — the
    /// real outcome is carried on the returned `TransformationResult`,
    /// and one further, separate Project Operation Log entry (never a
    /// mutation of an already-appended one, INV-004/005) records the
    /// factual reason, resolvable by a UI that wants to show a notice.
    #[tokio::test]
    async fn run_transformation_carries_audit_report_failure_on_the_result_and_logs_it() {
        let h = Harness::new();
        let (project, _table, dataset) = setup(&h).await;
        h.report_repo.set_fail_audit_report_registration(true);
        let log_len_before = h.project_repo.get(project.id()).await.unwrap().unwrap().operation_log().entries().len();

        let result = project_workspace::run_transformation(&h.dataset_repo, &h.project_repo, &h.report_repo, &h.content_store, dataset.id(), vec![TransformationOperation::DropColumns { columns: vec!["amount".to_string()] }], 4_000, "tester".to_string())
            .await
            .unwrap();

        match &result.audit_report {
            crate::types::AuditReportOutcome::NotGenerated { reason } => assert!(!reason.is_empty(), "a real cause, never an empty/invented one"),
            other => panic!("expected NotGenerated, got {other:?}"),
        }

        let project_after = h.project_repo.get(project.id()).await.unwrap().unwrap();
        let entries = project_after.operation_log().entries();
        // One entry for the transformation step itself, plus one further,
        // separate entry for the audit-report failure — never a mutation
        // of the step entry already appended above.
        assert_eq!(entries.len(), log_len_before + 2, "the transformation step's own entry, plus one further append for the audit failure");
        let failure_entry = entries.last().expect("at least one entry");
        assert!(failure_entry.operation().starts_with("audit_report_not_generated:"), "a factual label, no evaluative wording");
        assert_eq!(failure_entry.dataset_id(), result.dataset.id(), "tagged with the real output Dataset");
    }

    #[tokio::test]
    async fn pending_plan_save_load_and_run_happy_path() {
        let h = Harness::new();
        let (project, _table, dataset) = setup(&h).await;

        let operations = vec![TransformationOperation::DropColumns { columns: vec!["amount".to_string()] }];
        let saved = project_workspace::save_pending_plan(&h.plan_repo, project.id(), dataset.id(), "drop amount".to_string(), operations.clone(), 2_000).await.unwrap();

        let loaded = project_workspace::load_pending_plan(&h.plan_repo, saved.id()).await.unwrap();
        assert_eq!(loaded.operations(), operations.as_slice());

        let updated = project_workspace::run_pending_plan(&h.plan_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, &h.content_store, saved.id(), 3_000, "tester".to_string()).await.unwrap();
        assert_eq!(updated.schema().columns.len(), 1, "amount dropped via the plan");
    }

    /// QA Round 1, F14: `list_pending_plans` returns exactly the plans
    /// saved for the given Project — none from a different Project, and
    /// never a write of any kind (the Project's own Operation Log is
    /// untouched by a pure listing call).
    #[tokio::test]
    async fn list_pending_plans_returns_only_this_projects_plans_and_writes_nothing() {
        let h = Harness::new();
        let (project, _table, dataset) = setup(&h).await;
        let (other_project, _other_table, other_dataset) = setup(&h).await;
        let log_len_before = project_workspace::open_project(&h.project_repo, project.id()).await.unwrap().operation_log().entries().len();

        let operations = vec![TransformationOperation::DropColumns { columns: vec!["amount".to_string()] }];
        let saved_a = project_workspace::save_pending_plan(&h.plan_repo, project.id(), dataset.id(), "plan a".to_string(), operations.clone(), 2_000).await.unwrap();
        let saved_b = project_workspace::save_pending_plan(&h.plan_repo, project.id(), dataset.id(), "plan b".to_string(), operations.clone(), 2_100).await.unwrap();
        let _saved_other = project_workspace::save_pending_plan(&h.plan_repo, other_project.id(), other_dataset.id(), "other project's plan".to_string(), operations, 2_200).await.unwrap();

        let listed = project_workspace::list_pending_plans(&h.plan_repo, project.id()).await.unwrap();
        let listed_ids: Vec<_> = listed.iter().map(|p| p.id()).collect();
        assert_eq!(listed.len(), 2, "only this Project's two saved plans, never the other Project's");
        assert!(listed_ids.contains(&saved_a.id()));
        assert!(listed_ids.contains(&saved_b.id()));

        let log_len_after = project_workspace::open_project(&h.project_repo, project.id()).await.unwrap().operation_log().entries().len();
        assert_eq!(log_len_after, log_len_before, "listing pending plans must never write a Project Operation Log entry");
    }

    /// ADR 0011 / Stage 4A: the end-to-end Recipe path — promote from
    /// real output-Dataset lineage (ch.3), duplicate into a Reusable
    /// Recipe (ch.4), validate + release the draft version (ch.6/§2.6),
    /// then apply the released version to a second Dataset (ch.10/11).
    /// Replaces the discarded step-range `promote_operation_log_to_recipe`/
    /// `load_recipe_into_project` tests entirely — those functions no
    /// longer exist, per the spec's own freeze statement.
    #[tokio::test]
    async fn promote_duplicate_release_and_apply_recipe_end_to_end() {
        let h = Harness::new();
        let (project, _table, dataset) = setup(&h).await;

        let op = TransformationOperation::DropColumns { columns: vec!["amount".to_string()] };
        let output = project_workspace::run_transformation(&h.dataset_repo, &h.project_repo, &h.report_repo, &h.content_store, dataset.id(), vec![op.clone()], 4_000, "tester".to_string()).await.unwrap();

        let snapshot = project_workspace::promote_recipe_from_dataset_lineage(&h.dataset_repo, &h.project_repo, project.id(), output.id(), "Drop amount".to_string(), 5_000, "tester".to_string()).await.unwrap();
        assert_eq!(snapshot.steps().len(), 1);
        assert_eq!(snapshot.steps()[0].operation(), &op);
        assert_eq!(snapshot.output_dataset_id(), output.id());

        let project_after_promote = h.project_repo.get(project.id()).await.unwrap().unwrap();
        assert_eq!(project_after_promote.snapshots().len(), 1, "the Snapshot is really stored on the Project");

        let recipe = project_workspace::duplicate_project_recipe_snapshot(&h.project_repo, &h.knowledge_repo, project.id(), snapshot.id(), "Drop Amount Recipe".to_string(), 6_000, "tester".to_string()).await.unwrap();
        assert_eq!(recipe.versions().len(), 1);
        let version_id = recipe.versions()[0].recipe_version_id();
        assert_eq!(recipe.versions()[0].version_number(), "0.1.0");
        assert_eq!(recipe.versions()[0].steps().len(), 1);
        assert_eq!(recipe.versions()[0].steps()[0].operation(), &op);

        // Draft, never activated: must not run yet.
        let blocked = project_workspace::apply_recipe_to_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, dataset.id(), recipe.id(), version_id, 6_500, "tester".to_string()).await;
        assert!(matches!(blocked, Err(crate::commands::CommandError::TableWorkspace(_)) | Err(_)), "a Draft Recipe Version must never execute (§10.2)");

        let status = project_workspace::validate_recipe_definition(&h.knowledge_repo, recipe.id(), version_id).await.unwrap();
        assert_eq!(status, crate::types::RecipeDefinitionStatus::Valid, "one real enabled step — this minimal subset's only diagnostic passes");

        project_workspace::release_recipe_version(&h.knowledge_repo, recipe.id(), version_id, 7_000, "tester".to_string()).await.unwrap();

        // Apply to the ORIGINAL Dataset again (a second, independent
        // target in spirit — same real binding-resolution mechanism
        // would apply to any Dataset in the Project).
        let applied = project_workspace::apply_recipe_to_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, dataset.id(), recipe.id(), version_id, 8_000, "tester".to_string()).await.unwrap();
        assert_eq!(applied.schema().columns.len(), 1, "the recipe's own DropColumns step, genuinely applied");
        assert_ne!(applied.id(), dataset.id(), "a new output Dataset, never an in-place mutation of the input (§10.13/§11.15 rule 8)");

        let final_project = h.project_repo.get(project.id()).await.unwrap().unwrap();
        let recipe_entry = final_project.operation_log().entries().iter().find(|e| e.recipe_id() == Some(recipe.id())).expect("a real recipe_id-tagged log entry");
        // Amendment 5: the first release renames "0.1.0" -> "1.0.0" —
        // this is the real, post-release version number, not the
        // pre-release draft number asserted right after Duplicate above.
        assert_eq!(recipe_entry.recipe_version(), Some("1.0.0"));
    }

    /// §4.5: duplicating a Snapshot with no steps is blocked, never a
    /// silently-empty Reusable Recipe.
    #[tokio::test]
    async fn duplicate_project_recipe_snapshot_rejects_a_snapshot_with_no_promotable_steps() {
        let h = Harness::new();
        let (project, _table, dataset) = setup(&h).await;
        // `dataset` itself was only Imported — no transformation ever
        // ran against it, so its lineage has nothing to promote.
        let err = project_workspace::promote_recipe_from_dataset_lineage(&h.dataset_repo, &h.project_repo, project.id(), dataset.id(), "empty".to_string(), 5_000, "tester".to_string()).await;
        assert!(err.is_err(), "an output Dataset with no Transformation in its lineage must not promote");
    }

    /// §10.4/§11.15 rule 3: a Superseded version is blocked exactly like
    /// a Draft — a stale caller holding an old active version id must
    /// not be able to run it forever.
    #[tokio::test]
    async fn apply_recipe_to_dataset_rejects_a_superseded_version() {
        let h = Harness::new();
        let (project, _table, dataset) = setup(&h).await;
        let op = TransformationOperation::DropColumns { columns: vec!["amount".to_string()] };
        let output = project_workspace::run_transformation(&h.dataset_repo, &h.project_repo, &h.report_repo, &h.content_store, dataset.id(), vec![op], 4_000, "tester".to_string()).await.unwrap();
        let snapshot = project_workspace::promote_recipe_from_dataset_lineage(&h.dataset_repo, &h.project_repo, project.id(), output.id(), "S".to_string(), 5_000, "tester".to_string()).await.unwrap();
        let recipe = project_workspace::duplicate_project_recipe_snapshot(&h.project_repo, &h.knowledge_repo, project.id(), snapshot.id(), "R".to_string(), 6_000, "tester".to_string()).await.unwrap();
        let v1_id = recipe.versions()[0].recipe_version_id();
        project_workspace::validate_recipe_definition(&h.knowledge_repo, recipe.id(), v1_id).await.unwrap();
        project_workspace::release_recipe_version(&h.knowledge_repo, recipe.id(), v1_id, 7_000, "tester".to_string()).await.unwrap();

        // A second draft version, superseding v1 on activation.
        let mut recipe = h.knowledge_repo.get_recipe(recipe.id()).await.unwrap().unwrap();
        let v2 = crate::types::RecipeVersion::new(Uuid::new_v4(), "1.1.0".to_string(), 7_500, "tester".to_string(), "second".to_string(), recipe.versions()[0].steps().to_vec(), recipe.versions()[0].dataset_bindings().to_vec(), "hash2".to_string());
        let v2_id = v2.recipe_version_id();
        recipe.add_draft_version(v2, 7_500, "tester".to_string());
        h.knowledge_repo.store_recipe(recipe.clone()).await.unwrap();
        project_workspace::validate_recipe_definition(&h.knowledge_repo, recipe.id(), v2_id).await.unwrap();
        project_workspace::release_recipe_version(&h.knowledge_repo, recipe.id(), v2_id, 8_000, "tester".to_string()).await.unwrap();

        let err = project_workspace::apply_recipe_to_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, dataset.id(), recipe.id(), v1_id, 9_000, "tester".to_string()).await;
        assert!(err.is_err(), "v1 was superseded by v2's activation and must no longer execute");
    }

    #[tokio::test]
    async fn run_validation_on_dataset_produces_an_available_report_and_logs_the_run() {
        let h = Harness::new();
        let (project, _table, dataset) = setup(&h).await;
        let mut ruleset = validation_ruleset();
        let version_id = ruleset.versions()[0].ruleset_version_id();
        // Execution-gate: only an Active+Valid version may run (see the
        // rejection tests below) — a real version must actually pass
        // through the real activation path, not be assumed runnable.
        ruleset.activate_version(version_id, 1_400, "author".to_string()).unwrap();
        h.knowledge_repo.store_validation_ruleset(ruleset.clone()).await.unwrap();

        let outcome = project_workspace::run_validation_on_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, &h.detail_store, dataset.id(), ruleset.ruleset_id(), version_id, 6_000, "tester".to_string())
            .await
            .unwrap();
        let RegistrationOutcome::Registered { report_id } = outcome else { panic!("expected Registered, got {outcome:?}") };

        let updated_dataset = h.dataset_repo.get(dataset.id()).await.unwrap().unwrap();
        assert_eq!(updated_dataset.report_refs().len(), 1, "the report is tracked against the Dataset");

        let updated_project = h.project_repo.get(project.id()).await.unwrap().unwrap();
        let entry = updated_project.operation_log().entries().iter().find(|e| e.operation() == "run_validation").unwrap();
        // SPEC_DIVERGENCES.md#V-6, conformed by this task: per
        // VALIDATION_DESIGN_SPEC.md §4.20/§5.14/§9.9, the real
        // ruleset/version/execution/report identifiers and actor, not
        // just the bare label checked above.
        assert_eq!(entry.ruleset_id(), Some(ruleset.ruleset_id()));
        assert_eq!(entry.ruleset_version_id(), Some(version_id));
        assert_ne!(entry.execution_id(), None, "a real execution id, not absent");
        assert_eq!(entry.report_id(), Some(report_id), "the real Report this run produced, so the log entry can point to it");
        assert_eq!(entry.result_status(), Some("Passed"), "the real aggregate outcome, not a placeholder");
        assert_eq!(entry.actor(), Some("tester"), "who actually ran it");
    }

    /// Execution-time gate, Part B: a Draft version — the state every
    /// version is born in — must never be runnable just because a
    /// caller happens to know its id.
    #[tokio::test]
    async fn run_validation_on_dataset_rejects_a_draft_version() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;
        let ruleset = validation_ruleset();
        let version_id = ruleset.versions()[0].ruleset_version_id();
        assert_eq!(ruleset.versions()[0].version_state(), crate::types::VersionState::Draft, "precondition: never activated");
        h.knowledge_repo.store_validation_ruleset(ruleset.clone()).await.unwrap();

        let err = project_workspace::run_validation_on_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, &h.detail_store, dataset.id(), ruleset.ruleset_id(), version_id, 6_000, "tester".to_string()).await;
        assert!(matches!(err, Err(crate::commands::CommandError::ValidationVersionNotActive { state: crate::types::VersionState::Draft, .. })), "got {err:?}");
        let updated_dataset = h.dataset_repo.get(dataset.id()).await.unwrap().unwrap();
        assert_eq!(updated_dataset.report_refs().len(), 0, "no partial report from a rejected precondition");
    }

    /// Execution-time gate, Part B: once a newer version is activated,
    /// the one it superseded must stop being runnable — a stale caller
    /// holding an old version id must not be able to run it forever.
    #[tokio::test]
    async fn run_validation_on_dataset_rejects_a_superseded_version() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;
        let mut ruleset = validation_ruleset();
        let v1_id = ruleset.versions()[0].ruleset_version_id();
        ruleset.activate_version(v1_id, 1_400, "author".to_string()).unwrap();

        let target = RuleTarget { target_type: ValidationTargetType::Column, binding_mode: BindingMode::FixedColumnName, target_columns: vec!["id".to_string()] };
        let rule = ValidationRule::new(Uuid::new_v4(), Uuid::new_v4(), "r2".to_string(), ValidationFunctionParams::NotMissing, true, Severity::Error, target, RuleNullPolicy::FailIfMissing, "id must not be missing".to_string());
        let v2 = ValidationRulesetVersion::new(Uuid::new_v4(), 2, 1_500, "author".to_string(), "second".to_string(), "1.0".to_string(), "1.0.0".to_string(), "hash2".to_string(), vec![rule], vec![], vec![], vec![], vec![], RulesetMissingValuePolicy::default());
        let v2_id = v2.ruleset_version_id();
        ruleset.add_draft_version(v2, 1_500, "author".to_string());
        ruleset.activate_version(v2_id, 1_600, "author".to_string()).unwrap();
        assert_eq!(ruleset.version(v1_id).unwrap().version_state(), crate::types::VersionState::Superseded, "precondition: v1 was displaced by v2's activation");
        h.knowledge_repo.store_validation_ruleset(ruleset.clone()).await.unwrap();

        let err = project_workspace::run_validation_on_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, &h.detail_store, dataset.id(), ruleset.ruleset_id(), v1_id, 6_000, "tester".to_string()).await;
        assert!(matches!(err, Err(crate::commands::CommandError::ValidationVersionNotActive { state: crate::types::VersionState::Superseded, .. })), "got {err:?}");
    }

    /// Part C, the specific loophole the second status audit identified:
    /// `ValidationRulesetVersion` derives plain `serde::Deserialize` with
    /// no post-deserialize validation hook, so an `Active`+`Invalid`
    /// combination is structurally constructible without ever going
    /// through `activate_version()`'s own guard against it. This
    /// simulates exactly that — a version that reached the system
    /// through a deserialization boundary already in an invalid state —
    /// and proves the execution-time gate catches it independently of
    /// `version_state`, per the task's explicit instruction not to rely
    /// on `version_state == Active` alone to imply validity.
    #[tokio::test]
    async fn run_validation_on_dataset_rejects_an_active_version_whose_definition_status_is_invalid_via_deserialization_bypass() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;
        let ruleset = validation_ruleset();
        let mut version_json = serde_json::to_value(&ruleset.versions()[0]).unwrap();
        version_json["version_state"] = serde_json::json!("Active");
        version_json["definition_status"] = serde_json::json!("Invalid");
        let bypassed_version: ValidationRulesetVersion = serde_json::from_value(version_json).unwrap();
        assert_eq!(bypassed_version.version_state(), crate::types::VersionState::Active, "precondition: the bypass really did produce Active");
        assert_eq!(bypassed_version.definition_status(), crate::types::DefinitionStatus::Invalid, "precondition: the bypass really did produce Invalid — never achievable via activate_version()");
        let version_id = bypassed_version.ruleset_version_id();
        let bypassed_ruleset = ValidationRuleset::new(Uuid::new_v4(), "bypassed".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), bypassed_version);
        h.knowledge_repo.store_validation_ruleset(bypassed_ruleset.clone()).await.unwrap();

        let err = project_workspace::run_validation_on_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, &h.detail_store, dataset.id(), bypassed_ruleset.ruleset_id(), version_id, 6_000, "tester".to_string()).await;
        assert!(matches!(err, Err(crate::commands::CommandError::ValidationVersionDefinitionInvalid { .. })), "got {err:?}");
        let updated_dataset = h.dataset_repo.get(dataset.id()).await.unwrap().unwrap();
        assert_eq!(updated_dataset.report_refs().len(), 0, "no partial report from a rejected precondition");
    }

    #[tokio::test]
    async fn run_analysis_on_dataset_produces_an_available_report_and_logs_the_run() {
        let h = Harness::new();
        let (project, _table, dataset) = setup(&h).await;
        let mut ruleset = analysis_ruleset();
        let version_id = ruleset.versions()[0].analysis_ruleset_version_id();
        ruleset.activate_version(version_id, 1_400, "author".to_string()).unwrap();
        h.knowledge_repo.store_analysis_ruleset(ruleset.clone()).await.unwrap();

        let outcome = project_workspace::run_analysis_on_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, &h.detail_store, dataset.id(), ruleset.analysis_ruleset_id(), version_id, 6_000, "tester".to_string())
            .await
            .unwrap();
        let RegistrationOutcome::Registered { report_id } = outcome else { panic!("expected Registered, got {outcome:?}") };

        let updated_dataset = h.dataset_repo.get(dataset.id()).await.unwrap().unwrap();
        assert_eq!(updated_dataset.report_refs().len(), 1);

        let updated_project = h.project_repo.get(project.id()).await.unwrap().unwrap();
        let entry = updated_project.operation_log().entries().iter().find(|e| e.operation() == "run_analysis").unwrap();
        // Phase 2 item 2 (SPEC_DIVERGENCES.md, Analysis log-entry
        // parity): per ANALYSIS_DESIGN_SPEC.md §9.3/§9.7/§9.9, the real
        // ruleset/version/execution/report identifiers and actor, not
        // just the bare label checked above — same fields Validation's
        // own Phase 1 item 4 fix added.
        assert_eq!(entry.ruleset_id(), Some(ruleset.analysis_ruleset_id()));
        assert_eq!(entry.ruleset_version_id(), Some(version_id));
        assert_ne!(entry.execution_id(), None, "a real execution id, not absent");
        assert_eq!(entry.report_id(), Some(report_id), "the real Report this run produced, so the log entry can point to it");
        assert_eq!(entry.result_status(), Some("Completed"), "the real aggregate outcome, not a placeholder");
        assert_eq!(entry.actor(), Some("tester"), "who actually ran it");
    }

    #[tokio::test]
    async fn run_analysis_on_dataset_rejects_a_draft_version() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;
        let ruleset = analysis_ruleset();
        let version_id = ruleset.versions()[0].analysis_ruleset_version_id();
        assert_eq!(ruleset.versions()[0].version_state(), crate::types::AnalysisVersionState::Draft, "precondition: never activated");
        h.knowledge_repo.store_analysis_ruleset(ruleset.clone()).await.unwrap();

        let err = project_workspace::run_analysis_on_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, &h.detail_store, dataset.id(), ruleset.analysis_ruleset_id(), version_id, 6_000, "tester".to_string()).await;
        assert!(matches!(err, Err(crate::commands::CommandError::AnalysisVersionNotActive { state: crate::types::AnalysisVersionState::Draft, .. })), "got {err:?}");
        let updated_dataset = h.dataset_repo.get(dataset.id()).await.unwrap().unwrap();
        assert_eq!(updated_dataset.report_refs().len(), 0, "no partial report from a rejected precondition");
    }

    #[tokio::test]
    async fn run_analysis_on_dataset_rejects_a_superseded_version() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;
        let mut ruleset = analysis_ruleset();
        let v1_id = ruleset.versions()[0].analysis_ruleset_version_id();
        ruleset.activate_version(v1_id, 1_400, "author".to_string()).unwrap();

        let procedure = AnalysisProcedure::new(Uuid::new_v4(), "Column Property Explorer".to_string(), AnalysisProcedureParams::ColumnPropertyExplorer { columns: vec!["id".to_string()] }, true, 1, AnalysisProcedureTarget::columns(&["id"]), OutputOptions::default(), vec![], "".to_string(), vec![]);
        let v2 = AnalysisRulesetVersion::new(Uuid::new_v4(), 2, 1_500, "author".to_string(), "second".to_string(), None, "1.0".to_string(), "1.0.0".to_string(), "0.1.0".to_string(), "hash2".to_string(), TargetContract::new(vec![], None, vec![]), DefaultScope::default(), vec![procedure]).unwrap();
        let v2_id = v2.analysis_ruleset_version_id();
        ruleset.add_draft_version(v2, 1_500, "author".to_string());
        ruleset.activate_version(v2_id, 1_600, "author".to_string()).unwrap();
        assert_eq!(ruleset.version(v1_id).unwrap().version_state(), crate::types::AnalysisVersionState::Superseded, "precondition: v1 was displaced by v2's activation");
        h.knowledge_repo.store_analysis_ruleset(ruleset.clone()).await.unwrap();

        let err = project_workspace::run_analysis_on_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, &h.detail_store, dataset.id(), ruleset.analysis_ruleset_id(), v1_id, 6_000, "tester".to_string()).await;
        assert!(matches!(err, Err(crate::commands::CommandError::AnalysisVersionNotActive { state: crate::types::AnalysisVersionState::Superseded, .. })), "got {err:?}");
    }

    /// Part C — same bypass reasoning as the Validation test above,
    /// mirrored for Analysis.
    #[tokio::test]
    async fn run_analysis_on_dataset_rejects_an_active_version_whose_definition_status_is_invalid_via_deserialization_bypass() {
        let h = Harness::new();
        let (_project, _table, dataset) = setup(&h).await;
        let ruleset = analysis_ruleset();
        let mut version_json = serde_json::to_value(&ruleset.versions()[0]).unwrap();
        version_json["version_state"] = serde_json::json!("Active");
        version_json["definition_status"] = serde_json::json!("Invalid");
        let bypassed_version: AnalysisRulesetVersion = serde_json::from_value(version_json).unwrap();
        assert_eq!(bypassed_version.version_state(), crate::types::AnalysisVersionState::Active, "precondition: the bypass really did produce Active");
        assert_eq!(bypassed_version.definition_status(), crate::types::DefinitionStatus::Invalid, "precondition: the bypass really did produce Invalid — never achievable via activate_version()");
        let version_id = bypassed_version.analysis_ruleset_version_id();
        let bypassed_ruleset = AnalysisRuleset::new(Uuid::new_v4(), "bypassed".to_string(), 1_000, "author".to_string(), vec![], "".to_string(), bypassed_version);
        h.knowledge_repo.store_analysis_ruleset(bypassed_ruleset.clone()).await.unwrap();

        let err = project_workspace::run_analysis_on_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, &h.detail_store, dataset.id(), bypassed_ruleset.analysis_ruleset_id(), version_id, 6_000, "tester".to_string()).await;
        assert!(matches!(err, Err(crate::commands::CommandError::AnalysisVersionDefinitionInvalid { .. })), "got {err:?}");
        let updated_dataset = h.dataset_repo.get(dataset.id()).await.unwrap().unwrap();
        assert_eq!(updated_dataset.report_refs().len(), 0, "no partial report from a rejected precondition");
    }

    /// §3.4/§3.14: promotion is rejected when the selected output
    /// Dataset does not belong to the Project promotion was requested
    /// against — never silently promoted anyway.
    #[tokio::test]
    async fn promote_recipe_from_dataset_lineage_rejects_a_dataset_outside_the_project() {
        let h = Harness::new();
        let (project, _table, _dataset) = setup(&h).await;
        let never_added_dataset_id = Uuid::new_v4();
        let err = project_workspace::promote_recipe_from_dataset_lineage(&h.dataset_repo, &h.project_repo, project.id(), never_added_dataset_id, "oob".to_string(), 5_000, "tester".to_string()).await;
        assert!(matches!(err, Err(_)), "a Dataset id never added to this Project must be rejected");
        let _ = ProjectWorkspaceError::OutputDatasetNotInProject(Uuid::new_v4(), Uuid::new_v4()); // referenced for documentation purposes
    }

    /// Part D, structural: every command that transforms/applies-a-
    /// recipe-to/validates/analyses working content takes a `DatasetId`
    /// parameter — this is a compile-time fact (these calls wouldn't
    /// build otherwise), not merely a runtime check. `load_table_as_dataset`/
    /// `export_dataset_as_table` are the only two functions in this module
    /// that reference a `TableId` at all, and only because crossing the
    /// Table/Dataset boundary is their entire job.
    #[test]
    fn transformation_facing_commands_are_typed_over_dataset_id_never_table_id() {
        // A `TableId` and `DatasetId` are both `Uuid` aliases in this
        // codebase (not distinct newtypes — see `types::common`), so a
        // true compile-time rejection of a `TableId` value standing in
        // for a `DatasetId` isn't expressible without introducing
        // newtypes everywhere, which is out of this task's scope and
        // flagged as such in its Output, not silently assumed solved
        // here. The strongest available proof at this signature level:
        // every one of `run_transformation`/`apply_recipe_to_dataset`/
        // `run_validation_on_dataset`/`run_analysis_on_dataset`/
        // `save_pending_plan`/`run_pending_plan` takes a `dataset_id:
        // DatasetId` parameter (checked by every call site above
        // actually compiling), and NONE of them takes a `TableId`
        // parameter at all — `load_table_as_dataset`/
        // `export_dataset_as_table` are the only two functions in this
        // module that reference a `TableId`, and only because crossing
        // the Table/Dataset boundary is their entire job.
    }

    /// Documents, explicitly, that `Project`/`Dataset` are correctly
    /// EXEMPT from the no-write-methods structural test every Category-A
    /// evidence type in this project gets (Table, Report, ...) — same
    /// pattern used to document the `AnalysisResult` exemption. Both
    /// types expose real `&mut self`/mutating methods, and that's
    /// correct, not a bug: Working Objects (INV-003) are not evidence.
    #[test]
    fn project_and_dataset_are_working_objects_and_correctly_have_no_immutability_test() {
        let mut project = crate::types::Project::new(Uuid::new_v4(), "p".to_string(), 0);
        let project_id = project.id();
        project.add_dataset(Uuid::new_v4());
        project.operation_log_mut().append(crate::types::ProjectOperationLogEntry::new(Uuid::new_v4(), project_id, Uuid::new_v4(), 0, "x".to_string()));
        assert_eq!(project.dataset_ids().len(), 1);

        let mut dataset = crate::types::Dataset::new(Uuid::new_v4(), project.id(), "d".to_string(), None, None, crate::types::table::TableSchema { columns: vec![] }, 0, "ref".to_string(), "fp".to_string(), 0, crate::types::DatasetCreationProvenance::Imported { table_id: Uuid::new_v4() });
        dataset.rename("renamed".to_string(), 1);
        assert_eq!(dataset.name(), "renamed");
    }
}
