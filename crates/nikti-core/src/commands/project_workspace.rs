//! Project Workspace command-layer support (backend only — no React/Tauri
//! UI, per this task's own header; a separate UI-wiring task follows,
//! same split as the Table Repository). INV-022/023: every UI entry point
//! this workspace will eventually expose maps to exactly one of the
//! functions below, proven here against in-memory repositories.
//!
//! Part D (structural, not just runtime-checked): every function that
//! transforms/applies-a-recipe-to/validates/analyses working content
//! below takes a `DatasetId`, never a `TableId` — accepting a Table as a
//! transformation target must not typecheck, matching the same
//! discipline `TransformationEngine::transform` already enforces one
//! layer down (INV-002/013).

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use polars::prelude::IntoLazy;

use crate::commands::table_workspace;
use crate::engines::analysis::{analyse_standard, AnalysisTarget};
use crate::engines::content::DatasetContent;
use crate::engines::report::{NativeReportEngine, ReportEngine};
use crate::engines::validation::{validate_standard, ValidationTarget};
use crate::engines::{NativeTransformationEngine, TransformationEngine};
use crate::repositories::table_import::{data_fingerprint, DetailTableStore, ParquetContentStore};
use crate::repositories::{DatasetRepository, KnowledgeRepository, PendingPlanRepository, ProjectRepository, ReportRepository};
use crate::types::common::{AnalysisRulesetId, DatasetId, LogEntryId, ProjectId, ReportId, Timestamp, ValidationRulesetId};
use crate::types::report_registration::SourceContext;
use crate::types::{
    AuditReportOutcome, CreationSource, CreationSourceType, Dataset, DatasetBinding, DatasetCreationProvenance, DefinitionStatus, PendingTransformationPlan, Project,
    ProjectOperationLogEntry, ProjectRecipeSnapshot, Recipe, RecipeDefinitionStatus, RecipeStep, RecipeVersion, RecipeVersionState, RegistrationOutcome, ReportRegistrationRequest,
    SnapshotStep, SourceProvenance, SourceType, TransformationOperation, TransformationResult, VersionState,
};
use crate::types::AnalysisVersionState;

use super::errors::CommandError;

/// `list_projects` — a flattened summary, never a second competing
/// object model (same Part C discipline as the Table Repository's
/// Navigator views): every field here is derived from the canonical
/// `Project`, not stored independently.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectSummary {
    pub project_id: ProjectId,
    pub name: String,
    pub dataset_count: usize,
    pub created_at: Timestamp,
}

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum ProjectWorkspaceError {
    /// RECIPE_SYSTEM_DESIGN_SPEC.md §3.4: the selected output Dataset
    /// must belong to the Project promotion was requested against.
    #[error("dataset {0} does not belong to project {1}")]
    OutputDatasetNotInProject(DatasetId, ProjectId),
    /// §3.6/§3.8: every entry referenced by a Dataset's
    /// `TransformationOutput` provenance must resolve to a real,
    /// transformation-carrying Project Operation Log entry — never
    /// silently skipped or fabricated (ch.3's "block promotion" rule).
    #[error("lineage references Project Operation Log entry {0}, which does not exist or does not carry a Transformation Object")]
    UnresolvedLineageLogEntry(LogEntryId),
    /// §3.14: promotion with nothing to promote (e.g. the selected
    /// output Dataset was only Imported/Duplicated, never produced by a
    /// transformation) is rejected, never a silently-empty Snapshot.
    #[error("the selected output Dataset's lineage contains no Transformation steps to promote")]
    NoTransformationStepsInLineage,
    /// §4.5: "Snapshot has no steps" blocks Duplicate.
    #[error("project recipe snapshot {0} not found in this project")]
    SnapshotNotFound(Uuid),
    /// ADR 0011's explicitly-flagged real gap: V1's single `primary_dataset`
    /// binding model only covers a lineage where every step takes exactly
    /// one input Dataset — a multi-input step (e.g. `JoinDatasets`) is
    /// blocked here with a diagnostic rather than silently promoted into
    /// a Recipe that could never resolve its second input (§3.8's
    /// "operation maps to a canonical Transformation Object" /
    /// "parameters are complete" validation checks).
    #[error("snapshot step at display_order {0} has {1} input Dataset(s) — this minimal subset's single-binding model supports exactly one")]
    MultiInputStepNotSupported(u32, usize),
    /// §10.2/§10.4/§11.2: only an active, released Recipe Version may
    /// execute — draft/superseded/archived are all blocked, not just
    /// draft.
    #[error("recipe version {0} cannot run: state is {1:?}, must be Active")]
    RecipeVersionNotActive(Uuid, RecipeVersionState),
}

impl From<ProjectWorkspaceError> for CommandError {
    fn from(err: ProjectWorkspaceError) -> Self {
        CommandError::Repository(crate::repositories::RepositoryError::Backend(err.to_string()))
    }
}

pub async fn create_project(project_repo: &impl ProjectRepository, name: String, created_at: Timestamp) -> Result<Project, CommandError> {
    let project = Project::new(Uuid::new_v4(), name, created_at);
    project_repo.insert(project.clone()).await?;
    Ok(project)
}

pub async fn open_project(project_repo: &impl ProjectRepository, project_id: ProjectId) -> Result<Project, CommandError> {
    project_repo.get(project_id).await?.ok_or(CommandError::NotFound)
}

pub async fn list_projects(project_repo: &impl ProjectRepository) -> Result<Vec<ProjectSummary>, CommandError> {
    let projects = project_repo.list().await?;
    Ok(projects
        .into_iter()
        .map(|p| ProjectSummary { project_id: p.id(), name: p.name().to_string(), dataset_count: p.dataset_ids().len(), created_at: p.created_at() })
        .collect())
}

/// The real implementation behind `table.load_into_project`/
/// `table.create_project_from_table` from the Table Repository task —
/// those commands construct the Dataset *value* already (`table_workspace::
/// load_into_project`); this is where it's actually persisted, given its
/// own independent identity, and logged. Never modifies the source Table
/// (INV-002/003): only ever reads it.
pub async fn load_table_as_dataset(
    table_repo: &impl crate::repositories::TableRepository,
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    project_id: ProjectId,
    table_id: crate::types::common::TableId,
    name: String,
    created_at: Timestamp,
) -> Result<Dataset, CommandError> {
    let table = table_repo.get(table_id).await?.ok_or(CommandError::NotFound)?;
    let mut project = project_repo.get(project_id).await?.ok_or(CommandError::NotFound)?;

    let dataset = Dataset::new(
        Uuid::new_v4(),
        project_id,
        name,
        Some(table.id()),
        None,
        table.schema().clone(),
        table.row_count(),
        table.table_data_ref().content_ref.clone(),
        table.table_data_ref().data_fingerprint.clone(),
        created_at,
        DatasetCreationProvenance::Imported { table_id: table.id() },
    );
    dataset_repo.insert(dataset.clone()).await?;

    project.add_dataset(dataset.id());
    project.operation_log_mut().append(ProjectOperationLogEntry::new(Uuid::new_v4(), project_id, dataset.id(), created_at, "load".to_string()));
    project_repo.save(project).await?;

    Ok(dataset)
}

