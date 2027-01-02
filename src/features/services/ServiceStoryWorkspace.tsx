import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import {
  AlertTriangle,
  ArrowRight,
  Download,
  FileJson,
  FileText,
  Printer,
  Search,
} from "lucide-react";
import type React from "react";
import { useMemo, useState } from "react";

import { fetchLiveServiceStory } from "../../api/liveAdapters";
import { fetchLiveServiceCatalog } from "../../api/liveWorkspaces";
import {
  SECURITY_REAL_DATA,
  SERVICE_STORIES,
  type ServiceStoryFixture,
} from "../../data/realShapeFixtures";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { exportJsonPacket, exportMarkdownPacket, exportPrintPdf } from "../../utils/exportDossier";

interface Props {
  readonly dataMode?: "live" | "fixtures";
  readonly selectedServiceId: string;
  readonly onSelectServiceId: (serviceId: string) => void;
  readonly onOpenSecurity: (cveId?: string) => void;
  readonly onOpenAtlasGraph: () => void;
}

type StoryTab = "overview" | "api" | "deps" | "runtime" | "security" | "evidence";

function buildServiceMarkdown(s: ServiceStoryFixture): string {
  const envs = s.environments
    .map(
      (e) => `| ${e.env} | ${e.lane} | ${e.runtimeOrEndpoint} | ${e.securityStatus} | ${e.mode} |`,
    )
    .join("\n");
  return `# Service Story Dossier: ${s.name}

- **Canonical Service ID:** \`${s.serviceId}\`
- **Repository:** \`${s.repoSlug}\` (\`${s.repoId}\`)
- **Owner / Domain:** \`${s.domain}\`
- **Framework:** ${s.framework}
- **Truth:** \`${s.truthLevel}\` (${s.freshness}, ${s.latencyMs}ms)

## Executive Summary
${s.summary}

## Key Metrics
- **API Surface:** ${s.stats.endpointCount} endpoints (${s.stats.methodCount} methods, ${s.stats.operationIdCount} operations)
- **Blast Radius:** ${s.stats.consumerRepoCount} consumer repos, ${s.stats.dependentCount} dependents, ${s.stats.upstreamDepCount} upstream deps
- **Security:** ${s.security.affectedFindings} affected / ${s.security.totalFindings} CVEs (${s.security.kevFindings} KEV, ${s.security.reachableFindings} reachable), ${s.security.dependabotOpen} open Dependabot, ${s.security.codeScanningOpen} open CodeQL

## Environment Parity Matrix
| Environment | Lane | Runtime / Endpoint | Security Status | Mode |
| --- | --- | --- | --- | --- |
${envs}
`;
}

