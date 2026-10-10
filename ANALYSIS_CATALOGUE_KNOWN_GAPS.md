# Analysis Procedure Catalogue — Known Gaps

`docs/specs/ANALYSIS_DESIGN_SPEC.md` §2.3 (line 396) names this file as the
place AP-013's and AP-018's deferred/incomplete outputs are tracked. Until
the spec-reconciliation task found it, this file was empty (1 byte) despite
being named by the spec and by `docs/specs/README.md` as already populated
— that was itself a tracked finding (see `SPEC_DIVERGENCES.md`, entry A-0).

This file tracks only the two gaps the spec's own implementation-status note
names. Additional, previously *undisclosed* output-table and method-coverage
gaps found by the same reconciliation pass (beyond what either this file's
name or the spec's status note anticipated) are tracked in
`SPEC_DIVERGENCES.md`'s Analysis section (entries A-3, A-4, A-5) instead,
since they go beyond this file's original scope.

## AP-013 — Date/Time Pattern Explorer

**Gap:** `date_gap_table` (missing-bucket detection) is not produced.

**Why:** unlike duration statistics, "which buckets are missing from the
series" needs its own gap-detection algorithm that was out of scope when
this procedure was implemented — removed from the claimed output set, not
faked with placeholder content.

**Status:** confirmed still accurate as of the spec-reconciliation pass —
`crates/nikti-core/src/engines/analysis/procedures.rs:728-734` still
produces only `date_summary_table` and `time_bucket_table` unconditionally,
plus `duration_summary_table` conditionally (only when both
`duration_start_column`/`duration_end_column` are supplied). `date_gap_table`
is genuinely absent, matching `ANALYSIS_DESIGN_SPEC.md` §2.6's Outputs row
for AP-013 (line 588) exactly as a known, named gap.

## AP-018 — Dependency & Uniqueness Candidate Finder

**Gap:** `fd_exception_table` (functional-dependency-exception detection) is
not produced.

**Why:** for every determinant/dependent column pair, counting rows that
violate the mapping is a real algorithm that was out of scope when this
procedure was implemented — only single-column uniqueness is computed
today.

**Status:** confirmed still accurate — `procedures.rs:995-999` still
produces only `dependency_candidate_table` and `composite_uniqueness_table`
(2 of the spec's 4 required outputs per §2.6 line 668). Note: a third
required output, `copresence_table`, is *also* absent and was not
previously named here — see `SPEC_DIVERGENCES.md` entry A-3 for that
undisclosed gap and A-5 for the related missing `dependency_type`/
`missing_policy`/`condition_expression` parameters.