pub async fn duplicate_dataset(dataset_repo: &impl DatasetRepository, project_repo: &impl ProjectRepository, dataset_id: DatasetId, name: String, created_at: Timestamp) -> Result<Dataset, CommandError> {
    let source = dataset_repo.get(dataset_id).await?.ok_or(CommandError::NotFound)?;
    let mut project = project_repo.get(source.project_id()).await?.ok_or(CommandError::NotFound)?;

    let duplicate = Dataset::new(
        Uuid::new_v4(),
        source.project_id(),
        name,
        source.source_table_id(),
        Some(source.id()),
        source.schema().clone(),
        source.row_count(),
        source.content_ref().to_string(),
        source.content_fingerprint().to_string(),
        created_at,
        DatasetCreationProvenance::Duplicate { source_dataset_id: source.id() },
    );
    dataset_repo.insert(duplicate.clone()).await?;

    project.add_dataset(duplicate.id());
    project.operation_log_mut().append(ProjectOperationLogEntry::new(Uuid::new_v4(), source.project_id(), duplicate.id(), created_at, "duplicate".to_string()));
    project_repo.save(project).await?;

    Ok(duplicate)
}

/// Calls into the same real registration path the import-pipeline task
/// built (`table_workspace::register_content_as_table`) — same content-
/// addressed Parquet + fingerprinting + idempotent registration, never a
/// shortcut. `creation_source_type = ProjectDatasetExport` (Amendment 4)
/// — never `Import`, so this can never be confused with a CSV-sourced
/// Table at the object-model level. Also appends the Project Operation
/// Log's own "export" entry (Part C) — distinct from the Table Event Log
/// entry `register_content_as_table` appends for the new Table itself;
/// two logs, two entries, one export.
pub async fn export_dataset_as_table(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    table_repo: &impl crate::repositories::TableRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    dataset_id: DatasetId,
    table_name: String,
    created_at: Timestamp,
    created_by: String,
) -> Result<crate::types::Table, CommandError> {
    let dataset = dataset_repo.get(dataset_id).await?.ok_or(CommandError::NotFound)?;
    let mut project = project_repo.get(dataset.project_id()).await?.ok_or(CommandError::NotFound)?;

    let frame = content_store.read(dataset.content_ref()).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;

    let table = table_workspace::register_content_as_table(
        table_repo,
        report_repo,
        content_store,
        frame,
        CreationSource { creation_source_type: CreationSourceType::ProjectDatasetExport, source_project_id: Some(dataset.project_id()), source_dataset_id: Some(dataset.id()) },
        SourceProvenance { source_label: dataset.name().to_string(), source_type: SourceType::ProjectDataset },
        table_name,
        format!("export:{dataset_id}:{}", Uuid::new_v4()),
        Uuid::new_v4(),
        Uuid::new_v4(),
        created_at,
        created_by,
        0,
        vec![],
        None,
        None,
    )
    .await?;

    project.operation_log_mut().append(ProjectOperationLogEntry::new(Uuid::new_v4(), dataset.project_id(), dataset_id, created_at, format!("export_as_table:{}", table.id())));
    project_repo.save(project).await?;

    Ok(table)
}

