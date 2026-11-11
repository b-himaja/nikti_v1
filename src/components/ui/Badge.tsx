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
 * TableState/ReportState/DefinitionStatus/TrustLabel) to one of the
 * neutral/active/warning/trust roles above — never a per-screen
 * reimplementation of "what color is Active." An unrecognized string
 * (e.g. a future state this map hasn't seen yet) falls back to neutral
 * rather than guessing, so a new variant never silently renders as an
 * alarming color it was never designed to carry. */
export function statusVariant(state: string): BadgeVariant {
  if (state === "Active" || state === "Available" || state === "Valid") return "active";
  if (state === "Invalid") return "warning";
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

export function TrustLabelPill({ label }: { label: string }) {
  return <Badge variant="trust">{trustLabelText(label)}</Badge>;
}
