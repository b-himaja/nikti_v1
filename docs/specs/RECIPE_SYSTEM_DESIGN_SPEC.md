# Recipe System Design Specification v1.0

Frozen developer specification for the Recipe subsystem: the Recipe System Master Contract, the Recipe Object Model, Recipe Promotion from the Project Operation Log, Recipe Duplicate Rules, the Recipe Manager UI, the Recipe Validation and Execution Boundary, Reusable Recipe Import/Export, the Knowledge Repository Recipe Browser, Recipe Governance/Audit, the Recipe Runtime Contract / Run Transformation Handoff, and the Apply Recipe UI.

This document reflects the final audit amendments — all 12 amendments in the consolidated Amendment Sheet, including the 25-rule Final V1 Freeze — and is the authoritative text. Where wording below differs from any older draft, this document wins. In particular, an earlier draft of the Promotion chapter described manual, arbitrary selection of individual Project Operation Log entries (`selected_log_entry_ids`) for promotion; that design is **superseded and discarded**. The only authoritative Promotion design is the corrected one in Chapter 3, in which promotion is always derived from the transformation lineage of one selected output Dataset, never from a manually assembled list of disconnected log entries.

**Authoritative chapter order.** If any earlier duplicate or draft chapter conflicts with a later corrected chapter reproduced here, the later corrected chapter governs. The authoritative Recipe System chapters are: (1) Recipe System Master Contract, (2) Recipe Object Model, (3) Recipe Promotion from Project Operation Log, (4) Recipe Duplicate Rules, (5) Recipe Manager UI, (6) Recipe Validation and Execution Boundary, (7) Reusable Recipe Import/Export, (8) Knowledge Repository Recipe Browser, (9) Recipe Governance/Audit, (10) Recipe Runtime Contract/Run Transformation Handoff, (11) Apply Recipe UI, closing with (12) the Final V1 Freeze.

---

## 1. Recipe System Master Contract

### 1.1 Purpose
This contract freezes the core Recipe model before the object, promotion, duplicate, UI and execution specs are written. It defines:
- Project Operation Log
- Project Recipe Snapshot
- Reusable Recipe
- Table Event Log

It does not define UI, fields, validation details or workflow screens — those belong to later chapters.

### 1.2 Core Flow
```
Table Event Log
    → audit only
    → not promotable

Project Operation Log
    → transformation entries
    → promote
    → Project Recipe Snapshot
    → duplicate
    → Reusable Recipe
```

### 1.3 Object Classes

| Object | Owner | Mutable? | Role |
|---|---|---|---|
| Table Event Log | Table | No | Table lifecycle audit |
| Project Operation Log | Project | No | Project execution and transformation audit |
| Project Recipe Snapshot | Project | No | Repeatability and regulatory proof |
| Reusable Recipe | Knowledge Repository | Yes, as draft/versioned object | Reusable transformation knowledge |

### 1.4 Table Event Log Rule
Table Event Logs are never promotable into Recipes. They record Table lifecycle events such as import, inspection, validation, analysis and export-related provenance. They are audit evidence only.

### 1.5 Project Operation Log Rule
The Project Operation Log is the only source from which Recipes may originate. It records project work, including transformation activity. It must remain:
- append-only
- immutable
- project-owned
- not editable

It may contain: successful transformation entries; failed transformation entries; cancelled transformation entries; non-transformation project events. The Project Operation Log records all transformation attempts — completed, failed and cancelled. Only successful deterministic entries are promotable, and "Project Transformation Log" is not a separate evidence object; it is the transformation-entry subset of the Project Operation Log.

### 1.6 Project Recipe Snapshot Rule
A Project Recipe Snapshot is created by promoting the successful deterministic transformation lineage that produced a selected output Dataset. The system derives the eligible transformation sequence from the Project Operation Log — the user must not manually assemble arbitrary log entries into a Recipe Snapshot in V1.

A Project Recipe Snapshot is:
- owned by the Project
- immutable
- not editable
- not directly reusable outside the owning Project
- traceable to source Project Operation Log entries

It exists to prove what transformation sequence produced this Project output. A Project can have multiple Project Recipe Snapshots over time; each promotion creates one immutable snapshot. Each snapshot must preserve: operation order; operation type; parameters; source/output lineage; deterministic replay intent; source log entry references. It must not copy the entire audit log.

The Project Recipe Snapshot must be clearly separated from the Reusable Recipe: the snapshot is project-owned proof, and the Reusable Recipe (created only via Duplicate) is the Knowledge Repository object.

### 1.7 Reusable Recipe Rule
A Reusable Recipe is created only by duplicating a Project Recipe Snapshot. It is:
- owned by the Knowledge Repository
- editable as draft
- versioned
- renamable
- reusable across Projects

A Reusable Recipe is the Knowledge Object. The Project Recipe Snapshot is not the editable Knowledge Object.

### 1.8 Duplicate Rule
Duplicate is the only bridge from Project Recipe Snapshot to Reusable Recipe. Duplicate must create a new independent Recipe object. The duplicate must:
- receive a new `recipe_id`
- set owner = Knowledge Repository
- start as draft
- copy transformation steps
- retain reference to source Project Recipe Snapshot
- allow rename
- allow editing

Editing the duplicate must never change: the Project Operation Log; the Project Recipe Snapshot; original Project provenance.

### 1.9 Promotion Rule
Allowed: Project Operation Log transformation entries → Project Recipe Snapshot.

Not allowed: Table Event Log → Recipe; Import Log → Recipe; Inspection Log → Recipe; Validation Log → Recipe; Analysis Log → Recipe; Report → Recipe; Table → Recipe; Dataset directly → Recipe.

### 1.10 Recipe Step Rule
Each Recipe Step must represent one canonical deterministic Transformation Object. A Recipe Step is not: a raw log entry; a script fragment; a report; a validation rule; an analysis procedure; a manual note.

### 1.11 Execution Boundary
Recipe execution does not happen in the Recipe Manager or Knowledge Repository. Execution belongs to Run Transformation, the Transformation Engine, and Recipe Runtime. Execution creates new evidence in the Project Operation Log.

### 1.12 V1 Exclusions
Do not include in V1: blank Recipe creation without project provenance; promotion from Table Event Log; direct editing of Project Recipe Snapshot; direct reuse of Project Recipe Snapshot outside its Project; execution from Knowledge Repository; free-form scripting; separate single-dataset vs. multi-dataset Recipe classes.

### 1.13 Final Hard Rules
1. Table Event Logs are audit only.
2. Project Operation Logs are immutable audit evidence.
3. Only Project Operation Log transformation entries are promotable.
4. Promotion creates a Project Recipe Snapshot.
5. Project Recipe Snapshot is immutable and Project-owned.
6. Project Recipe Snapshot is not editable.
7. Project Recipe Snapshot is not directly reusable elsewhere.
8. Duplicate creates a separate Reusable Recipe.
9. Reusable Recipe is owned by the Knowledge Repository.
10. Reusable Recipe drafts are editable.
11. Released Reusable Recipe versions are immutable.
12. Recipe execution occurs only through Run Transformation / Transformation Engine.
13. Every Recipe execution creates new Project Operation Log evidence.

### 1.14 Freeze Statement
This is the Recipe System Master Contract v1.0. It freezes the object roles, the promotion/duplicate flow, the execution boundary, and the hard rules governing every later Recipe System chapter.

---

## 2. Recipe Object Model

### 2.1 Objects Covered
- Project Recipe Snapshot
- Reusable Recipe
- Recipe Version
- Recipe Step
- Recipe states
- Ownership rules
- Immutability rules

### 2.2 Object Summary

| Object | Owner | Mutable? | Purpose |
|---|---|---|---|
| Project Recipe Snapshot | Project | No | Immutable proof of transformation sequence |
| Reusable Recipe | Knowledge Repository | Yes, through draft versions | Editable reusable transformation knowledge |
| Recipe Version | Reusable Recipe | Draft editable; released immutable | Exact executable definition |
| Recipe Step | Parent Snapshot or Version | Depends on parent | One ordered transformation operation |

### 2.3 Project Recipe Snapshot
A Project Recipe Snapshot is created from successful deterministic transformation entries in the Project Operation Log, derived from the lineage of one selected output Dataset. It is not a reusable Knowledge Repository Recipe.

**Object Contract** (V1 uses a single `output_dataset_id`, not a list — see §2.4):
```json
{
  "project_recipe_snapshot_id": "PRS-0001",
  "object_type": "project_recipe_snapshot",
  "owner_type": "project",
  "project_id": "PRJ-0001",
  "snapshot_name": "Customer Cleanup Snapshot",
  "snapshot_state": "active",
  "source_project_operation_log_id": "POL-0001",
  "source_log_entry_ids": ["POLE-0010", "POLE-0011", "POLE-0012"],
  "source_log_fingerprint": "sha256:...",
  "source_dataset_ids": ["DS-0001"],
  "output_dataset_id": "DS-0002",
  "recipe_schema_version": "1.0.0",
  "transformation_catalogue_version": "1.0.0",
  "steps": [],
  "snapshot_hash": "sha256:...",
  "created_at": "2026-07-10T10:00:00Z",
  "created_by": "current_user"
}
```

**Required Fields**

| Field | Required | Notes |
|---|---|---|
| `project_recipe_snapshot_id` | Yes | Stable snapshot ID |
| `object_type` | Yes | `project_recipe_snapshot` |
| `project_id` | Yes | Owning Project |
| `snapshot_name` | Yes | Display name |
| `snapshot_state` | Yes | `active` / `archived` |
| `source_project_operation_log_id` | Yes | Source log |
| `source_log_entry_ids` | Yes | Promoted log entries |
| `source_log_fingerprint` | Yes | Source log integrity reference |
| `output_dataset_id` | Yes | The one output Dataset this snapshot's lineage produced (Amendment 4) |
| `steps` | Yes | Immutable snapshot steps |
| `snapshot_hash` | Yes | Snapshot definition fingerprint |
| `created_at` | Yes | Timestamp |
| `created_by` | Yes | Actor |

**Rules**
- Project Recipe Snapshot is immutable.
- Project Recipe Snapshot is Project-owned.
- Project Recipe Snapshot is not editable.
- Project Recipe Snapshot is not versioned.
- Project Recipe Snapshot is not directly reusable outside its Project.
- A Project may have multiple Project Recipe Snapshots.
- Each promotion creates a new Project Recipe Snapshot.
- A V1 Project Recipe Snapshot represents the transformation lineage that produced exactly **one** output Dataset (Amendment 4); future multi-output or multi-target Recipes are not implied in V1.

### 2.4 Project Snapshot Step
A snapshot step is the immutable project-specific form of a Recipe Step. It may include resolved Dataset lineage from the original Project.
```json
{
  "snapshot_step_id": "PRSSTEP-0001",
  "display_order": 10,
  "operation_type": "rename_column",
  "operation_catalogue_id": "TR-001",
  "source_log_entry_id": "POLE-0010",
  "resolved_input_dataset_ids": ["DS-0001"],
  "resolved_output_dataset_id": "DS-0002",
  "target_columns": ["cust_name"],
  "parameters": {
    "old_name": "cust_name",
    "new_name": "customer_name"
  },
  "expression": null,
  "dependency_refs": [],
  "enabled": true,
  "step_hash": "sha256:..."
}
```
Rules: snapshot steps are fixed after creation; snapshot steps preserve the transformation meaning of the Project Operation Log; snapshot steps may reference actual Project Dataset IDs; snapshot steps must not be edited, reordered, disabled or deleted.

### 2.5 Reusable Recipe
A Reusable Recipe is created by duplicating a Project Recipe Snapshot. It is the editable Knowledge Repository object.

**Object Contract**
```json
{
  "recipe_id": "RCP-0001",
  "object_type": "reusable_recipe",
  "owner_type": "knowledge_repository",
  "repository_id": "KREP-001",
  "recipe_name": "Customer Cleanup Recipe",
  "recipe_state": "draft",
  "current_released_version_id": null,
  "working_draft_version_id": "RCPV-0001-001",
  "source_project_recipe_snapshot_id": "PRS-0001",
  "source_project_id": "PRJ-0001",
  "created_at": "2026-07-10T11:00:00Z",
  "created_by": "current_user",
  "last_modified_at": "2026-07-10T11:30:00Z",
  "last_modified_by": "current_user",
  "description": "Reusable customer cleanup transformations.",
  "tags": ["customer", "cleanup"]
}
```

**Required Fields**

| Field | Required | Notes |
|---|---|---|
| `recipe_id` | Yes | Stable Recipe ID |
| `object_type` | Yes | `reusable_recipe` |
| `repository_id` | Yes | Knowledge Repository |
| `recipe_name` | Yes | Display name |
| `recipe_state` | Yes | `draft` / `active` / `archived` |
| `current_released_version_id` | Conditional | Required when active |
| `working_draft_version_id` | Conditional | Required when draft exists |
| `source_project_recipe_snapshot_id` | Yes | Source proof object |
| `source_project_id` | Yes | Origin Project reference |
| `created_at` / `created_by` | Yes | Timestamp / actor |
| `last_modified_at` / `last_modified_by` | Yes | Timestamp / actor |

