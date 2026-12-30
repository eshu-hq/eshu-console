import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
import { useShortcutHint } from "@ui-sdk/react/shortcuts";
import { Toggle } from "@ui-sdk/react/toggle";
import {
  ArrowLeft,
  Box,
  Cpu,
  Database,
  FolderGit2,
  Globe,
  Network,
  Pause,
  Play,
  Radio,
  Search,
  Server,
  Shield,
  Table2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type React from "react";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";

import { probeBrowserSession, type BrowserSessionState } from "./api/liveAdapters";
import { fetchLiveAtlasGraph } from "./api/liveWorkspaces";
import { APP_ROUTE_PATHS, workspaceForPathname, type WorkspaceId } from "./appRoutePaths";
import { SignInShell } from "./components/auth/SignInShell";
import { CommandPalette } from "./components/CommandPalette";
import { InspectorDrawer } from "./components/InspectorDrawer";
import { KnowledgeGlobe } from "./components/KnowledgeGlobe";
import { ServiceBlastGraph } from "./components/ServiceBlastGraph";
import {
  FLEET_TRUTH,
  GRAPH_EDGES,
  GRAPH_NODES,
  LAYER_COLORS,
  LAYER_LABELS,
  type GraphNode,
  type NodeLayer,
} from "./data/mockGraph";
import { SERVICE_STORIES } from "./data/realShapeFixtures";
import { useAsyncResource } from "./hooks/useAsyncResource";

const ServiceStoryWorkspace = lazy(() =>
  import("./features/services/ServiceStoryWorkspace").then((m) => ({
    default: m.ServiceStoryWorkspace,
  })),
);
const RepositoriesWorkspace = lazy(() =>
  import("./features/repositories/RepositoriesWorkspace").then((m) => ({
    default: m.RepositoriesWorkspace,
  })),
);
const SecurityWorkspace = lazy(() =>
  import("./features/security/SecurityWorkspace").then((m) => ({
    default: m.SecurityWorkspace,
  })),
);
const InfraK8sWorkspace = lazy(() =>
  import("./features/infra/InfraK8sWorkspace").then((m) => ({
    default: m.InfraK8sWorkspace,
  })),
);
const SystemWorkspace = lazy(() =>
  import("./features/system/SystemWorkspace").then((m) => ({
    default: m.SystemWorkspace,
  })),
);

type ViewMode = "globe" | "graph" | "table";
type NavWorkspace = WorkspaceId;
type DataMode = "fixtures" | "live";

function readInitialDataMode(): DataMode {
  try {
    const raw = window.localStorage.getItem("eshu.console.environment");
    if (!raw) return "live";
    const parsed = JSON.parse(raw) as { mode?: unknown };
    return parsed.mode === "demo" || parsed.mode === "fixtures" ? "fixtures" : "live";
  } catch {
    return "live";
  }
}

function persistDataMode(mode: DataMode): void {
  try {
    const raw = window.localStorage.getItem("eshu.console.environment");
    const existing =
      raw && raw.trim().startsWith("{") ? (JSON.parse(raw) as Record<string, unknown>) : {};
    window.localStorage.setItem(
      "eshu.console.environment",
      JSON.stringify({
        apiBaseUrl: "/eshu-api/",
        recentApiBaseUrls: ["/eshu-api/"],
        ...existing,
        mode: mode === "live" ? "private" : "demo",
      }),
    );
  } catch {
    // Ignore storage failures in restricted contexts.
  }
}

function readInitialWorkspace(): NavWorkspace {
  if (typeof window === "undefined") return "atlas";
  return workspaceForPathname(window.location.pathname);
}

const WORKSPACES: readonly {
  readonly id: NavWorkspace;
  readonly label: string;
  readonly icon: React.ComponentType<{ size?: number }>;
}[] = [
  { id: "atlas", label: "Atlas", icon: Globe },
  { id: "services", label: "Services", icon: Box },
  { id: "repositories", label: "Repos", icon: FolderGit2 },
  { id: "security", label: "Security", icon: Shield },
  { id: "infra", label: "Infra & K8s", icon: Server },
  { id: "system", label: "System", icon: Cpu },
];

const ALL_LAYERS: readonly NodeLayer[] = ["service", "repo", "cloud", "security", "incident"];

function WorkspaceFallback(): React.JSX.Element {
  return (
    <div className="workspace-scroll" style={{ color: "var(--text-muted)", fontSize: 13 }}>
      Loading workspace…
    </div>
  );
}

export function App(): React.JSX.Element {
  const [dataMode, setDataModeState] = useState<DataMode>(readInitialDataMode);
  const dataModeRef = useRef<DataMode>(dataMode);
  dataModeRef.current = dataMode;

  const setDataMode = (next: DataMode | ((prev: DataMode) => DataMode)) => {
    setDataModeState((prev) => {
      const resolved = typeof next === "function" ? next(prev) : next;
      dataModeRef.current = resolved;
      persistDataMode(resolved);
      return resolved;
    });
  };
  const [sessionState, setSessionState] = useState<BrowserSessionState | null>(null);
  const [workspace, setWorkspaceState] = useState<NavWorkspace>(readInitialWorkspace);
  const [viewMode, setViewMode] = useState<ViewMode>("globe");
  const [selectedId, setSelectedId] = useState<string>("");
  const [selectedServiceId, setSelectedServiceId] = useState<string>("");
  const [securityInitialTab, setSecurityInitialTab] = useState<string>("command");
  const [securityInitialCve, setSecurityInitialCve] = useState<string>("");
  const [probingSession, setProbingSession] = useState(() => readInitialDataMode() === "live");
  const [activeLayers, setActiveLayers] = useState<Set<NodeLayer>>(() => new Set(ALL_LAYERS));
  const [autoRotate, setAutoRotate] = useState(true);
  const [zoom, setZoom] = useState(1.0);
  const [cmdOpen, setCmdOpen] = useState(false);

  const shortcutHint = useShortcutHint("mod+k");
  const isLive = dataMode === "live";

  const liveAtlas = useAsyncResource(
    isLive && sessionState?.authenticated === true,
    "atlas-live",
    fetchLiveAtlasGraph,
  );

  const setWorkspace = (next: NavWorkspace) => {
    setWorkspaceState(next);
    if (typeof window !== "undefined") {
      const targetPath = APP_ROUTE_PATHS[next];
      if (window.location.pathname !== targetPath) {
        window.history.pushState(null, "", targetPath);
      }
    }
  };

  useEffect(() => {
    const onPopState = () => {
      setWorkspaceState(workspaceForPathname(window.location.pathname));
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const refreshLiveSession = async () => {
    if (dataModeRef.current !== "live") return;
    setProbingSession(true);
    const state = await probeBrowserSession();
    if (dataModeRef.current !== "live") return;
    setSessionState(state);
    setProbingSession(false);
  };

  useEffect(() => {
    if (dataMode !== "live") {
      setSessionState(null);
      setProbingSession(false);
      return;
    }
    let cancelled = false;
    setProbingSession(true);
    void probeBrowserSession().then((state) => {
      if (cancelled) return;
      setSessionState(state);
      setProbingSession(false);
    });
    return () => {
      cancelled = true;
    };
  }, [dataMode]);

  const activeNodes = useMemo(
    () => (isLive ? (liveAtlas.data?.nodes ?? []) : GRAPH_NODES),
    [isLive, liveAtlas.data],
  );

  const activeEdges = useMemo(
    () => (isLive ? (liveAtlas.data?.edges ?? []) : GRAPH_EDGES),
    [isLive, liveAtlas.data],
  );

  const selectedNode = useMemo(
    () => activeNodes.find((n) => n.id === selectedId) ?? activeNodes[0] ?? null,
    [activeNodes, selectedId],
  );

  const visibleNodes = useMemo(
    () => activeNodes.filter((n) => activeLayers.has(n.layer)),
    [activeNodes, activeLayers],
  );

  if (dataMode === "live" && (probingSession || sessionState === null)) {
    return (
      <main
        className="page-shell"
        data-page-loading="true"
        style={{
          width: "100vw",
          height: "100vh",
          background: "#09090b",
          color: "var(--text-muted)",
          display: "grid",
          placeItems: "center",
          fontSize: 13,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <span className="source-pill src-connecting">Connecting to /eshu-api…</span>
          <span>Checking live /eshu-api browser session…</span>
        </div>
      </main>
    );
  }

  if (dataMode === "live" && sessionState && !sessionState.authenticated) {
    return (
      <SignInShell
        providers={sessionState.providers}
        apiReachable={sessionState.apiReachable}
        latencyMs={sessionState.latencyMs}
        onAuthenticated={() => {
          void refreshLiveSession();
        }}
        onSwitchToFixtures={() => setDataMode("fixtures")}
      />
    );
  }

  const toggleLayer = (layer: NodeLayer, pressed: boolean) => {
    setActiveLayers((prev) => {
      const next = new Set(prev);
      if (pressed) next.add(layer);
      else if (next.size > 1) next.delete(layer);
      return next;
    });
  };

  const handleFocusGraph = (node: GraphNode) => {
    setSelectedId(node.id);
    setWorkspace("atlas");
    setViewMode("graph");
  };

  const openServiceStory = (serviceId: string) => {
    setSelectedServiceId(serviceId);
    setWorkspace("services");
  };

  const openSecurity = (cveId?: string) => {
    if (cveId) {
      setSecurityInitialCve(cveId);
      setSecurityInitialTab("correlation");
    } else {
      setSecurityInitialTab("command");
    }
    setWorkspace("security");
  };

  const activeServiceName = isLive
    ? selectedServiceId || "Service Catalog"
    : (SERVICE_STORIES.find((s) => s.serviceId === selectedServiceId)?.name ??
      SERVICE_STORIES[0].name);

  const isSpatialAtlas = workspace === "atlas";
  const workloadsCount = isLive ? (liveAtlas.data?.workloads ?? null) : FLEET_TRUTH.workloads;
  const instancesCount = isLive ? (liveAtlas.data?.instances ?? null) : FLEET_TRUTH.instances;
  const reposCount = isLive ? (liveAtlas.data?.repositories ?? null) : FLEET_TRUTH.repositories;
  const affectedCodeCves = isLive
    ? (liveAtlas.data?.affectedCodeCves ?? null)
    : FLEET_TRUTH.affectedPackageFindings;
  const activeTruthLevel = isLive
    ? (liveAtlas.data?.truthLevel ?? "partial")
    : FLEET_TRUTH.truthLevel;

  return (
    <div className={`app-shell ${isSpatialAtlas && selectedNode ? "" : "wide-workspace"}`}>
      {/* Top Bar */}
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Network size={15} />
          </div>
          <div>
            <div className="brand-title">Eshu Console</div>
            <div className="breadcrumb">
              <span>{WORKSPACES.find((w) => w.id === workspace)?.label}</span>
              <span>/</span>
              <span className="active mono">
                {workspace === "atlas"
                  ? (selectedNode?.name ?? (liveAtlas.status === "loading" ? "Loading…" : "Fleet"))
                  : workspace === "services"
                    ? activeServiceName
                    : workspace === "security"
                      ? securityInitialTab === "correlation" && securityInitialCve
                        ? securityInitialCve
                        : "Command & Query"
                      : workspace === "repositories"
                        ? `${reposCount ?? "—"} Indexed Repos`
                        : workspace === "infra"
                          ? "Kubernetes & Cloud"
                          : "Pipeline & On-Call"}
              </span>
            </div>
          </div>
        </div>

        <button
          type="button"
          className="cmd-trigger"
          onClick={() => setCmdOpen(true)}
          aria-keyshortcuts={shortcutHint.ariaKeyshortcuts}
        >
          <span className="cmd-trigger-left">
            <Search size={13} />
            <span>Search services, repos, CVEs, K8s clusters…</span>
          </span>
          <span className="kbd">{shortcutHint.text}</span>
        </button>

        <div className="topbar-right">
          {isSpatialAtlas ? (
            <SegmentedControl<ViewMode>
              value={viewMode}
              onValueChange={(v) => {
                if (v) setViewMode(v);
              }}
              className="seg-root"
              aria-label="Graph view mode"
            >
              <SegmentedControlIndicator className="seg-indicator" />
              <SegmentedControlItem value="globe" className="seg-item">
                <Globe size={13} /> 3D Globe
              </SegmentedControlItem>
              <SegmentedControlItem value="graph" className="seg-item">
                <Network size={13} /> Blast Graph
              </SegmentedControlItem>
              <SegmentedControlItem value="table" className="seg-item">
                <Table2 size={13} /> Table
              </SegmentedControlItem>
            </SegmentedControl>
          ) : (
            <button
              type="button"
              className="icon-btn primary"
              onClick={() => {
                setWorkspace("atlas");
                setViewMode("globe");
              }}
            >
              <Globe size={13} /> 3D Globe
            </button>
          )}

          <button
            type="button"
            className={`icon-btn ${dataMode === "live" ? "primary" : ""}`}
            onClick={() => setDataMode((m) => (m === "fixtures" ? "live" : "fixtures"))}
            title="Switch between Live /eshu-api session and Real-Shape Fixtures"
          >
            {dataMode === "live" ? <Radio size={13} /> : <Database size={13} />}
            {dataMode === "live" ? "Live API" : "Fixtures"}
          </button>

          <div
            className={`truth-pill source-pill src-connected ${activeTruthLevel === "exact" ? "" : "partial"}`}
            title="Single-source-of-truth envelope"
          >
            <span className="dot" />
            <span>
              {isLive ? "Live · " : "Fixtures · "}Truth: {activeTruthLevel} ·{" "}
              {workloadsCount ?? "—"} workloads · {instancesCount ?? "—"} instances
            </span>
          </div>
        </div>
      </header>

      {/* Consolidated 6-Workspace Rail */}
      <nav className="rail" aria-label="Primary workspaces">
        {WORKSPACES.map((ws) => {
          const Icon = ws.icon;
          const isActive = workspace === ws.id;
          return (
            <button
              key={ws.id}
              type="button"
              className={`rail-btn ${isActive ? "active" : ""}`}
              onClick={() => setWorkspace(ws.id)}
              aria-current={isActive ? "page" : undefined}
            >
              <Icon size={17} />
              <span>{ws.label}</span>
            </button>
          );
        })}
        <div className="rail-spacer" />
        <div className="rail-badge" title="Powered by @ui-sdk/react">
          ui-sdk
        </div>
      </nav>

      {/* Active Workspace */}
      {isSpatialAtlas ? (
        <>
          <main className="stage page-shell">
            <h1 className="sr-only">Eshu Knowledge Atlas</h1>
            <div className="stage-top-strip">
              <div className="kpi-strip">
                <div className="kpi-chip">
                  <strong>{reposCount ?? "—"}</strong>
                  <span>repos</span>
                </div>
                <div className="kpi-chip">
                  <strong>{workloadsCount ?? "—"}</strong>
                  <span>workloads</span>
                </div>
                <div className="kpi-chip">
                  <strong>
                    {isLive ? activeNodes.length : `${(FLEET_TRUTH.graphNodes / 1000).toFixed(1)}k`}
                  </strong>
                  <span>{isLive ? "mapped nodes" : "nodes"}</span>
                </div>
                <div className="kpi-chip">
                  <strong>
                    {isLive
                      ? activeEdges.length
                      : `${(FLEET_TRUTH.relationships / 1_000_000).toFixed(2)}M`}
                  </strong>
                  <span>edges</span>
                </div>
                <div className="kpi-chip">
                  <strong style={{ color: "var(--rose)" }}>
                    {affectedCodeCves !== null ? affectedCodeCves.toLocaleString() : "—"}
                  </strong>
                  <span>affected code CVEs</span>
                </div>
              </div>
            </div>

            {isLive && liveAtlas.status === "loading" && activeNodes.length === 0 ? (
              <div
                style={{
                  height: "100%",
                  display: "grid",
                  placeItems: "center",
                  color: "var(--text-muted)",
                  fontSize: 13,
                }}
              >
                Loading live fleet topology from /eshu-api…
              </div>
            ) : !selectedNode ? (
              <div
                style={{
                  height: "100%",
                  display: "grid",
                  placeItems: "center",
                  padding: 32,
                  textAlign: "center",
                  color: "var(--text-muted)",
                }}
              >
                <div>
                  <div style={{ fontSize: 14, color: "var(--text)", marginBottom: 6 }}>
                    {liveAtlas.status === "degraded"
                      ? `Live Atlas degraded: ${liveAtlas.errorMessage ?? "API unavailable"}`
                      : "No graph entities observed yet in this Eshu instance."}
                  </div>
                  <button type="button" className="icon-btn primary" onClick={liveAtlas.reload}>
                    Retry Live Fetch
                  </button>
                </div>
              </div>
            ) : viewMode === "globe" ? (
              <KnowledgeGlobe
                nodes={activeNodes}
                edges={activeEdges}
                activeLayers={activeLayers}
                selectedId={selectedNode.id}
                autoRotate={autoRotate}
                zoom={zoom}
                onSelect={(n) => setSelectedId(n.id)}
                onFocusGraph={handleFocusGraph}
                onZoomChange={setZoom}
              />
            ) : viewMode === "graph" ? (
              <ServiceBlastGraph
                focusNode={selectedNode}
                nodes={activeNodes}
                edges={activeEdges}
                onSelectNode={(n) => setSelectedId(n.id)}
              />
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Entity</th>
                      <th>Layer</th>
                      <th>Domain</th>
                      <th>Region</th>
                      <th>Owner</th>
                      <th>Truth</th>
                      <th>Proven CVEs</th>
                      <th>Latency</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleNodes.map((n) => (
                      <tr
                        key={n.id}
                        tabIndex={0}
                        className={n.id === selectedNode.id ? "selected" : undefined}
                        onClick={() => setSelectedId(n.id)}
                        onDoubleClick={() => handleFocusGraph(n)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedId(n.id);
                          }
                        }}
                      >
                        <td style={{ color: "var(--text)", fontWeight: 500 }}>
                          <span
                            className="layer-dot"
                            style={{
                              display: "inline-block",
                              marginRight: 8,
                              background: LAYER_COLORS[n.layer],
                            }}
                          />
                          {n.name}
                        </td>
                        <td className="mono">{n.kind}</td>
                        <td>{n.domain}</td>
                        <td className="mono">{n.region}</td>
                        <td className="mono">{n.owner}</td>
                        <td>
                          <span
                            className={`pill ${n.truthLevel === "exact" ? "proven" : "not-observed"}`}
                          >
                            {n.truthLevel}
                          </span>
                        </td>
                        <td
                          className="mono"
                          style={{ color: n.provenCves > 0 ? "var(--rose)" : "var(--emerald)" }}
                        >
                          {n.provenCves}
                        </td>
                        <td className="mono">{n.latencyMs}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="stage-bottom-bar">
              <div className="floating-group" role="group" aria-label="Graph layer filters">
                {ALL_LAYERS.map((layer) => (
                  <Toggle
                    key={layer}
                    pressed={activeLayers.has(layer)}
                    onPressedChange={(pressed) => toggleLayer(layer, pressed)}
                    className="layer-toggle"
                  >
                    <span className="layer-dot" style={{ background: LAYER_COLORS[layer] }} />
                    {LAYER_LABELS[layer]}
                  </Toggle>
                ))}
              </div>

              <div className="floating-group">
                {viewMode === "globe" ? (
                  <>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setAutoRotate((v) => !v)}
                    >
                      {autoRotate ? <Pause size={13} /> : <Play size={13} />}
                      {autoRotate ? "Orbiting" : "Paused"}
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                      aria-label="Zoom out"
                    >
                      <ZoomOut size={13} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => setZoom((z) => Math.min(1.65, Number((z + 0.15).toFixed(2))))}
                      aria-label="Zoom in"
                    >
                      <ZoomIn size={13} />
                    </button>
                    {selectedNode ? (
                      <button
                        type="button"
                        className="icon-btn primary"
                        onClick={() => handleFocusGraph(selectedNode)}
                      >
                        Focus {selectedNode.name}
                      </button>
                    ) : null}
                  </>
                ) : (
                  <button
                    type="button"
                    className="icon-btn primary"
                    onClick={() => setViewMode("globe")}
                  >
                    <ArrowLeft size={13} /> Back to 3D Globe
                  </button>
                )}
              </div>
            </div>
          </main>

          {selectedNode ? (
            <InspectorDrawer
              dataMode={dataMode}
              liveFleetSecurity={isLive ? (liveAtlas.data?.fleetSecurity ?? null) : null}
              node={selectedNode}
              nodes={activeNodes}
              edges={activeEdges}
              viewMode={viewMode}
              onFocusGraph={handleFocusGraph}
              onSelectNode={(n) => setSelectedId(n.id)}
            />
          ) : null}
        </>
      ) : (
        <main
          className="page-shell"
          style={{
            gridRow: 2,
            gridColumn: 2,
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
            overflow: "hidden",
          }}
        >
          <Suspense fallback={<WorkspaceFallback />}>
            {workspace === "services" ? (
              <ServiceStoryWorkspace
                dataMode={dataMode}
                selectedServiceId={selectedServiceId}
                onSelectServiceId={setSelectedServiceId}
                onOpenSecurity={openSecurity}
                onOpenAtlasGraph={() => {
                  setWorkspace("atlas");
                  setViewMode("graph");
                }}
              />
            ) : workspace === "repositories" ? (
              <RepositoriesWorkspace
                dataMode={dataMode}
                onOpenServiceStory={openServiceStory}
                onOpenBlastGraph={() => {
                  setWorkspace("atlas");
                  setViewMode("graph");
                }}
              />
            ) : workspace === "security" ? (
              <SecurityWorkspace
                key={`${dataMode}:${securityInitialTab}:${securityInitialCve}`}
                dataMode={dataMode}
                initialTab={securityInitialTab}
                initialCveId={securityInitialCve || undefined}
                onOpenServiceStory={openServiceStory}
              />
            ) : workspace === "infra" ? (
              <InfraK8sWorkspace
                dataMode={dataMode}
                onOpenGlobe={() => {
                  setWorkspace("atlas");
                  setViewMode("globe");
                }}
                onOpenSecurity={() => openSecurity()}
                onOpenServiceStory={openServiceStory}
              />
            ) : (
              <SystemWorkspace dataMode={dataMode} />
            )}
          </Suspense>
        </main>
      )}

      {/* ⌘K Command Palette */}
      <CommandPalette
        open={cmdOpen}
        onOpenChange={setCmdOpen}
        nodes={activeNodes}
        onJump={(n) => {
          setSelectedId(n.id);
          setActiveLayers((prev) => new Set([...prev, n.layer]));
          setWorkspace("atlas");
        }}
      />
    </div>
  );
}
