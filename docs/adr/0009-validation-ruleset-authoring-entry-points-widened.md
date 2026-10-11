# ADR 0009: Validation Ruleset authoring entry points widened to match the spec

## Status
Accepted

## Context
CLAUDE.md's INV-009 originally stated, identically for both knowledge
kinds: "Validation Rulesets and Analysis Rulesets: authored/edited only
in the Table Repository." This was written before any real design
specification existed in this repository for either subsystem.

The "Conform the Code to the Frozen Specs (Phase 1)" task's owner ruled
that the now-committed, frozen specs in `docs/specs/` are authoritative
and that code (and, where necessary, CLAUDE.md itself) should conform to
them — explicitly naming this one invariant as in scope for amendment.

Checked directly, not assumed, before writing anything:

- `VALIDATION_DESIGN_SPEC.md` §2.3 ("Entry Points") lists: Project
  Workspace; Knowledge Repository panel (opens selected ruleset);
  Validation Rulesets menu; Toolbar; Search Results (opens selected
  ruleset); Dataset context menu (opens Manager with Dataset context).
  This directly names Project Workspace and a Dataset context menu as
  legitimate entry points into the Validation Ruleset Manager — in
  tension with INV-009's original "only in the Table Repository" text.
- `ANALYSIS_DESIGN_SPEC.md` §3.4 ("Entry Points") lists a *different*
  set: Knowledge Menu; Table Repository toolbar; Table Repository
  context menu; Knowledge Repository; Search Results; Run Analysis
  (open Ruleset in Manager) — and its own Rules line is explicit:
  "Project/Dataset context may open Run Analysis but should **not**
  become the primary authoring context." This is not the same design as
  Validation's — Analysis Rulesets are *not* given Project Workspace as
  an authoring entry point by their own spec.

So the two Rulesets' specs genuinely diverge from each other on this
point, not just from the old invariant text. Treating them identically
going forward (either both widened, or neither) would mean silently
overriding one of the two specs.

## Decision
INV-009 is amended to treat Validation Rulesets and Analysis Rulesets
differently, matching each one's own spec exactly:

- **Validation Rulesets**: authored/edited only inside the Validation
  Ruleset Manager, reachable from any of the six entry points
  `VALIDATION_DESIGN_SPEC.md` §2.3 names (Project Workspace, Knowledge
  Repository panel, Validation Rulesets menu, Toolbar, Search Results,
  Dataset context menu) — never a second, independent editing surface
  outside that Manager regardless of which entry point opened it.
- **Analysis Rulesets**: unchanged — authored/edited only in the Table
  Repository context, per `ANALYSIS_DESIGN_SPEC.md` §3.4's own explicit
  "should not become the primary authoring context" rule for
  Project/Dataset.
- **Knowledge Repository**, for both: may list and load Rulesets, but
  never author them — actual editing always opens in the owning Manager
  (`VALIDATION_DESIGN_SPEC.md` §2.3's own line: "the Knowledge Repository
  may list and load rulesets, but actual editing opens in the Manager
  authoring screen").

## Consequences
- No Validation Ruleset Manager UI exists yet anywhere in this codebase
  (confirmed directly during the reconciliation pass that found this
  conflict) — this amendment does not itself build one; it removes the
  invariant-level obstacle a future Project-Workspace-hosted entry point
  into that Manager would otherwise have run into.
- This is not a precedent for widening Analysis Rulesets' entry points
  to match Validation's. The two specs were checked independently and
  found to genuinely differ; any future task that wants to widen
  Analysis the same way needs its own explicit review against
  `ANALYSIS_DESIGN_SPEC.md` §3.4, not a citation of this ADR.
- If a future spec revision changes either subsystem's Entry Points
  list, this ADR (and INV-009's text) need updating in the same change —
  not left to describe a decision that no longer matches the spec.
