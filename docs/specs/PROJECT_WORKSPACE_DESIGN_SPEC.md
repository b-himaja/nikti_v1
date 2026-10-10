# Project Workspace Design Specification v1.0

Frozen developer specification for the Nikti Project Workspace: the Project Workspace Master Contract, the Project Workspace UI Shell, Project Object Panels, Project Context Rules, Project Operation Log Integration, and the Project Workspace + Transformation Manager Shared Contract. This document reflects the final audit amendments (all 16, including the standardized `selected_dataset_id` / `input_dataset_id` boundary, the Report-reference wording, the Dataset-mutability precision, the Apply Recipe open-without-execute rule, and the consolidated 25-rule freeze) and is the authoritative text. Where wording below differs from any older draft, this document wins.

---

## 1. Project Workspace Master Contract

### 1.1 Purpose
Defines the Project Workspace as the working container for project-scoped work in DataSutra Nikti. This contract defines: the Project boundary; Project-owned objects; repository-referenced objects; the Project Dataset rule; Project module routing; the Project Operation Log boundary; and the working-state-versus-evidence boundary. Detailed UI layout belongs to Chapter 2, the Project Workspace UI Shell.

### 1.2 Core Rule
Project Workspace = active Project container for Project Datasets, working state, project evidence, and module routing.

The Project Workspace routes users to specialised modules. It does not execute engines directly.

### 1.3 Scope
**In Scope:** Project object boundary; Project-owned objects; Project-visible referenced objects; Project Dataset rule; Project Operation Log rule; working-state/evidence distinction; module routing boundary; Recipe lineage boundary.

**Out of Scope:** Project creation wizard; Project Workspace UI shell layout; Project object panel UI; Transformation Editor UI; Validation UI; Analysis UI; Recipe Manager UI; Apply Recipe UI; Report Viewer UI; repository screens; engine internals.

### 1.4 Project-Owned Objects
A Project may own:

| Object | Type | Rule |
|---|---|---|
| Project metadata | Working metadata | Editable while Project is active |
| Project Dataset | Project data object | Used by project modules |
| Pending Transformation Plan | Working state | Editable before execution; not evidence |
| Project Operation Log | Evidence | Append-only and immutable |
| Project Recipe Snapshot | Evidence | Immutable; created only through Recipe Promotion |

Rules: project-owned evidence must not be edited through normal workspace actions. Project-owned working state may be edited only through the correct module.

### 1.5 Project-Visible Referenced Objects
A Project may reference, but does not own:

| Referenced Object | Owner |
|---|---|
| Imported Table | Table Repository |
| Validation Ruleset | Knowledge Repository |
| Analysis Ruleset | Knowledge Repository |
| Reusable Recipe | Knowledge Repository |
| Released Recipe Version | Knowledge Repository |
| Generated Report | Report Repository / Report Engine output |

Rules:
- Using a referenced object inside a Project must not change object ownership.
- Repository-owned objects must be edited only through their designated manager.
- The Project may store references to Reports, Rulesets, Recipes and Imported Tables.
- **Report ownership wording:** the Project stores report *references* only. Report object creation, immutability and storage rules belong to the Report Engine / Report Repository. Project Workspace opens reports read-only. In the Project object contract, use `report_refs` rather than `report_ids`, since the Project does not own the Report object — unless a future Report Repository contract confirms Project-owned report IDs.

### 1.6 Minimum Project Object Contract
```json
{
  "project_id": "PRJ-0001",
  "project_name": "Customer Cleanup",
  "project_state": "active",
  "created_at": "2026-07-10T10:00:00Z",
  "created_by": "current_user",
  "last_modified_at": "2026-07-10T11:00:00Z",
  "last_modified_by": "current_user",
  "dataset_ids": ["DS-0001", "DS-0002"],
  "referenced_table_ids": ["TBL-0001"],
  "project_operation_log_id": "POL-0001",
  "project_recipe_snapshot_ids": ["PRS-0001"],
  "report_refs": ["RPT-0001"]
}
```

Required fields: `project_id`, `project_name`, `project_state`, `created_at`, `created_by`, `last_modified_at`, `last_modified_by`, `project_operation_log_id`.

Allowed Project states: `active`, `archived`.

### 1.7 Project Dataset Rule
Project modules operate on Project Datasets.

`Imported Table → referenced by Project → Project Dataset`

Rules:
- Imported Tables remain immutable repository assets.
- Project Datasets are working data objects inside a Project.
- Transformation, Validation and Analysis operate on Project Datasets.
- Input Datasets must not be overwritten in V1.
- Successful Transformation or Recipe execution creates one new output Dataset.
- **Dataset mutability precision:** Project Dataset *metadata* may be edited where permitted. Project Dataset *data content* must not be mutated in place by transformations in V1. Transformation and Recipe execution create new derived output Datasets. Dataset identity and lineage must be preserved throughout.

### 1.8 Working State vs Evidence

| Item | Classification | Rule |
|---|---|---|
| Pending Transformation Plan | Working state | Editable before execution |
| Draft Recipe Version opened in Project context | Working state | Editable only through Recipe Manager |
| Unsaved module state | Working state | Not evidence |
| Project Operation Log | Evidence | Append-only |
| Project Recipe Snapshot | Evidence | Immutable |
| Generated Report reference | Evidence reference | Read-only from Project Workspace |

Hard rule: working state is not evidence until an execution, promotion, or report-generation event records it through the appropriate service.

### 1.9 Project Operation Log Rule
Every Project must have one Project Operation Log. The Project Operation Log records project-level evidence for: transformation runs; validation runs; analysis runs; recipe executions; recipe snapshot promotions; failed runs; cancelled runs.

Rules: the Project Operation Log is Project-owned; it is append-only; entries must not be edited, deleted or reordered; the Table Event Log is not used for Project execution evidence.

### 1.10 Module Boundary Rules
**Transformation.** Operates on a Project Dataset. Submits execution to the Transformation Engine. Creates one new output Dataset in V1. Writes Project Operation Log evidence. Does not create Recipes directly.

**Validation.** Runs a selected Validation Ruleset against a Project Dataset. Does not modify the Dataset. Produces evidence through the Validation result/report flow.

**Analysis.** Runs a selected Analysis Ruleset against a Project Dataset. Does not modify the Dataset. Produces evidence through the Analysis result/report flow.

**Recipe Manager.** Edits Reusable Recipe draft versions in Project context. Views Project Recipe Snapshots. Does not execute Recipes. Does not modify the Project Operation Log.

**Apply Recipe.** Applies the active Recipe Version inside Project context. Resolves Dataset bindings inside the Project. Creates one new output Dataset. Writes Project Operation Log evidence.

**Project Operation Log Viewer.** Read-only view of the Project Operation Log. No edit, delete or reorder actions.

### 1.11 Recipe Lineage Boundary
Correct lineage flow:

`Transformation execution → Project Operation Log evidence → selected output Dataset lineage → Project Recipe Snapshot → Duplicate → Reusable Recipe`

Hard rules:
- Project Workspace must not create Reusable Recipes directly.
- Project Workspace must not promote arbitrary disconnected log entries.
- Project Recipe Snapshot creation must route through Recipe Promotion.
- Reusable Recipe creation must route through Duplicate.

### 1.12 Project Context Rule
Project-scoped modules must receive `project_id`. Minimum runtime context:
```json
{
  "project_id": "PRJ-0001",
  "selected_dataset_id": "DS-0007",
  "selected_object_type": "dataset",
  "selected_object_id": "DS-0007"
}
```

Rules:
- `project_id` is mandatory for Project modules.
- `selected_dataset_id` is optional at shell level.
- Dataset-dependent modules must request or require Dataset selection.
- Project context is runtime UI context, not audit evidence.
- **Missing-reference resilience:** missing referenced objects must not prevent Project Workspace from opening unless required Project metadata or permissions are unavailable. An unavailable reference must be marked unavailable and its dependent actions disabled. Opening a Project must never modify the Project.

### 1.13 Disabled Action Rules

| Condition | Disabled Behaviour |
|---|---|
| Project archived | Editing and run actions disabled |
| No Project open | Project-scoped modules disabled |
| No Dataset selected | Dataset-dependent actions disabled or opened in selection-required state |
| Project Operation Log unavailable | Run-capable actions disabled |
| Engine unavailable | Run-capable actions disabled |
| Repository unavailable | Repository-dependent loading disabled |
| User lacks permission | Restricted actions disabled |

### 1.14 Developer Hard Rules
1. Project Workspace is the working container for project-scoped work.
2. Project owns Project Datasets, Project Operation Log and Project Recipe Snapshots.
3. Project references Imported Tables, Rulesets, Reusable Recipes and Reports; it does not own repository objects.
4. Imported Tables are not edited directly in Project Workspace.
5. Transformation, Validation and Analysis operate on Project Datasets.
6. Input Datasets must not be overwritten in V1.
7. Successful Transformation or Recipe execution creates one new output Dataset.
8. Project Operation Log is append-only and immutable.
9. Project Workspace must not edit Project Operation Log entries.
10. Project Workspace must not execute engines directly.
11. Project Workspace routes users to specialised modules.
12. Project Recipe Snapshot creation must use Recipe Promotion flow.
13. Reusable Recipe creation must use Duplicate flow.
14. Working state is not evidence until recorded by the appropriate log/report flow.
15. Project context is runtime UI context, not audit evidence.
16. Missing referenced objects must not block Project Workspace from opening unless required metadata or permissions are unavailable.

