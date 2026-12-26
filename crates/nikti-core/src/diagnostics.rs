//! QA Round 3, N5: temporary, behind-a-debug-log stage timing for the
//! import pipeline. Never part of any evidence path (Rule 9/INV-014) —
//! this prints to stderr only, and only when `NIKTI_IMPORT_TIMING` is set
//! in the environment; it never writes to a Table, Report, or log entry,
//! and carries no judgment ("slow"/"fast"), only elapsed milliseconds.
//! Exists purely so a release-build run can print a per-stage timing
//! table; safe to delete once import performance is no longer under
//! active measurement.

use std::time::Instant;

fn timing_enabled() -> bool {
    std::env::var("NIKTI_IMPORT_TIMING").is_ok()
}

pub(crate) struct StageTimer {
    name: &'static str,
    start: Instant,
    enabled: bool,
}

impl StageTimer {
    pub(crate) fn start(name: &'static str) -> Self {
        Self { name, start: Instant::now(), enabled: timing_enabled() }
    }
}

impl Drop for StageTimer {
    fn drop(&mut self) {
        if self.enabled {
            eprintln!("[nikti-import-timing] stage={} ms={}", self.name, self.start.elapsed().as_secs_f64() * 1000.0);
        }
    }
}
