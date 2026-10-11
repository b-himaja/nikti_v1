# Validation Design Specification v1.0

Frozen developer specification for the Validation subsystem: Validation Ruleset object model, the Validation Ruleset Manager, the Validation Rule Function Catalogue, the Validation Runtime Manager, Validation Results & Validation Report design, Ruleset Import/Export, the Knowledge Repository Ruleset Browser, the Validation Engine Runtime Contract, and Validation Governance/Audit.

This document reflects the final audit amendments; it is the authoritative text. Where wording below differs from any older draft, this document wins.

---

## 1. Validation Ruleset Object Model

### 1.1 Definition
A Validation Ruleset is a reusable Knowledge Object stored in the Knowledge Repository. It contains a set of user-defined validation rules. It may be run against either:

| Target | Location |
|---|---|
| Table | Table Repository |
| Dataset | Project |

The Validation Ruleset does not contain data, validation results, reports, or transformed output.

### 1.2 Core Object Structure
```
ValidationRuleset
  identity
  versions
  metadata
  rule_groups
  rules
  shared_parameters
  missing_value_policy
  compatibility_requirements
  import_export_metadata
  integrity_metadata
```

### 1.3 Top-Level Fields
```json
{
  "ruleset_id": "VRS-0001",
  "ruleset_name": "Customer Master Validation",
  "object_type": "validation_ruleset",
  "repository_id": "KREP-001",
  "state": "active",
  "current_version_id": "VRSV-0001-001",
  "created_at": "...",
  "created_by": "...",
  "last_modified_at": "...",
  "last_modified_by": "...",
  "tags": [],
  "description": ""
}
```

Rules:
- `ruleset_id` is permanent; renaming does not change it.
- Rulesets are stored in the Knowledge Repository.
- A ruleset may be archived, but not hard-deleted if used by reports.

**Ruleset state vs. version state (Amendment 4).** These are separate state machines and must never be conflated:

Ruleset state (top-level): `Draft`, `Active`, `Archived`.
Version state (per version): `Draft`, `Active`, `Superseded`, `Archived`.

`Superseded` is a version state only. The Knowledge Repository Ruleset Browser must never show `Superseded` as the current top-level Ruleset state — it applies to older versions.

### 1.4 Version Model
```json
{
  "ruleset_version_id": "VRSV-0001-001",
  "ruleset_id": "VRS-0001",
  "version_number": "1.0.0",
  "version_state": "active",
  "created_at": "...",
  "created_by": "...",
  "change_summary": "Initial version",
  "ruleset_schema_version": "1.0.0",
  "function_catalogue_version": "1.0.0",
  "ruleset_hash": "sha256:..."
}
```

Rules:
- Draft versions are editable; Active versions are immutable.
- Editing an active version creates a new version.
- Validation execution must always use a specific `ruleset_version_id`.
- Runtime must never execute an unresolved "latest" version.

### 1.5 Execution Target Model
```json
{ "target_object_type": "table", "target_object_id": "TBL-0001", "project_id": null }
```
or
```json
{ "target_object_type": "dataset", "target_object_id": "DST-0001", "project_id": "PRJ-0001" }
```

| Target | Required Context | Log Target |
|---|---|---|
| Table | Table ID | Table Event Log |
| Dataset | Dataset ID + Project ID | Project Operation Log |

Validation against a Table and validation against a Dataset must remain distinct in execution metadata, results, reports and logs (Amendment 3). For Dataset validation, `project_id` is mandatory. For Table validation, `project_id` may be null.

### 1.6 Rule Group Object
```json
{
  "group_id": "G-001",
  "group_name": "Identity Rules",
  "display_order": 1,
  "enabled": true,
  "description": "",
  "rules": []
}
```
A group is not an independent repository object. Disabling a group disables all child rules. Group order is for display only.

### 1.7 Validation Rule Object
```json
{
  "rule_id": "R-001",
  "rule_instance_id": "RVI-001-001",
  "rule_name": "Customer ID must be present",
  "rule_type": "not_missing",
  "enabled": true,
  "severity": "error",
  "target": {
    "target_type": "column",
    "binding_mode": "fixed_column_name",
    "target_columns": ["customer_id"]
  },
  "parameters": {},
  "null_policy": "fail_if_missing",
  "failure_message_template": "customer_id contains missing values."
}
```

Required fields: `rule_id`, `rule_instance_id`, `rule_name`, `rule_type`, `enabled`, `severity`, `target`, `parameters`, `null_policy`, `failure_message_template`.

Rules: a rule must be deterministic; must not modify data; must produce a structured result; may be enabled or disabled; corrective notes, if any, must be user-authored.

### 1.8 Target Types
`table` (whole Table/Dataset), `column`, `column_set`, `row`, `cell`, `reference`, `expression`.

### 1.9 Binding Modes
`fixed_column_name`, `runtime_column_mapping`, `reference_binding`, `expression_binding`. Bindings must be resolved before execution; missing bindings make the affected rule `not_executable`; runtime bindings must be recorded in execution metadata.

### 1.10 Missing Value Policy
Ruleset-level:
```json
{
  "missing_tokens": ["", "NA", "N/A", "NULL"],
  "default_null_policy": "fail_if_missing",
  "blank_string_policy": "treat_as_missing",
  "whitespace_only_policy": "treat_as_missing"
}
```
Rule-level: `fail_if_missing`, `ignore_missing`, `pass_if_missing`, `evaluate_missing_as_value`, `inherit_ruleset_default`. No rule should rely on implicit missing-value handling.

### 1.11 Compatibility Contract
```json
{
  "compatible_target_types": ["table", "dataset"],
  "required_columns": ["customer_id", "email"],
  "optional_columns": [],
  "required_working_types": { "customer_id": "text", "email": "text" }
}
```
Compatibility check runs before execution. Missing required columns make affected rules `not_executable`. A partially compatible ruleset may run only if incompatible rules are skipped and recorded.

### 1.12 Rule Outcomes and Severity
Outcomes: `passed`, `failed`, `not_executable`, `skipped`, `execution_error`. Severities: `critical`, `error`, `warning`, `information`. Severity is user-defined metadata, not system judgement. `warning` is a severity, never an outcome (Amendment 10).

### 1.13 Execution Contract
The Ruleset does not execute itself; execution is handled by the Validation Runtime Manager and the Validation Engine.

Execution input:
```json
{
  "target_object_type": "table",
  "target_object_id": "TBL-0001",
  "project_id": null,
  "ruleset_id": "VRS-0001",
  "ruleset_version_id": "VRSV-0001-001",
  "runtime_bindings": {},
  "execution_options": {},
  "actor": "user"
}
```
Execution output: Validation Results, Rule Execution Results, Validation Summary, Execution Metadata, Validation Report request, Table Event Log or Project Operation Log entry. Validation execution must never modify the Table or Dataset.

### 1.14 Result Shape
```json
{
  "rule_id": "R-001",
  "rule_instance_id": "RVI-001-001",
  "ruleset_id": "VRS-0001",
  "ruleset_version_id": "VRSV-0001-001",
  "target_object_type": "table",
  "target_object_id": "TBL-0001",
  "project_id": null,
  "outcome": "failed",
  "severity": "error",
  "evaluated_count": 125432,
  "passed_count": 125120,
  "failed_count": 312,
  "affected_columns": ["customer_id"],
  "affected_rows_ref": "VRD-0001",
  "evidence_summary": "312 rows contain missing customer_id values.",
  "diagnostics": []
}
```
Large affected-row lists must be stored separately and referenced through `affected_rows_ref` — never embedded (Amendment 14).

### 1.15 Import / Export Contract (summary)
See Chapter 6 for the full specification. In brief: export packages contain ruleset identity, version(s), groups, rules, shared parameters, missing-value policy, compatibility contract, schema version, function catalogue version, integrity hash and export timestamp. Import is into the Knowledge Repository only, never overwrites silently, and imported rulesets remain Draft until validated.