### 1.15 Acceptance Criteria
Implementation is complete when: the system can open an active Project Workspace by `project_id`; Project Workspace exposes Project Datasets; Project Workspace distinguishes Project-owned objects from referenced repository objects; Imported Tables are not edited directly from Project Workspace; Transformation, Validation and Analysis operate on Project Datasets; Transformation and Recipe execution create new output Datasets, not overwrites; a Project Operation Log exists for every Project; the Project Operation Log is append-only and read-only from the workspace; Project Recipe Snapshot creation routes through Recipe Promotion; Reusable Recipe creation routes through Duplicate; Project-scoped modules receive `project_id`; Dataset-dependent modules require or request Dataset selection; archived Projects disable editing and execution actions; Project Workspace routes actions but does not execute engines directly; a missing referenced object disables only its dependent actions without blocking the Project from opening.

### 1.16 Freeze Statement
The Project Workspace Master Contract defines the Project as the owning container for Project Datasets, working state and Project evidence, and as a router — never an executor — to Transformation, Validation, Analysis, Recipe and Reporting modules. Repository-owned objects (Imported Tables, Rulesets, Recipes, Reports) may be referenced but never owned or edited from within the Project Workspace.

---

## 2. Project Workspace UI Shell

### 2.1 Purpose
Defines the Project Workspace shell for DataSutra Nikti. The Project Workspace is the active Project container and navigation shell for project-scoped work. It provides shared context to modules such as: Transformation Manager; Validation Runner; Analysis Runner; Recipe Manager; Apply Recipe UI; Report Viewer; Project Operation Log Viewer. It does not execute engines directly.

### 2.2 Core Rule
Project Workspace = active Project shell + navigation + shared Project context.

The shell owns navigation and context. Specialised modules own authoring, validation, execution, reporting and log display.

### 2.3 Scope
**In Scope:** Project shell layout; Project header; left navigation; main work area; workspace tabs; selected Dataset context; module routing; right inspector; status bar; unsaved-state handling; disabled-action rules.

**Out of Scope:** Project creation wizard; Transformation Editor details; Validation Manager details; Analysis Manager details; Recipe Manager details; Apply Recipe UI details; Report layout; Operation Log internals; Table Repository design; Knowledge Repository design; engine internals.

### 2.4 Required Layout
Top Project Header; Left Project Navigation; Main Work Area; Right Inspector Panel; Bottom Status Bar.

Canonical shell:
```
┌──────────────────────────────────────────────────────────────┐
│ Project Header                                               │
├───────────────┬───────────────────────────────┬──────────────┤
│ Left Nav      │ Main Work Area / Tabs         │ Inspector    │
├───────────────┴───────────────────────────────┴──────────────┤
│ Status Bar                                                   │
└──────────────────────────────────────────────────────────────┘
```

### 2.5 Project Context Object
The shell must maintain this minimum context:
```json
{
  "project_id": "PRJ-0001",
  "project_name": "Customer Cleanup",
  "selected_object_type": "dataset",
  "selected_object_id": "DS-0007",
  "selected_dataset_id": "DS-0007",
  "active_module": "datasets"
}
```

Required: `project_id`, `project_name`, `active_module`.
Optional: `selected_object_type`, `selected_object_id`, `selected_dataset_id`.

Rules:
- Project-scoped modules must receive `project_id` from the shell.
- Dataset-dependent modules may require `selected_dataset_id`.
- If `selected_dataset_id` is missing, Dataset-dependent actions must open disabled or request Dataset selection.
- The Project Workspace context object is runtime UI context only; it must not be treated as Project evidence or written directly into the Project Operation Log.

### 2.6 Project Header
Shows: Project name; Project ID; Project state; last saved / last modified; selected Dataset, if any.

Allowed shell-level actions: Save Project State; Open Dataset; Open Transformation Manager; Open Validation; Open Analysis; Open Apply Recipe; Open Operation Log.

Rules: header actions route to modules; header actions must not execute engines directly; Dataset-dependent actions are disabled or opened in selection-required state when no Dataset is selected; repository-editing actions must not appear in the Project Header.

### 2.7 Left Project Navigation
Required navigation items: Overview; Datasets; Transformations; Validation; Analysis; Recipes; Reports; Operation Log; Exports. Optional: Project Settings.

Rules: navigation changes the visible workspace view; navigation must not execute any engine; navigation must not change object ownership; navigation must preserve unsaved-state warnings.

### 2.8 Main Work Area and Tabs
The Main Work Area hosts module screens. Allowed tab examples: Dataset worksheet (e.g. `Customer_Raw_DS`); Transformation Manager; Validation Results; Analysis Results; Recipe Manager; Report Viewer; Operation Log.

Rules: tabs are views inside one Project Workspace; tabs are not independent Projects; closing a tab must not delete the underlying object; a module tab must receive `project_id` from the shell; multiple Dataset tabs are allowed; only one tab is active at a time; unsaved tabs must show dirty-state indicators.

**Dataset Worksheet Tab Rule.** When multiple Project Datasets are opened, each Dataset must appear as a separate Dataset worksheet tab in the Main Work Area. Each Dataset worksheet tab displays one Project Dataset in grid/worksheet form. Only one Dataset worksheet tab is active at a time. Opening a Dataset creates or activates its worksheet tab. Closing a Dataset worksheet tab closes the view only; it must not delete, archive, modify or unload the underlying Project Dataset. Dataset worksheet tabs must receive `project_id` and `dataset_id` from the Project Workspace context. The `selected_dataset_id` must update when the user activates a Dataset worksheet tab. Dataset-dependent actions such as Transformation, Validation and Analysis must use the currently active `selected_dataset_id` unless the user explicitly selects another Dataset inside the target module.

### 2.9 Inspector Panel
The Inspector Panel shows read-only contextual metadata for the selected object. Minimum supported object types: Dataset; Recipe; Report; Operation Log entry.

Rules: the Inspector is read-mostly; it must not become a full editor; it must not execute engines; it must not expose Transformation Engine internals.

### 2.10 Dataset Context Rules
Datasets in the Project Workspace are Project Datasets.

Rules: Transformation, Validation and Analysis operate on Project Datasets; Imported Tables are not edited directly inside the Project Workspace; Imported Tables must be represented as Project Datasets before transformation; input Datasets must not be overwritten by shell actions; Transformation output creates a new Dataset.

Dataset-dependent routing:

| Action | Requires selected Dataset? |
|---|---|
| Open Transformation Manager | Yes, or open disabled until Dataset selected |
| Open Validation | Yes |
| Open Analysis | Yes |
| Open Apply Recipe | No — bindings are resolved inside Apply Recipe UI |
| Open Recipe Manager | No |
| Open Operation Log | No |
| Open Report Viewer | No, if `report_id` is supplied |

### 2.11 Module Routing Contracts
The Project Workspace maintains `selected_dataset_id` as its own selection context. `input_dataset_id` and `target_dataset_id` are execution/module parameters derived from `selected_dataset_id` only once a Dataset has actually been selected — the shell must not conflate the two.

**Transformation Manager.** Opens with:
```json
{ "project_id": "PRJ-0001" }
```
`input_dataset_id` is passed only once `selected_dataset_id` is set:
```json
{ "project_id": "PRJ-0001", "input_dataset_id": "DS-0007" }
```
If no Dataset is selected, Transformation Manager opens in disabled/selection-required state; operation authoring and run remain disabled until a Dataset is selected.

**Validation.** Pass:
```json
{ "project_id": "PRJ-0001", "target_dataset_id": "DS-0007" }
```

**Analysis.** Pass:
```json
{ "project_id": "PRJ-0001", "target_dataset_id": "DS-0007" }
```

**Recipe Manager.** Pass:
```json
{ "project_id": "PRJ-0001", "recipe_context_type": "project_snapshot_or_reusable_recipe" }
```

**Apply Recipe UI.** Pass:
```json
{ "project_id": "PRJ-0001", "recipe_version_id": "RCPV-0001-002" }
```
Dataset bindings are resolved inside Apply Recipe UI. Apply Recipe UI may open with `project_id` alone; it does not require an active Recipe Version to open, only to run (see §3.10 and §4.9).

**Operation Log Viewer.** Pass:
```json
{ "project_id": "PRJ-0001" }
```

### 2.12 Project Operation Log Access
The Project Workspace must provide access to the Project Operation Log.

Rules: the Operation Log is read-only from the shell; entries are append-only; the shell must not edit, delete or reorder log entries; Recipe Snapshot promotion must route to the Recipe Promotion flow.

