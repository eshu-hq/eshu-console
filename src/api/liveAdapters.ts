// SPDX-License-Identifier: MIT
// Live Eshu API normalizers & typed loaders mapping real /api/v0/* payloads
// into canonical console view models.

import { eshuClient, type ApiResult, type EshuTruth, type TruthLevel } from "./client";
import type {
  ServiceStoryFixture,
  ServiceEnvironmentRow,
  ServiceApiEndpoint,
} from "../data/realShapeFixtures";

export interface AuthProviderInfo {
  readonly id: string;
  readonly kind: "oidc" | "github" | "saml" | "local";
  readonly displayName: string;
  readonly loginUrl: string;
}

export interface BrowserSessionState {
  readonly authenticated: boolean;
  readonly username?: string;
  readonly providers: readonly AuthProviderInfo[];
  readonly latencyMs: number;
  readonly apiReachable: boolean;
}

export interface LiveOverviewState {
  readonly repositories: number;
  readonly workloads: number;
  readonly instances: number;
  readonly platforms: number;
  readonly truth: EshuTruth | null;
  readonly latencyMs: number;
}

type JsonMap = Record<string, unknown>;

function asMap(v: unknown): JsonMap {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as JsonMap) : {};
}

function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

function asStr(v: unknown, fallback = ""): string {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : fallback;
}

