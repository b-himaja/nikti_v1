# Report Repository Design Specification v1.0

Frozen developer specification for the Report Repository subsystem: the Report Repository Workspace Master Contract, the Report Object Model, the Report Repository UI Shell, Report Object Panels/Views, Report Context Rules, the Report Repository Integration Contract, and Report Repository Governance/Audit.

This document reflects the final audit amendments — all 20 items on the Report Repository Design v1.0 amendment sheet have been merged into the chapter bodies below, and the 55-rule Final Report Repository Freeze Rules are included as their own chapter. Where wording below differs from any older draft, this document wins; it is the authoritative text.

---

## 1. Report Repository Workspace Master Contract

### 1.1 Purpose
The Report Repository Workspace is the workspace for browsing, opening, searching and managing immutable Nikti Reports. It allows users to:
- list Reports
- search and filter Reports
- open Reports read-only
- inspect Report metadata and source references
- navigate to source Project / Dataset / Table / execution
- route Report export to Export Flow
- archive / restore Report records, if policy allows

It must not generate, edit or execute Reports.

### 1.2 Core Rule
Report Repository Workspace = read-only evidence browsing and report-management workspace.

- Reports are created by the Report Engine.
- Reports are stored and indexed by the Report Repository.
- Reports are displayed by the Report Viewer.

### 1.3 Scope
**In Scope:** Report listing; Report search and filter; Report metadata display; Report read-only open; source reference navigation; archive / restore state, if supported; export routing; missing-reference handling.

**Out of Scope:** Report generation; Report content editing; Report template authoring; Report Viewer detailed layout; Report Engine internals; Export Flow design; comparison engine; Project Workspace design; Table Repository design.

### 1.4 Responsibility Split
| Component | Responsibility |
|---|---|
| Report Engine | Creates immutable Report objects |
| Report Repository | Stores, indexes and retrieves Report objects |
| Report Repository Workspace | Lists, searches, opens and manages Report records |
| Report Viewer | Displays Report content read-only |
| Project / Table / Dataset context | Stores references to related Reports |
| Export Flow | Exports Reports |

Rules: the Report Repository Workspace must not generate Reports, must not edit Report contents, must not execute engines, and must not replace the Report Viewer.

### 1.5 Ownership and Reference Rule
The Report Repository owns Report storage and indexing. Project, Dataset and Table contexts may store Report references only.

Rules: opening a Report from a Project, Dataset or Table must not change Report ownership; source contexts must not store report content; source contexts store `report_id` / a report reference only.

### 1.6 Report Immutability Rule
Reports are immutable evidence objects.

Rules: Report identity is immutable; Report content is immutable; Report source references are immutable after registration; Reports must not be overwritten; regenerating evidence creates a new `report_id`; viewing, exporting or opening a Report must not modify it.

Permitted administrative state changes: archive, restore, mark unavailable. These must not alter Report content.

### 1.7 Minimum Repository Report Record
```json
{
  "report_id": "RPT-0001",
  "report_type": "analysis_report",
  "report_title": "Customer Analysis Report",
  "report_state": "available",
  "report_schema_version": "1.0",
  "created_at": "2026-07-10T10:40:00Z",
  "created_by": "current_user",
  "generated_by_engine": "report_engine",
  "source_context_type": "project_dataset",
  "source_project_id": "PRJ-0001",
  "source_dataset_id": "DS-0007",
  "source_table_id": null,
  "source_execution_id": "ANRUN-0001",
  "source_ruleset_id": "AR-0001",
  "source_ruleset_version_id": "ARV-0001-002",
  "repository_registered_at": "2026-07-10T10:41:00Z"
}
```

Required fields: `report_id`, `report_type`, `report_state`, `report_schema_version`, `created_at`, `generated_by_engine`, `source_context_type`, `source_execution_id`, `repository_registered_at`.

Optional fields depend on Report type: `source_project_id`, `source_dataset_id`, `source_table_id`, `source_ruleset_id`, `source_ruleset_version_id`, `source_recipe_id`, `source_recipe_version_id`, `source_run_id`.

**Canonical object vs. listing record (Amendment 5).** The canonical stored Report Object uses nested `source_context` and `source_event_ref` objects (see Chapter 2). The flattened record above is what repository list rows and search indexes expose, for filtering and display only. Flattened index fields are derived from the canonical Report Object and must never become a second Report object model.

### 1.8 Allowed Report States
| State | Meaning |
|---|---|
| `registered` | Repository record exists; indexing/opening may not yet be ready |
| `available` | Report can be opened |
| `archived` | Preserved but hidden from default views |
| `unavailable` | Report record exists, but registered content cannot currently be loaded |

Rules: `report_state` must not be used as execution status; execution status belongs to source execution metadata or logs.

**Source-missing vs. content-missing (Amendment 2).** Missing Report content may make the Report `unavailable`. Missing source Project, Dataset, Table, Ruleset, Recipe or execution reference disables navigation only and must not by themselves change `report_state`.

**Registered state clarification (Amendment 14).** `registered` means the repository record exists but indexing/opening is not yet complete. `registered` Reports may appear only in the Registered / Unavailable view, cannot be opened, exported, printed or compared, and may show metadata if metadata exists.

### 1.9 V1 Report Types
Canonical V1 report groups (Amendment 6):
- `inspection_report`
- `validation_report`
- `analysis_report`
- `transformation_audit_report`
- `data_lineage_report`

Optional only if generated in V1: `project_audit_report`, `recipe_execution_report`.

Rules: `report_type` must be stable after registration; each Report must reference one source execution or generation event; a Report must not contain executable logic; a Report must not modify source objects. Optional report types must not appear as required UI views unless that report type is enabled in V1 (Amendment 7); adding a new report type requires a report type catalogue update.

### 1.10 Allowed Workspace Actions
Open Report; Open Report Metadata; Open Source Project; Open Source Dataset; Open Source Table; Open Source Execution / Run; Open Related Operation Log Entry, if available; Search Reports; Filter Reports; Archive Report Record, if policy allows; Restore Report Record, if policy allows; Route to Export Flow; Copy Report ID.

**Disallowed actions:** Edit Report; Regenerate Report in place; Delete Report evidence; Modify Report content; Modify source Dataset / Table / Project; Execute engines; Edit Rulesets or Recipes; Promote Report to Recipe.

### 1.11 Search and Filter Requirements
Minimum searchable fields: `report_id`, `report_title`, `report_type`, `report_state`, `created_at`, `created_by`, `source_project_id`, `source_dataset_id`, `source_table_id`, `source_execution_id`, `source_ruleset_id`, `source_recipe_id`.

Minimum filters: `report_type`; `report_state`; created date range; `source_context_type`; Project; Dataset; Table; source execution; ruleset / recipe reference.

Rules: search and filter must not alter Report state; archived Reports are hidden by default unless the user includes archived records. **V1 search is metadata/index search only** (Amendment 15) — full Report content search is out of scope unless a separate content index is explicitly implemented.

### 1.12 Registration Boundary
The Report Repository Workspace does not register Reports directly through user action. Correct flow:

Engine / Runtime completes source execution → Report Engine generates immutable Report → Report Repository registers and indexes Report → source context stores report reference → Report becomes visible in Report Repository Workspace.

Rules: failed report generation must not create an available Report; partial Report content must not be registered as available; registration failure must show diagnostic/status, not a usable Report.

### 1.13 Source Navigation Rules
Allowed navigation: Report → source Project; Report → source Dataset; Report → source Table; Report → source execution / run; Report → related Project Operation Log entry; Report → related Table Event Log entry, if applicable; Report → related Ruleset / Recipe reference.

Rules: navigation opens the source object in its owning workspace; navigation must not copy, move or re-own the Report. Per the source-missing rule (Amendment 2), a missing source object disables navigation and shows a source-unavailable indicator only — it must not modify the Report or change `report_state`.

### 1.14 Archive / Restore Rules
Archive is administrative state only.

Rules: archive must not delete Report content; archive must not modify Report evidence; archive hides Report from default views; restore makes archived Report visible again; archive / restore should be auditable if audit logging is enabled.

**Archived Report opening (Amendment 13).** Archived Reports are hidden from default views. Archived Reports may open read-only from the Archived Reports view only if product policy allows. Restore is allowed only when policy allows and content is loadable.

Hard rule: no destructive Report delete in V1.

### 1.15 Export Boundary
The Report Repository Workspace may route export actions only.

Rules: Export Flow owns export format and destination handling; the Report Repository Workspace must not directly write exported files; exporting a Report must not modify the Report; export failure must not modify Report state. The canonical export handoff carries `report_id` only, never `content_ref` (Amendment 4) — see §3.13 for the exact shape; Export Flow resolves `content_ref` through the Report Repository.

### 1.16 Missing Reference Handling
Rules: a missing source Project / Dataset / Table must not delete or corrupt the Report; missing Report content must mark the Report as `unavailable` or show a load error; unavailable references must disable dependent navigation actions only; the repository record should remain visible if metadata is available.

### 1.17 Disabled Action Rules
| Condition | Disabled Behaviour |
|---|---|
| Report unavailable | Disable open; allow metadata if available |
| Report archived | Hide from default view; open only from archived view |
| Source object unavailable | Disable source navigation |
| Report Repository unavailable | Disable listing/search/open |
| Export Flow unavailable | Disable export |
| User lacks permission | Disable restricted actions |

### 1.18 Error Handling
| Error | Required Handling |
|---|---|
| Repository unavailable | Show unavailable state; do not open Reports |
| Report missing | Mark unavailable; do not remove reference automatically |
| Report content unreadable | Show load error; keep repository record |
| Source object missing | Show source unavailable; keep Report intact |
| Export failure | Show export error; do not modify Report |
| Archive failure | Keep current state; show error |
| Restore failure | Keep archived state; show error |

