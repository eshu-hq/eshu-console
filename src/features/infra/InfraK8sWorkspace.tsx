import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { AlertTriangle, CheckCircle2, Download } from "lucide-react";
import type React from "react";
import { useMemo, useState } from "react";

import { INFRA_K8S_REAL_DATA } from "../../data/realShapeFixtures";
import { exportJsonPacket, filterRogueForTargetCloud } from "../../utils/exportDossier";

interface Props {
  readonly onOpenGlobe: () => void;
  readonly onOpenSecurity: () => void;
  readonly onOpenServiceStory: (serviceId: string) => void;
}

export function InfraK8sWorkspace({
  onOpenGlobe,
  onOpenSecurity,
  onOpenServiceStory,
}: Props): React.JSX.Element {
  const [selectedCluster, setSelectedCluster] = useState("all");
  const [selectedKind, setSelectedKind] = useState("all");
  const [selectedWorkloadId, setSelectedWorkloadId] = useState(INFRA_K8S_REAL_DATA.workloads[4].id);
  const [targetCloud, setTargetCloud] = useState<"gcp" | "aws" | "all">("gcp");

  const filteredWorkloads = useMemo(
    () =>
      INFRA_K8S_REAL_DATA.workloads.filter((w) => {
        if (selectedCluster !== "all" && w.cluster !== selectedCluster) return false;
        if (selectedKind !== "all" && w.kind !== selectedKind) return false;
        return true;
      }),
    [selectedCluster, selectedKind],
  );

  const selectedWorkload = useMemo(
    () =>
      filteredWorkloads.find((w) => w.id === selectedWorkloadId) ??
      filteredWorkloads[0] ??
      INFRA_K8S_REAL_DATA.workloads[0],
    [filteredWorkloads, selectedWorkloadId],
  );

  const rogueForTarget = useMemo(
    () => filterRogueForTargetCloud(INFRA_K8S_REAL_DATA.cloudResources, targetCloud),
    [targetCloud],
  );

  return (
    <div className="workspace-scroll">
      <div className="panel-head" style={{ marginBottom: 10 }}>
        <h1 className="hero-title">Containers, Kubernetes Live &amp; Cloud Infrastructure</h1>
        <button
          type="button"
          className="icon-btn"
          onClick={() => exportJsonPacket("infra-k8s-snapshot", INFRA_K8S_REAL_DATA)}
        >
          <Download size={13} /> Export Infra JSON
        </button>
      </div>

      <Tabs defaultValue="k8s" className="tabs-root">
        <TabsList className="tabs-list" aria-label="Infrastructure sections">
          <TabsTab value="k8s" className="tabs-tab">
            Kubernetes Live ({INFRA_K8S_REAL_DATA.totalK8sObjects.toLocaleString()})
          </TabsTab>
          <TabsTab value="cloud" className="tabs-tab">
            Cloud Fleet &amp; Drift (13.0k)
          </TabsTab>
          <TabsTab value="replatform" className="tabs-tab">
            Replatforming
          </TabsTab>
          <TabsIndicator className="tabs-indicator" />
        </TabsList>

        <TabsPanel value="k8s" className="tabs-panel">
          {/* Real Cluster & Kind Filter Chips */}
          <div className="filter-bar">
            {INFRA_K8S_REAL_DATA.clusters.map((c) => (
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
              All Kinds ({INFRA_K8S_REAL_DATA.totalKinds})
            </button>
            {INFRA_K8S_REAL_DATA.kinds.map((k) => (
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
                {INFRA_K8S_REAL_DATA.totalK8sObjects.toLocaleString()}
              </div>
              <div className="kpi-name">Live K8s Objects</div>
              <div className="kpi-sub">
                3 clusters · {INFRA_K8S_REAL_DATA.totalKinds} kinds ·{" "}
                {INFRA_K8S_REAL_DATA.totalNodes} nodes
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--cyan)" }}>
                {INFRA_K8S_REAL_DATA.totalImages.toLocaleString()}
              </div>
              <div className="kpi-name">Container Identities</div>
              <div className="kpi-sub">
                {INFRA_K8S_REAL_DATA.exactDigestImages.toLocaleString()} exact digest (
                {(
                  (INFRA_K8S_REAL_DATA.exactDigestImages / INFRA_K8S_REAL_DATA.totalImages) *
                  100
                ).toFixed(1)}
                %) · {INFRA_K8S_REAL_DATA.ociSourceLabeledImages} OCI source-labeled
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--violet)" }}>
                {INFRA_K8S_REAL_DATA.argocdAppSets}
              </div>
              <div className="kpi-name">ArgoCD ApplicationSets</div>
              <div className="kpi-sub">
                {INFRA_K8S_REAL_DATA.argocdApps} Applications ·{" "}
                {INFRA_K8S_REAL_DATA.gitopsSynced.toLocaleString()} GitOps synced
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-big" style={{ color: "var(--amber)" }}>
                {INFRA_K8S_REAL_DATA.sbomCoveragePct}%
              </div>
              <div className="kpi-name">Verified SBOM Coverage</div>
              <div className="kpi-sub">
                35 attachments · {INFRA_K8S_REAL_DATA.totalImages.toLocaleString()} digests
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
                      className={w.id === selectedWorkload.id ? "selected" : undefined}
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
                  <span className="pill proven">
                    <CheckCircle2 size={11} /> Proven
                  </span>
                </div>
                <div className="prov-row">
                  <span>2 · OCI Digest ({selectedWorkload.digest})</span>
                  <span className="pill proven">
                    <CheckCircle2 size={11} /> Exact
                  </span>
                </div>
                <div className="prov-row">
                  <span>3 · ArgoCD / GitOps ({selectedWorkload.cluster})</span>
                  <span className="pill proven">
                    <CheckCircle2 size={11} /> Synced
                  </span>
                </div>
                <div className="prov-row">
                  <span>4 · Live K8s Workload</span>
                  <span className="pill proven">{selectedWorkload.status}</span>
                </div>
              </div>

              <div className="cve-box dashed-warn">
                <span style={{ color: "#fde68a", fontSize: 12 }}>
                  <AlertTriangle size={12} style={{ verticalAlign: "middle", marginRight: 5 }} />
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
                  onClick={() => onOpenServiceStory(selectedWorkload.serviceId)}
                >
                  Open Linked Service Story →
                </button>
              ) : null}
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
                  {INFRA_K8S_REAL_DATA.cloudResources.map((r) => (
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
                <h2 className="panel-title">Cloud Drift Diff (eks-prod-us-east)</h2>
                <span className="pill warn">Drifted</span>
              </div>
              <div className="diff-box">
                {INFRA_K8S_REAL_DATA.driftDiff.map((line, i) => (
                  <div key={i} className={line.sign === "-" ? "diff-del" : "diff-add"}>
                    {line.sign} {line.text}
                  </div>
                ))}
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