The shell may show only summary status, such as: last operation status; latest transformation run; latest validation run; latest analysis run; latest recipe execution.

### 2.13 Unsaved-State Handling
The shell must track dirty state for open module tabs. Dirty states may include: unsaved Project metadata; unsaved Pending Transformation Plan; unsaved draft Recipe Version; unsaved report view configuration, if applicable.

Navigation rule: if navigation may discard unsaved work, prompt Save / Discard / Cancel. Closing-tab rule: closing a dirty tab must show the same prompt.

### 2.14 Disabled Action Rules

| Condition | Disabled Action |
|---|---|
| No active Project | All Project module actions |
| No selected Dataset | Transform / Validate / Analyse |
| No active Recipe Version | Apply Recipe execution flow |
| Project Operation Log unavailable | Run-capable module actions |
| Engine unavailable | Run-capable module actions |
| Repository unavailable | Recipe / Ruleset repository actions |
| Object archived | Edit / run unless restored |
| User lacks permission | Restricted action |
| Dirty tab | Navigation must prompt |

### 2.15 Status Bar
Show: Project state; selected Dataset; open tab count; repository status; engine status; last operation status; unsaved changes indicator.

Example: `Project: Customer Cleanup | Dataset: Customer_Raw_DS | Engine ready | Unsaved changes`

### 2.16 Error Handling

| Error | Required Handling |
|---|---|
| Project unavailable | Keep shell visible; block module actions |
| Dataset unavailable | Clear selected Dataset; disable Dataset-dependent actions |
| Module load failure | Keep shell open; show module error |
| Unsaved state on navigation | Save / Discard / Cancel prompt |
| Operation Log unavailable | Disable run-capable actions |
| Engine unavailable | Disable run-capable actions; allow viewing |
| Repository unavailable | Disable repository-dependent actions |
| Permission denied | Disable restricted actions; show message |

### 2.17 Developer Hard Rules
1. Project Workspace is the active Project shell.
2. Project Workspace must provide `project_id` to project-scoped modules.
3. Project Workspace routes actions; it does not execute engines directly.
4. Transformation Manager opens only inside Project Workspace.
5. Validation and Analysis run against Project Datasets.
6. Dataset actions operate on Project Datasets, not Imported Tables directly.
7. Project Workspace must not edit Project Operation Log entries.
8. Project Workspace must not modify Recipe definitions directly.
9. Project Workspace must preserve unsaved-state warnings.
10. Closing a tab must not delete the underlying object.
11. Navigation must not change object ownership.
12. Apply Recipe must route to Apply Recipe UI.
13. Recipe Snapshot promotion must route to Recipe Promotion flow.
14. Project Workspace must support multiple open Dataset worksheet tabs.
15. Each Dataset worksheet tab represents one Project Dataset.
16. Activating a Dataset worksheet tab updates `selected_dataset_id`.
17. Closing a Dataset worksheet tab must not delete or modify the Dataset.

### 2.18 Acceptance Criteria
Implementation is complete when: a user can open a Project Workspace; the workspace displays Project header, navigation, main work area, inspector and status bar; the workspace maintains an active `project_id`; a user can view and select Project Datasets; Dataset-dependent actions are disabled or request Dataset selection when no Dataset is selected; Transformation Manager receives `project_id` and, when available, `input_dataset_id`; Apply Recipe opens only through Project context; the Operation Log is accessible but read-only; the workspace does not execute transformations directly; the workspace preserves unsaved-state warnings; closing tabs does not delete underlying objects; navigation does not change object ownership; the shell routes users to Transformation, Validation, Analysis, Recipe, Report and Operation Log modules; a user can open multiple Project Datasets as separate worksheet tabs; switching worksheet tabs updates the active `selected_dataset_id`; closing a worksheet tab does not delete, archive or modify the Dataset.

### 2.19 Freeze Statement
The Project Workspace UI Shell owns navigation, layout and shared Project context — header, left navigation, tabbed main work area, inspector and status bar. It routes to specialised modules and never executes an engine itself. `selected_dataset_id` is the shell's own selection context; modules receive it only as their own `input_dataset_id` / `target_dataset_id` parameter once a Dataset is actually selected.

---

## 3. Project Object Panels

### 3.1 Purpose
Defines the Project Object Panels inside the DataSutra Nikti Project Workspace. Project Object Panels show project-owned objects and project-visible references. They allow users to select, inspect and route objects to the correct module. They are not full editors and must not execute engines directly.

### 3.2 Core Rule
Project Object Panels = project-scoped object lists + summaries + routing actions.

They must support: viewing an object list; selecting an object; showing an object summary; opening an object in the correct module; routing an action to the correct module; showing unavailable / archived / invalid state.

They must not: execute engines; edit evidence objects; change object ownership; bypass specialised managers; create evidence objects directly (panels route to the module/service that creates evidence — for example, the Reports Panel opens reports but the Report Engine creates them, the Operation Log Panel displays entries but the Project Operation Log service appends them, and the Recipes Panel routes to Promotion or Duplicate but never creates a Recipe object itself).

### 3.3 Scope
**In Scope:** Datasets Panel; Source Tables Panel; Transformations Panel; Validation Panel; Analysis Panel; Recipes Panel; Reports Panel; Operation Log Panel; Exports Panel.

**Out of Scope:** full Dataset grid; Transformation Editor; Validation Manager; Analysis Manager; Recipe Manager; Apply Recipe UI; Report Viewer design; Operation Log internals; repository screens; engine logic; Project Settings.

### 3.4 Common Panel Contract
Each panel must receive:
```json
{
  "project_id": "PRJ-0001",
  "selected_object_type": "dataset",
  "selected_object_id": "DS-0007",
  "selected_dataset_id": "DS-0007"
}
```

Required: `project_id`. Optional: `selected_object_type`, `selected_object_id`, `selected_dataset_id`.

Common structure: Panel Header; Search / Filter; Object List; Selection Summary; Action Bar; Status / Diagnostics.

Common rules: show Project-owned objects or Project-visible references only; route actions to modules; do not execute engines directly; do not edit Project Operation Log entries; do not change object ownership.

### 3.5 Datasets Panel
**Purpose:** list Project Datasets and route Dataset actions.

**Required Columns:** Dataset name, Dataset ID, state, source type, row count, column count, created at, last operation, lineage status.

**Allowed Routing Actions:** Open Dataset; Set Active Dataset; View Dataset Properties; View Lineage; Open Transformation Manager; Open Validation; Open Analysis; Open Apply Recipe UI; Open Related Reports; Open Related Operation Log Entries; Open Export Flow; Archive Dataset, if supported.

**Rules:** Datasets are Project working objects; Imported Tables are not edited here; the input Dataset must not be overwritten in V1; Transformation and Recipe execution create new output Datasets; archiving must not delete evidence or lineage.

### 3.6 Source Tables Panel
**Purpose:** show Imported Tables referenced by the Project.

**Required Columns:** Table name, Table ID, repository location, linked Dataset count, row count, column count, availability status, last loaded into Project.

**Allowed Routing Actions:** View Table Information; Load as Project Dataset; Show Linked Datasets; Open in Table Repository.

**Disallowed Actions:** Edit Table data; modify Table metadata from Project Workspace; run Transformation directly on a Table; promote a Table into a Recipe.

**Rules:** Imported Tables remain Table Repository objects. Loading a Table into a Project creates or references a Project Dataset. **Load semantics:** "Load as Project Dataset" creates or references a Project Dataset derived from the Imported Table — it must not modify the Imported Table, and it must not modify the Table Event Log except through normal Table-level events, if any. Table Event Log entries are not promotable into a Recipe.

### 3.7 Transformations Panel
**Purpose:** show Pending Transformation Plans and recent transformation runs.

**Required Sections:** Pending Transformation Plans; Recent Transformation Runs; Transformation Outputs.

**Required Columns (Pending Plans):** plan name, input Dataset, operation count, last modified, dirty state, validation status.

**Required Columns (Recent Runs):** run ID, input Dataset, output Dataset, status, started at, completed at, operation count.

**Allowed Routing Actions:** New Transformation Plan; Open Pending Plan; View Run Details; Open Output Dataset; Open Related Operation Log Entry; Route to Recipe Promotion for output Dataset lineage.

**Rules:** Pending Plans are working state, not evidence. Executed runs are evidenced in the Project Operation Log. The **Transformation Outputs** section shows only *committed final* output Datasets — intermediate runtime outputs must never appear in the Project Object Panels as normal Datasets. Only completed output Dataset lineage may be routed to Recipe Promotion. This panel must not create Recipes directly.

### 3.8 Validation Panel
**Purpose:** show Validation Ruleset references, validation runs and linked validation reports.

**Required Sections:** Referenced Validation Rulesets; Validation Runs; Validation Reports.

**Required Columns:** target Dataset, ruleset name, ruleset version, run status, failed rule count, report ID, executed at.

**Allowed Routing Actions:** Load Validation Ruleset; Open Run Validation; View Validation Result; Open Validation Report; Open Related Operation Log Entry.

