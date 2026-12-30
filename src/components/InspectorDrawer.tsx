import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { ArrowRight, CheckCircle2, AlertTriangle, ExternalLink } from "lucide-react";
import type React from "react";

import type { LiveAtlasFleetSecurity } from "../api/liveWorkspaces";
import {
  CORRELATION_BRIDGES,
  FLEET_TRUTH,
  LAYER_COLORS,
  type GraphEdge,
  type GraphNode,
} from "../data/mockGraph";

interface Props {
  readonly dataMode?: "live" | "fixtures";
  readonly liveFleetSecurity?: LiveAtlasFleetSecurity | null;
  readonly node: GraphNode;
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly viewMode: "globe" | "graph" | "table";
  readonly onFocusGraph: (node: GraphNode) => void;
  readonly onSelectNode: (node: GraphNode) => void;
}

export function InspectorDrawer({
  dataMode = "fixtures",
  liveFleetSecurity = null,
  node,
  nodes,
  edges,
  viewMode,
  onFocusGraph,
  onSelectNode,
}: Props): React.JSX.Element {
  const isLive = dataMode === "live";
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const relatedEdges = edges.filter((e) => e.source === node.id || e.target === node.id);

  return (
    <aside className="inspector" aria-label="Node truth inspector">
      <div className="inspector-head">
        <div className="inspector-title-row">
          <div className="inspector-title">
            <span
              className="layer-dot"
              style={{ background: LAYER_COLORS[node.layer], width: 9, height: 9 }}
            />
            <span>{node.name}</span>
          </div>
          {node.tier ? (
            <span className="pill">{node.tier}</span>
          ) : (
            <span className="pill">{node.layer}</span>
          )}
        </div>
        <div className="inspector-sub">
          <span>{node.kind}</span>
          <span>·</span>
          <span className="mono">{node.region}</span>
          <span>·</span>
          <span className={`pill ${node.truthLevel === "exact" ? "proven" : "not-observed"}`}>
            truth: {node.truthLevel}
          </span>
        </div>
      </div>

      <Tabs defaultValue="story" className="tabs-root">
        <TabsList className="tabs-list" aria-label="Inspector sections">
          <TabsTab value="story" className="tabs-tab">
            Story
          </TabsTab>
          <TabsTab value="blast" className="tabs-tab">
            Blast Radius ({relatedEdges.length})
          </TabsTab>
          <TabsTab value="security" className="tabs-tab">
            Security
          </TabsTab>
          <TabsTab value="evidence" className="tabs-tab">
            Evidence
          </TabsTab>
          <TabsIndicator className="tabs-indicator" />
        </TabsList>

        <TabsPanel value="story" className="tabs-panel">
          <p
            style={{
              margin: "0 0 12px",
              fontSize: 12.5,
              lineHeight: 1.5,
              color: "var(--text-muted)",
            }}
          >
            {node.summary}
          </p>

          <h2 className="section-label">Provenance Chain</h2>
          <div className="card">
            {node.provenance.map((hop) => (
              <div key={hop.label} className="prov-row">
                <div>
                  <div style={{ fontWeight: 500 }}>{hop.label}</div>
                  <div
                    className="mono"
                    style={{ fontSize: 10.5, color: "var(--text-subtle)", marginTop: 2 }}
                  >
                    {hop.detail}
                  </div>
                </div>
                <span className={`pill ${hop.status === "proven" ? "proven" : "not-observed"}`}>
                  {hop.status === "proven" ? (
                    <CheckCircle2 size={11} />
                  ) : (
                    <AlertTriangle size={11} />
                  )}
                  {hop.status === "proven" ? "Proven" : "Not observed"}
                </span>
              </div>
            ))}
          </div>

          <h2 className="section-label">Canonical Summary</h2>
          <div className="card">
            <div className="kv-row">
              <span>Owner</span>
              <span>{node.owner}</span>
            </div>
            <div className="kv-row">
              <span>Domain</span>
              <span>{node.domain}</span>
            </div>
            {Object.entries(node.metadata).map(([k, v]) => (
              <div key={k} className="kv-row">
                <span>{k}</span>
                <span>{v}</span>
              </div>
            ))}
          </div>

          {viewMode !== "graph" ? (
            <button type="button" className="cta-btn" onClick={() => onFocusGraph(node)}>
              Focus Service Graph <ArrowRight size={14} />
            </button>
          ) : null}
        </TabsPanel>

        <TabsPanel value="blast" className="tabs-panel">
          <h2 className="section-label">Connected Graph Edges ({relatedEdges.length})</h2>
          <div className="card">
            {relatedEdges.map((edge) => {
              const outbound = edge.source === node.id;
              const peer = nodeMap.get(outbound ? edge.target : edge.source);
              if (!peer) return null;
              return (
                <div key={edge.id} className="prov-row">
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span
                        className="layer-dot"
                        style={{ background: LAYER_COLORS[peer.layer] }}
                      />
                      <button
                        type="button"
                        onClick={() => onSelectNode(peer)}
                        style={{
                          border: 0,
                          background: "transparent",
                          color: "var(--text)",
                          cursor: "pointer",
                          padding: 0,
                          fontSize: 12.5,
                          fontWeight: 500,
                        }}
                      >
                        {peer.name}
                      </button>
                    </div>
                    <div
                      className="mono"
                      style={{ fontSize: 10.5, color: "var(--text-subtle)", marginTop: 2 }}
                    >
                      {outbound ? `→ ${edge.verb}` : `← ${edge.verb}`} · {edge.confidence}
                    </div>
                  </div>
                  <span className="pill">{peer.kind}</span>
                </div>
              );
            })}
          </div>
        </TabsPanel>

        <TabsPanel value="security" className="tabs-panel">
          <h2 className="section-label">Honest Vulnerability Posture</h2>
          <div className="card">
            <div className="kv-row">
              <span>Proven Service CVEs (this node)</span>
              <span style={{ color: node.provenCves > 0 ? "var(--rose)" : "var(--emerald)" }}>
                {node.provenCves}
              </span>
            </div>
            <div className="kv-row">
              <span>Unlinked / Raw Findings</span>
              <span>{node.rawFindings.toLocaleString()}</span>
            </div>
            <div className="kv-row">
              <span>{isLive ? "Fleet Affected vs Total Code" : "Fleet Proven vs Raw"}</span>
              <span>
                {isLive
                  ? liveFleetSecurity
                    ? `${liveFleetSecurity.affectedCodeCves.toLocaleString()} affected / ${liveFleetSecurity.codeTotalFindings.toLocaleString()} total`
                    : "Loading live posture…"
                  : `${FLEET_TRUTH.provenServiceCves} proven / ${FLEET_TRUTH.rawPackageFindings.toLocaleString()} raw`}
              </span>
            </div>
            <p
              style={{
                margin: "8px 0 0",
                fontSize: 11.5,
                color: "var(--text-subtle)",
                lineHeight: 1.45,
              }}
            >
              Unlike the legacy console, ruled-out findings (
              {isLive
                ? liveFleetSecurity
                  ? liveFleetSecurity.codeRuledOut.toLocaleString()
                  : "—"
                : FLEET_TRUTH.ruledOutFindings.toLocaleString()}
              ) are never summed into "urgent vulnerabilities affecting software we run."
            </p>
          </div>

          <h2 className="section-label">Correlation Bridges</h2>
          <div className="card">
            {isLive ? (
              liveFleetSecurity && liveFleetSecurity.correlationCoverage.length > 0 ? (
                liveFleetSecurity.correlationCoverage.map((b) => {
                  const pct = b.pct ?? 0;
                  return (
                    <div key={b.label} style={{ marginBottom: 10 }}>
                      <div
                        style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}
                      >
                        <span style={{ color: "var(--text-muted)" }}>{b.label}</span>
                        <span
                          className="mono"
                          style={{ color: b.pct === null ? "var(--amber)" : "var(--text)" }}
                        >
                          {b.pct !== null ? `${b.pct}% (${b.detail})` : b.detail}
                        </span>
                      </div>
                      <div className="bridge-bar-bg">
                        <div
                          className="bridge-bar-fill"
                          style={{
                            width: `${Math.max(pct, pct > 0 ? 4 : 0)}%`,
                            background:
                              b.tone === "emerald"
                                ? "var(--emerald)"
                                : b.tone === "amber"
                                  ? "var(--amber)"
                                  : "var(--rose)",
                          }}
                        />
                      </div>
                    </div>
                  );
                })
              ) : (
                <div style={{ fontSize: 11.5, color: "var(--text-subtle)" }}>
                  Live correlation bridge coverage loading from /api/v0/security/posture…
                </div>
              )
            ) : (
              CORRELATION_BRIDGES.map((b) => {
                const pct = b.total > 0 ? Math.round((b.matched / b.total) * 100) : 0;
                return (
                  <div key={b.id} style={{ marginBottom: 10 }}>
                    <div
                      style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}
                    >
                      <span style={{ color: "var(--text-muted)" }}>{b.label}</span>
                      <span
                        className="mono"
                        style={{ color: pct === 0 ? "var(--amber)" : "var(--text)" }}
                      >
                        {pct}% ({b.matched}/{b.total})
                      </span>
                    </div>
                    <div className="bridge-bar-bg">
                      <div
                        className="bridge-bar-fill"
                        style={{
                          width: `${Math.max(pct, pct > 0 ? 4 : 0)}%`,
                          background:
                            pct >= 70 ? "var(--emerald)" : pct > 0 ? "var(--amber)" : "var(--rose)",
                        }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </TabsPanel>

        <TabsPanel value="evidence" className="tabs-panel">
          <h2 className="section-label">Truth Envelope</h2>
          <div className="card">
            <div className="kv-row">
              <span>truth.level</span>
              <span>{node.truthLevel}</span>
            </div>
            <div className="kv-row">
              <span>{isLive ? "data.source" : "truth.freshness"}</span>
              <span>{isLive ? "Live /eshu-api" : `${FLEET_TRUTH.freshnessSeconds}s ago`}</span>
            </div>
            <div className="kv-row">
              <span>query.latency_ms</span>
              <span>{node.latencyMs}ms</span>
            </div>
            <div className="kv-row">
              <span>canonical.owner</span>
              <span>eshu-api native</span>
            </div>
          </div>

          {!isLive ? (
            <>
              <h2 className="section-label">Tracked Backend Fixes (Filed Today)</h2>
              <div className="card">
                {FLEET_TRUTH.trackedIssues.map((iss) => (
                  <div key={`${iss.repo}${iss.id}`} className="prov-row">
                    <div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--cyan)" }}>
                        {iss.repo}
                        {iss.id}
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                        {iss.title}
                      </div>
                    </div>
                    <ExternalLink size={12} color="#71717a" />
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </TabsPanel>
      </Tabs>

      <div className="inspector-foot">
        <span>{isLive ? "Live /eshu-api" : `Freshness: ${FLEET_TRUTH.freshnessSeconds}s ago`}</span>
        <span>
          {node.latencyMs}ms · {relatedEdges.length} edges
        </span>
      </div>
    </aside>
  );
}
