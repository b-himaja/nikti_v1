// INV-022: UI components call these typed wrappers, never Tauri's raw
// `invoke` and never an engine/repository directly. INV-023: each wrapper
// here is the one canonical entry point for its action — every menu item,
// button, or shortcut that performs it calls the same function.
//
// No real request/response shapes are implemented yet — these mirror the
// nikti-core command signatures (crates/nikti-core/src/commands/commands.rs)
// so the frontend and backend command sets stay in lockstep, but the actual
// domain payload types land alongside the real command implementations.

import { invoke } from "@tauri-apps/api/core";

export type ComputeBackend =
  | { Native: null }
  | { Python: { status: PythonSidecarStatus } };

export type PythonSidecarStatus =
  | { Ready: { python_env_hash: string } }
  | { Unavailable: { reason: string } };

// Mirrors nikti_core::types::TransformationOperation
// (crates/nikti-core/src/types/transformation_operation.rs) field-for-field,
// in serde's default externally-tagged shape — kept in lockstep per
// INV-023, same as the rest of this file.
export type ScalarValue =
  | { Null: null }
  | { Bool: boolean }
  | { Int: number }
  | { Float: number }
  | { Str: string };

export type TransformationOperation =
  | { DeriveColumn: { output_col: string; formula: string; overwrite: boolean } }
  | {
      RecodeColumn: {
        column: string;
        mapping: [string, string][];
        default: string | null;
        output_col: string | null;
      };
    }
  | { RenameColumns: { mapping: [string, string][] } }
  | { ReorderColumns: { column_order: string[] } }
  | { DropColumns: { columns: string[] } }
  | { CopyColumn: { column: string; output_col: string } }
  | { CoalesceColumns: { columns: string[]; output_col: string } }
  | { GenerateRowNumber: { output_col: string | null; start: number } }
  | { GenerateUuid: { output_col: string | null; seed: number | null } }
  | { NullStandardise: { columns: string[]; null_variants: string[] | null } }
  | {
      TextStandardise: {
        column: string;
        output_col: string | null;
        mapping: [string, string][];
        case_sensitive: boolean;
      };
    }
  | { HashColumn: { column: string; output_col: string | null; algorithm: "Sha256" | "Md5" | "Sha1" } }
  | { Differencing: { column: string; output_col: string | null; periods: number; pct_change: boolean } }
  // Stage 2B item 2: a real workspace control now dispatches this one.
  | { DropDuplicates: { subset: string[] | null } }
  // Remaining variants (Discretise/LeadLag/FillMissing/ApplyScaler/StringOp/
  // DatetimeOp/ConditionalFlag/FlagValues/ChangeDtype/Join/Append/Intersect/
  // Subtract/Compare/Unpivot/Aggregate/MovingCalc/RunningTotal/Filter/
  // Sample/Sort/Slice/Delete/Tag) carry nested parameter shapes not yet
  // needed by the placeholder UI — add as each gets a real workspace
  // control, matching the Rust enum exactly rather than guessing its shape.
  | { [variant: string]: unknown };

// ADR 0011 / Stage 4A: the Recipe object model rewrite
// (crates/nikti-core/src/types/recipe.rs,
// crates/nikti-core/src/types/project_recipe_snapshot.rs). Mirrors
// `commands::RecipeSummary`/`RecipeVersionSummary` and
// `ProjectRecipeSnapshot` field-for-field.
export interface ProjectRecipeSnapshot {
  project_recipe_snapshot_id: string;
  project_id: string;
  snapshot_name: string;
  snapshot_state: "Active" | "Archived";
  source_log_entry_ids: string[];
  output_dataset_id: string;
  steps: SnapshotStep[];
  snapshot_hash: string;
  created_at: number;
  created_by: string;
}

export interface SnapshotStep {
  display_order: number;
  source_log_entry_id: string;
  resolved_input_dataset_ids: string[];
  resolved_output_dataset_id: string;
  operation: TransformationOperation;
}

export interface RecipeSummary {
  recipe_id: string;
  name: string;
  state: "Draft" | "Active" | "Archived";
  source_project_recipe_snapshot_id: string;
}

export interface RecipeVersionSummary {
  recipe_version_id: string;
  version_number: string;
  state: "Draft" | "Active" | "Superseded" | "Archived";
  step_count: number;
  definition_status: "PendingValidation" | "Valid" | "Invalid";
}

export interface DatasetBinding {
  binding_name: string;
  binding_role: string;
  required: boolean;
}

export interface RecipeStepDto {
  display_order: number;
  enabled: boolean;
  input_bindings: string[];
  output_binding: string | null;
  operation: TransformationOperation;
}

export interface RecipeVersionDto {
  recipe_version_id: string;
  version_number: string;
  version_state: "Draft" | "Active" | "Superseded" | "Archived";
  created_at: number;
  created_by: string;
  change_summary: string;
  steps: RecipeStepDto[];
  dataset_bindings: DatasetBinding[];
  recipe_hash: string;
  definition_status: "PendingValidation" | "Valid" | "Invalid";
}