**Rules:** Validation operates on Project Datasets; Validation must not modify Dataset data; Validation Rulesets remain Knowledge Repository objects; ruleset editing must route to the Validation Ruleset Manager.

### 3.9 Analysis Panel
**Purpose:** show Analysis Ruleset references, analysis runs and linked analysis reports.

**Required Sections:** Referenced Analysis Rulesets; Analysis Runs; Analysis Reports.

**Required Columns:** target Dataset, ruleset name, ruleset version, run status, procedure count, report ID, executed at.

**Allowed Routing Actions:** Load Analysis Ruleset; Open Run Analysis; View Analysis Result; Open Analysis Report; Open Related Operation Log Entry.

**Rules:** Analysis operates on Project Datasets; Analysis must not modify Dataset data; Analysis Rulesets remain Knowledge Repository objects; ruleset editing must route to the Analysis Ruleset Manager.

### 3.10 Recipes Panel
**Purpose:** show Recipe-related Project objects and references.

**Required Sections:** Project Recipe Snapshots; Reusable Recipe References; Recipe Executions.

**Project Recipe Snapshot Columns:** snapshot name, snapshot ID, source output Dataset, created at, created by, snapshot state.

**Reusable Recipe Reference Columns:** recipe name, recipe ID, version, version state, owner, loaded context.

**Allowed Routing Actions:** View Project Recipe Snapshot; Duplicate Snapshot to Reusable Recipe; Open Reusable Recipe in Recipe Manager; Open Apply Recipe UI; View Recipe Execution Log Entry.

**Disallowed Actions:** Edit Project Recipe Snapshot; execute a Project Recipe Snapshot as a reusable Recipe; create a Reusable Recipe directly from a Dataset; promote arbitrary log entries; edit a Knowledge Repository object directly in the panel.

**Rules:** Project Recipe Snapshots are Project-owned evidence. Reusable Recipes are Knowledge Repository-owned objects. Recipe execution happens only through Apply Recipe UI / Run Transformation. Recipe creation must follow Promotion → Snapshot → Duplicate.

### 3.11 Reports Panel
**Purpose:** show reports linked to the Project.

**Required Columns:** report name, report ID, report type, source object, source Dataset (if applicable), created at, status, repository reference.

**Allowed Routing Actions:** Open Report; View Source Object; Open Related Operation Log Entry; Open Export Flow; Open in Report Repository.

**Disallowed Actions:** Edit Report evidence; regenerate a report in place; delete report evidence; modify a Report object from the panel.

**Rules:** Reports are read-only from Project Object Panels. The Project stores report references. Report object rules belong to the Report Engine / Report Repository.

### 3.12 Operation Log Panel
**Purpose:** provide read-only access to the Project Operation Log.

**Required Columns:** timestamp, event type, object, status, actor, related Dataset, related report / recipe / ruleset.

**Allowed Routing Actions:** View Log Entry Details; Filter Log; Open Related Object; route completed output Dataset lineage to Recipe Promotion; Copy Log Entry ID.

**Disallowed Actions:** Edit Log Entry; delete Log Entry; reorder Log Entry; promote a Table Event Log entry; promote arbitrary disconnected entries.

**Rules:** the Project Operation Log is append-only and immutable. Only completed, deterministic output Dataset lineage may be routed to Recipe Promotion. Failed and cancelled entries remain evidence but are not promotable.

### 3.13 Exports Panel
**Purpose:** show Project export records and exported object references.

**Required Columns:** export name, export ID, source object, export type, created at, status, destination summary.

**Allowed Routing Actions:** View Export Record; Open Exported Object, if available; View Source Object; Open Related Operation Log Entry; Repeat Export, if supported.

**Rules:** export records are evidence/reference objects; export must not modify the source Dataset or source Report; the export flow owns export execution details.

### 3.14 Disabled Action Rules

| Condition | Disabled Action |
|---|---|
| Project archived | Edit and run-capable routing actions |
| Object archived | Edit / run-capable routing unless restored |
| Dataset missing | Dataset-dependent actions |
| Referenced repository object unavailable | Load / open referenced object |
| Project Operation Log unavailable | Run-capable actions and promotion |
| No active Recipe Version | Apply Recipe **run** is disabled — the Apply Recipe UI may still open in recipe-selection-required state |
| User lacks permission | Restricted action |
| Object locked by running engine | Edit / archive / delete-like actions |

### 3.15 Developer Hard Rules
1. Project Object Panels are routing and inspection panels.
2. Panels must receive `project_id` from Project Workspace.
3. Panels must not execute engines directly.
4. Panels must not edit Project Operation Log entries.
5. Panels must not change object ownership.
6. Panels must distinguish Project-owned objects from repository-owned references.
7. Dataset actions must operate on Project Datasets.
8. Source Tables remain Table Repository objects.
9. Recipe Snapshot creation must route to Recipe Promotion.
10. Reusable Recipe creation must route to Duplicate.
11. Reports open read-only from panels.
12. Operation Log opens read-only from panels.
13. Transformation, Validation, Analysis and Apply Recipe actions must route to their respective modules.
14. Export actions must route to Export flow.
15. Panels must not create evidence objects directly; they route to the module or service that creates evidence.

### 3.16 Acceptance Criteria
Implementation is complete when: Project Workspace exposes Datasets, Source Tables, Transformations, Validation, Analysis, Recipes, Reports, Operation Log and Exports panels; each panel receives and uses `project_id`; each panel distinguishes Project-owned objects from repository-owned references; a user can select objects and view summaries; the Datasets panel routes to Transformation, Validation, Analysis and Apply Recipe modules; the Source Tables panel does not edit Imported Tables; the Transformations panel separates Pending Plans from executed runs and shows only committed outputs in its Transformation Outputs section; the Transformations panel routes completed output Dataset lineage to Recipe Promotion; the Recipes panel separates Project Recipe Snapshots from Reusable Recipe references; the Reports panel opens reports read-only; the Operation Log panel is read-only; the Export panel routes export actions to the Export flow; no Project Object Panel executes an engine directly; no Project Object Panel changes object ownership or creates evidence objects directly.

### 3.17 Freeze Statement
Project Object Panels are inspection-and-routing surfaces only. They list Project-owned objects and Project-visible repository references, let the user select and inspect them, and route actions to the correct module or service — never executing an engine, editing evidence, or creating an evidence object themselves.

---

## 4. Project Context Rules

### 4.1 Purpose
Defines how Project context is created, passed, validated and cleared across Project Workspace modules. Applies to: Project Workspace; Project Object Panels; Transformation Manager; Validation Runner; Analysis Runner; Recipe Manager; Apply Recipe UI; Report Viewer; Project Operation Log Viewer; Export Flow.

### 4.2 Core Rule
`project_id` is mandatory for every Project-scoped module. `selected_dataset_id` is optional at shell level. Run-capable modules must validate required context before execution.

Project context is runtime UI/application context. It is not evidence and must not be written to the Project Operation Log unless a real auditable event occurs.

**Field boundary:** `selected_dataset_id` is the Project Workspace's own selection context. `input_dataset_id` (or a module's equivalent `target_dataset_id`) is an execution/module parameter *derived from* `selected_dataset_id` once a Dataset has actually been selected. The two must never be conflated: `project_id` alone is required to *open* a Dataset-dependent module; the derived dataset parameter is required only before *operation authoring or run*.

### 4.3 Scope
**In Scope:** Project context object; Dataset selection context; selected object context; repository object loading into Project context; module open requirements; run/action requirements; context validation; context clearing; disabled action rules.

**Out of Scope:** Project Workspace UI layout; Project Object Panel layout; Transformation Editor details; Validation / Analysis UI details; Recipe Manager UI details; Apply Recipe UI details; engine execution contracts; Project Operation Log entry schema.

### 4.4 Minimum Project Context Object
```json
{
  "project_id": "PRJ-0001",
  "project_name": "Customer Cleanup",
  "project_state": "active",
  "active_module": "datasets",
  "selected_dataset_id": "DS-0007",
  "selected_object_type": "dataset",
  "selected_object_id": "DS-0007"
}
```

Required: `project_id`, `project_name`, `project_state`, `active_module`.
Optional: `selected_dataset_id`, `selected_object_type`, `selected_object_id`.

Rules: `project_id` must remain stable while the Project Workspace is open; `selected_dataset_id` may change through user selection; `selected_object_id` may refer to any Project-owned object or Project-visible reference; changing selection must not change object ownership.

### 4.5 Project State Rules
Allowed Project states: `active`, `archived`.

| Project State | Behaviour |
|---|---|
| active | View, edit working state, route to modules, run-capable actions |
| archived | Read-only viewing only, unless restored |

Rules: an archived Project disables edit and run-capable actions; an archived Project may still open read-only Datasets, Reports, Recipes and Operation Log; restore belongs to Project Properties / administration.

### 4.6 Dataset Context Rules
Project modules operate on Project Datasets, not Imported Tables.

`Imported Table → Load into Project → Project Dataset`

