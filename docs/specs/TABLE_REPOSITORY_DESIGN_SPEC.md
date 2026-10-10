# Table Repository Design Specification v1.0

Frozen developer specification for the Table Repository subsystem: the Table Repository Workspace Master Contract, the Table Object Model, the Table Repository UI Shell, Table Object Panels/Views, Table Context Rules, the Table Repository Integration Contract, and Table Repository Governance/Audit. This document reflects the final audit amendments (all 21) and the 90-rule Final Freeze; it is the authoritative text. Where wording below differs from any older draft, this document wins.

---

## 1. Table Repository Workspace Master Contract

### 1.1 Purpose
Define the Table Repository Workspace as the workspace for managing immutable Imported Tables. The workspace supports:
- list Imported Tables
- search and filter Imported Tables
- open Table Information
- open Table data read-only
- open Data Dictionary
- open Table Event Log
- open related Reports
- load Table into Project as Dataset
- route Table-context Inspection / Validation / Analysis
- archive / restore Table records, if policy allows

It must not transform, clean, edit, overwrite, refresh in place, or execute project operations on Tables.

### 1.2 Terminology — "Imported Table" (Amendment 3)
In this document, **Imported Table** means a Table Repository object. A Table Repository object may be created by Import Flow (from an external source) or by Export Flow (from a Project Dataset). Both are immutable Table Repository Tables after registration; the term does not distinguish between the two creation paths.

### 1.3 Core Rule
Table Repository Workspace = evidence-first repository workspace for immutable Imported Tables.
- It manages Tables.
- It does not transform Tables.
- It does not replace Project Workspace.
- It does not become a detached execution environment.

### 1.4 Scope

**In Scope**
Imported Table listing; Imported Table search and filter; Table Information display; read-only Table open; Data Dictionary access; Table Event Log access; related Report access; Table-to-Project Dataset loading; Table-context Inspection / Validation / Analysis routing; archive / restore state; missing-content handling.

**Out of Scope**
Data transformation; row editing; column editing; value recoding; in-place refresh; Project Dataset editing; Recipe creation; Recipe execution; Report editing; Import Flow internals; Export Flow internals; Transformation Manager; Project Operation Log editing.

### 1.5 Responsibility Split
| Component | Responsibility |
|---|---|
| Import Flow | Creates new immutable Imported Tables from external sources |
| Export Flow | Creates new immutable Tables from Project Datasets |
| Table Repository | Stores, indexes and retrieves Imported Tables |
| Table Repository Workspace | Lists, opens, inspects and routes Table actions |
| Table Event Log | Records Table lifecycle and Table-context evidence references |
| Inspection Engine | Inspects Table without modifying data |
| Validation Engine | Runs Validation Rulesets against Table without modifying data |
| Analysis Engine | Runs Analysis Rulesets against Table without modifying data |
| Report Engine | Generates immutable Reports |
| Report Repository | Stores generated Reports |
| Project Workspace | Loads Table as Project Dataset |
| Transformation Engine | Operates only on Project Datasets |

### 1.6 Ownership Rule
Table Repository owns Imported Tables. Project Workspace owns Project Datasets. Report Repository stores Reports. Knowledge Repository owns Rulesets.

Rules:
- Projects may reference Tables.
- Projects must not own Tables.
- Projects must not modify Tables.
- Loading a Table into a Project creates or references a Project Dataset.
- Project Datasets must reference a specific `table_id` (Amendment 2 — see §1.13a below).
- No Project may silently move to a newer Table version.

### 1.13a Standardized Table Identity (Amendment 2)
The document previously mixed `table_id` and `table_version_id`, which can confuse implementation. The canonical rule, applied everywhere in this document:
- `table_id` is the canonical Table identity in V1.
- Each immutable Table version has its own `table_id`.
- `version_family_id` groups related Table versions.
- Projects must reference a **specific `table_id`**.
- Do not use `version_family_id` as a loadable or executable reference.
- Do not implement floating "latest" Table references.

Everywhere this document previously said "a specific `table_id` or `table_version_id`," the correct, standardized phrase is **"a specific `table_id`."** No `table_version_id` field exists in the V1 object model; version identity is carried entirely by `table_id` plus the version-family fields in §2.13.

### 1.7 Table Immutability Rule
Imported Table data is immutable after registration.

Disallowed on Imported Tables: edit data values; delete rows; delete columns; recode values; fill missing values; standardise values; deduplicate rows; change data types in place; transform schema in place; refresh from source in place.

Allowed metadata enrichment, if policy permits: edit display name; add description; add tags; edit column descriptions; edit value labels; add dictionary notes; archive / restore Table record.

Rules:
- Metadata enrichment must not alter Table data.
- Metadata enrichment must not change `table_id`, `schema_fingerprint` or `data_fingerprint`.

### 1.8 Table Creation Boundary
Tables may be created only through approved creation flows: Import Flow; Export Flow from Project Dataset.

Rules:
- Table Repository Workspace must not create Tables directly outside these flows.
- Import Flow creates one immutable Table per successful import.
- Export Flow creates one immutable Table per successful Dataset export.
- Failed imports or exports must not create partially registered Tables.

### 1.9 Refresh / Re-import Rule
Imported Tables must not support in-place refresh. If source data changes: create a new immutable Table, or create a new immutable Table Version in the same version family.

Rules:
- Original Table remains preserved.
- Existing Projects continue referencing their original `table_id`.
- No Table data is overwritten during re-import.
- `table.reimport_as_new` is a routing command only (Amendment 17): Import Flow owns source selection, reading and execution; re-import must create a new Table or new immutable Table version; re-import must not overwrite or refresh the existing Table; existing Project Dataset references remain unchanged.

### 1.10 Minimum Table Repository Record
```json
{
  "table_id": "TBL-0001",
  "table_name": "customer_transactions",
  "table_state": "available",
  "table_object_schema_version": "1.0",
  "created_at": "2026-07-10T10:40:00Z",
  "created_by": "current_user",
  "source_type": "csv",
  "source_label": "customer_transactions.csv",
  "row_count": 125000,
  "column_count": 42,
  "schema_fingerprint": "sha256:...",
  "data_fingerprint": "sha256:...",
  "import_record_id": "IMP-0001",
  "table_event_log_id": "TEL-0001",
  "data_dictionary_id": "DD-0001"
}
```

**Required fields:** `table_id`, `table_name`, `table_state`, `table_object_schema_version`, `created_at`, `created_by`, `source_type`, `row_count`, `column_count`, `schema_fingerprint`, `data_fingerprint`, `table_event_log_id`.

**Conditional fields:**
| Field | Required When |
|---|---|
| `import_record_id` | Table created by Import Flow |
| `export_record_id` | Table created by Export Flow |
| `source_project_id` | Table exported from Project Dataset |
| `source_dataset_id` | Table exported from Project Dataset |
| `version_family_id` | Table belongs to a version family |
| `parent_table_id` | Table version has a parent Table |

**Optional fields:** `source_label`, `description`, `tags`, `data_dictionary_id`, `archived_at`, `archived_by`, `archive_reason`, `unavailable_reason`.

### 1.11 Canonical Object vs. Flattened List Record (Amendment 5)
The canonical stored Table Object (Chapter 2) uses nested objects: `creation_source`, `source_provenance`, `table_data_ref`, `schema_ref`, `version_info`, `descriptive_metadata` and `admin_state`. Repository list rows and search indexes may expose flattened fields such as `source_type`, `source_label`, `row_count`, `column_count`, `schema_fingerprint` and `data_fingerprint`. Flattened fields are derived for display/search and must not become a second Table object model.

### 1.12 Table Name Is Display Metadata (Amendment 6)
`table_name` is the user-facing display name. `table_id` is the stable identity. Changing `table_name` must not change `table_id`, source provenance, fingerprints, `content_ref`, `schema_ref` or any Project reference.

### 1.13 Allowed Table States
| State | Meaning |
|---|---|
| `registered` | Table record exists; indexing/opening may not yet be ready |
| `available` | Table can be opened read-only |
| `archived` | Table is preserved but hidden from default views |
| `unavailable` | Metadata exists but Table content cannot currently be loaded |

Rules:
- `table_state` is repository administrative state.
- `table_state` is not import execution status.
- Import status belongs to Import Flow / Import Record.
- Export status belongs to Export Flow / Export Record.
- Registered Table visibility (Amendment 11): `registered` Tables may appear only in the Registered / Unavailable view; they cannot be opened, loaded into Projects, routed to engines, archived or exported; they may show metadata if metadata exists.
- Archived Table behavior (Amendment 12): Archived Tables are hidden from default views; archived Tables cannot be loaded into Projects or routed to engines; archived Tables may open read-only from the Archived Tables view only if product policy allows; restore requires loadable Table content and policy permission.

### 1.14 Allowed Workspace Actions
**Allowed:** Open Table Read-Only; Open Table Information; Open Data Dictionary; Open Table Event Log; Open Related Reports; Search Tables; Filter Tables; Load Table into Project; Create Project from Table; Route Inspection on Table; Route Validation on Table; Route Analysis on Table; Open Validation Ruleset Manager in Table context; Open Analysis Ruleset Manager in Table context; Archive Table; Restore Table; Copy Table ID.

**Disallowed:** Edit Table data; Delete rows; Delete columns; Recode values; Fill missing values; Standardise values; Deduplicate rows; Join Tables; Aggregate Tables; Transform Table in place; Refresh Table in place; Execute Recipe on Table; Promote Table to Recipe; Promote Table Event Log to Recipe; Generate Report manually outside Report Engine; Delete Table evidence destructively in V1.

### 1.15 Engine Routing Boundary
Table Repository Workspace may route controlled Table-context actions to: Inspection Engine; Validation Engine; Analysis Engine; Report Engine, through report generation after engine results.

It must not route to: Transformation Engine; Recipe Runtime; Project-only execution flows.

Rules:
- Table Repository Workspace must not execute engine logic itself.
- Inspection, Validation and Analysis must not modify Table data.
- Reports must be generated only by Report Engine.
- **Routing vs. execution (Amendment 13, superseding earlier wording):** Routing to Inspection, Validation or Analysis must not create Table evidence by itself. Runtime execution may create Table Event Log entries through the relevant runtime/log contract. Failed runs must not create partial Reports. Transformation Engine must not be routable from Table Repository.
- **Ruleset requirement timing (Amendment 14):** Route Validation / Route Analysis may open ruleset selection or the ruleset manager in Table context without a ruleset already chosen. A `ruleset_id` and `ruleset_version_id` are required before execution, not necessarily before opening the route.

### 1.16 Project Loading Boundary
When loading a Table into a Project: Table Repository provides a specific `table_id`; Project Workspace creates or references a Project Dataset; Table remains unchanged; Project Dataset owns subsequent work; Project Operation Log records Project-side execution evidence.

Rules:
- Load Table means create Project Dataset context.
- Open Table means display Table read-only.
- Loading a Table must not modify the Table.
- Transformations after loading operate on Project Dataset only.
- **Ownership handoff (Amendment 9):** Project loading must create a Project Dataset source reference to a specific `table_id`. The Project Dataset may resolve Table content through Table Repository / Table Data Service. Project loading must not transfer ownership of the Table's `content_ref` to the Project, and must not copy Table data into Table Repository again. Any derived Project Dataset created later receives its own Project Dataset storage and lineage.

### 1.17 Report Boundary
Table Repository Workspace may show Reports related to a Table.

Rules:
- Reports are stored in Report Repository.
- Table Repository stores Report references only.
- Reports open read-only in Report Viewer.
- Table Repository must not edit Report content.
- Table Repository must not regenerate Reports in place.
- **Reports are display references only (Amendment 15):** `report_refs` are display/navigation references only. Report Repository remains the source of truth for current `report_state`, report content and report metadata. Before opening a Report, resolve the current Report object from Report Repository.

Allowed Table-related Report types: `inspection_report`, `validation_report`, `analysis_report`, `data_lineage_report` (if applicable).

### 1.18 Table Event Log Boundary
Each Table must have one Table Event Log. Table Event Log records: table import / registration; table export registration, if created from Dataset; inspection events; validation events; analysis events; report references; archive / restore; availability changes; metadata enrichment events, if policy requires.

