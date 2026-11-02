import { useEffect, useMemo, useState } from "react";

import { listAnalysisRulesetVersions, listAnalysisRulesets, listRecipeVersions, listRecipes, listValidationRulesetVersions, listValidationRulesets } from "../utils/ipc";
import type { AnalysisRulesetSummary, AnalysisRulesetVersionSummary, RecipeSummary, RecipeVersionSummary, ValidationRulesetSummary, ValidationRulesetVersionSummary } from "../utils/ipc";
import { useUiStore } from "../store/uiStore";

type Tab = "validation" | "analysis" | "recipes";

function matches(query: string, fields: (string | number)[]): boolean {
  if (!query.trim()) return true;
  const q = query.toLowerCase();
  return fields.some((f) => String(f).toLowerCase().includes(q));
}

// Stage 2B item 5: the Knowledge Repository browser — VALIDATION_DESIGN_
// SPEC.md ch. 7 and the Analysis/Recipe equivalents, read-only, reusing
// the listing commands items 3/4 already built (plus the one genuinely
// new one this item needed, list_recipes). No inline editing, rename, or
// duplicate; no archive/restore (their audit events aren't built —
// unchanged from Stage 1/2A's findings). "Usage" (which Datasets/Reports
// reference a given ruleset/recipe) is not tracked anywhere in this
// codebase — shown honestly as "not tracked" rather than fabricated,
// same pattern ProjectNavigator already uses for Recipe References.
export function KnowledgeRepositoryBrowser() {
  const navigateBack = useUiStore((s) => s.navigateBack);
  const loadRulesetIntoManager = useUiStore((s) => s.loadRulesetIntoManager);
  const loadRulesetIntoRun = useUiStore((s) => s.loadRulesetIntoRun);

  const [tab, setTab] = useState<Tab>("validation");
  const [query, setQuery] = useState("");

  const [validationRulesets, setValidationRulesets] = useState<ValidationRulesetSummary[]>([]);
  const [analysisRulesets, setAnalysisRulesets] = useState<AnalysisRulesetSummary[]>([]);
  const [recipes, setRecipes] = useState<RecipeSummary[]>([]);

  const [selectedValidationId, setSelectedValidationId] = useState("");
  const [selectedAnalysisId, setSelectedAnalysisId] = useState("");
  const [selectedRecipeId, setSelectedRecipeId] = useState("");
  const [selectedValidationVersions, setSelectedValidationVersions] = useState<ValidationRulesetVersionSummary[]>([]);
  const [selectedAnalysisVersions, setSelectedAnalysisVersions] = useState<AnalysisRulesetVersionSummary[]>([]);
  const [selectedRecipeVersions, setSelectedRecipeVersions] = useState<RecipeVersionSummary[]>([]);

  useEffect(() => {
    listValidationRulesets().then(setValidationRulesets);
    listAnalysisRulesets().then(setAnalysisRulesets);
    listRecipes().then(setRecipes);
  }, []);

  useEffect(() => {
    if (!selectedValidationId) {
      setSelectedValidationVersions([]);
      return;
    }
    listValidationRulesetVersions(selectedValidationId).then(setSelectedValidationVersions);
  }, [selectedValidationId]);

  useEffect(() => {
    if (!selectedAnalysisId) {
      setSelectedAnalysisVersions([]);
      return;
    }
    listAnalysisRulesetVersions(selectedAnalysisId).then(setSelectedAnalysisVersions);
  }, [selectedAnalysisId]);

  useEffect(() => {
    if (!selectedRecipeId) {
      setSelectedRecipeVersions([]);
      return;
    }
    listRecipeVersions(selectedRecipeId).then(setSelectedRecipeVersions);
  }, [selectedRecipeId]);

  const filteredValidation = useMemo(() => validationRulesets.filter((r) => matches(query, [r.name, r.ruleset_id])), [validationRulesets, query]);
  const filteredAnalysis = useMemo(() => analysisRulesets.filter((r) => matches(query, [r.name, r.ruleset_id])), [analysisRulesets, query]);
  const filteredRecipes = useMemo(() => recipes.filter((r) => matches(query, [r.name, r.recipe_id])), [recipes, query]);

  const selectedValidation = validationRulesets.find((r) => r.ruleset_id === selectedValidationId);
  const selectedAnalysis = analysisRulesets.find((r) => r.ruleset_id === selectedAnalysisId);
  const selectedRecipe = recipes.find((r) => r.recipe_id === selectedRecipeId);

  return (
    <section aria-label="Knowledge Repository Browser">
      <h1>Knowledge Repository</h1>
      <button type="button" onClick={navigateBack}>
        Back
      </button>

      <label>
        Search (name / id / tag)
        <input aria-label="Search Knowledge Repository" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

      <div role="tablist" aria-label="Knowledge Repository sections">
        <button type="button" aria-pressed={tab === "validation"} onClick={() => setTab("validation")}>
          Validation Rulesets ({filteredValidation.length})
        </button>
        <button type="button" aria-pressed={tab === "analysis"} onClick={() => setTab("analysis")}>
          Analysis Rulesets ({filteredAnalysis.length})
        </button>
        <button type="button" aria-pressed={tab === "recipes"} onClick={() => setTab("recipes")}>
          Recipes ({filteredRecipes.length})
        </button>
      </div>

      {tab === "validation" && (
        <div style={{ display: "flex", gap: "1rem" }}>
          <ul aria-label="Validation Ruleset list">
            {filteredValidation.map((r) => (
              <li key={r.ruleset_id}>
                <button type="button" onClick={() => setSelectedValidationId(r.ruleset_id)}>
                  {r.name} ({r.state})
                </button>
              </li>
            ))}
          </ul>
          {selectedValidation && (
            <section aria-label="Validation Ruleset details">
              <h2>{selectedValidation.name}</h2>
              <dl>
                <dt>id</dt>
                <dd>{selectedValidation.ruleset_id}</dd>
                <dt>state</dt>
                <dd>{selectedValidation.state}</dd>
                <dt>dependencies</dt>
                <dd>not tracked</dd>
                <dt>usage</dt>
                <dd>not tracked</dd>
              </dl>
              <h3>Versions</h3>
              <ul>
                {selectedValidationVersions.map((v) => (
                  <li key={v.ruleset_version_id}>
                    v{v.version_number} — {v.state} — {v.rule_count} rules
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => loadRulesetIntoManager(selectedValidation.ruleset_id)}>
                knowledge.load_into_manager
              </button>
              <button type="button" onClick={() => loadRulesetIntoRun("validation", selectedValidation.ruleset_id)}>
                knowledge.load_into_run
              </button>
            </section>
          )}
        </div>
      )}

      {tab === "analysis" && (
        <div style={{ display: "flex", gap: "1rem" }}>
          <ul aria-label="Analysis Ruleset list">
            {filteredAnalysis.map((r) => (
              <li key={r.ruleset_id}>
                <button type="button" onClick={() => setSelectedAnalysisId(r.ruleset_id)}>
                  {r.name} ({r.state})
                </button>
              </li>
            ))}
          </ul>
          {selectedAnalysis && (
            <section aria-label="Analysis Ruleset details">
              <h2>{selectedAnalysis.name}</h2>
              <dl>
                <dt>id</dt>
                <dd>{selectedAnalysis.ruleset_id}</dd>
                <dt>state</dt>
                <dd>{selectedAnalysis.state}</dd>
                <dt>dependencies</dt>
                <dd>not tracked</dd>
                <dt>usage</dt>
                <dd>not tracked</dd>
              </dl>
              <h3>Versions</h3>
              <ul>
                {selectedAnalysisVersions.map((v) => (
                  <li key={v.ruleset_version_id}>
                    v{v.version_number} — {v.state} — {v.procedure_count} procedures
                  </li>
                ))}
              </ul>
              {/* No Analysis Ruleset Manager exists yet (Stage 2B item 9,
                 not done this stage) — only Load into Run applies. */}
              <button type="button" onClick={() => loadRulesetIntoRun("analysis", selectedAnalysis.ruleset_id)}>
                knowledge.load_into_run
              </button>
            </section>
          )}
        </div>
      )}

      {tab === "recipes" && (
        <div style={{ display: "flex", gap: "1rem" }}>
          <ul aria-label="Recipe list">
            {filteredRecipes.map((r) => (
              <li key={r.recipe_id}>
                <button type="button" onClick={() => setSelectedRecipeId(r.recipe_id)}>
                  {r.name} ({r.state})
                </button>
              </li>
            ))}
          </ul>
          {selectedRecipe && (
            <section aria-label="Recipe details">
              <h2>{selectedRecipe.name}</h2>
              <dl>
                <dt>id</dt>
                <dd>{selectedRecipe.recipe_id}</dd>
                <dt>state</dt>
                <dd>{selectedRecipe.state}</dd>
                <dt>source_project_recipe_snapshot_id</dt>
                <dd>{selectedRecipe.source_project_recipe_snapshot_id}</dd>
                <dt>usage</dt>
                <dd>not tracked</dd>
              </dl>
              <h3>Versions</h3>
              <ul>
                {selectedRecipeVersions.map((v) => (
                  <li key={v.recipe_version_id}>
                    v{v.version_number} — {v.state} — {v.step_count} step(s) — {v.definition_status}
                  </li>
                ))}
              </ul>
              {/* ADR 0011's own explicit scope cut: no step-level
                 Reusable Recipe Editor in V1 (Promote -> Duplicate ->
                 Release only) and no "Apply Recipe" action here —
                 RECIPE_SYSTEM_DESIGN_SPEC.md §11.4/§11.15 rule 14 keeps
                 execution out of the Knowledge Repository entirely;
                 Apply Recipe lives in Project Workspace's Recipes tab. */}
            </section>
          )}
        </div>
      )}
    </section>
  );
}