Dataset context is **required** to run: Transformation; Validation; Analysis; Dataset-specific Export; Dataset-specific Report generation, if supported.

Dataset context is **not required** to open: Project Operation Log Viewer; Report Viewer, if `report_id` is supplied; Recipe Manager, if a Recipe or Snapshot is supplied; Apply Recipe UI's initial screen.

Rules: `selected_dataset_id` must belong to the current `project_id`. If `selected_dataset_id` is missing, Dataset-dependent actions open disabled or request Dataset selection. If `selected_dataset_id` points to an archived/unavailable Dataset, run-capable actions are disabled. The input Dataset must not be overwritten in V1.

### 4.7 Selected Object Context
Allowed `selected_object_type` values: `dataset`, `source_table_reference`, `pending_transformation_plan`, `transformation_run`, `validation_run`, `analysis_run`, `project_recipe_snapshot`, `reusable_recipe_reference`, `report`, `operation_log_entry`, `export_record`.

Rules: `selected_object_type` controls available actions; `selected_object_id` must match `selected_object_type`; selection may open properties or route to modules; selection must not execute engines; selection must not modify evidence.

### 4.8 Repository Object Loading Rules
Repository-owned objects may be loaded into Project context:

| Object | Source | Project-context use |
|---|---|---|
| Imported Table | Table Repository | Create/reference Project Dataset |
| Validation Ruleset | Knowledge Repository | Run Validation |
| Analysis Ruleset | Knowledge Repository | Run Analysis |
| Reusable Recipe | Knowledge Repository | Recipe Manager |
| Active Recipe Version | Knowledge Repository | Apply Recipe UI |
| Report | Report Repository | Report Viewer, read-only |

Rules: loading does not transfer ownership; repository objects remain owned by their repository; loaded repository objects must be edited only through their designated manager; Open and Load are separate actions.

### 4.9 Module Context Matrix

| Module | May Open With | Required Before Run / Action |
|---|---|---|
| Transformation Manager | `project_id` | `project_id`, `selected_dataset_id`, valid Pending Transformation Plan |
| Validation Runner | `project_id` | `project_id`, `selected_dataset_id`, `validation_ruleset_version_id` |
| Analysis Runner | `project_id` | `project_id`, `selected_dataset_id`, `analysis_ruleset_version_id` |
| Recipe Manager | `project_id`, Recipe or Snapshot reference | Draft Recipe Version for editing |
| Apply Recipe UI | `project_id` | `project_id`, active `recipe_version_id`, resolved Dataset bindings |
| Report Viewer | `report_id`; `project_id` when opened from Project | Read-only |
| Operation Log Viewer | `project_id` | Read-only |
| Export Flow | `project_id`, source object | Valid export target/profile |

Rules: modules may open in selection-required state; run-capable actions remain disabled until required context is complete. In particular, Apply Recipe UI may always open with `project_id` alone — the active Recipe Version and resolved bindings are required only to execute, never to open.

### 4.10 Context Validation Rules
Before routing to a module, validate: `project_id` exists; the Project is available; the Project state allows the requested action; the required Dataset exists, if needed; the required repository object exists, if needed; the object belongs to or is visible from the Project; the user has permission for the requested action.

If validation fails: do not execute the action; show a blocking diagnostic or disabled state; do not write a Project Operation Log entry unless a real auditable attempt occurred.

**Missing-reference handling:** a missing referenced object (Table, Ruleset, Recipe, Report) must not prevent the Project Workspace from opening unless required Project metadata or permissions are unavailable. Unavailable references must be marked unavailable and dependent actions disabled. Opening a Project must not modify the Project.

### 4.11 Context Clearing Rules
Clear `selected_dataset_id` when: the Project is closed; the Project is switched; the selected Dataset becomes unavailable; the selected Dataset is archived and hidden.

Clear `selected_object_id` when: the selected object becomes unavailable; the selected object is hidden by the current filter; the user switches to a module where the object type is invalid; the Project is closed.

Do not clear: `project_id` while the Project Workspace remains open; `project_operation_log_id` while the Project exists.

### 4.12 Evidence Context Rules
Evidence objects are read-only in Project context. Evidence object types: Project Operation Log; Project Recipe Snapshot; Generated Report; Export record, where treated as evidence/reference.

Rules: evidence objects may be opened, filtered, searched or referenced; evidence objects must not be edited, deleted, reordered or overwritten; a Project Recipe Snapshot may be duplicated, but not edited; the Project Operation Log may feed Recipe Promotion only through the approved Promotion flow.

### 4.13 Working-State Context Rules
Working state may be edited only through its owning module. Working-state examples: Project metadata; Pending Transformation Plan; draft Reusable Recipe Version opened in Project context; unsaved module state.

Rules: working state is not evidence; working state may show dirty-state indicators; working state must not be promoted or treated as completed work until committed through the correct service; navigation away from dirty working state must prompt Save / Discard / Cancel.

### 4.14 Disabled Action Rules

| Condition | Disabled Behaviour |
|---|---|
| No `project_id` | All Project-scoped actions disabled |
| Project archived | Edit and run-capable actions disabled |
| No `selected_dataset_id` | Transformation / Validation / Analysis run actions disabled |
| Selected Dataset unavailable | Dataset-dependent actions disabled |
| Required repository object unavailable | Load / run using that object disabled |
| Project Operation Log unavailable | Run-capable and promotion actions disabled |
| Engine unavailable | Run-capable actions disabled |
| Evidence object selected | Edit actions disabled |
| Draft / superseded / archived Recipe Version selected | Apply Recipe execution disabled |
| User lacks permission | Restricted actions disabled |
| Dirty working state | Navigation prompts Save / Discard / Cancel |

### 4.15 Developer Hard Rules
1. `project_id` is mandatory for every Project-scoped module.
2. `selected_dataset_id` is optional at shell level.
3. Dataset-dependent modules may open without a Dataset but must not run without one.
4. Project context is runtime UI context, not evidence.
5. Navigation must not change object ownership.
6. Loading repository objects into Project context must not change ownership.
7. Imported Tables must become Project Datasets before Project operations.
8. Evidence objects are always read-only.
9. Working state is editable only through its owning module.
10. Dirty working state must trigger Save / Discard / Cancel before destructive navigation.
11. The Project Operation Log must not be edited through context actions.
12. Recipe Promotion must use completed output Dataset lineage only.
13. Apply Recipe must execute only the active Recipe Version — draft, superseded and archived Recipe Versions must never execute; Apply Recipe UI may nonetheless open in recipe-selection-required state with `project_id` alone.
14. Project Workspace routes actions; it does not execute engines directly.
15. Context changes alone must not create Project Operation Log entries.
16. Missing referenced objects must not block the Project from opening unless required metadata or permissions are unavailable.

### 4.16 Acceptance Criteria
Implementation is complete when: Project Workspace creates and maintains a valid Project context object; every Project-scoped module receives `project_id`; Dataset-dependent modules can open in selection-required state; Dataset-dependent modules cannot run without a valid `selected_dataset_id`; Project Dataset selection controls available Dataset actions; repository objects can be loaded into Project context without ownership transfer; evidence objects open read-only; working state shows dirty-state indicators; dirty navigation triggers Save / Discard / Cancel; archived Projects disable edit and run-capable actions; missing repository objects disable dependent actions without blocking the Project from opening; a missing Project Operation Log disables run-capable and promotion actions; Recipe execution is disabled for draft, superseded or archived Recipe Versions while Apply Recipe UI can still open; context changes do not write Project Operation Log entries; navigation and selection never execute engines directly.

### 4.17 Freeze Statement
Project context is runtime UI/application state, never evidence. `project_id` is mandatory to open any Project-scoped module; `selected_dataset_id` is the shell's own optional selection state; a module's own `input_dataset_id`/`target_dataset_id`, and an active Recipe Version with resolved bindings, are required only before run/execution, never before open. Missing references degrade gracefully rather than blocking the Project from opening.

---

## 5. Project Operation Log Integration

### 5.1 Purpose
Defines how Project Workspace modules append to and read from the Project Operation Log. The Project Operation Log is: Project-owned; append-only; immutable; read-only from UI; the evidence source for Project execution history; the lineage source for Recipe Promotion. It is not a workflow editor and not a result store.

### 5.2 Core Rule
The Project Operation Log records Project execution evidence and lineage. Modules append through the Project Operation Log service. Modules must not directly edit log storage. Context changes, navigation and object-selection changes are not logged.

### 5.3 Scope
**In Scope:** Project Operation Log ownership; append rules; minimum log entry envelope; module integration points; transformation run logging; operation-level transformation lineage; validation/analysis execution references; recipe execution references; recipe promotion references; read-only access rules; failure handling.

**Out of Scope:** Table Event Log design; Operation Log Viewer UI detail; report content; engine internals; storage technology; digital signatures; retention policy; tamper-proof ledger; enterprise governance workflow.

### 5.4 Ownership and Mutability

| Item | Rule |
|---|---|
| Owner | Project — one log per Project |
| Editable | No |
| Deletable | No |
| Reorderable | No |
| Append-only | Yes |
| Search/filter | Yes |
| Recipe promotion source | Transformation lineage only |

