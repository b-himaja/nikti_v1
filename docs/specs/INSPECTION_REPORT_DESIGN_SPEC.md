# Inspection Report Design Specification v1.0

Frozen developer specification for the Inspection Engine's Dataset Inspection Report: the 20 frozen content sections and their field-level coverage, the Metric Dictionary and Threshold Registry governance layer, the five-layer report architecture and section design, the Key Design Rules, and the DataSutra-based Visual Design System for the report's tables, Column Cards, charts, and export formats. This document reflects the final audit amendments (including the consolidated Final Amendments sheet and the terminology-correction table); it is the authoritative text. Where wording below differs from any older draft, this document wins.

---

## 1. Purpose and Scope

A Dataset Inspection Report is a deterministic **Dataset Examination Report** that documents the observable structural, statistical, format, completeness, repetition, distributional, and provenance characteristics of a dataset, presented as a professional evidence dossier suitable for review, sharing, audit, and downstream decision-making.

### 1.1 Frozen Boundary

Nikti measures, profiles, characterizes and documents data, but does not assign business meaning, recommend action, or judge fitness for purpose. The guiding formula for all report content is:

> Simple names. Rich objective content. Superior presentation. No interpretation.

### 1.2 Product Positioning

The Inspection Report shall not win by claiming to be "smarter." It shall win because it is:

- deeper than profiling,
- cleaner than EDA,
- more readable than statistics,
- more evidentiary than dashboards.

Its superiority comes from deeper objective coverage, clearer section architecture, Column Cards, invisible-character visibility, pattern summaries, a strong evidence trail, and export-quality presentation — not from claimed intelligence, decoration, or subjective interpretation.

### 1.3 Reading-Speed Principle

The report must support three reading speeds: **60 seconds**, **5 minutes**, and **deep review**.

- A senior user should understand the dataset in one minute.
- An analyst should locate evidence in five minutes.
- A reviewer or auditor should be able to trace every number to the evidence trail.

This is implemented through progressive disclosure (essentials first, detail on demand), self-explanatory, narrow tables, and first-class navigation/heading structure. (See Chapter 4 for the layer architecture and reading-depth modes that realize this principle.)

---

## 2. Report Content Model — Frozen 20 Sections

The report's content is frozen into 20 user-facing sections. Each section is classified into three tiers:

- **V1 Essential** — must be present for the report to be credible.
- **V1 Signature** — must be present for the report to feel superior to standard profiling tools. For Nikti, V1 ships both Essential and Signature items in every section; Signature items are not deferred.
- **Future** — explicitly out of scope for V1 (see §2.21).

### 2.1 Dataset Identity

**V1 Essential:** Dataset / Table name; Source file name; File type; File size; Import timestamp; Inspection timestamp; Row count; Column count; Cell count; Table / Dataset ID; Report ID; Inspection Run ID.

**V1 Signature:** Dataset fingerprint; Structural fingerprint; Source path / source reference; Full-data vs sampled inspection flag; Inspection duration; Engine version; Report schema version.

**Future:** Digital signature; Evidence package manifest; Cryptographic signing.

This section is not exciting, but it is vital — it gives the report evidentiary weight.

### 2.2 Import Health

**V1 Essential:** Rows read; Columns read; Header detected; Rows skipped; Parse errors; Unreadable records; Import duration.

**V1 Signature:** Encoding detected; Delimiter detected; Quote character; Escape character; Embedded delimiter count; Line breaks inside values; Truncated / malformed record count, if applicable.

**Future:** Connector metadata; Source system metadata; Multi-file import reconciliation.

Many profiling tools start after import. Nikti examines whether the import itself was clean.

### 2.3 Dataset Shape

**V1 Essential:** Row count; Column count; Cell count; Column order; Column names; Duplicate column names; Empty columns; Constant columns; All-missing columns; All-complete columns.

**V1 Signature:** Rows-to-columns ratio; Wide/tall indicator using neutral wording; Memory footprint; Estimated storage size; Column name length statistics; Column name pattern consistency; Structural fingerprint.

**Future:** Structural drift across reports; Schema comparison across versions.

### 2.4 Completeness

**V1 Essential:** Total missing values; Missing percentage; Missing values by column; Missing values by row; Null count; Empty string count; Blank string count; Complete row count; Incomplete row count; Columns ranked by missingness.

**V1 Signature:** Completeness heatmap; Missingness matrix; Row completeness distribution; Column completeness ranking; Missingness pattern groups; Columns with identical missingness patterns; Dataset density; Dataset sparsity.

**Future:** Completeness trend across reports; Missingness correlation; Missingness explanation.

Completeness and density are treated together in the report as one user concept, not two separate sections.

### 2.5 Data Types

**V1 Essential:** Detected type per column; Imported type, where available; Working type; Mixed-type count; Invalid numeric value count; Invalid date value count; Integer vs decimal classification; Boolean-compatible values.

**V1 Signature:** Type stability percentage; Numeric-compatible text count; Date-compatible text count; Boolean-compatible text count; Type mismatch examples; Type distribution across dataset; Columns with multiple detected formats.

**Future:** Semantic type classification; Type confidence scoring; Domain-aware type detection.

Type compatibility is shown without saying what the type "should" be.

### 2.6 Values & Cardinality

**V1 Essential:** Distinct count by column; Distinct percentage; Unique value count; Uniqueness ratio; Most frequent value; Most frequent value count; Most frequent value percentage; Single-value columns; Top-N values.

**V1 Signature:** Cardinality band; Rare value count; Rare value percentage; Dominance ratio; Value concentration index; Columns with uniqueness ratio = 100%; Columns with uniqueness ratio = 100% and no missing values; Frequency distribution preview.

**Future:** Entity resolution hints; Composite key discovery; Business key inference.

**Naming rule:** do not call anything "candidate key" in the main report. Use the factual phrase **"Columns with 100% uniqueness."**

### 2.7 Duplicates & Matches

**V1 Essential:** Duplicate row count; Fully duplicated records; Duplicate column names; Constant columns; Empty columns.