/// Shared by `run_transformation` (manual, `recipe_ref: None`) and
/// `apply_recipe_to_dataset` (`recipe_ref: Some((recipe_id, version))`)
/// — one implementation, not two, matching every other "two public
/// entry points, one real path" pattern already in this module
/// (`run_pending_plan` -> `run_transformation`, for instance).
///
/// Part C ordering, stated explicitly rather than only asserted: the
/// transformation's own commit — `dataset_repo.save`/`project_repo.save`,
/// which is what makes every step's Project Operation Log entry durable
/// — happens BEFORE `generate_and_register_audit_report` is even called.
/// This function's `Ok(TransformationResult { dataset, .. })` return does
/// not depend on that call's outcome: an Audit Report failure can never
/// turn an already-committed, already-logged transformation into an
/// error return, a rollback, or a retry of the transformation itself —
/// degraded-but-recoverable, same discipline as Inspection's import-time
/// auto-trigger. QA Round 1 (F15) stopped silently discarding that
/// call's `Result` (it was, via `let _ =`, until that fix). QA Round 2
/// (R2) went further: a failure is no longer `eprintln!`-only — the real
/// `AuditReportOutcome` (`Generated`/`NotGenerated { reason }`/
/// `NotApplicable`) is always part of this function's return value, and
/// a failure is additionally appended to the Project Operation Log — see
/// this function's own body for exactly where each happens.
/// SPEC DIVERGENCE FIXED (was SPEC_DIVERGENCES.md#P-1; per the owner's
/// "the frozen specs win" ruling this is now conformed, not just
/// tracked): PROJECT_WORKSPACE_DESIGN_SPEC.md §1.7 ("Dataset mutability
/// precision") and §1.14 Hard Rules 6-7 require a successful
/// Transformation/Recipe execution to create ONE NEW output Dataset,
/// never mutate the input Dataset's data content in place, and never
/// overwrite it. This function now does exactly that: the fetched input
/// Dataset is read-only throughout (never `apply_change`d, never
/// `dataset_repo.save`d), every operation's content is threaded through
/// local working state, and exactly one new `Dataset` is constructed —
/// with `source_dataset_id` pointing back at the real input, the same
/// lineage-preservation mechanism `duplicate_dataset` already
/// established — only after all operations in this call succeed.
///
/// A direct, necessary consequence this fix does NOT resolve (out of
/// this task's authorized scope — it would require redesigning
/// `LineageEdge`'s own shape, not just this function): Lineage's
/// `source_dataset_id`-based traversal (see `report_lineage.rs`'s
/// `DatasetDuplicated` doc comment) cannot distinguish "duplicated" from
/// "produced by a transformation" — a transformation-produced Dataset
/// will now also surface as a `DatasetDuplicated` edge, alongside the
/// (still correct) `TransformationRun` edge describing what actually
/// ran. Nothing is fabricated or lost (both edges are real), but
/// `DatasetDuplicated`'s name is a misnomer in this case. Flagged, not
/// fixed — see this task's own completion report.
async fn run_transformation_steps(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    dataset_id: DatasetId,
    operations: Vec<TransformationOperation>,
    recipe_ref: Option<(Uuid, String)>,
    created_at: Timestamp,
    created_by: String,
) -> Result<TransformationResult, CommandError> {
    let input_dataset = dataset_repo.get(dataset_id).await?.ok_or(CommandError::NotFound)?;
    let mut project = project_repo.get(input_dataset.project_id()).await?.ok_or(CommandError::NotFound)?;
    let engine = NativeTransformationEngine;

    // The real input state, captured once, before any operation runs —
    // the Audit Report's before-counts/fingerprint are these exact
    // values, never recomputed a second way later. `input_dataset`
    // itself is never mutated or saved anywhere below this point.
    let input_dataset_name = input_dataset.name().to_string();
    let input_row_count = input_dataset.row_count();
    let input_column_count = input_dataset.schema().columns.len();
    let input_frame = content_store.read(input_dataset.content_ref()).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;
    let input_schema_fingerprint = crate::repositories::table_import::schema_fingerprint(&input_frame.schema());

    // Allocated up front (not after the loop) so every step's log entry
    // can reference the real output Dataset's id from the start, even
    // though the `Dataset` object itself isn't constructed/inserted
    // until all operations have succeeded.
    let output_dataset_id = Uuid::new_v4();

    let mut current_content_ref = input_dataset.content_ref().to_string();
    let mut current_fingerprint = input_dataset.content_fingerprint().to_string();
    let mut current_schema = input_dataset.schema().clone();
    let mut current_row_count = input_dataset.row_count();

    let mut audit_steps: Vec<crate::types::AuditStep> = Vec::new();
    let mut operation_log_entry_ids: Vec<Uuid> = Vec::new();

    for operation in operations {
        let frame = content_store.read(&current_content_ref).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;
        let content = DatasetContent { dataset_id: output_dataset_id, frame: frame.lazy() };
        let row_count_before = current_row_count;
        let column_count_before = current_schema.columns.len();
        let mut results = engine.transform(content, operation.clone()).map_err(|e| CommandError::Transform(e))?;

        let new_fingerprint = data_fingerprint(&results.frame).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;
        let content_ref = content_store.write_if_absent(&new_fingerprint, &mut results.frame).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;

        let row_count_after = results.row_count();
        let column_count_after = results.schema().columns.len();
        let label = format!("{operation:?}");

        current_content_ref = content_ref;
        current_fingerprint = new_fingerprint;
        current_schema = results.schema();
        current_row_count = results.row_count();

        // Rule 6/INV-020: appended for every single operation, regardless
        // of how small/fast it was — no batching exception. Tagged with
        // the OUTPUT Dataset's id (the one this step is helping produce),
        // not the input's — consistent with `duplicate_dataset`'s own
        // log entry, which is tagged with the duplicate's id, not the
        // source's.
        let entry_id = Uuid::new_v4();
        let entry = match &recipe_ref {
            // The one real place a Recipe-driven step's
            // `recipe_id`/`recipe_version` is actually recorded.
            Some((recipe_id, recipe_version)) => {
                ProjectOperationLogEntry::new_recipe_transformation(entry_id, input_dataset.project_id(), output_dataset_id, created_at, label, operation.clone(), *recipe_id, recipe_version.clone())
            }
            None => ProjectOperationLogEntry::new_transformation(entry_id, input_dataset.project_id(), output_dataset_id, created_at, label, operation.clone()),
        };
        project.operation_log_mut().append(entry);
        operation_log_entry_ids.push(entry_id);

        audit_steps.push(crate::types::AuditStep { operation, operation_log_entry_id: entry_id, row_count_before, row_count_after, column_count_before, column_count_after });
    }

    // Zero operations: nothing happened, so nothing to create and
    // nothing to audit — return the input Dataset unchanged, exactly as
    // it was (never touched above).
    if audit_steps.is_empty() {
        return Ok(TransformationResult { dataset: input_dataset, audit_report: AuditReportOutcome::NotApplicable });
    }

    // Exactly one new output Dataset, per call — never per internal
    // step — matching "Successful Transformation or Recipe execution
    // creates one new output Dataset" (singular). `source_dataset_id`
    // preserves lineage back to the real input; `source_table_id` is
    // carried forward unchanged, same as `duplicate_dataset`, so the
    // new Dataset still knows its ultimate imported-Table origin.
    let mut output_dataset = Dataset::new(
        output_dataset_id,
        input_dataset.project_id(),
        input_dataset.name().to_string(),
        input_dataset.source_table_id(),
        Some(input_dataset.id()),
        current_schema,
        current_row_count,
        current_content_ref,
        current_fingerprint,
        created_at,
        // Phase 3 item 2: the real list of every log entry this output's
        // creation is actually backed by — Lineage reads this directly,
        // never re-derives it later by scanning the log for entries that
        // happen to share this Dataset's id.
        DatasetCreationProvenance::TransformationOutput { input_dataset_id: input_dataset.id(), operation_log_entry_ids: operation_log_entry_ids.clone() },
    );
    dataset_repo.insert(output_dataset.clone()).await?;
    project.add_dataset(output_dataset.id());

    // The real commit — this line is what makes the new output Dataset
    // and every step's log entry durable. Everything after it is Audit
    // Report generation, whose failure must never affect what already
    // happened here. The input Dataset is never saved — it was never
    // mutated in the first place.
    //
    // QA Round 2, R2: `project.clone()`, not a move — on an Audit Report
    // failure below, one further log entry is appended and this same
    // already-committed Project is saved a second time. The ordering
    // above (per-step entries durable before the Audit Report is even
    // attempted) is unchanged; this only keeps a usable copy around for
    // afterward instead of giving it up entirely.
    project_repo.save(project.clone()).await?;

    // Automatic, never manually triggered — matches Inspection's
    // import-time auto-trigger exactly. A failure here still never rolls
    // back or fails the already-committed transformation above. Round 1
    // (F15) stopped silently discarding this call's `Result` and made a
    // *successful* Audit Report reachable via `output_dataset`'s own
    // `report_refs()` (the same `RegistrationOutcome`-handling pattern
    // `run_validation_on_dataset`/`run_analysis_on_dataset` already use),
    // but left a *failed* attempt as `eprintln!`-only — invisible in a
    // desktop app with no visible stderr. Round 2 (R2) closes that: the
    // real outcome, success or failure, is now always carried forward on
    // the returned `TransformationResult`, and a failure is additionally
    // appended to the Project Operation Log below.
    let audit_report_outcome = match generate_and_register_audit_report(
        report_repo,
        input_dataset.project_id(),
        input_dataset.id(),
        output_dataset.id(),
        input_dataset_name,
        output_dataset.name().to_string(),
        recipe_ref,
        audit_steps,
        input_row_count,
        output_dataset.row_count(),
        input_column_count,
        output_dataset.schema().columns.len(),
        input_schema_fingerprint,
        operation_log_entry_ids,
        created_at,
        created_by,
    )
    .await
    {
        Ok(RegistrationOutcome::Registered { report_id } | RegistrationOutcome::RegisteredButUnavailable { report_id, .. } | RegistrationOutcome::Idempotent { report_id }) => {
            output_dataset.add_report_ref(report_id);
            // Best-effort, same reasoning as the match arm below: this
            // Dataset's existence and content are already fully
            // committed above: a failure persisting this one extra
            // report reference must not turn that into an error.
            if let Err(err) = dataset_repo.save(output_dataset.clone()).await {
                eprintln!("failed to attach Audit Report reference to Dataset {}: {err}", output_dataset.id());
            }
            AuditReportOutcome::Generated { report_id }
        }
        Err(err) => {
            // QA Round 2, R2: the real cause is carried forward on the
            // returned `TransformationResult` (and, below, appended to
            // the Project Operation Log) instead of only ever reaching
            // stderr — a desktop app has no visible stderr, so that
            // alone was never actually visible to a user, only to
            // whoever happened to be watching a terminal.
            eprintln!("audit report generation failed for Dataset {}: {err}", output_dataset.id());
            let reason = err.to_string();
            // Reuses the existing generic entry shape every other
            // untyped Project action already appends through (see
            // `ProjectOperationLogEntry::new`'s own callers) — not a new
            // log entry type, and not a mutation of any of this run's
            // already-appended per-step entries above (INV-004/005):
            // this is one further, separate `append()`.
            project.operation_log_mut().append(ProjectOperationLogEntry::new(
                Uuid::new_v4(),
                input_dataset.project_id(),
                output_dataset.id(),
                created_at,
                format!("audit_report_not_generated: {reason}"),
            ));
            if let Err(err) = project_repo.save(project).await {
                eprintln!("failed to append audit_report_not_generated log entry for Dataset {}: {err}", output_dataset.id());
            }
            AuditReportOutcome::NotGenerated { reason }
        }
    };

    Ok(TransformationResult { dataset: output_dataset, audit_report: audit_report_outcome })
}