Rules:
- Table Event Log is append-only.
- Table Event Log must not store full Table data.
- Table Event Log must not be promoted into Recipe.
- Table Repository Workspace must not edit Table Event Log entries.
- **Missing vs. unavailable (Amendment 7):** Every available Table must have exactly one `table_event_log_id`. If `table_event_log_id` is missing, the Table must not be marked available. If `table_event_log_id` exists but the log service is temporarily unavailable, keep the Table visible and show a log-unavailable diagnostic. Do not silently recreate or replace a Table Event Log.

### 1.19 Data Dictionary Boundary
Data Dictionary belongs to the Imported Table.

Allowed: view dictionary; edit column descriptions, if policy allows; edit value labels, if policy allows; add notes / tags; inherit dictionary into Project Dataset.

Disallowed: change Table data values; change Table schema; overwrite Project-specific notes without explicit user action; treat dictionary edits as transformation operations.

**Editing boundary (Amendment 8, canonical rule):** Table Repository may route to Data Dictionary. Data Dictionary Service owns dictionary editing. Dictionary edits are descriptive metadata only, and must not modify Table data, schema, fingerprints or `content_ref`. Table Repository panels must not implement dictionary editing directly.

### 1.20 Search and Filter Requirements
**Minimum searchable fields:** `table_id`, `table_name`, `source_label`, `source_type`, `created_at`, `created_by`, `tags`, `description`, `schema_fingerprint`, `data_fingerprint`.

**Minimum filters:** `table_state`, `source_type`, created date range, `created_by`, row count range, column count range, `has_data_dictionary`, `has_inspection_report`, archived / unavailable.

Rules:
- Search and filter must not alter Table state.
- Archived Tables are hidden by default unless explicitly included.
- Unavailable Tables remain visible if metadata exists.
- **Derived index fields (Amendment 16):** Search index fields may be derived from canonical Table Object references. Derived index fields (e.g. `has_reports`, `has_data_dictionary`) must not become authoritative object state. V1 search is metadata/index search only; full Table data search is out of scope for V1.

### 1.21 Missing Content / Reference Handling
| Condition | Required Behaviour |
|---|---|
| Table content missing | Mark Table unavailable or show load error |
| Table metadata available | Keep Table visible |
| Data Dictionary missing | Disable dictionary action; keep Table available |
| Table Event Log missing | Show log unavailable diagnostic |
| Related Report missing | Disable Report navigation only |
| Source file missing | Do not mark Table unavailable if imported content exists |
| Project reference missing | Disable Project navigation only |

Core rule: missing imported Table content affects Table availability. Missing external source file affects provenance display only. Missing related objects disable navigation only.

### 1.22 Archive / Restore Rules
Archive is administrative state only.

Rules:
- Archive hides Table from default views.
- Archive must not delete Table content.
- Archive must not modify Table data.
- Archive must not modify `schema_fingerprint` or `data_fingerprint`.
- Restore returns Table to available view only if content is loadable.
- No destructive Table delete in V1.

### 1.23 Developer Hard Rules
1. Table Repository Workspace manages immutable Imported Tables.
2. Table Repository owns Imported Tables.
3. Projects reference Tables but do not own them.
4. Tables must not be edited in place.
5. Tables must not be refreshed in place.
6. Re-import creates a new Table or immutable Table Version.
7. Import Flow and Export Flow create Tables; Table Repository Workspace does not create Tables directly.
8. Project loading creates or references a Project Dataset.
9. Transformations operate only on Project Datasets.
10. Table Repository Workspace must not route to Transformation Engine.
11. Table Repository Workspace may route Inspection, Validation and Analysis in Table context.
12. Validation and Analysis Rulesets may be authored in Table context but remain Knowledge Objects.
13. Reports are generated only by Report Engine.
14. Reports are stored in Report Repository.
15. Table Repository stores Report references only.
16. Each Table has exactly one Table Event Log.
17. Table Event Log is append-only and not promotable into Recipe.
18. Data Dictionary belongs to the Imported Table.
19. Metadata enrichment must not modify Table data.
20. Missing source file must not invalidate imported Table content.
21. No destructive Table delete exists in V1.

### 1.24 Acceptance Criteria
Implementation is complete when:
1. User can list Imported Tables from Table Repository.
2. User can search and filter Tables.
3. User can open available Tables read-only.
4. User can open Table Information.
5. User can open Data Dictionary where available.
6. User can open Table Event Log.
7. User can open related Reports through Report Repository.
8. User can load a Table into a Project as Dataset.
9. Loading a Table into Project does not modify the Table.
10. Table-context Inspection / Validation / Analysis actions are routed correctly.
11. Transformation actions are not available on Imported Tables.
12. Imported Tables cannot be edited or refreshed in place.
13. Re-import creates a new immutable Table or Table Version.
14. Archived Tables are hidden from default views.
15. Unavailable Tables do not break repository listing.
16. Missing related objects disable navigation without corrupting the Table.
17. Table Repository Workspace does not generate, edit, transform, refresh or destructively delete Table evidence.

---

## 2. Table Object Model

### 2.1 Purpose
Define the canonical Imported Table object stored and indexed by the Table Repository. This model covers: Table identity; Table state; creation source; source provenance; Table data reference; schema reference; fingerprints; Data Dictionary reference; Table Event Log reference; Report references; version references; descriptive metadata; administrative fields.

It does not define: Project Dataset model; Data Dictionary internal schema; Table Event Log schema; Import Flow internals; Export Flow internals; Transformation logic; Report content; physical storage implementation.

### 2.2 Core Rule
An Imported Table is an immutable Table Repository object representing registered tabular data.
- It is not a Project Dataset.
- It is not a Working Table.
- It is not a transformation target.
- Project Datasets may reference Imported Tables, but they do not own or mutate them.

### 2.3 Ownership Rule
Table Repository owns Imported Tables. Project Workspace owns Project Datasets. Data Dictionary belongs to an Imported Table. Table Event Log belongs to one Imported Table. Report Repository owns Reports.

Rules: Projects may reference Tables; Projects must not own Tables; Tables must not be edited through Projects; Transformations operate only on Project Datasets.

### 2.4 Canonical Imported Table Object
```json
{
  "table_id": "TBL-0001",
  "table_name": "customer_transactions",
  "table_state": "available",
  "table_object_schema_version": "1.0",

  "created_at": "2026-07-10T10:40:00Z",
  "created_by": "current_user",
  "registered_at": "2026-07-10T10:41:00Z",
  "registered_by": "table_repository",

  "creation_source": {
    "creation_source_type": "import",
    "import_record_id": "IMP-0001",
    "export_record_id": null,
    "source_project_id": null,
    "source_dataset_id": null
  },

  "source_provenance": {
    "source_type": "csv",
    "source_label": "customer_transactions.csv",
    "source_system": null,
    "source_fingerprint": "sha256:...",
    "source_modified_at": "2026-07-10T09:55:00Z"
  },

  "table_data_ref": {
    "content_ref": "table-data-ref",
    "content_format": "nikti_table_store_v1",
    "row_count": 125000,
    "column_count": 42,
    "data_fingerprint": "sha256:..."
  },

  "schema_ref": {
    "schema_id": "TSCH-0001",
    "schema_fingerprint": "sha256:..."
  },

  "data_dictionary_id": "DD-0001",
  "table_event_log_id": "TEL-0001",

  "version_info": {
    "version_family_id": "TVF-0001",
    "parent_table_id": null,
    "version_label": "v1"
  },

  "report_refs": [],

  "descriptive_metadata": {
    "description": null,
    "tags": []
  },

  "admin_state": {
    "archived_at": null,
    "archived_by": null,
    "archive_reason": null,
    "unavailable_reason": null
  }
}
```

Note that `table_name` is the display name, not the identity (Amendment 6): renaming must never change `table_id`, `source_provenance`, `table_data_ref`, `schema_ref`, or any Project reference.

### 2.5 Required Fields
Every Imported Table must have: `table_id`, `table_name`, `table_state`, `table_object_schema_version`, `created_at`, `created_by`, `registered_at`, `registered_by`, `creation_source.creation_source_type`, `source_provenance.source_type`, `source_provenance.source_label`, `table_data_ref.content_ref`, `table_data_ref.content_format`, `table_data_ref.row_count`, `table_data_ref.column_count`, `table_data_ref.data_fingerprint`, `schema_ref.schema_id`, `schema_ref.schema_fingerprint`, `table_event_log_id`.

**Conditional fields:**
| Field | Required When |
|---|---|
| `import_record_id` | Table created by Import Flow |
| `export_record_id` | Table created from Project Dataset export |
| `source_project_id` | Table created from Project Dataset export |
| `source_dataset_id` | Table created from Project Dataset export |
| `data_dictionary_id` | Data Dictionary exists |
| `version_family_id` | Table belongs to version family |
| `parent_table_id` | Table is a later immutable version |

### 2.6 Immutable Core Fields
Immutable after registration: `table_id`, `table_object_schema_version`, `created_at`, `created_by`, `registered_at`, `registered_by`, `creation_source`, `source_provenance`, `table_data_ref.content_ref`, `table_data_ref.content_format`, `table_data_ref.row_count`, `table_data_ref.column_count`, `table_data_ref.data_fingerprint`, `schema_ref.schema_id`, `schema_ref.schema_fingerprint`, `table_event_log_id`.

Rules: Table data must not change after registration; Table schema must not change after registration; `row_count` and `column_count` must not change after registration; `data_fingerprint` and `schema_fingerprint` must not change after registration.

### 2.7 Mutable Descriptive / Administrative Fields
Mutable, if policy permits: `table_name` (as display name only); `descriptive_metadata.description`; `descriptive_metadata.tags`; data dictionary annotations; `report_refs`; `table_state`; `admin_state.archived_at`; `admin_state.archived_by`; `admin_state.archive_reason`; `admin_state.unavailable_reason`.

Rules: Metadata edits must not alter Table data, schema or fingerprints, and must not change object ownership. Descriptive metadata governance (Amendment 19): descriptive metadata changes are not Table data mutations; they may change display name, description and tags only, and must not change source provenance, `schema_ref`, `table_data_ref`, `row_count`, `column_count`, fingerprints or Table ownership.

### 2.8 Allowed Table States
| State | Meaning |
|---|---|
| `registered` | Table record exists; storage/indexing may not yet be ready |
| `available` | Table can be opened read-only and loaded into Projects |
| `archived` | Table is preserved but hidden from default views |
| `unavailable` | Metadata exists but Table data cannot currently be loaded |

**Allowed transitions:** `registered → available`, `registered → unavailable`, `available → archived`, `archived → available`, `available → unavailable`, `unavailable → available`.

Rules: `table_state` is administrative state, not import status, not export status; `registered` Tables cannot be opened or loaded into Projects; `unavailable` Tables may show metadata but cannot open data.

### 2.9 Creation Source Object
Allowed `creation_source_type`: `import`, `project_dataset_export`.

Rules: Import Flow creates Tables from external sources; Export Flow may create Tables from Project Datasets; Table Repository Workspace must not create Tables directly; failed imports or exports must not create available Tables.

### 2.10 Source Provenance Object
```json
{
  "source_type": "csv",
  "source_label": "customer_transactions.csv",
  "source_system": null,
  "source_fingerprint": "sha256:...",
  "source_modified_at": "2026-07-10T09:55:00Z"
}
```

**Allowed V1 `source_type` values:** `csv`, `excel`, `database_table`, `database_query`, `parquet`, `json`, `project_dataset`, `other`.

**Creation source vs. source type (Amendment 4, canonical distinction):**
- `creation_source_type` identifies **how** the Table was created: `import` or `project_dataset_export`.
- `source_type` identifies the **original/source data category**: `csv`, `excel`, `database_table`, `database_query`, `parquet`, `json`, `project_dataset`, `other`.

Wherever earlier drafts wrote `source_type = project_dataset_export`, the corrected pairing is:
```json
{ "creation_source_type": "project_dataset_export", "source_type": "project_dataset" }
```

Rules: Source provenance is captured at creation time; missing external source file must not invalidate imported Table data; external source path must not be required to open an already imported Table; do not store raw credentials or connection strings in source provenance.