**V1 Signature:** Exact duplicate columns; Identical columns by hash; Columns with identical value sets; Columns with identical missingness patterns; Duplicate row groups; Duplicate pattern summary; Column fingerprints.

**Future:** Near-duplicate records; Entity matching; Fuzzy duplicate detection.

Exact duplication is objective and highly valuable; it is not deferred.

### 2.8 Number Profile

**V1 Essential (for numeric columns):** Count; Missing count; Zero count; Positive count; Negative count; Minimum; Maximum; Range; Mean; Median; Standard deviation; Quartiles.

**V1 Signature:** Percentiles; Interquartile range; Skewness; Kurtosis; Decimal precision; Decimal place distribution; Integer-like numeric values; Values outside 1.5×IQR boundary; Histogram; Zero concentration.

**Future:** Multivariate outliers; Advanced distribution fitting; Distribution drift.

Percentiles, IQR-boundary counts, and histograms are V1 Signature, not deferred.

### 2.9 Category Profile

**V1 Essential (for categorical / low-cardinality columns):** Distinct categories; Top values; Frequency table; Frequency percentage; Dominant value percentage; Category count.

**V1 Signature:** Rare categories; Category length range; Empty category labels; Case variants; Whitespace variants; Distinct values before and after trim; Distinct values before and after case normalization; Category concentration chart.

**Future:** Category stability across reports; Domain category libraries.

Showing "before and after normalization" counts is objective; the report does not say the values are wrong.

### 2.10 Date & Time Profile

**V1 Essential:** Minimum date; Maximum date; Date range; Missing date count; Invalid date count; Distinct date count; Earliest timestamp; Latest timestamp.

**V1 Signature:** Year frequency; Month frequency; Day frequency; Date granularity; Time granularity; Duplicate timestamp count; Date gap listing; Records per time bucket; Calendar coverage chart.

**Future:** Seasonality detection; Calendar anomaly detection; Time-series drift.

Date gaps are V1 Signature — they are objective and useful.

### 2.11 Text Profile

**V1 Essential (for text/string columns):** Minimum length; Maximum length; Average length; Empty string count; Whitespace-only count; Leading whitespace count; Trailing whitespace count.

**V1 Signature:** Median length; Length distribution; Very long values by fixed threshold; Uppercase count; Lowercase count; Mixed-case count; Numeric character presence; Alphabetic character presence; Special character count; Line break count; Tab character count; Token count; Average token count.

**Future:** Vocabulary richness; Language detection; Sentiment or meaning extraction.

Token counts are V1 Signature — they help Nikti stand out in text-heavy datasets.

### 2.12 Format Patterns

**V1 Essential:** Value length pattern; Most common pattern; Pattern frequency; Number of distinct patterns; Pattern examples.

**V1 Signature:** Pattern dominance percentage; Character-class patterns (examples: `AAA-999`, `9999/AA`, `AA-999-AA`); Prefix pattern; Suffix pattern; Separator usage; Alpha-numeric pattern; Pattern distribution by column; Format variation count; Multiple-format columns.

**Future:** Domain pattern libraries; Semantic format labelling.

This is a mandatory V1 section and a signature differentiator — pattern signatures let Nikti go beyond common profiling tools without interpretation.

### 2.13 Whitespace & Hidden Characters

**V1 Essential:** Leading whitespace count; Trailing whitespace count; Whitespace-only values; Multiple consecutive spaces; Tabs inside values; Newlines inside values.

**V1 Signature:** Non-breaking spaces; Zero-width spaces; Control characters; Replacement characters; Non-ASCII characters; Hidden character count; Columns affected; Rows affected; Character Condition Table (see terminology, §7 — previously "character issue table").

**Future:** Unicode block distribution; Mixed-script detection; Unicode normalization diagnostics.

Basic hidden-character diagnostics are V1 Signature, not optional — this is a Nikti differentiator.

### 2.14 Row Profile

Most profilers are column-heavy; Nikti examines rows more visibly.

**V1 Essential:** Complete rows; Incomplete rows; Duplicate rows; Rows with all missing values; Rows with parse/import issues.

**V1 Signature:** Row completeness distribution; Rows with high missing cell count using fixed threshold; Rows affected by whitespace; Rows affected by hidden characters; Row density distribution; Row Condition Index (previously "Row Issue Index" — see terminology, §7).

**Future:** Row-level fingerprints; Near-duplicate rows; Record similarity groups.

### 2.15 Column Cards

Each column has a compact Column Card (the frozen component name; do not call this "Column Passport").

**V1 Essential:** Column name; Column position; Detected type; Non-missing count; Missing count; Missing percentage; Distinct count; Uniqueness ratio; Top value; Top value frequency; Min/max where applicable; Length range where applicable.

**V1 Signature:** Pattern count; Most common pattern; Type stability; Whitespace count; Hidden character count; Column fingerprint; Mini distribution graphic; Mini completeness bar; Quick links to detailed section.

**Future:** User annotations; Column description quality; Semantic labels.

This is a hero feature — the Column Card is intended to be the most readable unit of the Inspection Report.

### 2.16 Column Pair Measurements

(Previously called "Column Relationships" — renamed per the terminology correction in §7; the underlying content is unchanged.)

A standard profiling report often includes correlations; Nikti includes a constrained, non-interpretive relationship section rather than omitting relationship measurement entirely.

**V1 Essential:** Exact duplicate columns; Identical column fingerprints; Identical missingness patterns; Identical value sets.

**V1 Signature:** Pairwise Numeric Coefficients (previously "numeric correlation matrix" — see terminology, §7); Top numeric correlation pairs by coefficient value; Missingness co-occurrence matrix; Low-cardinality cross-tab summary; Pairwise completeness overlap; Column similarity by exact pattern profile.

**Future:** Dependency discovery; Causal inference; Association mining; Predictive relationships; Multivariate modelling.

**Boundary rule:** the report may show coefficients and matrices. It must never say "related," "causal," "important," or "drivers." It only reports pairwise measurements.

### 2.17 Distribution Views

**V1 Essential:** Numeric histograms; Category frequency bars; Missing vs non-missing bars; Top-N value charts; Quartile summary.

