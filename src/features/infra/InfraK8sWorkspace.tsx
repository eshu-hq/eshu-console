import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { AlertTriangle, CheckCircle2, Download } from "lucide-react";
import type React from "react";
import { useMemo, useState } from "react";

import { fetchLiveInfraWorkbench } from "../../api/liveWorkspaces";
import { INFRA_K8S_REAL_DATA } from "../../data/realShapeFixtures";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { exportJsonPacket, filterRogueForTargetCloud } from "../../utils/exportDossier";

interface Props {
  readonly dataMode?: "live" | "fixtures";
  readonly onOpenGlobe: () => void;
  readonly onOpenSecurity: () => void;
  readonly onOpenServiceStory: (serviceId: string) => void;
}

export function InfraK8sWorkspace({
  dataMode = "fixtures",
  onOpenGlobe,
  onOpenSecurity,
  onOpenServiceStory,
}: Props): React.JSX.Element {
  const isLive = dataMode === "live";
  const [selectedCluster, setSelectedCluster] = useState("all");
  const [selectedKind, setSelectedKind] = useState("all");
  const [selectedWorkloadId, setSelectedWorkloadId] = useState(
    isLive ? "" : INFRA_K8S_REAL_DATA.workloads[4].id,
  );
  const [targetCloud, setTargetCloud] = useState<"gcp" | "aws" | "all">("gcp");

  const liveInfra = useAsyncResource(isLive, "infra-live", fetchLiveInfraWorkbench);
  const infraData = isLive
    ? (liveInfra.data?.model ?? {
        totalK8sObjects: 0,
        totalKinds: 0,
        totalNodes: 0,
        totalImages: 0,
        exactDigestImages: 0,
        ociSourceLabeledImages: 0,
        argocdAppSets: 0,
        argocdApps: 0,
        gitopsSynced: 0,
        sbomCoveragePct: 0,
        clusters: [{ id: "all", label: "All Clusters", count: 0 }],
        kinds: [],
        workloads: [],
        cloudResources: [],
        driftDiff: [],
      })
    : INFRA_K8S_REAL_DATA;

  const filteredWorkloads = useMemo(
    () =>
      infraData.workloads.filter((w) => {
        if (selectedCluster !== "all" && w.cluster !== selectedCluster) return false;
        if (selectedKind !== "all" && w.kind !== selectedKind) return false;
        return true;
      }),
    [infraData.workloads, selectedCluster, selectedKind],
  );

  const selectedWorkload = useMemo(
    () =>
      filteredWorkloads.find((w) => w.id === selectedWorkloadId) ??
      filteredWorkloads[0] ??
      infraData.workloads[0] ??
      null,
    [filteredWorkloads, infraData.workloads, selectedWorkloadId],
  );

  const rogueForTarget = useMemo(
    () => filterRogueForTargetCloud(infraData.cloudResources, targetCloud),
    [infraData.cloudResources, targetCloud],
  );

  return (
    <div className="workspace-scroll">
      <div className="panel-head" style={{ marginBottom: 10 }}>
        <h1 className="hero-title">Containers, Kubernetes Live &amp; Cloud Infrastructure</h1>
        <div style={{ display: "flex", gap: 8 }}>
          {isLive ? (
            <button type="button" className="icon-btn" onClick={liveInfra.reload}>
              Refresh Live
            </button>
          ) : null}
          <button
            type="button"
            className="icon-btn"
            onClick={() => exportJsonPacket("infra-k8s-snapshot", infraData)}
          >
            <Download size={13} /> Export Infra JSON
          </button>
        </div>
      </div>

      {isLive && liveInfra.status === "loading" && infraData.workloads.length === 0 ? (
        <div className="panel-card" style={{ color: "var(--text-muted)", fontSize: 13 }}>
          Loading live Kubernetes, OCI images, and cloud posture from /eshu-api…
        </div>
      ) : null}

      {isLive && liveInfra.status === "degraded" ? (
        <div className="cve-box dashed-warn" style={{ color: "#fde68a", fontSize: 12 }}>
          Live infrastructure endpoints unavailable:{" "}
          {liveInfra.errorMessage ?? `HTTP ${liveInfra.httpStatus}`}
        </div>
      ) : null}

      {isLive && (liveInfra.data?.warnings.length ?? 0) > 0 ? (
        <div className="cve-box dashed-warn" style={{ color: "#fde68a", fontSize: 12 }}>
          Partial infrastructure telemetry ({liveInfra.data?.warnings.join(" · ")})
        </div>
      ) : null}

      <Tabs defaultValue="k8s" className="tabs-root">
        <TabsList className="tabs-list" aria-label="Infrastructure sections">
          <TabsTab value="k8s" className="tabs-tab">
            Kubernetes Live ({infraData.totalK8sObjects.toLocaleString()})
          </TabsTab>
          <TabsTab value="cloud" className="tabs-tab">
            Cloud Fleet &amp; Drift ({infraData.cloudResources.length})
          </TabsTab>
          <TabsTab value="replatform" className="tabs-tab">
            Replatforming
          </TabsTab>
          <TabsIndicator className="tabs-indicator" />
        </TabsList>

        <TabsPanel value="k8s" className="tabs-panel">
          {/* Real Cluster & Kind Filter Chips */}
          <div className="filter-bar">
            {infraData.clusters.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`chip-btn ${selectedCluster === c.id ? "active" : ""}`}
                onClick={() => setSelectedCluster(c.id)}
              >
                {c.label} ({c.count.toLocaleString()})
              </button>
            ))}
          </div>

          <div className="filter-bar">
            <button
              type="button"
              className={`chip-btn ${selectedKind === "all" ? "active" : ""}`}
              onClick={() => setSelectedKind("all")}
            >
              All Kinds ({infraData.totalKinds})
            </button>
            {infraData.kinds.map((k) => (
              <button
                key={k.kind}
                type="button"
                className={`chip-btn ${selectedKind === k.kind ? "active" : ""}`}
                onClick={() => setSelectedKind(k.kind)}
              >
                {k.kind} ({k.count.toLocaleString()})
              </button>
            ))}
          </div>

          <div className="kpi-grid-4">
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--emerald)" }}>
                {infraData.totalK8sObjects.toLocaleString()}
              </div>
              <div className="kpi-name">Live K8s Objects</div>
              <div className="kpi-sub">
                {Math.max(0, infraData.clusters.length - 1)} clusters · {infraData.totalKinds} kinds
                · {infraData.totalNodes} nodes
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--cyan)" }}>
                {infraData.totalImages.toLocaleString()}
              </div>
              <div className="kpi-name">Container Identities</div>
              <div className="kpi-sub">
                {infraData.exactDigestImages.toLocaleString()} exact digest
                {infraData.totalImages > 0
                  ? ` (${((infraData.exactDigestImages / infraData.totalImages) * 100).toFixed(1)}%)`
                  : ""}{" "}
                · {infraData.ociSourceLabeledImages} OCI source-labeled
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--violet)" }}>
                {infraData.argocdAppSets}
              </div>
              <div className="kpi-name">ArgoCD ApplicationSets</div>
              <div className="kpi-sub">
                {infraData.argocdApps} Applications · {infraData.gitopsSynced.toLocaleString()}{" "}
                GitOps synced
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--amber)" }}>
                {isLive && liveInfra.data
                  ? `${liveInfra.data.replatformingSummary.iacCoveragePct.toFixed(1)}%`
                  : `${infraData.sbomCoveragePct}%`}
              </div>
              <div className="kpi-name">{isLive ? "IaC Coverage" : "Verified SBOM Coverage"}</div>
              <div className="kpi-sub">
                {isLive && liveInfra.data
                  ? `${liveInfra.data.replatformingSummary.managedByIac.toLocaleString()} managed · ${liveInfra.data.replatformingSummary.rogueActionable.toLocaleString()} rogue`
                  : `${infraData.totalImages.toLocaleString()} digests`}
              </div>
            </div>
          </div>

          <div className="split-60-40">
            <div className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">Live Kubernetes Deployments &amp; Container Linkage</h2>
                <span className="pill">{filteredWorkloads.length} shown</span>
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Kind &amp; Namespace</th>
                    <th>Cluster</th>
                    <th>Status</th>
                    <th>Linkage / Digest</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredWorkloads.map((w) => (
                    <tr
                      key={w.id}
                      tabIndex={0}
                      className={w.id === selectedWorkload?.id ? "selected" : undefined}
                      onClick={() => setSelectedWorkloadId(w.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedWorkloadId(w.id);
                        }
                      }}
                    >
                      <td className="mono" style={{ color: "var(--text)", fontWeight: 500 }}>
                        {w.name}
                      </td>
                      <td className="mono">
                        {w.kind} · {w.namespace}
                      </td>
                      <td className="mono">{w.cluster}</td>
                      <td>
                        <span className={`pill ${w.tone === "cyan" ? "cyan" : "proven"}`}>
                          {w.status}
                        </span>
                      </td>
                      <td className="mono">{w.linkage}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 4-Hop Provenance Inspector */}
            <div className="panel-card">
              {!selectedWorkload ? (
                <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
                  No workloads match the selected cluster/kind filters.
                </div>
              ) : (
                <>
                  <div className="panel-head">
                    <div>
                      <h2 className="panel-title">{selectedWorkload.name}</h2>
                      <div
                        className="mono"
                        style={{ fontSize: 11, color: "var(--text-subtle)", marginTop: 2 }}
                      >
                        {selectedWorkload.digest} · {selectedWorkload.cluster}
                      </div>
                    </div>
                  </div>

                  <div className="card">
                    <div className="prov-row">
                      <span>1 · Git Commit ({selectedWorkload.gitCommit})</span>
                      {selectedWorkload.gitCommit !== "—" ? (
                        <span className="pill proven">
                          <CheckCircle2 size={11} /> Proven
                        </span>
                      ) : (
                        <span className="pill warn">Not observed</span>
                      )}
                    </div>
                    <div className="prov-row">
                      <span>2 · OCI Digest ({selectedWorkload.digest})</span>
                      {selectedWorkload.digest !== "—" ? (
                        <span className="pill proven">
                          <CheckCircle2 size={11} /> Exact
                        </span>
                      ) : (
                        <span className="pill warn">Not observed</span>
                      )}
                    </div>
                    <div className="prov-row">
                      <span>3 · ArgoCD / GitOps ({selectedWorkload.cluster})</span>
                      {selectedWorkload.kind === "ApplicationSet" || !isLive ? (
                        <span className="pill proven">
                          <CheckCircle2 size={11} /> Synced
                        </span>
                      ) : (
                        <span className="pill">Observed</span>
                      )}
                    </div>
                    <div className="prov-row">
                      <span>4 · Live K8s Workload</span>
                      <span className="pill proven">{selectedWorkload.status}</span>
                    </div>
                  </div>

                  <div className="cve-box dashed-warn">
                    <span style={{ color: "#fde68a", fontSize: 12 }}>
                      <AlertTriangle
                        size={12}
                        style={{ verticalAlign: "middle", marginRight: 5 }}
                      />
                      SBOM Attestation: Not Observed for this digest
                    </span>
                  </div>

                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ flex: 1, justifyContent: "center" }}
                      onClick={onOpenGlobe}
                    >
                      Inspect on 3D Globe →
                    </button>
                    <button
                      type="button"
                      className="cta-btn"
                      style={{ flex: 1, marginTop: 0 }}
                      onClick={onOpenSecurity}
                    >
                      Trace Image CVEs →
                    </button>
                  </div>
                  {selectedWorkload.serviceId ? (
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: "100%", justifyContent: "center", marginTop: 8 }}
                      onClick={() => {
                        if (selectedWorkload.serviceId) {
                          onOpenServiceStory(selectedWorkload.serviceId);
                        }
                      }}
                    >
                      Open Linked Service Story →
                    </button>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </TabsPanel>

        <TabsPanel value="cloud" className="tabs-panel">
          <div className="split-60-40">
            <div className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">
                  Multi-Cloud Inventory (Normalized Regions &amp; Account Aliases)
                </h2>
              </div>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Resource</th>
                    <th>Provider / Type</th>
                    <th>Account</th>
                    <th>Region</th>
                    <th>Managing IaC Repo</th>
                    <th>Drift</th>
                  </tr>
                </thead>
                <tbody>
                  {infraData.cloudResources.map((r) => (
                    <tr key={r.name}>
                      <td className="mono" style={{ color: "var(--text)" }}>
                        {r.name}
                      </td>
                      <td>{r.type}</td>
                      <td className="mono">{r.account}</td>
                      <td className="mono">{r.region}</td>
                      <td className="mono">{r.iacRepo}</td>
                      <td>
                        <span className={`pill ${r.drift === "Synced" ? "proven" : "warn"}`}>
                          {r.drift}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="panel-card">
              <div className="panel-head">
                <h2 className="panel-title">Cloud Drift &amp; IaC Diff</h2>
                <span className="pill warn">
                  {infraData.driftDiff.length > 0 ? "Drifted" : "Summary"}
                </span>
              </div>
              <div className="diff-box">
                {infraData.driftDiff.length === 0 ? (
                  <div style={{ color: "var(--text-muted)", fontSize: 12 }}>
                    No runtime drift diff lines reported for the current live summary scope.
                  </div>
                ) : (
                  infraData.driftDiff.map((line, i) => (
                    <div key={i} className={line.sign === "-" ? "diff-del" : "diff-add"}>
                      {line.sign} {line.text}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </TabsPanel>

        <TabsPanel value="replatform" className="tabs-panel">
          <div className="filter-bar">
            <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
              target_cloud:
            </span>
            {(["gcp", "aws", "all"] as const).map((cloud) => (
              <button
                key={cloud}
                type="button"
                className={`chip-btn ${targetCloud === cloud ? "active" : ""}`}
                onClick={() => setTargetCloud(cloud)}
              >
                {cloud.toUpperCase()}
              </button>
            ))}
            <span className="pill proven">
              Resources already in {targetCloud.toUpperCase()} excluded from rogue list
            </span>
          </div>

          <div className="panel-card">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Resource</th>
                  <th>Current Provider</th>
                  <th>Region</th>
                  <th>IaC Repo</th>
                </tr>
              </thead>
              <tbody>
                {rogueForTarget.map((r) => (
                  <tr key={r.name}>
                    <td className="mono" style={{ color: "var(--text)" }}>
                      {r.name}
                    </td>
                    <td className="mono">{r.provider.toUpperCase()}</td>
                    <td className="mono">{r.region}</td>
                    <td className="mono">{r.iacRepo}</td>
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