Rules: each Project must have exactly one Project Operation Log; existing log entries must never be edited; corrections must be appended as new entries.

### 5.5 Minimum Log Entry Envelope
All entries must use this common envelope:
```json
{
  "log_entry_id": "POLE-0001",
  "project_operation_log_id": "POL-0001",
  "project_id": "PRJ-0001",
  "event_type": "transformation_run_completed",
  "event_category": "transformation",
  "occurred_at": "2026-07-10T10:15:00Z",
  "actor_id": "current_user",
  "source_module": "transformation_manager",
  "target_object_type": "dataset",
  "target_object_id": "DS-0007",
  "status": "completed",
  "summary": "Transformation run completed.",
  "related_object_refs": [],
  "diagnostic_refs": [],
  "entry_hash": "sha256:..."
}
```

Required fields: `log_entry_id`, `project_operation_log_id`, `project_id`, `event_type`, `event_category`, `occurred_at`, `actor_id`, `source_module`, `status`, `summary`, `entry_hash`.

Optional fields depend on event type: `execution_id`, `input_dataset_id`, `output_dataset_id`, `ruleset_id`, `ruleset_version_id`, `recipe_id`, `recipe_version_id`, `report_id`, `project_recipe_snapshot_id`, `related_object_refs`, `diagnostic_refs`.

**Standard reference object shape.** Use specific top-level fields (`input_dataset_id`, `output_dataset_id`, `recipe_version_id`, `report_id`, etc.) for common execution references. Use `related_object_refs` only for additional linked objects, each shaped as:
```json
{ "object_type": "dataset", "object_id": "DS-0007", "role": "input" }
```

### 5.6 V1 Event Categories
Allowed V1 categories: `project_metadata`, `dataset_metadata`, `transformation`, `validation`, `analysis`, `recipe_execution`, `recipe_promotion`, `report_generation`, `export`, `system`.

Rules: do not log navigation; do not log tab changes; do not log object-selection changes; do not log disabled-button states; log submitted execution attempts; log successful metadata saves only where audit is required.

### 5.7 Status Values
Allowed status values: `started`, `completed`, `completed_with_warnings`, `failed`, `cancelled`, `blocked`.

Rules: `started` is used for long-running operations. `blocked` is used **only** after a user submits an auditable request and the system accepts it for processing but cannot proceed — never for ordinary disabled UI buttons, a missing selection before submit, or a simple validation message. Ordinary UI validation failure before submit is not a log event.

### 5.8 Append Service Contract
Modules must append through a Project Operation Log service. Minimum service behaviour: validate required fields; assign `log_entry_id`; assign `occurred_at` if not supplied; calculate `entry_hash`; append entry; return append status.

Append result:
```json
{
  "append_status": "completed",
  "log_entry_id": "POLE-0001",
  "entry_hash": "sha256:...",
  "diagnostics": []
}
```

Allowed append statuses: `completed`, `failed`, `blocked`.

Rules: no update-existing-entry operation; no delete-existing-entry operation; no reorder-existing-entry operation.

### 5.9 Module Integration Points

| Module / Service | Log When |
|---|---|
| Project Properties | Project metadata save completes |
| Dataset Properties | Permitted Dataset metadata save completes |
| Transformation Manager / Runtime | Transformation run starts, completes, fails or is cancelled |
| Transformation Runtime | Operation-level lineage is produced |
| Validation Runner | Validation run starts, completes, fails or is cancelled |
| Analysis Runner | Analysis run starts, completes, fails or is cancelled |
| Apply Recipe / Run Transformation | Recipe execution starts, completes, fails or is cancelled |
| Recipe Promotion | Project Recipe Snapshot is created, or accepted promotion fails |
| Report Engine integration | Report is registered, or accepted report generation fails |
| Export Flow | Export completes, fails or is cancelled |

Rules: the initiating module may request an append; the log service performs the append; modules must not mutate log storage directly.

### 5.10 Transformation Run Entries
Transformation runs must write run-level entries.

**Start Entry:**
```json
{
  "event_type": "transformation_run_started",
  "event_category": "transformation",
  "execution_id": "TRRUN-0001",
  "input_dataset_id": "DS-0007",
  "status": "started"
}
```

**Completion Entry:**
```json
{
  "event_type": "transformation_run_completed",
  "event_category": "transformation",
  "execution_id": "TRRUN-0001",
  "input_dataset_id": "DS-0007",
  "output_dataset_id": "DS-0012",
  "status": "completed"
}
```

**Failure Entry:**
```json
{
  "event_type": "transformation_run_failed",
  "event_category": "transformation",
  "execution_id": "TRRUN-0001",
  "input_dataset_id": "DS-0007",
  "failed_operation_instance_id": "TROP-0004",
  "status": "failed",
  "failure_reason": "missing_required_column"
}
```

**Completion rule:** a successful transformation run is complete only when (1) the output Dataset is committed and (2) the completion log entry is appended. If completion logging fails, do not report the run as completed. This evidence-safe completion rule applies consistently wherever an execution sequence is described (see also §6.10).

### 5.11 Transformation Operation Lineage
Operation-level lineage is required for completed transformation operations. Minimum lineage entry:
```json
{
  "log_entry_id": "POLE-0101",
  "project_operation_log_id": "POL-0001",
  "project_id": "PRJ-0001",
  "event_type": "transformation_operation_completed",
  "event_category": "transformation",
  "execution_id": "TRRUN-0001",
  "operation_instance_id": "TROP-0004",
  "operation_order": 40,
  "operation_type": "rename_column",
  "operation_catalogue_id": "TR-001",
  "input_dataset_id": "DS-0007",
  "output_dataset_id": "DS-TEMP-0004",
  "target_columns": ["cust_name"],
  "parameters": {
    "old_name": "cust_name",
    "new_name": "customer_name"
  },
  "expression": null,
  "status": "completed",
  "deterministic": true,
  "replayable": true,
  "operation_hash": "sha256:...",
  "occurred_at": "2026-07-10T10:12:00Z",
  "actor_id": "current_user",
  "entry_hash": "sha256:..."
}
```

Rules: operation lineage must be sufficient to replay the operation; operation parameters and expressions may be stored when required for replay; do not store row-level data values or full transformed data; intermediate output IDs may be internal lineage references; only the final run output becomes a normal Project Dataset.

### 5.12 Promotable Lineage Rules
A transformation operation entry is promotable only when: `event_category = transformation`; `event_type = transformation_operation_completed`; `status = completed`; `deterministic = true`; `replayable = true`; `operation_catalogue_id` exists; parameters are complete; input/output lineage is recorded; the entry belongs to the lineage of the selected `output_dataset_id`.

Never promotable: failed entries; cancelled entries; blocked entries; validation entries; analysis entries; report entries; export entries; metadata entries; manual notes; Table Event Log entries; arbitrary disconnected log entries.

Hard rule: Recipe Promotion must derive eligible entries from the lineage of one selected `output_dataset_id`.

### 5.13 Validation and Analysis Entries
Validation and Analysis log entries store execution references only. Minimum fields: `execution_id`, `target_dataset_id`, `ruleset_id`, `ruleset_version_id`, `execution_status`, `started_at`, `completed_at`, `report_id` (if generated), `diagnostic_refs`.

Rules: Validation and Analysis must not modify Dataset data; do not store full validation or analysis result payloads in the Project Operation Log; store `report_id` or a result reference where applicable.

### 5.14 Recipe Execution Entries
Recipe execution entries must store: `execution_id`, `recipe_id`, `recipe_version_id`, `input_binding_summary`, `output_dataset_id` (if completed), `execution_status`, `started_at`, `completed_at`, `diagnostic_refs`.

Rules: Recipe execution must reference the exact `recipe_version_id`; only the active Recipe Version may execute; successful Recipe execution creates one new output Dataset; do not store the full Recipe payload in the log.

### 5.15 Recipe Promotion Entries
When Recipe Promotion creates a Project Recipe Snapshot, log: `promotion_request_id`, `project_recipe_snapshot_id`, `source_output_dataset_id`, `source_log_entry_ids`, `snapshot_hash`, `promotion_status`, `created_at`, `created_by`.

Rules: promotion must not modify previous log entries; promotion must not copy the full Project Operation Log into the snapshot; promotion failure must not create a partial Project Recipe Snapshot.

### 5.16 Data Exclusion Rules
Project Operation Log entries must not store: Dataset data values; Table data values; row-level output values; full transformed tables; full reports; credentials; connection strings; local absolute file paths; temporary UI state; screen layout; unsaved working state.

Allowed: object IDs; version IDs; Dataset IDs; operation parameters required for replay; expressions required for replay; hashes; counts; statuses; timestamps; actor IDs; diagnostic references; report IDs; package/export IDs.

**Parameters vs. data values.** Transformation parameter values may be stored only when they are required to replay the operation. Do not store sampled row values, preview values or full data extracts as log content. Secrets, credentials and connection strings must never be stored as operation parameters. Example: storing a filter parameter `status = "active"` is allowed; storing copied row samples showing customer records is not.