### 1.19 Developer Hard Rules
1. Report Repository Workspace is for Report browsing and management.
2. Report Repository Workspace must not generate Reports.
3. Report Repository Workspace must not edit Report contents.
4. Report Repository Workspace must not execute engines.
5. Reports are immutable evidence objects.
6. Every Report must reference one source execution or generation event.
7. Regeneration creates a new Report, never overwrites an existing Report.
8. Project, Dataset and Table contexts may store Report references only.
9. Report Repository stores and indexes Report objects.
10. Report Viewer displays Reports read-only.
11. Export actions route to Export Flow.
12. Archive / restore must not modify Report contents.
13. Reports must not be promoted into Recipes.
14. Missing source references must not delete or corrupt Reports, and disable navigation only.
15. No destructive Report delete in V1.

### 1.20 Acceptance Criteria
Implementation is complete when: the Report Repository Workspace lists registered Reports; the user can search and filter Reports (metadata/index search only); the user can open available Reports read-only; the user can view Report metadata and source references; the user can navigate from a Report to its source Project / Dataset / Table where available; the user can navigate to the source execution or related log entry where available; the Workspace does not generate Reports or edit Report contents; archived Reports are hidden from default views; archive / restore does not change Report contents; export action routes to Export Flow; missing source objects show an unavailable-navigation state without modifying the Report; failed or partial Reports are not listed as available; regeneration creates a new Report identity, never an update to an existing Report.

### 1.21 Freeze Statement
The Report Repository Workspace is a read-only evidence-browsing and report-management workspace built on top of the Report Repository. It lists, searches, filters, opens, inspects and routes immutable Reports, and lets policy-permitted archive/restore change administrative state only. It never generates Reports, never edits Report content, and never executes engines.

---

## 2. Report Object Model

### 2.1 Purpose
Define the canonical Report object stored and indexed by the Report Repository. This model covers: Report identity; Report metadata; Report state; source context references; source execution / generation reference; knowledge object references; log references; content reference and hash; repository registration fields; administrative archive / unavailable fields.

It does not define: Report Viewer layout; Report content section schema; Report generation logic; Export package format; Report Engine internals.

### 2.2 Core Rule
A Report is an immutable evidence object generated by the Report Engine and stored in the Report Repository.

Projects, Datasets and Tables may store report references only. They must not store report content.

### 2.3 Ownership and Mutability
| Object | Owner | Mutable? | Evidence? |
|---|---|---|---|
| Report Object | Report Repository | No, except administrative state | Yes |
| Report Content | Report Repository / content store | No | Yes |
| Report Reference | Project / Dataset / Table context | Yes, as reference list | No |
| Source Execution Metadata | Source engine / runtime / log service | No | Yes |
| Report Viewer State | UI | Yes | No |

Rules: the Report Repository owns Report storage and indexing; Report content is immutable after registration; source contexts store `report_id` references only; opening a Report from a Project, Dataset or Table must not change Report ownership.

### 2.4 Canonical Report Object
```json
{
  "report_id": "RPT-0001",
  "report_type": "analysis_report",
  "report_title": "Customer Analysis Report",
  "report_state": "available",
  "report_schema_version": "1.0",

  "created_at": "2026-07-10T10:40:00Z",
  "created_by": "current_user",
  "generated_by_engine": "report_engine",

  "source_context": {
    "source_context_type": "project_dataset",
    "source_project_id": "PRJ-0001",
    "source_dataset_id": "DS-0007",
    "source_table_id": null
  },

  "source_event_ref": {
    "source_event_type": "engine_execution",
    "source_execution_id": "ANRUN-0001",
    "source_engine": "analysis_engine",
    "source_engine_version": "1.0",
    "source_execution_status": "completed"
  },

  "knowledge_refs": [
    {
      "knowledge_object_type": "analysis_ruleset",
      "knowledge_object_id": "AR-0001",
      "knowledge_object_version_id": "ARV-0001-002"
    }
  ],

  "log_refs": [
    {
      "log_type": "project_operation_log",
      "log_entry_id": "POLE-0001"
    }
  ],

  "content_ref": "report-content-ref",
  "content_format": "nikti_report_json",
  "content_hash": "sha256:...",

  "repository_registered_at": "2026-07-10T10:41:00Z",
  "repository_registered_by": "report_repository"
}
```
This nested shape (`source_context`, `source_event_ref`, `knowledge_refs`, `log_refs`) is the canonical stored Report Object (Amendment 5). Flattened fields used for indexing and list rows (§1.7) are derived from it and are never a second model.

### 2.5 Required Fields
Every Report must have: `report_id`, `report_type`, `report_title`, `report_state`, `report_schema_version`, `created_at`, `created_by` (Amendment 8), `generated_by_engine`, `source_context`, `source_event_ref`, `content_ref`, `content_format`, `content_hash`, `repository_registered_at`.

Rules: `report_id` must never change; `report_type` must not change after registration; `report_title` is generated metadata and is not editable in V1; `content_ref` must point to immutable report content; `content_hash` must match the registered report content.

**`generated_by_engine` vs. `source_event_ref.source_engine` (Amendment 9).** `generated_by_engine` identifies the engine that created the Report object and its content — for normal Reports this is `report_engine`. `source_event_ref.source_engine` identifies the engine/runtime whose execution produced the evidence being reported (e.g. `inspection_engine`, `validation_engine`, `analysis_engine`, `transformation_engine`, `recipe_runtime`). These are distinct fields and must not be conflated.

### 2.6 Allowed Report States
| State | Meaning |
|---|---|
| `registered` | Repository record exists; indexing/opening may still be pending |
| `available` | Report can be opened read-only |
| `archived` | Preserved but hidden from default views |
| `unavailable` | Metadata exists, but registered content cannot currently be loaded |

Allowed transitions: `registered → available`; `registered → unavailable`; `available → archived`; `archived → available`; `available → unavailable`; `unavailable → available`.

Rules: `report_state` is administrative state, not execution status; execution status belongs to `source_event_ref` or source execution metadata.

**Registered state (Amendment 14).** `registered` means the repository record exists but indexing/opening is not yet complete. Registered Reports may appear only in a Registered / Unavailable view, cannot be opened, exported, printed or compared, and may show metadata if metadata exists. Per Amendment 2, a missing source reference must never by itself drive a transition into `unavailable` — only missing or unreadable *content* may.

### 2.7 V1 Report Types
Canonical `report_type` values (Amendment 6): `inspection_report`, `validation_report`, `analysis_report`, `transformation_audit_report`, `data_lineage_report`. Optional only if generated in V1: `project_audit_report`, `recipe_execution_report` (Amendment 7).

Rules: `report_type` must be selected from the approved report type list; `report_type` must be stable after registration; adding a new report type requires a report type catalogue update.

### 2.8 Source Context Object
Every Report must preserve its source context.
```json
{
  "source_context_type": "project_dataset",
  "source_project_id": "PRJ-0001",
  "source_dataset_id": "DS-0007",
  "source_table_id": null
}
```
Allowed `source_context_type`: `table`, `project_dataset`, `project`.

Rules: `source_context_type = table` requires `source_table_id`; `source_context_type = project_dataset` requires `source_project_id` and `source_dataset_id`; `source_context_type = project` requires `source_project_id`. Source context references are immutable after registration. Missing source objects must not delete or corrupt the Report, and disable navigation only (Amendment 2).

### 2.9 Source Event Reference
Every Report must reference the event that produced it.
```json
{
  "source_event_type": "engine_execution",
  "source_execution_id": "ANRUN-0001",
  "source_engine": "analysis_engine",
  "source_engine_version": "1.0",
  "source_execution_status": "completed"
}
```
Allowed `source_event_type`: `engine_execution`, `report_generation_event`.

Allowed `source_engine`: `inspection_engine`, `validation_engine`, `analysis_engine`, `transformation_engine`, `recipe_runtime`, `report_engine`.

Rules: engine-generated Reports must reference exactly one source execution; Reports created from a non-engine repository event must reference one `report_generation_event`; failed or cancelled executions must not create an available Report; `completed_with_warnings` may create an available Report if the Report Engine succeeds.

### 2.10 Knowledge References
Reports may reference exact Knowledge Object versions.
```json
{
  "knowledge_object_type": "analysis_ruleset",
  "knowledge_object_id": "AR-0001",
  "knowledge_object_version_id": "ARV-0001-002"
}
```
Allowed `knowledge_object_type`: `validation_ruleset`, `analysis_ruleset`, `recipe`.

Rules: Validation Reports must reference the `validation_ruleset` version used; Analysis Reports must reference the `analysis_ruleset` version used; Recipe execution Reports must reference the recipe version used; Inspection Reports may have no knowledge reference; knowledge references are immutable after registration.

### 2.11 Log References
Reports may reference log entries.
```json
{
  "log_type": "project_operation_log",
  "log_entry_id": "POLE-0001"
}
```
Allowed `log_type`: `project_operation_log`, `table_event_log`.

Rules: Project / Dataset reports should reference Project Operation Log entries where available; Table reports should reference Table Event Log entries where available; log references must not embed log content inside the Report object.

### 2.12 Report Content Reference
The Report Object stores only a reference to immutable content.
```json
{
  "content_ref": "report-content-ref",
  "content_format": "nikti_report_json",
  "content_hash": "sha256:..."
}
```
Allowed V1 `content_format`: `nikti_report_json`.

Rules: Report content is immutable after registration; Report content must not be overwritten; the Report Object must not embed full report content; the Report Viewer loads report content through `content_ref`; Export Flow creates export files from report content, and export files are not the Report object.

### 2.13 Administrative Fields
Permitted administrative fields:
```json
{
  "archived_at": null,
  "archived_by": null,
  "archive_reason": null,
  "unavailable_reason": null
}
```
Rules: administrative fields must not alter Report content; archive / restore must not change `report_id`, source references, `content_ref` or `content_hash`; no editable report draft state is allowed in V1.

Do not add `last_accessed_at` to the Report evidence object in V1. Access tracking, if needed, belongs to telemetry or audit, not the immutable Report object.