// The full `nikti_core::types::Recipe` shape — returned by
// `duplicate_project_recipe_snapshot` (the only place a component
// handles a complete Recipe value rather than a flattened summary).
export interface RecipeDetail {
  recipe_id: string;
  recipe_name: string;
  state: "Draft" | "Active" | "Archived";
  source_project_recipe_snapshot_id: string;
  source_project_id: string;
  current_version_id: string;
  created_at: number;
  created_by: string;
  last_modified_at: number;
  last_modified_by: string;
  description: string;
  tags: string[];
  versions: RecipeVersionDto[];
}

export function importTable(uri: string): Promise<unknown> {
  return invoke("import_table", { uri });
}

export function openTable(tableId: string): Promise<unknown> {
  return invoke("open_table", { tableId });
}

export function inspectTable(tableId: string): Promise<unknown> {
  return invoke("inspect_table", { tableId });
}

export function validateTable(tableId: string, rulesetId: string): Promise<unknown> {
  return invoke("validate_table", { tableId, rulesetId });
}

export function analyseNative(tableId: string, rulesetId: string): Promise<unknown> {
  return invoke("analyse_native", { tableId, rulesetId });
}

export function analysePython(
  tableId: string,
  rulesetId: string,
  backend: ComputeBackend,
): Promise<unknown> {
  return invoke("analyse_python", { tableId, rulesetId, backend });
}

// QA Round 2, R2: return type widened from a bare `Dataset` to
// `TransformationResult` — the command now also carries the real
// outcome of the automatic Audit Report attempt (see `AuditReportOutcome`
// above) instead of only ever logging a failure to stderr.
export function transformDataset(datasetId: string, operation: TransformationOperation): Promise<TransformationResult> {
  return invoke("transform_dataset", { datasetId, operation });
}

// GENUINE GAP, not wired by this task — `commands::transform_dataset_many`
// is still `todo!()` (no command-layer orchestration exists for it yet,
// only the engine-level `transform_many` is real). This wrapper exists
// only so its type is in lockstep with the Rust signature per INV-023;
// calling it against the real backend today would panic. No UI in this
// app calls it.
export function transformDatasetMany(
  datasetIds: string[],
  operation: TransformationOperation,
): Promise<Dataset> {
  return invoke("transform_dataset_many", { datasetIds, operation });
}

// ADR 0011 / Stage 4A ch.10-11: `recipe_version_id` is now required —
// only an Active, released version may execute (enforced server-side).
export function applyRecipe(datasetId: string, recipeId: string, recipeVersionId: string): Promise<TransformationResult> {
  return invoke("apply_recipe", { datasetId, recipeId, recipeVersionId });
}

// ADR 0011 / Stage 4A ch.3: replaces the old disabled `promoteRecipe`
// entirely — `commands::promote_recipe(LogEntryId)` no longer exists.
export function promoteRecipeFromDatasetLineage(projectId: string, outputDatasetId: string, snapshotName: string): Promise<ProjectRecipeSnapshot> {
  return invoke("promote_recipe_from_dataset_lineage", { projectId, outputDatasetId, snapshotName });
}

// ch.4.
export function duplicateProjectRecipeSnapshot(projectId: string, snapshotId: string, newRecipeName: string): Promise<RecipeDetail> {
  return invoke("duplicate_project_recipe_snapshot", { projectId, snapshotId, newRecipeName });
}

// ch.6.
export function validateRecipeDefinition(recipeId: string, recipeVersionId: string): Promise<"PendingValidation" | "Valid" | "Invalid"> {
  return invoke("validate_recipe_definition", { recipeId, recipeVersionId });
}

// §2.6/§10.2 "Save New Version (release)".
export function releaseRecipeVersion(recipeId: string, recipeVersionId: string): Promise<void> {
  return invoke("release_recipe_version", { recipeId, recipeVersionId });
}

export function listRecipeVersions(recipeId: string): Promise<RecipeVersionSummary[]> {
  return invoke("list_recipe_versions", { recipeId });
}

// GENUINE GAP, not wired by this task — no UI component calls this yet
// (the Lineage Report task built the real backend only). Kept in
// signature lockstep with `commands::generate_lineage_report` /
// `ipc_commands::generate_lineage_report` per INV-023, same discipline
// as `promoteRecipe`/`transformDatasetMany` above. Exactly one of
// `tableId`/`datasetId` must be provided — mirrors
// `commands::LineageQueryObject`'s two real variants.
export function generateLineageReport(tableId: string | null, datasetId: string | null): Promise<RegistrationOutcome> {
  return invoke("generate_lineage_report", { tableId, datasetId });
}

// Stage 2A item 3: was calling the wrong command name ("generate_comparison"
// — the registered command is "generate_comparison_report", see
// crates/nikti-app/src/main.rs's invoke_handler list) and would have
// failed every call with a Tauri "command not found" error. Fixed; see
// `ipc_command_names.test.ts` for the regression test that now guards
// every invoke() name in this file against the real registered list.
export function generateComparison(a: string, b: string): Promise<RegistrationOutcome> {
  return invoke("generate_comparison_report", { a, b });
}

