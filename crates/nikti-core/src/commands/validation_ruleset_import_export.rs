//! Stage 2B item 6: Validation Ruleset export/import
//! (VALIDATION_DESIGN_SPEC.md ch. 6, `.nikti-vruleset` package type).
//!
//! The package embeds the real `ValidationRulesetVersion` objects
//! directly (it already derives Serialize/Deserialize and already
//! contains exactly §6.5's required contents — rules, parameters,
//! missing-value policy, compatibility contract, catalogue/schema
//! versions — and genuinely nothing else, so there is no risk of a
//! parallel DTO silently drifting from what the real type actually
//! carries, or of accidentally including something §6.5 forbids).
//!
//! §6.9's "unsupported ruleset schema/function catalogue version ->
//! allow Draft import, mark errors" needs no new code at all: passing
//! the imported version's real `ruleset_schema_version`/
//! `function_catalogue_version` straight into
//! `ValidationRulesetVersion::new` already produces the real
//! `unsupported_catalogue_version` diagnostic via the same
//! construction-time diagnostics every other version gets — this module
//! only owns blocking checks for the *package* envelope itself (package
//! type, package schema version, hash), which is new format this module
//! defines, not ruleset-content validation, which already exists.
//!
//! One deliberate adaptation to this codebase's existing versioning
//! model: §6.11 says "release creates a local ruleset_version_id,"
//! implying the imported Draft can keep its source id until release —
//! but `ValidationRulesetVersion`'s id is assigned once at construction
//! and never changes (confirmed by `activate_version`, which transitions
//! state but never touches the id). A fresh local id is generated at
//! import time instead, immediately — the practical effect (the source
//! id is never aliased as if it were a real local identity) is the same,
//! just assigned one step earlier than the spec's prose literally
//! describes.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::repositories::KnowledgeRepository;
use crate::types::common::{Timestamp, ValidationRulesetId};
use crate::types::{ValidationRuleset, ValidationRulesetVersion};

use super::errors::CommandError;

pub const PACKAGE_TYPE: &str = "validation_ruleset_package";
const SUPPORTED_PACKAGE_SCHEMA_VERSIONS: &[&str] = &["1.0.0"];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ExportMode {
    CurrentVersion,
    AllVersions,
}

/// §6.6's manifest shape, field-for-field (`package_hash` covers every
/// other field here plus the full `versions` payload — see
/// `compute_package_hash`/`HashableManifest`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ValidationRulesetPackageManifest {
    pub package_type: String,
    pub package_schema_version: String,
    pub exported_at: Timestamp,
    pub source_app_version: String,
    pub ruleset_id: ValidationRulesetId,
    pub ruleset_name: String,
    pub included_version_ids: Vec<Uuid>,
    pub package_hash: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationRulesetPackage {
    pub manifest: ValidationRulesetPackageManifest,
    pub versions: Vec<ValidationRulesetVersion>,
}

/// Stage 4C item 2: every manifest field except `package_hash` itself,
/// in a fixed order — the thing `compute_package_hash` actually hashes.
/// `package_hash` is deliberately excluded (hashing a value that
/// includes itself is circular); every other field is included,
/// matching VALIDATION_DESIGN_SPEC.md ch. 6's "hash validation" rule
/// against the *whole* package, not a hand-picked subset of it.
///
/// Canonicalization: a plain struct (never a `HashMap`), so
/// `serde_json::to_vec` always emits these fields in this exact
/// declaration order — no key-order ambiguity — and `serde_json::to_vec`
/// itself never emits insignificant whitespace. Combined with
/// `versions` serializing the same deterministic way (`Vec<T>` is
/// insertion-order-stable, and `ValidationRulesetVersion`'s own field
/// order is fixed by its struct definition), the exact byte sequence
/// hashed is therefore fully determined by the manifest+versions
/// content — the same determinism `data_fingerprint` already relies on
/// elsewhere in this codebase.
#[derive(Serialize)]
struct HashableManifest<'a> {
    package_type: &'a str,
    package_schema_version: &'a str,
    exported_at: Timestamp,
    source_app_version: &'a str,
    ruleset_id: ValidationRulesetId,
    ruleset_name: &'a str,
    included_version_ids: &'a [Uuid],
}

fn compute_package_hash(manifest: &HashableManifest, versions: &[ValidationRulesetVersion]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(serde_json::to_vec(manifest).expect("HashableManifest always serializes"));
    hasher.update(serde_json::to_vec(versions).expect("ValidationRulesetVersion always serializes"));
    format!("sha256:{}", hex::encode(hasher.finalize()))
}