### 2.14 Report Reference Object
Project, Dataset and Table contexts may store lightweight report references.
```json
{
  "report_id": "RPT-0001",
  "report_type": "analysis_report",
  "report_title": "Customer Analysis Report",
  "report_state": "available",
  "created_at": "2026-07-10T10:40:00Z"
}
```
Rules: a Report Reference is not the Report object; a Report Reference must not contain report content; a Report Reference may be refreshed from Report Repository metadata; deleting a Report Reference must not delete the Report.

**Refresh rule (Amendment 16).** Report Reference state is display metadata only — the Report Repository remains the source of truth for the current `report_state`. Before opening, exporting, printing, comparing, archiving or restoring a Report, its current state must be resolved from the Report Repository rather than trusted from a cached reference.

### 2.15 Data Exclusion Rules
The Report Object metadata must not store: source Dataset row values; full transformed data; raw credentials; connection strings; raw secrets; local absolute file paths; temporary UI state; editable report draft state; engine working memory.

Allowed in Report Object metadata: object IDs; execution IDs; ruleset / recipe version IDs; log entry IDs; content references; hashes; counts; statuses; timestamps; actor IDs; diagnostic references.

Rule: report content data rules are governed by report-type-specific content contracts; the repository Report Object must stay metadata-only.

### 2.16 Objects Not Embedded Inside Report Object
Do not embed these inside the Report Object: Project; Dataset; Table; Ruleset; Recipe; Project Operation Log; Table Event Log; execution engine state; editable document draft; export package. Use references only.

### 2.17 Immutability Rules
Immutable after registration: `report_id`, `report_type`, `report_title`, `report_schema_version`, `created_at`, `created_by`, `generated_by_engine`, `source_context`, `source_event_ref`, `knowledge_refs`, `log_refs`, `content_ref`, `content_format`, `content_hash`, `repository_registered_at`.

Mutable administrative fields only: `report_state`, `archived_at`, `archived_by`, `archive_reason`, `unavailable_reason`.

Rules: regeneration creates a new `report_id`; Reports are never overwritten in place; archive / restore is not report content mutation; unavailable state must not rewrite source references.

### 2.18 Developer Hard Rules
1. Report is an immutable evidence object.
2. Report Repository owns Report objects and report content references.
3. Projects, Datasets and Tables store Report References only.
4. Report Object must remain metadata-only.
5. Report Object must not embed full report content.
6. Report Object must not embed Project, Dataset, Table, Ruleset, Recipe or Log objects.
7. Every Report must have stable `report_id`, `content_ref` and `content_hash`.
8. Every Report must reference one source execution or generation event.
9. Report content must not contain executable logic.
10. Report must not modify or own source objects.
11. Report regeneration creates a new `report_id`.
12. `report_schema_version` is not editable report versioning.
13. Archive / restore must not alter Report content.
14. Missing source references must not delete or corrupt the Report, and disable navigation only.
15. Failed or partial report generation must not create an available Report.
16. Report Object Model must not define Report Viewer layout or Export Flow format.

### 2.19 Acceptance Criteria
Implementation is complete when: a developer can create a Report Object with required identity, metadata, source, event and content references (including `created_by`); the Report is stored and indexed by the Report Repository; Project / Dataset / Table contexts can store Report References only; the Report Object remains metadata-only; Report content is accessed through the immutable `content_ref`; the Report has a stable `report_id`, `content_ref` and `content_hash`; the Report links to one source execution or generation event; the Report links to the source Project / Dataset / Table where applicable; the Report links to the Ruleset or Recipe version where applicable; Report state changes do not alter report content; regeneration creates a new Report, not an update to an existing Report; failed or partial report generation does not create an available Report; the Report Object does not embed Project, Dataset, Table, Ruleset, Recipe, Log objects, report content, viewer layout or export packages.

### 2.20 Freeze Statement
A Report is an immutable evidence object, uniquely identified by `report_id`, carrying a canonical nested `source_context` and `source_event_ref`, referencing exactly one source execution or generation event, and pointing to its content only through an immutable `content_ref` and `content_hash`. It is created only by the Report Engine, stored and indexed only by the Report Repository, and referenced — never copied — by Project, Dataset and Table contexts.

---

## 3. Report Repository UI Shell

### 3.1 Purpose
Define the UI shell for finding, opening, inspecting and managing immutable Reports stored in the Report Repository. The shell supports: list Reports; search Reports; filter Reports; inspect Report metadata; open Reports read-only; navigate to source object; route export / print; route same-type comparison, if enabled; archive / restore, if policy allows.

It must not generate Reports, edit Report content, execute engines, or replace the Report Viewer.

### 3.2 Core Rule
Report Repository UI Shell = repository workspace for immutable Report records.

It is a primary repository workspace. It may be opened directly or through a deep link from Project, Dataset or Table context. Opening from another context must not change Report ownership, source references or Report state.

### 3.3 Scope
**In Scope:** repository toolbar; report navigation / filters; report list; report inspector; report open routing; source navigation; export / print routing; same-type compare routing, if enabled; archive / restore UI; repository status display.

**Out of Scope:** Report generation; Report content editing; Report Viewer layout; Report Engine internals; Export Flow design; Print renderer design; Comparison algorithm; Project Workspace design; Table Repository design.

### 3.4 Required Shell Regions
Use the common workspace structure. Required regions: Toolbar; Navigation / Filter Area; Main Report List; Report Inspector; Status Bar.

Rules: do not create a second report viewer inside the shell; do not add report-generation controls; do not add engine execution controls; do not add editable report-content controls.

### 3.5 Open Context
Default context:
```json
{
  "workspace": "report_repository",
  "selected_report_id": null,
  "active_filter": "available_reports"
}
```
Deep-link context:
```json
{
  "workspace": "report_repository",
  "selected_report_id": "RPT-0001",
  "source_context_type": "project_dataset",
  "source_project_id": "PRJ-0001",
  "source_dataset_id": "DS-0007"
}
```
Rules: `selected_report_id` is optional; if supplied, select that Report if available; if the Report cannot be loaded, show unavailable state; deep links must not copy, move or re-own the Report.

### 3.6 Toolbar
Show: workspace title; repository status; search box; active filter summary; selected Report count.

Allowed commands: Search Reports; Clear Search; Refresh; Open Report; Open Metadata; Open Source Object; Export Report; Print Report; Compare Reports, if enabled; Show Archived; Archive Report, if policy allows; Restore Report, if policy allows.

**Canonical command names (Amendment 18).** Toolbar, row actions, context menus and inspector actions must all map to this canonical command list:
- `report.search`
- `report.clear_search`
- `report.refresh_repository`
- `report.open`
- `report.open_metadata`
- `report.open_source`
- `report.export`
- `report.print`
- `report.compare`
- `report.archive`
- `report.restore`
- `report.copy_id`
- `report.retry_load`

Rules: the toolbar must not include Generate Report; the toolbar must not include Edit Report; Export and Print route to Export / Print Flow; Compare routes to Report Comparison only if same-type comparison is enabled.

### 3.7 Navigation / Filter Area
Required navigation groups: All Available Reports; Inspection Reports; Validation Reports; Analysis Reports; Transformation Audit Reports; Data Lineage Reports; Project Audit Reports, if generated in V1 (Amendment 7); Archived Reports; Unavailable Reports.

Required filters: `report_type`; `report_state`; created date range; `created_by`; `source_context_type`; `source_project_id`; `source_dataset_id`; `source_table_id`; `source_execution_id`; `source_ruleset_id`; `source_recipe_id`.

Rules: search scope is local to the Report Repository and is metadata/index search only (Amendment 15); filters must not modify Report state; archived Reports are hidden from default views; unavailable Reports remain visible when the user selects the unavailable view.

### 3.8 Main Report List
Minimum columns: `report_title`, `report_type`, `report_state`, `created_at`, `created_by`, `source_context_type`, `source_object`, `source_execution_id`.

Optional columns: `report_id`, `report_schema_version`, `source_ruleset_id`, `source_recipe_id`, `repository_registered_at`.

Allowed row actions: Open Report; Open Metadata; Open Source Object; Export; Print; Compare, if eligible; Archive, if policy allows; Restore, if archived; Copy Report ID.

Rules: Open Report must open read-only in the Report Viewer; Delete must not be available in V1; Regenerate-in-place must not be available; archive / restore must not alter Report content.

### 3.9 Report Inspector
The inspector is read-only.

Required sections: Report Identity; Report State; Source Context; Source Event / Execution; Knowledge References; Log References; Content Reference; Administrative State.

Minimum fields: `report_id`, `report_title`, `report_type`, `report_state`, `report_schema_version`, `created_at`, `created_by`, `source_context_type`, `source_project_id`, `source_dataset_id`, `source_table_id`, `source_execution_id`, `content_ref`, `content_hash`, `repository_registered_at`.

Allowed inspector actions: Open Report; Open Source Object; Open Source Execution / Run; Open Related Log Entry; Export Report; Print Report; Archive / Restore; Copy Metadata.

Rules: the inspector must not edit Report metadata; must not edit source objects; must not expose report-content editing.

### 3.10 Open Report Command
Open Report sequence:
1. Verify Report metadata exists.
2. Verify `report_state` permits opening.
3. Verify `content_ref` is loadable.
4. Verify `content_hash` if integrity check is enabled.
5. Open Report Viewer with `report_id`.

**Canonical Viewer handoff (Amendment 3).** Step 5 passes `report_id` only — never `content_ref` directly. The Report Viewer resolves `content_ref` and `content_hash` through the Report Repository itself.

Rules: the Report Viewer displays content read-only; the Report Repository UI Shell must not render editable Report content; opening a Report must not modify Report state; if content cannot load, show a load error and keep metadata visible.

### 3.11 Source Navigation
Allowed navigation: Report → source Project; Report → source Dataset; Report → source Table; Report → source execution / run; Report → related Project Operation Log entry; Report → related Table Event Log entry; Report → related Ruleset / Recipe reference.

Rules: "open" means display the source object in its natural workspace; navigation must not change Report ownership; navigation must not modify source object state. A missing source object disables navigation and shows an unavailable state, and must never by itself make the Report `unavailable` (Amendment 2).