### 1.16 Manager Responsibilities
May: create rulesets, edit Draft versions, add/edit/delete rules, organize into groups, enable/disable rules, edit parameters, edit missing-value policy, validate ruleset definition, save new version, duplicate, archive, import/export.
May not: execute production validation, generate Validation Reports, modify Tables/Datasets, modify Validation Results/Reports, overwrite released versions.

### 1.17 Runtime Manager Responsibilities
May: select target Table/Dataset, select ruleset and version, resolve runtime bindings, check compatibility, run validation, show progress/completion/failure, open Validation Results/Report.
May not: edit ruleset definitions, modify target data, generate reports directly.

### 1.18 Hard Implementation Rules
- Validation Ruleset is a Knowledge Object, stored in the Knowledge Repository.
- It may run against a Table (Table Repository) or a Dataset (Project).
- Ruleset contains no data, no results, no reports.
- Released versions are immutable; editing creates a new version.
- Execution always uses a specific ruleset version; never an unresolved "latest."
- Validation execution never modifies Tables or Datasets.
- Validation Ruleset Manager authors rulesets; Runtime Manager runs them; Validation Engine executes rules; Report Engine generates reports.
- Validation failure means non-conformance to a user-authored rule (Amendment 16) — the system never independently judges data as "bad," "poor," "risky," or "incorrect" beyond what a user-authored rule defines.
- Severity is user-defined metadata.
- Missing-value handling must be explicit.
- Import must never overwrite rulesets silently.

### 1.19 Freeze Statement
A Validation Ruleset is a versioned Knowledge Object stored in the Knowledge Repository. It defines deterministic user-authored validation rules and may be run against either a Table in the Table Repository or a Dataset inside a Project. It contains no data, no results and no reports. It is authored through the Validation Ruleset Manager, executed through Run Validation by the Validation Engine, and every execution produces immutable Validation Results and a Validation Report tied to the exact target object and ruleset version used.

---

## 2. Validation Ruleset Manager

### 2.1 Purpose
The Validation Ruleset Manager (canonical name — "Validation Ruleset Editor" must not appear; "Rule Editor" may be used only for the internal rule-editing form/dialog — Amendment 1) is the authoring screen for Validation Rulesets. It allows users to create rulesets; edit Draft versions; add, edit, delete, enable, disable, group and reorder rules; define targets, parameters, severity, null policy and messages; validate the ruleset definition; save a new version; import/export rulesets; duplicate or archive rulesets. It must not execute production validation — that belongs to Run Validation and the Validation Engine.

### 2.2 Mandatory Separation (Amendment 2)
| Component | Responsibility |
|---|---|
| Validation Ruleset Manager | Create, edit, validate, version Rulesets |
| Knowledge Repository | Store and retrieve Rulesets |
| Validation Runtime Manager / Run Validation | Configure and start validation execution |
| Validation Engine | Execute rules |
| Report Engine | Generate Validation Report |
| Report Repository | Store/register generated Report |

The Manager must not execute validation. The Runtime Manager must not edit rules. The Validation Engine must not generate UI or edit Rulesets. The Report Engine must not re-run validation. No component may modify the target Table or Dataset during validation.

### 2.3 Entry Points
Project Workspace; Knowledge Repository panel (opens selected ruleset); Validation Rulesets menu; Toolbar; Search Results (opens selected ruleset); Dataset context menu (opens Manager with Dataset context). Table context menu direct authoring is optional/future.

### 2.4 Screen Layout
Header/Toolbar; Rule Tree (left) + Rule/Group/Ruleset Editor (main); Diagnostics Bar / Definition Validation (bottom). Do not overbuild with many permanent panels.

### 2.5 Header / Toolbar
Header shows: ruleset name, version number, version state, unsaved-change indicator, definition validation status, current target context (none / Dataset / Table).

Toolbar actions: New Ruleset, Open, Save Draft, Validate Definition, Save New Version (release), Duplicate, Import, Export, Archive, Run Validation (opens Run Validation with ruleset preselected — does not execute).

### 2.6 Rule Tree
Tree of Ruleset → Group → Rule (+ Ungrouped Rules). Functions: add/rename/delete group; enable/disable group; add/edit/duplicate/delete rule; enable/disable rule; move rule within/between groups; search rules; filter invalid rules. Indicators: dirty dot, error icon, disabled icon, reference icon.

### 2.7 Ruleset Editor Panel
Fields: name, description, tags, compatible target types (Table / Dataset / Both — default Both unless deliberately restricted), version (read-only), state (read-only), rule count (read-only), enabled rule count (read-only), last modified (read-only).

### 2.8 Group Editor
Fields: group name, description, enabled toggle, display order (drag/drop), tags. Disabling a group disables all child rules. Deleting a group asks whether to delete or move child rules. Groups are not independent repository objects.

### 2.9 Rule Editor
Fields: rule name, rule type (searchable dropdown), enabled, severity, target type, target columns/fields, binding mode, parameters (dynamic form), null policy, failure message (template), description (optional), tags (optional), corrective note (optional, user-authored text only). Keep advanced fields collapsed by default.

### 2.10 Rule Type Categories in V1
Completeness, Type, Range, Pattern, Values, Uniqueness, Duplicate, Cross-column, Reference, Expression. Full function detail is in Chapter 3, the Validation Rule Function Catalogue.

### 2.11 Target and Binding
Target types: Table, Column, Column Set, Row, Cell, Reference, Expression. Binding modes: Fixed column name, Runtime column mapping, Reference binding, Expression binding. Unresolved bindings block release unless explicitly marked runtime-bound; missing bindings make rules `not_executable` at runtime; runtime bindings must be recorded in execution metadata.

### 2.12 Target Context Preview
If opened with a Dataset/Table context, show a small non-authoritative preview (target type/name, matched vs. missing required columns). If no context: "No target context selected. Ruleset editing is available. Compatibility will be checked during Run Validation." This preview is not production validation.

### 2.13 Parameter Editor
Parameter types and controls: string (text), number (numeric), boolean (checkbox), date (date picker), list (editable list), range (min/max), regex (regex input), column reference (column selector), column set (multi-select), reference object (repository picker), expression (expression editor), tolerance (numeric/date tolerance). Required parameter errors appear inline.

### 2.14 Missing Value Policy Editing
Ruleset-level: missing tokens, blank string policy, whitespace-only policy, default null policy. Rule-level: `fail_if_missing`, `ignore_missing`, `pass_if_missing`, `evaluate_missing_as_value`, `inherit_ruleset_default`. No rule may have implicit missing-value behaviour.

### 2.15 Definition Validation
Structural checks only, not data checks: missing mandatory fields, duplicate rule IDs, missing parameters, invalid parameter types, invalid regex/expressions, unresolved bindings/references, unavailable rule functions, invalid severity, undefined null policy, circular dependencies (if supported). Diagnostics table: Level, Location, Field, Message, Action (jump to item). Errors block Save New Version.

### 2.16 Save Behaviour
**Save Draft** — allowed even if incomplete; work-in-progress.
**Save New Version** — allowed only when definition validation passes. On success: create new `ruleset_version_id`; mark version Active; preserve previous version; update `current_version_id`; refresh Knowledge Repository; record modification in the appropriate log where applicable; make ruleset available to Run Validation / the Validation Engine. Never overwrite previous released versions.

### 2.17 Import / Export (Manager-side)
Export current version or all versions; package includes identity, version metadata, groups, rules, parameters, missing-value policy, compatibility contract, schema version, function catalogue version, hash, export timestamp. Import flow: select package → validate package type/schema → show summary → detect ID conflict → user chooses import as new version / import as duplicate / cancel. Imported ruleset remains Draft until validated. No silent overwrite. Full contract in Chapter 6.

### 2.18 Archive / Duplicate
Archive hides the ruleset from normal selection while preserving versions and report references. Duplicate creates a new Draft ruleset with a new `ruleset_id`, copying the selected version's rules/groups/settings but not usage history or reports.

