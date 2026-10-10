# Frozen V1 Design Specifications

These seven files are the frozen, authoritative V1 design specifications for
Nikti. They are the final, developer-facing output of the original design
conversations — all audit amendments and freeze rules already merged into
the chapter bodies, all conversational scaffolding stripped out. Where a
spec's own text says "this document wins" over an older draft, that is
still true here: these files are the ground truth, exactly as `CLAUDE.md`'s
own invariants are treated as authoritative.

**Any code comment or doc-comment that says "per the spec," "per the design
doc," or similar should name one of these seven files explicitly, and
ideally a section/chapter number within it** — not an unnamed, unverifiable
"the spec" floating reference. If you are adding such a comment, cite the
file by name (e.g. `VALIDATION_DESIGN_SPEC.md §5.6`) so a future reader can
open it and check.

| File | Covers |
|---|---|
| [`INSPECTION_REPORT_DESIGN_SPEC.md`](INSPECTION_REPORT_DESIGN_SPEC.md) | Inspection Engine's Dataset Inspection Report: the 20 frozen content sections, the Metric Dictionary/Threshold Registry governance layer, the five-layer report architecture, and the DataSutra-based visual design system. |
| [`REPORT_REPOSITORY_DESIGN_SPEC.md`](REPORT_REPOSITORY_DESIGN_SPEC.md) | Report Repository: object model, UI shell, context rules, integration contract, governance/audit, and the 55-rule freeze. |
| [`VALIDATION_DESIGN_SPEC.md`](VALIDATION_DESIGN_SPEC.md) | Validation subsystem: Ruleset object model, Ruleset Manager, the 30-function Validation Rule Function Catalogue, Runtime Manager, Results & Report design, Import/Export, Knowledge Repository Browser, Engine Runtime Contract, governance/audit. |
| [`ANALYSIS_DESIGN_SPEC.md`](ANALYSIS_DESIGN_SPEC.md) | Analysis subsystem: Ruleset object model, the 19-procedure Analysis Procedure Catalogue (AP-001–AP-019), Ruleset Manager/Editor, Runtime Manager, Engine Runtime Contract, Results & Report design, Import/Export, Knowledge Repository Browser, governance/audit. |
| [`TABLE_REPOSITORY_DESIGN_SPEC.md`](TABLE_REPOSITORY_DESIGN_SPEC.md) | Table Repository: workspace master contract, object model, UI shell, panels/views, context rules, integration contract, governance/audit, and the 90-rule freeze. |
| [`PROJECT_WORKSPACE_DESIGN_SPEC.md`](PROJECT_WORKSPACE_DESIGN_SPEC.md) | Project Workspace: shared transformation contract, master contract, UI shell, object panels, context rules, Project Operation Log integration, and the 25-rule freeze. |
| [`RECIPE_SYSTEM_DESIGN_SPEC.md`](RECIPE_SYSTEM_DESIGN_SPEC.md) | Recipe System: master contract, object model, Promotion (from the Project Operation Log), duplicate rules, Manager UI, validation/execution boundary, import/export, Knowledge Repository Browser, governance/audit, runtime contract/handoff, Apply Recipe UI, and the 25-rule freeze. |

## Relationship to other tracked documents

- `CLAUDE.md` (repo root) is the standing architectural/behavioral contract
  (invariants, rules, what the agent may never do) — it governs *how* work
  gets done. These specs govern *what* each subsystem is actually supposed
  to do and look like. Where the two appear to conflict, that is itself a
  finding to raise, not something to resolve silently.
- `ANALYSIS_CATALOGUE_KNOWN_GAPS.md` and `SPEC_DIVERGENCES.md` (repo root)
  track known places where the current implementation does not (yet) match
  frozen design text — the Analysis Procedure Catalogue's AP-013/AP-018
  deferrals, and every spec-vs-code divergence found by the reconciliation
  pass that added this index. A gap being tracked there does not mean it is
  scheduled; it means it has been seen and named rather than silently
  guessed past.