**Rules**
- Reusable Recipe is owned by Knowledge Repository.
- Reusable Recipe is editable only through draft versions.
- Reusable Recipe may be renamed.
- Reusable Recipe may be versioned.
- Reusable Recipe may be loaded into Projects.
- Reusable Recipe must never alter its source Project Recipe Snapshot.

### 2.6 Recipe Version
A Recipe Version belongs only to a Reusable Recipe. Project Recipe Snapshots do not have versions.

**Object Contract**
```json
{
  "recipe_version_id": "RCPV-0001-001",
  "recipe_id": "RCP-0001",
  "version_number": "0.1.0",
  "version_state": "draft",
  "created_at": "2026-07-10T11:30:00Z",
  "created_by": "current_user",
  "change_summary": "Initial duplicate from Project Recipe Snapshot.",
  "based_on_version_id": null,
  "recipe_schema_version": "1.0.0",
  "transformation_catalogue_version": "1.0.0",
  "transformation_engine_min_version": "1.0.0",
  "dataset_binding_contract": {},
  "steps": [],
  "definition_status": "valid",
  "definition_diagnostics": [],
  "recipe_hash": "sha256:..."
}
```

**Version Numbering Convention (Amendment 5).** To resolve the conflict between an object-model example showing an initial draft as `1.0.0` and the Duplicate chapter's `0.1.0`, V1 uses one convention everywhere:
- The initial duplicate draft version is `version_number = "0.1.0"`.
- The first released (active) version is `version_number = "1.0.0"`.
- Subsequent draft versions may use the next draft sequence based on the current active version.

**Version States**

| State | Meaning |
|---|---|
| `draft` | Editable, not released |
| `active` | Released, executable version |
| `superseded` | Replaced by newer active version |
| `archived` | Preserved but hidden from normal use |

**Rules**
- Only draft versions are editable.
- Released active versions are immutable.
- Editing an active version creates a new draft version.
- Reusable Recipe execution must reference exact `recipe_version_id`.
- Never execute "latest" implicitly.
- Executable version condition: `recipe_version.version_state = "active"`. Draft, superseded and archived versions must not execute.

### 2.7 Reusable Recipe Step
A reusable step is the portable form of a transformation step. It must not hard-code the original Project Dataset IDs.
```json
{
  "recipe_step_id": "RSTEP-0001",
  "display_order": 10,
  "operation_type": "rename_column",
  "operation_catalogue_id": "TR-001",
  "enabled": true,
  "input_bindings": ["primary_dataset"],
  "output_binding": "working_dataset",
  "target_columns": ["cust_name"],
  "parameters": {
    "old_name": "cust_name",
    "new_name": "customer_name"
  },
  "expression": null,
  "dependency_refs": [],
  "editor_binding": "rename_column_dialog",
  "validation_status": "valid"
}
```

**Required Fields**

| Field | Required | Notes |
|---|---|---|
| `recipe_step_id` | Yes | Unique inside Recipe Version |
| `display_order` | Yes | Execution order |
| `operation_type` | Yes | Canonical transformation operation |
| `operation_catalogue_id` | Yes | Transformation catalogue reference |
| `enabled` | Yes | Boolean |
| `input_bindings` | Yes | Dataset binding placeholders |
| `output_binding` | Conditional | Required when operation creates output |
| `target_columns` | Conditional | Required for column operations |
| `parameters` | Yes | Operation parameters |
| `expression` | Conditional | Required for expression operations |
| `dependency_refs` | Optional | Prior step dependencies |
| `editor_binding` | Yes | Transformation dialog binding |
| `validation_status` | Yes | `valid` / `warning` / `invalid` |

**Rules**
- A reusable Recipe Step maps to one canonical Transformation Object.
- A reusable Recipe Step uses dataset bindings, not fixed source Project Dataset IDs.
- Editing a step opens the corresponding Transformation dialog.
- No scripting interface in V1.
- A Recipe Step cannot exist outside its parent Snapshot or Recipe Version.

### 2.8 State Model
**Project Recipe Snapshot States:** `active`, `archived`. No draft, no superseded, no released state.

**Reusable Recipe States**

| State | Meaning |
|---|---|
| `draft` | Has editable draft version |
| `active` | Has released version |
| `archived` | Hidden from normal use, preserved |

**Recipe Version States:** `draft`, `active`, `superseded`, `archived`.

### 2.9 Ownership Rules
- Project Recipe Snapshot owner = Project.
- Reusable Recipe owner = Knowledge Repository.
- Recipe Version owner = parent Reusable Recipe.
- Snapshot Step owner = parent Project Recipe Snapshot.
- Reusable Recipe Step owner = parent Recipe Version.

Hard rules: ownership does not change through Open, Load, Export, Archive or Execution. Duplicate creates a new Reusable Recipe with a new owner. Project Recipe Snapshot remains owned by the original Project. Reusable Recipe remains owned by the Knowledge Repository.

Project Recipe Snapshot archive/restore, if implemented in V1, belongs to the Project Recipes list or Project administration context — it must not be exposed as an edit action inside the read-only Snapshot View (Amendment 8). Archiving a Project Recipe Snapshot changes visibility/state only; it must not modify Snapshot Steps, source log references, parameters or `snapshot_hash`.

### 2.10 Immutability Rules
**Immutable:** Project Operation Log; Project Recipe Snapshot; Snapshot Steps; released Recipe Version; Recipe Steps inside a released Recipe Version.

**Mutable:** Reusable Recipe metadata while draft/editable; draft Recipe Version; Recipe Steps inside a draft Recipe Version.

**Never Mutable After Creation:** `project_recipe_snapshot_id`, `source_project_operation_log_id`, `source_log_entry_ids`, `source_project_recipe_snapshot_id`, `recipe_id`, `recipe_version_id`, `snapshot_hash`, released `recipe_hash`.

### 2.11 Relationship Rules
- Project Operation Log promotes to Project Recipe Snapshot.
- Project Recipe Snapshot duplicates to Reusable Recipe.
- Reusable Recipe contains Recipe Versions.
- Recipe Version contains Reusable Recipe Steps.
- Project Recipe Snapshot contains Snapshot Steps.
- Reusable Recipe execution creates new Project Operation Log evidence.

### 2.12 Developer Hard Rules
1. Do not create Recipes from Table Event Logs.
2. Do not create Recipes directly from Tables or Datasets.
3. Do not edit Project Recipe Snapshots.
4. Do not version Project Recipe Snapshots.
5. Do not reuse Project Recipe Snapshots outside their Project.
6. Duplicate Project Recipe Snapshot to create Reusable Recipe.
7. Assign new `recipe_id` during duplicate.
8. Store Reusable Recipe in Knowledge Repository.
9. Allow editing only on draft Recipe Versions.
10. Make released Recipe Versions immutable.
11. Use dataset bindings in Reusable Recipe Steps.
12. Use resolved Dataset IDs only in Project Recipe Snapshot Steps.
13. Every Recipe Step must map to a canonical Transformation Object.
14. Recipe objects must contain transformation logic, not data.
15. Reusable Recipe execution must reference exact `recipe_version_id`.

### 2.13 Acceptance Criteria
Implementation is complete when: the system can create an immutable Project Recipe Snapshot from Project Operation Log transformation entries; the Project Recipe Snapshot stores source log references, snapshot hash and ordered snapshot steps; the Project Recipe Snapshot cannot be edited, reordered, disabled, renamed as a working recipe or versioned; the system can duplicate a Project Recipe Snapshot into a Reusable Recipe; duplicate receives a new `recipe_id` and owner = Knowledge Repository; Reusable Recipe starts as draft with a working draft version; draft Recipe Version can be edited; released Recipe Version is immutable; Reusable Recipe Steps use dataset bindings, not source Project Dataset IDs; Snapshot Steps preserve resolved source/output Dataset IDs from the original Project; every step has operation type, parameters, order and editor binding; no Recipe object stores Table data, Dataset data, reports or copied logs; Reusable Recipe execution uses exact `recipe_version_id`; the original Project Recipe Snapshot and Project Operation Log remain unchanged after duplicate/edit.

### 2.14 Freeze Statement
The Recipe Object Model defines the immutable Project Recipe Snapshot, the editable/versioned Reusable Recipe, and the two distinct Recipe Step forms — resolved snapshot steps and portable, binding-based reusable steps. Ownership and immutability never change through Open, Load, Export, Archive or Execution.

---

## 3. Recipe Promotion from Project Operation Log

This is the final, corrected Promotion design. An earlier draft of this chapter allowed manual selection of arbitrary log entries (`selected_log_entry_ids`) and is **superseded and discarded** in its entirety — it is not reproduced here, and no part of its manual-selection language should be treated as authoritative background.

### 3.1 Purpose
Define how a Project's successful transformation history becomes an immutable Project Recipe Snapshot. Promotion creates:
```
Project Operation Log transformation entries
        ↓
Project Recipe Snapshot
```
It does not create a Reusable Recipe. Reusable Recipe creation happens only through Duplicate.

### 3.2 Scope

**In Scope**
- Read Project Operation Log
- Identify successful transformation entries for a selected output Dataset
- Exclude failed, cancelled and non-transform entries
- Convert eligible entries into Snapshot Steps
- Create immutable Project Recipe Snapshot
- Link snapshot to source log entries
- Record promotion event

**Out of Scope**
- Promote Table Event Log
- Promote import log
- Promote validation / analysis / inspection logs
- Promote reports
- Manually edit promoted steps
- Manually reorder promoted steps
- Create Reusable Recipe directly
- Execute recipe

### 3.3 Source Rule
Promotion source is the **Project Operation Log**, not a separate Transformation Log object. The promotable portion is the transformation-entry subset of the Project Operation Log.

Hard rule: Table Event Logs are never promotable into Recipes.

### 3.4 Promotion Target
Promotion is performed for a selected **output Dataset**.

Required target:
- `project_id`
- `project_operation_log_id`
- `output_dataset_id`
- `snapshot_name`
- `requested_by`
- `requested_at`

**V1 rule (Amendment 1 / hard rule):** the system derives the effective successful transformation sequence from the Project Operation Log lineage of that output Dataset. The user must not manually select arbitrary disconnected log entries in V1. This preserves repeatability.

Promotion target = `output_dataset_id`. Promoted steps = completed deterministic transformation entries in that Dataset's lineage (Amendment 1 hard rule). Per Amendment 2, V1 uses `output_dataset_id` exclusively — there is no `project_output_state_id` or "Project output state" concept anywhere in this chapter.

### 3.5 Promotable Entries
A Project Operation Log entry is promotable only if:
- `entry_type = transformation`
- `status = completed`
- entry is part of the selected output Dataset's lineage
- operation is deterministic
- operation maps to a canonical Transformation Object
- parameters are complete
- source/output lineage is recorded
- operation is replayable

### 3.6 Non-Promotable Entries
Never promote: failed operations; cancelled operations; undo records; navigation events; view-only events; inspection events; validation events; analysis events; report generation events; export events; manual notes; non-deterministic operations; operations without complete parameters; operations without canonical Transformation Object mapping.

Failed and cancelled entries remain in the Project Operation Log as audit evidence, but they do not become Recipe Steps.

### 3.7 Promotion Request Object
```json
{
  "promotion_request_id": "PRPROM-0001",
  "project_id": "PRJ-0001",
  "project_operation_log_id": "POL-0001",
  "output_dataset_id": "DS-0007",
  "snapshot_name": "Customer Cleanup Snapshot",
  "requested_by": "current_user",
  "requested_at": "2026-07-10T10:00:00Z"
}
```
Required fields: `project_id`, `project_operation_log_id`, `output_dataset_id`, `snapshot_name`, `requested_by`, `requested_at`.

### 3.8 Promotion Validation
Before creating the snapshot, validate:
- Project exists
- Project Operation Log exists
- selected output Dataset exists
- transformation lineage can be resolved
- all promoted entries belong to the same Project
- all promoted entries are completed transformation entries
- all promoted entries are deterministic
- all promoted entries map to canonical Transformation Objects
- operation order is recoverable
- parameters are complete
- source/output lineage exists

If a required transformation entry in the output lineage is not promotable: block promotion, show diagnostic, do not create snapshot.

### 3.9 Ordering Rule
Snapshot step order must follow the effective transformation order recorded in the Project Operation Log. Snapshot step order = source transformation lineage order. V1 must not support manual reordering during promotion.

### 3.10 Snapshot Creation
Successful promotion creates one immutable Project Recipe Snapshot.
```json
{
  "project_recipe_snapshot_id": "PRS-0001",
  "object_type": "project_recipe_snapshot",
  "project_id": "PRJ-0001",
  "snapshot_name": "Customer Cleanup Snapshot",
  "snapshot_state": "active",
  "source_project_operation_log_id": "POL-0001",
  "source_log_entry_ids": ["POLE-0010", "POLE-0011", "POLE-0012"],
  "output_dataset_id": "DS-0007",
  "steps": [],
  "snapshot_hash": "sha256:...",
  "created_at": "2026-07-10T10:01:00Z",
  "created_by": "current_user"
}
```
Rules: each promotion creates a new snapshot; a Project may have multiple snapshots over time; the snapshot is immutable after creation; the snapshot remains owned by the Project.