### 2.11 Table Data Reference
```json
{
  "content_ref": "table-data-ref",
  "content_format": "nikti_table_store_v1",
  "row_count": 125000,
  "column_count": 42,
  "data_fingerprint": "sha256:..."
}
```
Rules: Table Object must not embed full Table data; `content_ref` points to immutable stored Table data; `data_fingerprint` represents registered Table data; if `content_ref` cannot be loaded, Table may become unavailable.

### 2.12 Schema Reference
```json
{
  "schema_id": "TSCH-0001",
  "schema_fingerprint": "sha256:..."
}
```
Rules: Schema snapshot is immutable after registration; schema-changing operations are not allowed on Imported Tables and belong to Project Datasets; detailed column schema belongs to the Table Schema / Data Dictionary contract.

### 2.13 Version Family Rules
Versioning is optional but must follow this rule: each Table version is an independent immutable Table object.

Rules: Projects reference a **specific `table_id`** (Amendment 2 — never `version_family_id` as latest); no object may silently move to a newer Table version; re-import creates a new `table_id` or a new immutable Table version.

### 2.14 Data Dictionary Reference
```json
{ "data_dictionary_id": "DD-0001" }
```
Rules: Data Dictionary belongs to the Imported Table and stores descriptive metadata only; dictionary edits must not alter Table data or schema; Project Datasets may inherit dictionary metadata; Project-specific notes must not overwrite repository dictionary unless explicitly promoted. Dictionary editing itself belongs to the Data Dictionary Service, not the Table Object Model (Amendment 8).

### 2.15 Table Event Log Reference
```json
{ "table_event_log_id": "TEL-0001" }
```
Rules: Each Imported Table must have exactly one Table Event Log; Table Event Log is append-only; Table Event Log must not store full Table data; Table Event Log must not be promoted into Recipe; Table Object stores the log reference only. Per Amendment 7, a Table cannot be marked `available` without `table_event_log_id` assigned; if the log service is merely temporarily unreachable, the Table stays visible with a diagnostic rather than being invalidated.

### 2.16 Report References
```json
{
  "report_refs": [
    {
      "report_id": "RPT-0001",
      "report_type": "inspection_report",
      "report_title": "Inspection Report",
      "report_state": "available",
      "created_at": "2026-07-10T10:45:00Z"
    }
  ]
}
```
**Allowed Table-related report types:** `inspection_report`, `validation_report`, `analysis_report`, `data_lineage_report` (if applicable).

Rules: Report content is stored in Report Repository; Table stores Report References only; removing a Report Reference must not delete the Report; Report Reference state is display metadata only; resolve current `report_state` from Report Repository before opening (Amendment 15).

### 2.17 Data Exclusion Rules
The Table Object must not store: full Table data; row values; column value samples; credentials; connection strings; raw secrets; local absolute paths, unless policy explicitly allows path storage; temporary UI state; Project Dataset working state; Transformation operations; Recipe definitions; Report content; engine runtime state.

Allowed metadata: object IDs; source labels; source type; timestamps; row count; column count; fingerprints; schema references; dictionary references; event log references; report references; tags; descriptions; administrative state.

### 2.18 Objects Not Embedded in Table Object
Do not embed: Project; Project Dataset; Data Dictionary full content; Table Event Log entries; Report content; Ruleset definitions; Recipe definitions; Import Record full payload; Export Record full payload; Engine runtime state. Use references only.

### 2.19 Developer Hard Rules
1. Imported Table is an immutable repository object.
2. Table Repository owns Imported Tables.
3. Project owns Project Datasets, not Imported Tables.
4. Table Object must remain metadata + references only.
5. Table Object must not embed full Table data.
6. `table_id` must never change.
7. Table data must not change after registration.
8. Table schema must not change after registration.
9. `data_fingerprint` must not change after registration.
10. `schema_fingerprint` must not change after registration.
11. Data Dictionary edits must not alter Table data or schema.
12. Table Event Log is append-only and referenced by `table_event_log_id`.
13. Table Event Log must not be promoted into Recipe.
14. Reports are stored in Report Repository; Table stores references only.
15. Projects must reference a specific `table_id`.
16. No floating latest Table reference is allowed.
17. Re-import creates a new Table or immutable Table version.
18. Missing external source file must not invalidate imported Table content.
19. Missing Table content may make the Table unavailable.
20. Metadata enrichment must not mutate Table evidence.
21. No destructive Table delete exists in V1.

### 2.20 Acceptance Criteria
Implementation is complete when:
1. Developer can create an Imported Table Object with required identity, source, data, schema and log references.
2. Every Table has stable `table_id`.
3. Every Table has immutable `content_ref`, `data_fingerprint` and `schema_fingerprint`.
4. Every Table has one Table Event Log reference.
5. Table Object stores references, not embedded data.
6. Table Object links to Data Dictionary where available.
7. Table Object links to Reports through lightweight Report References only.
8. Project loading uses a specific `table_id`.
9. Re-import creates a new immutable Table or Table Version.
10. Table data cannot be edited through the Table Object.
11. Table schema cannot be edited through the Table Object.
12. Metadata enrichment does not change fingerprints.
13. Missing related objects disable navigation without corrupting the Table.
14. Table Object does not contain Project Dataset state, Recipe definitions, Report content or engine runtime state.

---

## 3. Table Repository UI Shell

### 3.1 Purpose
Define the UI shell for browsing, selecting, opening and routing actions for immutable Imported Tables in the Table Repository. The shell supports: list Tables; search and filter Tables; select Tables; open Table read-only; open Table Information; open Data Dictionary; open Table Event Log; open related Reports; load Table into Project as Dataset; route Table-context Inspection / Validation / Analysis; route Import Table; archive / restore Table, if policy allows.

It must not edit, transform, clean, refresh, overwrite or destructively delete Table evidence.

### 3.2 Core Rule
Table Repository UI Shell = repository UI for immutable Imported Tables. It lists, opens and routes actions. It does not execute engines. It does not transform Tables. It does not replace Project Workspace.

### 3.3 Scope

**In Scope:** repository toolbar; navigation / filters; main Table list; Table Information inspector; read-only Table open routing; Data Dictionary routing; Table Event Log routing; Report routing; Project loading routing; Import Flow routing; Inspection / Validation / Analysis routing; archive / restore controls; disabled action behaviour; canonical commands.

**Out of Scope:** full data grid design; Data Dictionary editor design; Table Event Log schema; Import Flow internals; engine runtime logic; Report Viewer layout; Project Workspace design; Transformation Manager; physical storage validation; governance / audit sequencing.

### 3.4 Required Shell Regions
Use the common workspace structure. Required regions: Toolbar; Navigation / Filter Area; Main Table List; Table Information Inspector; Status Bar.

Rules: do not add a transformation panel; do not add Project Dataset editing controls; do not add editable data-grid controls; do not add Recipe execution controls; do not add a Report content viewer inside this shell.

### 3.5 Open Context
Default context:
```json
{
  "workspace": "table_repository",
  "selected_table_id": null,
  "active_view": "all_available_tables",
  "active_filters": {},
  "search_query": null
}
```
Deep-link context:
```json
{
  "workspace": "table_repository",
  "selected_table_id": "TBL-0001",
  "opened_from": "project_workspace"
}
```
**Allowed `opened_from` values:** `home_workspace`, `project_workspace`, `report_viewer`, `search_results`, `recent_tables`.

Rules: `selected_table_id` is optional; deep links may preselect a Table; deep links must not copy, move or re-own the Table; if the selected Table is unavailable, keep metadata visible where possible.

### 3.6 Toolbar
**Required toolbar elements:** workspace title; repository status; search box; active filter summary; selected Table count.

**Allowed commands:** Import Table; Search Tables; Clear Search; Refresh Repository; Open Table Read-Only; Open Table Information; Open Data Dictionary; Open Table Event Log; Open Related Reports; Load Table into Project; Create Project from Table; Route Inspection; Route Validation; Route Analysis; Archive Table; Restore Table; Copy Table ID.

**Forbidden toolbar commands:** Transform Table; Refresh Table In Place; Edit Table Data; Execute Recipe; Promote Table Event Log to Recipe; Delete Evidence.

Rules: Import Table routes to Import Flow; Load Table into Project routes to Project Workspace; Inspection / Validation / Analysis route through Table-context commands; toolbar actions must map to canonical commands; toolbar must not contain business logic.

### 3.7 Navigation / Filter Area
**Required views:** All Available Tables; Recent Tables; Archived Tables; Unavailable Tables; Search Results.

**Optional views**, only if supported by repository metadata: Imported Tables; Exported Tables; Tables With Inspection Reports; Tables With Validation Reports; Tables With Analysis Reports.

**Minimum filters:** `table_state`, `source_type`, created date range, `created_by`, row count range, column count range, `has_data_dictionary`.

**Optional filters:** `has_inspection_report`, `has_validation_report`, `has_analysis_report`, `version_family_id`.

Rules: views are filters over the same Table Repository; changing view must not modify Table state; archived Tables are hidden from default views; unavailable Tables appear only in the unavailable view or when explicitly included.

### 3.8 Main Table List
**Minimum columns:** `table_name`, `table_state`, `source_type`, `row_count`, `column_count`, `created_at`, `created_by`.

**Optional columns:** `table_id`, `source_label`, `version_label`, `version_family_id`, `schema_fingerprint`, `data_fingerprint`, `has_data_dictionary`, `registered_at`.

**Allowed row actions:** Open Table Read-Only; Open Table Information; Open Data Dictionary; Open Table Event Log; Open Related Reports; Load Table into Project; Create Project from Table; Route Inspection; Route Validation; Route Analysis; Archive Table; Restore Table; Copy Table ID.

**Disallowed row actions:** Edit Table Data; Transform Table; Refresh In Place; Delete Rows; Delete Columns; Recode Values; Execute Recipe; Promote Table to Recipe; Promote Table Event Log to Recipe; Destructive Delete.

### 3.9 Table Information Inspector
The inspector is read-only for Table evidence fields.

**Required sections:** Identity; State; Source Provenance; Data Reference; Schema Reference; Data Dictionary Reference; Table Event Log Reference; Report References; Version Information; Administrative State.

**Minimum fields:** `table_id`, `table_name`, `table_state`, `table_object_schema_version`, `created_at`, `created_by`, `registered_at`, `registered_by`, `source_type`, `source_label`, `row_count`, `column_count`, `schema_fingerprint`, `data_fingerprint`, `content_ref`, `schema_id`, `data_dictionary_id`, `table_event_log_id`, `version_family_id`, `parent_table_id`, `archived_at`, `archived_by`, `unavailable_reason`.

**Allowed inspector actions:** Open Table Read-Only; Open Data Dictionary; Open Table Event Log; Open Related Reports; Load Table into Project; Open Source Project, if exported from Dataset; Open Source Dataset, if exported from Dataset; Archive / Restore; Copy Metadata; Copy Table ID.

Rules: Inspector must not edit Table data; Inspector must not edit immutable evidence fields; Inspector must not embed full Table data; Inspector must not edit Table Event Log entries; Inspector may route descriptive metadata editing only if policy allows.

### 3.10 Open Table Read-Only Command
```json
{
  "command": "table.open_readonly",
  "table_id": "TBL-0001"
}
```
Rules: Open Table means display Table data read-only; Open Table must not create Project Dataset context; Open Table must not modify Table state; Open Table must not write Project Operation Log entries; Open Table must not expose editable grid actions; Table Service validates `table_state`, `content_ref` and integrity before opening.

### 3.11 Load Table into Project Command
```json
{
  "command": "table.load_into_project",
  "table_id": "TBL-0001",
  "target": "project_dataset"
}
```
Rules: Load Table creates or references a Project Dataset; Table remains unchanged; Project owns the Dataset; Project Operation Log records Project-side activity where applicable; no floating latest Table reference is allowed.

**Disabled when:** `table_state != available`; Project Workspace unavailable; user lacks permission; Table content unavailable.

### 3.12 Engine Routing Commands
**Allowed routing commands:** Route Inspection; Route Validation; Route Analysis.