/// The automatic trigger itself — deliberately NOT `pub`: per the Audit
/// Report task's spec, `generate_audit_report` is never manually
/// triggered by any workspace or command, only called from within
/// `run_transformation_steps` above. Rust's own privacy rules enforce
/// this structurally (no other module can name this function), not just
/// by convention — see `report_audit_tests.rs`'s own structural test for
/// the compiler-independent confirmation of the same fact.
#[allow(clippy::too_many_arguments)]
async fn generate_and_register_audit_report(
    report_repo: &impl ReportRepository,
    project_id: ProjectId,
    input_dataset_id: DatasetId,
    output_dataset_id: DatasetId,
    input_dataset_name: String,
    output_dataset_name: String,
    recipe_ref: Option<(Uuid, String)>,
    steps: Vec<crate::types::AuditStep>,
    row_count_before: u64,
    row_count_after: u64,
    column_count_before: usize,
    column_count_after: usize,
    input_schema_fingerprint: String,
    operation_log_entry_ids: Vec<Uuid>,
    created_at: Timestamp,
    created_by: String,
) -> Result<RegistrationOutcome, CommandError> {
    let step_count = steps.len();
    let content = crate::types::AuditContent {
        // Per PROJECT_WORKSPACE_DESIGN_SPEC.md §1.7/§1.14 rules 6-7 (the
        // fix this task applied): a real new output Dataset, distinct
        // from the input, for the first time — these two ids genuinely
        // differ now.
        run_summary: format!("{step_count} transformation step(s) applied to Dataset {input_dataset_id}, producing new Dataset {output_dataset_id}"),
        input_dataset_id,
        input_dataset_name,
        output_dataset_id,
        output_dataset_name,
        recipe_id: recipe_ref.as_ref().map(|(id, _)| *id),
        recipe_version: recipe_ref.map(|(_, v)| v),
        steps,
        row_count_before,
        row_count_after,
        column_count_before,
        column_count_after,
        transformation_catalogue_version: crate::engines::TRANSFORMATION_CATALOGUE_VERSION.to_string(),
        input_schema_fingerprint,
        operation_log_entry_ids: operation_log_entry_ids.clone(),
    };

    let report_engine = NativeReportEngine;
    // Part D: "transformation_engine" is the real, already-used name of
    // the engine that actually ran this — `NativeTransformationEngine`/
    // `TransformationEngine` (engines/transformation/mod.rs). Checked
    // directly, not guessed: no `recipe_runtime` concept exists anywhere
    // in this codebase — a Recipe is just a named, saved sequence of the
    // same operations (`Recipe`'s own doc comment), applied by the exact
    // same `NativeTransformationEngine`, not a separate runtime — so
    // using a fictional second engine name for the recipe-driven case
    // would misrepresent what actually ran.
    let generated = report_engine.generate_audit_report(content, project_id, Uuid::new_v4(), "transformation_engine".to_string(), created_by.clone(), created_at);

    let content_bytes = serde_json::to_vec(&generated.content).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;
    let entry_ids_key = operation_log_entry_ids.iter().map(|id| id.to_string()).collect::<Vec<_>>().join(",");
    let idempotency_key = format!("{output_dataset_id}:audit_report:{entry_ids_key}:{}", generated.report.content_hash());

    let request = ReportRegistrationRequest {
        report_registration_request_id: Uuid::new_v4(),
        idempotency_key,
        report_id: generated.report.report_id(),
        report_title: generated.report.report_title().to_string(),
        report_schema_version: generated.report.report_schema_version().to_string(),
        created_at: generated.report.created_at(),
        created_by: generated.report.created_by().to_string(),
        source_context: generated.report.source_context().clone(),
        source_event_ref: generated.report.source_event_ref().clone(),
        content_format: generated.report.content_format().to_string(),
        content_hash: generated.report.content_hash().to_string(),
        content_bytes,
        knowledge_refs: generated.report.knowledge_refs().to_vec(),
        log_refs: generated.report.log_refs().to_vec(),
    };

    Ok(report_repo.register_audit_report(request).await?)
}

/// Delegates entirely to `NativeTransformationEngine` via
/// `run_transformation_steps` — this command's only job is Project-
/// context bookkeeping (Part B). Part C: every operation in `operations`
/// appends its OWN Project Operation Log entry — no batching, no
/// exception for a "small" operation (Rule 6/INV-020). No Recipe drove
/// this call (`recipe_ref: None`) — the resulting Audit Report's
/// `recipe_id`/`recipe_version` are `None`, even if `operations` happens
/// to match a Recipe's steps by coincidence.
pub async fn run_transformation(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    dataset_id: DatasetId,
    operations: Vec<TransformationOperation>,
    created_at: Timestamp,
    created_by: String,
) -> Result<TransformationResult, CommandError> {
    run_transformation_steps(dataset_repo, project_repo, report_repo, content_store, dataset_id, operations, None, created_at, created_by).await
}