export function purgeTable(tableId: string, reason: string): Promise<unknown> {
  return invoke("purge_table", { tableId, reason });
}

// QA Round 1, F9: was typed `Promise<unknown>` though the real command
// (`project_workspace.rs::create_project`) always returns a `Project` —
// never a stub, despite `CommandLayerCheck.tsx`'s stale doc comment
// claiming otherwise. Corrected so the one real caller (`ProjectNavigator`'s
// "New Project" action) can use the result without a cast.
export function createProject(name: string): Promise<Project> {
  return invoke("create_project", { name });
}

export function createDataset(
  projectId: string,
  sourceTableId: string | null,
  name: string,
): Promise<unknown> {
  return invoke("create_dataset", { projectId, sourceTableId, name });
}

// --- Table Repository Workspace (v2) ---
// Mirrors crates/nikti-core/src/types/table.rs field-for-field (the
// canonical nested Table Object Model, Part C) and
// crates/nikti-core/src/commands/{commands.rs,table_workspace.rs} for the
// command surface. Field names stay snake_case to match serde's default
// (no `rename_all` on these Rust types) — only invoke() argument KEYS are
// camelCase, per Tauri's own convention, matching every function above.

export type TableState = "Registered" | "Available" | "Archived" | "Unavailable";
export type CreationSourceType = "Import" | "ProjectDatasetExport";
export type TableSourceType =
  | "Csv"
  | "Excel"
  | "DatabaseTable"
  | "DatabaseQuery"
  | "Parquet"
  | "Json"
  | "ProjectDataset"
  | "Other";

export interface ColumnDef {
  name: string;
  data_type: string;
}

export interface TableSchema {
  columns: ColumnDef[];
}

// Field nesting conformed to TABLE_REPOSITORY_DESIGN_SPEC.md SS2.4/SS2.9/SS2.10
// by the Phase 1 conform-to-spec task (SPEC_DIVERGENCES.md#T-2,
// resolved) — source_project_id/source_dataset_id moved here from
// SourceProvenance; source_type moved to SourceProvenance below.
export interface CreationSource {
  creation_source_type: CreationSourceType;
  source_project_id: string | null;
  source_dataset_id: string | null;
}

export interface SourceProvenance {
  source_label: string;
  source_type: TableSourceType;
}

export interface TableDataRef {
  content_ref: string;
  data_fingerprint: string;
  row_count: number;
}

export interface SchemaRef {
  schema: TableSchema;
  schema_fingerprint: string;
}

export interface VersionInfo {
  version_family_id: string;
}

export interface DescriptiveMetadata {
  table_name: string;
  data_dictionary_id: string | null;
}

export interface AdminState {
  table_state: TableState;
  table_event_log_id: string | null;
  archived_at: number | null;
}

// The canonical nested Table Object (Part C) — every field here mirrors
// `Table`'s own private fields via serde, not a flattened re-derivation.
export interface Table {
  id: string;
  creation_source: CreationSource;
  source_provenance: SourceProvenance;
  table_data_ref: TableDataRef;
  schema_ref: SchemaRef;
  version_info: VersionInfo;
  descriptive_metadata: DescriptiveMetadata;
  admin_state: AdminState;
  created_at: number;
  created_by: string;
}

export interface TableEventLogEntry {
  id: string;
  table_id: string;
  recorded_at: number;
  event: string;
}

export interface TableEventLog {
  entries: TableEventLogEntry[];
}

export interface SourceContext {
  source_context_type: "Table" | "ProjectDataset" | "Project";
  table_id: string | null;
  project_dataset_id: string | null;
  project_id: string | null;
}

export interface EngineVersion {
  rust_core: string;
  python_env_hash: string | null;
}

export interface SourceEventRef {
  source_event_type: string;
  source_execution_id: string;
  source_engine: string;
  source_engine_version: EngineVersion;
  source_execution_status: string;
}

// The single source of truth for this frontend's mirror of
// `nikti_core::types::common::ReportKind` — every place that needs "all
// report kinds" (the `report_type` field below, `AnyReport`'s variant
// keys) derives from this one array instead of retyping the list a
// second time. `src/test/reportKind.exhaustiveness.test.ts` parses the
// real Rust enum directly and asserts it matches this array exactly, so
// a variant added on the Rust side and missed here fails that test
// instead of silently compiling — this is what status audit 3 found
// missing (`"Comparison"` was absent from both places below, undetected
// because nothing tied them back to the real enum).
export const REPORT_KINDS = ["Inspection", "Validation", "Analysis", "Audit", "Lineage", "Comparison"] as const;
export type ReportKindName = (typeof REPORT_KINDS)[number];

// Shared Report Object Model v2 baseline (Inspection/Validation/Analysis
// all carry these fields — see report_inspection.rs/report_validation.rs/
// report_analysis.rs). Validation additionally carries
// report_template_version/source_validation_result_id/execution_id.
export interface ReportBaseline {
  report_id: string;
  report_type: ReportKindName;
  report_title: string;
  report_state: "Registered" | "Available" | "Unavailable";
  report_schema_version: string;
  created_at: number;
  created_by: string;
  generated_by_engine: string;
  source_context: SourceContext;
  source_event_ref: SourceEventRef;
  content_ref: string;
  content_format: string;
  content_hash: string;
  repository_registered_at: number | null;
  knowledge_refs: string[];
  log_refs: string[];
}

