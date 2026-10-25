//! The Report Viewer task's own backend piece: `commands::open_report`,
//! the one command every Report Viewer instance calls regardless of
//! which workspace opened it. Exercised against a real import-produced
//! Inspection report — not a synthetic fixture — since the whole point
//! is proving actual content is readable back, not just that the
//! command signature compiles.

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use uuid::Uuid;

    use crate::commands::{self, ImportSource};
    use crate::repositories::report_repository::testing::InMemoryReportRepository;
    use crate::repositories::table_repository::testing::InMemoryTableRepository;
    use crate::repositories::{AnyReport, ArchiveOutcome, ParquetContentStore, ReportRepository, RestoreOutcome};

    struct TempDir(PathBuf);
    impl TempDir {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("nikti-report-viewer-test-{}", Uuid::new_v4()));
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

    #[tokio::test]
    async fn open_report_resolves_the_real_content_of_the_automatic_inspection_report_from_import() {
        let dir = TempDir::new();
        let content_store = ParquetContentStore::new(dir.path().join("content")).unwrap();
        let table_repo = InMemoryTableRepository::new();
        let report_repo = InMemoryReportRepository::new();

        let csv_path = dir.path().join("orders.csv");
        fs::write(&csv_path, "id,amount\n1,10.5\n2,20.0\n").unwrap();
        let table = commands::import_table(&table_repo, &report_repo, &content_store, ImportSource { uri: csv_path.display().to_string() }, 1_000, "tester".to_string())
            .await
            .unwrap();

        let reports = commands::open_table_reports(&report_repo, table.id()).await.unwrap();
        assert_eq!(reports.len(), 1, "the automatic Inspection report from import");
        let AnyReport::Inspection(inspection) = &reports[0] else { panic!("expected an Inspection report") };
        let report_id = inspection.report_id();

        let opened = commands::open_report(&report_repo, report_id, true).await.unwrap();
        let AnyReport::Inspection(opened_report) = &opened.report else { panic!("expected Inspection") };
        assert_eq!(opened_report.report_id(), report_id);
        // Real content, not a placeholder — the same content_ref the
        // metadata carries really does resolve to real, parseable JSON.
        assert!(opened.content.is_object(), "real parsed JSON content, not a stub value");
        assert!(!opened.content.as_object().unwrap().is_empty());
    }

    #[tokio::test]
    async fn open_report_rejects_an_unknown_report_id_rather_than_fabricating_empty_content() {
        let report_repo = InMemoryReportRepository::new();
        let err = commands::open_report(&report_repo, Uuid::new_v4(), true).await;
        assert!(err.is_err());
    }

    /// SPEC_DIVERGENCES.md#RR-1, conformed by the Phase 1 task:
    /// REPORT_REPOSITORY_DESIGN_SPEC.md §4.14/Freeze Rule 22 — "`registered`
    /// Reports cannot be opened." A `Registered` report (reachable for
    /// real via an index-write failure, `CoreOutcome::StaysRegistered` —
    /// confirmed to still have fully fetchable content, since
    /// `run_registration_core` writes to the content store before that
    /// check) must be rejected, not silently opened.
    #[tokio::test]
    async fn open_report_rejects_a_registered_report_distinct_from_not_found() {
        let dir = TempDir::new();
        let content_store = ParquetContentStore::new(dir.path().join("content")).unwrap();
        let table_repo = InMemoryTableRepository::new();
        let report_repo = InMemoryReportRepository::with_index_write_failure();

        let csv_path = dir.path().join("orders.csv");
        fs::write(&csv_path, "id,amount\n1,10.5\n2,20.0\n").unwrap();
        commands::import_table(&table_repo, &report_repo, &content_store, ImportSource { uri: csv_path.display().to_string() }, 1_000, "tester".to_string())
            .await
            .unwrap();

        let reports = report_repo.list_by_kind(crate::types::common::ReportKind::Inspection).await.unwrap();
        assert_eq!(reports.len(), 1);
        let AnyReport::Inspection(inspection) = &reports[0] else { panic!("expected Inspection") };
        assert_eq!(inspection.report_state(), crate::types::report_registration::ReportState::Registered, "precondition: an index-write failure must leave the report Registered, not Available");

        let err = commands::open_report(&report_repo, inspection.report_id(), true).await;
        match err {
            Err(crate::commands::CommandError::ReportNotOpenable { report_id, state }) => {
                assert_eq!(report_id, inspection.report_id());
                assert_eq!(state, crate::types::report_registration::ReportState::Registered);
            }
            other => panic!("expected ReportNotOpenable, got {other:?}"),
        }
    }

    /// Same rule, the other real non-Available state: `Unavailable`
    /// (content validation failure at registration).
    #[tokio::test]
    async fn open_report_rejects_an_unavailable_report() {
        let dir = TempDir::new();
        let content_store = ParquetContentStore::new(dir.path().join("content")).unwrap();
        let table_repo = InMemoryTableRepository::new();
        let report_repo = InMemoryReportRepository::with_content_validation_failure();

        let csv_path = dir.path().join("orders.csv");
        fs::write(&csv_path, "id,amount\n1,10.5\n2,20.0\n").unwrap();
        commands::import_table(&table_repo, &report_repo, &content_store, ImportSource { uri: csv_path.display().to_string() }, 1_000, "tester".to_string())
            .await
            .unwrap();

        let reports = report_repo.list_by_kind(crate::types::common::ReportKind::Inspection).await.unwrap();
        let AnyReport::Inspection(inspection) = &reports[0] else { panic!("expected Inspection") };
        assert_eq!(inspection.report_state(), crate::types::report_registration::ReportState::Unavailable, "precondition");

        let err = commands::open_report(&report_repo, inspection.report_id(), true).await;
        assert!(matches!(err, Err(crate::commands::CommandError::ReportNotOpenable { state: crate::types::report_registration::ReportState::Unavailable, .. })), "got {err:?}");
    }

    async fn import_and_get_inspection_report(report_repo: &InMemoryReportRepository) -> AnyReport {
        let dir = TempDir::new();
        let content_store = ParquetContentStore::new(dir.path().join("content")).unwrap();
        let table_repo = InMemoryTableRepository::new();
        let csv_path = dir.path().join("orders.csv");
        fs::write(&csv_path, "id,amount\n1,10.5\n2,20.0\n").unwrap();
        commands::import_table(&table_repo, report_repo, &content_store, ImportSource { uri: csv_path.display().to_string() }, 1_000, "tester".to_string())
            .await
            .unwrap();
        let reports = report_repo.list_by_kind(crate::types::common::ReportKind::Inspection).await.unwrap();
        reports.into_iter().next().unwrap()
    }

    /// Phase 2 item 3 (SPEC_DIVERGENCES.md#RR-2): REPORT_REPOSITORY_DESIGN_SPEC.md
    /// §7.4/§7.10 — `available -> archived` is real, never touches
    /// content, and is reflected by `report_state()` plus the new
    /// `archived_at`/`archived_by` governed fields (§7.3).
    ///
    /// Phase 3 item 3: calls `report_repo.archive_report` directly — the
    /// repository function itself is untouched and this test proves it
    /// still is — rather than through `commands::archive_report`, which
    /// is now gated off entirely (see the dedicated gate tests below).
    #[tokio::test]
    async fn archive_report_transitions_available_to_archived_without_touching_content() {
        let report_repo = InMemoryReportRepository::new();
        let AnyReport::Inspection(inspection) = import_and_get_inspection_report(&report_repo).await else { panic!("expected Inspection") };
        let report_id = inspection.report_id();
        let original_content_hash = inspection.content_hash().to_string();

        let outcome = report_repo.archive_report(report_id, 5_000, "governance_actor".to_string(), Some("no longer needed".to_string())).await.unwrap();
        assert_eq!(outcome, ArchiveOutcome::Archived);

        let AnyReport::Inspection(archived) = report_repo.get(report_id).await.unwrap().unwrap() else { panic!("expected Inspection") };
        assert_eq!(archived.report_state(), crate::types::report_registration::ReportState::Archived);
        assert_eq!(archived.archived_at(), Some(5_000));
        assert_eq!(archived.archived_by(), Some("governance_actor"));
        assert_eq!(archived.archive_reason(), Some("no longer needed"));
        // Freeze rule: archiving must never alter report content.
        assert_eq!(archived.content_hash(), original_content_hash);
        assert_eq!(archived.content_ref(), inspection.content_ref());
    }

    /// §7.4: the only allowed transition INTO `archived` is from
    /// `available` — attempting to archive a `Registered` report (not
    /// yet available) must be rejected, not silently accepted.
    #[tokio::test]
    async fn archive_report_rejects_a_report_that_is_not_available() {
        let report_repo = InMemoryReportRepository::with_index_write_failure();
        let AnyReport::Inspection(inspection) = import_and_get_inspection_report(&report_repo).await else { panic!("expected Inspection") };
        assert_eq!(inspection.report_state(), crate::types::report_registration::ReportState::Registered, "precondition");

        let outcome = report_repo.archive_report(inspection.report_id(), 5_000, "actor".to_string(), None).await.unwrap();
        assert_eq!(outcome, ArchiveOutcome::NotAvailable(crate::types::report_registration::ReportState::Registered));
    }

    /// §7.10/Amendment 13: an Archived Report may open read-only only if
    /// product policy allows it — this is the `archived_open_policy`
    /// gate, same concept already established for Tables
    /// (`open_table_readonly`). `open_report` is unaffected by Phase 3
    /// item 3's gate (only `archive_report`/`restore_report` are gated);
    /// archiving here goes through the repository directly, since
    /// `commands::archive_report` can no longer do it.
    #[tokio::test]
    async fn open_report_allows_archived_only_when_policy_allows_it() {
        let report_repo = InMemoryReportRepository::new();
        let AnyReport::Inspection(inspection) = import_and_get_inspection_report(&report_repo).await else { panic!("expected Inspection") };
        let report_id = inspection.report_id();
        report_repo.archive_report(report_id, 5_000, "actor".to_string(), None).await.unwrap();

        let denied = commands::open_report(&report_repo, report_id, false).await;
        assert!(matches!(denied, Err(crate::commands::CommandError::ReportNotOpenable { state: crate::types::report_registration::ReportState::Archived, .. })), "got {denied:?}");

        let allowed = commands::open_report(&report_repo, report_id, true).await.unwrap();
        assert!(allowed.content.is_object(), "real content, still readable while archived");
    }

    /// §7.4: `archived -> available` restore, via the repository
    /// function directly (Phase 3 item 3: `commands::restore_report` no
    /// longer reaches it at all).
    #[tokio::test]
    async fn restore_report_transitions_archived_back_to_available() {
        let report_repo = InMemoryReportRepository::new();
        let AnyReport::Inspection(inspection) = import_and_get_inspection_report(&report_repo).await else { panic!("expected Inspection") };
        let report_id = inspection.report_id();
        report_repo.archive_report(report_id, 5_000, "actor".to_string(), None).await.unwrap();

        let outcome = report_repo.restore_report(report_id).await.unwrap();
        assert_eq!(outcome, RestoreOutcome::Restored);
        let AnyReport::Inspection(restored) = report_repo.get(report_id).await.unwrap().unwrap() else { panic!("expected Inspection") };
        assert_eq!(restored.report_state(), crate::types::report_registration::ReportState::Available);
        // Normal open works again, no policy needed now.
        commands::open_report(&report_repo, report_id, false).await.unwrap();
    }

    /// §7.4: restore only applies to a Report that is actually `Archived`
    /// — calling it on an `Available` report must be rejected, not
    /// treated as a no-op success.
    #[tokio::test]
    async fn restore_report_rejects_a_report_that_is_not_archived() {
        let report_repo = InMemoryReportRepository::new();
        let AnyReport::Inspection(inspection) = import_and_get_inspection_report(&report_repo).await else { panic!("expected Inspection") };
        let outcome = report_repo.restore_report(inspection.report_id()).await.unwrap();
        assert_eq!(outcome, RestoreOutcome::NotArchived(crate::types::report_registration::ReportState::Available));
    }

    /// §1.8 ("archived: Preserved but hidden from default views") and
    /// §4.9 (Archived Reports View): the two search/visibility effects
    /// this task names, each as a real, separate filter.
    #[tokio::test]
    async fn archiving_hides_a_report_from_the_default_visible_view_and_surfaces_it_in_the_archived_view() {
        let report_repo = InMemoryReportRepository::new();
        let AnyReport::Inspection(inspection) = import_and_get_inspection_report(&report_repo).await else { panic!("expected Inspection") };
        let report_id = inspection.report_id();

        let visible_before = commands::list_visible_reports(&report_repo, crate::types::common::ReportKind::Inspection).await.unwrap();
        assert!(visible_before.iter().any(|r| matches!(r, AnyReport::Inspection(r) if r.report_id() == report_id)), "an Available report must appear in the default view");
        let archived_before = commands::list_archived_reports(&report_repo, crate::types::common::ReportKind::Inspection).await.unwrap();
        assert!(archived_before.is_empty(), "nothing archived yet");

        report_repo.archive_report(report_id, 5_000, "actor".to_string(), None).await.unwrap();

        let visible_after = commands::list_visible_reports(&report_repo, crate::types::common::ReportKind::Inspection).await.unwrap();
        assert!(!visible_after.iter().any(|r| matches!(r, AnyReport::Inspection(r) if r.report_id() == report_id)), "archived reports must be hidden from the default view per §1.8");
        let archived_after = commands::list_archived_reports(&report_repo, crate::types::common::ReportKind::Inspection).await.unwrap();
        assert!(archived_after.iter().any(|r| matches!(r, AnyReport::Inspection(r) if r.report_id() == report_id)), "the Archived Reports view per §4.9 must surface it");

        // list_by_kind itself is untouched — still the generic "every
        // report of this kind regardless of state" primitive other
        // callers (e.g. Lineage attachment) rely on.
        let all = report_repo.list_by_kind(crate::types::common::ReportKind::Inspection).await.unwrap();
        assert!(all.iter().any(|r| matches!(r, AnyReport::Inspection(r) if r.report_id() == report_id)), "list_by_kind must still see it — archiving preserves, never deletes, evidence");
    }

    /// Phase 3 item 3 (SPEC_DIVERGENCES.md, this task's own entry):
    /// `archive_report`/`restore_report` are reachable from a registered
    /// Tauri command (`ipc_commands::archive_report`/`restore_report`,
    /// `main.rs`'s handler list) with no UI action wired to either yet —
    /// but "no UI yet" is not a safety guarantee, and the moment one is
    /// added without this gap being noticed, a real archive/restore
    /// could happen with zero audit trail (REPORT_REPOSITORY_DESIGN_SPEC.md
    /// §7.8's Atomic/Durable Audit Rule: "do not apply archive, restore,
    /// mark unavailable or mark available without durable audit
    /// coverage"). Gated here at the one real choke point every caller
    /// — Tauri or any future internal one — must go through.
    #[tokio::test]
    async fn archive_report_command_is_gated_until_the_governance_audit_system_exists() {
        let report_repo = InMemoryReportRepository::new();
        let AnyReport::Inspection(inspection) = import_and_get_inspection_report(&report_repo).await else { panic!("expected Inspection") };
        let report_id = inspection.report_id();
        assert_eq!(inspection.report_state(), crate::types::report_registration::ReportState::Available, "precondition: a state the repository function would otherwise happily archive");

        let err = commands::archive_report(&report_repo, report_id, 5_000, "actor".to_string(), None).await;
        assert!(matches!(err, Err(crate::commands::CommandError::ReportGovernanceAuditNotImplemented { report_id: id }) if id == report_id), "got {err:?}");

        // The real proof: the repository was never actually touched —
        // the report is still Available, not silently archived anyway.
        let AnyReport::Inspection(unchanged) = report_repo.get(report_id).await.unwrap().unwrap() else { panic!("expected Inspection") };
        assert_eq!(unchanged.report_state(), crate::types::report_registration::ReportState::Available, "the gate must block the call before the repository is ever reached");
    }

    /// Same gate, the restore direction — proven against a Report that
    /// genuinely IS Archived (set up directly through the repository,
    /// since `commands::archive_report` can't do it anymore either), so
    /// this is not just "it errors on an ineligible report" but "it
    /// errors even when the repository function would have succeeded."
    #[tokio::test]
    async fn restore_report_command_is_gated_until_the_governance_audit_system_exists() {
        let report_repo = InMemoryReportRepository::new();
        let AnyReport::Inspection(inspection) = import_and_get_inspection_report(&report_repo).await else { panic!("expected Inspection") };
        let report_id = inspection.report_id();
        report_repo.archive_report(report_id, 5_000, "actor".to_string(), None).await.unwrap();
        let AnyReport::Inspection(precondition) = report_repo.get(report_id).await.unwrap().unwrap() else { panic!("expected Inspection") };
        assert_eq!(precondition.report_state(), crate::types::report_registration::ReportState::Archived, "precondition");

        let err = commands::restore_report(&report_repo, report_id, true).await;
        assert!(matches!(err, Err(crate::commands::CommandError::ReportGovernanceAuditNotImplemented { report_id: id }) if id == report_id), "got {err:?}");

        let AnyReport::Inspection(unchanged) = report_repo.get(report_id).await.unwrap().unwrap() else { panic!("expected Inspection") };
        assert_eq!(unchanged.report_state(), crate::types::report_registration::ReportState::Archived, "the gate must block the call before the repository is ever reached, even though archived_open_policy is true");
    }
}