Rules: Shell routes command only; Shell must not execute engine logic; Inspection, Validation and Analysis must not modify Table data; Transformation Engine must not be available from Table Repository; Reports must be generated only by Report Engine.

### 3.13 Import Routing
```json
{
  "command": "table.import",
  "opened_from": "table_repository"
}
```
Rules: Import Flow owns import configuration and execution; Table Repository UI Shell only launches Import Flow and receives completion status; successful import appears as a new immutable Table; failed import must not leave a usable partial Table in default views.

### 3.14 Related Reports Routing
**Allowed actions:** Open Related Reports; Open in Report Repository; Open Report, if selected.

Rules: Reports are stored in Report Repository; Table stores Report References only; Reports open read-only in Report Viewer; Table Repository UI Shell must not edit or regenerate Reports; missing Report disables Report navigation only.

### 3.15 Archive / Restore UI
**Archive requires:** confirmation; optional archive reason.
**Restore requires:** confirmation; content loadable.

Rules: Archive hides Table from default views; Archive must not delete Table content, modify Table data, or modify `data_fingerprint`/`schema_fingerprint`; Restore returns Table to available view only if content is loadable; no destructive Table delete in V1.

### 3.16 Disabled Action Rules
| Condition | Required Behaviour |
|---|---|
| Repository unavailable | Disable list/search/open |
| No Table selected | Disable Table-specific actions |
| `table_state = registered` | Disable open, load, engine routing |
| `table_state = unavailable` | Disable open, load, engine routing; allow information |
| `table_state = archived` | Hide from default views; allow restore if policy allows |
| Table content unreadable | Disable open/load; show load error |
| Data Dictionary missing | Disable dictionary action |
| Table Event Log unavailable | Show log diagnostic |
| Related Report missing | Disable report navigation |
| Project Workspace unavailable | Disable load into Project |
| Engine unavailable | Disable corresponding route command |
| User lacks permission | Disable restricted actions |

### 3.17 Error Handling
| Error | Required Handling |
|---|---|
| Repository load failure | Show repository unavailable state |
| Search failure | Show search error; keep previous list if available |
| Table metadata missing | Show unavailable record if reference exists |
| Table content load failure | Show load error; keep metadata visible |
| Data Dictionary open failure | Show dictionary unavailable |
| Table Event Log open failure | Show log unavailable |
| Report open failure | Show report unavailable; keep Table intact |
| Load into Project failure | Show Project load error; do not modify Table |
| Archive failure | Keep current state; show error |
| Restore failure | Keep archived state; show error |
| Import Flow failure | Show import failure; no usable partial Table in default views |

### 3.18 Canonical Commands
Toolbar, row actions, context menus and shortcuts must map to the following canonical command list (Amendment 20, adds `table.reimport_as_new` and `table.retry_availability_check`):
```
table.import
table.reimport_as_new
table.search
table.clear_search
table.refresh_repository
table.open_readonly
table.open_information
table.open_dictionary
table.open_event_log
table.open_reports
table.load_into_project
table.create_project_from_table
table.route_inspection
table.route_validation
table.route_analysis
table.archive
table.restore
table.retry_availability_check
table.copy_id
```
Rules: do not create separate implementations for toolbar, row and context-menu variants; command availability depends on `selected_table_id`, `table_state`, repository status, service status and permissions.

### 3.19 Developer Hard Rules
1. Table Repository UI Shell is a repository workspace.
2. It lists, opens, inspects and routes Imported Table actions.
3. It must not edit Table data.
4. It must not transform Tables.
5. It must not refresh Tables in place.
6. It must not execute engine logic directly.
7. It must not expose Transformation Engine actions.
8. It must not expose Recipe execution actions.
9. It must not promote Table or Table Event Log into Recipe.
10. Open Table means read-only display.
11. Load Table means create/reference Project Dataset context.
12. Table data grid must be read-only.
13. Table Information Inspector must not edit immutable evidence fields.
14. Import Table routes to Import Flow.
15. Load into Project routes to Project Workspace.
16. Reports route to Report Repository / Report Viewer.
17. Table Event Log opens read-only.
18. Archived Tables are hidden from default views.
19. Unavailable Tables must not break repository listing.
20. No destructive Table delete exists in V1.

### 3.20 Acceptance Criteria
Implementation is complete when:
1. Table Repository UI Shell opens independently.
2. User can list available Imported Tables.
3. User can search and filter Tables.
4. User can select a Table and inspect Table Information.
5. User can open available Table data read-only.
6. User can open Data Dictionary where available.
7. User can open Table Event Log read-only.
8. User can open related Reports through Report Repository / Report Viewer.
9. User can load an available Table into a Project as Dataset.
10. Loading a Table does not modify the Table.
11. User can route Inspection / Validation / Analysis in Table context.
12. Transformation actions are not available on Imported Tables.
13. Import command routes to Import Flow.
14. Archived Tables are hidden from default views.
15. Unavailable Tables remain visible where appropriate.
16. Toolbar, row and context menu actions use canonical commands.
17. Shell does not edit, transform, refresh, delete or overwrite Table evidence.

---

## 4. Table Object Panels / Views

### 4.1 Purpose
Define the panels and views inside Table Repository Workspace for listing, selecting, inspecting and routing actions for immutable Imported Tables. Panels/views support: list Tables; filter Tables; select one Table; inspect Table Information; open Table read-only; open Data Dictionary; open Table Event Log; open related Reports; load Table into Project as Dataset; route Inspection / Validation / Analysis; archive / restore Table, if policy allows.

They must not edit Table data, transform Tables, refresh Tables, execute engines directly, or replace Project Workspace.

### 4.2 Core Rule
Table Object Panels / Views = repository list views + selected Table information + routing actions. They are not: Table editors; Project Dataset editors; Transformation screens; Data Dictionary editors; Table Event Log editors; Report viewers; engine execution screens.

### 4.3 Scope

**In Scope:** Table list views; Table selection; Selected Table summary; Table Information inspector; Data Dictionary routing; Table Event Log routing; Report routing; Project loading routing; Inspection / Validation / Analysis routing; archive / restore eligibility; disabled action behaviour.

**Out of Scope:** full data grid design; Data Dictionary editor design; Table Event Log schema; Report Viewer layout; Import Flow internals; Export Flow internals; engine runtime logic; Project Dataset panels; Transformation Manager; governance / audit sequencing.

### 4.4 Common View Contract
```json
{
  "workspace": "table_repository",
  "active_view": "all_available_tables",
  "selected_table_id": "TBL-0001",
  "active_filters": {},
  "search_query": null
}
```
Rules: `selected_table_id` may be null; V1 selection is single-table selection; changing selection must not modify Table state; changing view/filter must not modify Table state; all views are filters over the same Table Repository; views must not create duplicate Table objects.

### 4.5 Required V1 Views
| View ID | Purpose | Base Filter |
|---|---|---|
| `all_available_tables` | Default view | `table_state = available` |
| `recent_tables` | Recently registered Tables | `table_state = available`, sort by `registered_at` desc |
| `archived_tables` | Archived Tables | `table_state = archived` |
| `registered_unavailable_tables` | Pending / unavailable Tables | `table_state in {registered, unavailable}` |
| `search_results` | Search output | search query + active filters |

**Optional views**, only if metadata exists:
| View ID | Base Filter |
|---|---|
| `imported_tables` | `creation_source_type = import` |
| `exported_tables` | `creation_source_type = project_dataset_export` |
| `tables_with_reports` | report reference exists |
| `version_families` | grouped by `version_family_id` |

Rules: optional views must not be added unless the required metadata is indexed. Recent Tables is defined as recently *registered* Tables and must not require access-history tracking in V1 (this replaces an earlier, broader reading of "recent").

### 4.6 Table List View
All views use the same Table List component.

**Minimum columns:** `table_name`, `table_state`, `source_type`, `row_count`, `column_count`, `created_at`, `created_by`.
**Optional columns:** `table_id`, `source_label`, `creation_source_type`, `version_label`, `version_family_id`, `has_data_dictionary`, `has_reports`, `registered_at`.

**Allowed row actions:** Open Table Read-Only; Open Table Information; Open Data Dictionary; Open Table Event Log; Open Related Reports; Load Table into Project; Create Project from Table; Route Inspection; Route Validation; Route Analysis; Archive Table; Restore Table; Copy Table ID.

**Disallowed row actions:** Edit Table Data; Transform Table; Refresh Table In Place; Delete Rows; Delete Columns; Recode Values; Execute Recipe; Promote Table to Recipe; Promote Table Event Log to Recipe; Destructive Delete.

Rules: rows must represent Imported Tables only, never Project Datasets; Open Table routes to read-only Table display; Load Table routes to Project Dataset creation/reference.

### 4.7 Selected Table Summary Panel
Purpose: show compact information for the selected Table.

**Required fields:** `table_name`, `table_id`, `table_state`, `source_type`, `source_label`, `row_count`, `column_count`, `created_at`, `created_by`.
**Optional fields:** `schema_fingerprint`, `data_fingerprint`, `version_label`, `has_data_dictionary`, `has_reports`.

**Allowed actions:** Open Table Read-Only; Open Table Information; Open Data Dictionary; Open Table Event Log; Open Related Reports; Load Table into Project; Route Inspection; Route Validation; Route Analysis; Archive / Restore; Copy Table ID.

Rules: Summary Panel is read-only; must not embed full Table data; must not expose editable evidence fields.

### 4.8 Table Information Inspector
Purpose: display selected Table Object metadata.

**Required sections:** Identity; State; Creation Source; Source Provenance; Data Reference; Schema Reference; Data Dictionary Reference; Table Event Log Reference; Report References; Version Information; Administrative State.

**Minimum fields:** `table_id`, `table_name`, `table_state`, `table_object_schema_version`, `created_at`, `created_by`, `registered_at`, `registered_by`, `creation_source_type`, `source_type`, `source_label`, `row_count`, `column_count`, `content_ref`, `schema_id`, `schema_fingerprint`, `data_fingerprint`, `data_dictionary_id`, `table_event_log_id`, `version_family_id`, `parent_table_id`, `archived_at`, `archived_by`, `unavailable_reason`.

**Allowed inspector actions:** Open Table Read-Only; Open Data Dictionary; Open Table Event Log; Open Related Reports; Load Table into Project; Open Source Project, if exported from Dataset; Open Source Dataset, if exported from Dataset; Archive / Restore; Copy Metadata; Copy Table ID.

Rules: Inspector is read-only for Table evidence fields; must not edit Table data, schema, fingerprints, `content_ref` or provenance; must not embed full Table data; must not edit Table Event Log entries; must not edit Report content.

### 4.9 Data Dictionary Routing
The inspector may show: `data_dictionary_id`; `dictionary_state`, if available; `column_description_count`, if available; `value_label_count`, if available.

**Allowed action:** Open Data Dictionary.

Rules: Data Dictionary editing is outside this contract and belongs to the Data Dictionary Service (Amendment 8); dictionary actions must not modify Table data or schema; if dictionary is missing, disable Open Data Dictionary and keep Table available.

### 4.10 Table Event Log Routing
The inspector may show: `table_event_log_id`; `log_state`, if available; `latest_event_at`, if available.

**Allowed action:** Open Table Event Log.

Rules: Table Event Log opens read-only; panels must not edit log entries or promote the log into Recipe; a missing log shows a diagnostic but must not corrupt the Table (distinct from a temporarily unreachable log service, per Amendment 7 — either way the panel must not silently recreate evidence).

### 4.11 Related Reports Routing
The inspector may show lightweight Report references.

**Minimum report reference fields:** `report_id`, `report_title`, `report_type`, `report_state`, `created_at`.
**Allowed Table-related report types:** `inspection_report`, `validation_report`, `analysis_report`, `data_lineage_report` (if applicable).
**Allowed actions:** Open Report; Open Report Metadata; Open in Report Repository; Copy Report ID.

Rules: Reports are stored in Report Repository; Table stores Report References only; report content must not be embedded in Table panels; Reports open read-only in Report Viewer; resolve current `report_state` from Report Repository before opening (Amendment 15); missing Report disables Report navigation only.

### 4.12 Version / Source Routing
The inspector may show: `creation_source_type`, `import_record_id`, `export_record_id`, `source_project_id`, `source_dataset_id`, `version_family_id`, `parent_table_id`, `version_label`.