function asNum(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

const VALID_TRUTH_LEVELS = new Set<TruthLevel>(["exact", "derived", "partial", "not_observed"]);

function parseTruthLevel(raw: unknown, fallback: TruthLevel = "derived"): TruthLevel {
  const s = asStr(raw).toLowerCase() as TruthLevel;
  return VALID_TRUTH_LEVELS.has(s) ? s : fallback;
}

export function buildCanonicalProviderLoginUrl(
  kind: "oidc" | "github" | "saml",
  providerId?: string,
): string {
  const id = (providerId ?? "").trim();
  if (kind === "saml") {
    return id
      ? `/eshu-api/api/v0/auth/saml/providers/${encodeURIComponent(id)}/login`
      : "/eshu-api/api/v0/auth/saml/login";
  }
  const base = `/eshu-api/api/v0/auth/${kind}/login`;
  return id ? `${base}?provider_config_id=${encodeURIComponent(id)}` : base;
}

// Restrict SSO links strictly to normalized same-origin /eshu-api/api/v0/auth/* paths.
// Rejects javascript:/data:/external origins, backslashes, dot-segment traversal, and fragments.
export function sanitizeLoginUrl(
  raw: unknown,
  kind: "oidc" | "github" | "saml",
  providerId?: string,
): string {
  const fallback = buildCanonicalProviderLoginUrl(kind, providerId);
  const trimmed = asStr(raw);
  if (!trimmed) return fallback;
  if (trimmed.includes("\\") || trimmed.startsWith("//")) return fallback;
  if (!trimmed.startsWith("/")) return fallback;

  const candidate = trimmed.startsWith("/api/v0/auth/") ? `/eshu-api${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate, "https://eshu.local");
    if (parsed.origin !== "https://eshu.local") return fallback;
    if (!parsed.pathname.startsWith("/eshu-api/api/v0/auth/")) return fallback;
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return fallback;
  }
}

export async function probeBrowserSession(): Promise<BrowserSessionState> {
  const [sessionRes, providersRes] = await Promise.all([
    eshuClient.get<JsonMap>("/api/v0/auth/browser-session", 6000),
    eshuClient.get<JsonMap>("/api/v0/auth/providers", 6000),
  ]);

  const providersRaw = asArr(asMap(providersRes.data).providers ?? providersRes.data);
  const providers: AuthProviderInfo[] = providersRaw
    .map((item) => {
      const m = asMap(item);
      const kind = asStr(m.provider_kind || m.kind || m.type || m.provider_type).toLowerCase();
      if (kind !== "oidc" && kind !== "github" && kind !== "saml") return null;
      const providerId = asStr(m.provider_config_id || m.id);
      return {
        id: providerId || kind,
        kind,
        displayName: asStr(m.display_label || m.display_name || m.name || kind.toUpperCase()),
        loginUrl: sanitizeLoginUrl(m.login_url || m.authorize_url, kind, providerId),
      };
    })
    .filter((p): p is AuthProviderInfo => p !== null);

  const apiReachable =
    sessionRes.httpStatus !== 0 &&
    sessionRes.httpStatus !== 404 &&
    sessionRes.httpStatus !== 408 &&
    sessionRes.httpStatus !== 502 &&
    sessionRes.httpStatus !== 503 &&
    sessionRes.httpStatus !== 504 &&
    !(sessionRes.status === "degraded" && sessionRes.httpStatus === 200);

  const sessionObj = asMap(sessionRes.data);
  const auth = asMap(sessionObj.auth);
  const hasValidSession =
    sessionRes.status === "ready" &&
    sessionRes.httpStatus === 200 &&
    sessionRes.data !== null &&
    sessionObj.authenticated !== false &&
    auth.authenticated !== false &&
    (asStr(auth.mode) !== "" || asStr(auth.username) !== "" || asStr(auth.subject_class) !== "");

  return {
    authenticated: hasValidSession,
    username: asStr(auth.username || auth.subject_class) || undefined,
    providers,
    latencyMs: sessionRes.latencyMs,
    apiReachable,
  };
}

export interface LocalSignInChallenge {
  readonly totpCode?: string;
  readonly recoveryCode?: string;
}

export async function signInLocal(
  username: string,
  password: string,
  challenge?: LocalSignInChallenge,
): Promise<ApiResult<JsonMap>> {
  const payload: Record<string, string> = {
    login_id: username.trim(),
    password,
  };
  const totp = challenge?.totpCode?.trim();
  const recovery = challenge?.recoveryCode?.trim();
  if (totp) payload.totp_code = totp;
  if (recovery) payload.recovery_code = recovery;
  return eshuClient.post<JsonMap>("/api/v0/auth/local/login", payload);
}

export async function fetchLiveOverview(): Promise<ApiResult<LiveOverviewState>> {
  const res = await eshuClient.get<JsonMap>("/api/v0/ecosystem/overview");
  if (res.status !== "ready" || !res.data) {
    return { ...res, data: null };
  }
  const d = asMap(res.data);
  return {
    ...res,
    data: {
      repositories: asNum(d.repo_count),
      workloads: asNum(d.workload_count),
      instances: asNum(d.instance_count),
      platforms: asNum(d.platform_count),
      truth: res.truth,
      latencyMs: res.latencyMs,
    },
  };
}

export function normalizeServiceStory(
  raw: unknown,
  latencyMs: number,
  fallbackId: string,
  envelopeTruth: EshuTruth | null = null,
): ServiceStoryFixture {
  const d = asMap(raw);
  const ident = asMap(d.service_identity);
  const apiSurface = asMap(d.api_surface);
  const sc = asMap(d.supply_chain_posture);
  const cve = asMap(sc.cve_impact);
  const cveSev = asMap(cve.by_severity);
  const depAlerts = asMap(sc.dependabot_alerts);
  const codeAlerts = asMap(sc.code_scanning_alerts);
  const packet = asMap(d.answer_packet);
  const truth = asMap(packet.truth);
  const evGraph = asMap(d.evidence_graph);
  const liveK8s = asMap(d.live_kubernetes);
  const ingress = asMap(d.ingress_posture);

  const lanes = asArr(d.deployment_lanes).map((l) => asMap(l));
  const envMap = new Map<string, ServiceEnvironmentRow>();
  for (const lane of lanes) {
    const rawLaneType = asStr(lane.lane_type || lane.lane || lane.kind || lane.name, "runtime");
    const laneName =
      rawLaneType === "ecs_terraform"
        ? "ECS / Terraform"
        : rawLaneType === "k8s_gitops"
          ? "K8s / GitOps"
          : rawLaneType;
    const platforms = asArr(lane.runtime_platforms)
      .map((p) => asStr(p))
      .filter(Boolean);
    const platformKinds = asArr(lane.platform_kinds)
      .map((p) => asStr(p))
      .filter(Boolean);
    const runtime =
      platforms.join(", ") ||
      platformKinds.join(", ") ||
      asStr(lane.runtime || lane.platform, laneName);
    const isK8s =
      rawLaneType.includes("k8s") || platformKinds.some((k) => k.toLowerCase().includes("kuber"));
    for (const envVal of asArr(lane.environments)) {
      const env = asStr(envVal);
      if (!env) continue;
      const prev = envMap.get(env);
      if (prev) {
        const mergedLane = prev.lane.includes(laneName) ? prev.lane : `${prev.lane} + ${laneName}`;
        const mergedRuntime = prev.runtimeOrEndpoint.includes(runtime)
          ? prev.runtimeOrEndpoint
          : `${prev.runtimeOrEndpoint} · ${runtime}`;
        envMap.set(env, {
          ...prev,
          lane: mergedLane,
          runtimeOrEndpoint: mergedRuntime,
          mode: "Hybrid",
        });
      } else {
        envMap.set(env, {
          env,
          lane: laneName,
          runtimeOrEndpoint: runtime,
          legacyWarning: /node1[024]/i.test(runtime) ? "Legacy Runtime" : undefined,
          securityStatus: isK8s ? "Live K8s" : "Observed",
          securityTone: isK8s ? "proven" : "neutral",
          mode: "Active",
        });
      }
    }
  }

  const endpoints: ServiceApiEndpoint[] = asArr(apiSurface.endpoints)
    .slice(0, 50)
    .map((item, idx) => {
      const m = asMap(item);
      return {
        id: asStr(m.id, `ep-${idx + 1}`),
        path: asStr(m.path, "/"),
        methods: asArr(m.methods)
          .map((x) => asStr(x).toUpperCase())
          .filter(Boolean),
        operationId: asStr(asArr(m.operation_ids)[0] ?? m.operation_id, "—"),
        specPath: asStr(m.spec_path || asArr(apiSurface.spec_paths)[0], "openapi.yaml"),
      };
    });

  const consumers = asArr(d.consumer_repositories)
    .map((item) => {
      const m = asMap(item);
      return asStr(m.repo_name || m.name || m.repo_slug || item);
    })
    .filter(Boolean);

  const upstream = asArr(d.upstream_dependencies)
    .map((item) => {
      const m = asMap(item);
      return asStr(m.name || m.target || m.service_name || item);
    })
    .filter(Boolean);

  const liveK8sObjs = asArr(liveK8s.objects).map((item) => {
    const m = asMap(item);
    return {
      kind: asStr(m.kind, "Workload"),
      name: asStr(m.name, "—"),
      namespace: asStr(m.namespace, "default"),
      cluster: asStr(m.cluster_id || m.cluster, "unknown"),
      status: asStr(liveK8s.status, "attached"),
    };
  });

  const seenUncorrelated = new Set<string>();
  const uncorrelated = asArr(d.uncorrelated_cloud_resources)
    .map((item) => {
      const m = asMap(item);
      return {
        type: asStr(m.resource_type || m.kind, "CloudResource"),
        name: asStr(m.name || m.resource_id || m.arn, "—"),
        region: asStr(m.region, "unknown"),
        reason: asStr(m.reason, "No IaC ownership link observed"),
      };
    })
    .filter((row) => {
      const dedupeKey = `${row.type}|${row.name}|${row.region}`;
      if (seenUncorrelated.has(dedupeKey)) return false;
      seenUncorrelated.add(dedupeKey);
      return true;
    })
    .slice(0, 10);

  const depOverview = asMap(d.deployment_overview);
  const serviceName = asStr(ident.service_name || d.service_name, fallbackId);
  const serviceId = asStr(ident.service_id, fallbackId);
  const repoId = asStr(ident.repo_id, "");
  const repoName = asStr(ident.repo_name, serviceName);
  const rawHostnames = asArr(d.hostnames)
    .map((h) => (typeof h === "string" ? asStr(h) : asStr(asMap(h).hostname)))
    .filter(Boolean);
  const entrypointHostnames = asArr(d.entrypoints)
    .map((e) => asStr(asMap(e).target))
    .filter(Boolean);
  const hostnames = [...new Set([...rawHostnames, ...entrypointHostnames])];
  const tlsState =
    asStr(ingress.tls_termination).toLowerCase() === "proven" ? "proven" : "unproven";
  const wafState = asStr(ingress.waf_coverage).toLowerCase() === "proven" ? "proven" : "unproven";

  return {
    serviceId,
    name: serviceName,
    repoId,
    repoSlug: repoName,
    domain: asStr(ident.domain, "unassigned"),
    category: asStr(ident.kind, "service"),
    framework: endpoints.length > 0 ? "OpenAPI" : "Service",
    migrationBadge: lanes.length > 1 ? `Multi-Lane (${lanes.length})` : undefined,
    truthLevel: parseTruthLevel(truth.level ?? envelopeTruth?.level, "derived"),
    freshness: asStr(asMap(truth.freshness).state || envelopeTruth?.freshness?.state, "observed"),
    latencyMs,
    summary: asStr(d.story, `Live service dossier resolved for ${serviceName}.`),
    stats: {
      endpointCount: asNum(apiSurface.endpoint_count, endpoints.length),
      methodCount: asNum(apiSurface.method_count),
      operationIdCount: asNum(apiSurface.operation_id_count),
      consumerRepoCount: consumers.length,
      dependentCount: asArr(d.dependents).length,
      upstreamDepCount: upstream.length,
      artifactCount: asArr(asMap(d.deployment_evidence).artifacts).length,
      uncorrelatedCloudCount: asArr(d.uncorrelated_cloud_resources).length,
      evidenceNodes: asArr(evGraph.nodes).length,
      evidenceEdges: asArr(evGraph.edges).length,
      fileCount: 0,
      entityCount: 0,
      languageCount: 0,
      apiSpecCount: asArr(apiSurface.spec_paths).length,
      deliveryPaths: asNum(depOverview.delivery_path_count),
    },
    hostnames,
    ingressPosture: {
      tlsTermination: tlsState,
      wafCoverage: wafState,
      edgeCount: asNum(ingress.edge_count, asArr(d.network_paths).length),
    },
    environments: [...envMap.values()],
    topConsumers: consumers.slice(0, 12),
    topUpstream: upstream.slice(0, 12),
    apiEndpoints: endpoints,
    liveKubernetes: liveK8sObjs,
    uncorrelatedCloudSamples: uncorrelated,
    security: {
      totalFindings: asNum(cve.total_findings),
      affectedFindings: asNum(cve.affected_findings),
      kevFindings: asNum(cve.kev_findings),
      reachableFindings: asNum(cve.reachable_findings),
      bySeverity: {
        critical: asNum(cveSev.critical),
        high: asNum(cveSev.high),
        medium: asNum(cveSev.medium),
        low: asNum(cveSev.low),
      },
      dependabotOpen: asNum(depAlerts.open),
      codeScanningOpen: asNum(codeAlerts.open),
      codeScanningTotal: asNum(codeAlerts.total),
    },
  };
}

export async function fetchLiveServiceStory(
  serviceId: string,
): Promise<ApiResult<ServiceStoryFixture>> {
  const encoded = encodeURIComponent(serviceId);
  const res = await eshuClient.get<JsonMap>(`/api/v0/services/${encoded}/story`, 20000);
  if (res.status !== "ready" || !res.data) {
    return { ...res, data: null };
  }
  return {
    ...res,
    data: normalizeServiceStory(res.data, res.latencyMs, serviceId, res.truth),
  };
}