### 5.17 Failure Handling

| Failure | Required Handling |
|---|---|
| Log unavailable before execution | Do not start run-capable operation |
| Start entry append fails | Do not start execution |
| Operation-lineage append fails | Mark run failed; lineage not promotable |
| Completion entry append fails | Do not report completed |
| Failure entry append fails | Show log failure warning in runtime result |
| Metadata log append fails after save | Show warning; save may remain completed if policy allows |
| Promotion log append fails | Do not report promotion as fully completed |
| Export log append fails | Do not report export as fully completed |

### 5.18 Read Access Rules
The Project Operation Log may be: viewed; searched; filtered; opened from a related object; referenced by reports; used by Recipe Promotion.

The Project Operation Log may not be: edited; deleted; reordered; manually marked promotable; manually assembled into a Recipe; used to alter Dataset data.

### 5.19 Developer Hard Rules
1. Every Project has exactly one Project Operation Log.
2. The Project Operation Log is Project-owned.
3. The Project Operation Log is append-only and immutable.
4. Modules append only through the Project Operation Log service.
5. Modules must not directly mutate log storage.
6. Context changes alone must not create log entries.
7. Run-capable operations must not start if the log is unavailable.
8. Transformation runs must record operation-level lineage.
9. Only completed deterministic transformation lineage is promotable.
10. Recipe Promotion must use one selected `output_dataset_id`'s lineage.
11. Failed and cancelled entries remain evidence but are not promotable.
12. The Table Event Log is never promotable into a Recipe.
13. Logs must not store Dataset values, Table values, credentials or full reports.
14. The Project Operation Log Viewer is read-only.
15. Corrections are new entries, never edits to old entries.

### 5.20 Acceptance Criteria
Implementation is complete when: every Project has one Project Operation Log; entries can be appended but not edited, deleted or reordered; Project modules append through the Project Operation Log service; transformation runs write start, operation-level lineage and completion/failure/cancellation entries; validation and analysis runs write execution reference entries; recipe executions write exact `recipe_version_id` references; recipe promotion writes snapshot creation references; run-capable operations are blocked when the log is unavailable before execution; successful transformation completion requires output Dataset commit plus completion log entry; only completed deterministic transformation lineage can be routed to Recipe Promotion; failed and cancelled entries are visible as evidence but not promotable; log entries do not store Dataset values, Table values, credentials or full reports; the Project Operation Log opens read-only from Project Workspace.

### 5.21 Freeze Statement
The Project Operation Log is the single, append-only, immutable evidence and lineage source for a Project. Modules append to it only through its service, never directly; it stores references and replay-sufficient metadata, never raw data values, credentials, or full reports; and only completed, deterministic transformation lineage tied to one selected output Dataset is ever eligible for Recipe Promotion.

---

## 6. Project Workspace + Transformation Manager Shared Contract

### 6.1 Purpose
Defines the boundary between: Project Workspace; Transformation Manager; Transformation Engine; Dataset Service; Project Operation Log; Recipe Promotion.

This contract defines where transformation authoring happens, where execution happens, how output Datasets are created, and how transformation evidence later supports Recipe promotion.

### 6.2 Core Boundary
- **Project Workspace** = active Project container and navigation context.
- **Transformation Manager** = Project-context UI for creating a Pending Transformation Plan.
- **Transformation Engine** = executes the Pending Transformation Plan.
- **Dataset Service** = commits the final output Dataset.
- **Project Operation Log** = immutable evidence of run attempts and operation-level lineage.
- **Recipe Promotion** = later derives a Project Recipe Snapshot from completed output Dataset lineage.

Hard rule: Transformation Manager exists only inside Project Workspace in V1.

### 6.3 Scope
**In Scope:** Project context requirement; Dataset context requirement; Pending Transformation Plan boundary; transformation execution handoff; output Dataset creation rule; Project Operation Log evidence rule; operation-level lineage requirement; Recipe promotion linkage.

**Out of Scope:** full Project Workspace UI layout; full Transformation Editor UI; Transformation Object Model; Transformation Operation Catalogue; Transformation Engine internals; Recipe Manager UI; Apply Recipe UI; report design; Validation / Analysis design.

### 6.4 Responsibility Split

| Area | Owner | Responsibility |
|---|---|---|
| Active Project | Project Workspace | Maintains active `project_id` |
| Dataset selection | Project Workspace | Provides selected input Dataset |
| Pending Transformation Plan | Transformation Manager | Adds, edits, deletes, disables and reorders operations before execution |
| Plan diagnostics | Transformation Manager | Checks operation definitions and schema compatibility before run |
| Run request | Transformation Manager | Submits plan for execution |
| Execution | Transformation Engine | Executes operations |
| Final output commit | Dataset Service | Creates one new output Dataset in the Project |
| Evidence | Project Operation Log | Records run attempt, outcome and operation-level lineage |
| Recipe Snapshot creation | Recipe Promotion flow | Uses completed output Dataset lineage later |

### 6.5 Project Workspace Responsibilities
Project Workspace must provide: active `project_id`; Project Dataset list; selected input Dataset; entry point to Transformation Manager; entry point to Project Operation Log; entry point to Recipe Promotion; entry point to Apply Recipe UI.

Project Workspace must not: execute transformation logic; edit transformation operation parameters directly; modify Project Operation Log entries; create Project Recipe Snapshots outside the Recipe Promotion flow; modify Recipe definitions.

### 6.6 Transformation Manager Responsibilities
Transformation Manager must provide: selected input Dataset context; the Pending Transformation Plan; an operation editor; operation diagnostics; schema/parameter checks; output Dataset name; run request submission; execution status display.

`project_id` alone is required to open Transformation Manager. `input_dataset_id` is required only before operation authoring or run (see §4.2 and §2.11).

Transformation Manager may edit only the Pending Transformation Plan. Allowed before execution: add operation; edit operation; delete operation; reorder operation; enable / disable operation; validate pending plan; submit run request.

Transformation Manager must not: edit committed Project Operation Log entries; edit completed transformation lineage; modify Imported Table data; overwrite the input Dataset; create a Recipe directly; duplicate a Recipe; execute a Reusable Recipe; edit a Reusable Recipe; generate a Transformation Report directly.

### 6.7 Dataset Rule
Transformations operate on Project Datasets. Imported Tables must first be represented inside a Project as a Dataset before transformation.

V1 execution is non-destructive: the input Dataset remains unchanged; a successful transformation creates one new output Dataset. Project Dataset metadata may be edited where permitted, but Dataset data content must not be mutated in place, and Dataset identity and lineage must be preserved (see §1.7).

Allowed V1 commit mode: `create_new_dataset`.

Not allowed in V1: overwrite the input Dataset; mutate the Dataset in place; modify Imported Table data; write directly to the Table Repository.

### 6.8 Pending Transformation Plan
A Pending Transformation Plan is an editable, pre-execution working object inside the Transformation Manager. It contains: `input_dataset_id`; ordered transformation operations; enabled/disabled state; operation parameters; operation expressions, if applicable; target columns; diagnostics; output Dataset name.

Rules: the Pending Transformation Plan is editable before execution; it is not Project Operation Log evidence; it is not a Recipe; it is not reusable outside the current Project.

Once submitted, the executed operation definitions must be captured in Project Operation Log evidence. A Pending Transformation Plan may be saved as part of Project working state, but it is not evidence until executed and recorded in the Project Operation Log.

### 6.9 Pending Operations vs Committed Evidence
Pending Transformation Plan = editable working definition. Project Operation Log entries = immutable execution evidence.

Hard rules: editing a Pending Transformation Plan must never alter previous Project Operation Log entries; re-running a modified plan creates a new run and new Project Operation Log evidence; previous runs remain unchanged.

### 6.10 Execution Boundary
The authoritative execution sequence is:

1. Transformation Manager submits the run request.
2. The Project Operation Log service appends a run-started entry.
3. The Transformation Engine executes operations.
4. The Dataset Service commits the final output Dataset.
5. The Project Operation Log service appends the completion / failure / cancellation entry.

Transformation Manager must not directly write output Dataset data. Transformation Manager must not directly mutate Project Operation Log entries.

**Evidence-Safe Completion Rule** (applied consistently throughout this contract and in Chapter 5): a transformation run is completed only when (1) the final output Dataset is committed, and (2) the Project Operation Log completion entry is appended.

### 6.11 Minimum Transformation Run Request
Transformation Manager must submit:
```json
{
  "transformation_run_request_id": "TRRUN-0001",
  "project_id": "PRJ-0001",
  "input_dataset_id": "DS-0007",
  "requested_by": "current_user",
  "requested_at": "2026-07-10T10:10:00Z",
  "operations": [],
  "execution_options": {
    "commit_mode": "create_new_dataset",
    "output_dataset_name": "Customer Cleanup Output"
  }
}
```