### 3.11 Log Entry to Snapshot Step Mapping
Each eligible transformation log entry becomes one Snapshot Step.

| Project Operation Log Field | Snapshot Step Field |
|---|---|
| `log_entry_id` | `source_log_entry_id` |
| `operation_order` | `display_order` |
| `operation_type` | `operation_type` |
| `operation_catalogue_id` | `operation_catalogue_id` |
| `input_dataset_ids` | `resolved_input_dataset_ids` |
| `output_dataset_id` | `resolved_output_dataset_id` |
| `target_columns` | `target_columns` |
| `parameters` | `parameters` |
| `expression` | `expression` |
| `dependency_refs` | `dependency_refs` |

Snapshot Steps may contain resolved Project Dataset IDs because they are project-owned proof objects. Reusable Recipe Steps are different; they use dataset bindings and are created later through Duplicate.

### 3.12 Snapshot Hash
The snapshot must have a deterministic fingerprint. Minimum hash inputs: `project_id`; `source_project_operation_log_id`; ordered `source_log_entry_ids`; operation types; parameters; source/output lineage; step hashes; `recipe_schema_version`; `transformation_catalogue_version`.

Do not include: UI layout; screen state; diagnostic text; temporary runtime messages; user display names.

### 3.13 Promotion Result Object
```json
{
  "promotion_status": "completed",
  "project_recipe_snapshot_id": "PRS-0001",
  "project_id": "PRJ-0001",
  "source_project_operation_log_id": "POL-0001",
  "output_dataset_id": "DS-0007",
  "promoted_entry_count": 3,
  "snapshot_hash": "sha256:...",
  "diagnostics": [],
  "warnings": []
}
```
Allowed statuses: `completed`, `completed_with_warnings`, `failed`, `cancelled`.

### 3.14 Error Handling

| Error | Required Handling |
|---|---|
| Project unavailable | Abort |
| Project Operation Log unavailable | Abort |
| Output Dataset unavailable | Abort |
| Transformation lineage unresolved | Block promotion |
| Required entry failed/cancelled | Exclude if not in final lineage; block if lineage depends on it |
| Unsupported operation type | Block promotion |
| Missing parameters | Block promotion |
| Missing source/output lineage | Block promotion |
| Snapshot hash failure | Abort |
| Snapshot save failure | No partial snapshot |

Partial Project Recipe Snapshots are not allowed.

### 3.15 UI Minimum
Promotion dialog must show: Project name; selected output Dataset; derived transformation step count; blocked entries, if any; snapshot name; ordered operation list; diagnostics.

Allowed actions: Create Project Recipe Snapshot; Cancel.

Do not show: Edit steps; Reorder steps; Run recipe; Save to Knowledge Repository.

### 3.16 Developer Hard Rules
1. Promotion source is Project Operation Log only.
2. Table Event Log is never promotable.
3. Promotion uses the transformation lineage of a selected output Dataset.
4. Do not allow arbitrary disconnected log-entry promotion in V1.
5. Only completed deterministic transformation entries become Snapshot Steps.
6. Promotion creates Project Recipe Snapshot, not Reusable Recipe.
7. Project Recipe Snapshot is immutable.
8. Snapshot step order follows transformation lineage order.
9. Snapshot must link to source log entries.
10. Snapshot must not copy the full Project Operation Log.
11. Promotion must not modify the Project Operation Log.
12. Promotion must not modify Dataset or Table data.
13. Failed promotion must not create partial snapshot.
14. Reuse outside Project requires Duplicate.

### 3.17 Acceptance Criteria
Implementation is complete when: the user can promote a selected output Dataset into a Project Recipe Snapshot; the system derives the effective transformation sequence from the Project Operation Log; failed, cancelled and non-transformation entries are not promoted; unsupported or non-deterministic required transformations block promotion; the system converts eligible entries into ordered Snapshot Steps; the snapshot stores source log entry references; the snapshot stores a snapshot hash; the snapshot remains Project-owned and immutable; the snapshot cannot be edited, reordered or saved to Knowledge Repository directly; the Project Operation Log remains unchanged; no partial snapshot is created on failure; the snapshot can later be duplicated into a Reusable Recipe.

### 3.18 Freeze Statement
Promotion converts the successful, deterministic transformation lineage of one selected output Dataset — never a manually assembled list of log entries — into one new immutable Project Recipe Snapshot. The Project Operation Log is never modified by promotion, and only Duplicate may turn the snapshot into reusable knowledge.

---

## 4. Recipe Duplicate Rules

### 4.1 Purpose
Define how an immutable Project Recipe Snapshot becomes an editable Reusable Recipe.
```
Project Recipe Snapshot
        ↓ Duplicate
Reusable Recipe
```
Duplicate is the only approved bridge from project proof to reusable transformation knowledge.

### 4.2 Scope

**In Scope:** duplicate Project Recipe Snapshot; create Reusable Recipe; create initial draft Recipe Version; convert Snapshot Steps into Reusable Recipe Steps; create dataset binding contract; store source snapshot reference; store object in Knowledge Repository.

**Out of Scope:** edit Project Recipe Snapshot; modify Project Operation Log; execute Recipe; release Recipe automatically; generate Transformation Report; create Recipe directly from Table / Dataset / Table Event Log.

### 4.3 Source and Target

| Item | Decision |
|---|---|
| Source object | Project Recipe Snapshot |
| Source owner | Project |
| Target object | Reusable Recipe |
| Target owner | Knowledge Repository |
| Initial target state | draft |
| Initial target version | draft |
| Immediately executable? | No |

Hard rule: Duplicate must not modify the Project Recipe Snapshot or Project Operation Log.

### 4.4 Duplicate Request Object
```json
{
  "duplicate_request_id": "DUP-0001",
  "source_project_recipe_snapshot_id": "PRS-0001",
  "source_project_id": "PRJ-0001",
  "target_repository_id": "KREP-001",
  "new_recipe_name": "Customer Cleanup Recipe",
  "requested_by": "current_user",
  "requested_at": "2026-07-10T11:00:00Z"
}
```
Required fields: `source_project_recipe_snapshot_id`, `source_project_id`, `target_repository_id`, `new_recipe_name`, `requested_by`, `requested_at`.

### 4.5 Duplicate Validation
Block duplicate if: source snapshot does not exist; source snapshot is unreadable; source snapshot has no steps; target Knowledge Repository is unavailable; user lacks create permission; new recipe name is empty; new recipe name conflicts and is not resolved; snapshot steps cannot be converted; dataset bindings cannot be generated.

Name conflict handling: if `new_recipe_name` already exists, the user must rename or accept a system-generated suffix. Do not silently overwrite an existing Reusable Recipe.

### 4.6 Created Reusable Recipe
Duplicate creates a new Reusable Recipe.
```json
{
  "recipe_id": "RCP-0001",
  "object_type": "reusable_recipe",
  "owner_type": "knowledge_repository",
  "repository_id": "KREP-001",
  "recipe_name": "Customer Cleanup Recipe",
  "recipe_state": "draft",
  "current_released_version_id": null,
  "working_draft_version_id": "RCPV-0001-001",
  "source_project_recipe_snapshot_id": "PRS-0001",
  "source_project_id": "PRJ-0001",
  "created_at": "2026-07-10T11:01:00Z",
  "created_by": "current_user",
  "last_modified_at": "2026-07-10T11:01:00Z",
  "last_modified_by": "current_user"
}
```
Rules: always create a new `recipe_id`; owner must be Knowledge Repository; initial state must be draft; source Project Recipe Snapshot reference must be preserved; source Project reference must be preserved.

### 4.7 Created Draft Version
Duplicate creates one editable draft Recipe Version, using `version_number = "0.1.0"` per the numbering convention in §2.6:
```json
{
  "recipe_version_id": "RCPV-0001-001",
  "recipe_id": "RCP-0001",
  "version_number": "0.1.0",
  "version_state": "draft",
  "change_summary": "Initial duplicate from Project Recipe Snapshot.",
  "based_on_version_id": null,
  "recipe_schema_version": "1.0.0",
  "transformation_catalogue_version": "1.0.0",
  "dataset_binding_contract": {},
  "steps": [],
  "definition_status": "pending_validation",
  "definition_diagnostics": []
}
```
**Definition status rule (Amendment 6):** duplicate must never hard-code a `definition_status` such as `"valid_with_warnings"` as if the new draft had already been checked. The duplicated draft is created with `definition_status = "pending_validation"` and no diagnostics; the new draft Recipe Version must run Definition Validation (Chapter 6) before release. If `pending_validation` is not supported by a given implementation, the fallback is `definition_status = "invalid"` with a single non-suppressible diagnostic of type `requires_local_validation` (`blocking: true`). Duplicate may create a syntactically complete draft, but release readiness is determined only by Recipe Definition Validation — never by an assumption baked into the duplicate step.

Rule: duplicate does not create a released version. The user must validate and release separately.

### 4.8 Step Conversion
Each Snapshot Step becomes one Reusable Recipe Step.

| Snapshot Step | Reusable Recipe Step |
|---|---|
| `operation_type` | `operation_type` |
| `operation_catalogue_id` | `operation_catalogue_id` |
| `display_order` | `display_order` |
| `target_columns` | `target_columns` |
| `parameters` | `parameters` |
| `expression` | `expression` |
| `dependency_refs` | `dependency_refs` |
| `resolved_input_dataset_ids` | `input_bindings` |
| `resolved_output_dataset_id` | `output_binding` |

Reusable step example:
```json
{
  "recipe_step_id": "RSTEP-0001",
  "display_order": 10,
  "operation_type": "rename_column",
  "operation_catalogue_id": "TR-001",
  "enabled": true,
  "input_bindings": ["primary_dataset"],
  "output_binding": "working_dataset",
  "target_columns": ["cust_name"],
  "parameters": {
    "old_name": "cust_name",
    "new_name": "customer_name"
  },
  "expression": null,
  "dependency_refs": [],
  "editor_binding": "rename_column_dialog",
  "validation_status": "valid"
}
```
Hard rule: Reusable Recipe Steps must not use original Project Dataset IDs as execution inputs. They must use dataset binding placeholders — this conversion is what tightens the binding boundary so duplicate never accidentally carries project-specific Dataset IDs into the reusable Recipe.

### 4.9 Dataset Binding Contract
Duplicate must create binding placeholders from the source snapshot lineage.

Minimum contract:
```json
{
  "dataset_binding_contract": {
    "required_bindings": [
      {
        "binding_name": "primary_dataset",
        "binding_role": "main_input",
        "required": true,
        "expected_columns": ["cust_name", "customer_id"]
      }
    ]
  }
}
```
Rules: bindings replace resolved Project Dataset IDs; bindings are resolved later when the Recipe is loaded into a Project; expected columns may be stored; data values must not be stored; missing required bindings block execution later.

### 4.10 Atomic Creation Rule
Duplicate must be atomic. The system must create all of the following together: Reusable Recipe; initial draft Recipe Version; converted Reusable Recipe Steps; Dataset Binding Contract; source snapshot reference.

If any part fails: create nothing; preserve source snapshot unchanged; return failed duplicate result. Partial Reusable Recipes are not allowed.

### 4.11 Duplicate Result Object
```json
{
  "duplicate_status": "completed",
  "source_project_recipe_snapshot_id": "PRS-0001",
  "created_recipe_id": "RCP-0001",
  "created_recipe_version_id": "RCPV-0001-001",
  "target_repository_id": "KREP-001",
  "created_state": "draft",
  "warnings": [],
  "diagnostics": []
}
```
Allowed statuses: `completed`, `completed_with_warnings`, `failed`, `cancelled`.

### 4.12 Error Handling

| Error | Required Handling |
|---|---|
| Snapshot not found | Abort |
| Snapshot unreadable | Abort |
| Snapshot has no steps | Abort |
| Repository unavailable | Abort |
| Permission denied | Abort |
| Recipe name missing | Block |
| Recipe name conflict | Rename / auto-suffix with confirmation / cancel |
| Step conversion fails | Abort; no partial object |
| Binding generation fails | Abort; no partial object |
| Save failure | Abort; no partial object |

### 4.13 Developer Hard Rules
1. Duplicate source is Project Recipe Snapshot only.
2. Duplicate target is Reusable Recipe only.
3. Duplicate always creates a new `recipe_id`.
4. Duplicate always sets owner = Knowledge Repository.
5. Duplicate creates a draft version (`0.1.0`), not a released version.
6. Source Project Recipe Snapshot remains unchanged.
7. Source Project Operation Log remains unchanged.
8. Original Project Dataset IDs must become dataset bindings.
9. Reusable Recipe must preserve `source_project_recipe_snapshot_id`.
10. Duplicate must not execute transformations.
11. Duplicate must not generate reports.
12. Duplicate must be atomic; no partial Recipe objects.
13. Duplicate must not hard-code `definition_status`; the new draft starts `pending_validation` and must pass Definition Validation before release.