### 3.12 Compare Reports Command
Comparison is available only if same-type comparison is enabled for V1.

Eligibility: exactly two Reports selected; both Reports available; same `report_type`; user has permission; comparison service available.

**Comparison boundary (Amendment 17).** Comparison is optional in V1; if disabled, all compare commands must be hidden or disabled; if enabled, comparison is same-type only; comparison must not modify either source Report; persisted comparison output, if any, must be generated as a new Report through the Report Engine.

### 3.13 Export / Print Routing
Canonical export / print handoff (Amendment 4):
```json
{
  "export_source_type": "report",
  "report_id": "RPT-0001"
}
```
`content_ref` is never included in this handoff — Export / Print Flow resolves `content_ref` through the Report Repository.

Rules: Export / Print Flow owns format, rendering and destination handling; the Report Repository UI Shell must not directly write files; exporting or printing must not modify the Report; exported or printed output is not a new Report object.

### 3.14 Archive / Restore UI
Archive requires: confirmation; optional archive reason.

Restore requires: confirmation.

Rules: archive hides Report from default views; restore returns Report to the available view if content is loadable; archive / restore must not change `report_id`, `content_ref`, `content_hash` or source references; no destructive Report delete in V1. Per Amendment 13: archived Reports may open read-only from the Archived Reports view only if policy allows, and restore is allowed only when policy allows and content is loadable.

### 3.15 Disabled Action Rules
| Condition | Required Behaviour |
|---|---|
| Repository unavailable | Disable list/search/open |
| No Report selected | Disable Report-specific actions |
| Report unavailable | Disable open; allow metadata if available |
| Report archived | Hide from default view; show in Archived view |
| Source object unavailable | Disable source navigation |
| Content unreadable | Show load error; keep metadata visible |
| Export / Print Flow unavailable | Disable export / print |
| Compare not eligible | Disable compare |
| User lacks permission | Disable restricted actions |

### 3.16 Error Handling
| Error | Required Handling |
|---|---|
| Repository load failure | Show repository unavailable state |
| Search failure | Show search error; keep previous list if available |
| Report metadata missing | Show unavailable record if reference exists |
| Report content load failure | Show load error; do not remove Report |
| Source navigation failure | Show source unavailable |
| Compare failure | Show comparison error; do not modify Reports |
| Archive failure | Keep current state; show error |
| Restore failure | Keep archived state; show error |
| Export / print failure | Show error; do not modify Report |

### 3.17 Developer Hard Rules
1. Report Repository UI Shell is a repository workspace.
2. It lists and opens Report objects from the Report Repository.
3. It must not generate Reports.
4. It must not edit Report content.
5. It must not execute engines.
6. Report opening must be read-only.
7. The Report Viewer handles content display, resolving content via `report_id` only.
8. Source navigation must not change Report ownership.
9. Archive / restore must not modify Report content.
10. Export / print actions route to Export / Print Flow using `report_id` only.
11. Compare, if enabled, is same-type only in V1.
12. No destructive Report delete in V1.
13. Missing source objects must not delete or corrupt Reports, and disable navigation only.
14. Archived Reports must be hidden from default views.
15. All toolbar, menu and context actions must map to the canonical `report.*` commands.

### 3.18 Acceptance Criteria
Implementation is complete when: the Report Repository Workspace opens independently as a repository workspace; the user can list available Reports; the user can search Reports within the Report Repository; the user can filter by type, state, date and source context; the user can select a Report and inspect metadata; the user can open Report content read-only through the Report Viewer using `report_id` only; the user can navigate to the source Project / Dataset / Table where available; the user can navigate to the source execution or related log entry where available; the user can export / print a Report through the proper flow using `report_id` only; the user can compare same-type Reports if comparison is enabled; the user can archive / restore Reports if policy allows; archived Reports are hidden from default views; unavailable Reports do not break repository listing; the shell does not generate, edit, delete or regenerate Reports.

### 3.19 Freeze Statement
The Report Repository UI Shell is a primary repository workspace, reachable directly or by deep link from Project, Dataset or Table context, for finding, inspecting, exporting/printing, comparing (if enabled) and archiving/restoring immutable Reports. It hands off to the Report Viewer and to Export / Print Flow using `report_id` alone, and it never generates, edits or regenerates Report content.

---

## 4. Report Object Panels / Views

### 4.1 Purpose
Define the panels and views inside the Report Repository Workspace for listing, selecting, inspecting and routing immutable Report objects. Panels support: list Reports; filter Reports by type/state/source; select one or more Reports; inspect Report metadata; open Report read-only; navigate to source objects; route export / print; route same-type comparison, if enabled; archive / restore, if policy allows.

They must not generate Reports, edit Report content, execute engines, or replace the Report Viewer.

### 4.2 Core Rule
Report Object Panels / Views = repository list views + read-only metadata panels + routing actions. They are not editors, not the Report Viewer, and not report-generation screens.

### 4.3 Scope
**In Scope:** default report list; type-filtered report views; search results view; archived reports view; registered / unavailable reports view; selected report summary; report metadata inspector; action eligibility; disabled action behaviour.

**Out of Scope:** Report Viewer layout; Report content rendering; Report generation; Report Engine internals; Report comparison algorithm; Export / Print Flow design; Project Workspace panels; Table Repository panels; related-report recommendation logic.

### 4.4 Common View Contract
Every view is a filter over the same Report Repository.
```json
{
  "workspace": "report_repository",
  "view_id": "all_available_reports",
  "selected_report_ids": ["RPT-0001"],
  "active_filters": {},
  "search_query": null
}
```
Rules: views must not duplicate Report storage; views must not create Report copies; views must not modify Report state; selecting a Report updates the Summary Panel and Metadata Inspector.

### 4.5 Required V1 Views
Implement these views only:

| View ID | Purpose | Base Filter |
|---|---|---|
| `all_available_reports` | Default view | `report_state = available` |
| `inspection_reports` | Inspection Reports | `report_type = inspection_report`, `report_state = available` |
| `validation_reports` | Validation Reports | `report_type = validation_report`, `report_state = available` |
| `analysis_reports` | Analysis Reports | `report_type = analysis_report`, `report_state = available` |
| `transformation_audit_reports` | Transformation Audit Reports | `report_type = transformation_audit_report`, `report_state = available` |
| `data_lineage_reports` | Data Lineage Reports | `report_type = data_lineage_report`, `report_state = available` |
| `project_audit_reports` | Project Audit Reports, if generated | `report_type = project_audit_report`, `report_state = available` |
| `archived_reports` | Archived evidence | `report_state = archived` |
| `registered_unavailable_reports` | Pending or unavailable records | `report_state in registered, unavailable` |
| `search_results` | Search output | Search query + active filters |

Optional, only if generated in V1 (Amendment 7): `recipe_execution_reports`.

### 4.6 Report List View
All report views use the same list component.

Minimum columns: `report_title`, `report_type`, `report_state`, `created_at`, `created_by`, `source_context_type`, `source_object_label`, `source_execution_id`.

Optional columns: `report_id`, `report_schema_version`, `source_ruleset_id`, `source_recipe_id`, `repository_registered_at`.

Allowed row actions: Open Report; Open Metadata; Open Source Object; Export; Print; Compare, if eligible; Archive, if policy allows; Restore, if archived; Copy Report ID.

Rules: Open Report must route to the Report Viewer; Delete must not be available in V1; Regenerate-in-place must not be available; archive / restore must not alter Report content.

### 4.7 Type-Filtered Views
Type views are predefined filters over the Report List View.

Required report types (canonical V1 list, Amendment 6): `inspection_report`, `validation_report`, `analysis_report`, `transformation_audit_report`, `data_lineage_report`, `project_audit_report` (if generated in V1), `recipe_execution_report` (if generated in V1).

Rules: type views are filters, not separate repositories; a Report must not be copied into a type view; changing type view must not change Report state.

Additional display fields may be shown where available:

| Report Type | Useful Extra Fields |
|---|---|
| `validation_report` | ruleset ID, ruleset version, failed rule count |
| `analysis_report` | ruleset ID, ruleset version, procedure count |
| `transformation_audit_report` | transformation run ID, output Dataset ID |
| `data_lineage_report` | source Dataset ID, output Dataset ID |
| `recipe_execution_report` | recipe ID, recipe version ID |

### 4.8 Search Results View
Search uses the same Report List View with a search query applied.

Searchable fields: `report_id`, `report_title`, `report_type`, `created_by`, `source_project_id`, `source_dataset_id`, `source_table_id`, `source_execution_id`, `source_ruleset_id`, `source_recipe_id`.

Required behaviour: show search query; show active filters; show result count; allow clear search; preserve previous results if refresh fails.

Rules: search must not modify Report state. V1 search is metadata/index search only (Amendment 15) — full Report content search is out of scope for V1 unless content indexing already exists.

### 4.9 Archived Reports View
Shows Reports with `report_state = archived`.

Required columns: `report_title`, `report_type`, `created_at`, `archived_at`, `archived_by`, `archive_reason`, `source_object_label`.

Allowed actions: Open Metadata; Restore, if policy allows; Copy Report ID.

Optional action: Open Report read-only, if product policy allows archived Report opening (Amendment 13).

Rules: archived Reports remain evidence; archive must not delete Report content; restore must not change `report_id`, `content_ref`, `content_hash` or source references; no destructive delete in V1.

### 4.10 Registered / Unavailable Reports View
Shows Reports with `report_state = registered` or `report_state = unavailable`.

Required columns: `report_title`, `report_type`, `report_id`, `report_state`, `unavailable_reason`, `created_at`, `repository_registered_at`.

Allowed actions: Open Metadata; Retry Load; Open Source Object, if source is available; Copy Report ID.

Rules: `registered` means a record exists but opening/indexing may not yet be ready, and — per Amendment 14 — registered Reports cannot be opened, exported, printed or compared; `unavailable` means metadata exists but content cannot currently be loaded; unavailable state must not delete the Report. If a source object is missing but report content is loadable, keep the Report available and disable source navigation only (Amendment 2).