// `nikti_core::repositories::AnyReport` — an externally-tagged Rust enum;
// serde wraps each variant's payload under its variant name. The variant
// keys below (Inspection/Validation/Analysis/Audit/Lineage/Comparison)
// must cover exactly `ReportKindName` — checked at compile time by
// `AssertAnyReportKeysCoverReportKinds` and at the Rust-source level by
// the exhaustiveness test referenced above.
export type AnyReport =
  | { Inspection: ReportBaseline }
  | { Validation: ReportBaseline & { report_template_version: string; source_validation_result_id: string; execution_id: string } }
  | { Analysis: ReportBaseline }
  | { Audit: Record<string, unknown> }
  | { Lineage: Record<string, unknown> }
  | { Comparison: ReportBaseline & { compared_report_a_id: string; compared_report_b_id: string } };

// Exported for `ReportViewer` (Audit #3 cleanup task, Part B): switching
// on this type instead of a bare `string` gives the render-path its own
// compiler-enforced exhaustiveness check, the same mechanism this file
// already uses for `AnyReport`'s own variant keys just above.
export type AnyReportKind = AnyReport extends infer R ? (R extends object ? keyof R : never) : never;
type AssertExactly<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
// If `AnyReport`'s variant keys and `ReportKindName` ever diverge in
// either direction, this line fails to compile (`tsc --noEmit`) rather
// than silently drifting — the same guarantee Rust's own exhaustive
// `match` gives the backend's `content_ref_of`.
const _assertAnyReportKeysCoverReportKinds: AssertExactly<AnyReportKind, ReportKindName> = true;
void _assertAnyReportKeysCoverReportKinds;

export interface DatasetSnapshot {
  index: number;
  content_ref: string;
  content_fingerprint: string;
  schema: TableSchema;
  row_count: number;
  operation: string;
  note: string | null;
  created_at: number;
}

// Phase 3 item 2: Dataset's explicit, immutable creation-provenance
// record — serde's default externally-tagged representation for a
// struct-variant enum, same convention `DictionaryNavigation` below
// already uses for this codebase's other backend enums.
export type DatasetCreationProvenance =
  | { Imported: { table_id: string } }
  | { TransformationOutput: { input_dataset_id: string; operation_log_entry_ids: string[] } }
  | { Duplicate: { source_dataset_id: string } };

// Mirrors nikti_core::types::Dataset (crates/nikti-core/src/types/dataset.rs)
// field-for-field — corrected here to include `source_dataset_id`,
// `content_ref`, `report_refs`, and `creation_provenance`, which were
// each added after this interface was first written for the Table
// Repository UI task and which nothing since had kept in sync.
export interface Dataset {
  id: string;
  project_id: string;
  name: string;
  source_table_id: string | null;
  source_dataset_id: string | null;
  schema: TableSchema;
  row_count: number;
  content_ref: string;
  content_fingerprint: string;
  report_refs: string[];
  snapshots: DatasetSnapshot[];
  snapshot_counter: number;
  updated_at: number;
  creation_provenance: DatasetCreationProvenance;
}

// Mirrors nikti_core::types::ProjectOperationLogEntry/ProjectOperationLog
// (crates/nikti-core/src/types/project_operation_log.rs). INV-004/005:
// append-only — no field here is ever mutated once appended, and no UI
// affordance may imply otherwise (INV-021).
export interface ProjectOperationLogEntry {
  id: string;
  project_id: string;
  dataset_id: string;
  recorded_at: number;
  operation: string;
  transformation_operation: TransformationOperation | null;
}

export interface ProjectOperationLog {
  entries: ProjectOperationLogEntry[];
}

export interface Project {
  id: string;
  name: string;
  created_at: number;
  dataset_ids: string[];
  operation_log: ProjectOperationLog;
  // ADR 0011 / Stage 4A: Project Recipe Snapshots, stored inline on the
  // Project the same way operation_log already is (INV-004 Category A
  // — read-only after promotion, same append-only display discipline).
  snapshots: ProjectRecipeSnapshot[];
}

// `nikti_core::commands::project_workspace::ProjectSummary` — a flattened
// summary for `list_projects`, never a second competing object model.
export interface ProjectSummary {
  project_id: string;
  name: string;
  dataset_count: number;
  created_at: number;
}

// `nikti_core::types::PendingTransformationPlan`
// (crates/nikti-core/src/types/pending_transformation_plan.rs) — a bare
// Working Object with NO `plan_state`/`definition_status` field. Do not
// add one here that the real Rust struct doesn't have.
export interface PendingTransformationPlan {
  id: string;
  project_id: string;
  dataset_id: string;
  name: string;
  operations: TransformationOperation[];
  created_at: number;
}