### 4.14 Acceptance Criteria
Implementation is complete when: the user can duplicate a Project Recipe Snapshot; the system creates a new Reusable Recipe in the Knowledge Repository; the system creates one editable draft Recipe Version numbered `0.1.0` with `definition_status = "pending_validation"`; the system converts Snapshot Steps into Reusable Recipe Steps; Reusable Recipe Steps use dataset bindings, not source Project Dataset IDs; duplicate stores source snapshot and source Project references; the source Project Recipe Snapshot remains unchanged; the source Project Operation Log remains unchanged; duplicate does not release or execute the Recipe; duplicate failure creates no partial Recipe or Version; the user can open the new Reusable Recipe after successful duplication.

### 4.15 Freeze Statement
Duplicate is the sole, atomic bridge from an immutable Project Recipe Snapshot to a Knowledge-Repository-owned, editable draft Reusable Recipe. It converts resolved Dataset IDs to portable bindings, never assumes validity, and never touches the source snapshot or Project Operation Log.

---

## 5. Recipe Manager UI

### 5.1 Purpose
Define the UI for: Project Recipe Snapshot View; Reusable Recipe Editor; Recipe Version editing; Recipe Step editing; Recipe definition validation.

The Recipe Manager is an authoring/viewing UI. It does not execute transformations. Recipes are edited and executed only inside Projects, while the Knowledge Repository manages knowledge and does not become an authoring environment.

### 5.2 UI Modes

| Mode | Object | Editable? | Purpose |
|---|---|---|---|
| Snapshot View | Project Recipe Snapshot | No | View immutable project proof |
| Reusable Recipe Editor | Reusable Recipe draft version | Yes | Edit reusable transformation knowledge |

### 5.3 Scope

**In Scope:** view Project Recipe Snapshot; view linked Project Operation Log references; duplicate Project Recipe Snapshot; open Reusable Recipe in Project context; edit draft Recipe Version; add/edit/delete/reorder Recipe Steps; validate Recipe definition; save draft; release Recipe Version; prepare a released Recipe for Execute Transformation.

**Out of Scope:** execute Recipe; run Transformation; modify Project Recipe Snapshot; modify Project Operation Log; modify Table Event Log; promote Project Operation Log; generate Transformation Report; edit Knowledge Repository directly; create Recipe directly from Table or Dataset.

### 5.4 Mode A — Project Recipe Snapshot View

**Purpose:** read-only view of an immutable project-owned proof recipe.

**Entry Points:** Project Workspace → Recipes → Project Recipe Snapshots; Project Operation Log → View Recipe Snapshot.

**Required Layout:** Toolbar; Snapshot Header; Ordered Step List; Source Log Reference Panel; Fingerprint Panel; Status Bar.

**Required Display Fields:** snapshot name; snapshot ID; project name / project ID; snapshot state; created by / created at; source Project Operation Log ID; source log entry count; output Dataset (Amendment 2 — `output_dataset_id`, not "output Dataset / Project state"); snapshot hash; ordered Snapshot Steps.

**Allowed Actions:** View Source Log Entries; Verify Snapshot Hash; Duplicate; Close.

**Disallowed Actions:** Edit; Rename; Add Step; Delete Step; Reorder Step; Disable Step; Modify Parameters; Save Version; Release Version; Execute; Run outside Project; Save directly to Knowledge Repository; Archive (Amendment 8 — archive/restore, if implemented, belongs to the Project Recipes list or Project administration context, not this read-only view).

Hard rule: Project Recipe Snapshot View is read-only. Duplicate is the only route to an editable Reusable Recipe.

### 5.5 Mode B — Reusable Recipe Editor

**Purpose:** edit a Reusable Recipe draft version. The object is owned by the Knowledge Repository, but editing occurs only in Project context.

**Entry Points:** Duplicate Project Recipe Snapshot → Open Reusable Recipe; Knowledge Repository → Load Recipe into Project; Project Workspace → Recipes → Open Reusable Recipe; Search Results → Load Recipe into Project.

**Required Layout:** Toolbar; Recipe Header; Step List; Step Properties Panel; Dataset Binding Panel; Definition Diagnostics; Status Bar.

### 5.6 Reusable Recipe Header
Show: recipe name; recipe ID; recipe state; current released version; working draft version; owner = Knowledge Repository; source Project Recipe Snapshot ID; definition status.

Editable only for draft: recipe name; description; tags; change summary. Released versions are read-only.

### 5.7 Step List
Required columns: display order; enabled; operation type; operation name; input binding; output binding; target columns; validation status.

Draft-only actions: Add Step; Edit Step; Duplicate Step; Delete Step; Move Up; Move Down; Enable/Disable Step. Disable these actions for released versions.

### 5.8 Step Editing
Editing a step must open the matching canonical Transformation dialog (e.g. Rename Column → Rename Column dialog; Filter Rows → Filter Rows dialog; Derive Column → Derive Column dialog; Join → Join dialog).

The step editor must expose: operation type; operation catalogue ID; input bindings; output binding; target columns; parameters; expression, if applicable; dependencies; validation status.

Rules: no free-form scripting in V1; do not edit Project Dataset IDs inside reusable steps; Reusable Recipe Steps must use dataset bindings.

### 5.9 Dataset Binding Panel
Show: binding name; binding role; required/optional; expected columns; resolved status; notes.

Example: `primary_dataset | main_input | required | customer_id, cust_name | unresolved`

Rules: bindings are placeholders; bindings are resolved when the Recipe is prepared for execution in a Project; missing required bindings block execution, not draft editing.

### 5.10 Toolbar Commands
**Snapshot View Toolbar:** View Source Log; Verify Hash; Duplicate; Close.

**Reusable Recipe Editor Toolbar — Primary:** Save Draft; Validate Definition; Release Version; Prepare for Execute Transformation; Close.

**Secondary / overflow:** Duplicate Recipe; Archive; View Source Snapshot; Copy Recipe ID.

**Canonical UI naming (Amendment 7).** The document previously used several overlapping terms for the same concept: "Prepare for Execute Transformation," "Apply Recipe UI," "Run Transformation," "Execute Transformation," and "UI-014." The canonical naming contract is:

| Term | Meaning |
|---|---|
| Apply Recipe UI | Project-context UI where a released Recipe Version is mapped to Dataset bindings and submitted |
| Run Transformation | Runtime service / execution workflow behind Apply Recipe |
| Transformation Engine | Engine that executes transformation operations |
| UI-014 Execute Transformation | Existing command/screen ID, of which Apply Recipe is the Recipe execution mode |

Wherever this document would otherwise say "Prepare for Execute Transformation opens UI-014," the correct statement is: **Prepare for Execute Transformation opens Apply Recipe UI, the Recipe execution mode of UI-014 Execute Transformation.** It must not execute the recipe. Transformation execution belongs to Execute Transformation / Transformation Engine, not the Recipe Manager.

### 5.11 Save and Release Rules
**Save Draft** — allowed when: Reusable Recipe exists; working draft version exists; Knowledge Repository is available; user has edit permission. Draft may contain diagnostics.

**Release Version** — allowed only when: `definition_status = valid`; at least one enabled step exists; all required parameters are complete; all required dataset bindings are declared; unsupported operations are absent; no blocking diagnostics exist.

On release: create immutable released Recipe Version; mark previous active version as superseded; update `current_released_version_id`; preserve version history; refresh Knowledge Repository index; record recipe history event.

### 5.12 Diagnostics Panel
Required columns: severity; object; diagnostic type; message; blocking.

Diagnostic types: `missing_required_field`, `missing_dataset_binding`, `missing_required_column`, `invalid_parameter`, `invalid_expression`, `unsupported_operation_type`, `unresolved_dependency`, `circular_dependency`, `duplicate_step_id`, `unsupported_catalogue_version`.

Rules: errors block release; warnings do not block release unless marked blocking; clicking a diagnostic jumps to the relevant step or binding; diagnostics are saved with the draft.

### 5.13 Disabled Action Rules

| Condition | Disabled Action |
|---|---|
| Project Recipe Snapshot selected | All edit actions |
| Released Recipe Version selected | Edit / delete / reorder steps |
| Definition invalid | Release Version |
| No enabled steps | Release Version |
| Repository unavailable | Save / Release |
| User lacks edit permission | Save / Release / Edit |
| Required binding missing | Prepare for Execute Transformation |
| Archived recipe | Edit / Prepare until restored |

### 5.14 Error Handling

| Error | Required Handling |
|---|---|
| Knowledge Repository unavailable | Preserve unsaved changes; allow retry |
| Save failure | No partial version |
| Release failure | Keep draft unchanged |
| Step edit failure | Preserve previous step definition |
| Binding error | Add diagnostic |
| Unsupported operation | Add blocking diagnostic |
| Permission denied | Open read-only |
| Source snapshot unavailable | Show warning; do not block editing duplicate |

### 5.15 Developer Hard Rules
1. Recipe Manager has two modes: Snapshot View and Reusable Recipe Editor.
2. Snapshot View is read-only.
3. Reusable Recipe Editor edits only draft Recipe Versions.
4. Released Recipe Versions are immutable.
5. Recipe Manager does not execute transformations.
6. Recipe Manager does not generate reports.
7. Recipe Manager does not modify Project Operation Log.
8. Recipe Manager does not modify Table Event Log.
9. Reusable Recipe Steps must use dataset bindings.
10. Step editing must use canonical Transformation dialogs.
11. No free-form scripting in V1.
12. Prepare for Execute Transformation only opens the Apply Recipe UI (the Recipe execution mode of UI-014); it does not run.
13. Project Recipe Snapshot archive/restore is never an action inside Snapshot View.

### 5.16 Acceptance Criteria
Implementation is complete when: the user can view a Project Recipe Snapshot read-only; the user cannot edit, reorder, delete or disable Snapshot Steps; the user can duplicate a Project Recipe Snapshot into a Reusable Recipe; the user can open a Reusable Recipe in Project context; the user can edit only draft Recipe Versions; the user can add, edit, delete, reorder, enable and disable draft steps; step editing opens the corresponding Transformation dialog; the Reusable Recipe uses dataset bindings, not original Project Dataset IDs; the user can validate the Recipe definition; an invalid Recipe cannot be released; the user can save a draft; the user can release an immutable Recipe Version; a released Recipe Version cannot be edited; Prepare for Execute Transformation opens the Apply Recipe UI without executing; the Recipe Manager never modifies the Project Operation Log or Table Event Log.

### 5.17 Freeze Statement
The Recipe Manager UI is the authoring/viewing interface for Project Recipe Snapshots (read-only) and Reusable Recipes (draft-editable). It never executes transformations; "Prepare for Execute Transformation" only hands off, by name, to the Apply Recipe UI.

---

## 6. Recipe Validation and Execution Boundary

### 6.1 Purpose
Define what the Recipe Manager validates and where Recipe execution begins.

Core boundary:
- **Recipe Manager** = validates and releases Recipe definitions
- **Run Transformation** = resolves Project-specific bindings and prepares execution
- **Transformation Engine** = executes Recipe steps
- **Project Operation Log** = records execution evidence

### 6.2 Scope

**In Scope:** Recipe definition validation; Recipe step validation; dataset binding contract validation; release readiness; execution boundary; diagnostics.

**Out of Scope:** execute Recipe; modify Dataset; write Project Operation Log entries; generate reports; edit Project Recipe Snapshot; modify Table Event Log.

### 6.3 Validation Types

| Validation Type | Where | Purpose |
|---|---|---|
| Definition Validation | Recipe Manager | Is the reusable Recipe structurally valid? |
| Execution Readiness Check | Run Transformation | Can the released Recipe run against selected Project data? |

Hard rule: Recipe Manager must never execute a Recipe.

### 6.4 Definition Validation
Definition Validation applies to a draft Recipe Version. It checks: recipe name exists; draft version exists; at least one enabled step exists; step order is valid; step IDs are unique; operation types are supported; operation catalogue IDs are supported; required parameters exist; expressions are valid where definition-checkable; dataset binding contract is declared; step dependencies are resolvable; no circular dependencies exist; disabled steps do not break required dependencies; transformation catalogue version is supported.

Definition Validation does not check whether a real Project Dataset currently has the expected columns — that belongs to execution readiness.

### 6.5 Definition Status
Allowed values: `valid`, `valid_with_warnings`, `invalid`.

Example result:
```json
{
  "definition_status": "valid_with_warnings",
  "diagnostics": [
    {
      "diagnostic_id": "RDIAG-0001",
      "severity": "warning",
      "object_ref": "binding:primary_dataset",
      "diagnostic_type": "expected_column_declared",
      "message": "Expected column customer_status will be checked when the Recipe is loaded into a Project.",
      "blocking": false
    }
  ]
}
```

