//! Stage 2A item 2: proves each of the 8 commands that used to `todo!()`
//! (see `sweep_wiring_tests.rs`'s now-empty `ALLOWED_TODO_COMMANDS`) now
//! returns `CommandError::NotImplemented` instead of panicking. Each test
//! calls the real command with throwaway ids — a panic would fail the
//! whole test binary (not just this test), so "the test function returns
//! normally and the result is `Err(NotImplemented { .. })`" is already
//! proof the panic is gone; the feature/reason message is asserted too so
//! the error stays specific, not a generic catch-all.
//!
//! Failing-before (captured by reverting one line per function back to
//! `todo!()` and re-running): every one of these tests panicked with
//! `not yet implemented`, e.g. for `inspect_table`:
//! `thread '...inspect_table_returns_a_typed_not_implemented_error_never_panics' panicked at crates/nikti-core/src/commands/commands.rs:559:9: not yet implemented`
//! — and the same for the other 7, each at its own line. Restored and
//! re-run: all pass.

#[cfg(test)]
mod tests {
    use uuid::Uuid;

    use crate::commands::{self, CommandError};
    use crate::sidecar::ComputeBackend;
    use crate::types::TransformationOperation;

    fn assert_not_implemented<T: std::fmt::Debug>(result: Result<T, CommandError>, expected_feature_substring: &str) {
        match result {
            Err(CommandError::NotImplemented { feature, reason }) => {
                assert!(feature.contains(expected_feature_substring), "feature `{feature}` should mention `{expected_feature_substring}`");
                assert!(!reason.is_empty(), "reason must never be empty — an unmet precondition always gets a real explanation (Rule 9)");
            }
            other => panic!("expected CommandError::NotImplemented, got {other:?}"),
        }
    }

    #[tokio::test]
    async fn open_table_returns_a_typed_not_implemented_error_never_panics() {
        let result = commands::open_table(Uuid::new_v4()).await;
        assert_not_implemented(result, "open_table");
    }

    #[tokio::test]
    async fn inspect_table_returns_a_typed_not_implemented_error_never_panics() {
        let result = commands::inspect_table(Uuid::new_v4()).await;
        assert_not_implemented(result, "route_inspection");
    }

    #[tokio::test]
    async fn validate_table_returns_a_typed_not_implemented_error_never_panics() {
        let result = commands::validate_table(Uuid::new_v4(), Uuid::new_v4()).await;
        assert_not_implemented(result, "validate_table");
    }

    #[tokio::test]
    async fn analyse_native_returns_a_typed_not_implemented_error_never_panics() {
        let result = commands::analyse_native(Uuid::new_v4(), Uuid::new_v4()).await;
        assert_not_implemented(result, "analyse_native");
    }

    #[tokio::test]
    async fn analyse_python_returns_a_typed_not_implemented_error_never_panics() {
        let result = commands::analyse_python(Uuid::new_v4(), Uuid::new_v4(), ComputeBackend::Native).await;
        assert_not_implemented(result, "analyse_python");
    }

    #[tokio::test]
    async fn transform_dataset_many_returns_a_typed_not_implemented_error_never_panics() {
        let operation = TransformationOperation::DropColumns { columns: vec!["amount".to_string()] };
        let result = commands::transform_dataset_many(vec![Uuid::new_v4(), Uuid::new_v4()], operation).await;
        assert_not_implemented(result, "transform_dataset_many");
    }

    #[tokio::test]
    async fn promote_recipe_returns_a_typed_not_implemented_error_never_panics() {
        let result = commands::promote_recipe(Uuid::new_v4()).await;
        assert_not_implemented(result, "promote_to_recipe");
    }

    #[tokio::test]
    async fn create_dataset_returns_a_typed_not_implemented_error_never_panics() {
        let result = commands::create_dataset(Uuid::new_v4(), None, "untitled".to_string()).await;
        assert_not_implemented(result, "create_dataset");
    }
}