// `nikti_core::types::RegistrationOutcome`
// (crates/nikti-core/src/types/report_registration.rs) — externally
// tagged, matching serde's default enum representation.
export type RegistrationOutcome =
  | { Registered: { report_id: string } }
  | { RegisteredButUnavailable: { report_id: string; reason: string } }
  | { Idempotent: { report_id: string } };

// `nikti_core::types::AuditReportOutcome`
// (crates/nikti-core/src/types/report_audit.rs) — QA Round 2, R2: the
// real outcome of the automatic Audit Report attempt that always
// follows a successful transform/apply-recipe/run-plan, carried
// alongside the output Dataset instead of only ever reaching stderr.
// Mixed unit/struct-variant enum, same serde convention as
// `DictionaryNavigation` above: the unit variant is a bare string, the
// struct variants are wrapped under their own name.
export type AuditReportOutcome =
  | "NotApplicable"
  | { Generated: { report_id: string } }
  | { NotGenerated: { reason: string } };

// `nikti_core::types::TransformationResult` — the real return shape of
// `transform_dataset`/`apply_recipe`/`run_pending_plan` as of QA Round
// 2, R2 (was a bare `Dataset`).
export interface TransformationResult {
  dataset: Dataset;
  audit_report: AuditReportOutcome;
}

// QA Round 2, R2: the real reason a transformation's own, always-attempted
// Audit Report was not generated — `null` for every other outcome
// (`Generated`, or `NotApplicable` when zero operations ran), so a
// successful attempt never shows a stale notice. Shared by every UI
// entry point that can produce a `TransformationResult` (direct
// transforms, Apply Recipe, Run Plan) so the notice logic lives once.
export function auditFailureReason(outcome: AuditReportOutcome): string | null {
  if (typeof outcome === "string") return null;
  return "NotGenerated" in outcome ? outcome.NotGenerated.reason : null;
}

// `nikti_core::commands::table_workspace::DictionaryNavigation` — mixed
// unit/struct-variant enum: serde serializes the unit variant as a bare
// string and the struct variant wrapped under its name.
export type DictionaryNavigation = "NoDictionaryReferenced" | { ServiceNotYetAvailable: { data_dictionary_id: string } };

export type RulesetManagerTarget = "Validation" | "Analysis";

export interface RulesetManagerNavigation {
  table_id: string;
  target: RulesetManagerTarget;
  ruleset_version_id: string | null;
  requires_ruleset_selection: boolean;
}

export function importTableWorkspace(uri: string): Promise<Table> {
  return invoke("import_table", { uri });
}

export function reimportTableAsNew(originalTableId: string, uri: string): Promise<Table> {
  return invoke("reimport_table_as_new", { originalTableId, uri });
}

export function searchTables(query: string): Promise<Table[]> {
  return invoke("search_tables", { query });
}

export function clearTableSearch(): Promise<Table[]> {
  return invoke("clear_table_search", {});
}

export function refreshTableRepository(): Promise<Table[]> {
  return invoke("refresh_table_repository", {});
}

export function openTableReadonly(tableId: string): Promise<Table> {
  return invoke("open_table_readonly", { tableId });
}

export function openTableInformation(tableId: string): Promise<Table> {
  return invoke("open_table_information", { tableId });
}

export function openTableDictionary(tableId: string): Promise<DictionaryNavigation> {
  return invoke("open_table_dictionary", { tableId });
}

export function openTableEventLog(tableId: string): Promise<TableEventLog> {
  return invoke("open_table_event_log", { tableId });
}

export function openTableReports(tableId: string): Promise<AnyReport[]> {
  return invoke("open_table_reports", { tableId });
}

// Stage 4C-lite item 0: `commands::list_visible_reports` — real "default
// view" filter (Available only, per §1.8), newly wired to Tauri. Takes
// one `ReportKind` at a time (the real command's own signature); the
// Reports workspace calls this once per `REPORT_KINDS` entry and merges
// the results, since there is no "all kinds at once" command.
export function listVisibleReports(kind: ReportKindName): Promise<AnyReport[]> {
  return invoke("list_visible_reports", { kind });
}

export function loadTableIntoProject(tableId: string, projectId: string): Promise<Dataset> {
  return invoke("load_table_into_project", { tableId, projectId });
}

export function createProjectFromTable(tableId: string, newProjectName: string): Promise<[Project, Dataset]> {
  return invoke("create_project_from_table", { tableId, newProjectName });
}

export function routeTableInspection(tableId: string): Promise<unknown> {
  return invoke("route_table_inspection", { tableId });
}

export function routeTableValidation(tableId: string, rulesetVersionId: string | null): Promise<RulesetManagerNavigation> {
  return invoke("route_table_validation", { tableId, rulesetVersionId });
}

export function routeTableAnalysis(tableId: string, rulesetVersionId: string | null): Promise<RulesetManagerNavigation> {
  return invoke("route_table_analysis", { tableId, rulesetVersionId });
}

export function archiveTable(tableId: string): Promise<Table> {
  return invoke("archive_table", { tableId });
}

export function restoreTable(tableId: string): Promise<Table> {
  return invoke("restore_table", { tableId });
}