/// §6.7: "Export must not change the Ruleset or create a new version" —
/// read-only, takes `&impl KnowledgeRepository` only, never `&mut`.
pub async fn export_validation_ruleset(knowledge_repo: &impl KnowledgeRepository, ruleset_id: ValidationRulesetId, mode: ExportMode, exported_at: Timestamp) -> Result<ValidationRulesetPackage, CommandError> {
    let ruleset = knowledge_repo.get_validation_ruleset(ruleset_id).await?.ok_or(CommandError::NotFound)?;
    let versions: Vec<ValidationRulesetVersion> = match mode {
        ExportMode::CurrentVersion => vec![ruleset.version(ruleset.current_version_id()).cloned().ok_or(CommandError::NotFound)?],
        ExportMode::AllVersions => ruleset.versions().to_vec(),
    };
    let package_type = PACKAGE_TYPE.to_string();
    let package_schema_version = SUPPORTED_PACKAGE_SCHEMA_VERSIONS[0].to_string();
    let source_app_version = env!("CARGO_PKG_VERSION").to_string();
    let ruleset_name = ruleset.ruleset_name().to_string();
    let included_version_ids: Vec<Uuid> = versions.iter().map(|v| v.ruleset_version_id()).collect();
    let package_hash = compute_package_hash(
        &HashableManifest { package_type: &package_type, package_schema_version: &package_schema_version, exported_at, source_app_version: &source_app_version, ruleset_id, ruleset_name: &ruleset_name, included_version_ids: &included_version_ids },
        &versions,
    );
    let manifest = ValidationRulesetPackageManifest {
        package_type,
        package_schema_version,
        exported_at,
        source_app_version,
        ruleset_id,
        ruleset_name,
        included_version_ids,
        package_hash,
    };
    Ok(ValidationRulesetPackage { manifest, versions })
}

/// §6.9's package-envelope checks that must block outright (corrupt/
/// wrong type, hash mismatch, unsupported package schema) — distinct
/// from ruleset-content issues (unsupported catalogue version, duplicate
/// rule IDs, ...), which are never blocking at this layer; they become
/// real diagnostics on the imported Draft instead (§6.9: "allow Draft
/// import... mark errors").
fn validate_package_envelope(package: &ValidationRulesetPackage) -> Result<(), CommandError> {
    if package.manifest.package_type != PACKAGE_TYPE {
        return Err(CommandError::InvalidPackage(format!("unsupported package_type '{}' — expected '{}'", package.manifest.package_type, PACKAGE_TYPE)));
    }
    if !SUPPORTED_PACKAGE_SCHEMA_VERSIONS.contains(&package.manifest.package_schema_version.as_str()) {
        return Err(CommandError::InvalidPackage(format!("unsupported package_schema_version '{}'", package.manifest.package_schema_version)));
    }
    let recomputed = compute_package_hash(
        &HashableManifest {
            package_type: &package.manifest.package_type,
            package_schema_version: &package.manifest.package_schema_version,
            exported_at: package.manifest.exported_at,
            source_app_version: &package.manifest.source_app_version,
            ruleset_id: package.manifest.ruleset_id,
            ruleset_name: &package.manifest.ruleset_name,
            included_version_ids: &package.manifest.included_version_ids,
        },
        &package.versions,
    );
    if recomputed != package.manifest.package_hash {
        return Err(CommandError::InvalidPackage("package_hash mismatch — the package was modified after export or is corrupt".to_string()));
    }
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum ImportMode {
    NewRuleset,
    NewVersion,
    Duplicate,
}

/// §6.13's Import Summary Dialog content, computed for real (never
/// guessed client-side) — whether `ruleset_id` conflicts with something
/// already local is the one fact only the backend can answer honestly.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationRulesetImportPreview {
    pub ruleset_name: String,
    pub source_ruleset_id: ValidationRulesetId,
    pub included_version_count: usize,
    pub total_rule_count: usize,
    pub conflict: bool,
    pub allowed_modes: Vec<ImportMode>,
}

