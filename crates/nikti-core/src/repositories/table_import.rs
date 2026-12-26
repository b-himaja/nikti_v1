//! The real Table import pipeline (CSV first — Part A). Lives as a flat
//! module alongside `table_repository.rs`, matching this crate's
//! established `repositories/` layout (no `repositories/table/`
//! subdirectory exists anywhere in this codebase; inventing one for this
//! task alone would be a one-off convention).
//!
//! Frozen tech decision (`CLAUDE.md`): content storage is content-
//! addressed Parquet, keyed by fingerprint. This module is what actually
//! satisfies that for the first time — every prior task exercised
//! `Table`/`TableContent` against synthetic, hand-fabricated fingerprints
//! and in-memory frames only.

use std::fs;
use std::path::{Path, PathBuf};

use polars::prelude::*;
use sha2::{Digest, Sha256};

use crate::diagnostics::StageTimer;

#[derive(Debug, thiserror::Error)]
pub enum ImportError {
    #[error("io error reading '{path}': {source}")]
    Io { path: String, #[source] source: std::io::Error },
    #[error("polars error: {0}")]
    Polars(#[from] PolarsError),
    #[error("source file has no rows")]
    EmptyFile,
}

/// Above this size, prefer Polars' streaming collection engine over a
/// single eager `.collect()` — same "streaming where source exceeds
/// comfortable memory" principle already stated as a frozen tech
/// decision. There is no pre-existing streaming utility anywhere in this
/// codebase to reuse (Inspection only ever consumes an already-collected
/// `TableContent`) — this constant and `collect_frame` below are it.
pub const STREAMING_THRESHOLD_BYTES: u64 = 100 * 1024 * 1024;

fn collect_frame(lf: LazyFrame, source_size_bytes: u64) -> Result<DataFrame, ImportError> {
    if source_size_bytes > STREAMING_THRESHOLD_BYTES {
        // Polars' streaming engine kicks in automatically for eligible
        // query plans when the streaming feature is enabled and the
        // engine is requested; a plain scan -> collect over a CSV source
        // is exactly such a plan.
        Ok(lf.with_streaming(true).collect()?)
    } else {
        Ok(lf.collect()?)
    }
}

/// A deterministic hash over column names and dtypes, in schema (column)
/// order (Part B). Two files with identical structure but different data
/// produce the same value; anything that changes column names, order, or
/// types changes it.
pub fn schema_fingerprint(schema: &Schema) -> String {
    let mut hasher = Sha256::new();
    for (name, dtype) in schema.iter() {
        hasher.update(name.as_bytes());
        hasher.update(b":");
        hasher.update(format!("{dtype:?}").as_bytes());
        hasher.update(b"|");
    }
    hex::encode(hasher.finalize())
}

/// A deterministic hash over actual cell content, in a fixed row-major,
/// schema-column-order traversal (Part B) — never anything time-
/// dependent (no read timestamp, no file path). Stable across re-runs on
/// unchanged input; this is exactly what Amendment 10's idempotency-pair
/// check depends on being genuine.
pub fn data_fingerprint(df: &DataFrame) -> Result<String, ImportError> {
    let _t = StageTimer::start("data_fingerprint");
    let mut hasher = Sha256::new();
    let columns = df.get_columns();
    for row in 0..df.height() {
        for column in columns {
            let value = column.get(row)?;
            hasher.update(format!("{value}").as_bytes());
            hasher.update(b"\x1f");
        }
        hasher.update(b"\x1e");
    }
    Ok(hex::encode(hasher.finalize()))
}

const UTF8_BOM: [u8; 3] = [0xEF, 0xBB, 0xBF];

/// Strips a leading UTF-8 BOM if present — the `csv` crate does not do
/// this itself, and a BOM left attached to the header line's first byte
/// would otherwise glue itself onto the first column's name
/// (`"\u{FEFF}order_id"` instead of `"order_id"`), corrupting the schema
/// silently rather than failing loudly either way.
fn strip_bom(bytes: &[u8]) -> &[u8] {
    bytes.strip_prefix(&UTF8_BOM).unwrap_or(bytes)
}

/// Stage 2B item 1 (Stage 2A's rehearsal found the real bug this fixes):
/// INSPECTION_REPORT_DESIGN_SPEC.md §2.2 (Import Health) lists "Rows
/// skipped", "Parse errors", and "Unreadable records" as V1 Essential,
/// and "Truncated / malformed record count" as V1 Signature — the spec's
/// own vocabulary states plainly that individual unreadable/malformed
/// rows are expected to be skipped and counted, never to fail the whole
/// import. A genuinely unreadable *file* (no rows at all) is a different,
/// already-handled case (`ImportError::EmptyFile`, via the real
/// `ImportFlow failure` rule in TABLE_REPOSITORY_DESIGN_SPEC.md §6.8:
/// "failed import must not create an available Table").
///
/// Uses the real `csv` crate in `.flexible(true)` mode — genuinely quote-
/// aware, unlike the previous naive `line.split(',')` pass this replaces
/// (which miscounted any row containing a quoted comma, e.g. `"42,50"`,
/// as malformed when it is valid CSV). A row is excluded, not truncated
/// or partially kept, whenever its real field count disagrees with the
/// header's, or whenever the `csv` crate itself cannot resolve it (e.g.
/// an unterminated quote that consumes the rest of the file) — never
/// silently misattributing a shifted field to the wrong column. Writes
/// only the clean rows to a filtered temp file so the existing
/// `LazyCsvReader`/streaming pipeline below never sees a ragged row at
/// all. Never includes raw row content in what it returns or logs — row
/// numbers and counts only (no-source-data-in-logs discipline).
/// How many excluded row numbers to retain for display/logging — Stage 3
/// item 2's "a notice naming the count and first few row numbers," never
/// the full list (which could be unbounded on a badly-formed file). The
/// real count (`malformed_row_count`) is never truncated, only this list.
const MAX_REPORTED_EXCLUDED_ROWS: usize = 10;

/// 1-based ordinal position within the data section (header excluded, so
/// the first data row is row 1) — a running counter rather than the `csv`
/// crate's own byte/line position, since a row the crate itself cannot
/// resolve (e.g. an unterminated quote) may carry no usable position on
/// its `Err` variant. Never raw row content — counts and row numbers only
/// (no-source-data-in-logs discipline).
fn detect_malformed_rows(content: &[u8], expected_fields: usize) -> Result<(u64, Vec<u64>), csv::Error> {
    let mut reader = csv::ReaderBuilder::new().flexible(true).from_reader(content);
    reader.headers()?;
    let mut malformed_row_count = 0u64;
    let mut data_row_number = 0u64;
    let mut excluded_row_numbers: Vec<u64> = Vec::new();
    for result in reader.into_records() {
        data_row_number += 1;
        match result {
            Ok(record) if record.len() == expected_fields => {}
            // Either a genuine field-count mismatch, or a row the `csv`
            // crate itself could not resolve (unterminated quote, bad
            // UTF-8, ...) — both are "unreadable records" per §2.2, both
            // excluded the same way, neither a reason to abort the import.
            _ => {
                malformed_row_count += 1;
                if excluded_row_numbers.len() < MAX_REPORTED_EXCLUDED_ROWS {
                    excluded_row_numbers.push(data_row_number);
                }
            }
        }
    }
    Ok((malformed_row_count, excluded_row_numbers))
}

/// QA Round 3, N5: previously this always wrote every surviving row out to
/// a brand-new temp file and had the caller re-parse that copy with Polars
/// — a full second parse of the entire file even when nothing was
/// malformed (the overwhelming common case). Now: the detection pass
/// (`detect_malformed_rows`, above) runs once over the already-in-memory
/// `content` bytes (no second `fs::read`); a filtered copy is only
/// written, and only re-parsed, when there is actually something to
/// filter. `Ok(None)` means "nothing was malformed — read `path` itself."
/// This changes zero bytes of the rows a clean file produces, so the
/// resulting `DataFrame` and `data_fingerprint` are unaffected (see the
/// `n5_double_parse_fix_is_fingerprint_safe` test below).
pub(crate) fn scan_and_filter_csv(path: &Path) -> Result<(Option<PathBuf>, u64, Vec<u64>), ImportError> {
    let _t = StageTimer::start("read_parse.malformed_row_scan");
    let io_err = |e: std::io::Error| ImportError::Io { path: path.display().to_string(), source: e };
    let raw = fs::read(path).map_err(io_err)?;
    let content = strip_bom(&raw);

    let mut header_reader = csv::ReaderBuilder::new().flexible(true).from_reader(content);
    let headers = header_reader
        .headers()
        .map_err(|e| io_err(std::io::Error::new(std::io::ErrorKind::InvalidData, e.to_string())))?
        .clone();
    let expected_fields = headers.len();

    let (malformed_row_count, excluded_row_numbers) =
        detect_malformed_rows(content, expected_fields).map_err(|e| io_err(std::io::Error::new(std::io::ErrorKind::InvalidData, e.to_string())))?;

    if malformed_row_count == 0 {
        return Ok((None, malformed_row_count, excluded_row_numbers));
    }

    // Only reached when there is genuinely something to filter — a second
    // pass over the same in-memory `content` (never a second `fs::read`),
    // writing only the valid rows out to a fresh temp file for Polars to
    // read instead of the original.
    let filtered_path = std::env::temp_dir().join(format!("nikti-import-filtered-{}.csv", uuid::Uuid::new_v4()));
    let mut writer = csv::WriterBuilder::new().from_path(&filtered_path).map_err(|e| io_err(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
    writer.write_record(&headers).map_err(|e| io_err(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
    let mut reader = csv::ReaderBuilder::new().flexible(true).from_reader(content);
    reader.headers().map_err(|e| io_err(std::io::Error::new(std::io::ErrorKind::InvalidData, e.to_string())))?;
    for result in reader.into_records() {
        if let Ok(record) = result {
            if record.len() == expected_fields {
                writer.write_record(&record).map_err(|e| io_err(std::io::Error::new(std::io::ErrorKind::Other, e.to_string())))?;
            }
        }
    }
    writer.flush().map_err(io_err)?;

    Ok((Some(filtered_path), malformed_row_count, excluded_row_numbers))
}

pub struct CsvReadOutcome {
    pub frame: DataFrame,
    pub schema_fingerprint: String,
    pub data_fingerprint: String,
    pub row_count: u64,
    pub column_count: u64,
    pub malformed_row_count: u64,
    /// First `MAX_REPORTED_EXCLUDED_ROWS` 1-based data-row positions that
    /// were excluded — never the full list on a badly-formed file, and
    /// never the row's own content (Stage 3 item 2).
    pub excluded_row_numbers: Vec<u64>,
}

/// Part A: lazy scan (never eagerly materializing before it's necessary)
/// via `LazyCsvReader`, tolerant of bad cell values (`ignore_errors` —
/// they become null rather than aborting the whole import). Ragged/
/// unreadable *rows* are filtered out before Polars ever sees them (see
/// `scan_and_filter_csv`) and counted separately — a CSV with unreadable
/// rows is recorded, never silently dropped-without-a-trace or coerced
/// into a fabricated value, and never a reason to fail the whole import.
pub fn read_csv(path: &Path) -> Result<CsvReadOutcome, ImportError> {
    let (filtered_path, malformed_row_count, excluded_row_numbers) = scan_and_filter_csv(path)?;
    // Only a real temp file (the malformed-rows-found branch) needs
    // cleanup; reading `path` directly creates nothing to remove.
    let cleanup = || {
        if let Some(p) = &filtered_path {
            let _ = fs::remove_file(p);
        }
    };
    let read_path: &Path = filtered_path.as_deref().unwrap_or(path);

    let metadata = match fs::metadata(read_path) {
        Ok(m) => m,
        Err(e) => {
            cleanup();
            return Err(ImportError::Io { path: path.display().to_string(), source: e });
        }
    };

    let df = {
        let _t = StageTimer::start("read_parse.polars_parse");
        let lf = match LazyCsvReader::new(read_path).with_ignore_errors(true).finish() {
            Ok(lf) => lf,
            Err(e) => {
                cleanup();
                return Err(e.into());
            }
        };

        match collect_frame(lf, metadata.len()) {
            Ok(df) => df,
            Err(e) => {
                cleanup();
                return Err(e);
            }
        }
    };
    cleanup();

    if df.height() == 0 {
        return Err(ImportError::EmptyFile);
    }

    let schema = df.schema();
    let schema_fp = {
        let _t = StageTimer::start("schema_fingerprint");
        schema_fingerprint(&schema)
    };
    let data_fp = data_fingerprint(&df)?;
    let row_count = df.height() as u64;
    let column_count = schema.len() as u64;

    Ok(CsvReadOutcome { frame: df, schema_fingerprint: schema_fp, data_fingerprint: data_fp, row_count, column_count, malformed_row_count, excluded_row_numbers })
}

/// Part C: content-addressed Parquet storage, keyed by `data_fingerprint`
/// — never a second write for content that's already stored (dedup is a
/// storage-level property, not just a convention). A real filesystem-
/// backed implementation, not a test double — Part C's "confirm the
/// content store deduplicates" requirement is only meaningful against
/// real I/O.
pub struct ParquetContentStore {
    root: PathBuf,
}

impl ParquetContentStore {
    pub fn new(root: PathBuf) -> Result<Self, ImportError> {
        fs::create_dir_all(&root).map_err(|e| ImportError::Io { path: root.display().to_string(), source: e })?;
        Ok(Self { root })
    }

    fn path_for(&self, fingerprint: &str) -> PathBuf {
        self.root.join(format!("{fingerprint}.parquet"))
    }

    pub fn exists(&self, fingerprint: &str) -> bool {
        self.path_for(fingerprint).exists()
    }

    /// Returns the `content_ref` (a path relative to nothing in
    /// particular — an opaque string per `TableDataRef::content_ref`'s
    /// existing contract, same as every fabricated one used before this
    /// task). Writes only if a Parquet file for this exact fingerprint
    /// doesn't already exist.
    pub fn write_if_absent(&self, fingerprint: &str, df: &mut DataFrame) -> Result<String, ImportError> {
        let path = self.path_for(fingerprint);
        if !path.exists() {
            let file = fs::File::create(&path).map_err(|e| ImportError::Io { path: path.display().to_string(), source: e })?;
            ParquetWriter::new(file).finish(df)?;
        }
        Ok(path.display().to_string())
    }

    /// Reads a previously-written Parquet file back by its `content_ref`
    /// (as returned by `write_if_absent` — any absolute path this store
    /// produced, not necessarily under `self.root`, since Table and
    /// Dataset content share one store instance and `content_ref` is the
    /// opaque handle either object type carries). Used by
    /// `commands::project_workspace` so a Dataset created from a Table
    /// (or a Table exported from a Dataset) works from the SAME
    /// underlying bytes rather than re-deriving them.
    pub fn read(&self, content_ref: &str) -> Result<DataFrame, ImportError> {
        let file = fs::File::open(content_ref).map_err(|e| ImportError::Io { path: content_ref.to_string(), source: e })?;
        Ok(ParquetReader::new(file).finish()?)
    }
}

/// The real write path behind `validation::AffectedRowsRef` and
/// `analysis::OutputTableRef`. Did not exist before this task — both
/// engines only ever constructed a plausible-looking reference string
/// (`format!("validation-failed-rows/{{id}}.parquet")` /
/// `format!("analysis-output/{{id}}/{{name}}.parquet")`), never backed by
/// a write. Unlike `ParquetContentStore`, this is execution-addressed,
/// not content-addressed: the caller already knows the deterministic
/// logical reference (derived from execution/rule/procedure identity)
/// before any content exists, so there is no dedup-by-fingerprint
/// concept here — every write is authoritative for its own reference,
/// and a reference is stored as the logical, root-relative string
/// (`"validation-failed-rows/{id}.parquet"`), never an absolute
/// filesystem path baked into evidence, matching the existing
/// `AffectedRowsRef`/`OutputTableRef` convention rather than
/// `ParquetContentStore`'s absolute-path one.
pub struct DetailTableStore {
    root: PathBuf,
}

impl DetailTableStore {
    pub fn new(root: PathBuf) -> Result<Self, ImportError> {
        fs::create_dir_all(&root).map_err(|e| ImportError::Io { path: root.display().to_string(), source: e })?;
        Ok(Self { root })
    }

    fn path_for(&self, reference: &str) -> PathBuf {
        self.root.join(reference)
    }

    /// Writes `df` at the given logical `reference` (already the exact
    /// string a `AffectedRowsRef`/`OutputTableRef` carries), creating any
    /// parent directories the reference implies. Always writes — unlike
    /// `ParquetContentStore`, there is no dedup here: each reference is
    /// unique to one execution's one rule/procedure result, never reused.
    pub fn write(&self, reference: &str, df: &mut DataFrame) -> Result<(), ImportError> {
        let path = self.path_for(reference);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| ImportError::Io { path: parent.display().to_string(), source: e })?;
        }
        let file = fs::File::create(&path).map_err(|e| ImportError::Io { path: path.display().to_string(), source: e })?;
        ParquetWriter::new(file).finish(df)?;
        Ok(())
    }

    /// Reads back a previously-written detail/output table by its
    /// logical `reference`. Used both by real command-layer consumers
    /// and by tests proving a reference actually resolves to real data.
    pub fn read(&self, reference: &str) -> Result<DataFrame, ImportError> {
        let path = self.path_for(reference);
        let file = fs::File::open(&path).map_err(|e| ImportError::Io { path: path.display().to_string(), source: e })?;
        Ok(ParquetReader::new(file).finish()?)
    }
}