**V1 Signature:** Compact sparklines / mini charts in Column Cards; Distribution thumbnails; Quartile / IQR Summary for numeric columns (previously "box plots" — replaced per Amendment 1, §6.11); Value concentration chart; Calendar coverage chart for date fields; Completeness Map (previously "completeness heatmap" / "missingness matrix" — restricted to missingness/completeness only, see §6.11).

**Future:** Distribution comparison across reports; Drift over time; Animated report comparison.

The differentiator is not just computing these values; it is showing them cleanly. Every chart reveals some facts while suppressing others, so the report must be explicit about binning, aggregation, sampling, and thresholds wherever used.

### 2.18 Data Checks

**V1 Essential:** Duplicate rows; Duplicate column names; Empty columns; Constant columns; Missing values; Mixed-type values; Invalid numeric values; Invalid dates; Whitespace-only values; Leading/trailing whitespace; Parse errors.

**V1 Signature:** Hidden characters; Embedded line breaks; Multiple formats in one column; Values outside fixed numeric boundary; High missingness using fixed threshold; High cardinality using fixed threshold; Rare categories using fixed threshold; Columns with unstable formats; Columns with identical values or fingerprints.

**Future:** User-defined data checks; Ruleset-driven checks; Domain checks; Business validation.

"Data Checks" is a user-facing section name. It must remain factual, never legalistic or alarm-toned.

### 2.19 Metadata Coverage

This section is useful, but is not a hero section — it belongs near the end and is about documentation coverage, not data quality.

**V1 Essential:** Source metadata present/absent; Table description present/absent; Column descriptions present/absent; Owner present/absent; Tags present/absent; Import notes present/absent.

**V1 Signature:** Metadata coverage percentage; Columns without descriptions; Columns with descriptions; Report links; Related report count.

**Future:** Governance metadata scoring; Stewardship workflow; Documentation quality review.

### 2.20 Evidence Trail

This closes the report and makes it audit-grade.

**V1 Essential:** Source object ID; Source fingerprint; Inspection Run ID; Inspection timestamp; Engine version; Report schema version; Records inspected; Full-data / sampled flag; Table Event Log reference; Project Operation Log reference, if applicable.

**V1 Signature:** Execution duration; Engine phase timings; Related reports; Report storage location; Report generation metadata; Reproducibility metadata.

**Future:** Hash manifest; Digital signature; Evidence Package.

### 2.21 Frozen Section List

The following 20 user-facing content sections are frozen for V1:

1. Dataset Identity
2. Import Health
3. Dataset Shape
4. Completeness
5. Data Types
6. Values & Cardinality
7. Duplicates & Matches
8. Number Profile
9. Category Profile
10. Date & Time Profile
11. Text Profile
12. Format Patterns
13. Whitespace & Hidden Characters
14. Row Profile
15. Column Cards
16. Column Pair Measurements
17. Distribution Views
18. Data Checks
19. Metadata Coverage
20. Evidence Trail

### 2.22 Explicitly Excluded From V1 (Future / Reserved)

The following remain out of scope for V1 across all sections:

- AI observations
- Semantic type classification
- Business meaning inference
- Entity resolution
- Domain-specific pattern libraries
- Causal analysis
- Predictive relationships
- Governance scoring
- Digital signatures
- Evidence Package (cryptographic manifest)
- Cross-report drift analysis
- Recommendation engine

---

## 3. Metric Governance

### 3.1 Metric Dictionary Requirement

The Inspection Engine shall maintain a formal **Metric Dictionary** defining every computed measure used in the report. Each metric definition shall include:

- metric name
- description
- input scope
- formula or detection rule
- applicable data types
- exact/sampled status
- threshold, if any
- output format
- report section where displayed

No metric may appear in the Inspection Report unless it is defined in the Metric Dictionary.

### 3.2 Threshold Registry

All threshold-based labels shall be governed by a fixed **Threshold Registry**. The registry shall define thresholds for:

- rare values
- high missingness
- high cardinality
- very long text
- values outside fixed numeric boundary
- row high-missingness
- format variation
- type stability
- pattern dominance

Thresholds shall be deterministic and versioned. The report shall never imply judgement from thresholds — thresholds exist only to group and display measured conditions.

### 3.3 Computation Scope and Sampling Disclosure

Every metric shall declare whether it was computed on:

- full data
- sampled data
- metadata only
- import logs
- derived summary objects

Sampling shall never be silent. If sampling is used, the report must show:

- sample size
- sampling method
- random seed, if applicable
- full dataset row count
- sampled row count
- affected report sections

Metrics based on sampled computation shall be visually tagged **Sampled** (see the trust-label system, §6.13).

---

## 4. Report Architecture — Five-Layer Structure and Reading Depths

The frozen 20 content sections do not appear as 20 equal chapters — that would make the report feel long and mechanical. Instead they are organized into five report layers, with two additional opening elements (Cover/Header and Inspection Snapshot) that are not part of the frozen 20 but are required to open the report.

### 4.1 Layer 1 — Report Opening

*Purpose: establish identity, credibility, and immediate orientation.*

**Cover / Report Header.** Contains: Product name (Nikti); Report name ("Dataset Inspection Report"); Dataset / Table name; Report ID; Inspection Run ID; Generated date/time; Source file; Row count; Column count; Engine version; Report schema version. This page should feel like a formal technical dossier — not a dashboard, not a BI page.

**Inspection Snapshot.** The most important page in the report: a one-page factual summary of the dataset.

| Area | What it shows |
|---|---|
| Dataset Size | rows, columns, cells, file size |
| Import Health | parse errors, skipped rows, encoding/delimiter if known |
| Completeness | missing cells, complete rows, all-missing columns |
| Types | numeric, text, category, date/time, mixed-type columns |
| Values | distinctness, duplicate rows, single-value columns |
| Data Checks | count of detected measurable conditions |
| Evidence | fingerprint, run ID, full-data/sampled flag |

This page must answer "What have I just imported?" It must never say "This data is good/bad/ready/problematic."

### 4.2 Layer 2 — Dataset-Level Examination

*Purpose: examine the dataset as a whole before drilling into columns.*