Required fields: `transformation_run_request_id`, `project_id`, `input_dataset_id`, `requested_by`, `requested_at`, `operations`, `execution_options.commit_mode`, `execution_options.output_dataset_name`.

Detailed operation schema belongs to the Transformation Object Model chapter (out of scope here).

### 6.12 Project Operation Log Requirement
Every transformation run attempt must write Project Operation Log evidence. The Project Operation Log must record: run started; operation-level lineage; run completed; run failed; run cancelled.

Minimum operation-level lineage for each executed operation: `transformation_run_id`, `operation_instance_id`, operation type, operation catalogue ID, operation order, input Dataset ID or intermediate input reference, output Dataset ID or intermediate output reference, parameters, expression (if applicable), target columns, operation status, operation hash, timestamp, actor.

Rules: only completed deterministic operation entries may later be used for Recipe promotion; failed and cancelled operation entries remain audit evidence but are not promotable; the Project Operation Log is append-only, Project-owned and immutable.

### 6.13 Intermediate Output Rule
Multi-step transformation runs may create intermediate runtime outputs.

Rules: intermediate outputs are internal runtime artifacts; intermediate outputs must not appear as normal Project Datasets; only the final committed output becomes a Project Dataset; the Project Operation Log may reference intermediate output IDs for lineage.

V1 user-visible result: one committed output Dataset.

### 6.14 Evidence-Safe Completion Rule
A transformation run is completed only when both are true: (1) the final output Dataset is committed, and (2) the Project Operation Log completion entry is written.

If either fails: do not report the run as completed; do not expose the output as a completed Dataset; record failure where possible.

### 6.15 Transformation-to-Recipe Linkage
Transformation Manager does not create Recipes. Correct flow:

`Transformation Manager submits run → Transformation Engine executes → Project Operation Log records completed operation lineage → Recipe Promotion derives lineage for selected output Dataset → Project Recipe Snapshot is created → Duplicate creates Reusable Recipe`

Hard rule: Recipe creation must not happen directly from Transformation Manager. Transformation Manager's role is to produce deterministic, replayable transformation evidence.

### 6.16 Shared Context Object
Project Workspace must pass:
```json
{
  "project_id": "PRJ-0001",
  "input_dataset_id": "DS-0007",
  "opened_by": "current_user",
  "opened_at": "2026-07-10T10:00:00Z"
}
```

Required: `project_id`. `input_dataset_id` is passed only once a Dataset has been selected in Project Workspace (see §4.2).

If `project_id` is missing: do not open Transformation Manager; ask the user to open or create a Project first.

If `input_dataset_id` is missing: open Transformation Manager in disabled state; require Dataset selection before operation authoring or run.

### 6.17 Disabled Action Rules

| Condition | Disabled Action |
|---|---|
| No active Project | Open Transformation Manager |
| No selected Dataset | Add operation / Run |
| No pending operations | Run |
| Blocking diagnostics exist | Run |
| Output Dataset name missing | Run |
| Output Dataset name conflicts | Run |
| Transformation is running | Edit Pending Transformation Plan |
| Project Operation Log unavailable | Start execution |
| Transformation Engine unavailable | Run |

### 6.18 Error Handling

| Error | Required Handling |
|---|---|
| Project unavailable | Block Transformation Manager |
| Dataset unavailable | Block operation authoring and run |
| Operation invalid | Block run |
| Output name conflict | Require rename |
| Transformation Engine unavailable | Block run |
| Project Operation Log unavailable before run | Do not start execution |
| Runtime operation failure | Stop run; record failed attempt |
| User cancellation | Stop run; record cancelled attempt |
| Output commit failure | Do not expose completed output Dataset |
| Completion log failure | Do not report run as completed |

### 6.19 Developer Hard Rules
1. Transformation Manager is Project-scoped.
2. Transformation Manager requires `project_id`.
3. Transformations operate on Project Datasets, not Imported Tables directly.
4. Transformation Manager edits only Pending Transformation Plans.
5. Pending Transformation Plans are not Recipes.
6. Pending Transformation Plans are not Project Operation Log evidence.
7. Committed Project Operation Log entries are immutable.
8. The input Dataset must not be overwritten in V1.
9. A successful transformation creates one new output Dataset.
10. Intermediate outputs are internal runtime artifacts.
11. Every run attempt writes Project Operation Log evidence, beginning with a run-started entry appended before the Transformation Engine executes.
12. The Project Operation Log must capture operation-level lineage.
13. Only completed deterministic operation entries are promotable.
14. Failed and cancelled entries are audit evidence only.
15. Transformation Manager must not edit the Project Operation Log.
16. Transformation Manager must not create Recipes directly.
17. Recipe Promotion uses completed output Dataset lineage later.
18. Transformation execution belongs to the Transformation Engine.
19. The Table Event Log is not used for transformation execution evidence.

### 6.20 Acceptance Criteria
Implementation is complete when: Transformation Manager opens only inside a Project; Transformation Manager receives `project_id`; a user can select a Project Dataset as input; a user can create a Pending Transformation Plan; a user can edit the Pending Transformation Plan before execution; a user cannot edit committed Project Operation Log entries; a user cannot run without valid Project and Dataset context; a successful transformation creates one new output Dataset; the input Dataset remains unchanged; intermediate outputs are not shown as normal Project Datasets; completed, failed and cancelled run attempts are recorded, beginning with a run-started entry; completed operation-level lineage is recorded in the Project Operation Log; failed and cancelled operation entries are not promotable; Transformation Manager does not create Project Recipe Snapshots directly; completed output Dataset lineage can later be promoted through Recipe Promotion.

### 6.21 Freeze Statement
The Project Workspace + Transformation Manager Shared Contract is a boundary contract, not a replacement for the Project Workspace Master Contract. Transformation Manager is Project-scoped, edits only Pending Transformation Plans, and hands execution to the Transformation Engine; the Dataset Service commits exactly one new output Dataset per successful run; and the Project Operation Log — appended to before execution begins and again on completion — is the sole, immutable evidence source that later feeds Recipe Promotion.

---

## 7. The 25-Rule Final Freeze

This consolidated rule block is authoritative across every chapter above. Where any chapter's wording could be read more loosely, these 25 rules govern.

1. Project Workspace is the active Project container and router.
2. Project Workspace does not execute engines directly.
3. Project Workspace provides `project_id` to Project-scoped modules.
4. `selected_dataset_id` is optional at shell level.
5. Dataset-dependent modules may open in selection-required state.
6. Run-capable actions require complete context.
7. Project modules operate on Project Datasets, not Imported Tables directly.
8. Imported Tables remain Table Repository objects.
9. Project Datasets belong to exactly one Project.
10. Input Datasets are not overwritten in V1.
11. Transformation and Recipe execution create one new output Dataset.
12. Pending Transformation Plans are working state, not evidence.
13. Working state is not evidence until recorded through the correct service.
14. Project Operation Log is Project-owned, append-only and immutable.
15. Modules append through the Project Operation Log service only.
16. Project Operation Log stores references and replay metadata, not full results.
17. Transformation operation-level lineage is required for Recipe Promotion.
18. Recipe Promotion uses completed deterministic lineage of one selected `output_dataset_id`.
19. Project Workspace must not promote arbitrary disconnected log entries.
20. Project Recipe Snapshot creation routes through Recipe Promotion.
21. Reusable Recipe creation routes through Duplicate.
22. Evidence objects open read-only.
23. Object Panels inspect and route; they do not execute, edit evidence or change ownership.
24. Navigation, selection and context changes alone do not create Project Operation Log entries.
25. Missing referenced objects should degrade gracefully unless required Project metadata is unavailable.

---

## Final Implementation Doctrine

The Project Workspace design is sound and aligned with the Nikti architecture: Project Workspace is a routing/container shell; Project Datasets are the working objects; the Project Operation Log is immutable evidence; and Recipe Promotion depends solely on completed output-Dataset lineage. Transformation Manager stays Project-scoped, edits only Pending Transformation Plans, and never creates Recipes directly.

1. Project Workspace owns Project Datasets, working state and Project evidence, and routes — but never executes — users into Transformation, Validation, Analysis, Recipe and Reporting modules.
2. `project_id` is mandatory everywhere; `selected_dataset_id`/`input_dataset_id` are distinct, and a module may open on `project_id` alone while requiring the Dataset (or, for Apply Recipe, the active Recipe Version and resolved bindings) only before it runs.
3. A transformation, validation, analysis or recipe run is evidenced only through the Project Operation Log, appended to via its service alone, and a transformation run is not "completed" until both its output Dataset and its completion log entry are committed.
4. Only completed, deterministic, replayable transformation lineage tied to one selected output Dataset may ever be promoted, through Recipe Promotion, into a Project Recipe Snapshot and — via Duplicate — a Reusable Recipe.
5. Repository-owned objects (Imported Tables, Rulesets, Recipes, Reports) may be referenced and loaded into Project context without ever transferring ownership or becoming editable outside their designated manager.
6. This document, incorporating all 16 audit amendments and the 25-rule freeze above, is tight enough to stand as the frozen Project Workspace Design v1.0.
