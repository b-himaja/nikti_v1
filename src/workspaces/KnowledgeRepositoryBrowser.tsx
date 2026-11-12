import { useEffect, useMemo, useState } from "react";

import { listAnalysisRulesetVersions, listAnalysisRulesets, listRecipeVersions, listRecipes, listValidationRulesetVersions, listValidationRulesets } from "../utils/ipc";
import type { AnalysisRulesetSummary, AnalysisRulesetVersionSummary, RecipeSummary, RecipeVersionSummary, ValidationRulesetSummary, ValidationRulesetVersionSummary } from "../utils/ipc";
import { useUiStore } from "../store/uiStore";
import { Button, IdChip, Panel, StatusPill, Tabs, fieldControlClass } from "../components/ui";
import type { TabDef } from "../components/ui";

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
//
// Stage 5 item 3: plain-language action labels.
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

  const tabs: TabDef<Tab>[] = [
    { id: "validation", label: `Validation Rulesets (${filteredValidation.length})`, testId: "tab-validation-rulesets" },
    { id: "analysis", label: `Analysis Rulesets (${filteredAnalysis.length})`, testId: "tab-analysis-rulesets" },
    { id: "recipes", label: `Recipes (${filteredRecipes.length})`, testId: "tab-recipes" },
  ];

  return (
    <section aria-label="Knowledge Repository Browser">
      <h1>Knowledge Repository</h1>
      <Button variant="quiet" onClick={navigateBack}>
        Back
      </Button>

      <label>
        Search (name / id / tag)
        <input className={fieldControlClass} aria-label="Search Knowledge Repository" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>

      <Tabs ariaLabel="Knowledge Repository sections" tabs={tabs} active={tab} onChange={setTab} />

      {tab === "validation" && (
        <div className="ui-columns">
          <Panel title="Validation Ruleset list" ariaLabel="Validation Ruleset list">
            {filteredValidation.length === 0 ? (
              <p>No Validation Rulesets found.</p>
            ) : (
              <ul>
                {filteredValidation.map((r) => (
                  <li key={r.ruleset_id}>
                    <Button variant="quiet" onClick={() => setSelectedValidationId(r.ruleset_id)}>
                      {r.name} ({r.state})
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {selectedValidation && (
            <Panel title={selectedValidation.name} ariaLabel="Validation Ruleset details">
              <dl>
                <dt>ID</dt>
                <dd>
                  <IdChip value={selectedValidation.ruleset_id} />
                </dd>
                <dt>State</dt>
                <dd>
                  <StatusPill state={selectedValidation.state} />
                </dd>
                <dt>Dependencies</dt>
                <dd>not tracked</dd>
                <dt>Usage</dt>
                <dd>not tracked</dd>
              </dl>
              <h3>Versions</h3>
              <ul>
                {selectedValidationVersions.map((v) => (
                  <li key={v.ruleset_version_id}>
                    v{v.version_number} — <StatusPill state={v.state} /> — {v.rule_count} rules
                  </li>
                ))}
              </ul>
              <Button testId="knowledge.load_into_manager" onClick={() => loadRulesetIntoManager(selectedValidation.ruleset_id)}>
                Open in Manager
              </Button>
              <Button testId="knowledge.load_into_run" variant="quiet" onClick={() => loadRulesetIntoRun("validation", selectedValidation.ruleset_id)}>
                Use in Run
              </Button>
            </Panel>
          )}
        </div>
      )}

      {tab === "analysis" && (
        <div className="ui-columns">
          <Panel title="Analysis Ruleset list" ariaLabel="Analysis Ruleset list">
            {filteredAnalysis.length === 0 ? (
              <p>No Analysis Rulesets found.</p>
            ) : (
              <ul>
                {filteredAnalysis.map((r) => (
                  <li key={r.ruleset_id}>
                    <Button variant="quiet" onClick={() => setSelectedAnalysisId(r.ruleset_id)}>
                      {r.name} ({r.state})
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {selectedAnalysis && (
            <Panel title={selectedAnalysis.name} ariaLabel="Analysis Ruleset details">
              <dl>
                <dt>ID</dt>
                <dd>
                  <IdChip value={selectedAnalysis.ruleset_id} />
                </dd>
                <dt>State</dt>
                <dd>
                  <StatusPill state={selectedAnalysis.state} />
                </dd>
                <dt>Dependencies</dt>
                <dd>not tracked</dd>
                <dt>Usage</dt>
                <dd>not tracked</dd>
              </dl>
              <h3>Versions</h3>
              <ul>
                {selectedAnalysisVersions.map((v) => (
                  <li key={v.ruleset_version_id}>
                    v{v.version_number} — <StatusPill state={v.state} /> — {v.procedure_count} procedures
                  </li>
                ))}
              </ul>
              {/* No Analysis Ruleset Manager entry point exists from here
                 (ANALYSIS_DESIGN_SPEC.md §3.3/§3.4, INV-009's amendment:
                 Table Repository is the only authoring entry point) —
                 only Use in Run applies. */}
              <Button testId="knowledge.load_into_run" variant="quiet" onClick={() => loadRulesetIntoRun("analysis", selectedAnalysis.ruleset_id)}>
                Use in Run
              </Button>
            </Panel>
          )}
        </div>
      )}

      {tab === "recipes" && (
        <div className="ui-columns">
          <Panel title="Recipe list" ariaLabel="Recipe list">
            {filteredRecipes.length === 0 ? (
              <p>No Recipes found.</p>
            ) : (
              <ul>
                {filteredRecipes.map((r) => (
                  <li key={r.recipe_id}>
                    <Button variant="quiet" onClick={() => setSelectedRecipeId(r.recipe_id)}>
                      {r.name} ({r.state})
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          {selectedRecipe && (
            <Panel title={selectedRecipe.name} ariaLabel="Recipe details">
              <dl>
                <dt>ID</dt>
                <dd>
                  <IdChip value={selectedRecipe.recipe_id} />
                </dd>
                <dt>State</dt>
                <dd>
                  <StatusPill state={selectedRecipe.state} />
                </dd>
                <dt>Source Project Recipe Snapshot</dt>
                <dd>
                  <IdChip value={selectedRecipe.source_project_recipe_snapshot_id} />
                </dd>
                <dt>Usage</dt>
                <dd>not tracked</dd>
              </dl>
              <h3>Versions</h3>
              <ul>
                {selectedRecipeVersions.map((v) => (
                  <li key={v.recipe_version_id}>
                    v{v.version_number} — <StatusPill state={v.state} /> — {v.step_count} step(s) — {v.definition_status}
                  </li>
                ))}
              </ul>
              {/* ADR 0011's own explicit scope cut: no step-level
                 Reusable Recipe Editor in V1 (Promote -> Duplicate ->
                 Release only) and no "Apply Recipe" action here —
                 RECIPE_SYSTEM_DESIGN_SPEC.md §11.4/§11.15 rule 14 keeps
                 execution out of the Knowledge Repository entirely;
                 Apply Recipe lives in Project Workspace's Recipes tab. */}
            </Panel>
          )}
        </div>
      )}
    </section>
  );
}