pub async fn save_pending_plan(
    plan_repo: &impl PendingPlanRepository,
    project_id: ProjectId,
    dataset_id: DatasetId,
    name: String,
    operations: Vec<TransformationOperation>,
    created_at: Timestamp,
) -> Result<PendingTransformationPlan, CommandError> {
    let plan = PendingTransformationPlan::new(Uuid::new_v4(), project_id, dataset_id, name, operations, created_at);
    plan_repo.save(plan.clone()).await?;
    Ok(plan)
}

pub async fn load_pending_plan(plan_repo: &impl PendingPlanRepository, plan_id: Uuid) -> Result<PendingTransformationPlan, CommandError> {
    plan_repo.get(plan_id).await?.ok_or(CommandError::NotFound)
}

/// QA Round 1, F14: the smallest read-only addition this finding needs
/// — `PendingPlanRepository::list_by_project` already existed (and is
/// already exercised by `run_pending_plan`'s own test coverage, by way
/// of `get`), it just had no command wrapping it. A pure read: no
/// `project_repo`/`report_repo` touched, no Operation Log entry, no
/// Dataset or Project mutation of any kind.
pub async fn list_pending_plans(plan_repo: &impl PendingPlanRepository, project_id: ProjectId) -> Result<Vec<PendingTransformationPlan>, CommandError> {
    Ok(plan_repo.list_by_project(project_id).await?)
}

/// Applies every operation in the saved plan via `run_transformation` —
/// the exact same per-operation logging path, not a second one, so a
/// plan-run is indistinguishable in the log from the same operations run
/// ad hoc (Part C's "no bypass" concern).
pub async fn run_pending_plan(
    plan_repo: &impl PendingPlanRepository,
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    plan_id: Uuid,
    created_at: Timestamp,
    created_by: String,
) -> Result<TransformationResult, CommandError> {
    let plan = plan_repo.get(plan_id).await?.ok_or(CommandError::NotFound)?;
    run_transformation(dataset_repo, project_repo, report_repo, content_store, plan.dataset_id(), plan.operations().to_vec(), created_at, created_by).await
}

/// ADR 0011 / RECIPE_SYSTEM_DESIGN_SPEC.md ch.3: promotion derived from
/// the output Dataset's real transformation lineage — the discarded
/// manual `step_range` design (formerly `promote_operation_log_to_recipe`)
/// is gone entirely, not bridged or kept reachable, per the spec's own
/// freeze statement ("superseded and discarded in its entirety") and
/// this task's explicit instruction not to ship it.
///
/// Walks `Dataset::creation_provenance()` backward from
/// `output_dataset_id` — the same traversal shape
/// `commands::build_lineage_content` already performs for its own
/// upstream walk (§3.4's "the system derives the effective successful
/// transformation sequence from the Project Operation Log lineage of
/// that output Dataset," resolved conservatively per this ADR's own
/// spec-question #1). `Duplicate` hops are walked through (lineage
/// continues) but contribute no Snapshot Step, since a duplicate is not
/// a transformation (§3.6); `Imported` is the terminal case. Each
/// `TransformationOutput` hop's `operation_log_entry_ids` are resolved
/// against the real Project Operation Log entries and must each carry a
/// real `transformation_operation` — any entry that doesn't is a block,
/// never a silent skip (§3.8/§3.14).
pub async fn promote_recipe_from_dataset_lineage(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    project_id: ProjectId,
    output_dataset_id: DatasetId,
    snapshot_name: String,
    created_at: Timestamp,
    created_by: String,
) -> Result<ProjectRecipeSnapshot, CommandError> {
    let mut project = project_repo.get(project_id).await?.ok_or(CommandError::NotFound)?;
    if !project.dataset_ids().contains(&output_dataset_id) {
        return Err(ProjectWorkspaceError::OutputDatasetNotInProject(output_dataset_id, project_id).into());
    }

    // Backward walk, collecting each transformation hop's (output_id,
    // entry_ids, input_id) in the order encountered (i.e. reverse
    // chronological) — reversed below into real execution order.
    let mut hops: Vec<(DatasetId, Vec<LogEntryId>, DatasetId)> = Vec::new();
    let mut current = output_dataset_id;
    loop {
        let dataset = dataset_repo.get(current).await?.ok_or(CommandError::NotFound)?;
        match dataset.creation_provenance() {
            DatasetCreationProvenance::TransformationOutput { input_dataset_id, operation_log_entry_ids } => {
                hops.push((current, operation_log_entry_ids.clone(), *input_dataset_id));
                current = *input_dataset_id;
            }
            // §3.6: a duplicate is never a promotable entry — walked
            // through for lineage continuity, contributing no step.
            DatasetCreationProvenance::Duplicate { source_dataset_id } => {
                current = *source_dataset_id;
            }
            // Terminal: the chain originates at an imported Table, not
            // a further transformation.
            DatasetCreationProvenance::Imported { .. } => break,
        }
    }
    hops.reverse();

    let mut steps: Vec<SnapshotStep> = Vec::new();
    let mut source_log_entry_ids: Vec<LogEntryId> = Vec::new();
    let mut display_order: u32 = 0;
    for (hop_output_id, entry_ids, hop_input_id) in hops {
        for entry_id in entry_ids {
            let entry = project.operation_log().entries().iter().find(|e| e.id() == entry_id).ok_or(ProjectWorkspaceError::UnresolvedLineageLogEntry(entry_id))?;
            let operation = entry.transformation_operation().cloned().ok_or(ProjectWorkspaceError::UnresolvedLineageLogEntry(entry_id))?;
            steps.push(SnapshotStep::new(display_order, entry_id, vec![hop_input_id], hop_output_id, operation));
            source_log_entry_ids.push(entry_id);
            display_order += 1;
        }
    }
    if steps.is_empty() {
        return Err(ProjectWorkspaceError::NoTransformationStepsInLineage.into());
    }

    let snapshot_id = Uuid::new_v4();
    let snapshot_hash = compute_snapshot_hash(project_id, &source_log_entry_ids, &steps);
    let snapshot = ProjectRecipeSnapshot::new(snapshot_id, project_id, snapshot_name, source_log_entry_ids, output_dataset_id, steps, snapshot_hash, created_at, created_by);

    project.add_snapshot(snapshot.clone());
    // §3.2 "Record promotion event" — a Project-level audit entry for
    // the promotion itself (not a Transformation step: this entry
    // carries no `transformation_operation`, so it can never itself be
    // re-promoted).
    project.operation_log_mut().append(ProjectOperationLogEntry::new(Uuid::new_v4(), project_id, output_dataset_id, created_at, format!("promote_recipe_snapshot:{snapshot_id}")));
    project_repo.save(project).await?;

    Ok(snapshot)
}