### 2.19 Error Handling
Knowledge Repository unavailable → show error, preserve draft. Permission denied → disable save/release. Invalid rule/parameter/regex/expression → highlight and show parse error. Duplicate rule ID → show conflicting rules. Missing binding/reference → show diagnostic. Save failure → preserve unsaved changes. Import mismatch → block import. Messages should be short and actionable.

### 2.20 Keyboard Commands
Save Draft (Ctrl+S), Validate Definition (Ctrl+Shift+V), Search Rules (Ctrl+F), Add Rule (Ctrl+N), Duplicate Rule (Ctrl+D), Delete Rule (Del), Undo (Ctrl+Z), Redo (Ctrl+Y), Close (Ctrl+W). All actions must invoke canonical commands, not separate button-specific logic.

### 2.21 UI Standards
Use the existing DataSutra style system: left tree + main editor; Source Sans 3 for UI text; JetBrains Mono for expressions/regex/IDs/hashes; no dark mode in V1; no decorative animation; 32px standard / 28px compact table rows; Oxide Red only for focus/error/active accents; visible keyboard focus.

### 2.22 Empty States
"No Validation Ruleset open. Create a new ruleset, open an existing one, or import a ruleset." / "This ruleset has no rules. Add a rule to begin." / "No Table or Dataset context selected. Compatibility preview is unavailable." / "No definition errors detected."

### 2.23 Acceptance Criteria
Create, open, edit Draft, add/edit/delete/group/reorder rules, enable/disable rules and groups, define target/binding/parameters/severity/null policy/message, validate definition (invalid rules highlighted), save a new released version without overwriting history, import/export, duplicate/archive, ruleset becomes available to Run Validation after release. Manager does not run production validation, modify Tables/Datasets, or generate Validation Reports.

### 2.24 Freeze Statement
The Validation Ruleset Manager is the authoring and versioning interface for Validation Rulesets. It creates valid, reusable validation knowledge. It does not execute validation, does not modify data, and does not generate reports.

---

## 3. Validation Rule Function Catalogue

### 3.1 Function Contract
Every validation function defines: `function_id` (stable ID used in ruleset JSON), `display_name`, `category`, `target_type`, `supported_types`, `parameters`, `default_null_policy`.

Every function returns the standard rule result:
```json
{
  "outcome": "passed | failed | not_executable | execution_error",
  "evaluated_count": 0,
  "passed_count": 0,
  "failed_count": 0,
  "affected_columns": [],
  "affected_rows_ref": null,
  "evidence_summary": ""
}
```
Hard rules: functions must be deterministic; must not modify Table or Dataset data; unsupported functions return `not_executable`; technical failure returns `execution_error`; the catalogue must be versioned.

### 3.2 V1 Function List (30 functions)

**A. Completeness (5):** `not_missing`, `not_blank`, `not_whitespace_only`, `minimum_completeness` (param: `min_ratio`), `one_of_required` (params: `columns`, `minimum_required_count`).

**B. Type Validity (3):** `numeric_compatible` (optional `decimal_separator`, `thousand_separator`), `date_compatible` (optional `date_format`), `boolean_compatible` (`true_values`, `false_values`, optional `case_sensitive`).

**C. Range / Boundary (3):** `min_value` (`min_value`, `inclusive`), `max_value` (`max_value`, `inclusive`), `between_values` (`min_value`, `max_value`, `inclusive_min`, `inclusive_max`). No separate `date_between` — `between_values` handles dates.

**D. Value Set (3):** `allowed_values`, `disallowed_values` (both: `values`, optional `case_sensitive`, `trim_before_compare`), `distinct_count_between` (`min_distinct`, `max_distinct`).

**E. Pattern / Format (3):** `regex_match`, `regex_not_match` (`pattern`, optional `case_sensitive`), `character_pattern_match` (`pattern_signature`, e.g. `AAA-9999`).

**F. Text Length (3):** `min_length`, `max_length`, `length_between`.

**G. Uniqueness and Duplicates (3):** `unique_column`, `unique_column_set` (`columns`, `ignore_rows_with_missing`), `no_duplicate_rows` (optional `include_columns`/`exclude_columns`). No separate `no_duplicate_key` — use `unique_column_set`.

**H. Cross-Column (3):** `column_compare` (`left_column`, `operator`, `right_column`; operators `<, <=, =, !=, >=, >`), `required_if` (`condition_column`, `operator`, `condition_value`, `required_column`), `mutually_exclusive` (`columns`, optional `max_present_count` default 1). No separate `date_order` — use `column_compare`.

**I. Referential (2):** `exists_in_reference`, `not_exists_in_reference` (both: `reference_binding_id`, `reference_column`). Reference binding must be resolved before execution.

**J. Date / Time Format (1):** `date_format_match` (`date_format`).

**K. Expression (1):** `expression_true` (`expression`, `expression_language_version`). Expression restrictions: no external services; no AI/LLM calls; no file access; no data modification; no random functions unless explicitly parameterized and recorded.

**Total: 30 functions** across 11 categories (Completeness 5, Type Validity 3, Range/Boundary 3, Value Set 3, Pattern/Format 3, Text Length 3, Uniqueness/Duplicates 3, Cross-Column 3, Referential 2, Date/Time Format 1, Expression 1).

### 3.3 Deferred from V1
Fuzzy matching; entity resolution; semantic type validation; address validation; email deliverability check; phone number external validation; geocoding validation; probabilistic validation; predictive anomaly detection; AI-based validation; business recommendation functions.

### 3.4 Catalogue Metadata
```json
{
  "catalogue_id": "VALIDATION_FUNCTION_CATALOGUE",
  "catalogue_version": "1.0.0",
  "ruleset_schema_version": "1.0.0"
}
```
Every Ruleset version stores `function_catalogue_version` (Amendment 11 — use this spelling consistently; never `function_catalog_version`). The Validation Engine rejects unsupported function IDs. Deprecated functions may remain executable for old rulesets. Removed functions must not break historical report reproducibility.

### 3.5 Manager Behaviour
For each selected function, the UI must show: allowed target type; supported data types; required parameters; default null policy; short help text; parameter validation errors. Avoid hard-coding separate forms for every rule where metadata-driven rendering is practical.

### 3.6 Runtime Checks
Before executing a function, the Validation Engine must check: function exists; function version is supported; target type is valid; target columns exist; parameter types are valid; null policy is resolved; reference binding is resolved, if required. Missing any required item returns `not_executable`.

### 3.7 Acceptance Criteria
All 30 V1 functions registered; Manager generates rule forms from the catalogue; parameter validation works per function; each function executes against supported Table/Dataset targets and returns the standard result shape; unsupported functions return `not_executable`; execution never modifies target data; catalogue version is recorded in Validation Results and Reports; unit tests exist for every function.

---

## 4. Validation Runtime Manager (Run Validation)

### 4.1 Purpose
The execution screen for running a released Validation Ruleset against a selected Table or Dataset. Allows: select target; select ruleset and version; resolve required mappings/references; review execution options; run validation; monitor progress; open Validation Results and Report. Must not edit rulesets.

### 4.2 Responsibility Split
| Component | Responsibility |
|---|---|
| Validation Ruleset Manager | Create/edit/version rulesets |
| Validation Runtime Manager | Prepare and start validation run |
| Validation Engine | Execute validation rules |
| Report Engine | Generate Validation Report |
| Report Repository | Store registered report |

Runtime Manager must not: edit rules; modify Table/Dataset data; generate reports directly; silently skip invalid rules; register partial reports.

### 4.3 Entry Points
Dataset context menu (Dataset preselected); Table context menu (Table preselected); Project Workspace (target selector); Validation menu; Toolbar; Search Results.