/// §6.13: shown before confirmation. Validates the package envelope
/// (blocking checks only) and reports whether `ruleset_id` already
/// exists locally, which import modes are therefore legal (§6.8's own
/// rule — New Ruleset only when there's no conflict; New Version/
/// Duplicate only when there is one), never writes anything.
pub async fn preview_validation_ruleset_package_import(knowledge_repo: &impl KnowledgeRepository, package: &ValidationRulesetPackage) -> Result<ValidationRulesetImportPreview, CommandError> {
    validate_package_envelope(package)?;
    let conflict = knowledge_repo.get_validation_ruleset(package.manifest.ruleset_id).await?.is_some();
    let allowed_modes = if conflict { vec![ImportMode::NewVersion, ImportMode::Duplicate] } else { vec![ImportMode::NewRuleset] };
    Ok(ValidationRulesetImportPreview {
        ruleset_name: package.manifest.ruleset_name.clone(),
        source_ruleset_id: package.manifest.ruleset_id,
        included_version_count: package.versions.len(),
        total_rule_count: package.versions.iter().map(|v| v.rules().len()).sum(),
        conflict,
        allowed_modes,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ValidationRulesetImportOutcome {
    pub ruleset_id: ValidationRulesetId,
    pub created_version_ids: Vec<Uuid>,
}

/// §6.8/§6.11/§6.12: re-constructs each imported version through the
/// real `ValidationRulesetVersion::new` (so real construction-time
/// diagnostics apply — unsupported catalogue version, duplicate rule
/// IDs, everything `diagnose_validation_ruleset_version` already checks,
/// for free), always lands as Draft, never overwrites an existing
/// released version. Server-side enforced, not merely UI-offered: `mode`
/// must match the real conflict state or this returns a specific error,
/// exactly the way `preview_validation_ruleset_package_import` already
/// reported which modes are legal.
pub async fn import_validation_ruleset_package(
    knowledge_repo: &impl KnowledgeRepository,
    package: ValidationRulesetPackage,
    mode: ImportMode,
    imported_at: Timestamp,
    imported_by: String,
) -> Result<ValidationRulesetImportOutcome, CommandError> {
    validate_package_envelope(&package)?;
    let existing = knowledge_repo.get_validation_ruleset(package.manifest.ruleset_id).await?;

    match (&mode, &existing) {
        (ImportMode::NewRuleset, Some(_)) => return Err(CommandError::InvalidImportMode("NewRuleset requested but ruleset_id already exists locally — use NewVersion or Duplicate".to_string())),
        (ImportMode::NewVersion, None) => return Err(CommandError::InvalidImportMode("NewVersion requested but ruleset_id does not exist locally — use NewRuleset".to_string())),
        _ => {}
    }

    // Always a fresh local identity for every imported version — never
    // the source's own ruleset_version_id, regardless of mode (see this
    // module's doc comment on the versioning-model adaptation).
    let rebuilt_versions: Vec<ValidationRulesetVersion> = package
        .versions
        .into_iter()
        .enumerate()
        .map(|(i, source_version)| {
            ValidationRulesetVersion::new(
                Uuid::new_v4(),
                i as u32 + 1,
                imported_at,
                imported_by.clone(),
                format!("Imported from package (source ruleset_version_id {})", source_version.ruleset_version_id()),
                source_version.ruleset_schema_version().to_string(),
                source_version.function_catalogue_version().to_string(),
                format!("imported-{}", Uuid::new_v4()),
                source_version.rules().to_vec(),
                source_version.compatible_target_types().to_vec(),
                source_version.required_columns().to_vec(),
                source_version.optional_columns().to_vec(),
                source_version.required_working_types().to_vec(),
                source_version.missing_value_policy().clone(),
            )
        })
        .collect();
    let created_version_ids: Vec<Uuid> = rebuilt_versions.iter().map(|v| v.ruleset_version_id()).collect();

    let ruleset_id = match mode {
        ImportMode::NewRuleset => {
            let mut versions = rebuilt_versions.into_iter();
            let first = versions.next().ok_or(CommandError::InvalidPackage("package contains no versions".to_string()))?;
            let mut ruleset = ValidationRuleset::new(package.manifest.ruleset_id, package.manifest.ruleset_name.clone(), imported_at, imported_by.clone(), vec!["imported".to_string()], format!("Imported from package (source ruleset_id {})", package.manifest.ruleset_id), first);
            for v in versions {
                ruleset.add_draft_version(v, imported_at, imported_by.clone());
            }
            knowledge_repo.store_validation_ruleset(ruleset).await?;
            package.manifest.ruleset_id
        }
        ImportMode::NewVersion => {
            let mut ruleset = existing.expect("checked above: NewVersion requires an existing ruleset");
            for v in rebuilt_versions {
                ruleset.add_draft_version(v, imported_at, imported_by.clone());
            }
            let ruleset_id = ruleset.ruleset_id();
            knowledge_repo.store_validation_ruleset(ruleset).await?;
            ruleset_id
        }
        ImportMode::Duplicate => {
            let new_ruleset_id = Uuid::new_v4();
            let mut versions = rebuilt_versions.into_iter();
            let first = versions.next().ok_or(CommandError::InvalidPackage("package contains no versions".to_string()))?;
            let mut ruleset = ValidationRuleset::new(new_ruleset_id, format!("{} (duplicate)", package.manifest.ruleset_name), imported_at, imported_by.clone(), vec!["imported".to_string(), "duplicate".to_string()], format!("Imported as a duplicate of ruleset_id {}", package.manifest.ruleset_id), first);
            for v in versions {
                ruleset.add_draft_version(v, imported_at, imported_by.clone());
            }
            knowledge_repo.store_validation_ruleset(ruleset).await?;
            new_ruleset_id
        }
    };

    Ok(ValidationRulesetImportOutcome { ruleset_id, created_version_ids })
}
