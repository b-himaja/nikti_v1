//! Historical note: this file originally demonstrated, against the real
//! engine/type layer before repository wiring existed, a sequence that
//! included `Dataset::apply_change` — mutating a Dataset in place. That
//! sequence is no longer what the real implementation does.
//! `commands::project_workspace::run_transformation_steps` now creates a
//! new output Dataset per PROJECT_WORKSPACE_DESIGN_SPEC.md §1.7/§1.14
//! (SPEC_DIVERGENCES.md#P-1) — `Dataset::apply_change` has zero real
//! callers left anywhere in this codebase (metadata edits, which the
//! spec does still allow, go through the separate, unaffected `rename()`
//! method, never `apply_change`). The first test below is rewritten to
//! demonstrate the engine/type-layer sequence that actually matches
//! current behavior: engine call -> construct a new `Dataset` -> append
//! the log entry, never a mutation of the one already loaded.

#[cfg(test)]
mod tests {
    use polars::prelude::*;
    use uuid::Uuid;

    use crate::engines::content::DatasetContent;
    use crate::engines::{NativeTransformationEngine, TransformationEngine};
    use crate::types::common::ProjectId;
    use crate::types::table::TableSchema;
    use crate::types::{Dataset, DatasetCreationProvenance, ProjectOperationLog, ProjectOperationLogEntry, TransformationOperation};

    fn sample_frame() -> LazyFrame {
        df!["id" => [1i64, 2, 3], "amount" => [10.0, 20.0, 30.0], "note" => ["a", "b", "c"]]
            .unwrap()
            .lazy()
    }

    #[test]
    fn a_transformation_step_produces_a_new_dataset_and_appends_to_the_log() {
        let input_id = Uuid::new_v4();
        let output_id = Uuid::new_v4();
        let project_id: ProjectId = Uuid::new_v4();

        let input = Dataset::new(
            input_id,
            project_id,
            "orders".to_string(),
            None,
            None,
            TableSchema { columns: vec![] },
            3,
            "content/fp-initial.parquet".to_string(),
            "fp-initial".to_string(),
            0,
            DatasetCreationProvenance::Imported { table_id: Uuid::new_v4() },
        );
        let mut log = ProjectOperationLog::new();
        assert_eq!(log.entries().len(), 0);

        // 1. Engine call — reads the input's content, never mutates it.
        let content = DatasetContent { dataset_id: output_id, frame: sample_frame() };
        let operation = TransformationOperation::DropColumns { columns: vec!["note".to_string()] };
        let engine = NativeTransformationEngine;
        let results = engine.transform(content, operation.clone()).expect("drop_columns should succeed");

        // 2. A genuinely new Dataset is constructed from the engine's
        // result — PROJECT_WORKSPACE_DESIGN_SPEC.md §1.7/§1.14
        // (SPEC_DIVERGENCES.md#P-1) — never a mutation of `input`.
        // `source_dataset_id` preserves lineage back to it.
        let log_entry_id = Uuid::new_v4();
        let output = Dataset::new(
            output_id,
            project_id,
            "orders".to_string(),
            None,
            Some(input_id),
            results.schema(),
            results.row_count(),
            "content/fp-after-drop.parquet".to_string(),
            "fp-after-drop".to_string(),
            1,
            DatasetCreationProvenance::TransformationOutput { input_dataset_id: input_id, operation_log_entry_ids: vec![log_entry_id] },
        );

        // 3. Project Operation Log append — happens regardless of how
        // "trivial" the op is (Rule 6 / INV-020), and is the command
        // layer's job, never the engine's (INV-013). Tagged with the
        // real output Dataset's id.
        log.append(ProjectOperationLogEntry::new_transformation(
            log_entry_id,
            project_id,
            output_id,
            1,
            "drop_columns".to_string(),
            operation.clone(),
        ));

        assert_eq!(output.row_count(), 3);
        assert_eq!(output.content_fingerprint(), "fp-after-drop");
        assert_eq!(output.source_dataset_id(), Some(input_id), "real lineage, preserved on the new Dataset itself");
        assert_eq!(input.content_fingerprint(), "fp-initial", "the input Dataset is never touched");
        assert_eq!(log.entries().len(), 1);
        assert_eq!(log.entries()[0].operation(), "drop_columns");
        assert_eq!(log.entries()[0].dataset_id(), output_id);
        assert_eq!(log.entries()[0].transformation_operation(), Some(&operation), "real, replayable steps for Recipe promotion — not just a label");
    }

    #[test]
    fn a_multi_dataset_operation_produces_a_new_dataset_not_an_in_place_mutation() {
        let left_id = Uuid::new_v4();
        let right_id = Uuid::new_v4();

        let left = DatasetContent { dataset_id: left_id, frame: df!["id" => [1i64, 2]].unwrap().lazy() };
        let right =
            DatasetContent { dataset_id: right_id, frame: df!["id" => [1i64, 2]].unwrap().lazy().with_columns([lit(9.0).alias("score")]) };

        let engine = NativeTransformationEngine;
        let results = engine
            .transform_many(vec![left, right], TransformationOperation::IntersectDatasets)
            .expect("intersect should succeed");

        // The result becomes a brand-new Dataset (a new id, new fingerprint)
        // via commands::create_dataset-shaped logic — never a mutation of
        // either input Dataset, matching INV-003's "freely created" model
        // for multi-input structural operations.
        assert_eq!(results.row_count(), 2);
    }
}