/// §3.12's minimum hash inputs, the same `sha256`-over-canonical-fields
/// pattern `validation_ruleset_import_export.rs`'s `compute_package_hash`
/// already established — reused, not reinvented.
fn compute_snapshot_hash(project_id: ProjectId, source_log_entry_ids: &[LogEntryId], steps: &[SnapshotStep]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(project_id.as_bytes());
    for id in source_log_entry_ids {
        hasher.update(id.as_bytes());
    }
    hasher.update(serde_json::to_vec(steps).expect("SnapshotStep always serializes"));
    format!("sha256:{}", hex::encode(hasher.finalize()))
}

/// §4.9's dataset_binding_contract minimum hash inputs, same pattern.
fn compute_recipe_hash(steps: &[RecipeStep], bindings: &[DatasetBinding]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(serde_json::to_vec(steps).expect("RecipeStep always serializes"));
    hasher.update(serde_json::to_vec(bindings).expect("DatasetBinding always serializes"));
    format!("sha256:{}", hex::encode(hasher.finalize()))
}

/// ADR 0011 / RECIPE_SYSTEM_DESIGN_SPEC.md ch.4: Duplicate is the sole,
/// atomic bridge from an immutable Project Recipe Snapshot to an
/// editable draft Reusable Recipe (§4.1). Never modifies the source
/// Snapshot or the Project Operation Log (§4.3/§4.13 rule 6-7) — this
/// function takes `&impl ProjectRepository` only to *read* the Snapshot,
/// and never calls `project_repo.save`.
pub async fn duplicate_project_recipe_snapshot(
    project_repo: &impl ProjectRepository,
    knowledge_repo: &impl KnowledgeRepository,
    project_id: ProjectId,
    snapshot_id: Uuid,
    new_recipe_name: String,
    created_at: Timestamp,
    created_by: String,
) -> Result<Recipe, CommandError> {
    let project = project_repo.get(project_id).await?.ok_or(CommandError::NotFound)?;
    let snapshot = project.snapshot(snapshot_id).ok_or(ProjectWorkspaceError::SnapshotNotFound(snapshot_id))?;
    // §4.5: block duplicate if the source snapshot has no steps.
    if snapshot.steps().is_empty() {
        return Err(ProjectWorkspaceError::SnapshotNotFound(snapshot_id).into());
    }
    // ADR 0011's explicitly-flagged real gap: block rather than silently
    // mis-bind a lineage this minimal subset's single binding can't
    // represent (see `MultiInputStepNotSupported`'s own doc comment).
    if let Some(bad) = snapshot.steps().iter().find(|s| s.resolved_input_dataset_ids().len() != 1) {
        return Err(ProjectWorkspaceError::MultiInputStepNotSupported(bad.display_order(), bad.resolved_input_dataset_ids().len()).into());
    }

    let last_index = snapshot.steps().len() - 1;
    let recipe_steps: Vec<RecipeStep> = snapshot
        .steps()
        .iter()
        .enumerate()
        .map(|(i, s)| {
            // §4.8's step conversion table maps `resolved_input_dataset_ids`
            // -> `input_bindings`/`resolved_output_dataset_id` ->
            // `output_binding` — see `RecipeStep`'s own doc comment for why
            // only the first/last step of this minimal subset's single-
            // chain model carries a real binding.
            let input_bindings = if i == 0 { vec!["primary_dataset".to_string()] } else { vec![] };
            let output_binding = if i == last_index { Some("primary_output".to_string()) } else { None };
            RecipeStep::new(s.display_order(), true, input_bindings, output_binding, s.operation().clone())
        })
        .collect();

    // §4.9: the one binding this minimal subset's lineage model ever
    // needs — every step's single resolved input ultimately traces back
    // to the one real Project Dataset this binding stands in for.
    let dataset_bindings = vec![DatasetBinding { binding_name: "primary_dataset".to_string(), binding_role: "main_input".to_string(), required: true }];
    let recipe_hash = compute_recipe_hash(&recipe_steps, &dataset_bindings);
    // §4.7/Amendment 5: "0.1.0", never hard-coded as already valid.
    let version = RecipeVersion::new(
        Uuid::new_v4(),
        "0.1.0".to_string(),
        created_at,
        created_by.clone(),
        "Initial duplicate from Project Recipe Snapshot.".to_string(),
        recipe_steps,
        dataset_bindings,
        recipe_hash,
    );
    let recipe = Recipe::new(Uuid::new_v4(), new_recipe_name, snapshot_id, project_id, created_at, created_by, vec![], String::new(), version);
    knowledge_repo.store_recipe(recipe.clone()).await?;
    Ok(recipe)
}

/// ch.6 "Validate Definition" — recomputes and returns the named
/// version's `definition_status`, the step the spec requires before a
/// freshly-duplicated `pending_validation` draft may release (Amendment
/// 6). Minimal V1 diagnostic (ADR 0011): "has at least one enabled
/// step" only.
pub async fn validate_recipe_definition(knowledge_repo: &impl KnowledgeRepository, recipe_id: Uuid, recipe_version_id: Uuid) -> Result<RecipeDefinitionStatus, CommandError> {
    let mut recipe = knowledge_repo.get_recipe(recipe_id).await?.ok_or(CommandError::NotFound)?;
    let status = recipe.validate_version_definition(recipe_version_id)?;
    knowledge_repo.store_recipe(recipe).await?;
    Ok(status)
}

/// §2.6/§10.2 "Save New Version (release)" — wraps the real
/// `activate_version`, which already enforces "only Draft may activate"
/// and "definition_status must be Valid" (never hard-coded, never
/// skipped for a version still `pending_validation`).
pub async fn release_recipe_version(knowledge_repo: &impl KnowledgeRepository, recipe_id: Uuid, recipe_version_id: Uuid, at: Timestamp, by: String) -> Result<(), CommandError> {
    let mut recipe = knowledge_repo.get_recipe(recipe_id).await?.ok_or(CommandError::NotFound)?;
    recipe.activate_version(recipe_version_id, at, by)?;
    knowledge_repo.store_recipe(recipe).await?;
    Ok(())
}

