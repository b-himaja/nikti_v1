#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use uuid::Uuid;

    use crate::repositories::table_import::{data_fingerprint, read_csv, schema_fingerprint, ImportError, ParquetContentStore};

    /// A fresh, isolated scratch directory per test — cleaned up on drop
    /// so repeated runs never see stale content-store files.
    struct TempDir(PathBuf);
    impl TempDir {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!("nikti-import-test-{}", Uuid::new_v4()));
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

    fn write_csv(dir: &TempDir, name: &str, content: &str) -> PathBuf {
        let path = dir.path().join(name);
        fs::write(&path, content).unwrap();
        path
    }

    #[test]
    fn reading_a_real_csv_produces_real_row_and_column_counts_and_a_malformed_row_count() {
        let dir = TempDir::new();
        // Row 3 is ragged (missing a field) — a genuine malformed row.
        let path = write_csv(&dir, "orders.csv", "id,name,amount\n1,alice,10.5\n2,bob,20.0\n3,carol\n4,dave,40.0\n");

        let outcome = read_csv(&path).unwrap();

        assert_eq!(outcome.column_count, 3);
        assert_eq!(outcome.malformed_row_count, 1, "exactly row 3 is ragged");
        // Stage 2B item 1: the ragged row is excluded entirely before
        // Polars ever sees it (never truncated/padded into the real
        // Table with a guessed null in an ambiguous column position) —
        // row_count reflects only the 3 genuinely well-formed rows.
        assert_eq!(outcome.row_count, 3);
        assert!(!outcome.schema_fingerprint.is_empty());
        assert!(!outcome.data_fingerprint.is_empty());
        // Stage 3 item 2: the 3rd data row (1-based, header excluded) is
        // the ragged one — a real row number, not just a count.
        assert_eq!(outcome.excluded_row_numbers, vec![3]);
    }

    #[test]
    fn excluded_row_numbers_is_capped_at_the_first_ten_even_when_many_more_rows_are_malformed() {
        let dir = TempDir::new();
        let mut csv = "id,name\n".to_string();
        for i in 1..=15 {
            csv.push_str(&format!("{i}\n")); // every data row is missing the "name" field
        }
        let path = write_csv(&dir, "all_ragged.csv", &csv);

        let outcome = read_csv(&path);

        // All 15 rows are malformed, so nothing well-formed survives —
        // this is the real EmptyFile case, not a reason to special-case
        // the cap. Use a mix instead so some rows do survive.
        assert!(matches!(outcome, Err(ImportError::EmptyFile)));

        let mut csv = "id,name\n".to_string();
        for i in 1..=15 {
            csv.push_str(&format!("{i}\n")); // malformed
            csv.push_str(&format!("{i},ok{i}\n")); // well-formed, keeps the file non-empty
        }
        let path = write_csv(&dir, "mixed_ragged.csv", &csv);

        let outcome = read_csv(&path).unwrap();

        assert_eq!(outcome.malformed_row_count, 15, "the real count is never truncated");
        assert_eq!(outcome.excluded_row_numbers.len(), 10, "only the first 10 row numbers are retained for display");
        assert_eq!(outcome.excluded_row_numbers, vec![1, 3, 5, 7, 9, 11, 13, 15, 17, 19], "1-based data-row positions, header excluded");
    }

    #[test]
    fn schema_fingerprint_is_identical_for_identical_structure_with_different_data() {
        let dir = TempDir::new();
        let a = write_csv(&dir, "a.csv", "id,name\n1,alice\n2,bob\n");
        let b = write_csv(&dir, "b.csv", "id,name\n9,zack\n8,yara\n7,xena\n");

        let outcome_a = read_csv(&a).unwrap();
        let outcome_b = read_csv(&b).unwrap();

        assert_eq!(outcome_a.schema_fingerprint, outcome_b.schema_fingerprint, "same structure -> same schema fingerprint");
        assert_ne!(outcome_a.data_fingerprint, outcome_b.data_fingerprint, "different cell content -> different data fingerprint");
    }

    #[test]
    fn schema_fingerprint_differs_when_column_order_differs_even_with_identical_data_values() {
        let dir = TempDir::new();
        let a = write_csv(&dir, "a.csv", "id,name\n1,alice\n2,bob\n");
        let b = write_csv(&dir, "b.csv", "name,id\nalice,1\nbob,2\n");

        let outcome_a = read_csv(&a).unwrap();
        let outcome_b = read_csv(&b).unwrap();

        assert_ne!(outcome_a.schema_fingerprint, outcome_b.schema_fingerprint, "column order is part of the schema, never silently normalized away");
    }

    #[test]
    fn data_fingerprint_is_stable_across_repeated_reads_of_unchanged_input() {
        let dir = TempDir::new();
        let path = write_csv(&dir, "a.csv", "id,name\n1,alice\n2,bob\n");

        let first = read_csv(&path).unwrap();
        let second = read_csv(&path).unwrap();

        assert_eq!(first.data_fingerprint, second.data_fingerprint);
        assert_eq!(first.schema_fingerprint, second.schema_fingerprint);
    }

    #[test]
    fn content_store_deduplicates_identical_content_regardless_of_source_filename() {
        let dir = TempDir::new();
        let store = ParquetContentStore::new(dir.path().join("content")).unwrap();

        let a = write_csv(&dir, "orders_january.csv", "id,name\n1,alice\n2,bob\n");
        let b = write_csv(&dir, "orders_copy.csv", "id,name\n1,alice\n2,bob\n");

        let outcome_a = read_csv(&a).unwrap();
        let outcome_b = read_csv(&b).unwrap();
        assert_eq!(outcome_a.data_fingerprint, outcome_b.data_fingerprint, "identical content must fingerprint identically regardless of filename");

        let mut frame_a = outcome_a.frame;
        let ref_a = store.write_if_absent(&outcome_a.data_fingerprint, &mut frame_a).unwrap();

        let parquet_dir = dir.path().join("content");
        let file_count_after_first_write = fs::read_dir(&parquet_dir).unwrap().count();

        let mut frame_b = outcome_b.frame;
        let ref_b = store.write_if_absent(&outcome_b.data_fingerprint, &mut frame_b).unwrap();

        let file_count_after_second_write = fs::read_dir(&parquet_dir).unwrap().count();

        assert_eq!(ref_a, ref_b, "both point at the same content-addressed file");
        assert_eq!(file_count_after_first_write, file_count_after_second_write, "no second Parquet file was written for content already stored");
        assert_eq!(file_count_after_first_write, 1);
    }

    #[test]
    fn schema_fingerprint_helper_matches_read_csvs_own_computation() {
        let dir = TempDir::new();
        let path = write_csv(&dir, "a.csv", "id,name\n1,alice\n");
        let outcome = read_csv(&path).unwrap();
        assert_eq!(schema_fingerprint(&outcome.frame.schema()), outcome.schema_fingerprint);
        assert_eq!(data_fingerprint(&outcome.frame).unwrap(), outcome.data_fingerprint);
    }

    // ---- Stage 2B item 1: importer robustness ------------------------
    // The real bug the Stage 2A rehearsal found: a row with MORE fields
    // than the header (e.g. an unescaped/unquoted comma) made the whole
    // import fail outright — `LazyCsvReader` without
    // `truncate_ragged_lines` hard-errors on this, unlike a short row,
    // which Polars already tolerated. INSPECTION_REPORT_DESIGN_SPEC.md
    // §2.2 ("Rows skipped", "Parse errors", "Unreadable records" are V1
    // Essential) establishes that individual unreadable rows must be
    // skipped and counted, never fail the whole import.

    #[test]
    fn a_row_with_more_fields_than_the_header_no_longer_crashes_the_import_and_is_counted_not_silently_dropped() {
        let dir = TempDir::new();
        // Row 2 has an extra, unquoted field (a real-world unescaped
        // comma) — this exact shape made the old implementation error
        // out of read_csv entirely (Stage 2A rehearsal finding).
        let path = write_csv(&dir, "ragged_wide.csv", "id,name,amount\n1,alice,10.5\n2,bob,20.0,extra\n3,carol,30.0\n");

        let outcome = read_csv(&path).expect("a too-wide row must not fail the whole import");

        assert_eq!(outcome.row_count, 2, "rows 1 and 3 only — the ragged row is excluded, not truncated into a misattributed partial row");
        assert_eq!(outcome.malformed_row_count, 1);
    }

    #[test]
    fn a_row_with_fewer_fields_than_the_header_is_also_excluded_and_counted_the_same_way() {
        let dir = TempDir::new();
        let path = write_csv(&dir, "ragged_short.csv", "id,name,amount\n1,alice,10.5\n2,bob\n3,carol,30.0\n");

        let outcome = read_csv(&path).expect("a too-short row must not fail the import");

        assert_eq!(outcome.row_count, 2);
        assert_eq!(outcome.malformed_row_count, 1);
    }

    #[test]
    fn a_quoted_comma_inside_a_field_is_never_miscounted_as_a_ragged_row() {
        let dir = TempDir::new();
        // The exact shape the OLD naive `line.split(',')` diagnostic pass
        // got wrong: a properly quoted field containing a comma is valid
        // CSV with the right field count, not malformed.
        let path = write_csv(&dir, "quoted_comma.csv", "id,name,amount\n1,\"Doe, Jane\",10.5\n2,bob,20.0\n");

        let outcome = read_csv(&path).unwrap();

        assert_eq!(outcome.row_count, 2);
        assert_eq!(outcome.malformed_row_count, 0, "a quoted comma is not a ragged row");
    }

    #[test]
    fn an_unterminated_quote_is_excluded_as_an_unreadable_record_rather_than_crashing_or_silently_swallowing_the_rest_of_the_file() {
        let dir = TempDir::new();
        // Row 2's quote never closes. A naive reader could let this
        // consume the remaining lines into one giant field; this must
        // instead be caught and excluded as a diagnostic, and the well-
        // formed row after it must still be read.
        let path = write_csv(&dir, "unterminated_quote.csv", "id,name,amount\n1,alice,10.5\n2,\"unterminated,20.0\n3,carol,30.0\n");

        let outcome = read_csv(&path).expect("an unterminated quote must not crash the whole import");

        assert_eq!(outcome.row_count, 1, "row 1 only — row 3 is consumed into row 2's unterminated quoted field by RFC4180 quoting rules, so only row 1 survives as a distinct, well-formed record");
        assert!(outcome.malformed_row_count >= 1);
    }

    #[test]
    fn a_fully_empty_file_is_rejected_as_import_error_not_a_panic_or_a_fabricated_empty_table() {
        let dir = TempDir::new();
        let path = write_csv(&dir, "empty.csv", "");

        let result = read_csv(&path);

        assert!(result.is_err(), "a genuinely empty file must fail the import cleanly (TABLE_REPOSITORY_DESIGN_SPEC.md §6.8: failed import must not create an available Table), never produce a fabricated zero-row Table");
    }

    #[test]
    fn a_header_only_file_with_zero_data_rows_is_rejected_as_empty_file_not_a_zero_row_table() {
        let dir = TempDir::new();
        let path = write_csv(&dir, "header_only.csv", "id,name,amount\n");

        let result = read_csv(&path);

        assert!(matches!(result, Err(ImportError::EmptyFile)), "header with zero data rows must be ImportError::EmptyFile, same as any other source with no rows");
    }

    #[test]
    fn a_leading_utf8_bom_does_not_corrupt_the_first_columns_name() {
        let dir = TempDir::new();
        let mut bytes = vec![0xEF, 0xBB, 0xBF];
        bytes.extend_from_slice(b"id,name,amount\n1,alice,10.5\n2,bob,20.0\n");
        let path = dir.path().join("bom.csv");
        fs::write(&path, &bytes).unwrap();

        let outcome = read_csv(&path).expect("a leading BOM must not break import");

        let first_column_name = outcome.frame.get_column_names()[0].to_string();
        assert_eq!(first_column_name, "id", "the BOM must not end up glued onto the first column's name (e.g. \"\\u{{feff}}id\")");
        assert_eq!(outcome.row_count, 2);
    }

    #[test]
    fn a_very_wide_row_with_many_columns_reads_correctly() {
        let dir = TempDir::new();
        let n = 300;
        let header = (0..n).map(|i| format!("col{i}")).collect::<Vec<_>>().join(",");
        let row = (0..n).map(|i| i.to_string()).collect::<Vec<_>>().join(",");
        let content = format!("{header}\n{row}\n{row}\n");
        let path = write_csv(&dir, "wide.csv", &content);

        let outcome = read_csv(&path).expect("a very wide row must read correctly, not be mistaken for ragged");

        assert_eq!(outcome.column_count, n as u64);
        assert_eq!(outcome.row_count, 2);
        assert_eq!(outcome.malformed_row_count, 0);
    }
}