### 6.6 Release Rules
A draft Recipe Version may be released only when: `definition_status = valid`; at least one enabled step exists; all blocking diagnostics are cleared; dataset binding contract exists; all required parameters are complete; unsupported operations are absent; transformation catalogue version is supported.

On release: create immutable released Recipe Version; mark previous active version as superseded; update `current_released_version_id`; preserve version history; refresh Knowledge Repository index; record recipe history event. Release does not execute the Recipe.

### 6.7 Execution Readiness Check
Execution Readiness belongs to Run Transformation, not Recipe Manager. It checks: exact released `recipe_version_id` selected; Project exists; required dataset bindings are resolved; bound Datasets exist; required columns exist in bound Datasets; expressions compile against bound Dataset schema; step dependencies resolve against bound Datasets; Transformation Engine is available.

Allowed status values: `ready`, `ready_with_warnings`, `not_ready`.

### 6.8 Execution Boundary
Recipe execution occurs only through: Run Transformation; Transformation Engine; Recipe Runtime.

Execution must reference: exact `recipe_version_id`; Project context; resolved dataset bindings.

Execution must not modify: Reusable Recipe definition; released Recipe Version; Project Recipe Snapshot; Table Event Log.

Execution must create appropriate Project Operation Log evidence; the logging details belong to the Run Transformation / Transformation Engine specs (Chapter 10).

### 6.9 Diagnostics
Required diagnostic fields: `diagnostic_id`, `severity`, `object_ref`, `diagnostic_type`, `message`, `blocking`.

Severity values: `error`, `warning`, `information`.

Common diagnostic types: `missing_required_field`, `missing_dataset_binding`, `missing_required_parameter`, `missing_required_column`, `invalid_parameter`, `invalid_expression`, `unsupported_operation_type`, `unresolved_dependency`, `circular_dependency`, `duplicate_step_id`, `unsupported_catalogue_version`.

Rules: errors block release; warnings do not block release unless marked blocking; diagnostics must point to Recipe, Step or Binding; diagnostics are saved with the draft Recipe Version.

### 6.10 Boundary Table

| Action | Allowed in Recipe Manager? | Correct Owner |
|---|---|---|
| Validate definition | Yes | Recipe Manager |
| Save draft | Yes | Recipe Manager |
| Release version | Yes | Recipe Manager |
| Resolve Project Dataset bindings | No | Run Transformation |
| Execute Recipe | No | Transformation Engine |
| Modify Dataset | No | Transformation Engine |
| Write execution evidence | No | Project Operation Log service |
| Edit Project Recipe Snapshot | No | Not allowed |

### 6.11 Error Handling

| Error | Required Handling |
|---|---|
| Invalid Recipe definition | Block release |
| Missing dataset binding contract | Block release |
| Unsupported operation | Block release |
| Invalid definition-level expression | Block release |
| Unresolved step dependency | Block release |
| Missing Project Dataset binding | Block execution in Run Transformation |
| Missing bound column | Block execution in Run Transformation |
| Engine unavailable | Block execution in Run Transformation |

### 6.12 Developer Hard Rules
1. Recipe Manager validates definitions only.
2. Recipe Manager does not execute transformations.
3. Definition Validation does not require actual Project Datasets.
4. Execution Readiness belongs to Run Transformation.
5. Transformation Engine executes Recipe steps.
6. Execution must use exact `recipe_version_id`.
7. Released Recipe Versions are immutable.
8. Recipe execution must not change Recipe definitions.
9. Project Recipe Snapshots are never edited.
10. Table Event Logs are never modified by Recipe execution.

### 6.13 Acceptance Criteria
Implementation is complete when: Recipe Manager can validate a draft Recipe Version; invalid draft versions cannot be released; valid draft versions can be released as immutable Recipe Versions; released Recipe Versions cannot be edited; a dataset binding contract is required before release; actual Project Dataset binding resolution happens only in Run Transformation; Recipe execution requires exact `recipe_version_id`; Recipe Manager never executes transformations; Recipe execution does not modify Recipe definitions; Project Recipe Snapshots remain immutable.

### 6.14 Freeze Statement
Definition Validation (Recipe Manager) and Execution Readiness (Run Transformation) are distinct checks with distinct owners. Recipe Manager never executes, and Run Transformation never edits a Recipe definition.

---

## 7. Reusable Recipe Import / Export

### 7.1 Purpose
Define import/export for Reusable Recipes only. Reusable Recipes are Knowledge Objects managed by the Knowledge Repository, but authored/edited only inside Projects; repositories manage knowledge, they do not become detached authoring environments.

### 7.2 Scope

**In Scope:** export Reusable Recipe package; import Reusable Recipe package; validate package; validate Recipe definition; check Transformation Catalogue compatibility; detect conflicts; create imported draft Recipe; update Knowledge Repository index; record import/export event.

**Out of Scope:** export Project Recipe Snapshot; export Project Operation Log; export Table Event Log; export Dataset data; export Table data; export Reports; execute Recipe; release imported Recipe automatically; modify Projects, Tables or Datasets.

### 7.3 Package Type
V1 supports one package type: `.nikti-recipe` (internal package type `nikti_reusable_recipe`). No loose JSON import/export in the UI.

### 7.4 Exportable Contents
A package may contain only: recipe identity; recipe name; description; tags; selected released Recipe Version definitions; version metadata; dataset binding contract; Recipe Steps; step parameters; step expressions; step dependencies; recipe schema version; transformation catalogue version; transformation engine minimum version; recipe hash; package hash/checksum; export metadata.

Optional origin reference: `source_project_recipe_snapshot_id`, as **opaque provenance metadata only**.

Do not export the Project Recipe Snapshot object or Project Operation Log entries.

### 7.5 Forbidden Contents
The package must not contain: Project Recipe Snapshot object; Project Operation Log; Table Event Log; Dataset data; Table data; Report data; Transformation execution results; row-level values; visual files; temporary execution artifacts; local absolute file paths; database connection strings; credentials; user secrets.

This preserves the frozen evidence/knowledge split: evidence is immutable; knowledge is reusable and versioned.

### 7.6 Export Rules

| Option | V1 Decision |
|---|---|
| Export current released version | Required |
| Export all released versions | Optional |
| Export archived released versions | Optional |
| Export draft versions | Not supported |
| Export data/logs/reports | Never |

**Amendment 9 — export immutable versions, not drafts.** Only **immutable** Recipe Versions may be exported. Exportable version states: `active`; `superseded`; `archived`, if "export archived versions" is enabled. Not exportable: `draft`. Hard rule: draft Recipe Versions are never exported in V1.

Rules: export does not modify the Recipe; export does not create a new version; export records an export event; export must be atomic — finalized package or no package.

### 7.7 Minimum Manifest
```json
{
  "package_type": "nikti_reusable_recipe",
  "package_schema_version": "1.0.0",
  "exported_at": "2026-07-10T10:00:00Z",
  "exported_by": "current_user",
  "source_application": "Nikti",
  "source_application_version": "1.0.0",
  "recipe_schema_version": "1.0.0",
  "transformation_catalogue_version": "1.0.0",
  "recipe_id": "RCP-0001",
  "recipe_name": "Customer Cleanup Recipe",
  "export_mode": "current_version",
  "exported_version_ids": ["RCPV-0001-002"],
  "package_hash": "sha256:..."
}
```

### 7.8 Version Payload
Each exported version must include: `recipe_version_id`, `recipe_id`, `version_number`, `version_state`, `created_at`, `created_by`, `change_summary`, `recipe_schema_version`, `transformation_catalogue_version`, `transformation_engine_min_version`, `dataset_binding_contract`, `steps`, `definition_status`, `recipe_hash`.

Each step must include: `recipe_step_id`, `display_order`, `operation_type`, `operation_catalogue_id`, `enabled`, `input_bindings`, `output_binding`, `target_columns`, `parameters`, `expression` (if applicable), `dependency_refs`, `editor_binding`, `validation_status`.

Reusable Recipe Steps must use dataset bindings, not Project Dataset IDs.

### 7.9 Import Flow
1. User selects `.nikti-recipe` file.
2. System reads manifest.
3. System validates package type.
4. System validates package schema version.
5. System validates package hash.
6. System validates Recipe schema.
7. System validates Transformation Catalogue compatibility.
8. System checks conflicts.
9. User chooses conflict action if required.
10. System creates local draft Reusable Recipe/version.
11. System stores diagnostics.
12. System updates Knowledge Repository index.
13. System records import event.

Hard rule: imported Recipes are not executable until locally validated and released.

### 7.10 Import Validation

**Blocking Errors** — reject import if: invalid file type; invalid package type; unsupported package schema version; missing manifest; missing Recipe definition; hash mismatch; unsupported Recipe schema version; unsupported Transformation Catalogue version; unsupported operation type; invalid step definition; invalid dataset binding contract; invalid dependency reference; circular dependency; missing required field; package contains prohibited content; Knowledge Repository unavailable; permission denied.

**Warnings** — allow import as draft, but show warnings for: Recipe name already exists; source version was archived; older but compatible catalogue version; expected columns will be checked when loaded into Project; optional origin snapshot reference is not resolvable locally.

### 7.11 Conflict Handling
Importer must compare: `recipe_id`, `recipe_name`, `version_number`, `recipe_hash`.

| Conflict | Allowed Actions |
|---|---|
| Same ID + same version + same hash | Skip / Import as duplicate |
| Same ID + same version + different hash | Import as duplicate / Cancel |
| Same name + different ID | Rename / Import as duplicate / Cancel |
| User chooses existing Recipe as target | Import as new draft version / Cancel |
| No conflict | Import as new draft Recipe |

Hard rule: never silently overwrite an existing Reusable Recipe or Recipe Version.

### 7.12 Imported Object Rules
On successful import: create new local `recipe_id` unless importing into an existing Recipe; create new local draft `recipe_version_id`; set owner = Knowledge Repository; set `recipe_state = draft`; set `version_state = draft`; store source recipe ID in import metadata; store source version ID in import metadata; store diagnostics; update Knowledge Repository index.

Import metadata:
```json
{
  "import_metadata": {
    "source_recipe_id": "RCP-0001",
    "source_recipe_version_id": "RCPV-0001-002",
    "imported_at": "2026-07-10T11:00:00Z",
    "imported_by": "current_user",
    "package_hash": "sha256:..."
  }
}
```
Imported drafts must be loaded into a Project context for editing. Knowledge Repository stores and manages them; it does not author them.

### 7.13 Atomic Import Rule
Import must create all required objects together: Reusable Recipe; draft Recipe Version; Recipe Steps; Dataset Binding Contract; import metadata; repository index entry.

If any part fails: create nothing; leave existing Recipes unchanged; return failed import result. Partial imports are not allowed.

### 7.14 Import / Export Result Objects
```json
{
  "import_status": "completed_with_warnings",
  "local_recipe_id": "RCP-0099",
  "local_recipe_version_id": "RCPV-0099-001",
  "created_state": "draft",
  "conflict_action": "import_as_duplicate",
  "diagnostics": [],
  "warnings": []
}
```
```json
{
  "export_status": "completed",
  "package_path": "customer_cleanup_recipe.nikti-recipe",
  "recipe_id": "RCP-0001",
  "exported_version_ids": ["RCPV-0001-002"],
  "package_hash": "sha256:...",
  "warnings": []
}
```
Allowed statuses for both: `completed`, `completed_with_warnings`, `cancelled`, `failed`.

### 7.15 UI Minimum
**Export Dialog** shows: Recipe name; current released version; export mode; included versions; package destination; warning that data, logs, reports and Project Snapshots are not exported.

**Import Dialog** shows: package name; Recipe name; source version; step count; schema version; catalogue version; validation status; conflicts; warnings.

After successful import, offer: Load into Project; Close. Do not offer: Run Recipe; Release Recipe; Edit inside Knowledge Repository.

### 7.16 Error Handling

| Error | Required Handling |
|---|---|
| Invalid file type | Reject file |
| Corrupt package | Reject file |
| Hash mismatch | Reject file |
| Unsupported schema | Reject file |
| Unsupported operation | Reject file |
| Invalid binding contract | Reject file |
| Conflict | Ask user for action |
| Repository unavailable | Abort; no partial object |
| Permission error | Abort |
| Export write failure | Do not finalize package |

### 7.17 Developer Hard Rules
1. Only `.nikti-recipe` is supported in V1.
2. Import/export applies to Reusable Recipes only.
3. Do not import/export Project Recipe Snapshots as Recipe packages.
4. Do not include data, logs, reports, visuals or credentials.
5. Export released (immutable) Recipe Versions only; never draft.
6. Imported Recipes are drafts until locally validated and released.
7. Imported drafts must be edited only after loading into Project context.
8. Existing Recipes are never silently overwritten.
9. Import/export must not execute transformations.
10. Import/export must not generate reports.
11. Import must be atomic.
12. Export must produce a finalized package or no package.
13. Knowledge Repository index must refresh after successful import.

Recipes execute and are edited only inside Projects, and repositories invoke engines only through workspace context.

