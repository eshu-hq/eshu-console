import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Toggle } from "@ui-sdk/react/toggle";
import { AlertTriangle, ArrowRight, CheckCircle2, Download, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type React from "react";

import {
  fetchLiveCveCorrelation,
  fetchLiveSecurityWorkbench,
  type CveCorrelationModel,
  type FindingsReadiness,
  type SecurityWorkbenchModel,
} from "../../api/liveWorkspaces";
import { SECURITY_REAL_DATA } from "../../data/realShapeFixtures";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { exportJsonPacket, exportMarkdownPacket, isNoisePath } from "../../utils/exportDossier";

const EMPTY_SECURITY_DATA: SecurityWorkbenchModel = {
  posture: {
    codeTotalFindings: 0,
    codeAffectedExact: 0,
    codeRuledOut: 0,
    codeAffectedRepos: 0,
    codeAffectedPackages: 0,
    cloudFindingsTotal: 0,
    cloudBySource: { inspector2: 0, securityhub: 0, guardduty: 0 },
    cloudExploitAvailable: 0,
    cloudFixAvailable: 0,
    toxicHostsTotalFindings: 0,
    toxicHostsUnique: 0,
    toxicHostsCritical: 0,
    hardcodedSecretsCount: 0,
    securityGroupsMatched: 0,
    computeTotalResources: 0,
    computeTotalFindings: 0,
    computeCriticalExploitFix: 0,
    computeFixBuckets: { osUpdate: 0, kernelReboot: 0, appDepUpgrade: 0, noFixYet: 0 },
    trustedAdvisor: {
      totalChecks: 0,
      errorChecks: 0,
      errorResources: 0,
      warningChecks: 0,
      warningResources: 0,
    },
    correlationCoverage: [],
  },
  topActions: [],
  findings: [],
  findingsReadiness: null,
  findingsStatus: "ready",
  findingsError: null,
  cveCorrelations: [],
  toxicHosts: [],
  secretsAndCodeql: [],
  securityGroups: [],
};

function isReadyFindingsState(state: string): boolean {
  return state === "ready_zero_findings" || state === "ready_with_findings";
}

function hasReadinessCoverageGaps(readiness: FindingsReadiness): boolean {
  return readiness.unsupportedTargets.length > 0 || readiness.missingEvidence.length > 0;
}

function describeCoverageLimitedReady(readiness: FindingsReadiness): string {
  const hasUnsupported = readiness.unsupportedTargets.length > 0;
  const hasMissing = readiness.missingEvidence.length > 0;
  const prefix =
    readiness.state === "ready_zero_findings"
      ? "Supply-chain vulnerability checks returned zero findings for evaluated targets only"
      : "Supply-chain vulnerability findings cover evaluated targets only";
  if (hasUnsupported && hasMissing) {
    return `${prefix} — some targets are unsupported and required evidence is missing.`;
  }
  if (hasUnsupported) {
    return `${prefix} — some targets are unsupported.`;
  }
  return `${prefix} — required evidence is missing.`;
}

function describeIncompleteReadiness(state: string): string {
  switch (state) {
    case "evidence_incomplete":
      return "Vulnerability checks did not finish — required evidence is incomplete.";
    case "target_incomplete":
      return "Vulnerability checks did not finish — target collection is still in progress.";
    case "target_skipped":
      return "Vulnerability checks did not finish — one or more targets were skipped.";
    case "not_configured":
      return "Vulnerability checks did not run — supply-chain evidence collectors are not configured.";
    case "readiness_unavailable":
      return "Vulnerability checks could not be verified — readiness status is unavailable.";
    case "unsupported":
      return "Vulnerability checks did not finish — unsupported targets were encountered.";
    case "ambiguous_scope":
      return "Vulnerability checks could not be scoped — narrow the query target.";
    default:
      return `Vulnerability checks did not finish (${state}).`;
  }
}

function FindingsReadinessDetails({
  readiness,
}: {
  readonly readiness: FindingsReadiness;
}): React.JSX.Element {
  const isReady = isReadyFindingsState(readiness.state);
  const hasCoverageGaps = hasReadinessCoverageGaps(readiness);
  if (isReady && !hasCoverageGaps) {
    return (
      <div
        role="status"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 6,
          padding: "10px 12px",
          borderRadius: 8,
          border: "1px solid rgba(52, 211, 153, 0.3)",
          background: "rgba(52, 211, 153, 0.06)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="pill proven">
            <CheckCircle2 size={11} /> {readiness.state}
          </span>
          <span style={{ color: "var(--text)", fontWeight: 500 }}>
            {readiness.state === "ready_zero_findings"
              ? "Supply-chain vulnerability checks completed with zero findings."
              : "Supply-chain vulnerability checks completed."}
          </span>
        </div>
        {readiness.evidenceFactsTotal !== null && readiness.evidenceFactsTotal > 0 ? (
          <div className="mono" style={{ fontSize: 11, color: "var(--text-subtle)" }}>
            Evaluated {readiness.evidenceFactsTotal.toLocaleString()} evidence facts
            {readiness.freshness ? ` · freshness: ${readiness.freshness}` : ""}
          </div>
        ) : readiness.freshness ? (
          <div className="mono" style={{ fontSize: 11, color: "var(--text-subtle)" }}>
            freshness: {readiness.freshness}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div
      role="status"
      className="cve-box dashed-warn"
      style={{ marginBottom: 0, display: "flex", flexDirection: "column", gap: 6 }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span className="pill warn">
          <AlertTriangle size={11} /> {readiness.state}
        </span>
        <span style={{ color: "#fde68a", fontWeight: 500 }}>
          {isReady
            ? describeCoverageLimitedReady(readiness)
            : describeIncompleteReadiness(readiness.state)}
        </span>
      </div>
      {readiness.missingEvidence.length > 0 ? (
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Missing evidence:</span>
          {readiness.missingEvidence.map((item) => (
            <span key={item} className="pill warn">
              {item}
            </span>
          ))}
        </div>
      ) : null}
      {readiness.incompleteReasons.length > 0 ? (
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Reasons:</span>
          {readiness.incompleteReasons.map((reason) => (
            <span key={reason} className="pill">
              {reason}
            </span>
          ))}
        </div>
      ) : null}
      {readiness.unsupportedTargets.length > 0 ? (
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>Unsupported targets:</span>
          {readiness.unsupportedTargets.map((target, idx) => (
            <span key={`${target.targetKind}-${target.reason}-${idx}`} className="pill">
              {target.targetKind}
              {target.ecosystem ? ` (${target.ecosystem})` : ""}: {target.reason} ×{target.count}
            </span>
          ))}
        </div>
      ) : null}
      {readiness.evidenceFactsTotal !== null && readiness.evidenceFactsTotal > 0 ? (
        <div className="mono" style={{ fontSize: 11, color: "var(--text-subtle)" }}>
          Evaluated {readiness.evidenceFactsTotal.toLocaleString()} evidence facts
          {readiness.freshness ? ` · freshness: ${readiness.freshness}` : ""}
        </div>
      ) : readiness.freshness ? (
        <div className="mono" style={{ fontSize: 11, color: "var(--text-subtle)" }}>
          freshness: {readiness.freshness}
        </div>
      ) : null}
    </div>
  );
}

interface Props {
  readonly dataMode?: "live" | "fixtures";
  readonly initialTab?: string;
  readonly initialCveId?: string;
  readonly onOpenServiceStory: (serviceId: string) => void;
}

export function SecurityWorkspace({
  dataMode = "fixtures",
  initialTab = "command",
  initialCveId,
  onOpenServiceStory,
}: Props): React.JSX.Element {
  const isLive = dataMode === "live";
  const [activeTab, setActiveTab] = useState(initialTab);
  const [selectedCveId, setSelectedCveId] = useState(
    initialCveId ?? (isLive ? "" : SECURITY_REAL_DATA.cveCorrelations[0].cveId),
  );
  const [cveInput, setCveInput] = useState(initialCveId ?? "");
  const [impactFilter, setImpactFilter] = useState<"affected_exact" | "all">("affected_exact");
  const [exploitOnly, setExploitOnly] = useState(false);
  const [fixOnly, setFixOnly] = useState(false);
  const [hideNoise, setHideNoise] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  const liveSec = useAsyncResource(isLive, "security-live", fetchLiveSecurityWorkbench);
  const secData = isLive ? (liveSec.data?.model ?? EMPTY_SECURITY_DATA) : SECURITY_REAL_DATA;
  const findingsReadiness = isLive ? (liveSec.data?.model.findingsReadiness ?? null) : null;
  const findingsFailed =
    isLive && (liveSec.status === "degraded" || liveSec.data?.model.findingsStatus === "degraded");
  const findingsFailureDetail =
    liveSec.data?.model.findingsError ??
    liveSec.errorMessage ??
    (liveSec.httpStatus ? `HTTP ${liveSec.httpStatus}` : null);

  const posture = secData.posture;
  const computeTotal = Math.max(
    1,
    posture.computeFixBuckets.osUpdate +
      posture.computeFixBuckets.kernelReboot +
      posture.computeFixBuckets.appDepUpgrade +
      posture.computeFixBuckets.noFixYet,
  );

  const filteredFindings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return secData.findings.filter((f) => {
      if (impactFilter === "affected_exact" && f.impactStatus !== "affected_exact") return false;
      if (exploitOnly && !f.exploitAvailable) return false;
      if (fixOnly && !f.fixAvailable) return false;
      if (
        q &&
        ![f.cveId, f.packageName, f.ecosystem, f.repoSlug, f.serviceName, f.remediation]
          .join(" ")
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [secData.findings, impactFilter, exploitOnly, fixOnly, searchQuery]);

  const visibleSecrets = useMemo(
    () =>
      hideNoise
        ? secData.secretsAndCodeql.filter((s) => !isNoisePath(s.filePath))
        : secData.secretsAndCodeql,
    [secData.secretsAndCodeql, hideNoise],
  );
  const filteredNoiseCount = secData.secretsAndCodeql.length - visibleSecrets.length;

  const liveCandidateCves = useMemo(() => {
    const ids = new Set<string>();
    for (const f of secData.findings) {
      if (/^CVE-/i.test(f.cveId)) ids.add(f.cveId);
      if (ids.size >= 8) break;
    }
    return [...ids];
  }, [secData.findings]);

  const effectiveCveId =
    selectedCveId ||
    (isLive ? (liveCandidateCves[0] ?? "") : SECURITY_REAL_DATA.cveCorrelations[0].cveId);

  const liveCve = useAsyncResource(
    isLive && effectiveCveId !== "",
    `cve-corr:${effectiveCveId}`,
    () => fetchLiveCveCorrelation(effectiveCveId),
  );

  const activeCve = useMemo<CveCorrelationModel | null>(() => {
    if (isLive) return liveCve.data;
    return (
      SECURITY_REAL_DATA.cveCorrelations.find((c) => c.cveId === effectiveCveId) ??
      SECURITY_REAL_DATA.cveCorrelations[0]
    );
  }, [isLive, liveCve.data, effectiveCveId]);

  const exportCveBrief = () => {
    if (!activeCve) return;
    const md = `# CVE Correlation Brief: ${activeCve.cveId} (${activeCve.ghsaId})

- **Package:** ${activeCve.packageLabel}
- **EPSS:** ${activeCve.epss}
- **Fixed Versions:** ${activeCve.fixedVersions}
- **Correlates Code & Cloud:** ${activeCve.correlatesCodeAndCloud ? "Yes" : "No"}
- **Code Impact:** ${activeCve.codeRepos.map((r) => r.name).join(", ")}
- **Containers:** ${activeCve.containers.label} (${activeCve.containers.sbomCount} SBOMs)
- **Cloud Runtime:** ${activeCve.cloudRuntime.source} (${activeCve.cloudRuntime.status})
- **Host Blast Radius:** ${activeCve.blastRadiusHost.hostId} (Risk ${activeCve.blastRadiusHost.riskScore})

## Missing Bridges
${activeCve.missingBridges.map((b) => `- \`${b.code}\`: ${b.explanation}`).join("\n")}

## Remediation
\`\`\`bash
${activeCve.remediationCmd}
\`\`\`
`;
    exportMarkdownPacket(activeCve.cveId, md);
  };

  return (
    <div className="workspace-scroll">
      <div className="panel-head" style={{ marginBottom: 10 }}>
        <h1 className="hero-title">Security Command, Vulnerability Query &amp; CVE Correlation</h1>
        <div style={{ display: "flex", gap: 8 }}>
          {isLive ? (
            <button type="button" className="icon-btn" onClick={liveSec.reload}>
              Refresh Live
            </button>
          ) : null}
          <button
            type="button"
            className="icon-btn"
            onClick={() => exportJsonPacket("security-posture", secData)}
          >
            <Download size={13} /> Export Security JSON
          </button>
          <button
            type="button"
            className="icon-btn primary"
            disabled={!activeCve}
            onClick={exportCveBrief}
          >
            Export CVE Brief (MD)
          </button>
        </div>
      </div>

      {isLive && liveSec.status === "loading" && secData.findings.length === 0 ? (
        <div className="panel-card" style={{ color: "var(--text-muted)", fontSize: 13 }}>
          Loading live security posture, top remediation actions, and supply-chain findings from
          /eshu-api…
        </div>
      ) : null}

      {isLive && liveSec.status === "degraded" ? (
        <div className="cve-box dashed-warn" style={{ color: "#fde68a", fontSize: 12 }}>
          Live security endpoints unavailable:{" "}
          {liveSec.errorMessage ?? `HTTP ${liveSec.httpStatus}`}
        </div>
      ) : null}

      {isLive && (liveSec.data?.warnings.length ?? 0) > 0 ? (
        <div className="cve-box dashed-warn" style={{ color: "#fde68a", fontSize: 12 }}>
          Partial security data ({liveSec.data?.warnings.join(" · ")})
        </div>
      ) : null}

      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          if (v) setActiveTab(v);
        }}
        className="tabs-root"
      >
        <TabsList className="tabs-list" aria-label="Security workbench sections">
          <TabsTab value="command" className="tabs-tab">
            Command &amp; Top Actions
          </TabsTab>
          <TabsTab value="vulns" className="tabs-tab">
            Vulnerability Search ({posture.codeAffectedExact.toLocaleString()})
          </TabsTab>
          <TabsTab value="correlation" className="tabs-tab">
            CVE Correlation
          </TabsTab>
          <TabsTab value="toxic" className="tabs-tab">
            Toxic Hosts ({posture.toxicHostsUnique})
          </TabsTab>
          <TabsTab value="secrets" className="tabs-tab">
            Secrets &amp; CodeQL
          </TabsTab>
          <TabsTab value="network" className="tabs-tab">
            Network &amp; Edge ({posture.securityGroupsMatched})
          </TabsTab>
          <TabsIndicator className="tabs-indicator" />
        </TabsList>

        {/* Tab 1: Command & Top Actions (Real-Data Mockup 2) */}
        <TabsPanel value="command" className="tabs-panel">
          <div className="kpi-grid-4">
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--rose)" }}>
                {posture.computeCriticalExploitFix.toLocaleString()}
              </div>
              <div className="kpi-name">Critical w/ Exploit + Fix</div>
              <div className="kpi-sub">
                out of {posture.computeTotalFindings.toLocaleString()} compute findings ·{" "}
                {posture.computeTotalResources.toLocaleString()} hosts
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--amber)" }}>
                {posture.codeAffectedExact.toLocaleString()}
              </div>
              <div className="kpi-name">Affected Code Findings</div>
              <div className="kpi-sub">
                {posture.codeTotalFindings.toLocaleString()} total ·{" "}
                {posture.codeRuledOut.toLocaleString()} ruled out · {posture.codeAffectedRepos}{" "}
                repos
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--rose)" }}>
                {posture.toxicHostsUnique}
              </div>
              <div className="kpi-name">Toxic Hosts</div>
              <div className="kpi-sub">
                {posture.toxicHostsTotalFindings} stacked-risk combos · {posture.toxicHostsCritical}{" "}
                critical
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--cyan)" }}>
                {posture.cloudFindingsTotal.toLocaleString()}
              </div>
              <div className="kpi-name">Active Cloud Findings</div>
              <div className="kpi-sub">
                {posture.cloudBySource.inspector2.toLocaleString()} Inspector2 ·{" "}
                {posture.cloudBySource.securityhub} SecHub · {posture.cloudBySource.guardduty}{" "}
                GuardDuty
              </div>
            </div>
          </div>

          <div className="split-60-40">
            <div>
              <div className="panel-card" style={{ overflowX: "auto" }}>
                <div className="panel-head">
                  <h2 className="panel-title">
                    Top Ranked Remediation Actions ({secData.topActions.length} candidates)
                  </h2>
                  <span className="pill">Score-ranked</span>
                </div>
                <table className="data-table" style={{ tableLayout: "fixed" }}>
                  <thead>
                    <tr>
                      <th style={{ width: 46 }}>Rank</th>
                      <th>Action</th>
                      <th style={{ width: 102 }}>Score</th>
                      <th style={{ width: 118 }}>Impact</th>
                      <th style={{ width: 148 }}>Category</th>
                    </tr>
                  </thead>
                  <tbody>
                    {secData.topActions.map((a) => {
                      const matchedCve = a.actionId.match(/CVE-\d{4}-\d+/i)?.[0]?.toUpperCase();
                      const openAction = () => {
                        if (matchedCve) {
                          setSelectedCveId(matchedCve);
                          setCveInput(matchedCve);
                          setActiveTab("correlation");
                        } else {
                          setActiveTab("toxic");
                        }
                      };
                      return (
                        <tr
                          key={a.actionId}
                          tabIndex={0}
                          onClick={openAction}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              openAction();
                            }
                          }}
                        >
                          <td className="mono">#{a.rank}</td>
                          <td
                            className="mono"
                            style={{
                              color: "var(--text)",
                              overflowWrap: "anywhere",
                              wordBreak: "break-word",
                            }}
                          >
                            {a.actionId}
                          </td>
                          <td>
                            <span className={`pill ${a.tone}`}>
                              Score {a.score.toLocaleString()}
                            </span>
                          </td>
                          <td>{a.impactText}</td>
                          <td>
                            <span
                              className="pill"
                              style={{ maxWidth: "100%", whiteSpace: "normal" }}
                            >
                              {a.category}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="panel-card">
                <div className="panel-head">
                  <h2 className="panel-title">
                    Actionable Compute Fix Buckets ({posture.computeTotalResources.toLocaleString()}{" "}
                    Compute Resources)
                  </h2>
                </div>
                <div className="seg-bar">
                  <div
                    style={{
                      width: `${(posture.computeFixBuckets.osUpdate / computeTotal) * 100}%`,
                      background: "var(--emerald)",
                    }}
                  />
                  <div
                    style={{
                      width: `${(posture.computeFixBuckets.kernelReboot / computeTotal) * 100}%`,
                      background: "var(--amber)",
                    }}
                  />
                  <div
                    style={{
                      width: `${(posture.computeFixBuckets.appDepUpgrade / computeTotal) * 100}%`,
                      background: "var(--cyan)",
                    }}
                  />
                  <div
                    style={{
                      width: `${(posture.computeFixBuckets.noFixYet / computeTotal) * 100}%`,
                      background: "#52525b",
                    }}
                  />
                </div>
                <div className="seg-legend">
                  <span>● {posture.computeFixBuckets.osUpdate.toLocaleString()} OS Update</span>
                  <span>
                    ● {posture.computeFixBuckets.kernelReboot.toLocaleString()} Kernel Reboot
                  </span>
                  <span>
                    ● {posture.computeFixBuckets.appDepUpgrade.toLocaleString()} App Dep Upgrade
                  </span>
                  <span>● {posture.computeFixBuckets.noFixYet.toLocaleString()} No Fix Yet</span>
                </div>
              </div>
            </div>

            <div>
              <div className="panel-card">
                <div className="panel-head">
                  <h2 className="panel-title">Real Correlation Bridge Coverage</h2>
                </div>
                {posture.correlationCoverage.map((b) => (
                  <div key={b.label} style={{ marginBottom: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                      <span style={{ color: "var(--text)" }}>{b.label}</span>
                      <span className="mono" style={{ color: "var(--text-muted)" }}>
                        {b.pct !== null ? `${b.pct}% · ${b.detail}` : b.detail}
                      </span>
                    </div>
                    <div className="bridge-bar-bg">
                      <div
                        className="bridge-bar-fill"
                        style={{
                          width: b.pct !== null ? `${Math.max(b.pct, 2)}%` : "100%",
                          background:
                            b.tone === "emerald"
                              ? "var(--emerald)"
                              : b.tone === "amber"
                                ? "var(--amber)"
                                : "var(--rose)",
                          opacity: b.pct === null ? 0.35 : 1,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="panel-card">
                <div className="panel-head">
                  <h2 className="panel-title">Quick Drill-Downs</h2>
                </div>
                <button
                  type="button"
                  className="cta-btn"
                  style={{ justifyContent: "space-between", marginTop: 0, marginBottom: 8 }}
                  onClick={() => {
                    if (effectiveCveId) {
                      setSelectedCveId(effectiveCveId);
                      setCveInput(effectiveCveId);
                    }
                    setActiveTab("correlation");
                  }}
                >
                  <span>
                    {effectiveCveId
                      ? `Inspect ${effectiveCveId} Correlation`
                      : "Open CVE Correlation Explainer"}
                  </span>
                  <ArrowRight size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{
                    width: "100%",
                    justifyContent: "space-between",
                    marginBottom: 8,
                    padding: "9px 12px",
                  }}
                  onClick={() => setActiveTab("secrets")}
                >
                  <span>
                    View {posture.hardcodedSecretsCount} Hardcoded Secrets (Metadata Only)
                  </span>
                  <ArrowRight size={14} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: "100%", justifyContent: "space-between", padding: "9px 12px" }}
                  onClick={() => setActiveTab("network")}
                >
                  <span>
                    Review {posture.securityGroupsMatched} Security Groups (Internet Ingress)
                  </span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </TabsPanel>

        {/* Tab 2: Searchable Vulnerability Workbench */}
        <TabsPanel value="vulns" className="tabs-panel">
          <div className="filter-bar">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                background: "var(--surface)",
                border: "1px solid var(--border)",
                borderRadius: 8,
                padding: "4px 10px",
              }}
            >
              <Search size={13} color="#71717a" />
              <input
                aria-label="Filter vulnerability findings"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Query cve_id, package, repo, service…"
                style={{
                  background: "transparent",
                  border: 0,
                  outline: "none",
                  color: "var(--text)",
                  fontSize: 12,
                  width: 220,
                }}
              />
            </div>
            <Toggle
              pressed={impactFilter === "affected_exact"}
              onPressedChange={(p) => setImpactFilter(p ? "affected_exact" : "all")}
              className="chip-btn"
            >
              impact_status: {impactFilter}
            </Toggle>
            <Toggle pressed={exploitOnly} onPressedChange={setExploitOnly} className="chip-btn">
              exploit_available: true
            </Toggle>
            <Toggle pressed={fixOnly} onPressedChange={setFixOnly} className="chip-btn">
              fix_available: true
            </Toggle>
          </div>

          {findingsReadiness &&
          secData.findings.length > 0 &&
          (!isReadyFindingsState(findingsReadiness.state) ||
            hasReadinessCoverageGaps(findingsReadiness)) ? (
            <div style={{ marginBottom: 12 }}>
              <FindingsReadinessDetails readiness={findingsReadiness} />
            </div>
          ) : null}

          <div className="panel-card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>CVE ID</th>
                  <th>Package / Ecosystem</th>
                  <th>Status</th>
                  <th>Repository / Service</th>
                  <th>Remediation</th>
                  <th>CVSS</th>
                </tr>
              </thead>
              <tbody>
                {filteredFindings.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: "12px 11px", cursor: "default" }}>
                      {secData.findings.length > 0 ? (
                        <span style={{ color: "var(--text-muted)" }}>
                          No findings match the current filters.
                        </span>
                      ) : isLive && liveSec.status === "loading" ? (
                        <span style={{ color: "var(--text-muted)" }}>
                          Loading supply-chain vulnerability findings…
                        </span>
                      ) : findingsFailed ? (
                        <span role="status" style={{ color: "#fde68a" }}>
                          Vulnerability findings could not be loaded from /eshu-api
                          {findingsFailureDetail ? `: ${findingsFailureDetail}` : "."}
                        </span>
                      ) : findingsReadiness ? (
                        <FindingsReadinessDetails readiness={findingsReadiness} />
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>
                          No vulnerability findings returned.
                        </span>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredFindings.map((f) => {
                    const canDrillDown = isLive
                      ? /^CVE-/i.test(f.cveId)
                      : SECURITY_REAL_DATA.cveCorrelations.some((c) => c.cveId === f.cveId);
                    return (
                      <tr
                        key={f.id}
                        tabIndex={canDrillDown ? 0 : undefined}
                        onClick={
                          canDrillDown
                            ? () => {
                                setSelectedCveId(f.cveId);
                                setActiveTab("correlation");
                              }
                            : undefined
                        }
                        onKeyDown={
                          canDrillDown
                            ? (e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  setSelectedCveId(f.cveId);
                                  setActiveTab("correlation");
                                }
                              }
                            : undefined
                        }
                      >
                        <td className="mono" style={{ color: "var(--text)", fontWeight: 500 }}>
                          {f.cveId}
                        </td>
                        <td className="mono">
                          {f.packageName}@{f.observedVersion} · {f.ecosystem}
                        </td>
                        <td>
                          <span
                            className={`pill ${f.impactStatus === "affected_exact" ? "rose" : ""}`}
                          >
                            {f.impactStatus}
                          </span>
                        </td>
                        <td className="mono">
                          <span className="pill cyan">{f.serviceName}</span>
                        </td>
                        <td>{f.remediation}</td>
                        <td>
                          <span className={`pill ${f.severity === "critical" ? "rose" : "warn"}`}>
                            {f.cvss} {f.severity}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </TabsPanel>

        {/* Tab 3: Interactive 5-Column CVE Correlation Explainer (Real-Data Mockup 3) */}
        <TabsPanel value="correlation" className="tabs-panel">
          <div className="filter-bar">
            {isLive ? (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (cveInput.trim()) setSelectedCveId(cveInput.trim().toUpperCase());
                  }}
                  style={{ display: "inline-flex", gap: 6, alignItems: "center" }}
                >
                  <input
                    aria-label="Lookup CVE ID"
                    placeholder="CVE-2024-…"
                    value={cveInput}
                    onChange={(e) => setCveInput(e.target.value)}
                    style={{
                      height: 28,
                      borderRadius: 6,
                      border: "1px solid var(--border)",
                      background: "var(--surface)",
                      color: "var(--text)",
                      padding: "0 8px",
                      fontSize: 12,
                      width: 150,
                    }}
                  />
                  <button type="submit" className="icon-btn primary">
                    Correlate CVE
                  </button>
                </form>
                {liveCandidateCves.map((cve) => (
                  <button
                    key={cve}
                    type="button"
                    className={`chip-btn ${cve === effectiveCveId ? "active" : ""}`}
                    onClick={() => {
                      setSelectedCveId(cve);
                      setCveInput(cve);
                    }}
                  >
                    {cve}
                  </button>
                ))}
              </>
            ) : (
              SECURITY_REAL_DATA.cveCorrelations.map((c) => (
                <button
                  key={c.cveId}
                  type="button"
                  className={`chip-btn ${c.cveId === activeCve?.cveId ? "active" : ""}`}
                  onClick={() => setSelectedCveId(c.cveId)}
                >
                  {c.cveId} ({c.packageLabel.split(" ")[0]})
                </button>
              ))
            )}
          </div>

          {!activeCve ? (
            <div className="panel-card" style={{ color: "var(--text-muted)", fontSize: 13 }}>
              {isLive && liveCve.status === "loading"
                ? `Loading live CVE correlation for ${effectiveCveId}…`
                : isLive && liveCve.status === "degraded"
                  ? `CVE correlation unavailable for ${effectiveCveId}: ${liveCve.errorMessage ?? `HTTP ${liveCve.httpStatus}`}`
                  : "Enter a CVE ID above or select one from Vulnerability Search to trace code-to-cloud correlation."}
            </div>
          ) : (
            <>
              <div className="hero-card">
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <h2 className="hero-title">{activeCve.cveId}</h2>
                    {activeCve.ghsaId && activeCve.ghsaId !== activeCve.cveId ? (
                      <span className="pill">{activeCve.ghsaId}</span>
                    ) : null}
                    <span className="pill cyan">{activeCve.packageLabel}</span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-subtle)", marginTop: 6 }}>
                    Sources: {activeCve.sources}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <span className="pill rose">EPSS {activeCve.epss}</span>
                  <span className="pill proven">Fixed: {activeCve.fixedVersions}</span>
                  <span className={`pill ${activeCve.correlatesCodeAndCloud ? "proven" : "warn"}`}>
                    {activeCve.correlatesCodeAndCloud
                      ? "Correlates Code & Cloud"
                      : "Code-Only Observed"}
                  </span>
                </div>
              </div>

              {/* 5-Column Causal Correlation Chain */}
              <div className="cve-chain-grid" aria-label="Causal correlation chain">
                <div>
                  <div className="cve-col-title" style={{ color: "var(--violet)" }}>
                    1 · Code Impact ({activeCve.codeRepos.length} Repos)
                  </div>
                  {activeCve.codeRepos.map((r) => (
                    <div key={r.name} className="cve-box">
                      <div className="mono" style={{ fontWeight: 500, color: "var(--text)" }}>
                        {r.name}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-subtle)", marginTop: 3 }}>
                        {r.detail}
                      </div>
                    </div>
                  ))}
                </div>

                <div>
                  <div className="cve-col-title" style={{ color: "var(--cyan)" }}>
                    2 · Provider Alerts ({activeCve.providerAlert.count})
                  </div>
                  <div className="cve-box">
                    <div style={{ fontWeight: 500 }}>{activeCve.providerAlert.provider}</div>
                    <div style={{ marginTop: 6 }}>
                      <span
                        className={`pill ${activeCve.providerAlert.state === "Fixed" ? "proven" : "warn"}`}
                      >
                        State: {activeCve.providerAlert.state}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="cve-col-title" style={{ color: "var(--blue)" }}>
                    3 · Containers &amp; SBOMs
                  </div>
                  <div
                    className={`cve-box ${activeCve.containers.count === 0 ? "dashed-warn" : ""}`}
                  >
                    <div style={{ fontWeight: 500 }}>{activeCve.containers.label}</div>
                    <div style={{ marginTop: 6 }}>
                      {activeCve.containers.count > 0 ? (
                        <span className="pill proven">
                          <CheckCircle2 size={11} /> Proven
                        </span>
                      ) : (
                        <span className="pill warn">
                          <AlertTriangle size={11} /> Not observed
                        </span>
                      )}
                    </div>
                  </div>
                  <div
                    className={`cve-box ${activeCve.containers.sbomCount === 0 ? "dashed-warn" : ""}`}
                  >
                    <div
                      style={{
                        fontWeight: 500,
                        color: activeCve.containers.sbomCount === 0 ? "#fde68a" : "var(--text)",
                      }}
                    >
                      {activeCve.containers.sbomCount} SBOM Attachments
                    </div>
                    {activeCve.containers.sbomCount === 0 ? (
                      <div
                        className="mono"
                        style={{ fontSize: 10.5, color: "#fcd34d", marginTop: 4 }}
                      >
                        Missing Bridge: no_sbom_attachment
                      </div>
                    ) : null}
                  </div>
                </div>

                <div>
                  <div className="cve-col-title" style={{ color: "var(--amber)" }}>
                    4 · Cloud Runtime ({activeCve.cloudRuntime.count})
                  </div>
                  <div
                    className={`cve-box ${activeCve.cloudRuntime.count === 0 ? "dashed-warn" : ""}`}
                  >
                    <div style={{ fontWeight: 500 }}>{activeCve.cloudRuntime.source}</div>
                    <div style={{ marginTop: 6 }}>
                      <span
                        className={`pill ${activeCve.cloudRuntime.count > 0 ? "rose" : "warn"}`}
                      >
                        {activeCve.cloudRuntime.status}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <div className="cve-col-title" style={{ color: "var(--rose)" }}>
                    5 · Host Blast Radius
                  </div>
                  <div className="cve-box">
                    <div className="mono" style={{ fontWeight: 500 }}>
                      {activeCve.blastRadiusHost.hostId}
                    </div>
                    {activeCve.blastRadiusHost.account &&
                    activeCve.blastRadiusHost.account !== activeCve.blastRadiusHost.hostId ? (
                      <div style={{ fontSize: 11, color: "var(--text-subtle)", marginTop: 3 }}>
                        {activeCve.blastRadiusHost.account}
                      </div>
                    ) : null}
                    {activeCve.blastRadiusHost.riskScore > 0 ? (
                      <div style={{ marginTop: 6 }}>
                        <span className="pill rose">
                          Risk Score: {activeCve.blastRadiusHost.riskScore}
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="split-55-45">
                <div className="panel-card">
                  <div className="panel-head">
                    <h2 className="panel-title">
                      Why Some Hops Are Unproven (Missing Bridges ·{" "}
                      {activeCve.missingBridges.length})
                    </h2>
                  </div>
                  {activeCve.missingBridges.map((mb) => (
                    <div key={mb.code} className="cve-box dashed-warn" style={{ marginBottom: 10 }}>
                      <div
                        className="mono"
                        style={{ color: "#fde68a", fontSize: 11.5, fontWeight: 600 }}
                      >
                        <AlertTriangle
                          size={12}
                          style={{ verticalAlign: "middle", marginRight: 5 }}
                        />
                        {mb.code}
                      </div>
                      <p
                        style={{
                          margin: "6px 0 0",
                          fontSize: 12,
                          color: "var(--text-muted)",
                          lineHeight: 1.45,
                        }}
                      >
                        {mb.explanation}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="panel-card">
                  <div className="panel-head">
                    <h2 className="panel-title">Remediation &amp; Export</h2>
                  </div>
                  <div className="diff-box" style={{ marginBottom: 12 }}>
                    <span className="diff-add">$ {activeCve.remediationCmd}</span>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    {activeCve.affectedServiceId ? (
                      <button
                        type="button"
                        className="cta-btn"
                        style={{ marginTop: 0 }}
                        onClick={() => onOpenServiceStory(activeCve.affectedServiceId)}
                      >
                        Open {activeCve.affectedServiceLabel} Service Story →
                      </button>
                    ) : null}
                    <button type="button" className="icon-btn" onClick={exportCveBrief}>
                      Export Brief (MD)
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </TabsPanel>

        {/* Tab 4: Toxic Hosts */}
        <TabsPanel value="toxic" className="tabs-panel">
          <div className="panel-card">
            <div className="panel-head">
              <h2 className="panel-title">
                Stacked-Risk Toxic Hosts ({posture.toxicHostsTotalFindings} findings across{" "}
                {posture.toxicHostsUnique} hosts)
              </h2>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Host</th>
                  <th>Rule</th>
                  <th>Account / Region</th>
                  <th>IAM Profile</th>
                  <th>Factors</th>
                  <th>Risk Score</th>
                </tr>
              </thead>
              <tbody>
                {secData.toxicHosts.map((h) => (
                  <tr key={h.uid}>
                    <td className="mono" style={{ color: "var(--text)" }}>
                      {h.host}
                    </td>
                    <td className="mono">{h.ruleId}</td>
                    <td className="mono">
                      {h.account} · {h.region}
                    </td>
                    <td className="mono">{h.profile}</td>
                    <td className="mono">{h.factorCount}</td>
                    <td>
                      <span className="pill rose">{h.riskScore}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsPanel>

        {/* Tab 5: Secrets & CodeQL (Working Noise Path Filter!) */}
        <TabsPanel value="secrets" className="tabs-panel">
          <div className="filter-bar">
            <Toggle pressed={hideNoise} onPressedChange={setHideNoise} className="chip-btn">
              Hide test/fixture/doc paths ({filteredNoiseCount} filtered)
            </Toggle>
            <span className="pill">metadata_only: true (zero raw secret values)</span>
          </div>
          <div className="panel-card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Rule</th>
                  <th>Severity</th>
                  <th>Repository &amp; File</th>
                  <th>Metadata</th>
                </tr>
              </thead>
              <tbody>
                {visibleSecrets.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <span className="pill">{s.tool}</span>
                    </td>
                    <td className="mono" style={{ color: "var(--text)" }}>
                      {s.ruleId}
                    </td>
                    <td>
                      <span className={`pill ${s.severity === "HIGH" ? "rose" : "warn"}`}>
                        {s.severity}
                      </span>
                    </td>
                    <td className="mono">
                      {s.repoSlug} · {s.filePath}:{s.line}
                    </td>
                    <td className="mono">{s.meta}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsPanel>

        {/* Tab 6: Network Security Groups & Cloudflare Edge */}
        <TabsPanel value="network" className="tabs-panel">
          <div className="cve-box dashed-warn" style={{ marginBottom: 14 }}>
            <div style={{ fontWeight: 600, color: "#fde68a" }}>
              Cloudflare Edge &amp; DNS (Status Not Queried)
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              GET /api/v0/security/edge/cloudflare returns 503 when unconfigured; AWS Security
              Groups below load natively from GET /api/v0/security/network/security-groups (
              {posture.securityGroupsMatched} matched).
            </div>
          </div>
          <div className="panel-card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Security Group</th>
                  <th>Account / Region</th>
                  <th>Attached ENIs</th>
                  <th>Internet Ingress</th>
                  <th>Risk Flags</th>
                </tr>
              </thead>
              <tbody>
                {secData.securityGroups.map((sg) => (
                  <tr key={sg.id}>
                    <td>
                      <div style={{ color: "var(--text)", fontWeight: 500 }}>{sg.name}</div>
                      <div className="mono" style={{ fontSize: 10.5 }}>
                        {sg.id}
                      </div>
                    </td>
                    <td className="mono">
                      {sg.account} · {sg.region}
                    </td>
                    <td className="mono">{sg.attachedEnis}</td>
                    <td className="mono">{sg.internetIngress}</td>
                    <td>
                      <span className={`pill ${sg.riskFlags > 0 ? "rose" : "proven"}`}>
                        {sg.riskFlags} flags
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsPanel>
      </Tabs>
    </div>
  );
}