**Dataset Identity** (covers §2.1). Full provenance/identity record; the key fields already appear in the Snapshot, so this section holds the complete record without dominating the front page.

**Import Health** (covers §2.2). Shows whether the import process itself produced measurable issues, as a compact table:

| Import Attribute | Value |
|---|---|
| Rows read | 1,250,000 |
| Columns read | 42 |
| Header detected | Yes |
| Parse errors | 0 |
| Rows skipped | 0 |
| Encoding | UTF-8 |
| Delimiter | Comma |

This is one area where Nikti can immediately feel more serious than standard profiling tools.

**Dataset Shape** (covers §2.3). Shows row count, column count, cell count, column order, empty columns, constant columns, duplicate column names, rows-to-columns ratio, memory footprint, structural fingerprint. Visual: a small structural summary panel, not a dashboard.

### 4.3 Layer 3 — Core Data Examination

*Purpose: present the main objective properties of the data.*

**Completeness** (covers §2.4). One of the clearest sections in the report. Presentation order: overall completeness bar, then column completeness ranking, then row completeness distribution, then Completeness Map, then columns with identical missingness patterns — summary first, ranking second, detailed matrix third, because missingness tables become unreadable quickly otherwise.

**Data Types** (covers §2.5). Presentation: type distribution across dataset, detected type by column, imported type vs working type, mixed-type columns, invalid numeric/date values, type stability percentage. Use neutral language — good: "98.7% of values match numeric format." Avoid: "This column should be numeric."

**Values & Cardinality** (covers §2.6). Presentation: distinct count, uniqueness ratio, top value, top value percentage, rare value count, cardinality band, columns with 100% uniqueness, columns with 100% uniqueness and no missing values. Highly scan-friendly: shows the evidence without assigning labels such as "identifier" or "category."

**Duplicates & Matches** (covers §2.7). Presentation: duplicate rows, duplicate row groups, duplicate column names, exact duplicate columns, identical column fingerprints, identical value sets, identical missingness patterns. Many tools detect duplicate rows but do not present duplicate structures elegantly; this is a strong differentiator.

### 4.4 Layer 4 — Column-Level Examination

*Purpose: help the user understand every column without drowning them in raw statistics. This is the visual and usability heart of the report.*

**Column Cards** (covers §2.15) — the signature feature. Each card contains: column name, position, detected type, missing percentage, distinct count, uniqueness ratio, top value, top value frequency, min/max or length range, most common pattern, mini completeness bar, mini distribution graphic, whitespace / hidden character count where applicable, column fingerprint. Scannable in 10–15 seconds; users are never forced to read a 40-column statistics table unless they choose to.

**Number Profile** (covers §2.8). For numeric columns: min, max, mean, median, standard deviation, quartiles, percentiles, IQR, zero count, positive/negative count, values outside fixed IQR boundary, histogram, Quartile / IQR Summary. Presentation rule: one compact chart and one statistics table per column, not five charts per column.

**Category Profile** (covers §2.9). Frequency table, top-N values, dominant value percentage, rare categories, before/after trim count, before/after case-normalization count, category concentration chart. No judgement — show the measured change under exact normalization rules.

**Date & Time Profile** (covers §2.10). Earliest date, latest date, date range, records per year/month/day, invalid date count, duplicate timestamp count, date gap listing, calendar coverage chart. Date gaps are shown factually, e.g. "No records occur between 2024-03-01 and 2024-03-17," never as "Suspicious date gap detected."

**Text Profile** (covers §2.11). Min/max/average/median length, length distribution, empty strings, whitespace-only values, line breaks, tabs, token count, average token count, uppercase/lowercase/mixed-case counts, special character count. Makes Nikti feel meaningfully richer than standard profilers, especially for operational and customer datasets.

**Format Patterns** (covers §2.12) — a signature section. Example pattern table:

| Pattern | Count | Percentage |
|---|---|---|
| AAA-9999 | 82,410 | 71.2% |
| AA-999-AA | 21,044 | 18.2% |
| 999999 | 8,901 | 7.7% |

Pattern examples remain mechanical: character classes, length, separators, prefix/suffix forms. No semantic labels.

**Whitespace & Hidden Characters** (covers §2.13). Leading/trailing whitespace count, whitespace-only values, tabs inside values, newlines inside values, non-breaking spaces, zero-width spaces, control characters, affected columns, affected rows. Invisible characters are made visible using safe symbols or labels, e.g.:

| Character Type | Count |
|---|---|
| Leading spaces | 12,410 |
| Trailing spaces | 8,220 |
| Non-breaking spaces | 211 |
| Zero-width spaces | 14 |

### 4.5 Layer 5 — Cross-Column and Evidence Review

*Purpose: provide higher-level measurable relationships, checks, metadata, and traceability.*

**Row Profile** (covers §2.14). Complete rows, incomplete rows, rows with all missing values, duplicate rows, rows with high missing cell count, rows affected by whitespace, rows affected by hidden characters, row completeness distribution. Avoids the common profiler weakness of being too column-centric.

**Column Pair Measurements** (covers §2.16; previously "Column Relationships"). Must remain carefully bounded.

Allowed: exact duplicate columns; identical fingerprints; identical missingness patterns; identical value sets; Pairwise Numeric Coefficients; top numeric correlation pairs; missingness co-occurrence matrix; pairwise completeness overlap; low-cardinality cross-tab summary — presented as compact numeric tables, never as heatmaps (Amendment 1, §6.11).

Prohibited: causal language; driver language; dependency claims; business interpretation; "important relationship" labels. Design principle: show coefficients and matrices; do not explain what they "mean."

**Distribution Views** (covers §2.17). Not a separate giant gallery of charts — a visual index of distributions already discussed in the type-specific sections: numeric histograms, category frequency bars, Quartile/IQR summaries, missing vs non-missing bars, top-N value charts, Completeness Map, calendar coverage chart.

**Data Checks** (covers §2.18). A factual checklist of detected measurable conditions:

| Check | Count | Affected Columns | Affected Rows |
|---|---|---|---|
| Missing values present | 122,901 | 18 | 74,221 |
| Duplicate rows | 1,442 | — | 1,442 |
| Leading/trailing whitespace | 18,622 | 7 | 13,904 |
| Invalid date values | 91 | 2 | 91 |
| Mixed-type values | 4,100 | 3 | 4,100 |