### 4.11 Selected Report Summary Panel
Purpose: show compact metadata for the selected Report.

Required fields: `report_title`, `report_id`, `report_type`, `report_state`, `created_at`, `created_by`, `source_context_type`, `source_object_label`, `source_execution_id`, `content_hash`.

Allowed actions: Open Report; Open Metadata; Open Source Object; Export; Print; Compare, if eligible; Archive / Restore; Copy Report ID.

Rules: the Summary Panel is read-only; it must not render full Report content; it must not expose editable report fields. Per Amendment 16, the displayed `report_state` is refreshed from the Report Repository before any state-dependent action.

### 4.12 Report Metadata Inspector
Purpose: display complete Report Object metadata.

Required sections: Identity; State; Source Context; Source Event / Execution; Knowledge References; Log References; Content Reference; Administrative State.

Minimum fields: `report_id`, `report_title`, `report_type`, `report_schema_version`, `report_state`, `created_at`, `created_by`, `generated_by_engine`, `source_context_type`, `source_project_id`, `source_dataset_id`, `source_table_id`, `source_execution_id`, `source_engine`, `source_engine_version`, `knowledge_refs`, `log_refs`, `content_ref`, `content_format`, `content_hash`, `repository_registered_at`, `archived_at`, `archived_by`, `unavailable_reason`.

Allowed inspector actions: Open Report; Open Source Project; Open Source Dataset; Open Source Table; Open Source Execution / Run; Open Related Log Entry; Open Ruleset / Recipe Reference; Export; Print; Copy Metadata.

Rules: the inspector is read-only; it must not edit Report Object metadata; it must not embed Report content; it must not edit source objects; missing source references disable navigation only.

### 4.13 Source Navigation from Panels
Allowed navigation: Report → source Project; Report → source Dataset; Report → source Table; Report → source execution / run; Report → related Project Operation Log entry; Report → related Table Event Log entry; Report → related Ruleset / Recipe reference.

Rules: navigation opens the source object in its owning workspace; navigation must not modify Report state; navigation must not modify source object state; navigation must not change Report ownership.

### 4.14 Action Eligibility Matrix
| Action | Allowed When |
|---|---|
| Open Report | `report_state = available` and `content_ref` loadable |
| Open Metadata | metadata exists |
| Open Source Object | source reference exists and source object is available |
| Export | `report_state = available` and Export Flow available |
| Print | `report_state = available` and Print Flow available |
| Compare | exactly two available Reports selected, same `report_type`, compare enabled |
| Archive | policy allows and `report_state = available` |
| Restore | policy allows and `report_state = archived` |
| Retry Load | `report_state = registered` or `unavailable` |
| Copy Report ID | `report_id` exists |

### 4.15 Disabled Action Rules
| Condition | Required Behaviour |
|---|---|
| No Report selected | Disable Report-specific actions |
| Report archived | Hide from default views; show in Archived view |
| Report unavailable | Disable Open Report; allow metadata |
| Report registered | Disable Open Report until available |
| Source unavailable | Disable source navigation |
| Content unreadable | Disable Open Report; show load error |
| Export / Print unavailable | Disable export / print |
| Compare not eligible | Disable compare |
| Repository unavailable | Disable list/search/open |
| User lacks permission | Disable restricted actions |

### 4.16 Developer Hard Rules
1. Report panels/views list, select, inspect and route only.
2. Report panels/views must not generate Reports.
3. Report panels/views must not edit Report content.
4. Report panels/views must not edit Report metadata.
5. Report panels/views must not execute engines.
6. The Report Viewer handles full content display.
7. Report Object metadata remains read-only from all panels.
8. All views are filters over the same Report Repository.
9. Views must not duplicate or copy Report objects.
10. Source navigation must not change Report ownership.
11. Compare, if enabled, is same-type only in V1.
12. Archive / restore must not modify Report content.
13. No destructive Report delete in V1.
14. Missing source references must not corrupt or delete Reports, and disable navigation only.
15. Unavailable or registered Reports must not break repository listing.

### 4.17 Acceptance Criteria
Implementation is complete when: the user can switch between the required Report views; all views list Report records from the Report Repository; type views filter by `report_type`; archived Reports are hidden from default views; registered and unavailable Reports appear in the registered/unavailable view and cannot be opened, exported, printed or compared; selecting a Report updates the Summary Panel and Metadata Inspector; Report metadata is displayed read-only; full Report content opens only through the Report Viewer; source navigation routes to the owning workspace; a missing source reference disables navigation without corrupting the Report; export / print routes to the correct flow; compare is enabled only for two available Reports of the same type; archive / restore does not modify Report content; no panel generates, edits, deletes or regenerates Reports.

### 4.18 Freeze Statement
Report Object Panels / Views are filters over a single Report Repository, never a second store. Every view lists, selects, inspects or routes the same immutable Report records; only the Report Viewer renders full content, and only administrative archive/restore, applied through policy, changes any panel-visible state.

---

## 5. Report Context Rules

### 5.1 Purpose
Define how Report context is passed, validated and used across: Report Repository Workspace; Report Viewer; Project Workspace; Table Repository; Export / Print Flow; Report Comparison, if enabled.

This contract controls: report selection; report opening; source navigation; export / print routing; same-type comparison; archive / restore eligibility; disabled action behaviour.

### 5.2 Core Rule
`report_id` is the required context key for Report-specific actions.

Source context is used only for navigation and provenance. Report context must not: modify Report content; modify Report metadata, except permitted administrative state; modify source Project / Dataset / Table; change Report ownership; execute engines; generate Reports.

### 5.3 Repository Context Object
```json
{
  "workspace": "report_repository",
  "active_view": "all_available_reports",
  "selected_report_ids": ["RPT-0001"],
  "active_filters": {},
  "search_query": null
}
```
Rules: `selected_report_ids` may be empty; multiple selection is allowed for batch actions and comparison only; changing selection must not modify Report state; changing filters must not modify Report state.

### 5.4 Report Reference Context
Project, Dataset and Table contexts may store lightweight Report references.
```json
{
  "report_id": "RPT-0001",
  "report_type": "analysis_report",
  "report_title": "Customer Analysis Report",
  "report_state": "available"
}
```
Rules: a Report Reference is not the Report object; a Report Reference must not contain Report content; opening a Report Reference resolves the Report through the Report Repository; removing a Report Reference must not delete the Report. Per Amendment 16, this cached `report_state` is display metadata only — the Report Repository is the source of truth, and current state must be re-resolved before any state-dependent action (open, export, print, compare, archive, restore).

### 5.5 Report Viewer Open Context
The Report Viewer receives:
```json
{
  "report_id": "RPT-0001",
  "opened_from": "report_repository"
}
```
Allowed `opened_from`: `report_repository`, `project_workspace`, `table_repository`, `search_results`, `recent_reports`.

Rules: the Report Viewer loads Report metadata and content through the Report Repository; the Report Viewer displays Report content read-only; the Report Viewer must not modify Report content; must not regenerate Report content; must not change Report ownership. This context never carries `content_ref` directly (Amendment 3).

### 5.6 Deep-Link Context
The Report Repository Workspace may open with a preselected Report.
```json
{
  "workspace": "report_repository",
  "selected_report_id": "RPT-0001",
  "active_view": "all_available_reports"
}
```
Optional source filter context:
```json
{
  "source_project_id": "PRJ-0001",
  "source_dataset_id": "DS-0007",
  "source_table_id": null
}
```
Rules: a deep link may preselect a Report; a deep link may apply source filters; a deep link must not copy, move or re-own the Report; if the selected Report cannot be loaded, show unavailable/load-error state.

### 5.7 Source Navigation Context
Source navigation uses source references stored in Report metadata.

Allowed navigation targets: `source_project`, `source_dataset`, `source_table`, `source_execution`, `related_project_operation_log_entry`, `related_table_event_log_entry`, `related_ruleset_or_recipe`.

Rules: navigation opens the source object in its owning workspace; navigation must not modify Report state; navigation must not modify source object state; navigation must not change Report ownership. A missing source object disables source navigation only, and must never by itself make the Report unavailable if Report content still opens (Amendment 2).

### 5.8 Action Context Requirements
| Action | Required Context |
|---|---|
| Search Reports | Report Repository available |
| Filter Reports | Report Repository available |
| Select Report | `report_id` exists in current result set |
| Open Metadata | Report metadata exists |
| Open Report | `report_id`, `report_state = available`, content loadable |
| Open Source Project | `source_project_id`, source available |
| Open Source Dataset | `source_project_id`, `source_dataset_id`, source available |
| Open Source Table | `source_table_id`, source available |
| Open Source Execution | `source_execution_id`, execution reference available |
| Export Report | `report_id`, `report_state = available`, Export Flow available |
| Print Report | `report_id`, `report_state = available`, Print Flow available |
| Compare Reports | exactly two available Reports, same `report_type`, compare enabled |
| Archive Report | `report_id`, `report_state = available`, policy allows |
| Restore Report | `report_id`, `report_state = archived`, policy allows |

### 5.9 Report State Context Rules
Allowed `report_state`: `registered`, `available`, `archived`, `unavailable`.

Rules: `registered` Reports may show metadata but cannot open content, and — per Amendment 14 — cannot be opened, exported, printed or compared; `available` Reports may open read-only; `archived` Reports are hidden from default views; `unavailable` Reports may show metadata but cannot open content; `report_state` is not execution status.

Important distinction: content unavailable = Report may become unavailable; source object unavailable = source navigation disabled only (Amendment 2).

### 5.10 Export / Print Context
Minimum handoff:
```json
{
  "export_source_type": "report",
  "report_id": "RPT-0001"
}
```
Rules: Export / Print Flow resolves `content_ref` through the Report Repository; the Report Repository UI Shell must not directly write export files; export / print must not modify the Report; exported or printed output is not a new Report object; export / print must not regenerate Report content.

### 5.11 Compare Context
Comparison is optional for V1.

