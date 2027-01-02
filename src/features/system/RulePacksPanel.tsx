// SPDX-License-Identifier: MIT
// Extensions & Rule Packs tab: installed rule-pack catalog plus per-pack detail.

import type React from "react";
import { useState } from "react";

import type { RulePackDetail, RulePackSummary } from "../../api/client";
import { fetchLiveRulePackDetail, fetchLiveRulePacks } from "../../api/liveWorkspaces";
import { CopyDigestButton, rulePackLabel } from "../../components/RulePackProvenance";
import { RULE_PACK_DETAILS, RULE_PACK_SUMMARIES } from "../../data/realShapeFixtures";
import { useAsyncResource } from "../../hooks/useAsyncResource";

interface Props {
  readonly dataMode: "live" | "fixtures";
}

type Shaped = readonly unknown[] | Readonly<Record<string, unknown>> | null | undefined;

function statusTone(status: string): string {
  switch (status.trim().toLowerCase()) {
    case "active":
    case "enabled":
    case "serving":
    case "ready":
    case "approved":
      return "proven";
    case "shadow":
    case "pending":
    case "staged":
    case "draft":
    case "building":
      return "warn";
    case "disabled":
    case "revoked":
    case "failed":
    case "rejected":
    case "quarantined":
    case "decommissioned":
      return "rose";
    default:
      return "";
  }
}

function describeValue(value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(describeValue).join(", ");
  if (typeof value === "object") {
    const m = value as Record<string, unknown>;
    const head = m.id ?? m.name ?? m.output ?? m.kind;
    if (typeof head === "string" && head !== "") {
      const rest = Object.entries(m)
        .filter(([, v]) => v !== head && (typeof v === "string" || typeof v === "number"))
        .map(([k, v]) => `${k}=${String(v)}`);
      return rest.length > 0 ? `${head} (${rest.join(", ")})` : head;
    }
    return JSON.stringify(value);
  }
  return JSON.stringify(value) ?? "—";
}

// Flattens the loosely typed list-or-map wire fields into display strings.
export function describeShaped(value: Shaped): readonly string[] {
  if (value === null || value === undefined) return [];
  if (Array.isArray(value)) return value.map(describeValue);
  return Object.entries(value).map(([k, v]) => `${k}: ${describeValue(v)}`);
}

function summarizeGrantedOutputs(value: RulePackSummary["granted_outputs"]): string {
  const items = describeShaped(value);
  return items.length > 0 ? items.join(" · ") : "—";
}

