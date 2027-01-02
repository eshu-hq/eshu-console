import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Download } from "lucide-react";
import type React from "react";
import { useMemo } from "react";

import { RulePacksPanel } from "./RulePacksPanel";
import { fetchLiveSystemWorkbench } from "../../api/liveWorkspaces";
import {
  buildSyntheticOnCallRows,
  SYNTHETIC_FLEET,
  SYSTEM_OPS_REAL_DATA,
} from "../../data/realShapeFixtures";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { activeDeduplicatedOnCall, exportJsonPacket } from "../../utils/exportDossier";

interface Props {
  readonly dataMode?: "live" | "fixtures";
}

export function SystemWorkspace({ dataMode = "fixtures" }: Props): React.JSX.Element {
  const isLive = dataMode === "live";
  const liveSys = useAsyncResource(isLive, "system-live", fetchLiveSystemWorkbench);

  const sysData = isLive
    ? (liveSys.data?.model ?? {
        collectorsTotal: 0,
        collectorsFresh: 0,
        collectorsCatchingUp: 0,
        collectorsStalled: 0,
        queueOutstanding: 0,
        queueInFlight: 0,
        queueDeadLetter: 0,
        graphNodes: 0,
        graphEdges: 0,
        apiSloPct: 100,
        changedSince: [],
        observabilityMatrix: [],
        collectors: [],
        authProviders: [],
      })
    : SYSTEM_OPS_REAL_DATA;

  const activeOnCall = useMemo(() => {
    const now = Date.now();
    const raw = isLive ? (liveSys.data?.onCallRows ?? []) : buildSyntheticOnCallRows(now);
    return activeDeduplicatedOnCall(raw, now);
  }, [isLive, liveSys.data]);

  return (
    <div className="workspace-scroll">
      <div className="panel-head" style={{ marginBottom: 10 }}>
        <h1 className="hero-title">System Pipeline Health, Operations &amp; Admin</h1>
        <div style={{ display: "flex", gap: 8 }}>
          {isLive ? (
            <button type="button" className="icon-btn" onClick={liveSys.reload}>
              Refresh Live
            </button>
          ) : null}
          <button
            type="button"
            className="icon-btn"
            onClick={() => exportJsonPacket("system-diagnostics-bundle", sysData)}
          >
            <Download size={13} /> Export Diagnostics Bundle
          </button>
        </div>
      </div>

      {isLive && liveSys.status === "loading" && sysData.collectors.length === 0 ? (
        <div className="panel-card" style={{ color: "var(--text-muted)", fontSize: 13 }}>
          Loading live pipeline health, collectors, and on-call schedules from /eshu-api…
        </div>
      ) : null}

      {isLive && liveSys.status === "degraded" ? (
        <div className="cve-box dashed-warn" style={{ color: "#fde68a", fontSize: 12 }}>
          Live system operations unavailable: {liveSys.errorMessage ?? `HTTP ${liveSys.httpStatus}`}
        </div>
      ) : null}

      {isLive && (liveSys.data?.warnings.length ?? 0) > 0 ? (
        <div className="cve-box dashed-warn" style={{ color: "#fde68a", fontSize: 12 }}>
          Partial system telemetry ({liveSys.data?.warnings.join(" · ")})
        </div>
      ) : null}

      {/* Reconciled Single-Source-of-Truth KPI Strip */}
      <div className="kpi-grid-4">
        <div className="kpi-card">
          <div className="kpi-big">{sysData.collectorsTotal}</div>
          <div className="kpi-name">Active Collectors</div>
          <div className="kpi-sub">
            {sysData.collectorsFresh} fresh · {sysData.collectorsCatchingUp} catching up ·{" "}
            {sysData.collectorsStalled} stalled (sum = {sysData.collectorsTotal})
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-big">{sysData.queueOutstanding}</div>
          <div className="kpi-name">Queue Outstanding</div>
          <div className="kpi-sub">
            {sysData.queueInFlight} in-flight · {sysData.queueDeadLetter} dead-letter
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-big" style={{ color: "var(--emerald)" }}>
            {isLive
              ? sysData.graphNodes.toLocaleString()
              : `${(sysData.graphNodes / 1000).toFixed(1)}k`}
          </div>
          <div className="kpi-name">{isLive ? "Catalog Entities" : "Graph Nodes"}</div>
          <div className="kpi-sub">
            {isLive
              ? `${sysData.graphEdges.toLocaleString()} succeeded work items`
              : `${(sysData.graphEdges / 1_000_000).toFixed(2)}M edges · Neo4j healthy · ${SYNTHETIC_FLEET.repositories} repos`}
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-big" style={{ color: "var(--cyan)" }}>
            {isLive ? `${liveSys.latencyMs}ms` : `${sysData.apiSloPct}%`}
          </div>
          <div className="kpi-name">{isLive ? "Live Ops Latency" : "API Latency SLO"}</div>
          <div className="kpi-sub">canonical envelope truth</div>
        </div>
      </div>

      <Tabs defaultValue="pipeline" className="tabs-root">
        <TabsList className="tabs-list" aria-label="System and operations sections">
          <TabsTab value="pipeline" className="tabs-tab">
            Pipeline &amp; Collectors
          </TabsTab>
          <TabsTab value="ops" className="tabs-tab">
            Changes, Observability &amp; On-Call
          </TabsTab>
          <TabsTab value="auth" className="tabs-tab">
            Access &amp; Auth
          </TabsTab>
          <TabsTab value="extensions" className="tabs-tab">
            Extensions &amp; Rule Packs
          </TabsTab>
          <TabsIndicator className="tabs-indicator" />
        </TabsList>

        <TabsPanel value="pipeline" className="tabs-panel">
          <div className="split-60-40">
            <div className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">Collector Fleet &amp; Reducer Domains</h2>
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Collector</th>
                    <th>Promotion</th>
                    <th>Freshness</th>
                    <th>Backlog</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sysData.collectors.map((c, idx) => (
                    <tr key={"id" in c && c.id ? c.id : `${c.name}-${idx}`}>
                      <td style={{ color: "var(--text)", fontWeight: 500 }}>
                        <div>{c.name}</div>
                        {"scope" in c && c.scope ? (
                          <div
                            className="mono"
                            style={{ fontSize: 10.5, color: "var(--text-subtle)", fontWeight: 400 }}
                          >
                            {c.scope}
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <span className="pill">{c.promotion}</span>
                      </td>
                      <td className="mono">{c.freshness}</td>
                      <td className="mono">{c.backlog}</td>
                      <td>
                        <span
                          className={`pill ${
                            c.status === "Healthy"
                              ? "proven"
                              : c.status === "Dead-Letter"
                                ? "rose"
                                : "warn"
                          }`}
                        >
                          {c.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">Live Evidence Bundle &amp; Pools</h2>
              </div>
              <div className="kv-row">
                <span>as_of</span>
                <span>{isLive ? (liveSys.data?.asOf ?? "—") : "2026-12-29T00:42:18Z"}</span>
              </div>
              <div className="kv-row">
                <span>{isLive ? "completeness_state" : "generation_completed_at"}</span>
                <span>
                  {isLive ? (liveSys.data?.completenessState ?? "—") : "2026-12-29T00:42:49Z"}
                </span>
              </div>
              <div className="kv-row">
                <span>{isLive ? "active_work_source" : "Neo4j Read Pool"}</span>
                <span>{isLive ? (liveSys.data?.activeWorkSource ?? "—") : "4 / 12 conns"}</span>
              </div>
              <div className="kv-row">
                <span>{isLive ? "queue.overdue_claims" : "Postgres Read Pool"}</span>
                <span>{isLive ? String(liveSys.data?.overdueClaims ?? "—") : "4 / 12 conns"}</span>
              </div>
            </div>
          </div>
        </TabsPanel>

        <TabsPanel value="ops" className="tabs-panel">
          <div className="split-60-40">
            <div>
              <div className="panel-card">
                <div className="panel-head">
                  <h2 className="panel-title">Changed Since (Last 24h)</h2>
                  <span className="pill">Commit → CI → K8s Rollout</span>
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Env</th>
                      <th>Git Commit</th>
                      <th>CI Pipeline</th>
                      <th>K8s Rollout</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sysData.changedSince.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ color: "var(--text-subtle)" }}>
                          No recent rollouts observed in this operations window.
                        </td>
                      </tr>
                    ) : (
                      sysData.changedSince.map((c) => (
                        <tr key={c.service}>
                          <td className="mono" style={{ color: "var(--text)" }}>
                            {c.service} {c.version}
                          </td>
                          <td>
                            <span className="pill">{c.env}</span>
                          </td>
                          <td className="mono">{c.commit}</td>
                          <td className="mono">{c.build}</td>
                          <td className="mono" style={{ color: "var(--cyan)" }}>
                            {c.rollout}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <div className="panel-card">
                <div className="panel-head">
                  <h2 className="panel-title">Observability Coverage Matrix (Resolved Names)</h2>
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Service</th>
                      <th>Metrics</th>
                      <th>Logs</th>
                      <th>Traces</th>
                      <th>Dashboards</th>
                      <th>Alerts</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sysData.observabilityMatrix.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ color: "var(--text-subtle)" }}>
                          No service observability bindings observed in this operations window.
                        </td>
                      </tr>
                    ) : (
                      sysData.observabilityMatrix.map((o) => (
                        <tr key={o.service}>
                          <td className="mono" style={{ color: "var(--text)" }}>
                            {o.service}
                          </td>
                          <td>
                            <span className="pill proven">Prometheus ✓</span>
                          </td>
                          <td>
                            <span className="pill proven">Loki ✓</span>
                          </td>
                          <td>
                            <span className="pill proven">Tempo ✓</span>
                          </td>
                          <td className="mono">{o.dashboards} linked</td>
                          <td className="mono">{o.alerts} rules</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">Active On-Call Schedules</h2>
                <span className="pill proven">Expired filtered · Deduplicated</span>
              </div>
              {activeOnCall.map((r) => (
                <div key={`${r.schedule}-${r.level}-${r.responder}-${r.untilIso}`} className="card">
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>{r.schedule}</strong>{" "}
                    <span className="pill warn">{r.policy}</span>
                  </div>
                  <div
                    className="mono"
                    style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 5 }}
                  >
                    {r.level} {r.responder} · until {r.untilIso.slice(0, 16).replace("T", " ")} UTC
                  </div>
                </div>
              ))}
            </div>
          </div>
        </TabsPanel>

        <TabsPanel value="auth" className="tabs-panel">
          <div className="panel-card">
            <div className="panel-head">
              <h2 className="panel-title">Auth Providers &amp; Sign-In Policy</h2>
            </div>
            {sysData.authProviders.map((p) => (
              <div key={p.name} className="prov-row">
                <div>
                  <div style={{ color: "var(--text)", fontWeight: 500 }}>{p.name}</div>
                  <div style={{ fontSize: 11.5, color: "var(--text-subtle)" }}>{p.detail}</div>
                </div>
                <span className={`pill ${p.tone}`}>{p.state}</span>
              </div>
            ))}
          </div>
        </TabsPanel>

        <TabsPanel value="extensions" className="tabs-panel">
          <RulePacksPanel dataMode={dataMode} />
        </TabsPanel>
      </Tabs>
    </div>
  );
}
