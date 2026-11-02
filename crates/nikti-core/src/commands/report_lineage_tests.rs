//! `commands::generate_lineage_report` — real end-to-end chains, never
//! hand-constructed fixtures standing in for the real traversal (per
//! this task's own "Tests required"). Every assertion here checks a
//! specific node/edge the traversal is supposed to have found from real
//! command-layer state, not just "the call succeeded."

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use uuid::Uuid;

    use crate::commands::{self, project_workspace, ImportSource, LineageQueryObject};
    use crate::repositories::dataset_repository::testing::InMemoryDatasetRepository;
    use crate::repositories::knowledge_repository::testing::InMemoryKnowledgeRepository;
    use crate::repositories::project_repository::testing::InMemoryProjectRepository;
    use crate::repositories::report_repository::testing::InMemoryReportRepository;
    use crate::repositories::table_repository::testing::InMemoryTableRepository;
    use crate::repositories::{AnyReport, KnowledgeRepository, ParquetContentStore, ReportRepository};
    use crate::types::{DatasetBinding, LineageEdge, LineageNode, Recipe, RecipeStep, RecipeVersion, RegistrationOutcome, TableState, TransformationOperation};

    struct TempDir(PathBuf);
    impl TempDir {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("nikti-lineage-test-{}", Uuid::new_v4()));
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
        content_store: ParquetContentStore,
    }

    impl Harness {
        fn new() -> Self {
            let dir = TempDir::new();
            let content_store = ParquetContentStore::new(dir.path().join("content")).unwrap();
            Self {
                _dir: dir,
                table_repo: InMemoryTableRepository::new(),
                dataset_repo: InMemoryDatasetRepository::new(),
                project_repo: InMemoryProjectRepository::new(),
                report_repo: InMemoryReportRepository::new(),
                knowledge_repo: InMemoryKnowledgeRepository::new(),
                content_store,
            }
        }
    }

    fn write_csv(dir: &std::path::Path, name: &str, content: &str) -> String {
        let path = dir.join(name);
        fs::write(&path, content).unwrap();
        path.display().to_string()
    }

    fn report_id_of(report: &AnyReport) -> Uuid {
        match report {
            AnyReport::Inspection(r) => r.report_id(),
            AnyReport::Validation(r) => r.report_id(),
            AnyReport::Analysis(r) => r.report_id(),
            AnyReport::Lineage(r) => r.report_id(),
            AnyReport::Comparison(r) => r.report_id(),
            // Real as of the Audit Report task.
            AnyReport::Audit(r) => r.report_id(),
        }
    }

    async fn extract_content(h: &Harness, outcome: RegistrationOutcome) -> crate::types::LineageContent {
        let RegistrationOutcome::Registered { report_id } = outcome else { panic!("expected Registered, got {outcome:?}") };
        let report = h.report_repo.get_lineage_report(report_id).await.unwrap().unwrap();
        let bytes = h.report_repo.get_content_bytes(report.content_ref()).unwrap();
        serde_json::from_slice(&bytes).unwrap()
    }

    /// Real chain: import → load as Dataset → transform → export as
    /// Table. `generate_lineage_report` queried from the EXPORTED Table
    /// must walk all the way back through the real chain. Updated for
    /// SPEC_DIVERGENCES.md#P-1 (conformed by this task): the
    /// transformation now produces a genuinely new output Dataset, so
    /// the export (and the chain back through it) must be queried
    /// starting from THAT Dataset, not the pre-transformation one — the
    /// pre-transformation Dataset is now reached as a separate,
    /// backward-linked node instead.
    #[tokio::test]
    async fn real_end_to_end_chain_produces_the_true_nodes_and_edges() {
        let h = Harness::new();
        let scratch = TempDir::new();
        let uri = write_csv(scratch.path(), "orders.csv", "id,amount\n1,10.5\n2,20.0\n");
        let table1 = commands::import_table(&h.table_repo, &h.report_repo, &h.content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();

        let project = project_workspace::create_project(&h.project_repo, "P".to_string(), 1_000).await.unwrap();
        let dataset = project_workspace::load_table_as_dataset(&h.table_repo, &h.dataset_repo, &h.project_repo, project.id(), table1.id(), "orders".to_string(), 1_500).await.unwrap();

        let transformed = project_workspace::run_transformation(&h.dataset_repo, &h.project_repo, &h.report_repo, &h.content_store, dataset.id(), vec![TransformationOperation::DropColumns { columns: vec!["amount".to_string()] }], 2_000, "tester".to_string())
            .await
            .unwrap();
        assert_ne!(transformed.id(), dataset.id(), "a real new output Dataset, not the mutated original");

        let table2 = project_workspace::export_dataset_as_table(&h.dataset_repo, &h.project_repo, &h.table_repo, &h.report_repo, &h.content_store, transformed.id(), "orders_export".to_string(), 3_000, "tester".to_string())
            .await
            .unwrap();

        let outcome = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Table(table2.id()), 4_000, "tester".to_string())
            .await
            .unwrap();
        let content = extract_content(&h, outcome).await;

        assert!(content.nodes.contains(&LineageNode::ImportedTable(table2.id())));
        assert!(content.nodes.contains(&LineageNode::Dataset(transformed.id())), "the real output Dataset the export actually came from");
        assert!(content.nodes.contains(&LineageNode::Dataset(dataset.id())), "the real input Dataset, reached backward via source_dataset_id — proof lineage survives across the new-Dataset boundary");
        assert!(content.nodes.contains(&LineageNode::ImportedTable(table1.id())));

        assert!(content.edges.contains(&LineageEdge::ExportAsTable { dataset_id: transformed.id(), table_id: table2.id() }), "real export_dataset_as_table back-reference, from the real output Dataset");
        assert!(content.edges.contains(&LineageEdge::LoadIntoProject { table_id: table1.id(), dataset_id: dataset.id() }), "unaffected by the later transformation — still the original Dataset");
        assert!(
            content.edges.iter().any(|e| matches!(e, LineageEdge::TransformationRun { dataset_id, operation, .. } if *dataset_id == transformed.id() && operation.starts_with("DropColumns"))),
            "the real transformation step, tagged with the real output Dataset: {:?}",
            content.edges
        );
        // Phase 3 item 2: found while fixing the absence-inference bug —
        // the OLD check (`dataset.source_table_id()` being set) also
        // false-positived here, since `source_table_id` is carried
        // forward across a transformation to preserve the dataset's
        // ultimate imported-Table origin. `transformed` was NOT loaded
        // directly from `table1` — it was produced by a transformation —
        // so it must never get its own LoadIntoProject edge, even though
        // `transformed.source_table_id() == Some(table1.id())`.
        assert!(
            !content.edges.iter().any(|e| matches!(e, LineageEdge::LoadIntoProject { dataset_id, .. } if *dataset_id == transformed.id())),
            "a transformation output must not also be labelled LoadIntoProject just because source_table_id was carried forward: {:?}",
            content.edges
        );
        // Phase 2 item 1 fix: a transformation-produced Dataset must
        // NEVER also surface as DatasetDuplicated — that edge asserts
        // "this came from duplicate_dataset," which is false here. Only
        // TransformationRun (asserted above) describes this link.
        assert!(
            !content.edges.iter().any(|e| matches!(e, LineageEdge::DatasetDuplicated { from_dataset_id, to_dataset_id } if *from_dataset_id == dataset.id() && *to_dataset_id == transformed.id())),
            "a transformation output must not also be labelled DatasetDuplicated: {:?}",
            content.edges
        );

        // Every import auto-generates an Inspection report — real
        // generated_report edges for both Tables.
        assert!(content.edges.iter().any(|e| matches!(e, LineageEdge::GeneratedReport { source, .. } if *source == LineageNode::ImportedTable(table1.id()))));
        assert!(content.edges.iter().any(|e| matches!(e, LineageEdge::GeneratedReport { source, .. } if *source == LineageNode::ImportedTable(table2.id()))));

        assert!(content.upstream_count >= 3, "real edges, not an estimate: {}", content.upstream_count);
        assert_eq!(content.downstream_count, None, "forward traversal is explicitly out of scope — never a fabricated 0");
        assert!(content.archived_or_purged.is_empty());
        assert!(content.reproducible, "the whole chain is intact and loadable");
    }

    /// Phase 2 item 1: the other half of the disambiguation this fix
    /// makes possible — a REAL duplicate (`duplicate_dataset`, which
    /// appends no `transformation_operation` log entry at all) must
    /// still surface as `DatasetDuplicated`, and must never be
    /// mislabelled `TransformationRun` just because a transformation
    /// happened to run earlier in the same Dataset's history.
    #[tokio::test]
    async fn a_real_duplicate_surfaces_as_dataset_duplicated_only_never_transformation_run() {
        let h = Harness::new();
        let scratch = TempDir::new();
        let uri = write_csv(scratch.path(), "orders.csv", "id,amount\n1,10.5\n2,20.0\n");
        let table1 = commands::import_table(&h.table_repo, &h.report_repo, &h.content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();
        let project = project_workspace::create_project(&h.project_repo, "P".to_string(), 1_000).await.unwrap();
        let dataset = project_workspace::load_table_as_dataset(&h.table_repo, &h.dataset_repo, &h.project_repo, project.id(), table1.id(), "orders".to_string(), 1_500).await.unwrap();

        // A transformation happens FIRST, on the original Dataset, so the
        // log genuinely contains a transformation entry for `dataset.id()`
        // — proving the disambiguation checks the DUPLICATE's own
        // dataset_id, not just "any transformation entry exists anywhere
        // in the project's log."
        let transformed = project_workspace::run_transformation(&h.dataset_repo, &h.project_repo, &h.report_repo, &h.content_store, dataset.id(), vec![TransformationOperation::DropColumns { columns: vec!["amount".to_string()] }], 1_800, "tester".to_string())
            .await
            .unwrap();

        let duplicate = project_workspace::duplicate_dataset(&h.dataset_repo, &h.project_repo, transformed.id(), "orders_copy".to_string(), 2_000).await.unwrap();
        assert_eq!(duplicate.source_dataset_id(), Some(transformed.id()));

        let outcome = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Dataset(duplicate.id()), 3_000, "tester".to_string())
            .await
            .unwrap();
        let content = extract_content(&h, outcome).await;

        assert!(
            content.edges.iter().any(|e| matches!(e, LineageEdge::DatasetDuplicated { from_dataset_id, to_dataset_id } if *from_dataset_id == transformed.id() && *to_dataset_id == duplicate.id())),
            "a real duplicate must surface as DatasetDuplicated: {:?}",
            content.edges
        );
        assert!(
            !content.edges.iter().any(|e| matches!(e, LineageEdge::TransformationRun { dataset_id, .. } if *dataset_id == duplicate.id())),
            "the duplicate's own dataset_id must never be tagged TransformationRun — no transformation entry exists for it: {:?}",
            content.edges
        );
        // The real, earlier transformation on `transformed.id()` is still
        // found once traversal walks back to that node — proving the fix
        // didn't just suppress TransformationRun everywhere.
        assert!(
            content.edges.iter().any(|e| matches!(e, LineageEdge::TransformationRun { dataset_id, .. } if *dataset_id == transformed.id())),
            "the real upstream transformation must still be found: {:?}",
            content.edges
        );
    }

    /// Phase 3 item 2's actual target case: a Dataset whose
    /// `creation_provenance` genuinely says `TransformationOutput`, but
    /// whose claimed Project Operation Log entry does not exist — a
    /// missing or failed log write. Simulated directly (bypassing the
    /// real command flow, which always keeps these in sync) by inserting
    /// a hand-built Dataset and adding it to the project without ever
    /// appending the log entry its own provenance names. The edge type
    /// must stay `TransformationRun` — never silently reclassified as a
    /// duplicate just because the log lookup fails — and the specific
    /// missing reference must be surfaced in `provenance_inconsistencies`,
    /// not hidden.
    #[tokio::test]
    async fn a_transformation_output_with_a_missing_log_entry_stays_transformation_run_and_flags_the_gap() {
        use crate::repositories::{DatasetRepository, ProjectRepository};
        use crate::types::{Dataset, DatasetCreationProvenance};

        let h = Harness::new();
        let scratch = TempDir::new();
        let uri = write_csv(scratch.path(), "orders.csv", "id,amount\n1,10.5\n2,20.0\n");
        let table1 = commands::import_table(&h.table_repo, &h.report_repo, &h.content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();
        let project = project_workspace::create_project(&h.project_repo, "P".to_string(), 1_000).await.unwrap();
        let dataset = project_workspace::load_table_as_dataset(&h.table_repo, &h.dataset_repo, &h.project_repo, project.id(), table1.id(), "orders".to_string(), 1_500).await.unwrap();

        let missing_log_entry_id = Uuid::new_v4();
        let broken_output = Dataset::new(
            Uuid::new_v4(),
            project.id(),
            "orders_broken".to_string(),
            dataset.source_table_id(),
            Some(dataset.id()),
            dataset.schema().clone(),
            dataset.row_count(),
            dataset.content_ref().to_string(),
            dataset.content_fingerprint().to_string(),
            2_000,
            DatasetCreationProvenance::TransformationOutput { input_dataset_id: dataset.id(), operation_log_entry_ids: vec![missing_log_entry_id] },
        );
        h.dataset_repo.insert(broken_output.clone()).await.unwrap();
        let mut proj = h.project_repo.get(project.id()).await.unwrap().unwrap();
        proj.add_dataset(broken_output.id());
        // Deliberately NOT appended: no ProjectOperationLogEntry for
        // missing_log_entry_id anywhere — this IS the simulated failure.
        h.project_repo.save(proj).await.unwrap();

        let outcome = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Dataset(broken_output.id()), 3_000, "tester".to_string())
            .await
            .unwrap();
        let content = extract_content(&h, outcome).await;

        assert!(
            content.edges.iter().any(|e| matches!(e, LineageEdge::TransformationRun { dataset_id, operation_log_entry_id, .. } if *dataset_id == broken_output.id() && *operation_log_entry_id == missing_log_entry_id)),
            "creation_provenance is authoritative for the edge TYPE — must stay TransformationRun even though the log entry can't be found: {:?}",
            content.edges
        );
        assert!(
            !content.edges.iter().any(|e| matches!(e, LineageEdge::DatasetDuplicated { to_dataset_id, .. } if *to_dataset_id == broken_output.id())),
            "must never be silently reclassified as a duplicate just because the log lookup failed: {:?}",
            content.edges
        );
        assert!(
            content.provenance_inconsistencies.iter().any(|i| i.dataset_id == broken_output.id() && i.detail.contains(&missing_log_entry_id.to_string())),
            "the specific missing log entry must be surfaced, not hidden: {:?}",
            content.provenance_inconsistencies
        );
        assert!(!content.reproducible, "an unresolved provenance reference means the graph is not fully verifiable");
    }

    /// Part C: an archived node stops traversal past it, and
    /// `reproducible` becomes false — never silently continues past a
    /// node whose content may not be trustworthy.
    #[tokio::test]
    async fn an_archived_table_in_the_chain_stops_traversal_and_marks_the_graph_non_reproducible() {
        let h = Harness::new();
        let scratch = TempDir::new();
        let uri = write_csv(scratch.path(), "orders.csv", "id,amount\n1,10.5\n");
        let table1 = commands::import_table(&h.table_repo, &h.report_repo, &h.content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();
        let project = project_workspace::create_project(&h.project_repo, "P".to_string(), 1_000).await.unwrap();
        let dataset1 = project_workspace::load_table_as_dataset(&h.table_repo, &h.dataset_repo, &h.project_repo, project.id(), table1.id(), "orders".to_string(), 1_500).await.unwrap();
        let table2 = project_workspace::export_dataset_as_table(&h.dataset_repo, &h.project_repo, &h.table_repo, &h.report_repo, &h.content_store, dataset1.id(), "exported".to_string(), 2_000, "tester".to_string())
            .await
            .unwrap();

        // Archive the INTERMEDIATE table (table2) — traversal from a
        // Dataset loaded FROM table2 must reach table2, record it, and
        // stop before exploring table2's own backward edge to dataset1.
        commands::archive_table(&h.table_repo, table2.id(), 2_500).await.unwrap();
        let dataset2 = project_workspace::load_table_as_dataset(&h.table_repo, &h.dataset_repo, &h.project_repo, project.id(), table2.id(), "reloaded".to_string(), 3_000).await.unwrap();

        let outcome = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Dataset(dataset2.id()), 4_000, "tester".to_string())
            .await
            .unwrap();
        let content = extract_content(&h, outcome).await;

        assert_eq!(content.archived_or_purged, vec![LineageNode::ImportedTable(table2.id())]);
        assert!(!content.reproducible);
        assert!(content.nodes.contains(&LineageNode::ImportedTable(table2.id())));
        // Stopped BEFORE reaching further back — dataset1/table1 never
        // explored, since table2's own backward edge was never followed.
        assert!(!content.nodes.contains(&LineageNode::Dataset(dataset1.id())), "traversal must not continue past an archived node");
        assert!(!content.nodes.contains(&LineageNode::ImportedTable(table1.id())));
    }

    /// A purged Table (distinct from Archived) triggers the same stop.
    #[tokio::test]
    async fn a_purged_table_also_stops_traversal_and_marks_the_graph_non_reproducible() {
        let h = Harness::new();
        let scratch = TempDir::new();
        let uri = write_csv(scratch.path(), "orders.csv", "id,amount\n1,10.5\n");
        let table = commands::import_table(&h.table_repo, &h.report_repo, &h.content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();
        commands::purge_table(&h.table_repo, table.id(), "retention policy".to_string(), 2_000).await.unwrap();

        let outcome = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Table(table.id()), 3_000, "tester".to_string())
            .await
            .unwrap();
        let content = extract_content(&h, outcome).await;

        assert_eq!(content.archived_or_purged, vec![LineageNode::ImportedTable(table.id())]);
        assert!(!content.reproducible);
    }

    /// The specific historical gap flagged since early in this project:
    /// is `export_dataset_as_table`'s back-reference to its source
    /// Dataset actually populated? Proven here directly against the
    /// real Table object, not asserted only via the lineage graph.
    #[tokio::test]
    async fn export_dataset_as_table_really_does_populate_the_source_dataset_back_reference() {
        let h = Harness::new();
        let scratch = TempDir::new();
        let uri = write_csv(scratch.path(), "orders.csv", "id,amount\n1,10.5\n");
        let table1 = commands::import_table(&h.table_repo, &h.report_repo, &h.content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();
        let project = project_workspace::create_project(&h.project_repo, "P".to_string(), 1_000).await.unwrap();
        let dataset = project_workspace::load_table_as_dataset(&h.table_repo, &h.dataset_repo, &h.project_repo, project.id(), table1.id(), "orders".to_string(), 1_500).await.unwrap();
        let exported = project_workspace::export_dataset_as_table(&h.dataset_repo, &h.project_repo, &h.table_repo, &h.report_repo, &h.content_store, dataset.id(), "exported".to_string(), 2_000, "tester".to_string())
            .await
            .unwrap();

        assert_eq!(exported.creation_source().source_dataset_id, Some(dataset.id()), "the field this task's Part B asked to check first — real and populated, not a continuing gap");

        // The lineage graph reflects it as a real edge, not a fabricated
        // one on top of an empty field.
        let outcome = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Table(exported.id()), 3_000, "tester".to_string())
            .await
            .unwrap();
        let content = extract_content(&h, outcome).await;
        assert!(content.edges.contains(&LineageEdge::ExportAsTable { dataset_id: dataset.id(), table_id: exported.id() }));
    }

    /// Part D: idempotent registration — regenerating lineage for
    /// unchanged underlying data returns the same `report_id`, never a
    /// duplicate.
    #[tokio::test]
    async fn generating_lineage_twice_for_unchanged_data_is_idempotent() {
        let h = Harness::new();
        let scratch = TempDir::new();
        let uri = write_csv(scratch.path(), "orders.csv", "id,amount\n1,10.5\n");
        let table = commands::import_table(&h.table_repo, &h.report_repo, &h.content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();

        let first = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Table(table.id()), 2_000, "tester".to_string())
            .await
            .unwrap();
        let RegistrationOutcome::Registered { report_id: first_id } = first else { panic!("expected Registered") };

        let second = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Table(table.id()), 5_000, "tester".to_string())
            .await
            .unwrap();
        assert_eq!(second, RegistrationOutcome::Idempotent { report_id: first_id }, "unchanged graph content must hit the idempotent path, never duplicate");
    }

    /// Audit #3 found Lineage had no kind-specific test proving what
    /// happens when its OWN report registration fails content
    /// validation — every other kind (Inspection/Validation/Analysis/
    /// Audit) already has one; this was inherited-by-assumption only.
    /// Mirrors `a_degraded_audit_report_registration_never_undoes_the_
    /// already_committed_transformation`'s exact mechanism
    /// (`InMemoryReportRepository::with_content_validation_failure()`).
    /// Note what this test deliberately does NOT do: it does not use a
    /// nonexistent root Table/Dataset id to trigger this. Read directly,
    /// `build_lineage_content` treats an unresolvable root/ancestor as
    /// `reproducible: false` honest content (the same pattern already
    /// covered by `an_archived_table_in_the_chain_stops_traversal_...`
    /// below) — the traversal still completes and the report still
    /// registers successfully. That's correct, existing behavior, not a
    /// gap: a missing reference is informative content, not a
    /// registration failure. The only real path to `Unavailable` is the
    /// registration layer itself, which is what this test exercises.
    #[tokio::test]
    async fn a_degraded_lineage_report_registration_is_surfaced_as_unavailable_never_silently_available() {
        let dir = TempDir::new();
        let content_store = ParquetContentStore::new(dir.path().join("content")).unwrap();
        let table_repo = InMemoryTableRepository::new();
        let report_repo = InMemoryReportRepository::with_content_validation_failure();
        let dataset_repo = InMemoryDatasetRepository::new();
        let project_repo = InMemoryProjectRepository::new();

        let uri = write_csv(dir.path(), "orders.csv", "id,amount\n1,10.5\n2,20.0\n");
        let table = commands::import_table(&table_repo, &report_repo, &content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();

        let outcome = commands::generate_lineage_report(&table_repo, &dataset_repo, &project_repo, &report_repo, LineageQueryObject::Table(table.id()), 2_000, "tester".to_string())
            .await
            .unwrap();
        let RegistrationOutcome::RegisteredButUnavailable { reason, .. } = outcome else { panic!("expected RegisteredButUnavailable, got {outcome:?}") };
        assert!(!reason.is_empty(), "a real reason, not a silent degradation");

        // Confirmed at the metadata level, not via `extract_content` —
        // content is genuinely never written to the content store on
        // this path (registration's own content-write step never runs).
        let reports = report_repo.list_by_kind(crate::types::common::ReportKind::Lineage).await.unwrap();
        assert_eq!(reports.len(), 1);
        let AnyReport::Lineage(lineage) = &reports[0] else { panic!("expected Lineage") };
        assert_eq!(lineage.report_state(), crate::types::report_registration::ReportState::Unavailable, "content validation failure must surface as degraded, never as success");
    }

    /// Updated for SPEC_DIVERGENCES.md#P-1 (conformed by this task): a
    /// transformation no longer mutates the queried Dataset in place, so
    /// "a real change produces a different report" is now demonstrated
    /// by querying the genuinely new output Dataset, not by re-querying
    /// the same id and hoping its content changed underneath. This test
    /// also directly proves the other half of the fix: the INPUT
    /// Dataset's own lineage graph is genuinely unchanged by a
    /// transformation that produced a new output Dataset instead of
    /// mutating it — re-querying it must still be idempotent with the
    /// very first call. This would have FAILED before the fix (the
    /// transformation used to mutate `dataset` itself, so its own graph
    /// WOULD have changed, and `transformed.id() == dataset.id()` would
    /// have held instead of differing).
    #[tokio::test]
    async fn generating_lineage_after_a_real_transformation_leaves_the_input_datasets_own_graph_unchanged() {
        let h = Harness::new();
        let scratch = TempDir::new();
        let uri = write_csv(scratch.path(), "orders.csv", "id,amount\n1,10.5\n2,20.0\n");
        let table1 = commands::import_table(&h.table_repo, &h.report_repo, &h.content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();
        let project = project_workspace::create_project(&h.project_repo, "P".to_string(), 1_000).await.unwrap();
        let dataset = project_workspace::load_table_as_dataset(&h.table_repo, &h.dataset_repo, &h.project_repo, project.id(), table1.id(), "orders".to_string(), 1_500).await.unwrap();

        let first = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Dataset(dataset.id()), 2_000, "tester".to_string())
            .await
            .unwrap();
        let RegistrationOutcome::Registered { report_id: first_id } = first else { panic!("expected Registered") };

        let transformed = project_workspace::run_transformation(&h.dataset_repo, &h.project_repo, &h.report_repo, &h.content_store, dataset.id(), vec![TransformationOperation::DropColumns { columns: vec!["amount".to_string()] }], 3_000, "tester".to_string())
            .await
            .unwrap();
        assert_ne!(transformed.id(), dataset.id(), "a transformation now produces a genuinely new output Dataset, never the same id");

        // The genuinely new, different Dataset gets its own, different report.
        let second = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Dataset(transformed.id()), 4_000, "tester".to_string())
            .await
            .unwrap();
        let RegistrationOutcome::Registered { report_id: second_id } = second else { panic!("expected a fresh Registered outcome for the genuinely new Dataset") };
        assert_ne!(first_id, second_id);

        // The ORIGINAL Dataset's own lineage graph never changed — the
        // direct proof that the transformation left it untouched.
        let first_again = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Dataset(dataset.id()), 5_000, "tester".to_string())
            .await
            .unwrap();
        assert_eq!(first_again, RegistrationOutcome::Idempotent { report_id: first_id }, "the input Dataset's own graph is genuinely unchanged by a transformation that produced a new output Dataset instead of mutating it");
    }

    /// `LineageEdge::RecipeApplied` is kept in the type (matching the
    /// requested edge vocabulary) but is still never constructed by the
    /// real traversal — see `LineageEdge`'s own doc comment for why
    /// (SPEC_DIVERGENCES.md#P-1 made the blocking premise false, but
    /// actually constructing this edge is a separate design decision
    /// this task does not make). Updated for the real new-output-Dataset
    /// behavior (SPEC_DIVERGENCES.md#P-1): `apply_recipe_to_dataset` now
    /// returns a genuinely new Dataset, so lineage must be queried from
    /// THAT id, not the pre-recipe one, to see what the recipe produced.
    #[tokio::test]
    async fn applying_a_recipe_never_produces_a_recipe_applied_edge_only_transformation_run() {
        let h = Harness::new();
        let scratch = TempDir::new();
        let uri = write_csv(scratch.path(), "orders.csv", "id,amount\n1,10.5\n2,20.0\n");
        let table1 = commands::import_table(&h.table_repo, &h.report_repo, &h.content_store, ImportSource { uri }, 1_000, "tester".to_string()).await.unwrap();
        let project = project_workspace::create_project(&h.project_repo, "P".to_string(), 1_000).await.unwrap();
        let dataset = project_workspace::load_table_as_dataset(&h.table_repo, &h.dataset_repo, &h.project_repo, project.id(), table1.id(), "orders".to_string(), 1_500).await.unwrap();

        // A real, Active Recipe Version — hand-built here (bypassing
        // Promote/Duplicate, which are proven separately in
        // `project_workspace_tests.rs`) since this test's own concern is
        // the Lineage edge the resulting execution produces, not the
        // authoring path that got the Recipe there.
        let step = RecipeStep::new(0, true, vec!["primary_dataset".to_string()], Some("primary_output".to_string()), TransformationOperation::DropColumns { columns: vec!["amount".to_string()] });
        let binding = DatasetBinding { binding_name: "primary_dataset".to_string(), binding_role: "main_input".to_string(), required: true };
        let version = RecipeVersion::new(Uuid::new_v4(), "0.1.0".to_string(), 1_900, "tester".to_string(), "init".to_string(), vec![step], vec![binding], "hash".to_string());
        let version_id = version.recipe_version_id();
        let mut recipe = Recipe::new(Uuid::new_v4(), "R".to_string(), Uuid::new_v4(), project.id(), 1_900, "tester".to_string(), vec![], String::new(), version);
        recipe.validate_version_definition(version_id).unwrap();
        recipe.activate_version(version_id, 1_900, "tester".to_string()).unwrap();
        h.knowledge_repo.store_recipe(recipe.clone()).await.unwrap();

        let recipe_output = project_workspace::apply_recipe_to_dataset(&h.dataset_repo, &h.project_repo, &h.knowledge_repo, &h.report_repo, &h.content_store, dataset.id(), recipe.id(), version_id, 2_000, "tester".to_string()).await.unwrap();
        assert_ne!(recipe_output.id(), dataset.id(), "a real new output Dataset, not the mutated original");

        let outcome = commands::generate_lineage_report(&h.table_repo, &h.dataset_repo, &h.project_repo, &h.report_repo, LineageQueryObject::Dataset(recipe_output.id()), 3_000, "tester".to_string())
            .await
            .unwrap();
        let content = extract_content(&h, outcome).await;

        assert!(!content.edges.iter().any(|e| matches!(e, LineageEdge::RecipeApplied { .. })), "no code path constructs this edge — must never be fabricated, even though real recipe_id + a real second DatasetId both now exist");
        assert!(content.edges.iter().any(|e| matches!(e, LineageEdge::TransformationRun { dataset_id, .. } if *dataset_id == recipe_output.id())), "the real, honest classification of what happened, tagged with the real output Dataset");
        // Phase 2 item 1 fix: a recipe-driven transformation output must
        // not also surface as DatasetDuplicated, for the same reason as
        // the plain-transformation case above.
        assert!(
            !content.edges.iter().any(|e| matches!(e, LineageEdge::DatasetDuplicated { from_dataset_id, to_dataset_id } if *from_dataset_id == dataset.id() && *to_dataset_id == recipe_output.id())),
            "a recipe-produced output must not also be labelled DatasetDuplicated: {:?}",
            content.edges
        );
    }

    /// INV-015: `LineageReport::new` is constructed in exactly the two
    /// places every OTHER report kind's own object is also legitimately
    /// constructed in — `engines/report.rs` (the Report Engine, which
    /// builds the pre-registration draft from already-queried content)
    /// and `repositories/report_repository.rs` (the registration
    /// algorithm, which alone re-constructs the final, state-transitioned
    /// object — `Registered`/`Available`/`Unavailable` — per B.3; see
    /// `register_inspection_report`'s identical shape). No workspace or
    /// command assembles a `LineageReport` independently of that
    /// established two-step pattern.
    #[test]
    fn lineage_report_is_only_ever_constructed_by_the_report_engine_and_its_registration_algorithm() {
        fn visit(dir: &std::path::Path, hits: &mut Vec<String>) {
            for entry in std::fs::read_dir(dir).expect("directory must exist") {
                let path = entry.expect("readable directory entry").path();
                if path.is_dir() {
                    visit(&path, hits);
                    continue;
                }
                if path.extension().and_then(|e| e.to_str()) != Some("rs") {
                    continue;
                }
                let name = path.file_name().and_then(|n| n.to_str()).unwrap_or("");
                if name.ends_with("_tests.rs") || name == "report_lineage.rs" {
                    // The type's own constructor definition, and this
                    // test file itself, are not call sites.
                    continue;
                }
                let source = std::fs::read_to_string(&path).unwrap();
                if source.contains("LineageReport::new(") {
                    hits.push(path.display().to_string());
                }
            }
        }

        let src_dir = concat!(env!("CARGO_MANIFEST_DIR"), "/src");
        let mut hits = Vec::new();
        visit(std::path::Path::new(src_dir), &mut hits);
        hits.sort();
        let mut expected = vec![
            concat!(env!("CARGO_MANIFEST_DIR"), "/src/engines/report.rs").to_string(),
            concat!(env!("CARGO_MANIFEST_DIR"), "/src/repositories/report_repository.rs").to_string(),
        ];
        expected.sort();
        assert_eq!(hits, expected, "exactly these two legitimate call sites (Report Engine + its registration algorithm) — got {hits:?}");
    }
}
