import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Toggle } from "@ui-sdk/react/toggle";
import { ArrowRight, Download } from "lucide-react";
import { useMemo, useState } from "react";
import type React from "react";

import { REPOSITORIES_REAL_DATA } from "../../data/realShapeFixtures";
import { exportJsonPacket } from "../../utils/exportDossier";

interface Props {
  readonly onOpenServiceStory: (serviceId: string) => void;
  readonly onOpenBlastGraph: () => void;
}

export function RepositoriesWorkspace({
  onOpenServiceStory,
  onOpenBlastGraph,
}: Props): React.JSX.Element {
  const [hideNonCode, setHideNonCode] = useState(true);
  const [onlyWorkloads, setOnlyWorkloads] = useState(false);
  const [onlyCodeql, setOnlyCodeql] = useState(false);
  const [onlyOpenApi, setOnlyOpenApi] = useState(false);
  const [selectedRepoId, setSelectedRepoId] = useState(REPOSITORIES_REAL_DATA.items[0].id);

  const visibleLanguages = useMemo(
    () =>
      hideNonCode
        ? REPOSITORIES_REAL_DATA.languages.filter((l) => !l.isNonCode)
        : REPOSITORIES_REAL_DATA.languages,
    [hideNonCode],
  );

  const totalLangFiles = useMemo(
    () =>
      Math.max(
        1,
        visibleLanguages.reduce((acc, l) => acc + l.files, 0),
      ),
    [visibleLanguages],
  );

  const filteredRepos = useMemo(
    () =>
      REPOSITORIES_REAL_DATA.items.filter((r) => {
        if (onlyWorkloads && r.workloads === 0) return false;
        if (onlyCodeql && r.codeql === 0) return false;
        if (onlyOpenApi && !r.hasOpenApi) return false;
        return true;
      }),
    [onlyWorkloads, onlyCodeql, onlyOpenApi],
  );

  const selectedRepo = useMemo(
    () =>
      filteredRepos.find((r) => r.id === selectedRepoId) ??
      filteredRepos[0] ??
      REPOSITORIES_REAL_DATA.items[0],
    [filteredRepos, selectedRepoId],
  );

  return (
    <div className="workspace-scroll">
      <div className="panel-head" style={{ marginBottom: 14 }}>
        <h1 className="hero-title">Repositories Hub &amp; Repository Story</h1>
        <button
          type="button"
          className="icon-btn"
          onClick={() => exportJsonPacket("repositories-inventory", REPOSITORIES_REAL_DATA)}
        >
          <Download size={13} /> Export Inventory
        </button>
      </div>

      {/* Top KPI + Language Inventory Split */}
      <div className="split-55-45" style={{ marginBottom: 14 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
          <div className="kpi-card">
            <div className="kpi-big" style={{ color: "var(--violet)" }}>
              {REPOSITORIES_REAL_DATA.total}
            </div>
            <div className="kpi-name">Indexed Repos</div>
            <div className="kpi-sub">
              100% selected · {REPOSITORIES_REAL_DATA.totalLanguages} languages
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-big" style={{ color: "var(--emerald)" }}>
              {REPOSITORIES_REAL_DATA.withCodeowners}
            </div>
            <div className="kpi-name">With CODEOWNERS</div>
            <div className="kpi-sub">93.3% ownership coverage</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-big" style={{ color: "var(--amber)" }}>
              {REPOSITORIES_REAL_DATA.withAffectedDeps}
            </div>
            <div className="kpi-name">With Affected Deps</div>
            <div className="kpi-sub">Linked to supply-chain findings</div>
          </div>
        </div>

        <div className="panel-card" style={{ marginBottom: 0 }}>
          <div className="panel-head" style={{ marginBottom: 6 }}>
            <h2 className="panel-title">
              Language Inventory ({REPOSITORIES_REAL_DATA.totalLanguages} languages)
            </h2>
            <Toggle pressed={hideNonCode} onPressedChange={setHideNonCode} className="chip-btn">
              Hide non-code (raw_text, codeowners)
            </Toggle>
          </div>
          <div className="seg-bar">
            {visibleLanguages.map((l) => (
              <div
                key={l.language}
                title={`${l.language}: ${l.files.toLocaleString()} files (${l.repos} repos)`}
                style={{ width: `${(l.files / totalLangFiles) * 100}%`, background: l.color }}
              />
            ))}
          </div>
          <div className="seg-legend">
            {visibleLanguages.map((l) => (
              <span
                key={l.language}
                style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
              >
                <span className="layer-dot" style={{ background: l.color }} />
                {l.language} ({l.repos})
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 55/45 Repository Table + Selected Repository Story Drawer */}
      <div className="split-55-45">
        <div className="panel-card">
          <div className="filter-bar">
            <Toggle pressed={onlyWorkloads} onPressedChange={setOnlyWorkloads} className="chip-btn">
              Has Workloads
            </Toggle>
            <Toggle pressed={onlyCodeql} onPressedChange={setOnlyCodeql} className="chip-btn">
              Has CodeQL Alerts
            </Toggle>
            <Toggle pressed={onlyOpenApi} onPressedChange={setOnlyOpenApi} className="chip-btn">
              Has OpenAPI Specs
            </Toggle>
          </div>

          <table className="data-table">
            <thead>
              <tr>
                <th>Repository</th>
                <th>Framework / Lang</th>
                <th>Workloads</th>
                <th>Security</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredRepos.map((repo) => (
                <tr
                  key={repo.id}
                  tabIndex={0}
                  className={repo.id === selectedRepo.id ? "selected" : undefined}
                  onClick={() => setSelectedRepoId(repo.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedRepoId(repo.id);
                    }
                  }}
                >
                  <td className="mono" style={{ color: "var(--text)", fontWeight: 500 }}>
                    {repo.slug}
                  </td>
                  <td>{repo.framework}</td>
                  <td className="mono">{repo.workloads}</td>
                  <td>
                    <span className="pill warn">
                      {repo.cves} CVEs · {repo.dependabot} Dep
                    </span>
                    {repo.codeql > 0 ? (
                      <span className="pill rose" style={{ marginLeft: 5 }}>
                        {repo.codeql} CodeQL
                      </span>
                    ) : null}
                  </td>
                  <td>
                    <span className="pill proven">{repo.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Selected Repository Story Panel */}
        <div className="panel-card">
          <div style={{ marginBottom: 10 }}>
            <h2 className="panel-title" style={{ fontSize: 16 }}>
              {selectedRepo.slug}
            </h2>
            <div
              className="mono"
              style={{ fontSize: 11, color: "var(--text-subtle)", marginTop: 3 }}
            >
              {selectedRepo.id}
            </div>
          </div>

          <Tabs defaultValue="story" className="tabs-root">
            <TabsList className="tabs-list" aria-label="Repository story sections">
              <TabsTab value="story" className="tabs-tab">
                Story
              </TabsTab>
              <TabsTab value="delivery" className="tabs-tab">
                Delivery ({selectedRepo.deliveryPaths.toLocaleString()})
              </TabsTab>
              <TabsTab value="infra" className="tabs-tab">
                Infra &amp; Docs
              </TabsTab>
              <TabsIndicator className="tabs-indicator" />
            </TabsList>

            <TabsPanel value="story" className="tabs-panel">
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(4, 1fr)",
                  gap: 8,
                  marginBottom: 14,
                }}
              >
                <div className="mini-kpi">
                  <div className="mini-kpi-val">{selectedRepo.files}</div>
                  <div className="mini-kpi-lbl">Files</div>
                </div>
                <div className="mini-kpi">
                  <div className="mini-kpi-val">{selectedRepo.entities.toLocaleString()}</div>
                  <div className="mini-kpi-lbl">Entities</div>
                </div>
                <div className="mini-kpi">
                  <div className="mini-kpi-val">{selectedRepo.apiSpecs}</div>
                  <div className="mini-kpi-lbl">API Specs</div>
                </div>
                <div className="mini-kpi">
                  <div className="mini-kpi-val">{selectedRepo.graphEdges}</div>
                  <div className="mini-kpi-lbl">Graph Edges</div>
                </div>
              </div>

              <div className="section-label">Framework &amp; Languages</div>
              <div className="filter-bar">
                <span className="pill cyan">{selectedRepo.framework}</span>
                {selectedRepo.languages.map((lang) => (
                  <span key={lang} className="pill">
                    {lang}
                  </span>
                ))}
              </div>

              <div className="section-label">Linked Runtime &amp; Security</div>
              <div className="filter-bar">
                <span className="pill cyan">{selectedRepo.workloads} workloads</span>
                <span className="pill">
                  {selectedRepo.deliveryPaths.toLocaleString()} delivery paths
                </span>
                <span className="pill rose">{selectedRepo.cves} affected CVEs</span>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: selectedRepo.serviceId ? "1fr 1fr" : "1fr",
                  gap: 8,
                  marginTop: 12,
                }}
              >
                {selectedRepo.serviceId ? (
                  <button
                    type="button"
                    className="cta-btn"
                    style={{ marginTop: 0 }}
                    onClick={() => onOpenServiceStory(selectedRepo.serviceId)}
                  >
                    Open Service Story <ArrowRight size={14} />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="icon-btn"
                  style={{ width: "100%", justifyContent: "center" }}
                  onClick={onOpenBlastGraph}
                >
                  Open Code-to-Cloud Graph →
                </button>
              </div>
            </TabsPanel>

            <TabsPanel value="delivery" className="tabs-panel">
              <div className="kv-row">
                <span>Observed Delivery Paths</span>
                <span>{selectedRepo.deliveryPaths.toLocaleString()}</span>
              </div>
              <div className="kv-row">
                <span>Linked Workloads</span>
                <span>{selectedRepo.workloads}</span>
              </div>
              <div className="kv-row">
                <span>Canonical Index State</span>
                <span>{selectedRepo.status}</span>
              </div>
            </TabsPanel>

            <TabsPanel value="infra" className="tabs-panel">
              <div className="kv-row">
                <span>API Specifications Parsed</span>
                <span>{selectedRepo.apiSpecs}</span>
              </div>
              <div className="kv-row">
                <span>CodeQL Open Alerts</span>
                <span>{selectedRepo.codeql}</span>
              </div>
              <div className="kv-row">
                <span>Secret Scanning Alerts (Metadata)</span>
                <span>{selectedRepo.secrets}</span>
              </div>
            </TabsPanel>
          </Tabs>
        </div>
      </div>
    </div>
  );
}
