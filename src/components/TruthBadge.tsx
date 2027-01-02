// SPDX-License-Identifier: MIT
// Truth-level badge with one distinct, WCAG-AA tone per canonical TruthLevel.

import type React from "react";

import type { TruthLevel } from "../api/client";

const TRUTH_LABELS: Readonly<Record<TruthLevel, string>> = {
  exact: "exact",
  derived: "derived",
  heuristic: "heuristic",
  partial: "partial",
  not_observed: "not observed",
};

// CSS modifier shared by `.pill` and `.truth-pill` for a truth level.
export function truthToneClass(level: TruthLevel): string {
  return `truth-${level.replace("_", "-")}`;
}

interface Props {
  readonly level: TruthLevel;
  readonly prefix?: string;
}

export function TruthBadge({ level, prefix }: Props): React.JSX.Element {
  const label = TRUTH_LABELS[level];
  return (
    <span
      className={`pill truth-badge ${truthToneClass(level)}`}
      data-truth-level={level}
      title={`Truth level: ${label}`}
    >
      {prefix ? `${prefix}: ` : ""}
      {label}
    </span>
  );
}