Avoid red-heavy warning design. These are facts, not alarms.

**Metadata Coverage** (covers §2.19). Table description present/absent, column descriptions present/absent, owner present/absent, tags present/absent, import notes present/absent, related reports, metadata coverage percentage. Useful but not prominent; belongs near the end.

**Evidence Trail** (covers §2.20) — the final formal evidence section. Includes: source object ID, source fingerprint, inspection run ID, report ID, inspection timestamp, engine version, report schema version, records inspected, full-data/sampled flag, sampling method if applicable, execution duration, related reports, event log references. Makes the report audit-grade.

### 4.6 Recommended Report Order

1. Cover / Report Header
2. Inspection Snapshot
3. Dataset Identity
4. Import Health
5. Dataset Shape
6. Completeness
7. Data Types
8. Values & Cardinality
9. Duplicates & Matches
10. Column Cards
11. Number Profile
12. Category Profile
13. Date & Time Profile
14. Text Profile
15. Format Patterns
16. Whitespace & Hidden Characters
17. Row Profile
18. Column Pair Measurements
19. Distribution Views
20. Data Checks
21. Metadata Coverage
22. Evidence Trail

This preserves the frozen 20 content areas and adds two necessary opening elements (Cover/Header and Inspection Snapshot).

### 4.7 Reading Depths (Report Length Management)

The Inspection Report shall support three reading depths:

1. **Snapshot View** — one-page factual overview.
2. **Standard Review** — section summaries, key tables, key charts, Column Cards.
3. **Deep Evidence Review** — detailed tables, full metric definitions, appendices, evidence trail.

The interactive viewer shall expose all details through navigation and expansion. PDF export shall prioritize readability and may move large detail tables to appendices. The Evidence Trail shall always be included, at every depth.

---

## 5. Key Design Rules

**Rule 1 — Summary before detail.** Every major section begins with a small summary panel before tables or charts. Example:

| Measure | Value |
|---|---|
| Missing cells | 122,901 |
| Missing percentage | 3.8% |
| Complete rows | 812,440 |
| Incomplete rows | 41,220 |

Then show rankings, heatmaps/maps, and details.

**Rule 2 — One section, one question.** Each section answers one clear question.

| Section | Question |
|---|---|
| Import Health | Did the import process preserve readable structure? |
| Completeness | Where are values absent? |
| Data Types | How are values represented? |
| Cardinality | How much value variation exists? |
| Format Patterns | What repeated value formats are present? |
| Evidence Trail | How was this report produced? |

The question guides layout but never appears as subjective interpretation.

**Rule 3 — Column Cards before detailed column tables.** Users see columns as readable cards first, then drill into detailed type-specific sections. This prevents the report from becoming a spreadsheet of statistics.

**Rule 4 — Charts must support evidence, not decorate.** Use charts only where they reduce cognitive load: Completeness Map, histogram, Quartile/IQR summary, top-N bar chart, calendar coverage chart. No decorative charts, no oversized dashboard cards, no KPI-style drama.

**Rule 5 — Tables must be narrow and scannable.** Avoid 25-column tables; prefer several focused tables. A table should usually answer one question — self-contained titles, meaningful ordering, no unnecessary repetition, no overwide tables with too many columns.

**Rule 6 — Use factual labels, not evaluative labels.**

Use: Detected, Count, Percentage, Affected rows, Affected columns, Pattern, Frequency, Range, Boundary.

Avoid: Bad, Poor, Suspicious, Problem, Error (except "parse error" or "technical error"), Risk, Recommendation, Quality score.

---

## 6. Visual Design System

### 6.1 Design Intent

The Nikti Inspection Report shall be designed as a premium dataset examination dossier. It should feel: precise, calm, evidence-grade, readable, technically serious, visually distinctive, export-ready.

It should not feel like: a BI dashboard, a spreadsheet dump, a Jupyter notebook, a colourful infographic, a SaaS analytics page, a compliance form, an AI-generated insight report.

The report must attract users through clarity, polish, evidence design, and confidence — not through interpretation, decoration, or visual drama.

### 6.2 Visual Personality

The visual personality follows the DataSutra design philosophy:

| Principle | Report Interpretation |
|---|---|
| Precision | Every layout element should feel engineered. |
| Calmness | Avoid visual noise, alarms, and colour overload. |
| Transparency | Show what was measured and how it was produced. |
| Density Without Clutter | Present many facts without overwhelming the reader. |
| Respect for Data | The data remains primary; decoration stays secondary. |

The report should feel closer to a scientific examination report than a marketing document.

### 6.3 Colour System

Use only the finalized DataSutra foundation palette. Steel Blue is **not** part of this palette and must not be used.

**Foundation Colours**

| Role | Colour | Hex | Use |
|---|---|---|---|
| Primary text | Graphite | #26282B | headings, body, main labels |
| Main background | Ivory | #F4F2ED | report background |
| Cards / panels | Soft White | #FAF9F6 | section cards, column cards |
| Secondary text | Slate | #6A7076 | metadata, captions, secondary labels |
| Borders / dividers | Pale Sand | #DED8C9 | rules, card borders, table separators |

**Accent Colours**

| Role | Colour | Hex | Use |
|---|---|---|---|
| Primary accent | Oxide Red | #A33A2A | section markers, active selection, important evidence markers |
| Secondary emphasis | Copper | #B87333 | metadata highlights, fingerprints, provenance cues |
| Information / completion | Muted Teal | #4F7C78 | completed inspection state, informational confirmation |
| Warning / caution | Amber | #C88A2A | technical warnings only |
| Error | Oxide Red | #A33A2A | parse failures, unreadable records, engine failure |

**Colour Rules.** Oxide Red is allowed only as a small-area accent: section number, selected item marker, active tab, thin left rule, highlighted chart bin, or important evidence marker — it is the DataSutra primary-action/active-selection colour, and the report must never use it as a large background or as a generic "warning wash." Do not use red backgrounds for missing values, duplicates, high cardinality, whitespace, mixed formats, or other detected conditions — those are facts, not failures. Avoid traffic-light design: green/amber/red implies judgement, and the Inspection Report must avoid visually suggesting "good / bad / risky" unless the item is a real technical error. No neon colours, no gradients, no rainbow palettes.