### 4.4 Preconditions
Execution can start only when: a Dataset or Table is selected; a Validation Ruleset is selected; a specific released Ruleset version is selected; the selected Ruleset has passed definition validation; the Validation Engine is available; the Report Repository is available; the target object is accessible; required bindings are resolved; required references are resolved. Execution must be blocked if any required item is missing.

### 4.5 Runtime Panel Layout
Compact run panel/dialog with sections: 1. Target, 2. Ruleset, 3. Compatibility & Bindings, 4. Options, 5. Run / Progress / Result. Do not build a full editor here.

### 4.6 Target Section
Shows: target type (Table/Dataset), target name, target ID, project ID (required for Dataset), row/column count, target fingerprint/version (if available). Table target updates Table Event Log; Dataset target updates Project Operation Log and must record `project_id`. Target data must remain unchanged.

### 4.7 Ruleset Section
Shows: ruleset name/ID, version, version state, rule count, enabled rule count, last validated, compatible target types. Rules: default to latest Active version; allow selection of older released versions; do not allow Draft versions for production execution; archived Rulesets require warning and explicit confirmation; execution must record exact `ruleset_version_id`; never execute unresolved "latest."

### 4.8 Compatibility & Bindings
Before enabling Run, check: target type supported; required columns exist; required working types compatible; runtime column mappings resolved; reference bindings resolved; function catalogue version supported; ruleset schema version supported; ruleset has no definition errors. Show a per-rule status table (Ready / Not Executable + reason + action). Incompatible rules must be visible; user may explicitly skip incompatible rules if allowed; skipped rules must be recorded; compatibility check does not validate data values; diagnostics must be stored in execution metadata.

### 4.9 Runtime Mapping
Shows required field → target column → status (Resolved/Missing). Missing required mapping blocks Run; ambiguous mapping requires user selection; mappings used must be recorded in Validation Results/Report metadata.

### 4.10 Reference Resolution
Shows reference → required? → selected object → status. Unresolved required references block Run; exact reference object/version must be recorded; optional references may be skipped only if the rule allows.

### 4.11 Execution Options
Run in background (default off); Open Validation Report automatically (default on); Validation severity threshold (default All); Stop on first critical failure (default off); Report name (auto-generated). Do not expose engine internals (batch size, memory strategy, thread count, optimizer settings).

### 4.12 Required Warnings
Show a (non-blocking, unless fatal) warning before Run when: target Dataset/Table has changed since the Ruleset was last executed; a previous Validation Report exists for the same target and Ruleset; the selected Ruleset version is archived; validation may require significant processing time.

### 4.13 Run Button Enablement
Enable only when: target selected; ruleset selected; exact ruleset version selected; required bindings resolved; required references resolved; compatibility check completed; incompatible rules resolved or explicitly skipped; Validation Engine available; Report Repository available.

### 4.14 Execution Request
```json
{
  "execution_type": "validation",
  "target_object_type": "table",
  "target_object_id": "TBL-0001",
  "project_id": null,
  "ruleset_id": "VRS-0001",
  "ruleset_version_id": "VRSV-0001-003",
  "runtime_bindings": {},
  "reference_bindings": {},
  "execution_options": {
    "run_in_background": false,
    "open_report_on_completion": true,
    "severity_threshold": "all",
    "stop_on_first_critical_failure": false,
    "report_name": "Validation Report - Customer Master"
  },
  "actor": "current_user",
  "requested_at": "timestamp"
}
```
For Dataset target: `target_object_type: "dataset"`, `target_object_id`, `project_id` required.

### 4.15 Progress States
Validation started → Preparing execution → Executing rules → Processing results → Generating report → Completed. Where practical, show current rule group/rule, rules completed/total, percent complete, elapsed time, estimated remaining time, Cancel button.

### 4.16 Cancellation
Before execution starts: cancel immediately. During rule execution: request graceful cancellation. During result/report generation: stop cleanly if possible. After report registration: cannot cancel. On cancellation: target data remains unchanged; execution status = `cancelled`; partial report must not be registered; diagnostic metadata may be retained.

### 4.17 Completion Behaviour
On success: Validation Results generated; Execution Metadata generated; Validation Report request submitted; Report Engine generates the report; report is registered; the correct log is updated (Table Event Log or Project Operation Log); completion notification is displayed. **The engine itself must not own UI notification rendering — it emits execution status/completion state, and the UI or notification framework displays the user notification (Amendment 7).**

Post-completion actions: View Validation Report; View Validation Results; Compare Validation Reports; Execute Analysis; Execute Transformation; Return to Project/Table Repository.

### 4.18 Failure Behaviour
Categories: Ruleset, Target, Binding, Reference, Engine, System, Report. Handling: preserve diagnostics; identify failed rule where possible; explain error plainly; allow retry after correction; do not modify target; do not register partial report; do not corrupt repository state.

### 4.19 Result Summary Panel
Target, target type, ruleset, version, rules executed/passed/failed/not-executed/skipped, critical/error/warning counts, duration, Report ID.

### 4.20 Log Entry
The log entry written for a validation run is defined once, in §9.9 (Log Routing Rules), which is canonical. Event types come from §9.5 (`validation_run_started`, `validation_run_completed`, `validation_run_completed_with_errors`, `validation_run_cancelled`, `validation_run_failed`). The run outcome is carried in the `outcome` field. For Table targets, `project_id` may be null and the record goes to the Table Event Log; for Dataset targets it goes to the Project Operation Log.

### 4.21 Acceptance Criteria
Validation can run against a Table and against a Dataset; target type/ID recorded; Dataset validation records project ID; exact ruleset version selected and recorded; bindings/references resolvable; compatibility check runs before execution; invalid requests blocked; progress shown; cancellation does not modify target data; Validation Results and Execution Metadata generated; Validation Report generated and registered; correct log updated; failed execution creates no partial reports; target Table/Dataset remains unchanged.

### 4.22 Freeze Statement
The Validation Runtime Manager runs a released Validation Ruleset version against a selected Table or Dataset. It checks compatibility, resolves bindings and references, submits the execution request to the Validation Engine, tracks progress, and opens the resulting Validation Report. It does not edit rulesets, modify data, or generate reports directly.

---

## 5. Validation Results & Validation Report Design

### 5.1 Purpose
Validation produces two outputs: **Validation Results** (machine-readable output of one execution, produced by the Validation Engine) and the **Validation Report** (immutable human-readable report generated from those results by the Report Engine). The Report Engine must not inspect source data directly or re-run validation (Amendment 6); its only input is Validation Results plus execution/report metadata.

### 5.2 Target Ownership
| Target | Location | Log Updated | Report Owner |
|---|---|---|---|
| Table | Table Repository | Table Event Log | Table |
| Dataset | Project | Project Operation Log | Project/Dataset context |

Table validation must record `target_object_type = table`; Dataset validation must record `target_object_type = dataset` and `project_id`. Target data must not be modified. Every result/report must reference the exact Ruleset version used.

### 5.3 Validation Results Object
```json
{
  "validation_result_id": "VRES-0001",
  "execution_id": "VEX-0001",
  "target_object_type": "dataset",
  "target_object_id": "DST-0001",
  "project_id": "PRJ-0001",
  "ruleset_id": "VRS-0001",
  "ruleset_version_id": "VRSV-0001-003",
  "function_catalogue_version": "1.0.0",
  "engine_version": "1.0.0",
  "started_at": "timestamp",
  "completed_at": "timestamp",
  "execution_status": "completed",
  "summary": {},
  "rule_results": [],
  "detail_refs": [],
  "execution_metadata": {}
}
```
`execution_status`: `completed`, `completed_with_errors`, `cancelled`, `failed`. Validation Results are not stored inside the Ruleset or the target Table/Dataset. Large failed-row details must be stored separately and referenced.