/// ADR 0011 / RECIPE_SYSTEM_DESIGN_SPEC.md ch.10/11: Apply Recipe —
/// executes an exact **active** Recipe Version's enabled steps against
/// `dataset_id`, the real resolution of this minimal subset's one
/// `primary_dataset` binding (§10.6: "bindings are resolved only inside
/// Project context"). Delegates to `run_transformation_steps`, the same
/// real engine/logging path every other Transformation call uses —
/// never a second "recipe runtime" (ch.10's own §10.10 "must not alter
/// the Reusable Recipe definition" is automatically satisfied: this
/// function never calls any `&mut Recipe` method). §10.2/§10.4: Draft,
/// Superseded and Archived versions are rejected before any content is
/// touched, never allowed to run "just this once."
pub async fn apply_recipe_to_dataset(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    knowledge_repo: &impl KnowledgeRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    dataset_id: DatasetId,
    recipe_id: Uuid,
    recipe_version_id: Uuid,
    created_at: Timestamp,
    created_by: String,
) -> Result<TransformationResult, CommandError> {
    let recipe = knowledge_repo.get_recipe(recipe_id).await?.ok_or(CommandError::NotFound)?;
    let version = recipe.version(recipe_version_id).ok_or(CommandError::NotFound)?;
    if version.version_state() != RecipeVersionState::Active {
        return Err(ProjectWorkspaceError::RecipeVersionNotActive(recipe_version_id, version.version_state()).into());
    }

    // §10.9: execution order is `display_order` ascending (already the
    // Vec's own order — construction never reorders), disabled steps
    // skipped.
    let operations: Vec<TransformationOperation> = version.steps().iter().filter(|s| s.enabled()).map(|s| s.operation().clone()).collect();
    let recipe_ref = Some((recipe_id, version.version_number().to_string()));
    run_transformation_steps(dataset_repo, project_repo, report_repo, content_store, dataset_id, operations, recipe_ref, created_at, created_by).await
}

/// Delegates to the existing Validation Engine with `ValidationTarget::
/// Dataset` and a real `project_id` — largely wiring, since the engine
/// already handles this target type (verified: `dataset_target_requires_
/// project_id_and_routes_to_project_operation_log` already passes).
/// Appends the Project Operation Log's own "run_validation" entry — the
/// Validation Engine itself never writes to any log (INV-010).
///
/// SPEC DIVERGENCE (SPEC_DIVERGENCES.md#V-6): the entry this appends
/// (`ProjectOperationLogEntry::new`) carries only `id, project_id,
/// dataset_id, recorded_at, operation` — none of `ruleset_id`,
/// `ruleset_version_id`, `execution_id`, `result_status`,
/// `validation_report_id`, or `actor` that VALIDATION_DESIGN_SPEC.md
/// §4.20/§5.14/§9.4/§9.9 (and CLAUDE.md's own INV-001) require on this
/// exact event. This claim is technically true ("the log entry is
/// appended") but materially understates what's missing from it. Not
/// fixed inline — the log entry's own shape would need to change; see
/// the tracked gap.
#[allow(clippy::too_many_arguments)]
pub async fn run_validation_on_dataset(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    knowledge_repo: &impl KnowledgeRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    detail_store: &DetailTableStore,
    dataset_id: DatasetId,
    ruleset_id: ValidationRulesetId,
    ruleset_version_id: Uuid,
    created_at: Timestamp,
    created_by: String,
) -> Result<RegistrationOutcome, CommandError> {
    let mut dataset = dataset_repo.get(dataset_id).await?.ok_or(CommandError::NotFound)?;
    let project_id = dataset.project_id();
    let mut project = project_repo.get(project_id).await?.ok_or(CommandError::NotFound)?;

    let ruleset = knowledge_repo.get_validation_ruleset(ruleset_id).await?.ok_or(CommandError::NotFound)?;
    let version = ruleset.version(ruleset_version_id).ok_or(CommandError::NotFound)?;

    // Execution-time gate (ADR 0008's acknowledged gap, closed here):
    // `activate_version()` only ever checks these at the moment of
    // promotion. Nothing downstream re-checks them, so a version that
    // reached `Active` before this diagnostics engine existed — or one
    // that reaches the system through any future deserialization
    // boundary with a hand-built/corrupted `Active`+`Invalid`
    // combination — must still be caught here rather than trusted on
    // the strength of `version_state` alone.
    if version.version_state() != VersionState::Active {
        return Err(CommandError::ValidationVersionNotActive { version_id: ruleset_version_id, state: version.version_state() });
    }
    if version.definition_status() == DefinitionStatus::Invalid {
        return Err(CommandError::ValidationVersionDefinitionInvalid { version_id: ruleset_version_id });
    }

    let frame = content_store.read(dataset.content_ref()).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;
    let content = DatasetContent { dataset_id, frame: frame.lazy() };
    let (results, metadata, affected_rows_content) = validate_standard(ValidationTarget::Dataset { content, project_id }, ruleset_id, version, created_by.clone(), created_at, "0.1.0", &|_| false);

    // Part B: every `AffectedRowsRef` the engine just constructed is
    // written for real here — the one place storage I/O happens
    // (INV-008), never inside the engine itself.
    for (reference, mut rows) in affected_rows_content {
        detail_store.write(&reference, &mut rows).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;
    }

    let overall_status = results.summary.overall_status;
    let report_engine = NativeReportEngine;
    let generated = report_engine.generate_validation_report(results, metadata, version, SourceContext::for_project_dataset(project_id, dataset_id), created_by.clone(), created_at);
    let outcome = register_generated_validation_report(report_repo, &generated).await?;

    let mut report_id_for_log: Option<ReportId> = None;
    if let RegistrationOutcome::Registered { report_id } | RegistrationOutcome::RegisteredButUnavailable { report_id, .. } = outcome {
        report_id_for_log = Some(report_id);
        dataset.add_report_ref(report_id);
        dataset_repo.save(dataset).await?;
    }
    // SPEC DIVERGENCE CONFORMED (was SPEC_DIVERGENCES.md#V-6; per the
    // owner's "the frozen specs win" ruling, Phase 1 of the
    // conform-to-spec task fixed this): per
    // VALIDATION_DESIGN_SPEC.md §4.20/§5.14/§9.9, carries the real
    // ruleset/version/execution/report identifiers and actor, not just
    // a bare "run_validation" label.
    project.operation_log_mut().append(ProjectOperationLogEntry::new_validation_run(
        Uuid::new_v4(),
        project_id,
        dataset_id,
        created_at,
        "run_validation".to_string(),
        ruleset_id,
        ruleset_version_id,
        generated.report.execution_id(),
        report_id_for_log,
        format!("{overall_status:?}"),
        created_by,
    ));
    project_repo.save(project).await?;

    Ok(outcome)
}