export function retryTableAvailabilityCheck(tableId: string): Promise<Table> {
  return invoke("retry_table_availability_check", { tableId });
}

export function copyTableId(tableId: string): Promise<string> {
  return invoke("copy_table_id", { tableId });
}

// Not one of the 19 action commands — a read-only query so the UI can
// reflect Part H's state-action matrix (disabled buttons/tooltips)
// without re-deriving the rule itself. See
// `commands::table_workspace::allowed_actions` (Rust) for the single
// source of truth this returns verbatim.
export interface AllowedActions {
  open_readonly: boolean;
  load_into_project: boolean;
  route_inspection: boolean;
  route_validation: boolean;
  route_analysis: boolean;
  archive: boolean;
  restore: boolean;
}

export function tableAllowedActions(tableId: string): Promise<AllowedActions> {
  return invoke("table_allowed_actions", { tableId });
}

// --- Project Workspace (v2) ---
// Mirrors crates/nikti-core/src/commands/project_workspace.rs's public
// API, wired through the canonical `commands::*` delegations added
// alongside these wrappers — same one-command-per-action discipline as
// the Table Repository section above.

// `nikti_core::commands::ReportWithContent` — the Report Viewer's one
// canonical response shape, real metadata (the same `AnyReport` shape
// `openTableReports` already returns per entry) plus the real parsed
// content body. `content` is genuinely `unknown` here, not a guessed
// shape: each report kind's body differs (rule_results for Validation,
// procedure_results for Analysis, etc.) and the command layer
// deliberately returns generic parsed JSON rather than a per-kind typed
// model (see `open_report`'s own doc comment in commands.rs).
export interface ReportWithContent {
  report: AnyReport;
  content: unknown;
}

export function openReport(reportId: string): Promise<ReportWithContent> {
  return invoke("open_report", { reportId });
}

export function openProject(projectId: string): Promise<Project> {
  return invoke("open_project", { projectId });
}

export function listProjects(): Promise<ProjectSummary[]> {
  return invoke("list_projects", {});
}

export function duplicateDataset(datasetId: string, name: string): Promise<Dataset> {
  return invoke("duplicate_dataset", { datasetId, name });
}

export function exportDatasetAsTable(datasetId: string, tableName: string): Promise<Table> {
  return invoke("export_dataset_as_table", { datasetId, tableName });
}

export function savePendingPlan(projectId: string, datasetId: string, name: string, operations: TransformationOperation[]): Promise<PendingTransformationPlan> {
  return invoke("save_pending_plan", { projectId, datasetId, name, operations });
}

export function loadPendingPlan(planId: string): Promise<PendingTransformationPlan> {
  return invoke("load_pending_plan", { planId });
}

export function runPendingPlan(planId: string): Promise<TransformationResult> {
  return invoke("run_pending_plan", { planId });
}

// QA Round 1, F14: the smallest read-only command this finding needed —
// `PendingPlanRepository::list_by_project` already existed server-side;
// this just gives the UI a real list instead of a blind plan_id box.
export function listPendingPlans(projectId: string): Promise<PendingTransformationPlan[]> {
  return invoke("list_pending_plans", { projectId });
}

export function runValidationOnDataset(datasetId: string, rulesetId: string, rulesetVersionId: string): Promise<RegistrationOutcome> {
  return invoke("run_validation_on_dataset", { datasetId, rulesetId, rulesetVersionId });
}

export function runAnalysisOnDataset(datasetId: string, rulesetId: string, rulesetVersionId: string): Promise<RegistrationOutcome> {
  return invoke("run_analysis_on_dataset", { datasetId, rulesetId, rulesetVersionId });
}

// Stage 2A item 4: mirrors nikti_core::commands::{ValidationRulesetSummary,
// ValidationRulesetVersionSummary} field-for-field — real commands
// replacing the Runtime Manager's former blind UUID text boxes.
export type RulesetState = "Draft" | "Active" | "Archived";
export type VersionState = "Draft" | "Active" | "Superseded" | "Archived";

export interface ValidationRulesetSummary {
  ruleset_id: string;
  name: string;
  state: RulesetState;
}

export interface ValidationRulesetVersionSummary {
  ruleset_version_id: string;
  version_number: number;
  state: VersionState;
  rule_count: number;
}

export function listValidationRulesets(): Promise<ValidationRulesetSummary[]> {
  return invoke("list_validation_rulesets", {});
}

export function listValidationRulesetVersions(rulesetId: string): Promise<ValidationRulesetVersionSummary[]> {
  return invoke("list_validation_ruleset_versions", { rulesetId });
}

// Stage 2B item 3: Analysis parity — mirrors
// nikti_core::commands::{AnalysisRulesetSummary, AnalysisRulesetVersionSummary}
// field-for-field, same shape as Validation's above (AnalysisRulesetState/
// AnalysisVersionState happen to have identical variants to RulesetState/
// VersionState, so reused rather than redeclared).
export interface AnalysisRulesetSummary {
  ruleset_id: string;
  name: string;
  state: RulesetState;
}

export interface AnalysisRulesetVersionSummary {
  ruleset_version_id: string;
  version_number: number;
  state: VersionState;
  procedure_count: number;
}