### 5.4 Rule Execution Result
```json
{
  "rule_result_id": "VRR-0001",
  "rule_id": "R-001",
  "rule_instance_id": "RVI-001-001",
  "rule_name": "Customer ID must be present",
  "rule_group": "Identity Rules",
  "function_id": "not_missing",
  "target_columns": ["customer_id"],
  "outcome": "failed",
  "severity": "error",
  "evaluated_count": 125432,
  "passed_count": 125120,
  "failed_count": 312,
  "affected_columns": ["customer_id"],
  "affected_rows_ref": "VRD-0001",
  "message": "customer_id contains missing values.",
  "diagnostics": []
}
```
`outcome`: `passed`, `failed`, `not_executable`, `skipped`, `execution_error`. Severity comes from the rule definition; outcome comes from execution; `warning` is a severity, never an outcome.

### 5.5 Failed Detail Reference
```json
{
  "detail_ref": "VRD-0001",
  "detail_type": "failed_rows",
  "rule_result_id": "VRR-0001",
  "row_count": 312,
  "columns": ["customer_id"],
  "storage_ref": "repository-detail-ref"
}
```
Do not embed large row lists inside the report. Detail view is read-only. Detail export is allowed only if the user has permission.

### 5.6 Validation Summary
```json
{
  "total_rules": 42, "enabled_rules": 40, "executed_rules": 38,
  "passed_rules": 31, "failed_rules": 5, "not_executable_rules": 1,
  "skipped_rules": 1, "execution_error_rules": 0,
  "critical_failures": 1, "error_failures": 3, "warning_failures": 1,
  "information_failures": 0, "overall_status": "failed"
}
```
`overall_status`: `passed` (no failed rules, no execution errors), `failed` (one or more rules failed), `completed_with_errors` (one or more rules had a technical execution error), `cancelled`, `failed_execution` (execution failed before usable results).

### 5.7 Execution Metadata
Must record: execution ID; actor; target object type/ID; project ID for Dataset; target fingerprint/version if available; ruleset ID/version ID/hash; rule parameters used; runtime bindings used; reference objects/versions used; function catalogue version; engine version; execution options; timestamps. This matches the provenance rule that validation results must record rule version, rule parameters and execution timestamp.

### 5.8 Validation Report Object
```json
{
  "report_id": "RPT-VAL-0001",
  "report_type": "validation_report",
  "report_schema_version": "1.0.0",
  "report_template_version": "1.0.0",
  "source_validation_result_id": "VRES-0001",
  "execution_id": "VEX-0001",
  "target_object_type": "dataset",
  "target_object_id": "DST-0001",
  "project_id": "PRJ-0001",
  "ruleset_id": "VRS-0001",
  "ruleset_version_id": "VRSV-0001-003",
  "created_at": "timestamp",
  "created_by": "system",
  "report_status": "registered"
}
```
Rules: report generated only by Report Engine; immutable after registration; must not re-run validation; must not inspect source data directly; partial reports must not be registered; every validation execution creates a new report identity. Reports are immutable evidence objects generated by the Report Engine and stored through the Report Repository.

Field naming note: the report carries `report_schema_version` and `report_template_version` — never "Report Version," since the report itself is an immutable snapshot, not a versioned mutable object.

### 5.9 Validation Report Sections (V1)
1. Report Header — report ID, target, project/table context, timestamp
2. Execution Summary — ruleset, version, execution ID, duration, overall status
3. Rule Summary — rules executed, passed, failed, not executable, skipped, errors
4. Severity Summary — critical, error, warning, information counts
5. Validation Findings — grouped failed rules and evidence
6. Not Executed / Skipped Rules — reason and affected rules
7. Corrective Notes — only rule-authored notes, if available
8. Execution Metadata — target, ruleset, bindings, references, engine, hashes
9. Appendix — full rule list, parameters, technical diagnostics, detail references

### 5.10 Validation Findings Table
Per finding: Rule name, Rule group, Function, Severity, Outcome, Target columns, Evaluated count, Failed count, Failure rate, Message, Detail link. Group findings by category where possible: completeness; type validity; range/boundary; value set; pattern/format; uniqueness/duplicates; cross-column; referential; expression.

### 5.11 Corrective Notes (Amendment 9)
Allowed: user-authored corrective notes from the Validation Ruleset; deterministic rule messages; rules requiring review where explicitly marked. Not allowed: system-invented recommendations; AI-generated advice; business interpretation; transformation instructions not authored in the ruleset. Use the label "Rule-authored corrective notes, where available" rather than a generic "Recommendations" section.

### 5.12 Report Viewer Minimum Requirements
Open report; left outline; search report; filter findings by severity; filter findings by outcome; open failed-row detail; open source Table/Dataset; open Ruleset version used; export/print report; compare with another Validation Report only (Amendment 17 — no cross-type comparison against Inspection, Analysis, or Transformation reports in V1). Keep the viewer document-like, not a dashboard.

### 5.13 Report Registration
On success: create immutable report; attach metadata; store in Report Repository; link to Table or Project/Dataset owner; update Table Event Log or Project Operation Log; notify user. On failure: do not register partial report; preserve failure information; allow retry.

### 5.14 Minimum Log Entry
The report-registration log entry uses the same field set as the canonical entry in §9.9, with `event_type` set to `validation_report_registered` (§9.5) and `actor` set to `system`. A report-generation failure uses `validation_report_failed`; a report request uses `validation_report_requested`. The entry must include `execution_id`, `validation_result_id`, `validation_report_id`, `ruleset_id` and `ruleset_version_id`. For Table targets, write to Table Event Log. For Dataset targets, write to Project Operation Log.

### 5.15 Acceptance Criteria
Validation Results created for every run; every rule returns the standard Rule Execution Result; failed-row details stored separately and referenced; Validation Summary is deterministic; Execution Metadata records target, ruleset, version, parameters, bindings and references; Validation Report generated only by Report Engine; report immutable after registration; partial reports never registered; report linked to source Table or Project/Dataset; correct log updated; report can be opened from Runtime Manager and Report Repository; source Table/Dataset remains unchanged.

### 5.16 Freeze Statement
Validation Results are the machine-readable output of one Validation Engine execution. The Validation Report is the immutable human-readable report generated by the Report Engine from those results. Both must reference the exact Table or Dataset, Ruleset version, execution metadata, rule parameters and rule outcomes used in the validation run.

---

## 6. Ruleset Import / Export

### 6.1 Purpose
Moves Validation Ruleset knowledge between Nikti installations or Knowledge Repositories. Applies only to the Validation Ruleset. Must not include Table data, Dataset data, Validation Results, Validation Reports, execution logs, or failed-row details.

### 6.2 Component Responsibility
Validation Ruleset Manager: import/export current or selected Ruleset. Knowledge Repository: store imported/exported Rulesets. Validation Engine, Report Engine, Runtime Manager: not involved. Import/export must never execute validation.

### 6.3 Entry Points
Validation Ruleset Manager (import/export current); Knowledge Repository panel (import/export selected); Ruleset context menu (export/import as version/duplicate from package). Optional later: File menu import/export; Knowledge Pack export.

### 6.4 Package Type (Amendment 12)
One V1 package type: **Validation Ruleset Package**, recommended extension `.nikti-vruleset`. Do not support multi-object Knowledge Packs in V1; Knowledge Pack export is Future, not part of V1 scope.

### 6.5 Export Package Contents
Required: package manifest, ruleset ID, ruleset name, selected version metadata, rule groups, validation rules, rule parameters, shared parameters, missing-value policy, compatibility contract, function catalogue version, ruleset schema version, integrity hash, export timestamp. If used: reference binding declarations, embedded value lists. Package must not include target data, results, reports or logs.

### 6.6 Manifest Shape
```json
{
  "package_type": "validation_ruleset_package",
  "package_schema_version": "1.0.0",
  "exported_at": "timestamp",
  "source_app_version": "1.0.0",
  "ruleset_id": "VRS-0001",
  "ruleset_name": "Customer Master Validation",
  "included_versions": ["VRSV-0001-003"],
  "ruleset_schema_version": "1.0.0",
  "function_catalogue_version": "1.0.0",
  "package_hash": "sha256:..."
}
```