Minimum context:
```json
{
  "selected_report_ids": ["RPT-0001", "RPT-0002"],
  "compare_mode": "same_type"
}
```
Rules: exactly two Reports are required; both Reports must be available; both Reports must have the same `report_type`; comparison must not modify either Report; persisted comparison output, if any, must be generated as a new Report through the Report Engine (Amendment 17).

### 5.12 Archive / Restore Context
Archive context:
```json
{
  "report_id": "RPT-0001",
  "archive_reason": "Optional user-entered reason"
}
```
Restore context:
```json
{
  "report_id": "RPT-0001"
}
```
Rules: archive / restore changes administrative state only; archive / restore must not modify Report content; archive / restore must not change `report_id`, `content_ref`, `content_hash` or source references; no destructive Report delete in V1.

### 5.13 Context Validation Rules
Before any Report action, validate: the Report Repository is available; `report_id` exists, where required; Report metadata exists, where required; the user has permission; `report_state` allows the requested action; content is loadable, where content is required; the source reference exists, where navigation is requested; the source object is available, where navigation is requested; the Export / Print / Compare service is available, where required.

If validation fails: do not perform the action; show disabled state or a blocking diagnostic; do not modify Report content; do not modify the source object; do not change Report ownership.

### 5.14 Context Clearing Rules
Clear `selected_report_ids` when: the Report Repository Workspace closes; the user explicitly clears selection; the active view changes and the selected Report is not part of the new view; search is cleared and the selected Report is not part of the current result set.

Do not clear selection only because: the source Project is unavailable; the source Dataset is unavailable; the source Table is unavailable; the source execution reference is unavailable.

Rule: source unavailability affects navigation, not Report selection.

### 5.15 Disabled Action Rules
| Condition | Disabled Action |
|---|---|
| No Report selected | Open, export, print, archive, restore, compare |
| Report state = registered | Open content, export, print, compare |
| Report state = unavailable | Open content, export, print |
| Report state = archived | Open content by default; restore allowed if policy allows |
| Source object missing | Source navigation |
| Content unreadable | Open content, export, print |
| Compare selection not exactly two | Compare |
| Compare reports not same type | Compare |
| Repository unavailable | List, search, open |
| User lacks permission | Restricted action |

### 5.16 Evidence Safety Rules
Opening a Report must not create Project Operation Log or Table Event Log evidence. Searching Reports must not create evidence entries. Filtering Reports must not create evidence entries. Selecting Reports must not create evidence entries. Viewing metadata must not create evidence entries. Export / Print may create export activity records only through Export / Print Flow. Archive / restore may create administrative audit records if policy requires.

### 5.17 Developer Hard Rules
1. `report_id` is required for Report-specific actions.
2. Report context must not modify Report content.
3. Report context must not modify source objects.
4. Report context must not change Report ownership.
5. Projects, Datasets and Tables store Report References only.
6. The Report Viewer opens Reports read-only, using `report_id` alone.
7. Reports are opened, not loaded into authoring or execution context.
8. Source context is for navigation and provenance only.
9. Missing source objects disable navigation only.
10. Registered and unavailable Reports must not break repository views.
11. Export / Print routes to Export / Print Flow using `report_id` alone.
12. Compare, if enabled, is same-type only in V1.
13. Archive / restore must not alter Report content.
14. No destructive Report delete in V1.
15. Context changes must not create evidence entries unless an auditable administrative action occurs.

### 5.18 Acceptance Criteria
Implementation is complete when: the Report Repository Workspace can open with no selected Report; the Report Repository Workspace can open with a deep-linked selected Report; Project / Dataset / Table contexts can open Reports using Report References that are re-resolved from the Repository; the Report Viewer opens Reports read-only using `report_id`; source navigation routes to the owning workspace; a missing source object disables navigation without changing Report availability if content is loadable; Export / Print receives `report_id` context only; compare is enabled only for two available Reports of the same type; registered and unavailable Reports display metadata where available and never expose Open/Export/Print/Compare; search, filter and selection do not modify Report state; archive / restore affects administrative state only; no Report context action generates, edits, deletes or regenerates Reports.

### 5.19 Freeze Statement
`report_id` is the single required context key for every Report-specific action. Source context exists only for navigation and provenance, never as a substitute for resolving current Report state from the Report Repository, and no context transition — selection, deep link, navigation, export/print handoff or comparison — may modify Report content, source objects, or Report ownership.

---

## 6. Report Repository Integration Contract

### 6.1 Purpose
Define how the Report Repository integrates with: Report Engine; Report Viewer; Project Workspace; Table Repository; Project / Dataset / Table reference lists; Project Operation Log; Table Event Log; Export / Print Flow; Report Comparison, if enabled.

This contract covers registration, indexing, source-reference attachment, read-only opening, export/print routing, archive/restore and failure handling.

### 6.2 Core Rule
The Report Engine creates Report content. The Report Repository registers, stores, indexes and retrieves Report objects. The Report Viewer displays Reports read-only. Source contexts store Report References only.

The Report Repository must not generate Reports, execute engines, edit Report content, or mutate source objects.

### 6.3 Responsibility Split
| Component | Responsibility |
|---|---|
| Source Engine / Runtime | Produces source execution result |
| Report Engine | Creates immutable Report content and registration request |
| Report Repository | Registers metadata, validates `content_ref`, assigns `report_id`, indexes Report |
| Source Context Service | Stores lightweight Report Reference in Project / Dataset / Table context |
| Report Viewer | Opens Report content read-only |
| Export / Print Flow | Exports or prints existing Report content |
| Log Services | Append log evidence where applicable |
| Comparison Service, if enabled | Compares same-type Reports |

### 6.4 Report Registration Request
The Report Engine submits this request:
```json
{
  "report_registration_request_id": "RRR-0001",
  "idempotency_key": "ANRUN-0001:analysis_report:sha256...",
  "report_type": "analysis_report",
  "report_title": "Customer Analysis Report",
  "report_schema_version": "1.0",
  "created_at": "2026-07-10T10:40:00Z",
  "created_by": "current_user",
  "generated_by_engine": "report_engine",

  "source_context": {
    "source_context_type": "project_dataset",
    "source_project_id": "PRJ-0001",
    "source_dataset_id": "DS-0007",
    "source_table_id": null
  },

  "source_event_ref": {
    "source_event_type": "engine_execution",
    "source_execution_id": "ANRUN-0001",
    "source_engine": "analysis_engine",
    "source_engine_version": "1.0",
    "source_execution_status": "completed"
  },

  "knowledge_refs": [],
  "log_refs": [],
  "content_ref": "report-content-ref",
  "content_format": "nikti_report_json",
  "content_hash": "sha256:..."
}
```
Required fields: `report_registration_request_id`, `idempotency_key`, `report_type`, `report_title`, `report_schema_version`, `created_at`, `generated_by_engine`, `source_context`, `source_event_ref`, `content_ref`, `content_format`, `content_hash`.

Rules: the Report Repository must reject incomplete requests; must reject unsupported `report_type` values; must reject a missing `content_ref`; must reject an invalid `content_hash` where validation is enabled; `source_execution_status` must be `completed` or `completed_with_warnings` for an available Report; failed or cancelled executions must not register an available Report.

### 6.5 Idempotency Rule
The same `idempotency_key` must not create multiple Reports.

Rules: if registration is retried with the same `idempotency_key`, return the existing `report_id`; if the same `idempotency_key` is reused with a different `content_hash`, reject the request; registration retry must not duplicate Reports.

### 6.6 Registration Response
Successful registration returns:
```json
{
  "report_id": "RPT-0001",
  "report_state": "available",
  "repository_registered_at": "2026-07-10T10:41:00Z",
  "report_reference": {
    "report_id": "RPT-0001",
    "report_type": "analysis_report",
    "report_title": "Customer Analysis Report",
    "report_state": "available",
    "created_at": "2026-07-10T10:40:00Z"
  }
}
```
Rules: `report_id` is immutable; Report content must not be overwritten; regeneration creates a new `report_id`; no partial Report may become available.

### 6.7 Registration State Sequence
Canonical sequence:
1. Report Engine creates immutable Report content.
2. Report Engine submits registration request.
3. Report Repository validates request.
4. Report Repository checks `idempotency_key`.
5. Report Repository creates Report record with state = `registered`.
6. Report Repository validates `content_ref` and `content_hash`.
7. Report Repository indexes Report metadata.
8. Report Repository marks Report state = `available`.
9. Source Context Service attaches Report Reference, as a separate follow-up step.
10. Report is discoverable in Repository views from step 8 onward.

**Registration visibility rule (Amendment 10).** A Report becomes visible in the Report Repository once: (1) the Report object is registered; (2) `content_ref` and `content_hash` are valid; (3) the repository index write succeeds; (4) `report_state = available`. Source reference attachment (step 9) is a separate follow-up step — failure to attach the source reference must not hide, delete, duplicate, or mark the Report unavailable.

Hard rule: a Report must not become available until metadata, `content_ref` and repository index are valid.

### 6.8 Source Reference Attachment
After successful registration, source context stores a lightweight reference only.
```json
{
  "report_id": "RPT-0001",
  "report_type": "analysis_report",
  "report_title": "Customer Analysis Report",
  "report_state": "available",
  "created_at": "2026-07-10T10:40:00Z"
}
```
Reference targets:
| Source Context | Store Reference In |
|---|---|
| `table` | Table report reference list |
| `project_dataset` | Project / Dataset report reference list |
| `project` | Project report reference list |

Rules: source context must not store Report content; attaching a Report Reference must not change Report ownership; removing a Report Reference must not delete the Report; retrying attachment must attach the same `report_id`, not create a duplicate Report.

### 6.9 Source Reference Failure Rule
If Report registration succeeds but source-reference attachment fails: the Report remains available in the Report Repository; the Report remains discoverable by search; the source context may temporarily lack the Report Reference; the system should expose or queue a sync diagnostic.

Rules: do not delete the Report; do not create a duplicate Report; do not mark the Report unavailable only because source-reference attachment failed.