export function listAnalysisRulesets(): Promise<AnalysisRulesetSummary[]> {
  return invoke("list_analysis_rulesets", {});
}

export function listAnalysisRulesetVersions(rulesetId: string): Promise<AnalysisRulesetVersionSummary[]> {
  return invoke("list_analysis_ruleset_versions", { rulesetId });
}

// Stage 2B item 4: the Validation Ruleset Manager — mirrors
// nikti_core::types::{Diagnostic, DiagnosticType, DiagnosticSeverity} and
// nikti_core::commands::{FunctionCatalogueEntrySummary, ValidationRuleInput}
// field-for-field.
export type DiagnosticSeverity = "Error" | "Warning" | "Information";
export type DiagnosticType =
  | "MissingRequiredField"
  | "DuplicateRuleId"
  | "DuplicateProcedureId"
  | "UnsupportedRuleType"
  | "UnsupportedProcedureType"
  | "InvalidParameter"
  | "MissingRequiredColumn"
  | "MissingRequiredRole"
  | "InvalidExpression"
  | "UnresolvedDependency"
  | "CircularDependency"
  | "IncompatibleTargetType"
  | "UnsupportedCatalogueVersion";

export interface Diagnostic {
  diagnostic_type: DiagnosticType;
  severity: DiagnosticSeverity;
  subject_id: string | null;
  message: string;
}

export interface FunctionCatalogueEntrySummary {
  function_id: string;
  display_name: string;
  category: string;
  default_null_policy: string;
}

// The rule's real `ValidationFunctionParams` shape, as JSON — see
// validation_ruleset_manager.rs's doc comment for why this is JSON
// rather than per-function typed fields. `severity`/`null_policy` are
// passed as their real Rust enum variant name strings (e.g. "Error",
// "FailIfMissing") — serde's default externally-tagged unit-variant
// representation.
export interface ValidationRuleInput {
  rule_name: string;
  parameters: unknown;
  enabled: boolean;
  severity: "Critical" | "Error" | "Warning" | "Information";
  target_columns: string[];
  null_policy: "FailIfMissing" | "IgnoreMissing" | "PassIfMissing" | "EvaluateMissingAsValue" | "InheritRulesetDefault";
  failure_message: string;
}

export function listValidationFunctionCatalogue(): Promise<FunctionCatalogueEntrySummary[]> {
  return invoke("list_validation_function_catalogue", {});
}

export function createValidationRuleset(name: string, description: string, tags: string[]): Promise<ValidationRulesetSummary> {
  return invoke("create_validation_ruleset", { name, description, tags });
}

// The real current rules of a version — `ValidationRule`'s own serde
// shape (field names match the Rust struct's accessors exactly:
// rule_id, rule_name, function (the real ValidationFunctionParams JSON),
// enabled, severity, target, null_policy, failure_message_template).
export interface ValidationRuleOutput {
  rule_id: string;
  rule_instance_id: string;
  rule_name: string;
  function: unknown;
  enabled: boolean;
  severity: "Critical" | "Error" | "Warning" | "Information";
  target: { target_type: string; binding_mode: string; target_columns: string[] };
  null_policy: "FailIfMissing" | "IgnoreMissing" | "PassIfMissing" | "EvaluateMissingAsValue" | "InheritRulesetDefault";
  failure_message_template: string;
}

export function getValidationRulesetVersionRules(rulesetId: string, rulesetVersionId: string): Promise<ValidationRuleOutput[]> {
  return invoke("get_validation_ruleset_version_rules", { rulesetId, rulesetVersionId });
}

export function saveValidationRulesetDraft(rulesetId: string, rulesetVersionId: string, rules: ValidationRuleInput[]): Promise<Diagnostic[]> {
  return invoke("save_validation_ruleset_draft", { rulesetId, rulesetVersionId, rules });
}

export function validateValidationRulesetDefinition(rulesetId: string, rulesetVersionId: string): Promise<Diagnostic[]> {
  return invoke("validate_validation_ruleset_definition", { rulesetId, rulesetVersionId });
}

export function releaseValidationRulesetVersion(rulesetId: string, rulesetVersionId: string): Promise<void> {
  return invoke("release_validation_ruleset_version", { rulesetId, rulesetVersionId });
}

export function createNewDraftValidationRulesetVersion(rulesetId: string, basedOnVersionId: string): Promise<string> {
  return invoke("create_new_draft_validation_ruleset_version", { rulesetId, basedOnVersionId });
}

// Stage 2B item 5 / ADR 0011: Knowledge Repository browser's Recipes
// list — see `RecipeSummary` near the top of this file for the shape.
export function listRecipes(): Promise<RecipeSummary[]> {
  return invoke("list_recipes", {});
}

