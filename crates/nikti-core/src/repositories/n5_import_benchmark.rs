//! QA Round 3, N5: `#[ignore]`d benchmark importing a deterministic
//! 100,000-row x 18-column mixed-type CSV through the real import
//! pipeline. Not run as part of the normal suite — generates the file
//! into a temp directory at run time, never committed, via a fixed-seed
//! generator (no `rand` dependency: a small inline LCG is enough for
//! reproducible, varied-looking synthetic data).
//!
//! Run with: `cargo test -p nikti-core --release -- --ignored
//! n5_benchmark_import_100k_rows_18_cols --nocapture` — on a release
//! build, with `NIKTI_IMPORT_TIMING=1` to also print per-stage timing
//! from `diagnostics::StageTimer`.

#[cfg(test)]
mod tests {
    use std::fmt::Write as _;
    use std::path::PathBuf;

    use uuid::Uuid;

    use crate::repositories::table_import::read_csv;

    const ROWS: u64 = 100_000;

    /// A tiny deterministic xorshift64 PRNG — no new crate dependency for
    /// one benchmark generator. Fixed seed, so the file (and its
    /// resulting fingerprint) is identical across runs/machines.
    struct Lcg(u64);
    impl Lcg {
        fn next(&mut self) -> u64 {
            let mut x = self.0;
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            self.0 = x;
            x
        }
        fn next_f64(&mut self) -> f64 {
            (self.next() % 1_000_000) as f64 / 1000.0
        }
        fn next_bool(&mut self) -> bool {
            self.next() % 2 == 0
        }
        fn choose<'a>(&mut self, options: &[&'a str]) -> &'a str {
            options[(self.next() as usize) % options.len()]
        }
    }

    /// 18 mixed-type columns: ids (int), strings, floats, dates,
    /// booleans, category enums, and several columns with periodic nulls
    /// — a realistic mix, not all one type.
    fn generate_csv(path: &std::path::Path, rows: u64) {
        let mut rng = Lcg(0x5eed_1234_f00d_cafe);
        let first_names = ["Eve", "Ivy", "Max", "Ada", "Jo", "Sam", "Ray", "Lee"];
        let last_names = ["Chen", "Thompson", "Patel", "Nguyen", "Garcia", "Smith"];
        let statuses = ["pending", "shipped", "delivered", "cancelled"];
        let regions = ["NA", "EU", "APAC", "LATAM"];
        let categories = ["electronics", "home", "apparel", "grocery", "toys"];
        let currencies = ["USD", "EUR", "GBP"];

        let mut out = String::with_capacity(64 * 1024 * 1024);
        out.push_str("id,first_name,last_name,email,amount,quantity,discount,order_date,ship_date,status,is_priority,is_returned,region,category,notes,weight_kg,rating,currency\n");

        for i in 1..=rows {
            let first = rng.choose(&first_names);
            let last = rng.choose(&last_names);
            let amount = rng.next_f64();
            let quantity = 1 + (rng.next() % 20);
            let discount = if i % 7 == 0 { String::new() } else { format!("{:.2}", rng.next_f64() / 10.0) };
            let day = 1 + (rng.next() % 28);
            let month = 1 + (rng.next() % 12);
            let order_date = format!("2026-{month:02}-{day:02}");
            let ship_date = if i % 11 == 0 { String::new() } else { format!("2026-{month:02}-{:02}", (day % 28) + 1) };
            let status = rng.choose(&statuses);
            let is_priority = rng.next_bool();
            let is_returned = if i % 5 == 0 { String::new() } else { rng.next_bool().to_string() };
            let region = rng.choose(&regions);
            let category = rng.choose(&categories);
            let notes = if i % 13 == 0 { String::new() } else { format!("note-{i}-{}", rng.choose(&["ok", "check", "vip"])) };
            let weight = format!("{:.3}", rng.next_f64() / 100.0);
            let rating = if i % 9 == 0 { String::new() } else { (1 + rng.next() % 5).to_string() };
            let currency = rng.choose(&currencies);

            let _ = writeln!(
                out,
                "{i},{first},{last},{first}.{last}{i}@example.com,{amount:.2},{quantity},{discount},{order_date},{ship_date},{status},{is_priority},{is_returned},{region},{category},{notes},{weight},{rating},{currency}"
            );
        }

        std::fs::write(path, out).expect("writing the generated benchmark CSV must succeed");
    }

    #[test]
    #[ignore = "benchmark — generates a 100k-row file and times the real import pipeline; run explicitly with --ignored on a release build"]
    fn n5_benchmark_import_100k_rows_18_cols() {
        let dir = std::env::temp_dir().join(format!("nikti-n5-benchmark-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path: PathBuf = dir.join("benchmark_100k_18col.csv");

        generate_csv(&path, ROWS);
        let size_bytes = std::fs::metadata(&path).unwrap().len();

        let start = std::time::Instant::now();
        let outcome = read_csv(&path).expect("benchmark CSV must import cleanly");
        let elapsed = start.elapsed();

        eprintln!(
            "[n5-benchmark] rows={} cols={} file_bytes={} malformed={} total_read_csv_ms={:.2}",
            outcome.row_count,
            outcome.column_count,
            size_bytes,
            outcome.malformed_row_count,
            elapsed.as_secs_f64() * 1000.0
        );

        assert_eq!(outcome.row_count, ROWS);
        assert_eq!(outcome.column_count, 18);
        assert_eq!(outcome.malformed_row_count, 0, "the generator never produces a ragged row");

        let _ = std::fs::remove_dir_all(&dir);
    }

    /// Full end-to-end pipeline (CSV -> Table registration -> log append
    /// -> Inspection -> Inspection Report) against the same 100k-row
    /// file, via the real `commands::import_table` — not just `read_csv`
    /// in isolation — so the Parquet-write/Inspection/Report stages are
    /// included in the per-stage timing table too.
    #[tokio::test]
    #[ignore = "benchmark — generates a 100k-row file and times the full import pipeline; run explicitly with --ignored on a release build"]
    async fn n5_benchmark_full_pipeline_import_100k_rows_18_cols() {
        use crate::repositories::report_repository::testing::InMemoryReportRepository;
        use crate::repositories::table_repository::testing::InMemoryTableRepository;
        use crate::repositories::ParquetContentStore;

        let dir = std::env::temp_dir().join(format!("nikti-n5-benchmark-full-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let path: PathBuf = dir.join("benchmark_100k_18col.csv");
        generate_csv(&path, ROWS);

        let table_repo = InMemoryTableRepository::new();
        let report_repo = InMemoryReportRepository::new();
        let content_store = ParquetContentStore::new(dir.join("content")).unwrap();

        let start = std::time::Instant::now();
        let table = crate::commands::import_table(
            &table_repo,
            &report_repo,
            &content_store,
            crate::commands::ImportSource { uri: path.display().to_string() },
            1_000,
            "n5-benchmark".to_string(),
        )
        .await
        .expect("full pipeline import of the benchmark CSV must succeed");
        let elapsed = start.elapsed();

        eprintln!("[n5-benchmark] full_pipeline rows={} total_import_table_ms={:.2}", table.row_count(), elapsed.as_secs_f64() * 1000.0);
        assert_eq!(table.row_count(), ROWS);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