export function ServiceStoryWorkspace({
  dataMode = "fixtures",
  selectedServiceId,
  onSelectServiceId,
  onOpenSecurity,
  onOpenAtlasGraph,
}: Props): React.JSX.Element {
  const isLive = dataMode === "live";
  const [serviceFilter, setServiceFilter] = useState("");

  const liveCatalog = useAsyncResource(isLive, "service-catalog", fetchLiveServiceCatalog);
  const catalogEntries = useMemo(
    () =>
      isLive
        ? (liveCatalog.data ?? [])
        : SERVICE_STORIES.map((s) => ({
            serviceId: s.serviceId,
            name: s.name,
            repoId: s.repoId,
            repoName: s.repoSlug,
            kind: s.category,
            environments: s.environments.map((e) => e.env),
          })),
    [isLive, liveCatalog.data],
  );

  const visibleCatalog = useMemo(() => {
    const q = serviceFilter.trim().toLowerCase();
    if (!q) return catalogEntries.slice(0, 12);
    return catalogEntries
      .filter((c) => [c.name, c.serviceId, c.repoName].join(" ").toLowerCase().includes(q))
      .slice(0, 12);
  }, [catalogEntries, serviceFilter]);

  const effectiveServiceId = useMemo(() => {
    if (selectedServiceId && catalogEntries.some((c) => c.serviceId === selectedServiceId)) {
      return selectedServiceId;
    }
    if (isLive) {
      return catalogEntries[0]?.serviceId ?? "";
    }
    return catalogEntries[0]?.serviceId ?? selectedServiceId;
  }, [catalogEntries, isLive, selectedServiceId]);

  const liveStory = useAsyncResource(
    isLive && liveCatalog.status === "ready" && effectiveServiceId !== "",
    `service-story:${effectiveServiceId}`,
    () => fetchLiveServiceStory(effectiveServiceId),
  );

  const service = useMemo<ServiceStoryFixture | null>(() => {
    if (isLive) return liveStory.data;
    return SERVICE_STORIES.find((s) => s.serviceId === effectiveServiceId) ?? SERVICE_STORIES[0];
  }, [isLive, liveStory.data, effectiveServiceId]);

  const serviceCveId = useMemo(() => {
    if (isLive || !service) return undefined;
    const matched = SECURITY_REAL_DATA.cveCorrelations.find(
      (c) => c.affectedServiceId === service.serviceId || c.affectedServiceLabel === service.name,
    );
    return matched?.cveId ?? SECURITY_REAL_DATA.cveCorrelations[0]?.cveId;
  }, [isLive, service]);

  const [activeTab, setActiveTab] = useState<StoryTab>("overview");
  const [endpointQuery, setEndpointQuery] = useState("");

  const filteredEndpoints = useMemo(() => {
    if (!service) return [];
    const q = endpointQuery.trim().toLowerCase();
    if (!q) return service.apiEndpoints;
    return service.apiEndpoints.filter((e) =>
      [e.path, e.operationId, e.specPath, ...e.methods].join(" ").toLowerCase().includes(q),
    );
  }, [service, endpointQuery]);

  if (!service) {
    return (
      <div className="workspace-scroll">
        <div className="panel-head" style={{ marginBottom: 12 }}>
          <h1 className="hero-title">Service Story Dossier</h1>
          {isLive ? (
            <button type="button" className="icon-btn" onClick={liveCatalog.reload}>
              Refresh Catalog
            </button>
          ) : null}
        </div>
        {liveCatalog.status === "loading" || liveStory.status === "loading" ? (
          <div className="panel-card" style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Loading live service story from /eshu-api…
          </div>
        ) : liveCatalog.status === "degraded" || liveStory.status === "degraded" ? (
          <div className="cve-box dashed-warn" style={{ color: "#fde68a", fontSize: 12 }}>
            Unable to load service story:{" "}
            {liveStory.errorMessage ?? liveCatalog.errorMessage ?? "API unavailable"}
          </div>
        ) : (
          <div className="panel-card" style={{ color: "var(--text-muted)", fontSize: 13 }}>
            No services observed in <code>/api/v0/catalog</code> yet.
          </div>
        )}
      </div>
    );
  }

  const sevTotal = Math.max(
    1,
    service.security.bySeverity.critical +
      service.security.bySeverity.high +
      service.security.bySeverity.medium +
      service.security.bySeverity.low,
  );

  return (
    <div className="workspace-scroll">
      {/* Service Selector Strip (routes by canonical service_id, avoiding bare-name 409) */}
      <div className="filter-bar" style={{ justifyContent: "space-between" }}>
        <div className="filter-bar" style={{ marginBottom: 0 }}>
          {catalogEntries.length > 6 ? (
            <input
              aria-label="Filter services"
              placeholder="Filter services…"
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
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
          ) : null}
          {visibleCatalog.map((s) => (
            <button
              key={s.serviceId}
              type="button"
              className={`chip-btn ${s.serviceId === effectiveServiceId ? "active" : ""}`}
              onClick={() => onSelectServiceId(s.serviceId)}
            >
              {s.name}
            </button>
          ))}
        </div>

        <div className="filter-bar" style={{ marginBottom: 0 }}>
          <button
            type="button"
            className="icon-btn"
            onClick={() => exportMarkdownPacket(service.name, buildServiceMarkdown(service))}
            title="Export Markdown executive brief"
          >
            <FileText size={13} /> Export MD
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => exportJsonPacket(service.name, service)}
            title="Export canonical JSON packet"
          >
            <FileJson size={13} /> JSON
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={exportPrintPdf}
            title="Print or save PDF dossier"
          >
            <Printer size={13} /> PDF
          </button>
        </div>
      </div>

      {/* Hero Summary Card */}
      <section className="hero-card">
        <div style={{ maxWidth: 560 }}>
          <h1 className="hero-title">{service.name}</h1>
          <div className="hero-meta-row">
            <span className="pill">{service.domain}</span>
            <span className="pill cyan">{service.framework}</span>
            {service.migrationBadge ? (
              <span className="pill warn">{service.migrationBadge}</span>
            ) : null}
            <span className="mono" style={{ fontSize: 11, color: "var(--text-subtle)" }}>
              {service.serviceId}
            </span>
          </div>
          <p
            style={{
              margin: "10px 0 0",
              fontSize: 12.5,
              color: "var(--text-muted)",
              lineHeight: 1.5,
            }}
          >
            {service.summary}
          </p>
        </div>

        <div className="hero-metrics">
          <div className="mini-kpi">
            <div className="mini-kpi-val">{service.stats.endpointCount}</div>
            <div className="mini-kpi-lbl">API Endpoints</div>
          </div>
          <div className="mini-kpi">
            <div className="mini-kpi-val">{service.stats.consumerRepoCount}</div>
            <div className="mini-kpi-lbl">Consumer Repos</div>
          </div>
          <div className="mini-kpi">
            <div className="mini-kpi-val">{service.stats.upstreamDepCount}</div>
            <div className="mini-kpi-lbl">Upstream Deps</div>
          </div>
          <div className="mini-kpi rose">
            <div className="mini-kpi-val" style={{ color: "var(--rose)" }}>
              {service.security.kevFindings} KEV · {service.security.reachableFindings}
            </div>
            <div className="mini-kpi-lbl">Reachable CVEs</div>
          </div>
          <div className="mini-kpi amber">
            <div className="mini-kpi-val" style={{ color: "var(--amber)" }}>
              {service.security.dependabotOpen}
            </div>
            <div className="mini-kpi-lbl">Dependabot Open</div>
          </div>
        </div>
      </section>

      {/* 5-Stage Interactive Visual Spine */}
      <div className="spine-row" role="navigation" aria-label="Service story stages">
        <button
          type="button"
          className={`spine-card ${activeTab === "overview" ? "active" : ""}`}
          style={{ ["--spine-accent" as string]: "var(--violet)" }}
          onClick={() => setActiveTab("overview")}
        >
          <div className="spine-title">1 · Code &amp; Repo</div>
          <div className="spine-sub">
            {service.stats.fileCount} files · {service.stats.entityCount.toLocaleString()} entities
            · {service.stats.languageCount} langs · {service.stats.apiSpecCount} specs
          </div>
        </button>

        <button
          type="button"
          className={`spine-card ${activeTab === "runtime" ? "active" : ""}`}
          style={{ ["--spine-accent" as string]: "var(--cyan)" }}
          onClick={() => setActiveTab("runtime")}
        >
          <div className="spine-title">2 · Delivery Lanes</div>
          <div className="spine-sub">
            {service.environments.length} envs · {service.stats.artifactCount} artifacts ·{" "}
            {service.stats.deliveryPaths.toLocaleString()} delivery paths
          </div>
        </button>

        <button
          type="button"
          className={`spine-card ${activeTab === "api" ? "active" : ""}`}
          style={{ ["--spine-accent" as string]: "var(--emerald)" }}
          onClick={() => setActiveTab("api")}
        >
          <div className="spine-title">3 · API &amp; Ingress</div>
          <div className="spine-sub">
            {service.stats.endpointCount} endpoints · {service.hostnames.length} hostnames · TLS:{" "}
            {service.ingressPosture.tlsTermination}
          </div>
        </button>

        <button
          type="button"
          className={`spine-card ${activeTab === "deps" ? "active" : ""}`}
          style={{ ["--spine-accent" as string]: "var(--blue)" }}
          onClick={() => setActiveTab("deps")}
        >
          <div className="spine-title">4 · Blast Radius</div>
          <div className="spine-sub">
            {service.stats.consumerRepoCount} consumer repos · {service.stats.dependentCount}{" "}
            dependents · {service.stats.upstreamDepCount} upstream
          </div>
        </button>

        <button
          type="button"
          className={`spine-card ${activeTab === "security" ? "active" : ""}`}
          style={{ ["--spine-accent" as string]: "var(--rose)" }}
          onClick={() => setActiveTab("security")}
        >
          <div className="spine-title">5 · Security &amp; Risk</div>
          <div className="spine-sub">
            {service.security.affectedFindings} affected / {service.security.totalFindings} CVEs ·{" "}
            {service.security.dependabotOpen} Dependabot
          </div>
        </button>
      </div>

      {/* 6 Focused Drill-Down Tabs (@ui-sdk/react/tabs) */}
      <Tabs
        value={activeTab}
        onValueChange={(v) => {
          if (v) setActiveTab(v);
        }}
        className="tabs-root"
      >
        <TabsList className="tabs-list" aria-label="Service story sections">
          <TabsTab value="overview" className="tabs-tab">
            Overview &amp; Envs
          </TabsTab>
          <TabsTab value="api" className="tabs-tab">
            API Surface ({service.stats.endpointCount})
          </TabsTab>
          <TabsTab value="deps" className="tabs-tab">
            Dependencies ({service.stats.consumerRepoCount + service.stats.upstreamDepCount})
          </TabsTab>
          <TabsTab value="runtime" className="tabs-tab">
            Runtime &amp; Cloud ({service.stats.uncorrelatedCloudCount})
          </TabsTab>
          <TabsTab value="security" className="tabs-tab">
            Security ({service.security.affectedFindings})
          </TabsTab>
          <TabsTab value="evidence" className="tabs-tab">
            Evidence Graph ({service.stats.evidenceNodes})
          </TabsTab>
          <TabsIndicator className="tabs-indicator" />
        </TabsList>

        <TabsPanel value="overview" className="tabs-panel">
          <div className="split-60-40">
            <div>
              <div className="panel-card">
                <div className="panel-head">
                  <h2 className="panel-title">Environment Parity Matrix</h2>
                  <span className="pill">QA &amp; DevOps View</span>
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Environment</th>
                      <th>Infrastructure</th>
                      <th>Endpoint / Runtime</th>
                      <th>Status / Security</th>
                      <th>Deployment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {service.environments.map((row) => (
                      <tr key={row.env}>
                        <td className="mono" style={{ color: "var(--text)" }}>
                          {row.env}
                        </td>
                        <td>{row.lane}</td>
                        <td className="mono">
                          {row.runtimeOrEndpoint}{" "}
                          {row.legacyWarning ? (
                            <span className="pill warn" style={{ marginLeft: 6 }}>
                              {row.legacyWarning}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          {row.securityTone === "warn" ? (
                            <span className="pill warn">
                              <AlertTriangle size={11} /> {row.securityStatus}
                            </span>
                          ) : row.securityTone === "proven" ? (
                            <span className="pill proven">{row.securityStatus}</span>
                          ) : (
                            row.securityStatus
                          )}
                        </td>
                        <td>
                          <span className={`pill ${row.mode === "Hybrid" ? "warn" : ""}`}>
                            {row.mode}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="panel-card">
                <div className="panel-head">
                  <h2 className="panel-title">Downstream &amp; API Surface</h2>
                  <button type="button" className="icon-btn" onClick={() => setActiveTab("api")}>
                    Browse all {service.stats.endpointCount} endpoints →
                  </button>
                </div>
                <div className="section-label">
                  Top Downstream Consumers ({service.stats.consumerRepoCount} repos)
                </div>
                <div className="filter-bar">
                  {service.topConsumers.map((c) => (
                    <span key={c} className="pill cyan">
                      {c}
                    </span>
                  ))}
                  {service.stats.consumerRepoCount > service.topConsumers.length ? (
                    <span className="pill">
                      +{service.stats.consumerRepoCount - service.topConsumers.length} more
                    </span>
                  ) : null}
                </div>
                <div className="section-label" style={{ marginTop: 12 }}>
                  Sample API Endpoints ({service.stats.endpointCount} total)
                </div>
                <div className="filter-bar" style={{ marginBottom: 0 }}>
                  {service.apiEndpoints.slice(0, 4).map((ep) => (
                    <span key={ep.id} className="pill">
                      {ep.methods[0]} {ep.path}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="panel-card">
                <div className="panel-head">
                  <h2 className="panel-title">Service Security Snapshot</h2>
                  <span className="pill rose">
                    {service.security.kevFindings} KEV · {service.security.reachableFindings}{" "}
                    Reachable
                  </span>
                </div>
                <div className="kv-row">
                  <span>Affected / Total CVEs</span>
                  <span>
                    {service.security.affectedFindings} / {service.security.totalFindings}
                  </span>
                </div>
                <div className="kv-row">
                  <span>Open Dependabot Alerts</span>
                  <span style={{ color: "var(--amber)" }}>{service.security.dependabotOpen}</span>
                </div>
                <div className="kv-row">
                  <span>CodeQL Alerts (Open / Total)</span>
                  <span>
                    {service.security.codeScanningOpen} / {service.security.codeScanningTotal}
                  </span>
                </div>
                <div className="seg-bar">
                  <div
                    style={{
                      width: `${(service.security.bySeverity.critical / sevTotal) * 100}%`,
                      background: "var(--rose)",
                    }}
                  />
                  <div
                    style={{
                      width: `${(service.security.bySeverity.high / sevTotal) * 100}%`,
                      background: "#f97316",
                    }}
                  />
                  <div
                    style={{
                      width: `${(service.security.bySeverity.medium / sevTotal) * 100}%`,
                      background: "var(--amber)",
                    }}
                  />
                  <div
                    style={{
                      width: `${(service.security.bySeverity.low / sevTotal) * 100}%`,
                      background: "#52525b",
                    }}
                  />
                </div>
                <div className="seg-legend">
                  <span>{service.security.bySeverity.critical} Crit</span>
                  <span>{service.security.bySeverity.high} High</span>
                  <span>{service.security.bySeverity.medium} Med</span>
                  <span>{service.security.bySeverity.low} Low</span>
                </div>
                <button
                  type="button"
                  className="cta-btn"
                  style={{ marginTop: 14 }}
                  onClick={() => onOpenSecurity(serviceCveId)}
                >
                  Investigate CVEs in Security <ArrowRight size={14} />
                </button>
              </div>

              <div className="panel-card">
                <div className="panel-head">
                  <h2 className="panel-title">
                    Uncorrelated Cloud Resources ({service.stats.uncorrelatedCloudCount})
                  </h2>
                </div>
                <div className="cve-box dashed-warn">
                  <div style={{ color: "#fde68a", fontWeight: 500 }}>
                    {service.stats.uncorrelatedCloudCount} SSM / SecretsManager / cloud entries
                    observed without direct IaC ownership link
                  </div>
                </div>
                <button type="button" className="cta-btn" onClick={onOpenAtlasGraph}>
                  Open {service.stats.evidenceNodes}-Node Evidence Graph <ArrowRight size={14} />
                </button>
              </div>
            </div>
          </div>
        </TabsPanel>

        <TabsPanel value="api" className="tabs-panel">
          <div className="panel-card">
            <div className="panel-head">
              <h2 className="panel-title">
                OpenAPI Surface ({service.stats.endpointCount} endpoints ·{" "}
                {service.stats.methodCount} methods)
              </h2>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Search size={13} color="#71717a" />
                <input
                  aria-label="Filter OpenAPI endpoints"
                  value={endpointQuery}
                  onChange={(e) => setEndpointQuery(e.target.value)}
                  placeholder="Filter path, method, operationId…"
                  style={{
                    background: "#0b0b0e",
                    border: "1px solid var(--border)",
                    borderRadius: 7,
                    padding: "5px 9px",
                    color: "var(--text)",
                    fontSize: 12,
                    width: 240,
                  }}
                />
              </div>
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Path</th>
                  <th>Methods</th>
                  <th>Operation ID</th>
                  <th>Spec File</th>
                </tr>
              </thead>
              <tbody>
                {filteredEndpoints.map((ep) => (
                  <tr key={ep.id}>
                    <td className="mono" style={{ color: "var(--text)" }}>
                      {ep.path}
                    </td>
                    <td>
                      {ep.methods.map((m) => (
                        <span key={m} className="pill cyan" style={{ marginRight: 5 }}>
                          {m}
                        </span>
                      ))}
                    </td>
                    <td className="mono">{ep.operationId}</td>
                    <td className="mono">{ep.specPath}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </TabsPanel>

        <TabsPanel value="deps" className="tabs-panel">
          <div className="split-55-45">
            <div className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">
                  Downstream Consumer Repositories ({service.stats.consumerRepoCount})
                </h2>
              </div>
              {service.topConsumers.map((repo) => (
                <div key={repo} className="prov-row">
                  <span className="mono" style={{ color: "var(--text)" }}>
                    {repo}
                  </span>
                  <span className="pill cyan">CONSUMES</span>
                </div>
              ))}
            </div>
            <div className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">
                  Upstream Dependencies ({service.stats.upstreamDepCount})
                </h2>
              </div>
              {service.topUpstream.map((dep) => (
                <div key={dep} className="prov-row">
                  <span className="mono" style={{ color: "var(--text)" }}>
                    {dep}
                  </span>
                  <span className="pill">DEPENDS_ON</span>
                </div>
              ))}
            </div>
          </div>
        </TabsPanel>

        <TabsPanel value="runtime" className="tabs-panel">
          <div className="split-55-45">
            <div className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">Live Kubernetes Objects Attached</h2>
                <span className="pill proven">{service.liveKubernetes.length} attached</span>
              </div>
              {service.liveKubernetes.map((obj, idx) => (
                <div
                  key={`${obj.cluster}-${obj.namespace}-${obj.kind}-${obj.name}-${idx}`}
                  className="prov-row"
                >
                  <div>
                    <div className="mono" style={{ color: "var(--text)" }}>
                      {obj.name}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-subtle)" }}>
                      {obj.kind} · {obj.namespace} · {obj.cluster}
                    </div>
                  </div>
                  <span className="pill proven">{obj.status}</span>
                </div>
              ))}
            </div>
            <div className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">
                  Uncorrelated Cloud Resources (showing {service.uncorrelatedCloudSamples.length} of{" "}
                  {service.stats.uncorrelatedCloudCount})
                </h2>
              </div>
              {service.uncorrelatedCloudSamples.map((r, idx) => (
                <div key={`${r.type}-${r.region}-${r.name}-${idx}`} className="prov-row">
                  <div>
                    <div className="mono" style={{ color: "var(--text)" }}>
                      {r.name}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-subtle)" }}>
                      {r.type} · {r.region}
                    </div>
                  </div>
                  <span className="pill warn">{r.reason}</span>
                </div>
              ))}
            </div>
          </div>
        </TabsPanel>

        <TabsPanel value="security" className="tabs-panel">
          <div className="panel-card">
            <div className="panel-head">
              <h2 className="panel-title">Embedded Supply-Chain Posture</h2>
              <button
                type="button"
                className="icon-btn primary"
                onClick={() => onOpenSecurity(serviceCveId)}
              >
                Open CVE Correlation Explainer →
              </button>
            </div>
            <div className="kpi-grid-4" style={{ marginBottom: 0 }}>
              <div className="kpi-card">
                <div className="kpi-big" style={{ color: "var(--rose)" }}>
                  {service.security.kevFindings}
                </div>
                <div className="kpi-name">KEV Findings</div>
                <div className="kpi-sub">Known Exploited Vulnerabilities</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-big" style={{ color: "var(--amber)" }}>
                  {service.security.reachableFindings}
                </div>
                <div className="kpi-name">Reachable CVEs</div>
                <div className="kpi-sub">Out of {service.security.affectedFindings} affected</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-big">{service.security.dependabotOpen}</div>
                <div className="kpi-name">Dependabot Alerts</div>
                <div className="kpi-sub">Open provider alerts</div>
              </div>
              <div className="kpi-card">
                <div className="kpi-big">{service.security.codeScanningOpen}</div>
                <div className="kpi-name">CodeQL Alerts</div>
                <div className="kpi-sub">{service.security.codeScanningTotal} total observed</div>
              </div>
            </div>
          </div>
        </TabsPanel>

        <TabsPanel value="evidence" className="tabs-panel">
          <div className="panel-card">
            <div className="panel-head">
              <h2 className="panel-title">Canonical Truth Envelope &amp; Evidence Metadata</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => exportJsonPacket(service.name, service)}
              >
                <Download size={13} /> Download Raw JSON
              </button>
            </div>
            <div className="kv-row">
              <span>answer_packet.truth.level</span>
              <span>{service.truthLevel}</span>
            </div>
            <div className="kv-row">
              <span>answer_packet.truth.freshness</span>
              <span>{service.freshness}</span>
            </div>
            <div className="kv-row">
              <span>evidence_graph</span>
              <span>
                {service.stats.evidenceNodes} nodes · {service.stats.evidenceEdges} edges
              </span>
            </div>
            <div className="kv-row">
              <span>ingress_posture.tls_termination</span>
              <span>{service.ingressPosture.tlsTermination}</span>
            </div>
            <div className="kv-row">
              <span>ingress_posture.waf_coverage</span>
              <span>{service.ingressPosture.wafCoverage}</span>
            </div>
          </div>
        </TabsPanel>
      </Tabs>
    </div>
  );
}
