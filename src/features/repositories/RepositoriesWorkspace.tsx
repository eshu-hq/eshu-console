import { Tabs, TabsIndicator, TabsList, TabsPanel, TabsTab } from "@ui-sdk/react/tabs";
import { Toggle } from "@ui-sdk/react/toggle";
import { AlertTriangle, ArrowRight, CheckCircle2, Download } from "lucide-react";
import { useMemo, useState } from "react";
import type React from "react";

import type { EshuTruthFreshness } from "../../api/client";
import { fetchLiveRepositoriesHub, fetchLiveRepositoryDetail } from "../../api/liveWorkspaces";
import { REPOSITORIES_REAL_DATA } from "../../data/realShapeFixtures";
import { useAsyncResource } from "../../hooks/useAsyncResource";
import { exportJsonPacket } from "../../utils/exportDossier";

interface Props {
  readonly dataMode?: "live" | "fixtures";
  readonly onOpenServiceStory: (serviceId: string) => void;
  readonly onOpenBlastGraph: () => void;
}

function isFreshState(state?: string): boolean {
  return (state ?? "").trim().toLowerCase() === "fresh";
}

function describeFreshnessHeading(state: string): string {
  switch (state.trim().toLowerCase()) {
    case "stale":
      return "Repository data is stale";
    case "building":
      return "Repository data is still building";
    case "unavailable":
      return "Repository freshness is unavailable";
    default:
      return `Repository freshness: ${state}`;
  }
}

function RepositoryFreshnessNotice({
  freshness,
  scopeLabel,
}: {
  readonly freshness: EshuTruthFreshness;
  readonly scopeLabel?: string;
}): React.JSX.Element | null {
  const state = (freshness.state ?? "").trim();
  if (!state) return null;

  if (isFreshState(state)) {
    return (
      <div
        role="status"
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
          marginTop: 8,
        }}
      >
        <span className="pill proven">
          <CheckCircle2 size={11} /> Fresh
        </span>
        {freshness.observed_at ? (
          <span className="mono" style={{ fontSize: 11, color: "var(--text-subtle)" }}>
            Last observed: {freshness.observed_at}
          </span>
        ) : null}
      </div>
    );
  }

  return (
    <div
      role="status"
      className="cve-box dashed-warn"
      style={{ marginTop: 8, marginBottom: 4, display: "flex", flexDirection: "column", gap: 4 }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span className="pill warn">
          <AlertTriangle size={11} /> {state}
        </span>
        <span style={{ color: "#fde68a", fontWeight: 500 }}>
          {scopeLabel ? `${scopeLabel}: ` : ""}
          {describeFreshnessHeading(state)}
        </span>
      </div>
      {freshness.observed_at ? (
        <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
          Last observed: {freshness.observed_at}
        </div>
      ) : null}
      {freshness.cause ? (
        <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
          Cause: <span className="mono">{freshness.cause}</span>
        </div>
      ) : null}
      {freshness.detail && freshness.detail !== freshness.cause ? (
        <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{freshness.detail}</div>
      ) : null}
    </div>
  );
}