**Allowed actions:** Open Source Project, if exported from Dataset; Open Source Dataset, if exported from Dataset; Open Parent Table, if available; Show Version Family, if supported; Copy Source Reference.

Rules: Version view must not implement floating latest references; Projects must reference a specific `table_id`; opening a parent/source object must not change Table ownership; missing source objects disable navigation only.

### 4.13 Search Results View
Search uses the same Table List component.

**Searchable fields:** `table_id`, `table_name`, `source_label`, `source_type`, `created_by`, `tags`, `description`, `schema_fingerprint`, `data_fingerprint`.

**Required behaviour:** show search query; show active filters; show result count; allow clear search; preserve previous results if refresh fails.

Rules: Search must not modify Table state. V1 search is metadata/index search only (Amendment 16 — derived index fields must not become authoritative); do not search full Table data in V1.

### 4.14 Archived Tables View
Shows: `table_state = archived`.

**Required columns:** `table_name`, `source_type`, `row_count`, `column_count`, `created_at`, `archived_at`, `archived_by`, `archive_reason`.

**Allowed actions:** Open Table Information; Restore Table, if policy allows; Copy Table ID.
**Optional action:** Open Table Read-Only, only if product policy allows archived Table opening (Amendment 12).

Rules: Archived Tables remain evidence; archive must not delete Table content; restore must not change `content_ref`, `schema_fingerprint` or `data_fingerprint`; no destructive delete in V1.

### 4.15 Registered / Unavailable Tables View
Shows: `table_state = registered` or `table_state = unavailable`.

**Required columns:** `table_name`, `table_id`, `table_state`, `source_type`, `created_at`, `registered_at`, `unavailable_reason`.

**Allowed actions:** Open Table Information; Retry Availability Check, if supported; Copy Table ID.

Rules: `registered` Tables cannot be opened, loaded or routed to engines (Amendment 11); `unavailable` Tables may show metadata but cannot open data; missing Table content affects availability; missing external source file does not invalidate imported Table content; missing related objects disable navigation only.

### 4.16 Action Eligibility Matrix
| Action | Allowed When |
|---|---|
| Open Table Read-Only | `table_state = available` and content loadable |
| Open Table Information | metadata exists |
| Open Data Dictionary | `data_dictionary_id` exists |
| Open Table Event Log | `table_event_log_id` exists |
| Open Related Reports | report references exist |
| Load Table into Project | `table_state = available`, Project Workspace available |
| Create Project from Table | `table_state = available`, Project creation available |
| Route Inspection | `table_state = available`, route available |
| Route Validation | `table_state = available`, route available |
| Route Analysis | `table_state = available`, route available |
| Archive Table | `table_state = available`, policy allows |
| Restore Table | `table_state = archived`, policy allows |
| Retry Availability Check | `table_state in {registered, unavailable}`, service supports retry |
| Copy Table ID | `table_id` exists |

### 4.17 Disabled Action Rules
| Condition | Required Behaviour |
|---|---|
| No Table selected | Disable Table-specific actions |
| `table_state = registered` | Disable open, load, inspection, validation, analysis |
| `table_state = unavailable` | Disable open, load, inspection, validation, analysis; allow information |
| `table_state = archived` | Hide from default views; restore allowed if policy allows |
| Table content unreadable | Disable open/load; show load error |
| Data Dictionary missing | Disable dictionary action |
| Table Event Log unavailable | Show diagnostic; disable log open |
| Related Report missing | Disable report navigation |
| Project Workspace unavailable | Disable load into Project |
| Engine route unavailable | Disable corresponding route command |
| User lacks permission | Disable restricted actions |

### 4.18 Developer Hard Rules
1. Table panels/views list, select, inspect and route only.
2. V1 supports single Table selection.
3. Table panels/views must not edit Table data.
4. Table panels/views must not transform Tables.
5. Table panels/views must not refresh Tables in place.
6. Table panels/views must not execute engines directly.
7. Table data display is read-only.
8. Table Information Inspector must not edit immutable evidence fields.
9. All views are filters over the same Table Repository.
10. Views must not duplicate or copy Table objects.
11. Open Table means read-only display.
12. Load Table means create/reference Project Dataset context.
13. Report References route to Report Repository / Report Viewer.
14. Data Dictionary editing is outside this contract.
15. Table Event Log opens read-only and is not promotable into Recipe.
16. Missing related objects disable navigation only.
17. No destructive Table delete exists in V1.

### 4.19 Acceptance Criteria
Implementation is complete when:
1. User can switch between required Table views.
2. All views list Table Repository objects only.
3. Source/version/report views, if implemented, are filters over repository metadata.
4. Archived Tables are hidden from default views.
5. Registered and unavailable Tables appear in registered/unavailable view.
6. Selecting a Table updates Summary Panel and Information Inspector.
7. Table metadata is displayed read-only.
8. Full Table data opens only through read-only Table display.
9. Data Dictionary action routes correctly and does not edit Table data/schema.
10. Table Event Log opens read-only.
11. Related Reports open through Report Repository / Report Viewer.
12. Load Table routes to Project Dataset context.
13. Inspection / Validation / Analysis routes are enabled only for available Tables.
14. Transformation actions are not available on Imported Tables.
15. No panel edits, transforms, refreshes, deletes or overwrites Table evidence.

---

## 5. Table Context Rules

### 5.1 Purpose
Define how Table context is passed, validated and used across: Table Repository Workspace; Read-only Table Data View; Project Workspace; Data Dictionary; Table Event Log; Report Repository / Report Viewer; Inspection / Validation / Analysis routing; Import / Re-import routing.

This contract controls: Table selection; Table opening; Table loading into Project; Table-context engine routing; source/reference navigation; archive / restore eligibility; disabled action behaviour.

### 5.2 Core Rule
`table_id` is the required context key for Table-specific actions.

Table context must not: modify Table data; modify Table schema; change Table ownership; refresh Table in place; create floating latest references; execute transformations; promote Table or Table Event Log into Recipe.

### 5.3 Repository Context Object
```json
{
  "workspace": "table_repository",
  "active_view": "all_available_tables",
  "selected_table_id": "TBL-0001",
  "active_filters": {},
  "search_query": null
}
```
Rules: `selected_table_id` may be null; V1 supports single Table selection; changing selection or filters must not modify Table state; views are filters over the same Table Repository.

### 5.4 Table Reference Context
Project Workspace may store a lightweight reference to an Imported Table:
```json
{
  "table_id": "TBL-0001",
  "table_name": "customer_transactions",
  "table_state": "available",
  "source_type": "csv"
}
```
Rules: Table Reference is not the Table object; it must not contain Table data or Project Dataset state; a Project reference does not change Table ownership; before Open, Load or Route actions, resolve current Table state from Table Repository.

A Project must reference a **specific `table_id`** (Amendment 2). A Project must not reference `version_family_id` as latest. No floating latest Table reference is allowed.

### 5.5 Open Table Context
Open Table means read-only display.
```json
{
  "command": "table.open_readonly",
  "table_id": "TBL-0001",
  "opened_from": "table_repository"
}
```
**Allowed `opened_from`:** `table_repository`, `project_workspace`, `home_workspace`, `search_results`, `recent_tables`, `report_viewer`.

Rules: Open Table displays Table data read-only; must not create Project Dataset context, modify Table state, write Project Operation Log entries, or expose editable grid operations.

### 5.6 Load Table into Project Context
Load Table means create or reference a Project Dataset context.
```json
{
  "command": "table.load_into_project",
  "table_id": "TBL-0001",
  "target_project_id": "PRJ-0001"
}
```
Rules: Load Table creates or references a Project Dataset; Project Workspace owns the Dataset; Table remains unchanged; Load must use a specific `table_id`; transformations after loading operate only on the Project Dataset.

### 5.7 Create Project from Table Context
```json
{
  "command": "table.create_project_from_table",
  "table_id": "TBL-0001"
}
```
Rules: creates a new Project and a Project Dataset reference; Table remains unchanged; the new Project Dataset must reference the specific source Table; no Table data is copied into Table Repository; no transformation is performed during project creation.

### 5.8 Source / Reference Navigation Context
**Allowed navigation targets:** Data Dictionary; Table Event Log; related Reports; source Project, if Table was exported from Dataset; source Dataset, if Table was exported from Dataset; parent Table, if versioned; version family, if supported.

Rules: Navigation is for display only; must not modify Table state or source objects; missing related object disables navigation only; missing external source file must not invalidate imported Table content.

### 5.9 Data Dictionary Context
```json
{
  "command": "table.open_dictionary",
  "table_id": "TBL-0001",
  "data_dictionary_id": "DD-0001"
}
```
Rules: Data Dictionary belongs to the Imported Table; dictionary actions must not modify Table data or schema; dictionary editing, if allowed, belongs to the Data Dictionary workspace/service (Amendment 8).

### 5.10 Table Event Log Context
```json
{
  "command": "table.open_event_log",
  "table_id": "TBL-0001",
  "table_event_log_id": "TEL-0001"
}
```
Rules: Table Event Log opens read-only from Table Repository context; it is append-only and must not be promoted into Recipe; Table Repository panels must not edit log entries.

### 5.11 Related Report Context
```json
{
  "command": "table.open_report",
  "table_id": "TBL-0001",
  "report_id": "RPT-0001"
}
```
Rules: Reports are resolved through Report Repository; report content must not be embedded in Table context; Reports open read-only in Report Viewer; resolve current `report_state` from Report Repository before opening.

### 5.12 Engine Routing Context
**Allowed Table-context route commands:** `table.route_inspection`, `table.route_validation`, `table.route_analysis`.

Inspection route:
```json
{ "command": "table.route_inspection", "table_id": "TBL-0001" }
```
Validation route:
```json
{
  "command": "table.route_validation",
  "table_id": "TBL-0001",
  "validation_ruleset_id": "VR-0001",
  "validation_ruleset_version_id": "VRV-0001-002"
}
```
Analysis route:
```json
{
  "command": "table.route_analysis",
  "table_id": "TBL-0001",
  "analysis_ruleset_id": "AR-0001",
  "analysis_ruleset_version_id": "ARV-0001-002"
}
```
Rules: Table Repository routes commands only; UI components must not execute engine logic; Inspection, Validation and Analysis must not modify Table data; Transformation Engine must not be routable from Table context; report generation must go through Report Engine.

**Clarification (Amendment 13):** Route means open or submit the controlled engine flow. Run means the relevant Runtime Manager executes the validated request. Routing alone must not create Table evidence. Execution may create Table Event Log evidence through the engine/runtime contract.

**Ruleset requirement timing (Amendment 14):** Route Validation / Route Analysis may open ruleset selection or the ruleset manager before a ruleset is chosen. A ruleset ID and version are required before execution, not necessarily before opening the route.

### 5.13 Import / Re-import Context
Import command:
```json
{ "command": "table.import", "opened_from": "table_repository" }
```
Re-import command:
```json
{ "command": "table.reimport_as_new", "source_table_id": "TBL-0001" }
```
Rules: Import Flow owns import execution; Table Repository Workspace only routes import actions; re-import must not refresh the existing Table in place and must create a new Table or immutable Table Version; existing Project references must remain unchanged. `table.reimport_as_new` is a routing command only — Import Flow owns source selection, reading and execution (Amendment 17).

### 5.14 Table State Context Rules
**Allowed `table_state` values:** `registered`, `available`, `archived`, `unavailable`.

Rules: `registered` Tables may show metadata but cannot open, load or route to engines (Amendment 11); `available` Tables may open read-only and load into Projects; `archived` Tables are hidden from default views and cannot load into Projects or route to engines, but may open read-only only if product policy allows (Amendment 12); `unavailable` Tables may show metadata but cannot open data or load into Projects; `table_state` is not import status or export status.