### 7.18 Acceptance Criteria
Implementation is complete when: the user can export a released Reusable Recipe Version as `.nikti-recipe`; the export package contains manifest, selected version definitions, steps, binding contract and hash; the export package contains no Project Snapshot, Project Operation Log, data, reports, visuals or credentials; the user can import a valid `.nikti-recipe`; import validates schema, hash, operation types, bindings and dependencies; conflicts require explicit user action; the imported Recipe is created as draft; the imported draft is stored in the Knowledge Repository; the imported draft can be loaded into Project context for editing; the imported draft must pass validation before release; no existing Recipe or Version is silently overwritten; import/export events are recorded; the Knowledge Repository index is refreshed after successful import; draft Recipe Versions are never exportable.

### 7.19 Freeze Statement
Reusable Recipe Import/Export moves only released, immutable Recipe Version knowledge — never draft versions, Project evidence, data, reports or credentials. Imports enter as Draft and require local validation and release before execution.

---

## 8. Knowledge Repository Recipe Browser

### 8.1 Purpose
The Knowledge Repository Recipe Browser lets users find, inspect, import, export, archive, restore and load Reusable Recipes. It is a browser and management screen. It does not edit, validate for execution, or execute Recipes.

### 8.2 Scope

**In Scope:** list Reusable Recipes; search and filter Reusable Recipes; view read-only Recipe metadata; view read-only version list; view read-only step summary; view read-only dataset binding contract; import Reusable Recipe; export Reusable Recipe; archive/restore Reusable Recipe; load Recipe into Project context.

**Out of Scope:** edit Recipe Steps; edit Recipe parameters; validate Recipe definition; resolve Project Dataset bindings; execute Recipe; run Transformation; modify Dataset; modify Project Operation Log; modify Table Event Log; generate Transformation Report; manage Project Recipe Snapshots; promote Project Operation Log.

### 8.3 Architectural Placement

| Item | Decision |
|---|---|
| Workspace | Knowledge Repository |
| Feature type | Repository browser |
| Object shown | Reusable Recipe |
| Object class | Knowledge Object |
| Object owner | Knowledge Repository |
| Editing destination | Project Workspace / Recipe Manager |
| Execution setup destination | Project Workspace / Run Transformation |
| Direct editing here | Not allowed |
| Direct execution here | Not allowed |

Hard rule: Knowledge Repository stores and manages Reusable Recipes. It does not author or execute them.

### 8.4 Entry Points
Knowledge Repository → Recipes; Global Search → Recipe result; Project Workspace → Load Recipe from Knowledge Repository; Import Recipe success → View in Knowledge Repository.

### 8.5 Screen Layout
Toolbar; Filter Panel; Reusable Recipe List; Read-only Details Panel; Status Bar.

### 8.6 Filters
Required filters: Recipe state; Version state; Tags; Transformation Catalogue Version; Definition Status; Archived/Active; Last Modified Range.

Recipe state values: `draft`, `active`, `archived`. Version state values: `draft`, `active`, `superseded`, `archived`.

### 8.7 Recipe List

| Column | Notes |
|---|---|
| Recipe Name | Display name |
| Recipe ID | Stable ID |
| State | draft / active / archived |
| Current Released Version | Blank if none |
| Working Draft Version | Blank if none |
| Version Count | Count of stored versions |
| Step Count | From selected/current version |
| Enabled Step Count | From selected/current version |
| Binding Count | Dataset binding count |
| Definition Status | valid / valid_with_warnings / invalid |
| Catalogue Version | Transformation Catalogue version |
| Last Modified | Timestamp |
| Last Modified By | Actor |

Default sort: Last Modified descending.

### 8.8 Details Panel
Read-only. Required tabs: Summary; Versions; Steps; Dataset Bindings; Import/Export Metadata. Optional tab: Source Reference — shown only if the Reusable Recipe was created from a Project Recipe Snapshot.

**Summary Tab** shows: Recipe name; Recipe ID; Description; State; Owner = Knowledge Repository; current released version; working draft version; step count; enabled step count; Tags; created by/at; last modified by/at. No inline editing.

**Versions Tab** shows: version number; version ID; version state; created at/by; change summary; definition status; recipe hash. Allowed actions: View Version Details; Export Version; Load into Project. Rules: draft versions may be loaded into Project context for editing; released versions may be loaded into Project context for execution setup; the Knowledge Repository must not execute either.

**Steps Tab** shows read-only step summary: display order; operation type; operation name; enabled; input binding; output binding; target columns; validation status. No inline editing, no parameter editing, no step reordering.

**Dataset Bindings Tab** shows: binding name; binding role; required/optional; expected columns; notes. Bindings are placeholders; the Browser does not resolve bindings — resolution happens only after loading into Project context.

**Import/Export Metadata Tab** shows, where available: last imported at/by; last exported at/by; source package hash; package schema version; source recipe ID; source version ID. Do not show package contents here.

**Source Reference Tab** (optional) shows only: source Project Recipe Snapshot ID; source Project ID; `origin = duplicate_from_project_snapshot`. Rules: do not open the Project Recipe Snapshot as an editable object; do not expose Project Operation Log contents here.

### 8.9 Toolbar Commands

| Command | Behaviour |
|---|---|
| Search | Search Recipe name, tags, description |
| Refresh | Reload Knowledge Repository index |
| Import | Open Reusable Recipe import flow |
| Export | Export selected released version |
| Archive | Archive selected Reusable Recipe |
| Restore | Restore archived Reusable Recipe |
| Load into Project | Send selected Recipe/version to Project context |
| Properties | Show read-only details |

Use "Load," not "Open," when sending a Recipe to Project context (this is stricter than an ambiguous "Load into Project" — see §8.10).

### 8.10 Context Menu and Disabled Actions
Context menu (for selected Recipe or version): View Properties; Load into Project; Export; Archive; Restore; Copy Recipe ID; Copy Version ID.

| Condition | Disabled Action |
|---|---|
| No selected Recipe | All object actions |
| Recipe archived | Load into Project |
| No released version | Load for execution setup |
| Draft version selected | Load for execution setup |
| User lacks export permission | Export |
| User lacks manage permission | Archive / Restore |
| Repository unavailable | Import / Export / Archive / Restore |

### 8.11 Load Behaviour
**Load Draft Version into Project** loads the selected draft version into the Project Workspace Recipe Manager. Requires the user to select or already be inside a Project. Does not execute.

**Load Released Version into Project** loads the selected released version into Project context for execution setup. Run Transformation handles dataset binding resolution. Does not execute from Knowledge Repository.

Hard rule: Knowledge Repository never invokes the Transformation Engine directly.

### 8.12 Error Handling

| Error | Required Handling |
|---|---|
| Knowledge Repository unavailable | Show unavailable state; allow retry |
| Search failure | Show error; preserve current list |
| Recipe metadata unreadable | Mark row with error indicator |
| Version missing | Disable load/export |
| Unsupported catalogue version | Show warning; block load for execution setup |
| Permission denied | Disable restricted action |
| Archive/restore failure | Preserve previous state |
| Import/export failure | Show Import/Export service result |

No partial state changes.

### 8.13 Status Bar
Show: visible Recipe count; selected Recipe name; selected version; repository status; active filters. Example: `Recipes: 18 visible | Selected: Customer Cleanup Recipe v1.0.0 | Repository connected`.

### 8.14 Developer Hard Rules
1. Browser manages Reusable Recipes only.
2. Project Recipe Snapshots are not managed here.
3. Do not edit Recipe Steps in Knowledge Repository.
4. Do not validate Recipe definitions here.
5. Do not resolve Project Dataset bindings here.
6. Do not execute Recipes here.
7. Do not generate Transformation Reports here.
8. Use Load into Project for editing or execution setup.
9. Import/export applies only to Reusable Recipes.
10. Archive/restore must not change Recipe Version contents.
11. Loading must not change object ownership.

### 8.15 Acceptance Criteria
Implementation is complete when: the user can browse, search and filter Reusable Recipes in the Knowledge Repository; the user can view read-only summary, versions, steps, bindings and metadata; the user cannot edit Recipe Steps or parameters in the Browser; the user can import/export Reusable Recipes; the user can archive and restore Reusable Recipes; the user can load a draft Recipe Version into Project context for editing; the user can load a released Recipe Version into Project context for execution setup; dataset bindings are not resolved inside the Browser; the Browser never invokes the Transformation Engine; the Browser never modifies the Project Operation Log or Table Event Log; the Browser never changes Recipe ownership.

### 8.16 Freeze Statement
The Knowledge Repository Recipe Browser is a read-only find/inspect/manage surface for Reusable Recipes. All editing and execution setup happen only after an explicit Load into Project.

---

## 9. Recipe Governance / Audit

### 9.1 Purpose
Define minimum audit/provenance records for: Project Recipe Snapshot; Reusable Recipe; Recipe Version; Recipe Duplicate; Recipe Import/Export; Recipe Execution Reference. This is traceability only — it does not define enterprise governance.

### 9.2 Scope

**In Scope:** Project Recipe Snapshot audit; duplicate audit; Reusable Recipe lifecycle audit; Recipe version audit; Recipe import/export audit; Recipe execution reference; Project Operation Log linkage; Knowledge Repository Recipe history.

**Out of Scope:** enterprise RBAC; approval workflow; maker-checker; digital signatures; tamper ledger; retention policy; regulatory filing workflow; external governance connectors; Log Viewer UI design; report design.

### 9.3 Audit Destinations

| Event | Destination |
|---|---|
| Project Recipe Snapshot created | Project Operation Log |
| Project Recipe Snapshot duplicated | Project Operation Log + Knowledge Repository Recipe History |
| Reusable Recipe created | Knowledge Repository Recipe History |
| Reusable Recipe draft saved | Knowledge Repository Recipe History |
| Reusable Recipe version released / superseded | Knowledge Repository Recipe History |
| Reusable Recipe archived / restored | Knowledge Repository Recipe History |
| Reusable Recipe imported / exported | Knowledge Repository Recipe History |
| Recipe execution started / completed / failed / cancelled | Project Operation Log |

Hard rules: Table Event Log is not used for Recipe audit; Project Recipe Snapshot events stay with the Project; Reusable Recipe lifecycle events stay with Knowledge Repository Recipe History; Recipe execution evidence is written to the Project Operation Log.

### 9.4 Minimum Audit Event Object
```json
{
  "event_id": "REVT-0001",
  "event_type": "reusable_recipe_version_released",
  "occurred_at": "2026-07-10T10:00:00Z",
  "actor_id": "current_user",
  "object_type": "reusable_recipe",
  "object_id": "RCP-0001",
  "object_version_id": "RCPV-0001-002",
  "project_id": null,
  "project_recipe_snapshot_id": null,
  "recipe_hash": "sha256:...",
  "status": "completed",
  "summary": "Reusable Recipe version released."
}
```
Required fields: `event_id`, `event_type`, `occurred_at`, `actor_id`, `object_type`, `object_id`, `status`, `summary`.

Conditional fields: `object_version_id` (required for Recipe Version events); `project_id` (required for Project-owned events and Recipe execution events); `project_recipe_snapshot_id` (required for snapshot and duplicate events); `source_project_operation_log_id` (required for snapshot creation); `source_log_entry_ids` (required for snapshot creation); `recipe_hash` (required for released Recipe Version and Project Recipe Snapshot); `package_hash` (required for import/export where available).

### 9.5 Approved Event Types
**Project Recipe Snapshot Events:** `project_recipe_snapshot_created`, `project_recipe_snapshot_duplicated`, `project_recipe_snapshot_archived`. No edit events are allowed because Project Recipe Snapshots are immutable.

**Reusable Recipe Events:** `reusable_recipe_created`, `reusable_recipe_draft_saved`, `reusable_recipe_version_released`, `reusable_recipe_version_superseded`, `reusable_recipe_archived`, `reusable_recipe_restored`, `reusable_recipe_imported`, `reusable_recipe_exported`.

**Recipe Execution Events:** `recipe_execution_started`, `recipe_execution_completed`, `recipe_execution_completed_with_warnings`, `recipe_execution_failed`, `recipe_execution_cancelled`.

### 9.6 Snapshot Creation Audit
When a Project Recipe Snapshot is created, record: `project_recipe_snapshot_id`; `project_id`; `source_project_operation_log_id`; `source_log_entry_ids`; `output_dataset_id` (Amendment 2 — singular Dataset target, not "output Dataset or Project state"); `snapshot_hash`; `created_by`; `created_at`; `status`.

Rules: snapshot creation appends a new Project Operation Log event; it does not modify earlier log entries; it does not modify Dataset or Table data.

### 9.7 Duplicate Audit
When a Project Recipe Snapshot is duplicated, record:

**In Project Operation Log:** `project_recipe_snapshot_id`; `created_recipe_id`; `target_repository_id`; `duplicated_by`; `duplicated_at`; `status`.

**In Knowledge Repository Recipe History:** `recipe_id`; `initial_recipe_version_id`; `source_project_recipe_snapshot_id`; `source_project_id`; `created_by`; `created_at`; `status`.