function ShapedList({ label, value }: { label: string; value: Shaped }): React.JSX.Element {
  const items = describeShaped(value);
  return (
    <div className="kv-row">
      <span>{label}</span>
      {items.length === 0 ? (
        <span>—</span>
      ) : (
        <span className="rule-pack-detail-list">
          {items.map((item, idx) => (
            <span key={`${idx}-${item}`} className="pill">
              {item}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}

function DecisionCounts({
  value,
}: {
  value: RulePackDetail["decision_counts"];
}): React.JSX.Element {
  if (value === null || value === undefined) {
    return (
      <div className="kv-row">
        <span>decision_counts</span>
        <span>—</span>
      </div>
    );
  }
  if (Array.isArray(value)) {
    return <ShapedList label="decision_counts" value={value} />;
  }
  const entries = Object.entries(value as Readonly<Record<string, number>>);
  if (entries.length === 0) {
    return (
      <div className="kv-row">
        <span>decision_counts</span>
        <span>—</span>
      </div>
    );
  }
  return (
    <>
      {entries.map(([k, n]) => (
        <div key={k} className="kv-row">
          <span>{k}</span>
          <span>{n.toLocaleString()}</span>
        </div>
      ))}
    </>
  );
}

function RulePackDetailView({
  summary,
  detail,
}: {
  summary: RulePackSummary;
  detail: RulePackDetail | null;
}): React.JSX.Element {
  const pack: RulePackDetail = detail ?? summary;
  const ruleCount = pack.rule_count ?? (Array.isArray(pack.rules) ? pack.rules.length : undefined);
  return (
    <div className="rule-pack-detail">
      {pack.description ? (
        <p style={{ margin: "0 0 10px", fontSize: 12.5, color: "var(--text-muted)" }}>
          {pack.description}
        </p>
      ) : null}
      <div className="kv-row">
        <span>pack_digest</span>
        {pack.pack_digest ? (
          <CopyDigestButton digest={pack.pack_digest} packName={pack.name} />
        ) : (
          <span>—</span>
        )}
      </div>
      <div className="kv-row">
        <span>provenance_prefix</span>
        <span>{pack.provenance_prefix ?? "—"}</span>
      </div>
      <div className="kv-row">
        <span>readiness_phase</span>
        <span>{pack.readiness_phase ?? "—"}</span>
      </div>
      <div className="kv-row">
        <span>evidence_source</span>
        <span>{pack.evidence_source ?? "—"}</span>
      </div>
      <div className="kv-row">
        <span>worker_lane</span>
        <span>{pack.worker_lane ?? "—"}</span>
      </div>
      <div className="kv-row">
        <span>rule_count</span>
        <span>{ruleCount ?? "—"}</span>
      </div>
      <div className="kv-row">
        <span>updated_at</span>
        <span>{pack.updated_at ?? "—"}</span>
      </div>
      <div className="kv-row">
        <span>created_at</span>
        <span>{pack.created_at ?? "—"}</span>
      </div>

      <h3>Inputs &amp; Grants</h3>
      <ShapedList label="inputs" value={pack.inputs} />
      <ShapedList label="grants" value={pack.grants} />
      <ShapedList label="granted_outputs" value={pack.granted_outputs} />

      <h3>Rules</h3>
      <ShapedList label="rules" value={pack.rules} />

      <h3>Decision Counts</h3>
      <DecisionCounts value={pack.decision_counts} />
    </div>
  );
}

export function RulePacksPanel({ dataMode }: Props): React.JSX.Element {
  const isLive = dataMode === "live";
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const live = useAsyncResource(isLive, "rule-packs-live", fetchLiveRulePacks);

  const packs: readonly RulePackSummary[] = isLive ? (live.data?.packs ?? []) : RULE_PACK_SUMMARIES;
  const unavailable = isLive && live.data?.availability === "unavailable";
  // Resolve the selection against the packs of the current data mode first, so
  // a fixture pack name kept across a Fixtures -> Live switch never reaches the
  // live detail route.
  const selected = packs.find((p) => p.name === selectedName) ?? null;
  const liveDetailName = isLive ? (selected?.name ?? "") : "";
  // useAsyncResource scopes its state to this key, so a previous pack's
  // detail, notice, or error never renders under the newly selected pack.
  const liveDetail = useAsyncResource(
    isLive && selected !== null,
    `rule-pack-detail:${liveDetailName}`,
    () => fetchLiveRulePackDetail(liveDetailName),
  );

  const detail: RulePackDetail | null = isLive
    ? (liveDetail.data?.detail ?? null)
    : (RULE_PACK_DETAILS.find((p) => p.name === selected?.name) ?? null);

  return (
    <div className="split-60-40">
      <div className="panel-card">
        <div className="panel-head">
          <h2 className="panel-title">Installed Rule Packs</h2>
          <span className="pill">{isLive ? "GET /api/v0/rule-packs" : "Fixtures (synthetic)"}</span>
        </div>

        {unavailable ? (
          <div className="rule-pack-notice" role="note">
            {live.data?.notice}
          </div>
        ) : null}

        {isLive && live.status === "degraded" ? (
          <div className="cve-box dashed-warn" style={{ color: "#fde68a", fontSize: 12 }}>
            Rule packs unavailable: {live.errorMessage ?? `HTTP ${live.httpStatus}`}
          </div>
        ) : null}

        <table className="data-table" aria-label="Installed rule packs">
          <thead>
            <tr>
              <th>Rule Pack</th>
              <th>Domain</th>
              <th>Source</th>
              <th>Status</th>
              <th>Digest</th>
              <th>Evidence Source</th>
              <th>Worker Lane</th>
              <th>Granted Outputs</th>
            </tr>
          </thead>
          <tbody>
            {packs.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ color: "var(--text-subtle)" }}>
                  {isLive && live.status === "loading"
                    ? "Loading rule packs from /eshu-api…"
                    : unavailable
                      ? "Rule-pack catalog not served by this API."
                      : "No rule packs installed."}
                </td>
              </tr>
            ) : (
              packs.map((p) => {
                const isSelected = p.name === selectedName;
                return (
                  <tr key={p.name} className={isSelected ? "selected" : undefined}>
                    <td>
                      <button
                        type="button"
                        className="rule-pack-select"
                        aria-pressed={isSelected}
                        aria-label={`Inspect rule pack ${rulePackLabel(p)}`}
                        onClick={() => setSelectedName(p.name)}
                      >
                        {rulePackLabel(p)}
                      </button>
                    </td>
                    <td className="mono">{p.domain || "—"}</td>
                    <td className="mono">{p.source || "—"}</td>
                    <td>
                      <span className={`pill ${statusTone(p.status)}`}>{p.status || "—"}</span>
                    </td>
                    <td>
                      {p.pack_digest ? (
                        <CopyDigestButton digest={p.pack_digest} packName={p.name} />
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="mono">{p.evidence_source ?? "—"}</td>
                    <td className="mono">{p.worker_lane ?? "—"}</td>
                    <td className="mono">{summarizeGrantedOutputs(p.granted_outputs)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <section className="panel-card" aria-label="Rule pack detail">
        <div className="panel-head">
          <h2 className="panel-title">
            {selected ? `Rule Pack: ${rulePackLabel(selected)}` : "Rule Pack Detail"}
          </h2>
          {selected ? (
            <span className={`pill ${statusTone(selected.status)}`}>{selected.status}</span>
          ) : null}
        </div>
        {!selected ? (
          <p style={{ margin: 0, fontSize: 12.5, color: "var(--text-muted)" }}>
            Select a rule pack to inspect its inputs, grants, rules, and decision counts.
          </p>
        ) : (
          <>
            {isLive && liveDetail.status === "loading" ? (
              <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--text-muted)" }}>
                Loading rule pack detail…
              </p>
            ) : null}
            {isLive && liveDetail.data?.availability === "unavailable" ? (
              <div className="rule-pack-notice" role="note">
                {liveDetail.data.notice} Showing catalog summary fields only.
              </div>
            ) : null}
            {isLive && liveDetail.status === "degraded" ? (
              <div className="cve-box dashed-warn" style={{ color: "#fde68a", fontSize: 12 }}>
                Rule pack detail unavailable:{" "}
                {liveDetail.errorMessage ?? `HTTP ${liveDetail.httpStatus}`}
              </div>
            ) : null}
            <RulePackDetailView key={selected.name} summary={selected} detail={detail} />
          </>
        )}
      </section>
    </div>
  );
}
