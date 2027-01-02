// SPDX-License-Identifier: MIT
// Rule-pack provenance chip: name@version, copyable short digest, truth badge,
// evidence source, and matched rules.

import { Check, Copy } from "lucide-react";
import type React from "react";
import { useState } from "react";

import { TruthBadge } from "./TruthBadge";
import type { ProvenanceRulePack } from "../api/client";

const SHORT_DIGEST_LENGTH = 12;

// Returns the first 12 hex characters after an optional `sha256:` prefix.
export function shortDigest(digest: string): string {
  const trimmed = digest.trim();
  const hex = trimmed.toLowerCase().startsWith("sha256:") ? trimmed.slice(7) : trimmed;
  return hex.slice(0, SHORT_DIGEST_LENGTH);
}

export function rulePackLabel(pack: { readonly name: string; readonly version?: string }): string {
  return pack.version ? `${pack.name}@${pack.version}` : pack.name;
}

type CopyState = "idle" | "copied" | "failed";

interface CopyDigestProps {
  readonly digest: string;
  readonly packName: string;
}

export function CopyDigestButton({ digest, packName }: CopyDigestProps): React.JSX.Element {
  const [state, setState] = useState<CopyState>("idle");
  const short = shortDigest(digest);

  const copy = () => {
    const clipboard = globalThis.navigator?.clipboard;
    if (!clipboard || typeof clipboard.writeText !== "function") {
      setState("failed");
      return;
    }
    try {
      // Promise.resolve tolerates non-conforming clipboards that return
      // undefined; the catch covers implementations that throw synchronously
      // (permissions policy, insecure context).
      void Promise.resolve(clipboard.writeText(digest)).then(
        () => setState("copied"),
        () => setState("failed"),
      );
    } catch {
      setState("failed");
    }
  };

  return (
    <span className="digest-copy">
      <button
        type="button"
        className="digest-copy-btn mono"
        aria-label={`Copy ${short} full digest of rule pack ${packName}`}
        title={digest}
        onClick={copy}
        onBlur={() => setState("idle")}
      >
        <span>{short}</span>
        {state === "copied" ? (
          <Check size={11} aria-hidden="true" />
        ) : (
          <Copy size={11} aria-hidden="true" />
        )}
      </button>
      <span
        className={`digest-copy-status${state === "idle" ? "" : ` ${state}`}`}
        role="status"
        aria-live="polite"
      >
        {state === "copied" ? "Copied" : state === "failed" ? "Copy unavailable" : ""}
      </span>
    </span>
  );
}

interface Props {
  readonly rulePack: ProvenanceRulePack;
  readonly compact?: boolean;
}

export function RulePackProvenance({ rulePack, compact = false }: Props): React.JSX.Element {
  const matched = rulePack.matched_rules ?? [];
  return (
    <div
      className={`rule-pack-chip${compact ? " compact" : ""}`}
      aria-label={`Rule pack provenance ${rulePackLabel(rulePack)}`}
      role="group"
    >
      <div className="rule-pack-chip-row">
        <span className="rule-pack-name mono">{rulePackLabel(rulePack)}</span>
        {rulePack.pack_digest ? (
          <CopyDigestButton digest={rulePack.pack_digest} packName={rulePack.name} />
        ) : null}
        {rulePack.truth_level ? <TruthBadge level={rulePack.truth_level} /> : null}
      </div>
      {rulePack.evidence_source || matched.length > 0 ? (
        <div className="rule-pack-chip-meta mono">
          {rulePack.evidence_source ? <span>evidence: {rulePack.evidence_source}</span> : null}
          {matched.length > 0 ? <span>rules: {matched.join(", ")}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
