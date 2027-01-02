// SPDX-License-Identifier: MIT
// Truth-level badge with one distinct, WCAG-AA tone per canonical TruthLevel.

import type React from "react";

import { isTruthLevel, type TruthLevel } from "../api/client";

const TRUTH_LABELS: Readonly<Record<TruthLevel, string>> = {
  exact: "exact",
  derived: "derived",
  heuristic: "heuristic",
  partial: "partial",
  fallback: "fallback",
  missing_evidence: "missing evidence",
  not_observed: "not observed",
};

// Normalize untrusted runtime values into a canonical TruthLevel so external
// API JSON with unknown, uppercase, or non-string levels never crashes or
// renders a blank badge.
export function normalizeTruthLevel(
  value: unknown,
  fallback: TruthLevel = "not_observed",
): TruthLevel {
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (isTruthLevel(lower)) return lower;
  }
  return fallback;
}

// Human-readable operator label for a truth level (e.g., "missing evidence").
export function truthLevelLabel(level: unknown, fallback: TruthLevel = "not_observed"): string {
  return TRUTH_LABELS[normalizeTruthLevel(level, fallback)];
}

// CSS modifier shared by `.pill` and `.truth-pill` for a truth level.
export function truthToneClass(level: unknown): string {
  const safe = normalizeTruthLevel(level);
  return `truth-${safe.replaceAll("_", "-")}`;
}

interface Props {
  readonly level: TruthLevel;
  readonly fallback?: TruthLevel;
  readonly prefix?: string;
}

export function TruthBadge({ level, fallback, prefix }: Props): React.JSX.Element {
  const safeLevel = normalizeTruthLevel(level, fallback ?? "not_observed");
  const label = TRUTH_LABELS[safeLevel];
  return (
    <span
      className={`pill truth-badge ${truthToneClass(safeLevel)}`}
      data-truth-level={safeLevel}
      title={`Truth level: ${label}`}
    >
      {prefix ? `${prefix}: ` : ""}
      {label}
    </span>
  );
}