### 6.4 Surface System

| Surface | Colour | Use |
|---|---|---|
| Level 0 | Ivory #F4F2ED | full report background |
| Level 1 | Soft White #FAF9F6 | major report sections |
| Level 2 | #F0EDE6 | selected or expanded surfaces |
| Borders | Pale Sand #DED8C9 | card borders, section dividers |
| Focus / active | Oxide Red | thin border or marker only |

No heavy shadows, no floating cards, no SaaS-style glass panels. If shadow is needed in the interactive report viewer, use it only for floating panels or tooltips, never for ordinary report sections.

### 6.5 Typography

| Use | Typeface |
|---|---|
| Report text | Source Sans 3 |
| Headings | Source Sans 3 Semibold |
| Tables | Source Sans 3 |
| Numeric values | JetBrains Mono or tabular numerals |
| Fingerprints / IDs / patterns | JetBrains Mono |

Use two fonts only. JetBrains Mono is used only where the value itself is technical: row counts, column counts, percentages, fingerprints, hashes, pattern signatures, type badges, object IDs. Never use the mono font for normal prose.

**Digital Viewer Typography Scale**

| Element | Size |
|---|---|
| Report title | 28px |
| Section header | 20px |
| Subsection header | 16px |
| Body text | 14px |
| Metadata | 12px |
| Caption | 11px |
| Chart tick labels | 11px minimum |

Do not go below 11px in the digital viewer. PDF may use print-equivalent sizing, but the apparent reading size must match the digital hierarchy; captions and metadata must remain legible when printed.

### 6.6 Page Structure

Each report page uses a consistent dossier layout:

- **Running header** — "Nikti Inspection Report", dataset/table name, short report ID or fingerprint.
- **Section header** — section number, section name, short factual subtitle.
- **Summary block** — 3–6 key measures.
- **Evidence body** — tables, cards, compact charts, matrices/tables.
- **Footer** — page number, generated timestamp, report schema version, short fingerprint where space permits.

This ensures the report feels formal, navigable, and audit-ready.

### 6.7 Section Header Style

Example:

> **06  Completeness**
> Where values are absent in the dataset.

The section number may use Oxide Red or Slate. The title uses Graphite. The subtitle uses Slate.

Good subtitles: "Where values are absent in the dataset." / "How values are represented across columns." / "Repeated values, unique values, and value concentration." / "Mechanical format patterns detected in values."

Avoid subtitles like: "Where the dataset has problems." / "Fields that need attention." / "Data quality risks." / "Suspicious patterns." Section language must remain factual.

### 6.8 Inspection Snapshot Page

The visual hook of the report — the most polished page — appearing immediately after the cover/header. Use compact evidence tiles arranged in a grid:

| Tile | Example |
|---|---|
| Rows | 1,240,882 |
| Columns | 42 |
| Cells | 52,117,044 |
| Missing Cells | 122,901 |
| Duplicate Rows | 1,442 |
| Mixed-Type Columns | 3 |
| Parse Errors | 0 |
| Full Inspection | Yes |
| Dataset Fingerprint | DXR-A82F-4B31 |

Snapshot rules: large numbers, small labels; JetBrains Mono for values; Soft White cards on Ivory background; thin Pale Sand borders; Oxide Red only for active/highlight markers, never to dramatize values; no KPI dashboard styling; no green/red judgement cues; each tile links to its detailed section in the interactive viewer. This page should make the user feel: "This dataset has been professionally examined."

### 6.9 Column Cards

A signature feature of the Inspection Report.

**Card appearance**

| Property | Specification |
|---|---|
| Background | Soft White |
| Border | 1px Pale Sand |
| Radius | 4px |
| Shadow | none |
| Header text | Graphite Semibold |
| Metadata text | Slate |
| Technical values | JetBrains Mono |
| Active / selected marker | 3px Oxide Red left border, viewer only |

**Content.** Column name, column position, detected type badge, missing percentage, distinct count, uniqueness ratio, top value, top value frequency, min/max or length range, most common pattern, mini completeness bar, mini distribution thumbnail, whitespace/hidden character count where applicable, column fingerprint where available.

**Evidence tag chips** — see the controlled tag system in §6.13. Detected-condition chips may include: "Missing values present," "Mixed types detected," "Whitespace present," "100% uniqueness," "Pattern variation detected." Never use chips such as "Bad," "Risk," "Poor," "Suspicious," "Recommended Fix."

Column Cards must be compact but not cramped — the user should be able to scan 30–40 cards without fatigue.

### 6.10 Tables

Tables are the primary evidence surface in the Inspection Report; charts are secondary.

**Table visual rules**

| Element | Specification |
|---|---|
| Header background | #F0EDE6 |
| Header bottom border | 1px Pale Sand |
| Horizontal rules | 1px very pale divider |
| Vertical rules | avoid unless necessary |
| Row height | 32px standard, 28px compact |
| Cell padding | 8px horizontal, 4px vertical |
| Numeric alignment | right-aligned |
| Text alignment | left-aligned |
| Missing/null display | "—" in Slate |

**Design rules.** Avoid tables with more than 8–10 visible columns; split wide evidence into focused tables; use sorting and sticky headers in the interactive viewer; use grouped sections rather than massive all-purpose tables; provide a downloadable detail table where the PDF view must remain compact.

Good headings: Count, Percentage, Affected Rows, Affected Columns, Distinct Values, Missing Values, Pattern Count. Avoid: Score, Risk, Severity, Rating, Quality Grade.

### 6.11 Charts and Visualizations

Charts are secondary evidence. They must compress evidence, not decorate the report. The Inspection Report keeps charts subordinate to tables, with a **maximum of one chart per report section**.

**Allowed Inspection Report visuals:** histograms; bar charts; missingness charts (Completeness Map only, restricted to missingness/completeness); Pareto charts where Top-N contribution matters; compact mini-bars; compact distribution thumbnails.