### 5.15 Action Context Requirements
| Action | Required Context |
|---|---|
| Search Tables | Table Repository available |
| Filter Tables | Table Repository available |
| Select Table | `table_id` exists in current result set |
| Open Table Information | Table metadata exists |
| Open Table Read-Only | `table_id`, `table_state = available`, content loadable |
| Open Data Dictionary | `table_id`, `data_dictionary_id` exists |
| Open Table Event Log | `table_id`, `table_event_log_id` exists |
| Open Related Report | `report_id` resolves through Report Repository |
| Load Table into Project | `table_id`, `target_project_id`, `table_state = available` |
| Create Project from Table | `table_id`, `table_state = available` |
| Route Inspection | `table_id`, `table_state = available` |
| Route Validation | `table_id`, `table_state = available`; ruleset/version required before run |
| Route Analysis | `table_id`, `table_state = available`; ruleset/version required before run |
| Archive Table | `table_id`, `table_state = available`, policy allows |
| Restore Table | `table_id`, `table_state = archived`, policy allows |
| Retry Availability Check | `table_state in {registered, unavailable}`, service supports retry |
| Copy Table ID | `table_id` exists |

### 5.16 Context Validation Rules
Before any Table action, validate: Table Repository is available; `table_id` exists, where required; Table metadata exists, where required; current `table_state` permits action; Table content is loadable, where data access is required; target Project exists, where loading is requested; Data Dictionary / Event Log / Report reference exists, where navigation is requested; route service is available, where engine routing is requested; user has permission.

If validation fails: do not perform action; show disabled state or blocking diagnostic; do not modify Table data, schema, or ownership; do not change Table state unless governance action explicitly requires it.

### 5.17 Context Clearing Rules
**Clear `selected_table_id` when:** Table Repository Workspace closes; user explicitly clears selection; active view changes and selected Table is not part of the new view; search is cleared and selected Table is not part of the current result set.

**Do not clear selection only because:** external source file is missing; Data Dictionary is missing; Table Event Log is unavailable; related Report is missing; Project reference is unavailable.

Rule: missing related objects affect navigation, not Table selection.

### 5.18 Disabled Action Rules
| Condition | Disabled Action |
|---|---|
| No Table selected | Table-specific actions |
| `table_state = registered` | open, load, inspection, validation, analysis |
| `table_state = unavailable` | open, load, inspection, validation, analysis |
| `table_state = archived` | load, inspection, validation, analysis; open only if policy allows |
| Table content unreadable | open, load, engine routing |
| Data Dictionary missing | open dictionary |
| Table Event Log unavailable | open event log |
| Related Report missing | open report |
| Target Project unavailable | load into Project |
| Engine route unavailable | corresponding route command |
| User lacks permission | restricted actions |

### 5.19 Evidence Safety Rules
Opening a Table must not create Project Operation Log evidence. Searching, filtering, selecting, or viewing Table Information must not create evidence entries. Routing to Inspection / Validation / Analysis must not create evidence by itself. Running Inspection / Validation / Analysis may create Table Event Log evidence through runtime contracts. Loading Table into Project may create Project-side activity according to Project Workspace rules. Archive / restore may create Table Repository governance/audit records.

### 5.20 Developer Hard Rules
1. `table_id` is required for Table-specific actions.
2. V1 supports single Table selection.
3. Table context must not modify Table data.
4. Table context must not modify Table schema.
5. Table context must not change Table ownership.
6. Open Table means read-only display.
7. Load Table means create/reference Project Dataset context.
8. Projects must reference a specific `table_id`.
9. Floating latest Table references are forbidden.
10. Re-import must create a new Table or immutable Table Version.
11. Missing external source file must not invalidate imported Table content.
12. Missing related objects disable navigation only.
13. Table Event Log must not be promoted into Recipe.
14. Transformation Engine must not be routable from Table context.
15. UI actions must map to canonical commands.
16. Routing alone must not create evidence.
17. Engine execution evidence belongs to runtime/log contracts.
18. No destructive Table delete exists in V1.

### 5.21 Acceptance Criteria
Implementation is complete when:
1. Table Repository can open with no selected Table.
2. Table Repository can open with a deep-linked selected Table.
3. Table references from Project Workspace resolve through Table Repository.
4. Open Table displays Table data read-only.
5. Load Table creates/references Project Dataset context without modifying the Table.
6. Create Project from Table creates Project/Dataset context without modifying the Table.
7. Source/provenance navigation does not change Table state or ownership.
8. Data Dictionary, Table Event Log and related Reports route through owning services.
9. Inspection / Validation / Analysis routes are enabled only for available Tables.
10. Transformation is not available from Table context.
11. Registered and unavailable Tables show metadata where available.
12. Search, filter and selection do not modify Table state.
13. Missing related objects disable navigation without corrupting the Table.
14. Re-import does not overwrite the existing Table.
15. No Table context action edits, transforms, refreshes, deletes or overwrites Table evidence.

---

## 6. Table Repository Integration Contract

### 6.1 Purpose
Define how Table Repository integrates with: Import Flow; Export Flow; Project Workspace; Read-only Table Data View; Data Dictionary Service; Table Event Log Service; Inspection / Validation / Analysis routing; Report Repository / Report Viewer; Search / Index Service.

This contract covers: Table registration; Table indexing; read-only Table opening; Project loading; Data Dictionary reference handling; Table Event Log linkage; Report reference handling; engine route handoff; archive / restore handoff; failure handling.

### 6.2 Core Rule
Import Flow and Export Flow create immutable Table content. Table Repository registers, stores, indexes and retrieves Imported Table objects. Project Workspace loads Tables as Project Datasets. Table Event Log records Table lifecycle evidence.

Table Repository must not: edit Table data; transform Tables; refresh Tables in place; execute engines directly; create Project Datasets itself; edit Table Event Log entries; store Report content.

### 6.3 Responsibility Split
| Component | Responsibility |
|---|---|
| Import Flow | Creates immutable Table content from external source and submits registration request |
| Export Flow | Creates immutable Table content from Project Dataset and submits registration request |
| Table Repository | Registers, stores, indexes and retrieves Table objects |
| Table Data Service | Resolves `content_ref` and opens Table data read-only |
| Project Workspace | Creates/references Project Dataset from Table |
| Data Dictionary Service | Owns dictionary content and annotations |
| Table Event Log Service | Creates and appends Table lifecycle evidence |
| Runtime Managers | Execute Inspection / Validation / Analysis when routed |
| Report Engine | Generates immutable Reports from runtime results |
| Report Repository | Stores Reports; Table stores references only |
| Search / Index Service | Indexes Table metadata for listing/search |

### 6.4 Table Registration Request
Import Flow or Export Flow submits:
```json
{
  "table_registration_request_id": "TRR-0001",
  "idempotency_key": "IMP-0001:sha256...",
  "creation_source_type": "import",

  "table_name": "customer_transactions",
  "table_object_schema_version": "1.0",
  "created_at": "2026-07-10T10:40:00Z",
  "created_by": "current_user",

  "source_provenance": {
    "source_type": "csv",
    "source_label": "customer_transactions.csv",
    "source_fingerprint": "sha256:..."
  },

  "creation_source": {
    "import_record_id": "IMP-0001",
    "export_record_id": null,
    "source_project_id": null,
    "source_dataset_id": null
  },

  "table_data_ref": {
    "content_ref": "table-data-ref",
    "content_format": "nikti_table_store_v1",
    "row_count": 125000,
    "column_count": 42,
    "data_fingerprint": "sha256:..."
  },

  "schema_ref": {
    "schema_id": "TSCH-0001",
    "schema_fingerprint": "sha256:..."
  },

  "data_dictionary_id": "DD-0001"
}
```

**Required fields:** `table_registration_request_id`, `idempotency_key`, `creation_source_type`, `table_name`, `table_object_schema_version`, `created_at`, `created_by`, `source_provenance.source_type`, `source_provenance.source_label`, `table_data_ref.content_ref`, `table_data_ref.content_format`, `table_data_ref.row_count`, `table_data_ref.column_count`, `table_data_ref.data_fingerprint`, `schema_ref.schema_id`, `schema_ref.schema_fingerprint`.

**Conditional fields:**
| Field | Required When |
|---|---|
| `creation_source.import_record_id` | `creation_source_type = import` |
| `creation_source.export_record_id` | `creation_source_type = project_dataset_export` |
| `creation_source.source_project_id` | Table created from Project Dataset export |
| `creation_source.source_dataset_id` | Table created from Project Dataset export |
| `data_dictionary_id` | Data Dictionary was created during registration |

Rules: Table Repository must reject incomplete registration requests, unsupported `creation_source_type` values, missing `content_ref`, and missing `data_fingerprint` or `schema_fingerprint`. Failed Import or Export must not create an available Table.

### 6.5 Idempotency Rule (Amendment 10)
The same `idempotency_key` must not create multiple Tables.
- If registration is retried with the same `idempotency_key`, the same `data_fingerprint` **and** the same `schema_fingerprint`, return the existing `table_id`.
- If the same `idempotency_key` is reused with a **different `data_fingerprint` or `schema_fingerprint`**, reject the request.
- Registration retry must not duplicate Tables.

(This replaces an earlier version of the rule that checked `data_fingerprint` alone — schema must match too.)

### 6.6 Registration Response
Successful registration returns:
```json
{
  "table_id": "TBL-0001",
  "table_state": "available",
  "registered_at": "2026-07-10T10:41:00Z",
  "table_event_log_id": "TEL-0001",
  "table_reference": {
    "table_id": "TBL-0001",
    "table_name": "customer_transactions",
    "table_state": "available",
    "source_type": "csv",
    "row_count": 125000,
    "column_count": 42
  }
}
```
Rules: `table_id` is immutable; Table data must not be overwritten; no partial Table may become available; re-import creates a new `table_id` or immutable Table Version.

### 6.7 Registration Sequence
Canonical sequence:
1. Import Flow or Export Flow creates immutable Table content.
2. Flow submits Table Registration Request.
3. Table Repository validates request.
4. Table Repository checks `idempotency_key`.
5. Table Repository creates Table record with `table_state = registered`.
6. Table Event Log Service creates `table_event_log_id`.
7. Table Repository validates `content_ref` and fingerprints.
8. Table Repository indexes Table metadata.
9. Table Repository marks `table_state = available`.
10. Table becomes visible in Table Repository views.

**Hard rule:** A Table must not become available until metadata, `content_ref`, fingerprints, `table_event_log_id` and repository index are valid.

If any required step fails: keep Table `unavailable` or `registered`; do not expose it as available; do not create a duplicate Table on retry.

### 6.8 Import Flow Integration
```json
{ "command": "table.import", "opened_from": "table_repository" }
```
Rules: Import Flow owns import execution; Table Repository receives only completed registration requests; successful import appears as a new immutable Table; failed import must not create an available Table; import retry must use idempotent registration.

### 6.9 Export Flow Integration
Exported Dataset registration uses:
```json
{
  "creation_source_type": "project_dataset_export",
  "export_record_id": "EXP-0001",
  "source_project_id": "PRJ-0001",
  "source_dataset_id": "DS-0007"
}
```
Rules: Export Flow owns Dataset export execution; Export Flow submits completed Table registration request; exported Table receives a new `table_id`; export must not modify the source Project Dataset; failed export must not create an available Table.

### 6.10 Read-Only Open Integration
```json
{ "command": "table.open_readonly", "table_id": "TBL-0001" }
```
Rules: Table Data Service resolves `content_ref` through Table Repository; Table Data View opens Table data read-only; opening a Table must not create Project Dataset context, write Project Operation Log entries, or modify Table state.

### 6.11 Project Workspace Integration
```json
{
  "command": "table.load_into_project",
  "table_id": "TBL-0001",
  "target_project_id": "PRJ-0001"
}
```
Rules: Project Workspace creates or references a Project Dataset; Project Dataset must reference the specific `table_id`; Table remains unchanged; no floating latest Table reference is allowed; transformation after loading operates only on the Project Dataset.

Table Repository returns only:
```json
{
  "table_id": "TBL-0001",
  "table_state": "available",
  "table_name": "customer_transactions",
  "schema_ref": {
    "schema_id": "TSCH-0001",
    "schema_fingerprint": "sha256:..."
  },
  "table_data_ref": {
    "content_ref": "table-data-ref",
    "data_fingerprint": "sha256:..."
  }
}
```

