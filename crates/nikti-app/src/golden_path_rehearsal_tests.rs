//! Stage 2A item 6: the golden path, run once against the real, committed
//! `demo/orders_messy.csv`, end to end through the real command layer —
//! import -> Inspection Report (automatic) -> create Project from Table ->
//! Validation (the real seeded ruleset) -> Validation Report -> a
//! transformation -> Lineage Report. This is the "weaker evidence" fallback
//! for the rehearsal's screenshot requirement: live UI click-through on the
//! isolated :99 display was attempted but blocked by Auto Mode's permission
//! classifier (synthetic input denied even on the isolated display, see the
//! final report) — this proves every step genuinely works against the real
//! demo file and the real seeded content, which is what the screenshots
//! would otherwise have been standing in for. Kept as a real test, not a
//! throwaway script, so it keeps proving this as the repo evolves.

#[cfg(test)]
mod tests {
    use std::path::PathBuf;

    use nikti_core::commands::{self, ImportSource};
    use nikti_core::repositories::dataset_repository::testing::InMemoryDatasetRepository;
    use nikti_core::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
    use nikti_core::repositories::project_repository::testing::InMemoryProjectRepository;
    use nikti_core::repositories::report_repository::testing::InMemoryReportRepository;
    use nikti_core::repositories::table_repository::testing::InMemoryTableRepository;
    use nikti_core::repositories::{DetailTableStore, ParquetContentStore};
    use nikti_core::types::TransformationOperation;
    use uuid::Uuid;

    use crate::seed_data::seed_demo_validation_ruleset;

    struct TempDir(PathBuf);
    impl TempDir {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("nikti-golden-path-rehearsal-{}", Uuid::new_v4()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
        fn path(&self) -> &std::path::Path {
            &self.0
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn demo_csv_path() -> String {
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../demo/orders_messy.csv").canonicalize().expect("demo/orders_messy.csv must exist at the repo root (Stage 2A item 6)").display().to_string()
    }

    #[tokio::test]
    async fn golden_path_import_through_lineage_report_against_the_real_demo_csv() {
        let table_repo = InMemoryTableRepository::new();
        let report_repo = InMemoryReportRepository::new();
        let project_repo = InMemoryProjectRepository::new();
        let dataset_repo = InMemoryDatasetRepository::new();
        let knowledge_repo = InMemoryKnowledgeRepository::new();
        let detail_store_dir = TempDir::new();
        let detail_store = DetailTableStore::new(detail_store_dir.path().join("detail")).unwrap();
        let content_dir = TempDir::new();
        let content_store = ParquetContentStore::new(content_dir.path().join("content")).unwrap();

        // Step 1: real import of the real demo CSV.
        let table = commands::import_table(&table_repo, &report_repo, &content_store, ImportSource { uri: demo_csv_path() }, 1_000, "demo-rehearsal".to_string())
            .await
            .expect("import of the real demo CSV must succeed");
        assert!(table.row_count() > 150, "demo/orders_messy.csv should be ~194 rows, got {}", table.row_count());

        // Step 2: automatic Inspection Report, confirmed registered by import itself.
        let reports_after_import = commands::open_table_reports(&report_repo, table.id()).await.unwrap();
        assert_eq!(reports_after_import.len(), 1, "exactly the automatic Inspection Report, nothing else yet");

        // Step 3: create a Project from the Table, same single action the
        // real table.create_project_from_table UI button dispatches.
        let (project, dataset) = commands::create_project_from_table_command(&table_repo, &project_repo, &dataset_repo, table.id(), "Demo Rehearsal Project".to_string(), 2_000)
            .await
            .expect("create_project_from_table must succeed");
        assert_eq!(dataset.project_id(), project.id());

        // Step 4: seed the real demo Validation Ruleset (same function
        // main() calls at real app startup) and run it on the Dataset.
        seed_demo_validation_ruleset(&knowledge_repo, 500).await;
        let rulesets = commands::list_validation_rulesets(&knowledge_repo).await.unwrap();
        assert_eq!(rulesets.len(), 1);
        let ruleset_id = rulesets[0].ruleset_id;
        let versions = commands::list_validation_ruleset_versions(&knowledge_repo, ruleset_id).await.unwrap();
        let active_version = versions.iter().find(|v| matches!(v.state, nikti_core::types::VersionState::Active)).expect("seeded ruleset must have an Active version");

        let validation_outcome = commands::run_validation_on_dataset(&dataset_repo, &project_repo, &knowledge_repo, &report_repo, &content_store, &detail_store, dataset.id(), ruleset_id, active_version.ruleset_version_id, 3_000, "demo-rehearsal".to_string())
            .await
            .expect("run_validation_on_dataset against the real seeded ruleset must succeed");
        let validation_report_id = match &validation_outcome {
            nikti_core::types::RegistrationOutcome::Registered { report_id, .. } => *report_id,
            other => panic!("expected a registered Validation Report, got {other:?}"),
        };

        // Step 5: Validation Report genuinely shows real failures — the
        // demo CSV was deliberately built with a duplicate order_id, a
        // non-numeric amount, an out-of-range amount, and a missing
        // required field, so a real run must surface at least one Failed
        // rule outcome, with a failed-row reference, not a clean pass.
        let opened = commands::open_report(&report_repo, validation_report_id, true).await.unwrap();
        let content_text = opened.content.to_string();
        assert!(content_text.contains("Failed"), "the deliberately messy demo CSV must produce at least one real rule failure, not a clean pass");
        assert!(content_text.contains("failed_row_count"), "a failed rule must carry a real AffectedRowsRef, never a bare pass/fail with no evidence");

        // Step 6: a real transformation — Stage 2B item 2's whole-row
        // dedupe, removing the demo CSV's 6 deliberate exact-duplicate
        // rows, producing a new output Dataset.
        let row_count_before_dedupe = dataset.row_count();
        let transformed = commands::transform_dataset(&dataset_repo, &project_repo, &report_repo, &content_store, dataset.id(), TransformationOperation::DropDuplicates { subset: None }, 4_000, "demo-rehearsal".to_string())
            .await
            .expect("transform_dataset must succeed");
        assert_ne!(transformed.id(), dataset.id(), "a transformation must produce a new Dataset, never mutate the original in place");
        assert_eq!(transformed.row_count(), row_count_before_dedupe - 6, "exactly the 6 deliberate exact-duplicate rows in demo/orders_messy.csv must be removed");

        // Step 7: Lineage Report on the transformed Dataset — the button
        // item 5 added.
        let lineage_outcome = commands::generate_lineage_report(&table_repo, &dataset_repo, &project_repo, &report_repo, commands::LineageQueryObject::Dataset(transformed.id()), 5_000, "demo-rehearsal".to_string())
            .await
            .expect("generate_lineage_report on the transformed Dataset must succeed");
        assert!(matches!(lineage_outcome, nikti_core::types::RegistrationOutcome::Registered { .. }), "Lineage Report must genuinely register, not just claim to");
    }
}