**Restricted / avoid in Inspection Report V1** (Amendment 1 — authoritative conflict resolution; supersedes any earlier mention of heatmaps, box plots, or correlation matrices elsewhere in this document):

- Generic heatmaps are excluded from V1 Inspection Report. A **Completeness Map** may be used, but only for missingness/completeness.
- Box plots are replaced by a **Quartile / IQR Summary** in V1.
- Correlation and pairwise column measurements are presented as compact numeric tables (**Pairwise Numeric Coefficients**), never as heatmaps.
- Scatter plots, exploratory heatmaps, correlation heatmaps, decorative dashboards, 3D charts, animated charts, and rainbow colour scales are not used in the core Inspection Report. Scatter plots, exploratory heatmaps, correlation heatmaps, and box plots belong to Analysis/Wrangler, not the core Inspection Report.

**Chart rules**

| Rule | Specification |
|---|---|
| Primary data colour | Slate |
| Highlight colour | Oxide Red, max 10% visual area |
| Secondary series | Muted Teal |
| Tertiary series | Copper |
| Gridlines | minimal, pale |
| Axes | 1px Slate |
| Animation | none |
| Maximum categories | 20 visible, then "Other" |
| Histogram bins | default 20, max 50 |
| Export | readable in PDF, HTML, print, grayscale |

Every chart must have a corresponding table or data values — users are never forced to interpret a chart alone.

### 6.12 Visual Treatment of the Frozen Report Sections

| Section | Primary Surface | Secondary Visual |
|---|---|---|
| Dataset Identity | metadata table | fingerprint block |
| Import Health | compact table | status strip |
| Dataset Shape | summary table | small structure panel |
| Completeness | ranking table | missingness bar chart / Completeness Map |
| Data Types | type table | type distribution bar |
| Values & Cardinality | table | Top-N bars |
| Duplicates & Matches | evidence table | duplicate group summary |
| Number Profile | statistics table | histogram / Quartile-IQR Summary |
| Category Profile | frequency table | Top-N bar |
| Date & Time Profile | date summary table | calendar coverage bar |
| Text Profile | text metrics table | length distribution bar |
| Format Patterns | pattern table | pattern frequency bars |
| Whitespace & Hidden Characters | Character Condition Table | affected-column bars |
| Row Profile | row summary table | row completeness bar |
| Column Cards | cards | mini bars / thumbnails |
| Column Pair Measurements | numeric table | no heatmap in V1 |
| Distribution Views | visual index | only approved chart types |
| Data Checks | checklist table | small count bars |
| Metadata Coverage | metadata table | coverage bar |
| Evidence Trail | formal ledger | fingerprint block |

The report remains rich without requiring a heavy visualization system in V1 — the main implementation risk is overbuilding visualizations; the report is stronger by investing in excellent tables, Column Cards, Snapshot design, and export fidelity rather than building too many chart types.

### 6.13 Evidence Tags and Trust Labels

Use a controlled evidence-tag system. The following are the only approved trust labels in the Inspection Report (Amendment 7 — supersedes any earlier "Calculated" label used elsewhere in this document):

| Tag | Meaning |
|---|---|
| Measured | directly computed from data |
| Derived | derived from measurements (replaces "Calculated") |
| Detected | found by a fixed deterministic rule |
| Metadata | source or execution metadata |
| Full Data | based on complete dataset |
| Sampled | based on a sample |
| Pattern | mechanical pattern signature |

The label **Inferred** must not be used in the Inspection Report unless a future architecture explicitly permits it. Inspection stays at Measured, Derived, Detected, and Metadata levels.

### 6.14 Icons

Use icons sparingly: outline icons only, monochrome, 16px standard, 20px toolbar, 24px section icons, 1.75px stroke. No coloured icons, no cartoons, no AI sparkles, no mascots.

| Section | Icon Concept |
|---|---|
| Dataset Identity | fingerprint / file |
| Import Health | arrow into tray |
| Dataset Shape | grid |
| Completeness | filled grid |
| Data Types | type badge |
| Values | list |
| Duplicates | overlapping squares |
| Patterns | code brackets |
| Hidden Characters | eye-off / symbol |
| Evidence Trail | ledger / stamp |

Icons assist orientation only.

### 6.15 Interactive Viewer Behaviour

The report must work as a product interface, not only as exported material.

**Required interactive features:** left report outline; sticky report header; section search; column search; jump to Column Card; filter Column Cards by type; filter Column Cards by detected condition; expand/collapse detailed tables; copy values from tables; chart tooltips with value, percentage, and context; open source Table/Dataset; export current section; print full report; compare with another same-type report when comparison is available.

**Report outline:** Snapshot, Identity, Import Health, Shape, Completeness, Data Types, Values, Duplicates, Column Cards, Number Profile, Category Profile, Date & Time, Text, Patterns, Whitespace, Rows, Column Pair Measurements, Distributions, Checks, Metadata, Evidence Trail — rendered as a Tree / Outline component.

### 6.16 Motion and Microinteractions

Minimal motion only.

Allowed: section fade-in (120ms); panel open (150ms); selected card highlight (300ms fade); search result highlight (300ms fade).

Forbidden: animated charts, bouncing, pulsing, parallax, floating cards, AI sparkle effects, chart growth animations. Motion explains state change; it does not entertain.

### 6.17 Accessibility

Mandatory, not optional:

- WCAG AA contrast
- keyboard navigation
- visible 2px Oxide Red focus state
- scalable text to at least 150%
- charts accompanied by tabular data
- colour never used as the sole indicator
- report readable in grayscale
- PDF searchable and selectable
- chart labels minimum 11px
- data series minimum 2px line thickness where applicable

Every visual cue must have a textual or structural equivalent.

### 6.18 PDF Export

The PDF export must be polished enough to send to a manager, auditor, analyst, or client.

Requirements: polished cover page; Inspection Snapshot immediately after cover; consistent page header/footer; page numbers; dataset name; report ID; generated timestamp; dataset fingerprint; readable charts; clean page breaks; table continuation headers; Column Cards that paginate gracefully; Evidence Trail always included. The PDF must not feel like a browser printout.