**Ownership must not transfer (Amendment 9):** Project loading must create a Project Dataset source reference to a specific `table_id`. Project Dataset may resolve Table content through Table Repository / Table Data Service. Project loading must not transfer ownership of the Table's `content_ref` to the Project, and must not copy Table data into Table Repository again. Any derived Project Dataset created later receives its own Project Dataset storage and lineage.

### 6.12 Data Dictionary Integration
```json
{ "table_id": "TBL-0001", "data_dictionary_id": "DD-0001" }
```
Rules: Data Dictionary Service owns dictionary content; Table Repository stores `data_dictionary_id` only; dictionary edits must not alter Table data or schema; if Data Dictionary is missing, disable dictionary navigation and keep Table available.

### 6.13 Table Event Log Integration
Each available Table must have one Table Event Log. Minimum creation payload:
```json
{
  "table_id": "TBL-0001",
  "event_type": "table_registered",
  "creation_source_type": "import",
  "source_record_id": "IMP-0001",
  "status": "completed"
}
```
Rules: Table Event Log Service owns log creation and append; Table Repository stores `table_event_log_id` only and must not edit log entries; Table Event Log is append-only and must not be promoted into Recipe; if Table Event Log creation fails, the Table must not become available.

### 6.14 Engine Routing Integration
**Allowed route commands:** `table.route_inspection`, `table.route_validation`, `table.route_analysis`.

Rules: Table Repository routes commands only; Runtime Manager owns execution; routing alone must not create evidence; execution may create Table Event Log evidence through runtime/log contracts; Inspection, Validation and Analysis must not modify Table data; Transformation Engine must not be routable from Table Repository; failed runs must not create partial Reports.

### 6.15 Report Repository Integration
Table stores lightweight Report References only:
```json
{
  "report_id": "RPT-0001",
  "report_type": "inspection_report",
  "report_title": "Inspection Report",
  "report_state": "available",
  "created_at": "2026-07-10T10:45:00Z"
}
```
Rules: Reports are stored in Report Repository; report content must not be stored in Table Repository; Report Repository remains source of truth for current `report_state`; before opening, resolve Report through Report Repository; removing a Report Reference must not delete the Report.

### 6.16 Search / Index Integration
**Minimum index fields:** `table_id`, `table_name`, `table_state`, `creation_source_type`, `source_type`, `source_label`, `created_at`, `created_by`, `registered_at`, `row_count`, `column_count`, `schema_fingerprint`, `data_fingerprint`, `has_data_dictionary`, `has_reports`, `version_family_id`.

Rules: Search reads Table Repository index only; V1 search is metadata/index search only and must not scan full Table data; search and filter must not modify Table state; archived Tables are hidden from default search unless explicitly included; registered and unavailable Tables must not break search results. Index fields such as `has_data_dictionary`/`has_reports` are derived and must not become authoritative object state (Amendment 16).

### 6.17 Archive / Restore Integration
Archive request:
```json
{ "table_id": "TBL-0001", "archive_reason": "Optional reason" }
```
Restore request:
```json
{ "table_id": "TBL-0001" }
```
Rules: Archive / restore changes administrative state only; must not modify Table data, `content_ref`, `schema_fingerprint` or `data_fingerprint`; restore requires loadable Table content; no destructive Table delete in V1.

### 6.18 Failure Handling
| Failure | Required Handling |
|---|---|
| Registration request invalid | Reject; no available Table |
| Unsupported creation source | Reject; no available Table |
| Duplicate idempotency key, same data and schema | Return existing `table_id` |
| Duplicate idempotency key, different data or schema | Reject |
| Content missing before registration | Reject |
| Fingerprint missing or invalid | Reject |
| Table Event Log creation fails | Do not mark Table available |
| Index write fails | Keep registered; do not mark available |
| Read-only open fails | Show load error; keep metadata |
| External source file missing | Do not mark Table unavailable if imported content exists |
| Table content becomes unreadable | Mark unavailable or show load error |
| Data Dictionary missing | Disable dictionary navigation only |
| Related Report missing | Disable report navigation only |
| Load into Project fails | Show Project load error; Table unchanged |
| Engine route unavailable | Disable corresponding route command |
| Archive / restore fails | Keep current state; show error |

### 6.19 Developer Hard Rules
1. Import Flow and Export Flow create immutable Table content.
2. Table Repository registers, stores, indexes and retrieves Tables.
3. Table Repository must enforce idempotent registration.
4. Table Repository must not edit Table data.
5. Table Repository must not transform Tables.
6. Table Repository must not refresh Tables in place.
7. Table Repository must not execute engines directly.
8. No partial Table may become available.
9. Every available Table must have `table_id`, `content_ref`, fingerprints, index entry and `table_event_log_id`.
10. Project Workspace loads Tables as Project Datasets.
11. Project Datasets must reference a specific `table_id`.
12. Floating latest Table references are forbidden.
13. Data Dictionary edits must not alter Table data or schema.
14. Table Event Log is append-only and not promotable into Recipe.
15. Reports are stored in Report Repository; Tables store Report References only.
16. Search is metadata/index search only in V1.
17. Missing external source file must not invalidate imported Table content.
18. Missing related objects disable navigation only.
19. Re-import creates a new Table or immutable Table Version.
20. No destructive Table delete exists in V1.

### 6.20 Acceptance Criteria
Implementation is complete when:
1. Import Flow can submit a complete Table Registration Request.
2. Export Flow can submit a complete Table Registration Request.
3. Table Repository validates registration requests.
4. Table Repository rejects incomplete or invalid requests.
5. Table Repository prevents duplicate Tables through `idempotency_key`.
6. Valid Tables become available only after content, fingerprint, index and Table Event Log validation.
7. Every available Table has exactly one Table Event Log reference.
8. Read-only Table open resolves through Table Repository.
9. Load into Project creates/references Project Dataset context without modifying the Table.
10. Data Dictionary and Report references are stored as references only.
11. Inspection / Validation / Analysis route through runtime managers and do not modify Table data.
12. Transformation Engine is not routable from Table Repository.
13. Failed imports/exports do not create available Tables.
14. Missing related objects do not corrupt or invalidate Tables.
15. Table Repository does not edit, transform, refresh, delete, execute or promote Table evidence.

---

## 7. Table Repository Governance / Audit

### 7.1 Purpose
Define governance and audit rules for Table Repository lifecycle actions. This contract covers: table registration audit; registration rejection audit; indexing failure audit; archive / restore audit; unavailable / available state audit; content / fingerprint integrity failure audit; descriptive metadata update audit, if policy requires; reference sync diagnostics.

It does not define Import Flow internals, Export Flow internals, Data Dictionary schema, Table Event Log schema, engine runtime logic, Report generation, Project Operation Log schema, or legal retention policy.

### 7.2 Core Rule
Table Repository Governance controls Imported Table lifecycle state without modifying Table evidence.

Governance must not modify: `table_id`; Table data; `content_ref`; `content_format`; `row_count`; `column_count`; `data_fingerprint`; `schema_id`; `schema_fingerprint`; `creation_source`; `source_provenance`; `created_at`; `created_by`; `registered_at`; `registered_by`.

### 7.3 Governed Fields
**Mutable through governance:** `table_state`; `archived_at`; `archived_by`; `archive_reason`; `unavailable_reason`.

**Mutable descriptive metadata, if policy allows:** `table_name` (as display name only); `description`; `tags`.

**Reference fields** may be updated without mutating Table evidence: `report_refs`; `data_dictionary_id`.

Rules: metadata edits must not alter Table data, schema, or fingerprints; reference changes must not delete referenced objects.

### 7.4 Allowed Table State Transitions
`registered → available`, `registered → unavailable`, `available → archived`, `archived → available`, `available → unavailable`, `unavailable → available`.

Rules:
- `registered → available` requires valid metadata, `content_ref`, fingerprints, index entry and `table_event_log_id`.
- `available → archived` requires archive governance.
- `archived → available` requires restore governance and loadable Table content.
- `available → unavailable` requires unavailable governance.
- `unavailable → available` requires successful availability / integrity check.
- Missing external source file must not by itself change `table_state`.
- Missing Data Dictionary, Report or Project reference must not by itself change `table_state`.

### 7.5 Governance Authority
| Area | Owner |
|---|---|
| Table content creation | Import Flow / Export Flow |
| Table registration | Table Repository |
| Table indexing | Table Repository / Index Service |
| Table lifecycle audit | Table Event Log Service |
| Table administrative state | Table Repository Governance |
| Data Dictionary edits | Data Dictionary Service |
| Table read-only display | Table Data Service |
| Project Dataset creation | Project Workspace |
| Engine execution | Runtime Managers |
| Report storage | Report Repository |

Rules: Table Repository must not directly edit Table Event Log entries; it must request append operations through Table Event Log Service (Amendment 18); Table Repository must not edit Project Operation Log; Table lifecycle audit belongs to the Table Event Log.

### 7.6 Governance Audit Event Object
Minimum event object:
```json
{
  "event_id": "TELE-0001",
  "event_type": "table_archived",
  "occurred_at": "2026-07-10T10:45:00Z",
  "actor_id": "current_user",
  "table_id": "TBL-0001",
  "previous_table_state": "available",
  "new_table_state": "archived",
  "status": "completed",
  "summary": "Table archived.",
  "reason": "Optional user-entered reason"
}
```
**Required fields:** `event_id`, `event_type`, `occurred_at`, `actor_id`, `status`, `summary`.

**Conditional fields:**
| Field | Required When |
|---|---|
| `table_id` | Table already exists or has been assigned |
| `table_registration_request_id` | Registration event |
| `idempotency_key` | Registration event |
| `previous_table_state` | State change |
| `new_table_state` | State change |
| `reason` | Archive / restore / unavailable reason supplied |
| `failure_code` | Failed governance action |
| `failure_message` | Failed governance action |

### 7.7 Allowed Governance Event Types
**Registration events:** `table_registered`, `table_registration_rejected`, `table_indexing_failed`.
**State-change events:** `table_archived`, `table_restored`, `table_marked_unavailable`, `table_marked_available`.
**Integrity events:** `table_integrity_check_failed`, `table_content_unavailable`.
**Reference sync events, if policy requires:** `table_report_reference_attached`, `table_report_reference_attach_failed`, `table_dictionary_reference_attached`, `table_dictionary_reference_attach_failed`.
**Descriptive metadata event, if policy requires:** `table_descriptive_metadata_updated`.

**Out of scope for this governance contract:** import execution details; export execution details; engine runtime results; Report content generation; routine table viewing; search / filter / selection; Project Dataset transformation operations.

### 7.8 Audit Sequencing Rule
State-changing governance actions (archive, restore, mark unavailable, mark available) must persist state change and audit coverage atomically where storage supports transactions.

**Required transactional behaviour:**
1. Validate action.
2. Prepare governance event.
3. Persist governance event and state change atomically.
4. Return updated `table_state`.

**If atomic persistence is not available:**
1. Validate action.
2. Write state-change attempt event.
3. Apply state change.
4. Write completion or failure event.

Hard rules: do not apply archive, restore, mark unavailable or mark available without durable audit coverage; a completed audit event must not claim success unless the state change succeeded.

### 7.9 Registration Governance
Rules: `table_registered` is written only after successful registration; `table_registration_rejected` must not create an available Table; `table_indexing_failed` keeps Table `registered` or `unavailable`, not `available`; no partial Table may become available.

**Minimum registration audit fields:** `table_id`, if assigned; `table_registration_request_id`; `idempotency_key`; `creation_source_type`; `source_type`; `row_count`; `column_count`; `schema_fingerprint`; `data_fingerprint`; `status`; `failure_code`, if failed.

**Registration hard rule:** an available Table must have a `table_event_log_id` before it is exposed as available.

### 7.10 Archive / Restore Governance
Archive request:
```json
{ "table_id": "TBL-0001", "archive_reason": "Optional reason" }
```
Restore request:
```json
{ "table_id": "TBL-0001" }
```
Rules: archive changes `table_state` from `available` to `archived`; restore changes `table_state` from `archived` to `available` only if content is loadable; archive / restore must preserve `table_id`, `content_ref`, `schema_fingerprint`, `data_fingerprint` and source provenance; no destructive Table delete in V1.