export function RepositoriesWorkspace({
  dataMode = "fixtures",
  onOpenServiceStory,
  onOpenBlastGraph,
}: Props): React.JSX.Element {
  const isLive = dataMode === "live";
  const [hideNonCode, setHideNonCode] = useState(true);
  const [onlyWorkloads, setOnlyWorkloads] = useState(false);
  const [onlyCodeql, setOnlyCodeql] = useState(false);
  const [onlyOpenApi, setOnlyOpenApi] = useState(false);
  const [selectedRepoId, setSelectedRepoId] = useState(
    isLive ? "" : REPOSITORIES_REAL_DATA.items[0].id,
  );

  const liveHub = useAsyncResource(isLive, "repositories-hub", fetchLiveRepositoriesHub);
  const repoData = isLive
    ? (liveHub.data ?? {
        total: 0,
        withCodeowners: 0,
        withAffectedDeps: 0,
        totalLanguages: 0,
        languages: [],
        items: [],
      })
    : REPOSITORIES_REAL_DATA;

  const visibleLanguages = useMemo(
    () => (hideNonCode ? repoData.languages.filter((l) => !l.isNonCode) : repoData.languages),
    [hideNonCode, repoData.languages],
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
      repoData.items.filter((r) => {
        if (onlyWorkloads && r.workloads === 0) return false;
        if (!isLive && onlyCodeql && r.codeql === 0) return false;
        if (!isLive && onlyOpenApi && !r.hasOpenApi) return false;
        return true;
      }),
    [isLive, repoData.items, onlyWorkloads, onlyCodeql, onlyOpenApi],
  );

  const baseSelectedRepo = useMemo(
    () =>
      filteredRepos.find((r) => r.id === selectedRepoId) ??
      filteredRepos[0] ??
      repoData.items[0] ??
      null,
    [filteredRepos, repoData.items, selectedRepoId],
  );

  const liveDetail = useAsyncResource(
    isLive && baseSelectedRepo !== null,
    `repo-detail:${baseSelectedRepo?.id ?? ""}`,
    () => fetchLiveRepositoryDetail(baseSelectedRepo?.id ?? ""),
  );

  const selectedRepo = useMemo(() => {
    if (!baseSelectedRepo) return null;
    if (!isLive || !liveDetail.data || liveDetail.data.repoId !== baseSelectedRepo.id) {
      return baseSelectedRepo;
    }
    return {
      ...baseSelectedRepo,
      files: liveDetail.data.files,
      entities: liveDetail.data.entities,
      apiSpecs: liveDetail.data.apiSpecs,
      graphEdges: liveDetail.data.graphEdges,
      deliveryPaths: liveDetail.data.deliveryPaths,
      languages: [...liveDetail.data.languages],
      framework: liveDetail.data.frameworks[0] ?? baseSelectedRepo.framework,
      workloads: liveDetail.data.workloads,
      serviceId: liveDetail.data.serviceId,
    };
  }, [baseSelectedRepo, isLive, liveDetail.data]);

  const hubFreshness = isLive ? (liveHub.truth?.freshness ?? null) : null;
  const detailFreshness =
    isLive && selectedRepo && liveDetail.data?.repoId === selectedRepo.id
      ? (liveDetail.truth?.freshness ?? null)
      : null;

  return (
    <div className="workspace-scroll">
      <div className="panel-head" style={{ marginBottom: 14 }}>
        <h1 className="hero-title">Repositories Hub &amp; Repository Story</h1>
        <div style={{ display: "flex", gap: 8 }}>
          {isLive ? (
            <button type="button" className="icon-btn" onClick={liveHub.reload}>
              Refresh Live
            </button>
          ) : null}
          <button
            type="button"
            className="icon-btn"
            onClick={() => exportJsonPacket("repositories-inventory", repoData)}
          >
            <Download size={13} /> Export Inventory
          </button>
        </div>
      </div>

      {isLive && liveHub.status === "loading" && repoData.items.length === 0 ? (
        <div className="panel-card" style={{ color: "var(--text-muted)", fontSize: 13 }}>
          Loading live repositories from /eshu-api/api/v0/repositories…
        </div>
      ) : null}

      {isLive && liveHub.status === "degraded" ? (
        <div className="cve-box dashed-warn" style={{ color: "#fde68a", fontSize: 12 }}>
          Live repositories unavailable: {liveHub.errorMessage ?? `HTTP ${liveHub.httpStatus}`}
        </div>
      ) : null}

      {hubFreshness?.state && !isFreshState(hubFreshness.state) ? (
        <div style={{ marginBottom: 10 }}>
          <RepositoryFreshnessNotice freshness={hubFreshness} scopeLabel="Repository catalog" />
        </div>
      ) : null}

      {/* Top KPI + Language Inventory Split */}
      <div className="split-55-45" style={{ marginBottom: 14 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }}>
          <div className="kpi-card">
            <div className="kpi-big" style={{ color: "var(--violet)" }}>
              {repoData.total}
            </div>
            <div className="kpi-name">Indexed Repos</div>
            <div className="kpi-sub">
              {repoData.items.length} shown · {repoData.totalLanguages} languages
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-big" style={{ color: "var(--emerald)" }}>
              {repoData.withCodeowners}
            </div>
            <div className="kpi-name">With CODEOWNERS</div>
            <div className="kpi-sub">
              {repoData.total > 0
                ? `${((repoData.withCodeowners / repoData.total) * 100).toFixed(1)}% ownership coverage`
                : "Ownership coverage"}
            </div>
          </div>
          <div className="kpi-card">
            <div className="kpi-big" style={{ color: "var(--amber)" }}>
              {repoData.withAffectedDeps}
            </div>
            <div className="kpi-name">With Affected Deps</div>
            <div className="kpi-sub">Linked to supply-chain findings</div>
          </div>
        </div>

        <div className="panel-card" style={{ marginBottom: 0 }}>
          <div className="panel-head" style={{ marginBottom: 6 }}>
            <h2 className="panel-title">
              Language Inventory ({repoData.totalLanguages} languages)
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
            {!isLive ? (
              <>
                <Toggle pressed={onlyCodeql} onPressedChange={setOnlyCodeql} className="chip-btn">
                  Has CodeQL Alerts
                </Toggle>
                <Toggle pressed={onlyOpenApi} onPressedChange={setOnlyOpenApi} className="chip-btn">
                  Has OpenAPI Specs
                </Toggle>
              </>
            ) : null}
          </div>

          <table className="data-table">
            <thead>
              <tr>
                <th>Repository</th>
                <th>{isLive ? "Platform / Role" : "Framework / Lang"}</th>
                <th>Workloads</th>
                {!isLive ? <th>Security</th> : null}
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredRepos.map((repo) => (
                <tr
                  key={repo.id}
                  tabIndex={0}
                  className={repo.id === selectedRepo?.id ? "selected" : undefined}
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
                  {!isLive ? (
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
                  ) : null}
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
          {!selectedRepo ? (
            <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
              No repositories match the current filter.
            </div>
          ) : (
            <>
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
                {detailFreshness ? <RepositoryFreshnessNotice freshness={detailFreshness} /> : null}
                {isLive &&
                liveDetail.data?.repoId === selectedRepo.id &&
                liveDetail.data.summary ? (
                  <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--text-muted)" }}>
                    {liveDetail.data.summary}
                  </p>
                ) : null}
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
                        onClick={() => {
                          if (selectedRepo.serviceId) onOpenServiceStory(selectedRepo.serviceId);
                        }}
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
            </>
          )}
        </div>
      </div>
    </div>
  );
}