### 6.10 Log Integration
Logs may reference Report events, but the Report Repository does not edit logs directly.

Allowed log services:
| Context | Log Service |
|---|---|
| Project / Dataset Report | Project Operation Log |
| Table Report | Table Event Log |
| Archive / Restore audit, if enabled | Administrative audit service |

Minimum log payload, if logged:
```json
{
  "event_type": "report_registered",
  "report_id": "RPT-0001",
  "report_type": "analysis_report",
  "source_execution_id": "ANRUN-0001",
  "source_context_type": "project_dataset",
  "status": "completed"
}
```
Rules: the Report Repository must not directly append or edit the Project Operation Log; must not directly append or edit the Table Event Log; opening, searching, filtering or viewing Reports must not create evidence log entries; archive / restore may create administrative audit records if policy requires.

### 6.11 Report Open Integration
The Report Viewer receives:
```json
{
  "report_id": "RPT-0001",
  "opened_from": "report_repository"
}
```
Allowed `opened_from`: `report_repository`, `project_workspace`, `table_repository`, `search_results`, `recent_reports`.

Rules: the Report Viewer resolves metadata and content through the Report Repository; the Report Viewer displays content read-only; opening a Report must not modify Report state; the Report Viewer must not regenerate Report content.

### 6.12 Project / Table Context Integration
Source contexts may route these actions: Open Report; Open Report Metadata; Open in Report Repository; Export Report; Print Report; Open Related Log Entry.

Disallowed: Edit Report; Regenerate Report in place; Delete Report evidence; Modify Report content; Promote Report to Recipe.

Rules: Project, Dataset and Table contexts use `report_id`; they must not copy Report content; they must not change Report ownership.

### 6.13 Search / Index Integration
The repository index must support: `report_id`, `report_title`, `report_type`, `report_state`, `created_at`, `created_by`, `source_project_id`, `source_dataset_id`, `source_table_id`, `source_execution_id`, `source_ruleset_id`, `source_recipe_id`.

Rules: search reads the repository index only; search must not modify Report state; archived Reports are hidden from default search unless explicitly included; registered and unavailable Reports must not break search results. Search is metadata/index search only in V1 (Amendment 15).

### 6.14 Export / Print Integration
Export / Print Flow receives:
```json
{
  "export_source_type": "report",
  "report_id": "RPT-0001"
}
```
Rules: Export / Print Flow resolves `content_ref` through the Report Repository; Export / Print renders existing Report content only; Export / Print must not modify the Report; must not create a new Report object; export / print failure must not change Report state.

### 6.15 Comparison Integration
Comparison is optional for V1.

Comparison request:
```json
{
  "comparison_source_type": "reports",
  "report_ids": ["RPT-0001", "RPT-0002"],
  "compare_mode": "same_type"
}
```
Rules: exactly two Reports are required; both Reports must be available; both Reports must have the same `report_type`; comparison must not modify either source Report; if comparison output is persisted, it must be generated as a new Report through the Report Engine.

### 6.16 Archive / Restore Integration
Archive request:
```json
{
  "report_id": "RPT-0001",
  "archive_reason": "Optional reason"
}
```
Restore request:
```json
{
  "report_id": "RPT-0001"
}
```
Rules: archive / restore changes administrative state only; archive / restore must not modify Report content; must not change `content_ref`, `content_hash`, `source_context` or `source_event_ref`; archived Reports remain evidence; no destructive Report delete in V1.

### 6.17 Failure Handling
| Failure | Required Handling |
|---|---|
| Registration request invalid | Reject; no available Report |
| Unsupported report type | Reject; no available Report |
| Duplicate idempotency key, same content | Return existing `report_id` |
| Duplicate idempotency key, different content | Reject |
| Content missing before registration | Reject |
| Content hash validation fails | Reject |
| Repository index write fails | Keep state `registered`; do not mark available |
| Source reference attach fails | Keep Report available; expose sync diagnostic |
| Log append fails | Keep Report; expose log diagnostic if needed |
| Report open fails | Show load error; keep metadata |
| Content becomes unreadable after registration | Mark Report unavailable or show load error |
| Source object missing | Disable source navigation only |
| Export / print fails | Show error; do not modify Report |
| Archive / restore fails | Keep current state; show error |

### 6.18 Developer Hard Rules
1. Report Engine creates Report content.
2. Report Repository registers, stores, indexes and retrieves Reports.
3. Report Repository must enforce idempotent registration.
4. Report Viewer displays Reports read-only.
5. Source contexts store Report References only.
6. Report Repository must not execute engines.
7. Report Repository must not edit Report content.
8. Report Repository must not directly edit source objects.
9. Report Repository must not directly edit the Project Operation Log or Table Event Log.
10. No partial Report may become available.
11. Failed or cancelled executions must not register available Reports.
12. Regeneration creates a new `report_id`.
13. Source reference failure must not delete or duplicate a Report.
14. Export / Print must not create a new Report object.
15. Comparison, if persisted, creates a new Report through the Report Engine.
16. No destructive Report delete in V1.

### 6.19 Acceptance Criteria
Implementation is complete when: the Report Engine can submit a complete registration request; the Report Repository validates registration requests; the Report Repository rejects incomplete or invalid requests; the Report Repository prevents duplicate Reports through `idempotency_key`; valid Reports are registered and indexed; Reports become available only after content and index validation, independent of source-reference attachment; source contexts store lightweight Report References only; source reference attachment failure does not delete or duplicate Reports; Project / Dataset / Table contexts can open Reports by `report_id`; the Report Viewer opens Reports read-only through the Report Repository; Export / Print Flow receives `report_id` and renders existing Report content; same-type comparison, if enabled, does not modify source Reports; archive / restore changes administrative state only; failed or cancelled executions do not create available Reports; the Report Repository does not generate, edit, delete, execute or promote Reports.

### 6.20 Freeze Statement
The Report Repository is the sole registration, indexing and retrieval authority for Reports. Registration is idempotent on `idempotency_key`, a Report becomes visible only once its content and index are valid regardless of source-reference attachment outcome, and every downstream integration — Viewer, Export/Print, Comparison, source contexts — reaches the Report only through `report_id`.

---

## 7. Report Repository Governance / Audit

### 7.1 Purpose
Define governance and audit rules for Report Repository lifecycle actions. This contract covers: report registration audit; registration rejection audit; indexing failure audit; archive / restore audit; unavailable / available state audit; content integrity failure audit; source-reference sync audit.

It does not define report content, Report Viewer layout, export file audit, comparison algorithm, security roles, or retention policy.

### 7.2 Core Rule
Report Repository Governance controls Report lifecycle state without modifying Report evidence.

Governance may change only permitted administrative state. It must not modify: `report_id`, `report_type`, `report_title`, `content_ref`, `content_hash`, `source_context`, `source_event_ref`, `knowledge_refs`, `log_refs`, `created_at`, `created_by`, report content.

### 7.3 Governed Fields
Mutable through governance only: `report_state`, `archived_at`, `archived_by`, `archive_reason`, `unavailable_reason`.

Immutable after registration: `report_id`, `report_type`, `report_schema_version`, `source_context`, `source_event_ref`, `content_ref`, `content_format`, `content_hash`, `repository_registered_at`.

### 7.4 Allowed Report State Transitions
`registered → available`; `registered → unavailable`; `available → archived`; `archived → available`; `available → unavailable`; `unavailable → available`.

Rules: `registered → available` requires valid metadata, `content_ref`, `content_hash` and index; `available → archived` requires archive audit; `archived → available` requires restore audit and loadable content; `available → unavailable` requires unavailable audit; `unavailable → available` requires integrity/load success and available audit. A missing source object must not by itself change `report_state`.

### 7.5 Governance Authority
| Action | Owning Component |
|---|---|
| Report content creation | Report Engine |
| Report registration | Report Repository |
| Report indexing | Report Repository |
| Report administrative state change | Report Repository Governance |
| Report content display | Report Viewer |
| Source reference attachment | Source Context Service |
| Project execution evidence | Project Operation Log Service |
| Table lifecycle evidence | Table Event Log Service |
| Export / print execution | Export / Print Flow |
| Comparison execution | Comparison Service, if enabled |

Rules: the Report Repository must not directly edit the Project Operation Log; must not directly edit the Table Event Log; the Report Repository may maintain its own administrative audit trail.

### 7.6 Audit Event Object
Minimum audit event:
```json
{
  "audit_event_id": "RRA-0001",
  "event_type": "report_archived",
  "occurred_at": "2026-07-10T10:45:00Z",
  "actor_id": "current_user",
  "report_id": "RPT-0001",
  "previous_report_state": "available",
  "new_report_state": "archived",
  "status": "completed",
  "summary": "Report archived.",
  "reason": "Optional user-entered reason"
}
```

**Required fields, corrected for pre-`report_id` events (Amendment 11).** `report_registration_rejected` may occur before a `report_id` exists, so `report_id` cannot be universally required. Required fields are: `audit_event_id`, `event_type`, `occurred_at`, `actor_id`, `status`, `summary`.

Conditional fields:
| Field | Required When |
|---|---|
| `report_id` | Report already exists or has been assigned |
| `report_registration_request_id` | Registration event |
| `idempotency_key` | Registration event |
| `previous_report_state` | State change |
| `new_report_state` | State change |
| `reason` | Archive / restore / unavailable reason supplied |
| `failure_code` | Failed governance action |
| `failure_message` | Failed governance action |

### 7.7 Allowed Audit Event Types
Registration events: `report_registered`, `report_registration_rejected`, `report_indexing_failed`.

State-change events: `report_archived`, `report_restored`, `report_marked_unavailable`, `report_marked_available`.

Integrity events: `report_integrity_check_failed`.

Source-reference sync events: `report_source_reference_attached`, `report_source_reference_attach_failed`.

Out of scope for Report Repository Audit: report content generation; export file creation; print rendering; comparison algorithm execution; routine report viewing; search / filter / selection.

### 7.8 Audit Sequencing Rule
For state-changing governance actions (archive, restore, mark unavailable, mark available):

