import { useId } from "react";
import type { ReactNode } from "react";

import "./ui.css";

export type BadgeVariant = "neutral" | "active" | "accent" | "warning" | "trust";

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
}

/** A small evidence-tag/status chip. Never a judgment-carrying color
 * (Rule 11, INSPECTION spec §6.3 "avoid traffic-light design") — variants
 * map to roles (active/neutral/technical-warning/provenance), never to
 * good/bad. */
export function Badge({ variant = "neutral", children }: BadgeProps) {
  return <span className={`ui-badge ui-badge--${variant}`}>{children}</span>;
}

/** §6.3/§6.13: maps the small, closed set of state/trust-label strings
 * this app actually produces (RulesetState/VersionState/RecipeState/
 * TableState/ReportState/DefinitionStatus/TrustLabel, and — Stage 5 item
 * 6 — Validation's RuleOutcome/Severity/OverallStatus and Analysis's
 * ProcedureStatus/ExecutionStatus) to one of the neutral/active/warning/
 * accent/trust roles above — never a per-screen reimplementation of
 * "what color is Active." This is not judgment-coloring (Rule 11): every
 * one of these strings is a real, already-closed-vocabulary value the
 * backend itself produced; the mapping only applies CLAUDE.md's own
 * documented accent roles (Oxide Red = error, Amber = technical warning,
 * Muted Teal = informational completion) to it, the same role every
 * other screen's state already gets. An unrecognized string (e.g. a
 * future state this map hasn't seen yet) falls back to neutral rather
 * than guessing, so a new variant never silently renders as an alarming
 * color it was never designed to carry. */
export function statusVariant(state: string): BadgeVariant {
  if (state === "Active" || state === "Available" || state === "Valid" || state === "Passed" || state === "Completed") return "active";
  if (state === "Invalid" || state === "Warning" || state === "CompletedWithWarnings") return "warning";
  if (state === "Failed" || state === "ExecutionError" || state === "Critical" || state === "Error" || state === "Cancelled" || state === "FailedExecution" || state === "CompletedWithErrors") return "accent";
  return "neutral";
}

export function trustLabelText(label: string): string {
  // TrustLabel's Rust variant `FullData` has no spec-mandated rename —
  // the closed vocabulary's own written form is "Full Data" (two words,
  // INSPECTION_REPORT_DESIGN_SPEC.md §6.13); every other variant name
  // already matches its serialized form exactly.
  return label === "FullData" ? "Full Data" : label;
}

export function StatusPill({ state }: { state: string }) {
  return <Badge variant={statusVariant(state)}>{state}</Badge>;
}

// QA Round 1, F7: the seven closed trust labels all rendered through
// the same "trust" badge variant with no way to tell them apart beyond
// their text — this is their one shared definition source, verbatim
// from INSPECTION_REPORT_DESIGN_SPEC.md §6.13 (not invented, not
// reworded). Every label in the closed set has a real spec-given
// definition here; none is missing.
export const TRUST_LABEL_DEFINITIONS: Record<string, string> = {
  Measured: "Directly computed from data.",
  Derived: "Derived from measurements.",
  Detected: "Found by a fixed deterministic rule.",
  Metadata: "Source or execution metadata.",
  "Full Data": "Based on complete dataset.",
  Sampled: "Based on a sample.",
  Pattern: "Mechanical pattern signature.",
};

export function TrustLabelPill({ label }: { label: string }) {
  const text = trustLabelText(label);
  const definition = TRUST_LABEL_DEFINITIONS[text];
  // `useId` gives a stable, unique id per rendered pill, so multiple
  // pills on the same report never collide on the same aria-describedby
  // target.
  const descriptionId = `trust-label-${useId()}`;

  return (
    <span className="ui-badge-with-tooltip" tabIndex={0} aria-describedby={definition ? descriptionId : undefined}>
      <Badge variant="trust">{text}</Badge>
      {definition && (
        <span role="tooltip" id={descriptionId} className="ui-badge__tooltip">
          {definition}
        </span>
      )}
    </span>
  );
}