### 6.7 Export Modes
Export Current Version (default) or Export All Versions. Export must not change the Ruleset or create a new version.

### 6.8 Import Modes
If `ruleset_id` does not exist locally: **Import as New Ruleset** (preserve source `ruleset_id`; save as Draft). If it already exists locally: **Import as New Version** (Draft version under existing Ruleset), **Import as Duplicate Ruleset** (generate new local `ruleset_id`), or **Cancel**. No silent overwrite.

### 6.9 Import Validation
Validate: package type, package schema version, package hash, required manifest fields, ruleset schema version, function catalogue version, rule IDs, rule parameters, missing-value policy, reference binding declarations, compatibility contract.

Rules: corrupt package → block; hash mismatch → block; unsupported package schema → block; unsupported ruleset schema → block; unsupported function catalogue → allow Draft import only if readable, but mark errors; unresolved references → allow Draft import, mark unresolved; duplicate rule IDs → allow Draft import only if package readable, but block activation.

### 6.10 Reference Handling
Embedded value list → import with Ruleset. Repository reference object → import declaration only. Runtime-selected reference → preserve runtime requirement. Missing reference → mark unresolved. Do not embed large reference tables; do not auto-resolve references silently; unresolved required references block Active release but do not block Draft import.

### 6.11 Version Handling (Amendment 13)
Imported content enters as Draft; user must validate before release; release creates a local `ruleset_version_id`; original source IDs are preserved in `import_metadata`; existing released versions are never overwritten.
```json
{
  "imported_at": "timestamp",
  "source_ruleset_id": "VRS-0001",
  "source_ruleset_version_id": "VRSV-0001-003",
  "import_mode": "new_version"
}
```

### 6.12 Post-Import Behaviour
Save imported Ruleset/Version as Draft; run definition validation; show diagnostics; allow user to fix issues in the Validation Ruleset Manager; allow release only after validation passes.

### 6.13 Import Summary Dialog
Before confirmation, show: ruleset name, source ruleset ID, included version(s), rule count, function catalogue version, ruleset schema version, reference bindings, conflicts, proposed import mode. Keep this a simple confirmation dialog.

### 6.14 Error Handling
Invalid package type / unsupported package schema / hash mismatch / missing manifest field → block import. Unsupported function → import Draft with error, if readable. Existing Ruleset ID → ask import mode. Existing identical version → show "Already exists." Repository unavailable → block import/export. Permission denied → disable action. Save failure → preserve diagnostics.

### 6.15 Safety Rules
Import only user-selected local files. Do not execute code from the package. Treat expressions as text until validated. Do not include data, reports, logs, or results. Do not overwrite existing Rulesets silently. Do not make imported Rulesets executable until validated.

### 6.16 Acceptance Criteria
Export current/all versions; exported package contains logic/metadata only (excludes data, results, reports, logs); import a valid package; conflicts detected; import as new Ruleset/new version/duplicate; unsupported schema blocks import; unsupported functions and unresolved references are reported; imported content enters as Draft; no released version overwritten; Knowledge Repository updated correctly; import/export never executes validation.

### 6.17 Freeze Statement
Ruleset Import/Export moves Validation Ruleset knowledge only. Export packages contain rules, groups, parameters, policies, compatibility metadata and version metadata, but never data, results, reports or logs. Imports enter the Knowledge Repository as Draft until validated, and existing Rulesets or versions must never be overwritten silently.

---

## 7. Knowledge Repository Ruleset Browser

### 7.1 Purpose
Lists and manages Validation Rulesets stored in the Knowledge Repository. Allows: find Rulesets; view read-only metadata/version history/dependency status/usage references; import/export; archive/restore; load a Ruleset into the Validation Ruleset Manager; load a Ruleset into Run Validation. Must not edit rules or execute validation (Amendment 5).

### 7.2 Scope
V1: Validation Rulesets only. Future: Recipes, Analysis Rulesets, a broader Knowledge Object browser. Do not overbuild V1.

### 7.3 Screen Layout
Left Navigator (Validation Rulesets / Tags / Archive) + Ruleset List + Details Panel.

### 7.4 Ruleset List Columns
Ruleset name, Ruleset ID, Current version, State, Compatible targets, Rule count, Enabled rule count, Last modified, Last validated, Dependency status (required); Tags (optional). Allowed states: Draft, Active, Superseded, Archived. Compatible targets: Table, Dataset, Table + Dataset.

### 7.5 Search and Filters
Search: by name, ID, tag, rule name (if indexed). Filters: State (Draft/Active/Archived), Compatible target (Table/Dataset/Both), Dependency status (Resolved/Unresolved), Validation status (Valid/Invalid), Tag.

### 7.6 Details Panel
Sections: Summary, Versions, Dependencies, Usage — all read-only; no rule editing controls.

### 7.7 Summary Section
Ruleset name, ID, description, current version, state, compatible target types, rule count, enabled rule count, function catalogue version, ruleset schema version, last modified, last validated, created by, tags. All read-only.

### 7.8 Versions Section
Version number, version ID, state, created at/by, change summary, rule count, validation status. Allowed actions: Load Version into Manager (opens the Validation Ruleset Manager); Load Version into Run Validation (opens Run Validation preselected, does not execute); Export Version. No inline editing.

### 7.9 Dependencies Section
Function catalogue, reference binding, runtime mapping, required columns, embedded value list — each with status Resolved / Unresolved / Warning. Unresolved dependencies are fixed in the Validation Ruleset Manager, not in this browser.

### 7.10 Usage Section
Target type (Table/Dataset), target name, project name (if Dataset), ruleset version used, last execution date, Validation Report ID, execution status — read-only references only. Do not create a usage analytics dashboard in V1.

### 7.11 Allowed Actions
Load into Validation Ruleset Manager; Load into Run Validation (opens Runtime Manager, does not execute); Import Ruleset; Export Ruleset; Archive; Restore; View Properties/Versions/Dependencies/Usage.

### 7.12 Disallowed Actions
Inline rule editing; renaming or duplicating rulesets directly (these belong in the Validation Ruleset Manager); adding/removing rules; changing parameters or rule groups; running validation directly; generating reports; deleting historical versions; modifying Validation Results, Reports, Tables, or Datasets.

### 7.13 Import / Export Integration
Browser reuses the Ruleset Import/Export module: calls import/export; shows the result; refreshes the list. Imported Rulesets enter as Draft; no silent overwrite; no validation execution during import/export.

### 7.14 Archive / Restore
Archive: hides from normal list; preserves versions; preserves usage/report references. Restore: returns to normal list; does not alter versions or rule content. Hard delete is not included in V1.

### 7.15 Error Handling
Knowledge Repository unavailable → error, disable actions. Permission denied → disable restricted actions. Ruleset missing/corrupt → item error, block load. Version missing → disable version actions. Dependency unresolved → warning, allow load into Manager. Import/export error → diagnostics/retry. Archive/restore failure → preserve current state.

### 7.16 Acceptance Criteria
List, search, filter Validation Rulesets; view read-only metadata, version history, dependency status, usage references; load into Manager and into Run Validation; import/export; archive/restore; no inline editing, renaming/duplicating, validation execution, or report generation; no modification of Tables, Datasets, Results, or Reports.

### 7.17 Freeze Statement
The Knowledge Repository Ruleset Browser is a read-only retrieval and management interface for Validation Rulesets. It lists, searches, filters, imports, exports, archives, restores and loads Rulesets into the correct context. It does not edit rules, execute validation, modify data, or generate reports.

---

## 8. Validation Engine Runtime Contract

### 8.1 Purpose
The Validation Engine executes one released Validation Ruleset version against one target (Table in the Table Repository, or Dataset in a Project). It produces Validation Results, Rule Execution Results, Validation Summary, Execution Metadata, and a Validation Report Request. It must not modify the supplied Table or Dataset.