### 7.11 Unavailable / Available Governance
**A Table may be marked unavailable when:** `content_ref` cannot be loaded; `data_fingerprint` verification fails; `schema_fingerprint` verification fails; content store is unavailable; registered Table content object is missing; `content_format` is unsupported.

**A Table must not be marked unavailable only because:** external source file is missing; source Project reference is missing; source Dataset reference is missing; Data Dictionary is missing; related Report is missing; Project reference is unavailable.

Core rule: missing Table content affects Table availability; missing related objects affect navigation only.

### 7.12 Integrity Check Rules
**Integrity check verifies:** `content_ref` exists; `content_format` is supported; `data_fingerprint` matches registered Table data, if validation is enabled; `schema_fingerprint` matches registered schema, if validation is enabled; `row_count` and `column_count` match registered metadata, if validation is enabled.

**Failure handling:** do not rewrite fingerprints, overwrite Table content, or rewrite schema reference; mark Table unavailable if content cannot be trusted; append `table_integrity_check_failed` event; show load error to user.

### 7.13 Descriptive Metadata Governance
**Allowed descriptive metadata changes, if policy permits:** display name; description; tags.

Rules (Amendment 19): descriptive metadata changes are not Table data mutations; they must not alter Table data, schema, fingerprints, or source provenance; they may append `table_descriptive_metadata_updated` if policy requires.

Data Dictionary annotations are governed by Data Dictionary Service, not this contract (Amendment 8).

### 7.14 Reference Governance
Table may store references to: Data Dictionary; Reports; version family / parent Table; source Project / Dataset, if exported from Dataset.

Rules: references must not embed referenced object content; removing a Report Reference must not delete the Report; missing Data Dictionary, Report, or source Project/Dataset must not make Table unavailable; reference attachment failure must be retryable and must not create duplicate Tables.

Table Event Log is not an optional reference after availability: every available Table must have exactly one `table_event_log_id`. If Table Event Log is unavailable, show diagnostic; do not edit or recreate evidence silently (Amendment 7).

### 7.15 Project Loading Boundary
Loading a Table into a Project is not a Table mutation.

Rules: Project Workspace owns Project Dataset creation; Project loading must not change Table data or `table_state`; Project loading must reference a specific `table_id`; no floating latest reference is allowed; Project-side activity belongs to Project Workspace / Project Operation Log rules.

### 7.16 Engine Routing Boundary
Routing to Inspection, Validation or Analysis is not execution.

Rules: routing alone must not create Table evidence; runtime execution may create Table Event Log entries through runtime/log contracts; Inspection / Validation / Analysis must not modify Table data; Transformation Engine must not be routable from Table Repository; failed runs must not create partial Reports.

### 7.17 Audit Storage Exclusions
**Table Event Log / governance audit must not store:** full Table data; row values; column value samples; credentials; connection strings; raw secrets; local absolute file paths, unless explicit policy allows; Project Dataset working state; Transformation operations; Recipe definitions; Report content; engine working memory.

**Allowed:** `table_id`; event type; timestamps; actor ID; previous / new `table_state`; reason; failure code; failure message; source record reference; row count; column count; `schema_fingerprint`; `data_fingerprint`; summary.

### 7.18 Failure Handling
| Failure | Required Handling |
|---|---|
| Registration rejected | Append rejection event if possible; no available Table |
| Indexing fails | Keep Table `registered` or mark `unavailable`; append failure event |
| Table Event Log creation fails | Do not mark Table available |
| Archive audit/state transaction fails | Do not archive; keep previous state |
| Restore audit/state transaction fails | Do not restore; keep archived state |
| Integrity check fails | Mark unavailable if required; append integrity event |
| Reference attachment fails | Keep Table; append/queue sync diagnostic if policy requires; allow retry |
| Data Dictionary missing | Disable dictionary navigation only |
| Related Report missing | Disable report navigation only |
| External source file missing | Keep Table available if imported content is loadable |
| Project load fails | Project Workspace handles failure; Table unchanged |
| Engine run fails | Runtime handles failure; Table unchanged |
| Search / filter fails | Show error; do not modify Table state |

### 7.19 Developer Hard Rules
1. Table Repository Governance controls administrative lifecycle only.
2. Governance must not modify Table data.
3. Governance must not modify Table schema.
4. Governance must not rewrite `content_ref`, fingerprints or source provenance.
5. Tables remain immutable evidence objects.
6. Archive / restore are administrative state changes only.
7. No destructive Table delete exists in V1.
8. Missing Table content may make Table unavailable.
9. Missing external source file must not make Table unavailable if imported content is loadable.
10. Missing related objects disable navigation only.
11. Table lifecycle audit belongs to Table Event Log Service.
12. Table Repository must not directly edit Table Event Log entries.
13. Table Repository must not edit Project Operation Log.
14. State-changing governance actions require durable audit coverage.
15. A completed governance event must not claim success unless the state change succeeded.
16. Routine search, filter, selection, information view and read-only open do not create governance events.
17. Routing alone must not create evidence.
18. Runtime execution evidence belongs to runtime/log contracts.
19. Project loading does not mutate Table evidence.
20. Audit records must not store Table data, source rows, credentials or secrets.
21. Every available Table must have exactly one Table Event Log reference.
22. No floating latest Table reference is allowed.

### 7.20 Acceptance Criteria
Implementation is complete when:
1. Table registration success/failure can be audited.
2. Archive and restore create durable lifecycle audit events.
3. Archive / restore do not change Table data, schema, `content_ref` or fingerprints.
4. Unavailable / available state changes are audited.
5. State changes do not proceed without durable audit coverage.
6. Completed governance events do not falsely report failed state changes as successful.
7. Missing Table content can mark Table unavailable.
8. Missing external source file does not invalidate imported Table content.
9. Missing related objects disable navigation only.
10. Integrity failure preserves original fingerprints and records audit.
11. Reference attachment failure does not delete, duplicate or corrupt Tables.
12. Descriptive metadata edits do not change Table evidence.
13. Routine viewing, searching and filtering do not create governance events.
14. Project loading does not mutate Table evidence.
15. Table Repository does not edit Table Event Log entries directly.
16. No destructive Table delete exists in V1.

---

## 8. Final Table Repository Freeze Rules v1.0

These 90 rules are the consolidated, binding freeze for the Table Repository subsystem, reflecting all 21 amendments applied above.

1. Table Repository is the authoritative storage and index location for Table Repository Tables.
2. Import Flow creates immutable Table content from external sources.
3. Export Flow may create immutable Table content from Project Datasets.
4. Table Repository registers, stores, indexes and retrieves Table objects.
5. Table Repository Workspace lists, opens, inspects and routes Table actions.
6. Table Repository Workspace must not edit Table data.
7. Table Repository Workspace must not transform Tables.
8. Table Repository Workspace must not refresh Tables in place.
9. Table Repository Workspace must not execute engines directly.
10. Imported Table / Repository Table data is immutable after registration.
11. Table schema is immutable after registration.
12. `table_id` is the canonical Table identity in V1.
13. `table_id` must never change.
14. `table_name` is display metadata, not identity.
15. Each immutable Table version has its own `table_id`.
16. `version_family_id` groups related Table versions.
17. Projects must reference a specific `table_id`.
18. Projects must not reference `version_family_id` as latest.
19. Floating latest Table references are forbidden.
20. Project Workspace owns Project Datasets.
21. Project Datasets may reference Tables but must not own Tables.
22. Loading a Table into a Project creates or references a Project Dataset context.
23. Loading a Table must not modify the Table.
24. Transformations operate only on Project Datasets.
25. Transformation Engine must not be routable from Table Repository.
26. Recipe Runtime must not be routable from Table Repository.
27. Table or Table Event Log must not be promoted into Recipe.
28. Re-import must create a new Table or immutable Table version.
29. Re-import must not refresh or overwrite the existing Table.
30. Existing Project references must remain unchanged after re-import.
31. Every available Table must have `content_ref`.
32. Every available Table must have `data_fingerprint`.
33. Every available Table must have `schema_fingerprint`.
34. Every available Table must have an index entry.
35. Every available Table must have exactly one `table_event_log_id`.
36. If `table_event_log_id` is missing, the Table must not be marked available.
37. If Table Event Log service is temporarily unavailable, show diagnostic and do not recreate evidence silently.
38. Table Event Log is append-only.
39. Table Event Log must not store full Table data.
40. Table Repository must not directly edit Table Event Log entries.
41. Table lifecycle audit belongs to Table Event Log Service.
42. State-changing governance actions require durable audit coverage.
43. Completed governance events must not claim success unless the state change succeeded.
44. Data Dictionary belongs to the Imported Table.
45. Data Dictionary Service owns dictionary editing.
46. Dictionary edits must not modify Table data or schema.
47. Table Repository stores `data_dictionary_id` only.
48. Missing Data Dictionary must not make Table unavailable.
49. Reports are stored in Report Repository.
50. Table Repository stores Report References only.
51. Report content must not be stored in Table Repository.
52. Report Repository remains source of truth for current `report_state`.
53. Missing Report must not make Table unavailable.
54. Missing external source file must not invalidate imported Table content.
55. Missing related objects disable navigation only.
56. Missing Table content may make Table unavailable.
57. Valid `table_state` values are `registered`, `available`, `archived` and `unavailable`.
58. `table_state` is administrative state, not import/export status.
59. `registered` Tables cannot open, load, route to engines, archive or export.
60. `available` Tables may open read-only and load into Projects.
61. `archived` Tables are hidden from default views.
62. `archived` Tables cannot load into Projects or route to engines.
63. `archived` Tables may open read-only only if product policy allows.
64. `unavailable` Tables may show metadata but cannot open data or load into Projects.
65. Open Table means read-only display.
66. Load Table means create/reference Project Dataset context.
67. Route Inspection / Validation / Analysis means open or submit controlled engine flow.
68. Routing alone must not create evidence.
69. Runtime execution may create Table Event Log evidence through runtime/log contracts.
70. Failed engine runs must not create partial Reports.
71. Reports must be generated only by Report Engine.
72. Failed imports or exports must not create available Tables.
73. No partial Table may become available.
74. Table Repository must enforce idempotent registration.
75. Same `idempotency_key` with same `data_fingerprint` and `schema_fingerprint` returns existing `table_id`.
76. Same `idempotency_key` with different `data_fingerprint` or `schema_fingerprint` must be rejected.
77. V1 search is metadata/index search only.
78. Search must not scan full Table data in V1.
79. Search/filter/selection/read-only open must not create governance events.
80. Descriptive metadata updates may change display name, description and tags only.
81. Descriptive metadata updates must not change fingerprints, source provenance, `schema_ref` or `table_data_ref`.
82. Table Object must remain metadata + references only.
83. Table Object must not embed full Table data.
84. Table Object must not embed Project Dataset state.
85. Table Object must not embed Report content.
86. Table Object must not embed Recipe definitions.
87. Table Object must not embed engine runtime state.
88. No destructive Table delete exists in V1.
89. Toolbar, row actions, context menus, inspector actions and shortcuts must map to canonical table commands.
90. UI components must not contain business logic; they must invoke canonical commands/services.

### Freeze Statement
The Table Repository is the authoritative, evidence-first home for immutable Imported Tables. Tables are created only by Import Flow or Export Flow, registered idempotently, and never edited, transformed, or refreshed in place; any change in source data produces a new Table or a new immutable Table version, never an in-place overwrite. `table_id` is the sole, permanent identity — `table_name` is display metadata, and no component may resolve a floating "latest" reference. The Table Repository Workspace, its panels/views, and its context and integration contracts only list, inspect, and *route* actions to Inspection, Validation, Analysis, Data Dictionary, Table Event Log, and Report Repository/Viewer — routing itself creates no evidence, only runtime execution does, and Transformation and Recipe execution are never reachable from Table Repository. Projects reference Tables through Project Datasets without ever owning or mutating the source Table. Every available Table carries an immutable `content_ref`, `data_fingerprint`, `schema_fingerprint`, and exactly one Table Event Log reference; governance changes only administrative state (state, archive/restore, descriptive metadata) under durable, honestly-sequenced audit coverage, and no destructive delete exists in V1. This document, with all 21 amendments merged and the 90-rule freeze above, is safe for developer implementation.