Rule: duplicate audit must link the Reusable Recipe to the source Project Recipe Snapshot without copying the Project Operation Log.

### 9.8 Reusable Recipe Lifecycle Audit
Record append-only history for: create; draft save; version release; version supersession; archive; restore; import; export.

Minimum fields: `event_id`; `event_type`; `recipe_id`; `recipe_version_id` (if applicable); `actor_id`; `timestamp`; `status`; `summary`; `recipe_hash` (if released/exported); `package_hash` (if import/export).

Rules: released Recipe Versions are immutable; editing a released version creates a new draft/version; version history must be preserved; Recipe identity must not change.

### 9.9 Recipe Execution Audit Reference
Recipe execution itself belongs to Run Transformation / Transformation Engine (Chapter 10). For Recipe governance, the minimum execution audit reference is: `execution_id`; `project_id`; `recipe_id`; `recipe_version_id`; `execution_status`; `started_at`; `completed_at`; `executed_by`; `input_binding_summary`; `output_dataset_id`, if produced (Amendment 2 — singular Dataset, no "project output state"); `failure_reason`, if failed.

Rules: execution must reference exact `recipe_version_id`; execution must not modify the Recipe definition; execution must not modify the Project Recipe Snapshot; execution creates Project Operation Log evidence. The full execution result structure is defined in Chapter 10, not here.

### 9.10 Data Exclusion Rules
Audit records must not store: Dataset values; Table values; row-level output values; full transformed tables; visual files; database credentials; connection strings; local absolute file paths; user secrets; copied Project Operation Log contents.

Allowed: object IDs; version IDs; dataset IDs; hashes/fingerprints; counts; statuses; timestamps; actor IDs; diagnostic references; package hashes.

### 9.11 Failure Handling

| Failure | Required Audit Behaviour |
|---|---|
| Snapshot creation failed | Record failure only if Project and request are known |
| Duplicate failed | No Reusable Recipe created; source snapshot unchanged |
| Draft save failed | No partial version update |
| Release failed | Draft remains unchanged |
| Import failed | Record failed import only if package identity is readable |
| Export failed | No finalized package record |
| Recipe execution failed | Write failed execution event to Project Operation Log |
| Recipe execution cancelled | Write cancelled execution event to Project Operation Log |

### 9.12 Developer Hard Rules
1. Recipe governance records traceability, not interpretation.
2. Project Recipe Snapshot events go to Project Operation Log.
3. Reusable Recipe lifecycle events go to Knowledge Repository Recipe History.
4. Recipe execution events go to Project Operation Log.
5. Table Event Log is never used for Recipe promotion or Recipe execution audit.
6. Audit records are append-only.
7. Released Recipe Versions are immutable.
8. Project Recipe Snapshots are immutable.
9. Execution audit must reference exact `recipe_version_id`.
10. Do not store source data in audit records.
11. Do not copy Project Operation Log contents into Reusable Recipe history.
12. Do not implement approval, signing, retention or enterprise RBAC in V1.

### 9.13 Acceptance Criteria
Implementation is complete when: Project Recipe Snapshot creation is audited; Project Recipe Snapshot duplication is audited; Reusable Recipe lifecycle events are audited; Recipe import/export events are audited; Recipe execution events are written to the Project Operation Log; execution audit references exact `recipe_version_id`; failed and cancelled Recipe executions are logged; released Recipe Versions remain immutable; Project Recipe Snapshots remain immutable; audit records do not store data values, credentials or copied logs; Reusable Recipes can be traced back to their source Project Recipe Snapshot where applicable; Recipe executions can be traced to Project, Recipe Version and output Dataset.

### 9.14 Freeze Statement
Recipe Governance/Audit is traceability, not enterprise workflow. It preserves exact object IDs, version IDs, hashes and statuses across the Project Recipe Snapshot, Reusable Recipe and execution lifecycle, and never stores data values, credentials or copied log contents.

---

## 10. Recipe Runtime Contract / Run Transformation Handoff

### 10.1 Purpose
Define how a released Reusable Recipe Version is handed from Project context into execution. This chapter covers: Project Workspace; Run Transformation; Recipe Runtime; Transformation Engine; Project Operation Log. It does not define Recipe editing, import/export, browsing, governance UI, or Transformation Report design.

### 10.2 Core Rule
A Recipe may execute only inside a Project, only through Run Transformation, and only by referencing an exact **active** `recipe_version_id`.

Executable version condition: `recipe_version.version_state = active`. Draft, superseded, and archived versions must not execute.

### 10.3 Scope

**In Scope:** Recipe execution request; Project context requirement; active `recipe_version_id` requirement; dataset binding resolution; pre-execution readiness check; step ordering; Transformation Engine handoff; execution status; Project Operation Log execution evidence; output Dataset commit rule; failure and cancellation handling.

**Out of Scope:** Recipe editing; Recipe release; Recipe import/export; Recipe browser behaviour; Project Recipe Snapshot editing; Transformation Report design; Transformation Engine internal algorithms; free-form scripting; cross-project execution; destructive overwrite.

### 10.4 Preconditions
Execution may start only when: Reusable Recipe exists; Recipe Version exists; Recipe Version state = active; exact `recipe_version_id` is supplied; Project context exists; required dataset bindings are resolved; bound Datasets exist in the Project; required columns exist in bound Datasets; Recipe hash matches released hash; Transformation Catalogue version is compatible; Transformation Engine is available; user has execution permission.

Block execution when: Recipe Version is draft; Recipe Version is superseded; Recipe Version is archived; Recipe is archived; `recipe_version_id` is missing; Project context is missing; required binding is unresolved; required column is missing; operation type is unsupported; Recipe hash validation fails.

### 10.5 Recipe Execution Request
```json
{
  "recipe_execution_request_id": "RER-0001",
  "project_id": "PRJ-0008",
  "recipe_id": "RCP-0001",
  "recipe_version_id": "RCPV-0001-002",
  "requested_by": "current_user",
  "requested_at": "2026-07-10T12:00:00Z",
  "dataset_bindings": [
    {
      "binding_name": "primary_dataset",
      "dataset_id": "DS-0007",
      "binding_role": "main_input"
    }
  ],
  "execution_options": {
    "commit_mode": "create_new_dataset",
    "output_dataset_name": "Customer Cleanup Output"
  }
}
```
Required fields: `recipe_execution_request_id`, `project_id`, `recipe_version_id`, `requested_by`, `requested_at`, `dataset_bindings`, `execution_options.commit_mode`.

V1 allowed commit mode: `create_new_dataset`. Do not support overwrite or in-place mutation in V1.

### 10.6 Dataset Binding Resolution
Reusable Recipe Steps contain bindings, not fixed Project Dataset IDs.

Example reusable step:
```json
{
  "recipe_step_id": "RSTEP-0001",
  "input_bindings": ["primary_dataset"],
  "output_binding": "working_dataset",
  "operation_type": "rename_column"
}
```
Runtime-resolved form:
```json
{
  "recipe_step_id": "RSTEP-0001",
  "resolved_input_dataset_ids": ["DS-0007"],
  "resolved_output_dataset_id": "runtime_temp_dataset"
}
```
Rules: bindings are resolved only inside Project context; resolved Dataset IDs are runtime values; resolved Dataset IDs must not be written back to the Reusable Recipe; missing required bindings block execution.

### 10.7 Execution Readiness Check
Run Transformation performs readiness checks before engine handoff. Minimum checks: Recipe Version exists; Recipe Version state = active; Recipe hash matches released hash; Project exists; bound Datasets exist; required columns exist; expressions compile against bound Dataset schemas; step dependencies resolve; Transformation Catalogue version is compatible; Transformation Engine is available; user has execution permission.

Readiness status values: `ready`, `ready_with_warnings`, `not_ready`. If status is `not_ready`, execution must not start.

### 10.8 Execution Pipeline
1. Receive Recipe Execution Request
2. Load exact active Recipe Version
3. Validate released Recipe hash
4. Resolve dataset bindings
5. Run execution readiness check
6. Write `recipe_execution_started` entry to Project Operation Log
7. Convert Recipe Steps into executable Transformation operations
8. Execute enabled steps in `display_order`
9. Commit new output Dataset
10. Write `recipe_execution_completed` entry to Project Operation Log
11. Return execution result

**Evidence-safe commit rule.** A successful execution is complete only when both are true: (1) the output Dataset is committed, and (2) the Project Operation Log completion entry is written. If either commit fails, the execution must not be reported as completed.

### 10.9 Step Execution Rules
Execution order: `display_order` ascending. Rules: disabled steps are skipped; a failed required step stops execution; step dependencies must resolve before execution; V1 must not reorder steps; runtime must not modify Recipe Step definitions.

### 10.10 Transformation Engine Handoff
Run Transformation sends: `project_id`; `recipe_execution_request_id`; `recipe_version_id`; resolved dataset bindings; ordered executable operations; execution options; `actor_id`.

Transformation Engine returns minimum result: `execution_status`; `executed_step_count`; `skipped_step_count`; `failed_step_id`, if failed; `output_dataset_id`, if completed; `diagnostics`; `started_at`; `completed_at`.

Rules: Transformation Engine must not alter the Reusable Recipe definition; must not alter the released Recipe Version; must not alter the Project Recipe Snapshot.

### 10.11 Execution Status Values

| Status | Meaning |
|---|---|
| `queued` | Request accepted |
| `preparing` | Recipe/version/bindings loading |
| `validating` | Readiness checks running |
| `executing` | Steps running |
| `completed` | Output Dataset and completion log committed |
| `completed_with_warnings` | Completed with non-blocking diagnostics |
| `failed` | Blocking failure occurred |
| `cancelled` | Execution cancelled before completion |

### 10.12 Project Operation Log Entries
Recipe execution must create Project Operation Log evidence.

**Start Entry**
```json
{
  "log_entry_type": "recipe_execution_started",
  "execution_id": "REX-0001",
  "project_id": "PRJ-0008",
  "recipe_id": "RCP-0001",
  "recipe_version_id": "RCPV-0001-002",
  "recipe_hash": "sha256:...",
  "started_at": "2026-07-10T12:01:00Z",
  "started_by": "current_user",
  "input_binding_summary": [
    { "binding_name": "primary_dataset", "dataset_id": "DS-0007" }
  ]
}
```

**Completion Entry**
```json
{
  "log_entry_type": "recipe_execution_completed",
  "execution_id": "REX-0001",
  "project_id": "PRJ-0008",
  "recipe_id": "RCP-0001",
  "recipe_version_id": "RCPV-0001-002",
  "recipe_hash": "sha256:...",
  "output_dataset_id": "DS-0012",
  "executed_step_count": 7,
  "skipped_step_count": 1,
  "completed_at": "2026-07-10T12:03:00Z",
  "status": "completed"
}
```

**Failure Entry**
```json
{
  "log_entry_type": "recipe_execution_failed",
  "execution_id": "REX-0001",
  "project_id": "PRJ-0008",
  "recipe_id": "RCP-0001",
  "recipe_version_id": "RCPV-0001-002",
  "failed_step_id": "RSTEP-0004",
  "failure_reason": "missing_required_column",
  "completed_at": "2026-07-10T12:02:00Z",
  "status": "failed"
}
```

Rules: Project Operation Log is append-only; do not modify earlier Project Operation Log entries; do not copy the full Recipe payload into the log; store IDs, hashes, counts, statuses and diagnostics only.

### 10.13 Output Rules
V1 output rule: successful Recipe execution creates one new output Dataset.

Rules: do not overwrite the input Dataset; do not mutate the input Dataset in place; do not modify the Reusable Recipe; do not modify the released Recipe Version; do not modify the Project Recipe Snapshot; do not modify the Table Event Log; failed execution must not expose a completed output Dataset; temporary runtime artifacts must not appear as normal Datasets.

### 10.14 Failure Handling

| Failure | Required Behaviour |
|---|---|
| Missing Recipe Version | Block before execution |
| Draft / superseded / archived version | Block before execution |
| Missing Project | Block before execution |
| Missing required binding | Block before execution |
| Missing required column | Block before execution |
| Unsupported operation | Block before execution |
| Expression compile failure | Block before execution |
| Start log write failure | Do not start execution |
| Runtime step failure | Stop execution; log failure |
| User cancellation | Stop execution; log cancellation |
| Output commit failure | Mark failed; do not expose completed output |
| Completion log write failure | Mark failed or rollback output commit; do not report completed |

### 10.15 Developer Hard Rules
1. Recipe execution starts only from Project context.
2. Execute only active released Reusable Recipe Versions.
3. Execution must reference exact `recipe_version_id`.
4. Draft, superseded and archived Recipe Versions must not execute.
5. Project Recipe Snapshots must not execute as Reusable Recipes.
6. Dataset bindings are resolved at runtime.
7. Resolved Dataset IDs must not be written back to the Recipe definition.
8. Steps execute in `display_order` in V1.
9. Execution must not modify Recipe definitions.
10. Execution must not modify released Recipe Versions.
11. Execution must not modify Project Recipe Snapshots.
12. Execution must write Project Operation Log evidence.
13. Successful execution requires output Dataset plus completion log.
14. Failed execution must not expose a completed output Dataset.
15. Table Event Log is not used for Recipe execution.
16. No destructive overwrite in V1.