### 6.19 HTML Export

The HTML export must preserve the product-like experience: section outline; anchor links; collapsible detail sections; searchable tables where feasible; preserved chart styling; metadata block; evidence trail; responsive desktop layout; no external dependencies unless packaged.

### 6.20 Export Privacy Controls

Interactive reports may display full source references. Exported PDF/HTML reports shall support source-path redaction.

Default export should include: source file name, object ID, dataset fingerprint, report ID, inspection run ID.

Default export should **not** expose full local filesystem paths unless explicitly selected by the user.

### 6.21 Language and Headline Style

Use words such as: Measured, Calculated, Detected, Observed, Contains, Affected Rows, Affected Columns, Pattern, Evidence, Source, Fingerprint. (Where a trust label is meant, use the §6.13 vocabulary — "Derived," not "Calculated.")

Avoid: Discovered, Revealed, Smart, AI-powered, Suspicious, Poor, Serious problem, Risky, Needs cleaning, Recommended fix.

Report section titles should be short and functional: Completeness, Data Types, Values & Cardinality, Format Patterns, Evidence Trail. Do not use marketing headlines inside the report.

### 6.22 Feasibility Audit

| Area | Feasibility Decision |
|---|---|
| Palette | fully feasible; use existing DataSutra tokens |
| Typography | feasible; Source Sans 3 + JetBrains Mono |
| Column Cards | feasible; high value, build as reusable component |
| Snapshot Page | feasible; high value, lightweight |
| Tables | feasible; must be implemented carefully |
| Charts | feasible if restricted to histogram/bar/missingness/Pareto |
| Heatmaps | avoid in V1 Inspection report; reserve for Wrangler or later |
| Correlation visualizations | present as tables, not heatmaps |
| PDF export | feasible but must be treated as a first-class design deliverable |
| HTML export | feasible if based on same report component model |
| Accessibility | feasible if implemented from start |
| Motion | feasible; minimal animation only |

The main implementation risk is overbuilding visualizations. The team is better served investing in excellent tables, Column Cards, Snapshot design, and export fidelity than in building too many chart types.

### 6.23 Visual Doctrine (Freeze Candidate)

The Nikti Inspection Report shall be a premium DataSutra evidence dossier. It shall use the DataSutra palette, Source Sans 3 typography, JetBrains Mono for technical values, restrained Oxide Red accents, Soft White evidence surfaces, compact Column Cards, readable evidence tables, limited purposeful charts, strong report navigation, and export-grade PDF/HTML presentation. Its visual appeal shall come from clarity, hierarchy, precision, and trust — not decoration, dashboard theatrics, or subjective interpretation.

---

## 7. Terminology Standard

The following terminology corrections are authoritative and apply consistently throughout the report, its component names, and its underlying data model. Where any earlier wording in this document conflicts, the right-hand column wins:

| Replace | With |
|---|---|
| Row Issue Index | Row Condition Index |
| Character Issue Table | Character Condition Table |
| Issue Count | Detected Condition Count |
| Correlation Matrix | Pairwise Numeric Coefficients |
| Column Relationships | Column Pair Measurements |
| Box Plot | Quartile / IQR Summary |
| Heatmap | Completeness Map, only where referring to missingness/completeness |
| Calculated (trust label) | Derived |

Additional standing rules:

- Terms such as **problem, risk, suspicious, poor, bad, recommended fix,** and **quality score** shall not be used anywhere in the Inspection Report.
- Do not call any field a "candidate key" — use "Columns with 100% uniqueness" (§2.6).
- The component is a **Column Card**, never a "Column Passport."
- The trust-label vocabulary is fixed to: Measured, Derived, Detected, Metadata, Full Data, Sampled, Pattern (§6.13). **Inferred** is not used in V1.

---

## 8. Implementation Doctrine

1. The Inspection Report freezes 20 user-facing content sections (§2.21), each carrying V1 Essential and V1 Signature measures; nothing outside the Metric Dictionary may be added, and nothing in the Future lists (§2.22) may ship in V1.
2. Every computed measure must be defined in the Metric Dictionary and, where threshold-based, governed by the versioned Threshold Registry (Chapter 3). No metric implies judgement; thresholds only group and display measured conditions.
3. Every metric declares its computation scope (full data, sampled, metadata-only, import logs, derived summary) and sampling is never silent — sampled metrics are tagged **Sampled**.
4. The report is organized into five layers plus a Cover/Header and Inspection Snapshot (Chapter 4), in the fixed order given in §4.6, and supports three reading depths: Snapshot View, Standard Review, and Deep Evidence Review (§4.7). The Evidence Trail is always included at every depth.
5. The report follows the Key Design Rules (Chapter 5): summary before detail, one section one question, Column Cards before detailed tables, charts only as evidence, narrow scannable tables, and strictly factual labels.
6. The report never assigns business meaning, recommends action, or judges fitness for purpose. It never uses evaluative language (Bad, Poor, Suspicious, Problem, Risk, Recommendation, Quality score) and never uses traffic-light or red-warning-wash visual design for detected conditions that are not real technical errors.
7. Column Pair Measurements (formerly Column Relationships) may show coefficients and matrices as compact numeric tables only — never heatmaps — and must never use causal, driver, dependency, or "important relationship" language.
8. Visual design follows the DataSutra system exactly as specified in Chapter 6: the fixed foundation and accent palette (no Steel Blue), Source Sans 3 + JetBrains Mono typography, restrained Oxide Red as a small-area accent only, tables as primary evidence with a maximum of one chart per section, the fixed trust-label vocabulary (§6.13), and export-grade PDF/HTML output with source-path redaction by default (§6.20).
9. All terminology corrections in Chapter 7 are binding throughout the report, its UI labels, and its underlying schema — including component and field renames (Row Condition Index, Character Condition Table, Detected Condition Count, Pairwise Numeric Coefficients, Column Pair Measurements, Quartile/IQR Summary, Completeness Map, Derived).

This is the frozen visual and content doctrine for the Nikti Inspection Report v1.0: it wins on clarity, deterministic evidence, and export-quality presentation — not on claimed intelligence, decoration, or interpretation.