### 8.2 Engine Responsibilities
Must: validate the execution request; load the target as read-only; load the exact Ruleset version; resolve runtime bindings; resolve reference bindings; execute rules; aggregate rule results; generate the Validation Summary; generate Execution Metadata; submit a Validation Report Request; expose status, progress, results and cancellation.

Must not: edit Rulesets; modify Tables; modify Datasets; render UI; generate reports directly; persist partial reports; perform transformations.

### 8.3 Required Engine Services
`submitValidationRequest()`, `cancelValidationExecution()`, `getExecutionStatus()`, `getExecutionProgress()`, `getValidationResults()`. Actual implementation may be service classes, Python functions, Rust bridge calls, or internal APIs.

### 8.4 Execution Request
```json
{
  "execution_id": "VEX-0001",
  "target_object_type": "dataset",
  "target_object_id": "DST-0001",
  "project_id": "PRJ-0001",
  "ruleset_id": "VRS-0001",
  "ruleset_version_id": "VRSV-0001-003",
  "runtime_bindings": {},
  "reference_bindings": {},
  "execution_options": { "stop_on_first_critical_failure": false, "detail_level": "standard" },
  "actor": "current_user",
  "requested_at": "timestamp"
}
```
For Table target: `target_object_type: "table"`, `project_id: null`. `target_object_type` must be `table` or `dataset`; `project_id` is required for Dataset; `ruleset_version_id` is required; the engine must never execute unresolved "latest"; runtime and reference bindings are frozen at execution start.

### 8.5 Preconditions
Reject request if: structure invalid; target does not exist / not accessible / cannot be loaded read-only; Ruleset or Ruleset version does not exist; Ruleset version is not executable. Reject or fail gracefully if required resources unavailable. Reject or mark affected rules `not_executable` if: function catalogue unavailable; required bindings unresolved; required references unresolved. Fatal request failures prevent execution; rule-specific failures produce `not_executable` or `execution_error` for affected rules only.

### 8.6 Runtime Pipeline
Validate Request → Load Read-Only Target → Load Ruleset Version → Resolve Bindings → Resolve References → Execute Rules → Aggregate Results → Generate Summary → Generate Execution Metadata → Submit Report Request → Complete.

Rules: pipeline must be deterministic; concurrent rule execution is allowed only if final results remain deterministic; target data must remain unchanged; temporary resources must be released after completion, failure, or cancellation.

### 8.7 Execution States
`queued`, `preparing`, `executing`, `aggregating`, `submitting_report_request`, `completed`, `completed_with_errors`, `cancelled`, `failed`.

### 8.8 Rule Execution Result
```json
{
  "rule_result_id": "VRR-0001",
  "rule_id": "R-001",
  "rule_instance_id": "RVI-001-001",
  "function_id": "not_missing",
  "outcome": "failed",
  "severity": "error",
  "evaluated_count": 125432,
  "passed_count": 125120,
  "failed_count": 312,
  "affected_columns": ["customer_id"],
  "affected_rows_ref": "VRD-0001",
  "message": "customer_id contains missing values.",
  "diagnostics": []
}
```
Outcomes: `passed`, `failed`, `not_executable`, `skipped`, `execution_error`. Severity comes from the rule definition; outcome comes from execution; `warning` is not an outcome; large failed-row details are referenced, not embedded.

### 8.9 Engine Output
```json
{
  "execution_id": "VEX-0001",
  "execution_status": "completed",
  "validation_result_id": "VRES-0001",
  "summary": {},
  "rule_results": [],
  "detail_refs": [],
  "execution_metadata": {},
  "report_request": {}
}
```
The engine produces Validation Results, Rule Execution Results, Validation Summary, Execution Metadata, a Validation Report Request, and Execution Status. The Report Engine handles report generation and registration — the Validation Engine does not render or register the report.

### 8.10 Validation Summary
Same shape and rules as §5.6.

### 8.11 Execution Metadata
Must record: execution ID; target object type/ID; project ID for Dataset; target fingerprint/version if available; Ruleset ID/version ID/hash; function catalogue version; rule parameters used; runtime bindings used; reference objects/versions used; execution options; engine version; started/completed timestamps; actor; cancellation/failure reason, if any.

### 8.12 Progress Contract
```json
{
  "execution_id": "VEX-0001",
  "state": "executing",
  "rules_completed": 12,
  "rules_total": 40,
  "percent_complete": 30,
  "elapsed_ms": 18000,
  "message": "Executing validation rules"
}
```
`percent_complete` may be null if not practical; ETA is optional; `state` and `message` are required; progress must not depend on UI state.

### 8.13 Cancellation Contract
```json
{ "execution_id": "VEX-0001", "cancel_requested": true, "state": "cancelling" }
```
Cancellation must be graceful; target data remains unchanged; completed rule results may remain traceable; final execution status becomes `cancelled`; no partial Validation Report may be registered.

### 8.14 Error Handling
Categories: `request_error`, `ruleset_error`, `binding_error`, `reference_error`, `rule_execution_error`, `engine_error`, `resource_error`, `external_error`.
```json
{
  "execution_id": "VEX-0001",
  "error_category": "binding_error",
  "error_code": "MISSING_RUNTIME_BINDING",
  "message": "Required field 'Customer ID' is not mapped.",
  "affected_rule_ids": ["R-001"],
  "recoverable": true
}
```
Request-level fatal errors stop execution; rule-level errors should affect only the relevant rule where possible; completed rule evaluations remain traceable; repository state must not be corrupted.

### 8.15 Report Request
```json
{
  "report_request_id": "RREQ-0001",
  "report_type": "validation_report",
  "source_validation_result_id": "VRES-0001",
  "execution_id": "VEX-0001",
  "target_object_type": "dataset",
  "target_object_id": "DST-0001",
  "project_id": "PRJ-0001",
  "ruleset_id": "VRS-0001",
  "ruleset_version_id": "VRSV-0001-003",
  "requested_at": "timestamp"
}
```
Validation Engine submits the request; Report Engine generates the report; Report Repository stores the registered report; partial reports must not be registered.

### 8.16 Minimal Performance Requirements
Avoid unnecessary full-data copies; minimise repeated scans; support large Tables and Datasets; support concurrent rule execution where safe; release temporary resources after execution; remain deterministic regardless of execution strategy. No fixed timing target in this contract.

### 8.17 Acceptance Criteria
Valid requests accepted; invalid requests rejected before execution; engine runs against Tables and Datasets; target data never modified; exact Ruleset version used and recorded; bindings/references applied correctly; each rule returns the standard result shape; Validation Summary and Execution Metadata generated; Validation Report Request submitted; status/progress queryable; cancellation works safely; errors classified consistently; failed execution does not create incomplete reports or inconsistent state; execution is deterministic.

### 8.18 Freeze Statement
The Validation Engine Runtime Contract defines how the engine executes a released Validation Ruleset version against a Table or Dataset. It validates the request, loads the target read-only, resolves bindings and references, executes rules deterministically, produces Validation Results and Execution Metadata, submits a Validation Report Request, exposes status/progress/cancellation, and never modifies target data.

---

## 9. Validation Governance / Audit

### 9.1 Purpose
Records which Validation Ruleset changed; which version was used; which Table or Dataset was validated; who ran validation; when; what result/report was produced; where the evidence is stored. This is an audit/provenance layer, not an enterprise workflow system.

### 9.2 V1 Scope
Include: Ruleset version history; Ruleset import/export audit; Ruleset archive/restore audit; validation execution audit; Validation Result provenance; Validation Report provenance; Table Event Log entry (Table validation); Project Operation Log entry (Dataset validation); simple permission hooks.

Exclude (Amendment 19 — move to Future/Reserved Extension Points if present anywhere): approval workflow; maker-checker process; electronic/digital signatures; retention-policy engine; enterprise RBAC; external GRC integration; tamper-evident ledger/blockchain; separate governance dashboard; Knowledge Pack export; AI-based validation; fuzzy matching; entity resolution; semantic type validation; external email/phone/address validation.