### 10.16 Acceptance Criteria
Implementation is complete when: Run Transformation accepts a Recipe execution request with exact `recipe_version_id`; only active released Recipe Versions can execute; draft, superseded and archived Recipe Versions are blocked; released Recipe hash is checked before execution; required dataset bindings are resolved in Project context; missing bindings block execution; missing required columns block execution; unsupported operations block execution; steps execute in `display_order`; disabled steps are skipped; execution creates Project Operation Log start and completion/failure entries; successful execution creates one new output Dataset; completion requires both output Dataset commit and completion log entry; failed execution does not expose a completed output Dataset; execution does not modify the Reusable Recipe, Recipe Version, Project Recipe Snapshot or Table Event Log; execution cannot run outside Project context.

**Cross-reference note for implementers:** a `promote_recipe` command in the current codebase is a signature-incompatible `todo!()` pending a bridging fix. That is a known implementation gap, not a deviation from this design — the Promotion design in Chapter 3 and the runtime handoff in this chapter are the real target to implement against.

### 10.17 Freeze Statement
A Recipe executes only from Project context, only through Run Transformation and the Transformation Engine, only against an exact active `recipe_version_id`, and only by producing one new output Dataset alongside a Project Operation Log completion entry — both or neither.

---

## 11. Apply Recipe UI

### 11.1 Purpose
Define the Project-context UI for applying an active released Reusable Recipe Version to Project Dataset(s). This screen: selects the Recipe Version; maps Recipe bindings to Project Datasets; checks execution readiness; submits the Run Transformation request; shows the execution result. It does not edit Recipes.

### 11.2 Core V1 Rule
```
Active released Reusable Recipe Version
+ Project context
+ resolved Dataset bindings
+ Run Transformation
= one new output Dataset
```
V1 restrictions: no overwrite; no in-place Dataset mutation; no execution from Knowledge Repository; no execution from Recipe Manager; no draft Recipe execution.

### 11.3 Scope

**In Scope:** Project-context Apply Recipe screen; Recipe Version selection; Dataset binding resolution; schema/readiness diagnostics; output Dataset name; run request submission; execution progress status; success/failure result; links to output Dataset and Project Operation Log entry.

**Out of Scope:** Recipe editing; Recipe release; Recipe import/export; Knowledge Repository browsing; Project Recipe Snapshot creation; Project Operation Log promotion; Transformation Report design; Transformation Engine internals.

### 11.4 Entry Points
Project Workspace → Transformations → Apply Recipe; Dataset context menu → Apply Recipe; Knowledge Repository Recipe Browser → Load released version into Project; Recipe Manager → Prepare for Execute Transformation.

Rules: if Project context is missing, require Project selection before this UI opens; if a draft Recipe Version is selected, open Recipe Manager, not Apply Recipe UI; only active released Recipe Versions may enter the execution flow.

### 11.5 Required Layout
Header; Recipe Version Panel; Dataset Binding Panel; Readiness Diagnostics Panel; Output Dataset Panel; Execution Controls; Execution Status/Result Panel; Status Bar.

### 11.6 Header
Show: Project name; Project ID; screen title "Apply Recipe"; selected Recipe name; selected Recipe Version.

Execution is allowed only when `recipe_version_state = active`. Block execution when version state is `draft`, `superseded` or `archived`.

### 11.7 Recipe Version Panel
Read-only fields: Recipe name; Recipe ID; Recipe Version ID; version number; Recipe hash; Transformation Catalogue version; step count; enabled step count; required binding count; definition status.

Allowed action: Change Recipe Version. Rules: only active released versions may be selected; changing Recipe Version clears binding selections; the Recipe definition is read-only.

### 11.8 Dataset Binding Panel
Maps Recipe bindings to Project Datasets.

Required columns: binding name; binding role; required/optional; expected columns; selected Project Dataset; schema status.

Allowed actions: Select Dataset; Clear Dataset; View Dataset Schema; Refresh Check.

Rules: required bindings must be resolved before Run is enabled; selected Datasets must belong to the current Project; expected columns are checked against the selected Dataset schema; resolved Dataset IDs are runtime values only; resolved Dataset IDs must not be written back to the Recipe definition.

### 11.9 Readiness Diagnostics Panel
Show: readiness status; severity; object; diagnostic type; message; blocking.

Readiness status values: `ready`, `ready_with_warnings`, `not_ready`.

Common diagnostics: `missing_required_binding`, `missing_required_column`, `unsupported_catalogue_version`, `unsupported_operation_type`, `invalid_expression_for_bound_schema`, `unresolved_dependency`, `recipe_hash_mismatch`, `engine_unavailable`, `permission_denied`.

Rules: `not_ready` disables Run; any blocking diagnostic disables Run; clicking a diagnostic focuses the relevant binding or Recipe reference.

### 11.10 Output Dataset Panel
Required fields: output Dataset name; commit mode; output location.

V1 commit mode: `create_new_dataset`.

Rules: output Dataset name is required; output Dataset name must be unique inside the Project; overwrite is not allowed; in-place mutation is not allowed; output location is the current Project.

### 11.11 Execution Controls
Buttons: Check Readiness; Run; Cancel; Close.

| Button | Enabled When |
|---|---|
| Check Readiness | Project and active Recipe Version selected |
| Run | readiness is `ready` or `ready_with_warnings`, with no blocking diagnostics |
| Cancel | execution is queued, preparing, validating or executing |
| Close | no blocking modal operation is active |

Run submits a `RecipeExecutionRequest`:
```json
{
  "recipe_execution_request_id": "RER-0001",
  "project_id": "PRJ-0008",
  "recipe_id": "RCP-0001",
  "recipe_version_id": "RCPV-0001-002",
  "requested_by": "current_user",
  "requested_at": "2026-07-10T12:00:00Z",
  "dataset_bindings": [
    {
      "binding_name": "primary_dataset",
      "dataset_id": "DS-0007",
      "binding_role": "main_input"
    }
  ],
  "execution_options": {
    "commit_mode": "create_new_dataset",
    "output_dataset_name": "Customer Cleanup Output"
  }
}
```
UI-side validations before submit: `project_id` exists; `recipe_version_id` exists; Recipe Version state = active; all required bindings resolved; output Dataset name exists; output Dataset name is unique; `commit_mode = create_new_dataset`.

### 11.12 Execution Status / Result Panel
During execution, show: execution status; executed step count; skipped step count; elapsed time; latest diagnostic.

Allowed statuses: `queued`, `preparing`, `validating`, `executing`, `completed`, `completed_with_warnings`, `failed`, `cancelled`.

Rules: do not allow Recipe change while execution is running; do not allow binding changes while execution is running; do not show temporary runtime artifacts as Datasets.

**Success Result** shows: status; output Dataset name; output Dataset ID; executed step count; skipped step count; completed at; Project Operation Log entry link. Allowed actions: Open Output Dataset; View Project Operation Log Entry; Run Again; Close. Rules: the output Dataset is shown only after successful commit; success requires output Dataset commit and Project Operation Log completion entry.

**Failure / Cancellation Result** shows: status; failed step, if available; failure reason; diagnostics; Project Operation Log entry link, if available. Allowed actions: View Diagnostics; Change Bindings; Run Again; Close. Rules: failed execution must not expose a completed output Dataset; cancelled execution must not expose a completed output Dataset; temporary runtime artifacts remain hidden/internal.

### 11.13 Disabled Action Rules

| Condition | Disabled Action |
|---|---|
| No Project context | Run |
| Recipe Version not active | Run |
| Required binding unresolved | Run |
| Required column missing | Run |
| Recipe hash mismatch | Run |
| Engine unavailable | Run |
| Output Dataset name missing | Run |
| Output Dataset name conflict | Run |
| Execution running | Change Recipe / Change bindings / Change output name |
| Execution completed | Cancel |

### 11.14 Error Handling

| Error | Required Handling |
|---|---|
| Project unavailable | Block execution |
| Recipe Version unavailable | Block execution |
| Recipe Version not active | Block execution |
| Required Dataset binding missing | Block execution |
| Bound Dataset missing | Block execution |
| Required column missing | Block execution |
| Output name conflict | Require rename |
| Recipe hash mismatch | Block execution |
| Start log write failure | Do not start execution |
| Runtime failure | Show failed result |
| Output commit failure | Show failed result; do not expose output |
| Completion log write failure | Do not report completed |
| User cancellation | Show cancelled result |

### 11.15 Developer Hard Rules
1. Apply Recipe UI exists only in Project context.
2. Only active released Recipe Versions can run.
3. Draft, superseded and archived versions must not run.
4. Dataset bindings are resolved in this UI.
5. Binding resolution must not modify the Recipe definition.
6. Run must submit exact `recipe_version_id`.
7. V1 commit mode is `create_new_dataset` only.
8. Input Dataset must not be overwritten or mutated in place.
9. Recipe definition must not be editable here.
10. Execution must go through Run Transformation.
11. Successful execution creates one new output Dataset.
12. Successful execution requires Project Operation Log completion entry.
13. Failed or cancelled execution must not expose completed output Dataset.
14. Knowledge Repository must not execute Recipes directly.

### 11.16 Acceptance Criteria
Implementation is complete when: the user can open the Apply Recipe UI inside a Project; the user can select only an active released Recipe Version for execution; draft, superseded and archived versions cannot run; the user can map required Recipe bindings to Project Datasets; missing bindings block Run; missing required columns block Run; the user can enter a unique output Dataset name; overwrite and in-place mutation are unavailable; readiness diagnostics are shown before execution; Run submits exact `recipe_version_id`; execution progress is displayed; successful execution shows the output Dataset link; successful execution shows the Project Operation Log link; failed or cancelled execution does not expose a completed output Dataset; the Recipe definition is never edited from this UI.

### 11.17 Freeze Statement
Apply Recipe UI is the one Project-context screen where an active released Recipe Version, mapped to resolved Dataset bindings, is submitted to Run Transformation to produce exactly one new output Dataset — never an edit surface, never a direct execution path from the Knowledge Repository or Recipe Manager.

---

## 12. Final V1 Freeze

The Recipe system required no major architectural redesign in audit: evidence objects remain immutable, reusable knowledge is managed through the Knowledge Repository, Recipes are edited/executed only in Project context, and transformations are non-destructive. The following 25 rules are the consolidated, final V1 freeze. They govern over any earlier wording anywhere in this document.

1. Table Event Logs are never promotable into Recipes.
2. Project Operation Log is the only source for Project Recipe Snapshots.
3. Promotion is based on the transformation lineage of one selected output Dataset.
4. Promotion creates a Project Recipe Snapshot, not a Reusable Recipe.
5. Project Recipe Snapshot is Project-owned, immutable and not versioned.
6. Duplicate is the only route from Project Recipe Snapshot to Reusable Recipe.
7. Duplicate creates a new Knowledge-Repository-owned Reusable Recipe.
8. Reusable Recipe editing happens only through draft Recipe Versions.
9. Released active Recipe Versions are immutable and executable.
10. Draft, superseded and archived Recipe Versions are not executable.
11. Reusable Recipe Steps use dataset bindings, not Project Dataset IDs.
12. Dataset bindings are resolved only in Project context.
13. Apply Recipe creates one new output Dataset in V1.
14. Input Datasets are never overwritten or mutated in place.
15. Recipe execution must reference exact `recipe_version_id`.
16. Recipe execution occurs only through Run Transformation / Transformation Engine.
17. Recipe execution writes Project Operation Log evidence.
18. Successful execution requires output Dataset commit plus Project Operation Log completion entry.
19. Failed or cancelled execution must not expose a completed output Dataset.
20. Knowledge Repository does not edit or execute Recipes.
21. Recipe Manager does not execute Recipes.
22. Import/export applies only to Reusable Recipes.
23. Draft Recipe Versions are not exported.
24. Audit records must not store Dataset values, Table values, credentials or copied logs.
25. No free-form scripting in V1.

### Final Implementation Doctrine
1. A Project Recipe Snapshot is derived, immutable, project-owned proof of a transformation lineage that produced exactly one output Dataset — never a manually assembled list of log entries.
2. A Reusable Recipe is created only by Duplicate, is owned by the Knowledge Repository, and is editable only through draft Recipe Versions.
3. Only an active released Recipe Version may execute, and only by exact `recipe_version_id`.
4. Recipe execution happens only inside Project context, only through Run Transformation and the Transformation Engine, and always produces both a new output Dataset and a Project Operation Log completion entry, or neither.
5. The Recipe Manager, the Knowledge Repository Recipe Browser, and Reusable Recipe Import/Export author, store and move Recipe knowledge — none of them ever executes a transformation or modifies Project or Table evidence.
6. Recipe governance/audit is traceability by ID, hash, count, status and timestamp — never a store of data values, credentials, or copied log contents.