**Atomic or durable audit rule (Amendment 12).** State-changing governance actions must persist the audit event and the state change atomically where storage supports transactions.

If atomic persistence is not available, the required sequence is:
1. Validate action.
2. Write a state-change-attempt audit event.
3. Apply the administrative state change.
4. Write a completion or failure audit event.

A completed audit event must not claim that a state change occurred unless the state change succeeded.

Hard rule: do not apply archive, restore, mark unavailable or mark available without durable audit coverage.

### 7.9 Registration Audit Rules
Rules: `report_registered` is written only after successful registration; `report_registration_rejected` must not create an available Report; `report_indexing_failed` keeps the Report in `registered` or `unavailable` state, not `available`; no partial Report may become available.

Minimum registration audit fields: `report_id`, if assigned; `report_type`; `source_event_ref`; `content_hash`; `status`; `failure_code`, if failed.

### 7.10 Archive / Restore Governance
Archive request:
```json
{
  "report_id": "RPT-0001",
  "archive_reason": "Optional reason"
}
```
Restore request:
```json
{
  "report_id": "RPT-0001"
}
```
Rules: archive changes `report_state` from `available` to `archived`; restore changes `report_state` from `archived` to `available` only if content is loadable; archive / restore must preserve `report_id`, `content_ref`, `content_hash` and source references; no destructive Report delete in V1. Per Amendment 13: archived Reports may open read-only from the Archived Reports view only if product policy allows, and restore additionally requires that policy allow it.

### 7.11 Unavailable / Available Governance
A Report may be marked unavailable when: `content_ref` cannot be loaded; content hash verification fails; the content store is unavailable; `content_format` is unsupported; the registered content object is missing.

A Report must not be marked unavailable only because: the source Project is missing; the source Dataset is missing; the source Table is missing; the source execution reference is unavailable; the source ruleset / recipe reference is unavailable (Amendment 2).

Rule: missing content affects Report availability; a missing source object affects navigation only.

### 7.12 Integrity Check Rules
Integrity check verifies: `content_ref` exists; `content_format` is supported; `content_hash` matches registered content, if validation is enabled; `report_id` matches content metadata, if present.

Failure handling: do not rewrite `content_hash`; do not overwrite Report content; mark the Report unavailable if content cannot be trusted; write a `report_integrity_check_failed` audit event; show a load error to the user.

### 7.13 Source Reference Governance
Source contexts may store Report References only.

Rules: Project / Dataset / Table reference lists must not store Report content; removing a Report Reference must not delete the Report; source-reference attachment failure must be retryable; retry must use the same `report_id`; the Report remains discoverable in the Report Repository even if source reference attachment fails; source-reference failure must not mark the Report unavailable if content is loadable.

### 7.14 Export / Print / Compare Boundary
The Report Repository may route these actions, but their execution audit is outside this contract.

Rules: Export / Print Flow owns export and print audit; the Comparison Service owns comparison execution audit; persisted comparison output, if any, must be generated as a new Report through the Report Engine (Amendment 17); routing export, print or compare must not modify the source Report.

### 7.15 Audit Storage Exclusions
Report Repository Audit must not store: Report content; source Dataset row values; full transformed data; credentials; connection strings; raw secrets; local absolute file paths; temporary UI state.

Allowed: `report_id`; event type; timestamps; actor ID; previous / new `report_state`; reason; failure code; failure message; source execution reference; `content_hash`; summary.

### 7.16 Failure Handling
| Failure | Required Handling |
|---|---|
| Registration rejected | Write rejection audit if possible; no available Report |
| Indexing fails | Keep Report registered or mark unavailable; write indexing failure audit |
| Archive audit fails | Do not archive |
| Restore audit fails | Do not restore |
| Archive state update fails | Keep previous state; write/display failure |
| Restore state update fails | Keep archived state; write/display failure |
| Integrity check fails | Mark unavailable if required; write integrity audit |
| Source reference attach fails | Keep Report; write sync audit; allow retry |
| Export / print fails | Export / Print Flow handles failure; Report state unchanged |
| Comparison fails | Comparison Service handles failure; source Reports unchanged |

### 7.17 Developer Hard Rules
1. Report Repository Governance controls administrative lifecycle only.
2. Governance must not modify Report content.
3. Governance must not rewrite Report identity, source references or content hash.
4. Reports remain immutable evidence.
5. Archive / restore are administrative state changes only.
6. No destructive Report delete in V1.
7. Missing source objects disable navigation only.
8. Missing or invalid content may make a Report unavailable.
9. Routine search, filter, selection, metadata view and read-only open do not create repository audit events.
10. Report Repository Audit is separate from the Project Operation Log and Table Event Log.
11. Report Repository must not directly edit the Project Operation Log or Table Event Log.
12. State-changing governance actions require durable audit coverage, persisted atomically with the state change where possible.
13. Export / print audit belongs to Export / Print Flow.
14. Comparison audit belongs to the Comparison Service.
15. Audit records must not store Report content, source rows, credentials or secrets.

### 7.18 Acceptance Criteria
Implementation is complete when: Report registration success/failure can be audited, including rejections that occur before a `report_id` is assigned; archive and restore create administrative audit events; archive / restore do not change Report content, hash or source references; unavailable / available state changes are audited; state changes do not proceed if required audit persistence fails; missing source objects disable navigation only; missing or invalid content can mark a Report unavailable; integrity failure preserves the original content hash and records audit; source-reference attachment failure does not delete, duplicate or corrupt Reports; export / print / compare routing does not modify source Reports; routine viewing, searching and filtering do not create repository audit events; Report Repository Audit does not store Report content or source row values; the Project Operation Log and Table Event Log are not directly edited by the Report Repository; no destructive Report delete exists in V1.

### 7.19 Freeze Statement
Report Repository Governance changes only administrative lifecycle state — `report_state` and its accompanying archive/unavailable metadata — never Report identity, content, or source references. Every state-changing governance action is durably audited, atomically where storage allows, and a missing source object never drives a state change on its own; only missing or untrustworthy content does.

---

## 8. Final Report Repository Freeze Rules

1. Report Repository is the authoritative storage and index location for Reports.
2. Report Engine creates immutable Report content.
3. Report Repository registers, stores, indexes and retrieves Reports.
4. Report Viewer displays Reports read-only.
5. Project, Dataset and Table contexts store Report References only.
6. Source contexts must not store Report content.
7. Report objects are immutable evidence objects.
8. Report content is immutable after registration.
9. Report identity must never change.
10. Regeneration creates a new `report_id`.
11. Reports must not be overwritten in place.
12. Report Object must remain metadata-only.
13. Report Object must not embed full Report content.
14. Report Object must not embed Project, Dataset, Table, Ruleset, Recipe or Log objects.
15. Canonical Report Object uses nested `source_context` and `source_event_ref`.
16. Repository search/list indexes may expose flattened fields derived from the canonical Report Object.
17. Every Report must reference one source execution or generation event.
18. `generated_by_engine` identifies the Report Engine.
19. `source_event_ref.source_engine` identifies the source execution engine/runtime.
20. Valid `report_state` values are `registered`, `available`, `archived` and `unavailable`.
21. `report_state` is administrative state, not execution status.
22. `registered` Reports cannot be opened, exported, printed or compared.
23. `available` Reports may open read-only.
24. `archived` Reports are hidden from default views.
25. `unavailable` Reports may show metadata but cannot open content.
26. Missing Report content may make a Report unavailable.
27. Missing source objects disable source navigation only.
28. Missing source objects must not by themselves change `report_state`.
29. Archive / restore changes administrative state only.
30. Archive / restore must not modify Report content, `content_ref`, `content_hash` or source references.
31. No destructive Report delete exists in V1.
32. Report Viewer receives `report_id` and resolves content through Report Repository.
33. Export / Print Flow receives `report_id` and resolves content through Report Repository.
34. Export / print must not create a new Report object.
35. Comparison is optional in V1.
36. Comparison, if enabled, is same-type only.
37. Persisted comparison output must be generated as a new Report through Report Engine.
38. Report Repository Workspace must not generate Reports.
39. Report Repository Workspace must not edit Report content.
40. Report Repository Workspace must not execute engines.
41. Report Repository Workspace must not regenerate Reports in place.
42. Report Repository must enforce idempotent registration.
43. Same `idempotency_key` must not create multiple Reports.
44. Same `idempotency_key` with different `content_hash` must be rejected.
45. No partial Report may become available.
46. Source Reference attachment failure must not delete, duplicate or mark the Report unavailable.
47. Report Reference state is display metadata only.
48. Report Repository is source of truth for current `report_state`.
49. Routine search, filter, selection, metadata view and read-only open do not create repository audit events.
50. State-changing governance actions require durable audit coverage.
51. Report Repository Audit is separate from the Project Operation Log and Table Event Log.
52. Report Repository must not directly edit the Project Operation Log or Table Event Log.
53. Audit records must not store Report content, source rows, credentials, connection strings, raw secrets or local absolute file paths.
54. V1 search is metadata/index search only unless a separate content index is explicitly implemented.
55. Toolbar, row, context menu and inspector actions must map to canonical Report commands.

---

## Final Implementation Doctrine

1. The Report Repository is the single authoritative store and index for Reports; the Report Engine creates content, the Report Repository registers and indexes it, and the Report Viewer displays it read-only.
2. Every downstream consumer — Viewer, Export/Print, Comparison, source contexts — addresses a Report by `report_id` alone; none of them receive or persist `content_ref` directly.
3. Registration is idempotent, and a Report becomes visible only once its content and index are valid; source-reference attachment is a separate, retryable follow-up that never blocks visibility or forces unavailability.
4. Missing Report content may make a Report unavailable; a missing source object only ever disables navigation.
5. `report_state` is administrative and governance-controlled; it is never execution status, and every state-changing governance action carries durable audit coverage.
6. Reports, once registered, are never edited, overwritten, or deleted in V1 — only regenerated as a new `report_id`, and only archived or restored as administrative state.
