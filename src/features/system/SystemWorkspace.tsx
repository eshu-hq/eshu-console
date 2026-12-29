import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Download } from "lucide-react";
import type React from "react";
import { useMemo } from "react";

import {
  buildSyntheticOnCallRows,
  SYNTHETIC_FLEET,
  SYSTEM_OPS_REAL_DATA,
} from "../../data/realShapeFixtures";
import { activeDeduplicatedOnCall, exportJsonPacket } from "../../utils/exportDossier";

export function SystemWorkspace(): React.JSX.Element {
  const activeOnCall = useMemo(() => {
    const now = Date.now();
    return activeDeduplicatedOnCall(buildSyntheticOnCallRows(now), now);
  }, []);

  return (
    <div className="workspace-scroll">
      <div className="panel-head" style={{ marginBottom: 10 }}>
        <h1 className="hero-title">System Pipeline Health, Operations &amp; Admin</h1>
        <button
          type="button"
          className="icon-btn"
          onClick={() => exportJsonPacket("system-diagnostics-bundle", SYSTEM_OPS_REAL_DATA)}
        >
          <Download size={13} /> Export Diagnostics Bundle
        </button>
      </div>

      {/* Reconciled Single-Source-of-Truth KPI Strip */}
      <div className="kpi-grid-4">
        <div className="kpi-card">
          <div className="kpi-big">{SYSTEM_OPS_REAL_DATA.collectorsTotal}</div>
          <div className="kpi-name">Active Collectors</div>
          <div className="kpi-sub">
            {SYSTEM_OPS_REAL_DATA.collectorsFresh} fresh ·{" "}
            {SYSTEM_OPS_REAL_DATA.collectorsCatchingUp} catching up ·{" "}
            {SYSTEM_OPS_REAL_DATA.collectorsStalled} stalled (sum ={" "}
            {SYSTEM_OPS_REAL_DATA.collectorsTotal})
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-big">{SYSTEM_OPS_REAL_DATA.queueOutstanding}</div>
          <div className="kpi-name">Queue Outstanding</div>
          <div className="kpi-sub">
            {SYSTEM_OPS_REAL_DATA.queueInFlight} in-flight · 0 stalled ·{" "}
            {SYSTEM_OPS_REAL_DATA.queueDeadLetter} dead-letter
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-big" style={{ color: "var(--emerald)" }}>
            {(SYSTEM_OPS_REAL_DATA.graphNodes / 1000).toFixed(1)}k
          </div>
          <div className="kpi-name">Graph Nodes</div>
          <div className="kpi-sub">
            {(SYSTEM_OPS_REAL_DATA.graphEdges / 1_000_000).toFixed(2)}M edges · Neo4j healthy ·{" "}
            {SYNTHETIC_FLEET.repositories} repos
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-big" style={{ color: "var(--cyan)" }}>
            {SYSTEM_OPS_REAL_DATA.apiSloPct}%
          </div>
          <div className="kpi-name">API Latency SLO</div>
          <div className="kpi-sub">p95 210ms · canonical envelope truth</div>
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
                  {SYSTEM_OPS_REAL_DATA.collectors.map((c) => (
                    <tr key={c.name}>
                      <td style={{ color: "var(--text)", fontWeight: 500 }}>{c.name}</td>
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
                <span>indexed_at</span>
                <span>2026-12-29T00:42:18Z</span>
              </div>
              <div className="kv-row">
                <span>generation_completed_at</span>
                <span>2026-12-29T00:42:49Z</span>
              </div>
              <div className="kv-row">
                <span>Neo4j Read Pool</span>
                <span>4 / 12 conns</span>
              </div>
              <div className="kv-row">
                <span>Postgres Read Pool</span>
                <span>4 / 12 conns</span>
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
                    {SYSTEM_OPS_REAL_DATA.changedSince.map((c) => (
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
                    ))}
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
                    {SYSTEM_OPS_REAL_DATA.observabilityMatrix.map((o) => (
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
                    ))}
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
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>{r.schedule}</strong>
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
            {SYSTEM_OPS_REAL_DATA.authProviders.map((p) => (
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
      </Tabs>
    </div>
  );
}