// Stage 2B item 6: Validation Ruleset export/import
// (VALIDATION_DESIGN_SPEC.md ch. 6) — mirrors
// nikti_core::commands::{ExportMode, ImportMode, ValidationRulesetPackage,
// ValidationRulesetPackageManifest, ValidationRulesetImportPreview,
// ValidationRulesetImportOutcome}. `versions` is treated as opaque data
// here deliberately — the frontend reads a package from a file and sends
// it straight back to import_validation_ruleset_package without ever
// needing to inspect a version's internals itself; the real rule/version
// counts for display come from the preview command's own summarized
// fields instead, computed server-side rather than guessed from this
// shape client-side.
export type ExportMode = "CurrentVersion" | "AllVersions";
export type ImportMode = "NewRuleset" | "NewVersion" | "Duplicate";

export interface ValidationRulesetPackageManifest {
  package_type: string;
  package_schema_version: string;
  exported_at: number;
  source_app_version: string;
  ruleset_id: string;
  ruleset_name: string;
  included_version_ids: string[];
  package_hash: string;
}

export interface ValidationRulesetPackage {
  manifest: ValidationRulesetPackageManifest;
  versions: unknown[];
}

export interface ValidationRulesetImportPreview {
  ruleset_name: string;
  source_ruleset_id: string;
  included_version_count: number;
  total_rule_count: number;
  conflict: boolean;
  allowed_modes: ImportMode[];
}

export interface ValidationRulesetImportOutcome {
  ruleset_id: string;
  created_version_ids: string[];
}

export function exportValidationRuleset(rulesetId: string, mode: ExportMode): Promise<ValidationRulesetPackage> {
  return invoke("export_validation_ruleset", { rulesetId, mode });
}

export function previewValidationRulesetPackageImport(pkg: ValidationRulesetPackage): Promise<ValidationRulesetImportPreview> {
  return invoke("preview_validation_ruleset_package_import", { package: pkg });
}

export function importValidationRulesetPackage(pkg: ValidationRulesetPackage, mode: ImportMode): Promise<ValidationRulesetImportOutcome> {
  return invoke("import_validation_ruleset_package", { package: pkg, mode });
}

// Stage 2B item 9: the Analysis Ruleset Manager — mirrors item 4's
// Validation Ruleset Manager wrappers field-for-field (same reuse the
// Rust side documents: ANALYSIS_DESIGN_SPEC.md §3.19). `parameters` is
// the real `AnalysisProcedureParams` JSON shape, same reasoning as
// `ValidationRuleInput.parameters`.
export interface AnalysisProcedureCatalogueEntrySummary {
  procedure_type: string;
  display_name: string;
}

export interface AnalysisProcedureInput {
  procedure_name: string;
  parameters: unknown;
  enabled: boolean;
  target_columns: string[];
  description: string;
}

// The real current procedures of a version — `AnalysisProcedure`'s own
// serde shape (field names match the Rust struct's accessors exactly).
export interface AnalysisProcedureOutput {
  procedure_id: string;
  procedure_name: string;
  params: unknown;
  enabled: boolean;
  display_order: number;
  target: { target_type: string; binding_mode: string; target_columns: string[]; target_roles: string[]; target_expression: string | null };
  output_options: { detail_level: string; include_visual_outputs: boolean; include_detail_refs: boolean };
  dependency_refs: unknown[];
  description: string;
  tags: string[];
}

export function listAnalysisProcedureCatalogue(): Promise<AnalysisProcedureCatalogueEntrySummary[]> {
  return invoke("list_analysis_procedure_catalogue", {});
}

export function createAnalysisRuleset(name: string, description: string, tags: string[]): Promise<AnalysisRulesetSummary> {
  return invoke("create_analysis_ruleset", { name, description, tags });
}

export function getAnalysisRulesetVersionProcedures(rulesetId: string, rulesetVersionId: string): Promise<AnalysisProcedureOutput[]> {
  return invoke("get_analysis_ruleset_version_procedures", { rulesetId, rulesetVersionId });
}

export function saveAnalysisRulesetDraft(rulesetId: string, rulesetVersionId: string, procedures: AnalysisProcedureInput[]): Promise<Diagnostic[]> {
  return invoke("save_analysis_ruleset_draft", { rulesetId, rulesetVersionId, procedures });
}

export function validateAnalysisRulesetDefinition(rulesetId: string, rulesetVersionId: string): Promise<Diagnostic[]> {
  return invoke("validate_analysis_ruleset_definition", { rulesetId, rulesetVersionId });
}

export function releaseAnalysisRulesetVersion(rulesetId: string, rulesetVersionId: string): Promise<void> {
  return invoke("release_analysis_ruleset_version", { rulesetId, rulesetVersionId });
}

export function createNewDraftAnalysisRulesetVersion(rulesetId: string, basedOnVersionId: string): Promise<string> {
  return invoke("create_new_draft_analysis_ruleset_version", { rulesetId, basedOnVersionId });
}

// Stage 3 item 1: test-only escape hatch for WebDriver E2E — native file
// dialogs are not drivable via WebDriver (see ipc_commands.rs's doc
// comment on the Rust side). Returns the real `NIKTI_E2E_IMPORT_PATH`
// env var the app process was launched with, or null in every normal
// run — table.import itself is never bypassed, only how its path is
// obtained.
export function e2eTestOnlyImportPath(): Promise<string | null> {
  return invoke("e2e_test_only_import_path", {});
}