async fn register_generated_validation_report(report_repo: &impl ReportRepository, generated: &crate::engines::report::GeneratedValidationReport) -> Result<RegistrationOutcome, CommandError> {
    let content_bytes = serde_json::to_vec(&generated.content).unwrap_or_default();
    let request = crate::types::report_registration::ValidationReportRegistrationRequest {
        report_registration_request_id: Uuid::new_v4(),
        idempotency_key: format!("{}:validation_report:{}", generated.report.report_id(), generated.report.content_hash()),
        report_id: generated.report.report_id(),
        report_title: generated.report.report_title().to_string(),
        report_schema_version: generated.report.report_schema_version().to_string(),
        report_template_version: generated.report.report_template_version().to_string(),
        created_at: generated.report.created_at(),
        created_by: generated.report.created_by().to_string(),
        source_context: generated.report.source_context().clone(),
        source_event_ref: generated.report.source_event_ref().clone(),
        source_validation_result_id: generated.report.source_validation_result_id(),
        execution_id: generated.report.execution_id(),
        content_format: generated.report.content_format().to_string(),
        content_hash: generated.report.content_hash().to_string(),
        content_bytes,
        knowledge_refs: generated.report.knowledge_refs().to_vec(),
        log_refs: Vec::new(),
    };
    Ok(report_repo.register_validation_report(request).await?)
}

/// Delegates to the existing Analysis Engine with `AnalysisTarget::
/// Dataset` and a real `project_id` — same wiring shape as
/// `run_validation_on_dataset`; see that function's doc comment.
#[allow(clippy::too_many_arguments)]
pub async fn run_analysis_on_dataset(
    dataset_repo: &impl DatasetRepository,
    project_repo: &impl ProjectRepository,
    knowledge_repo: &impl KnowledgeRepository,
    report_repo: &impl ReportRepository,
    content_store: &ParquetContentStore,
    detail_store: &DetailTableStore,
    dataset_id: DatasetId,
    ruleset_id: AnalysisRulesetId,
    ruleset_version_id: Uuid,
    created_at: Timestamp,
    created_by: String,
) -> Result<RegistrationOutcome, CommandError> {
    let mut dataset = dataset_repo.get(dataset_id).await?.ok_or(CommandError::NotFound)?;
    let project_id = dataset.project_id();
    let mut project = project_repo.get(project_id).await?.ok_or(CommandError::NotFound)?;

    let ruleset = knowledge_repo.get_analysis_ruleset(ruleset_id).await?.ok_or(CommandError::NotFound)?;
    let version = ruleset.version(ruleset_version_id).ok_or(CommandError::NotFound)?;

    // Execution-time gate — see the identical comment in
    // `run_validation_on_dataset` above; same reasoning, same ADR 0008
    // gap being closed.
    if version.version_state() != AnalysisVersionState::Active {
        return Err(CommandError::AnalysisVersionNotActive { version_id: ruleset_version_id, state: version.version_state() });
    }
    if version.definition_status() == DefinitionStatus::Invalid {
        return Err(CommandError::AnalysisVersionDefinitionInvalid { version_id: ruleset_version_id });
    }

    let frame = content_store.read(dataset.content_ref()).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;
    let content = DatasetContent { dataset_id, frame: frame.lazy() };
    let (result, metadata, output_table_content) = analyse_standard(AnalysisTarget::Dataset { content, project_id }, ruleset_id, version, created_by.clone(), created_at, "0.1.0", &|_| false);

    // Captured before `result` moves into `generate_analysis_report`
    // below — same reasoning as `run_validation_on_dataset`'s
    // `overall_status` capture.
    let execution_id = result.execution_id;
    let execution_status = result.execution_status;

    // Part B: every `OutputTableRef` the engine just constructed is
    // written for real here — same reasoning as
    // `run_validation_on_dataset` above.
    for (reference, mut table) in output_table_content {
        detail_store.write(&reference, &mut table).map_err(|e| CommandError::Repository(crate::repositories::RepositoryError::Backend(e.to_string())))?;
    }

    let report_engine = NativeReportEngine;
    let generated = report_engine.generate_analysis_report(result, metadata, version, SourceContext::for_project_dataset(project_id, dataset_id), created_by.clone(), created_at);
    let outcome = register_generated_analysis_report(report_repo, &generated).await?;

    let mut report_id_for_log: Option<ReportId> = None;
    if let RegistrationOutcome::Registered { report_id } | RegistrationOutcome::RegisteredButUnavailable { report_id, .. } = outcome {
        report_id_for_log = Some(report_id);
        dataset.add_report_ref(report_id);
        dataset_repo.save(dataset).await?;
    }
    // SPEC DIVERGENCE CONFORMED (Phase 2 item 2, parity with
    // run_validation_on_dataset's own Phase 1 item 4 fix): per
    // ANALYSIS_DESIGN_SPEC.md §9.3/§9.7/§9.9, carries the real
    // ruleset/version/execution/report identifiers and actor, not just
    // a bare "run_analysis" label.
    // SPEC DIVERGENCE CONFORMED (Phase 2 item 2, parity with
    // run_validation_on_dataset's own Phase 1 item 4 fix): per
    // ANALYSIS_DESIGN_SPEC.md §9.3/§9.7/§9.9, carries the real
    // ruleset/version/execution/report identifiers and actor, not just
    // a bare "run_analysis" label.
    project.operation_log_mut().append(ProjectOperationLogEntry::new_analysis_run(
        Uuid::new_v4(),
        project_id,
        dataset_id,
        created_at,
        "run_analysis".to_string(),
        ruleset_id,
        ruleset_version_id,
        execution_id,
        report_id_for_log,
        format!("{execution_status:?}"),
        created_by,
    ));
    project_repo.save(project).await?;

    Ok(outcome)
}

async fn register_generated_analysis_report(report_repo: &impl ReportRepository, generated: &crate::engines::report::GeneratedAnalysisReport) -> Result<RegistrationOutcome, CommandError> {
    let content_bytes = serde_json::to_vec(&generated.content).unwrap_or_default();
    let request = crate::types::report_registration::ReportRegistrationRequest {
        report_registration_request_id: Uuid::new_v4(),
        idempotency_key: format!("{}:analysis_report:{}", generated.report.report_id(), generated.report.content_hash()),
        report_id: generated.report.report_id(),
        report_title: generated.report.report_title().to_string(),
        report_schema_version: generated.report.report_schema_version().to_string(),
        created_at: generated.report.created_at(),
        created_by: generated.report.created_by().to_string(),
        source_context: generated.report.source_context().clone(),
        source_event_ref: generated.report.source_event_ref().clone(),
        content_format: generated.report.content_format().to_string(),
        content_hash: generated.report.content_hash().to_string(),
        content_bytes,
        knowledge_refs: generated.report.knowledge_refs().to_vec(),
        log_refs: Vec::new(),
    };
    Ok(report_repo.register_analysis_report(request).await?)
}