### 9.3 Audit Locations
Ruleset created/draft saved/version released/imported/exported/archived/restored → Ruleset history. Validation run on Table → Table Event Log. Validation run on Dataset → Project Operation Log. Validation Result created → Result metadata. Validation Report created → Report metadata + Table/Project log. Validation failed/cancelled → Table Event Log or Project Operation Log. Do not create a new audit repository in V1.

### 9.4 Standard Audit Event Shape
```json
{
  "audit_event_id": "AUD-0001",
  "event_type": "validation_run_completed",
  "timestamp": "timestamp",
  "actor": "current_user",
  "context_type": "project",
  "project_id": "PRJ-0001",
  "target_object_type": "dataset",
  "target_object_id": "DST-0001",
  "ruleset_id": "VRS-0001",
  "ruleset_version_id": "VRSV-0001-003",
  "execution_id": "VEX-0001",
  "validation_result_id": "VRES-0001",
  "validation_report_id": "RPT-VAL-0001",
  "outcome": "completed",
  "message": "Validation completed."
}
```
Audit events are append-only; existing audit events are not edited; failed operations should create audit events where possible; audit events must not contain full source data.

### 9.5 Event Types
Ruleset: `ruleset_created`, `ruleset_draft_saved`, `ruleset_version_released`, `ruleset_definition_validation_failed`, `ruleset_imported`, `ruleset_exported`, `ruleset_archived`, `ruleset_restored`.
Runtime: `validation_run_started`, `validation_run_completed`, `validation_run_completed_with_errors`, `validation_run_cancelled`, `validation_run_failed`.
Report: `validation_report_requested`, `validation_report_registered`, `validation_report_failed`.

### 9.6 Ruleset Version History Fields
`ruleset_id`, `ruleset_version_id`, `version_number`, `created_at`, `created_by`, `change_summary`, `based_on_version_id` (if applicable), `ruleset_hash`, `function_catalogue_version`, `ruleset_schema_version`, `definition_validation_status` — all required except `based_on_version_id`. Released versions are immutable; editing creates a new version; previous versions remain available; archiving does not delete version history.

### 9.7 Validation Execution Provenance
Every Validation Result must record: `execution_id`, `target_object_type`, `target_object_id`, `project_id` (required for Dataset), `target_fingerprint` (if available), `ruleset_id`, `ruleset_version_id`, `ruleset_hash`, `function_catalogue_version`, `runtime_bindings`/`reference_bindings` (if used), `rule_parameters_used`, `engine_version`, `started_at`, `completed_at` (if completed), `actor`, `execution_status`.

### 9.8 Validation Report Provenance
Every Validation Report must record: `report_id`, `report_type` (`validation_report`), `report_schema_version`, `report_template_version`, `source_validation_result_id`, `execution_id`, `target_object_type`/`target_object_id`, `project_id` (required for Dataset), `ruleset_id`/`ruleset_version_id`, `created_at`, `created_by`. Report generated only by Report Engine; immutable after registration; stored in Report Repository; linked to the originating Table or Project/Dataset context; not edited to correct evidence.

### 9.9 Log Routing Rules
This section is the canonical definition of the Validation log entry; §4.20 and §5.14 refer to it and must not redefine it.

Table → Table Event Log (`project_id` may be null). Dataset → Project Operation Log (`project_id` mandatory).
```json
{
  "event_type": "validation_run_completed",
  "target_object_type": "dataset",
  "target_object_id": "DST-0001",
  "project_id": "PRJ-0001",
  "ruleset_id": "VRS-0001",
  "ruleset_version_id": "VRSV-0001-003",
  "execution_id": "VEX-0001",
  "validation_result_id": "VRES-0001",
  "validation_report_id": "RPT-VAL-0001",
  "started_at": "timestamp",
  "completed_at": "timestamp",
  "actor": "current_user",
  "outcome": "completed"
}
```

### 9.10 Permission Hooks
`ruleset:create`, `ruleset:edit`, `ruleset:release`, `ruleset:import`, `ruleset:export`, `ruleset:archive`, `validation:run`, `validation:view_results`, `report:view`, `validation:export_details`. In V1 these may all resolve to the current local user, but developers must still route checks through a common function.

### 9.11 Immutability Rules
Released Ruleset versions are immutable. Validation Results are immutable. Validation Reports are immutable. Table Event Log is append-only. Project Operation Log is append-only. Archived Rulesets are hidden, not deleted. Historical Ruleset versions used by reports remain resolvable. Failed executions must not register partial reports. Audit entries must not store full Table/Dataset data. Import/export must never modify Table/Dataset data.

### 9.12 Privacy / Export Rules
Audit/report exports may include: IDs, timestamps, target name, target fingerprint, Ruleset ID/version, engine version, execution summary, report metadata. Do not include by default: full local file paths, full failed-row data, hidden detail objects, source data, unrelated project history. Failed-row detail export requires explicit user action and permission.

### 9.13 Minimum UI Exposure
No separate audit dashboard in V1. Show provenance in existing places: Validation Ruleset Manager (version history, change summary, validation status); Knowledge Repository Ruleset Browser (read-only usage/dependency references); Validation Runtime Manager (execution ID, target, Ruleset version, status); Validation Report (execution metadata/provenance section); Table or Project activity view (validation run and report creation entries).

### 9.14 Failure Audit
Ruleset definition validation failed → Ruleset/version + diagnostic summary. Validation execution failed → execution ID, target, Ruleset version, failure category. Validation cancelled → execution ID, actor, cancellation time. Report generation failed → report request ID, validation result ID, reason. Import/export failed → package/Ruleset metadata, reason. Do not register partial reports.

### 9.15 Acceptance Criteria
Ruleset version history recorded; import/export/archive/restore audited; Table validation writes Table Event Log; Dataset validation writes Project Operation Log; Validation Results record target/version/parameters/bindings/timestamps; Validation Reports record source result/target/version/report schema+template version; released versions, Results, Reports and logs are immutable/append-only; failed/cancelled validations are auditable; failed executions do not register partial reports; permission hooks exist for core actions; audit entries do not store full source data.

### 9.16 Freeze Statement
Validation Governance/Audit records Ruleset lifecycle events and validation execution events. It preserves exact Ruleset version, target object, runtime bindings, rule parameters, execution metadata, result/report references and audit events. It must not modify source data, overwrite historical evidence, register partial reports, or store full source data inside audit records.

---

## 10. Cross-Cutting Test Requirements (Amendment 18)

**Function Catalogue Tests:** unit test every V1 validation function; test null policy behaviour; test unsupported parameter types; test `not_executable`; test `execution_error`.

**Runtime Tests:** run validation against Table; run validation against Dataset; verify `project_id` required for Dataset; verify exact `ruleset_version_id` recorded; verify target data unchanged; verify bindings/references recorded.

**Report Tests:** verify Report generated only from Validation Results; verify partial reports are not registered; verify Report metadata includes target, Ruleset version, execution ID and result ID.

**Import/Export Tests:** valid package imports as Draft; ID conflict handled; unsupported schema blocked; missing reference marked unresolved; no data/results/reports/logs included in package.

**Audit Tests:** Table validation writes Table Event Log; Dataset validation writes Project Operation Log; failed/cancelled execution produces audit entry; audit entry contains no source data.

---

## Final Implementation Doctrine

1. Validation Rulesets define reusable validation knowledge.
2. Run Validation applies a released Ruleset version to a selected Table or Dataset.
3. The Validation Engine executes rules deterministically and produces Validation Results.
4. The Report Engine generates the Validation Report from those results.
5. All outputs reference the exact target, Ruleset version, bindings, parameters and execution metadata.
6. Validation never modifies source data, overwrites historical evidence, or registers partial reports.