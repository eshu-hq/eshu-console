// SPDX-License-Identifier: MIT
// OpenAPI-verified live loaders & view-model normalizers for all 6 Eshu Console v2 workspaces.

import {
  eshuClient,
  isTruthLevel,
  type ApiResult,
  type EshuTruth,
  type ProvenanceRulePack,
  type RulePackDetail,
  type RulePackSummary,
  type TruthLevel,
} from "./client";
import type { GraphEdge, GraphNode, NodeLayer } from "../data/mockGraph";
import type { OnCallResponder } from "../utils/exportDossier";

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

function asOptNum(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function asBool(v: unknown): boolean {
  return v === true;
}

function asOptStr(v: unknown): string | undefined {
  const s = asStr(v);
  return s === "" ? undefined : s;
}

function asOptTruthLevel(v: unknown): TruthLevel | undefined {
  const s = asStr(v).toLowerCase();
  return isTruthLevel(s) ? s : undefined;
}

function parseMatchedRules(raw: unknown): readonly string[] | undefined {
  const matched = asArr(raw)
    .map((r) => asStr(r))
    .filter(Boolean);
  return matched.length > 0 ? matched : undefined;
}

// Parses an optional rule_pack provenance object. A pack without a name is not
// provenance we can attribute, so it is dropped rather than rendered blank.
export function parseProvenanceRulePack(raw: unknown): ProvenanceRulePack | undefined {
  const m = asMap(raw);
  const name = asStr(m.name);
  if (!name) return undefined;
  return {
    name,
    version: asOptStr(m.version),
    pack_digest: asOptStr(m.pack_digest),
    truth_level: asOptTruthLevel(m.truth_level),
    evidence_source: asOptStr(m.evidence_source),
    matched_rules: parseMatchedRules(m.matched_rules),
  };
}

// Parses flat rule_pack provenance fields emitted alongside structured
// provenance on catalog, cloud, topology, and compare rows.
function parseFlatProvenanceRulePack(m: JsonMap): ProvenanceRulePack | undefined {
  if (typeof m.rule_pack !== "string") return undefined;
  const name = asStr(m.rule_pack);
  if (!name) return undefined;
  return {
    name,
    version: asOptStr(m.rule_pack_version),
    pack_digest: asOptStr(m.pack_digest),
    truth_level: asOptTruthLevel(m.truth_level),
    evidence_source: asOptStr(m.evidence_source),
    matched_rules: parseMatchedRules(m.matched_rules),
  };
}

// Merges missing optional fields from a lower-precedence source only when both
// blocks identify the same pack, preventing cross-pack field contamination.
function mergeProvenanceRulePack(
  primary: ProvenanceRulePack | undefined,
  fallback: ProvenanceRulePack | undefined,
): ProvenanceRulePack | undefined {
  if (!primary) return fallback;
  if (!fallback || primary.name !== fallback.name) return primary;
  return {
    name: primary.name,
    version: primary.version ?? fallback.version,
    pack_digest: primary.pack_digest ?? fallback.pack_digest,
    truth_level: primary.truth_level ?? fallback.truth_level,
    evidence_source: primary.evidence_source ?? fallback.evidence_source,
    matched_rules: primary.matched_rules ?? fallback.matched_rules,
  };
}

// Reads rule-pack provenance from an API item across all eshu-api wire shapes:
// structured `rule_pack_provenance` (catalog, cloud, topology, compare),
// object `rule_pack`, nested `provenance.rule_pack` (relationship story) or
// `truth.rule_pack`, and flat string `rule_pack` with sibling fields.
export function itemRulePack(raw: unknown): ProvenanceRulePack | undefined {
  const m = asMap(raw);
  const prov = asMap(m.provenance);
  const truth = asMap(m.truth);

  const candidates: readonly (ProvenanceRulePack | undefined)[] = [
    parseProvenanceRulePack(m.rule_pack_provenance),
    parseProvenanceRulePack(m.rule_pack),
    parseProvenanceRulePack(prov.rule_pack_provenance),
    parseProvenanceRulePack(prov.rule_pack),
    parseProvenanceRulePack(truth.rule_pack_provenance),
    parseProvenanceRulePack(truth.rule_pack),
    parseFlatProvenanceRulePack(m),
    parseFlatProvenanceRulePack(prov),
    parseFlatProvenanceRulePack(truth),
  ];

  let resolved: ProvenanceRulePack | undefined;
  for (const candidate of candidates) {
    resolved = mergeProvenanceRulePack(resolved, candidate);
  }
  return resolved;
}

// Attaches envelope truth, preferring a valid envelope rule_pack and falling
// back to a per-item rule_pack when the envelope does not carry one.
// Omits malformed envelope rule_pack values when no valid pack can be resolved.
function withRulePack(truth: EshuTruth | null, rulePack?: ProvenanceRulePack): EshuTruth | null {
  if (!truth) return null;
  const resolved = itemRulePack(truth) ?? rulePack;
  if (!resolved) {
    if ("rule_pack" in truth) {
      const { rule_pack: _dropped, ...rest } = truth;
      return rest;
    }
    return truth;
  }
  return { ...truth, rule_pack: resolved };
}

const LANG_COLORS: Readonly<Record<string, string>> = {
  typescript: "#3b82f6",
  javascript: "#eab308",
  go: "#22d3ee",
  python: "#34d399",
  yaml: "#fbbf24",
  json: "#f59e0b",
  hcl: "#a78bfa",
  terraform: "#a78bfa",
  java: "#fb7185",
  rust: "#fb923c",
  shell: "#60a5fa",
  dockerfile: "#38bdf8",
  raw_text: "#52525b",
  codeowners: "#71717a",
};

const NON_CODE_LANGS = new Set(["raw_text", "codeowners", "markdown", "text", "plaintext"]);

function langColor(lang: string): string {
  return LANG_COLORS[lang.toLowerCase()] ?? "#94a3b8";
}

function goldenSphereCoords(
  index: number,
  total: number,
  layerOffsetDeg: number,
): [number, number] {
  const safeTotal = Math.max(1, total);
  const t = (index + 0.5) / safeTotal;
  const lat = Math.asin(Math.max(-0.85, Math.min(0.85, 1 - 2 * t))) * (180 / Math.PI);
  const lon = ((((index * 137.508 + layerOffsetDeg) % 360) + 540) % 360) - 180;
  return [Number(lat.toFixed(1)), Number(lon.toFixed(1))];
}

// ---------------------------------------------------------------------------
// 1. Live Atlas Graph (/)
// ---------------------------------------------------------------------------
export interface LiveAtlasFleetSecurity {
  readonly affectedCodeCves: number;
  readonly codeTotalFindings: number;
  readonly codeRuledOut: number;
  readonly cloudFindingsTotal: number;
  readonly correlationCoverage: readonly {
    readonly label: string;
    readonly pct: number | null;
    readonly detail: string;
    readonly tone: "emerald" | "amber" | "rose";
  }[];
}

export interface LiveAtlasModel {
  readonly nodes: readonly GraphNode[];
  readonly edges: readonly GraphEdge[];
  readonly repositories: number;
  readonly workloads: number;
  readonly instances: number;
  readonly platforms: number;
  readonly affectedCodeCves: number | null;
  readonly fleetSecurity: LiveAtlasFleetSecurity | null;
  readonly truthLevel: TruthLevel;
  readonly warnings: readonly string[];
}

export async function fetchLiveAtlasGraph(): Promise<ApiResult<LiveAtlasModel>> {
  const started = performance.now();
  const [overviewRes, catalogRes, depGraphRes, postureRes, k8sClustersRes, incidentsRes] =
    await Promise.all([
      eshuClient.get<JsonMap>("/api/v0/ecosystem/overview", 12000),
      eshuClient.get<JsonMap>("/api/v0/catalog?limit=40", 12000),
      eshuClient.get<JsonMap>(
        "/api/v0/ecosystem/dependency-graph?limit=35&include_edges=true",
        15000,
      ),
      eshuClient.get<JsonMap>("/api/v0/security/posture", 20000),
      eshuClient.get<JsonMap>(
        "/api/v0/kubernetes/resources/summary?group_by=cluster&limit=10",
        12000,
      ),
      eshuClient.get<JsonMap>("/api/v0/incidents?limit=12", 10000),
    ]);

  const warnings: string[] = [];
  if (overviewRes.status !== "ready") warnings.push("ecosystem/overview degraded");
  if (catalogRes.status !== "ready") warnings.push("catalog degraded");
  if (postureRes.status !== "ready") warnings.push("security/posture slow or unavailable");

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const seenNodeIds = new Set<string>();
  const seenEdgeIds = new Set<string>();

  const pushNode = (node: GraphNode) => {
    if (seenNodeIds.has(node.id)) return;
    seenNodeIds.add(node.id);
    nodes.push(node);
  };

  const pushEdge = (edge: GraphEdge) => {
    const key = `${edge.source}->${edge.target}:${edge.verb}`;
    if (seenEdgeIds.has(key) || !seenNodeIds.has(edge.source) || !seenNodeIds.has(edge.target)) {
      return;
    }
    seenEdgeIds.add(key);
    edges.push(edge);
  };

  const catalogData = asMap(catalogRes.data);
  const servicesRaw = asArr(catalogData.services ?? catalogData.workloads).slice(0, 18);
  const reposRaw = asArr(catalogData.repositories).slice(0, 16);

  servicesRaw.forEach((raw, idx) => {
    const m = asMap(raw);
    const id = asStr(m.id, `service:${idx}`);
    const name = asStr(m.name, id);
    const envs = asArr(m.environments)
      .map((e) => asStr(e))
      .filter(Boolean);
    const [lat, lon] = goldenSphereCoords(idx, servicesRaw.length, 0);
    const truth: TruthLevel = envs.length > 0 ? "exact" : "partial";
    const rulePack = itemRulePack(m);
    pushNode({
      id,
      name,
      layer: "service",
      kind: asStr(m.kind, "Service"),
      domain: asStr(m.domain || m.ownership_status, "service"),
      region: envs.find((e) => !/\.(ya?ml|json|tf|hcl)$/i.test(e) && !e.includes("/")) ?? "cluster",
      lat,
      lon,
      owner: asStr(m.repo_name, "unassigned"),
      truthLevel: truth,
      provenCves: 0,
      rawFindings: 0,
      latencyMs: catalogRes.latencyMs,
      summary: `Live catalog workload ${name}${envs.length > 0 ? ` across ${envs.join(", ")}` : ""}.`,
      provenance: [
        {
          label: "Catalog Workload",
          status: "proven",
          detail: `${asStr(m.repo_name, name)} (${asNum(m.instance_count)} instances)`,
          rulePack,
        },
        {
          label: "Observed Environments",
          status: envs.length > 0 ? "proven" : "not_observed",
          detail: envs.length > 0 ? envs.join(", ") : "No runtime environment observed",
        },
      ],
      metadata: {
        service_id: id,
        environments: String(envs.length),
        instances: String(asNum(m.instance_count)),
      },
      truth: withRulePack(catalogRes.truth, rulePack),
      rulePack,
    });
  });

  const depData = asMap(depGraphRes.data);
  const depRepos = asArr(depData.repositories).slice(0, 18);
  const repoSource = depRepos.length > 0 ? depRepos : reposRaw;

  repoSource.forEach((raw, idx) => {
    const m = asMap(raw);
    const id = asStr(m.id, `repo:${idx}`);
    const name = asStr(m.name || m.repo_slug, id);
    const langs = asArr(m.languages)
      .map((l) => asStr(l))
      .filter(Boolean);
    const [lat, lon] = goldenSphereCoords(idx, repoSource.length, 72);
    const rulePack = itemRulePack(m);
    const repoTruth = depRepos.length > 0 ? depGraphRes.truth : catalogRes.truth;
    pushNode({
      id,
      name,
      layer: "repo",
      kind: "Repository",
      domain: asStr(m.group_key, "git"),
      region: "git",
      lat,
      lon,
      owner: asStr(m.repo_slug, name),
      truthLevel: "exact",
      provenCves: 0,
      rawFindings: 0,
      latencyMs: depGraphRes.latencyMs || catalogRes.latencyMs,
      summary: `Indexed repository ${name}${langs.length > 0 ? ` (${langs.slice(0, 4).join(", ")})` : ""}.`,
      provenance: [
        {
          label: "Git Index",
          status: "proven",
          detail: `${asNum(m.file_count)} files · ${asNum(m.entity_count)} entities`,
          rulePack,
        },
      ],
      metadata: {
        repo_id: id,
        files: String(asNum(m.file_count)),
        entities: String(asNum(m.entity_count)),
      },
      truth: withRulePack(repoTruth, rulePack),
      rulePack,
    });
  });

  servicesRaw.forEach((raw, idx) => {
    const m = asMap(raw);
    const svcId = asStr(m.id, `service:${idx}`);
    const repoId = asStr(m.repo_id);
    if (repoId && seenNodeIds.has(repoId)) {
      pushEdge({
        id: `e-repo-${idx}`,
        source: repoId,
        target: svcId,
        verb: "BUILDS",
        confidence: "exact",
      });
    }
  });

  depRepos.forEach((raw, rIdx) => {
    const m = asMap(raw);
    const sourceId = asStr(m.id);
    asArr(m.edges)
      .slice(0, 6)
      .forEach((edgeRaw, eIdx) => {
        const em = asMap(edgeRaw);
        const targetId = asStr(em.target_id || em.to || em.target);
        if (sourceId && targetId && seenNodeIds.has(targetId)) {
          pushEdge({
            id: `e-dep-${rIdx}-${eIdx}`,
            source: sourceId,
            target: targetId,
            verb: "DEPENDS_ON",
            confidence: "exact",
            truthLevel: asOptTruthLevel(em.truth_level ?? asMap(em.truth).level),
            rulePack: itemRulePack(em),
          });
        }
      });
  });

  const clusterBuckets = asArr(asMap(k8sClustersRes.data).buckets).slice(0, 8);
  clusterBuckets.forEach((raw, idx) => {
    const m = asMap(raw);
    const clusterName = asStr(m.value, `cluster-${idx + 1}`);
    const count = asNum(m.count);
    const [lat, lon] = goldenSphereCoords(idx, clusterBuckets.length, 144);
    const id = `k8s-cluster:${clusterName}`;
    pushNode({
      id,
      name: clusterName,
      layer: "cloud",
      kind: "Kubernetes Cluster",
      domain: "kubernetes",
      region: clusterName,
      lat,
      lon,
      owner: "platform",
      truthLevel: "exact",
      provenCves: 0,
      rawFindings: 0,
      latencyMs: k8sClustersRes.latencyMs,
      summary: `Live Kubernetes cluster ${clusterName} with ${count.toLocaleString()} observed objects.`,
      provenance: [
        {
          label: "Kubernetes Observer",
          status: "proven",
          detail: `${count.toLocaleString()} live objects`,
        },
      ],
      metadata: {
        cluster: clusterName,
        live_objects: count.toLocaleString(),
      },
      truth: k8sClustersRes.truth,
    });
    servicesRaw.forEach((sRaw, sIdx) => {
      const sm = asMap(sRaw);
      const envs = asArr(sm.environments).map((e) => asStr(e));
      if (envs.includes(clusterName)) {
        pushEdge({
          id: `e-k8s-${idx}-${sIdx}`,
          source: asStr(sm.id, `service:${sIdx}`),
          target: id,
          verb: "RUNS_ON",
          confidence: "exact",
        });
      }
    });
  });

  const posture = asMap(postureRes.data);
  const codeSc = asMap(posture.code_supply_chain);
  const cloudF = asMap(posture.cloud_findings);
  const toxicH = asMap(posture.toxic_hosts);
  const cov = asMap(posture.correlation_coverage);
  const affectedCodeCves = postureRes.status === "ready" ? asNum(codeSc.affected_findings) : null;
  const fleetSecurity: LiveAtlasFleetSecurity | null =
    postureRes.status === "ready"
      ? {
          affectedCodeCves: asNum(codeSc.affected_findings),
          codeTotalFindings: asNum(codeSc.total_findings),
          codeRuledOut: Math.max(0, asNum(codeSc.total_findings) - asNum(codeSc.affected_findings)),
          cloudFindingsTotal: asNum(cloudF.total_findings),
          correlationCoverage: buildCorrelationCoverage(cov),
        }
      : null;
  if (postureRes.status === "ready") {
    pushNode({
      id: "security:supply-chain-posture",
      name: "Supply-Chain Posture",
      layer: "security",
      kind: "Security Posture",
      domain: "security",
      region: "global",
      lat: 28,
      lon: -95,
      owner: "secops",
      truthLevel: "partial",
      provenCves: asNum(codeSc.affected_findings),
      rawFindings: asNum(cloudF.total_findings),
      latencyMs: postureRes.latencyMs,
      summary: `${asNum(codeSc.affected_findings).toLocaleString()} affected code findings across ${asNum(codeSc.affected_repos).toLocaleString()} repos; ${asNum(toxicH.unique_hosts).toLocaleString()} toxic hosts.`,
      provenance: [
        {
          label: "Code Supply Chain",
          status: "proven",
          detail: `${asNum(codeSc.affected_findings).toLocaleString()} affected findings`,
        },
        {
          label: "Cloud Runtime Findings",
          status: asNum(cloudF.total_findings) > 0 ? "proven" : "not_observed",
          detail: `${asNum(cloudF.total_findings).toLocaleString()} findings`,
        },
      ],
      metadata: {
        affected_code_cves: asNum(codeSc.affected_findings).toLocaleString(),
        cloud_findings: asNum(cloudF.total_findings).toLocaleString(),
        toxic_hosts: asNum(toxicH.unique_hosts).toLocaleString(),
      },
      truth: postureRes.truth,
    });
  }

  const incidents = asArr(asMap(incidentsRes.data).incidents).slice(0, 8);
  incidents.forEach((raw, idx) => {
    const m = asMap(raw);
    const id = `incident:${asStr(m.incident_id, String(idx))}`;
    const title = asStr(m.title, `Incident #${asStr(m.incident_number, String(idx + 1))}`);
    const [lat, lon] = goldenSphereCoords(idx, incidents.length, 216);
    pushNode({
      id,
      name: title.slice(0, 36),
      layer: "incident",
      kind: `Incident (${asStr(m.status, "open")})`,
      domain: asStr(m.provider, "incidents"),
      region: asStr(m.severity || m.urgency, "active"),
      lat,
      lon,
      owner: asStr(m.service_name, "on-call"),
      truthLevel: "exact",
      provenCves: 0,
      rawFindings: 0,
      latencyMs: incidentsRes.latencyMs,
      summary: title,
      provenance: [
        {
          label: "Incident Feed",
          status: "proven",
          detail: `${asStr(m.status, "open")} · ${asStr(m.urgency || m.severity, "—")}`,
        },
      ],
      metadata: {
        status: asStr(m.status, "open"),
        urgency: asStr(m.urgency || m.severity, "—"),
      },
      truth: incidentsRes.truth,
    });
    const svcId = asStr(m.service_id);
    if (svcId && seenNodeIds.has(svcId)) {
      pushEdge({
        id: `e-inc-${idx}`,
        source: id,
        target: svcId,
        verb: "AFFECTS",
        confidence: "exact",
      });
    }
  });

  const ov = asMap(overviewRes.data);
  const readyCount = [overviewRes, catalogRes, depGraphRes, postureRes, k8sClustersRes].filter(
    (r) => r.status === "ready",
  ).length;
  const truthLevel: TruthLevel =
    asOptTruthLevel(overviewRes.truth?.level) ?? (readyCount >= 3 ? "derived" : "partial");

  return {
    status: readyCount > 0 ? "ready" : "degraded",
    data: {
      nodes,
      edges,
      repositories: asNum(ov.repo_count, reposRaw.length),
      workloads: asNum(ov.workload_count, servicesRaw.length),
      instances: asNum(ov.instance_count),
      platforms: asNum(ov.platform_count),
      affectedCodeCves,
      fleetSecurity,
      truthLevel,
      warnings,
    },
    truth: overviewRes.truth,
    latencyMs: Math.round(performance.now() - started),
    httpStatus: overviewRes.httpStatus || catalogRes.httpStatus,
    errorMessage:
      readyCount === 0
        ? (overviewRes.errorMessage ?? "Unable to load live atlas graph")
        : undefined,
  };
}

// ---------------------------------------------------------------------------
// 2. Live Services Catalog (/services)
// ---------------------------------------------------------------------------
export interface ServiceCatalogItem {
  readonly serviceId: string;
  readonly name: string;
  readonly repoId: string;
  readonly repoName: string;
  readonly kind: string;
  readonly environments: readonly string[];
}

export async function fetchLiveServiceCatalog(): Promise<ApiResult<readonly ServiceCatalogItem[]>> {
  const res = await eshuClient.get<JsonMap>("/api/v0/catalog?limit=100", 12000);
  if (res.status !== "ready" || !res.data) {
    return { ...res, data: null };
  }
  const d = asMap(res.data);
  const rawList = asArr(d.services ?? d.workloads);
  const items: ServiceCatalogItem[] = [];
  for (const item of rawList) {
    const m = asMap(item);
    const id = asStr(m.id);
    const name = asStr(m.name, id);
    if (!id && !name) continue;
    items.push({
      serviceId: id || name,
      name,
      repoId: asStr(m.repo_id),
      repoName: asStr(m.repo_name, name),
      kind: asStr(m.kind, "service"),
      environments: asArr(m.environments)
        .map((e) => asStr(e))
        .filter(Boolean),
    });
  }
  return { ...res, data: items };
}

// ---------------------------------------------------------------------------
// 3. Live Repositories Hub (/repositories)
// ---------------------------------------------------------------------------
export interface RepositoryItemModel {
  readonly id: string;
  readonly slug: string;
  readonly serviceId: string | null;
  readonly framework: string;
  readonly languages: readonly string[];
  readonly workloads: number;
  readonly files: number;
  readonly entities: number;
  readonly apiSpecs: number;
  readonly graphEdges: number;
  readonly deliveryPaths: number;
  readonly cves: number;
  readonly dependabot: number;
  readonly codeql: number;
  readonly secrets: number;
  readonly hasOpenApi: boolean;
  readonly status: string;
}

export interface RepositoriesHubModel {
  readonly total: number;
  readonly withCodeowners: number;
  readonly withAffectedDeps: number;
  readonly totalLanguages: number;
  readonly languages: readonly {
    readonly language: string;
    readonly files: number;
    readonly repos: number;
    readonly isNonCode: boolean;
    readonly color: string;
  }[];
  readonly items: readonly RepositoryItemModel[];
}

export async function fetchLiveRepositoriesHub(): Promise<ApiResult<RepositoriesHubModel>> {
  const started = performance.now();
  const [reposRes, langsRes, postureRes] = await Promise.all([
    eshuClient.get<JsonMap>("/api/v0/repositories?limit=100", 15000),
    eshuClient.get<JsonMap>("/api/v0/repositories/language-inventory?limit=50", 15000),
    eshuClient.get<JsonMap>("/api/v0/security/posture", 15000),
  ]);

  if (reposRes.status !== "ready" && langsRes.status !== "ready") {
    return {
      status: "degraded",
      data: null,
      truth: reposRes.truth,
      latencyMs: Math.round(performance.now() - started),
      httpStatus: reposRes.httpStatus,
      errorMessage: reposRes.errorMessage ?? "Unable to load repositories from /eshu-api",
    };
  }

  const reposData = asMap(reposRes.data);
  const langsData = asMap(langsRes.data);
  const rawRepos = asArr(reposData.repositories);
  const rawLangs = asArr(langsData.languages);
  const pagination = asMap(reposData.pagination);
  const totalRepos = asNum(reposData.total || pagination.total_count, rawRepos.length);

  const languages = rawLangs.map((item) => {
    const m = asMap(item);
    const language = asStr(m.language, "unknown");
    return {
      language,
      files: asNum(m.file_count),
      repos: asNum(m.repository_count),
      isNonCode: NON_CODE_LANGS.has(language.toLowerCase()),
      color: langColor(language),
    };
  });

  const codeownersLang = languages.find((l) => l.language.toLowerCase() === "codeowners");
  const codeSc = asMap(asMap(postureRes.data).code_supply_chain);

  const items: RepositoryItemModel[] = rawRepos.map((item, idx) => {
    const m = asMap(item);
    const id = asStr(m.id, `repo-${idx}`);
    const slug = asStr(m.repo_slug || m.name, id);
    const platforms = asArr(m.platforms)
      .map((p) => asStr(p))
      .filter(Boolean);
    const infraFamilies = asArr(m.infra_families)
      .map((f) => asStr(f))
      .filter(Boolean);
    const roleLabel = asStr(m.role);
    const frameworkLabel =
      platforms.slice(0, 2).join(", ") ||
      infraFamilies.slice(0, 2).join(", ") ||
      roleLabel ||
      "Indexed Git";
    return {
      id,
      slug,
      serviceId: null,
      framework: frameworkLabel,
      languages: [],
      workloads: asNum(m.workload_count),
      files: 0,
      entities: 0,
      apiSpecs: 0,
      graphEdges: 0,
      deliveryPaths: 0,
      cves: 0,
      dependabot: 0,
      codeql: 0,
      secrets: 0,
      hasOpenApi: false,
      status: asBool(m.is_dependency) ? "Dependency" : asStr(m.index_state, "Indexed"),
    };
  });

  return {
    status: "ready",
    data: {
      total: totalRepos,
      withCodeowners: codeownersLang?.repos ?? 0,
      withAffectedDeps: asNum(codeSc.affected_repos),
      totalLanguages: asNum(asMap(langsData.pagination).total_count, languages.length),
      languages,
      items,
    },
    truth: reposRes.truth,
    latencyMs: Math.round(performance.now() - started),
    httpStatus: reposRes.httpStatus || 200,
  };
}

export interface LiveRepoDetail {
  readonly repoId: string;
  readonly summary: string;
  readonly files: number;
  readonly entities: number;
  readonly apiSpecs: number;
  readonly graphEdges: number;
  readonly deliveryPaths: number;
  readonly languages: readonly string[];
  readonly frameworks: readonly string[];
  readonly serviceId: string | null;
  readonly workloads: number;
}

function freshnessSeverityRank(state?: string): number {
  switch ((state ?? "").trim().toLowerCase()) {
    case "unavailable":
      return 4;
    case "stale":
      return 3;
    case "building":
      return 2;
    case "fresh":
      return 1;
    default:
      return (state ?? "").trim() !== "" ? 2 : 0;
  }
}

function truthLevelRank(level?: TruthLevel): number {
  switch (level) {
    case "exact":
      return 6;
    case "derived":
      return 5;
    case "heuristic":
      return 4;
    case "partial":
      return 3;
    case "fallback":
      return 2;
    case "missing_evidence":
      return 1;
    case "not_observed":
      return 0;
    default:
      return 0;
  }
}

function lowerTruthLevel(a: TruthLevel, b: TruthLevel): TruthLevel {
  return truthLevelRank(b) < truthLevelRank(a) ? b : a;
}

function parseIsoTimestampMs(raw?: string): number | null {
  if (!raw || raw.trim() === "") return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

function pickNonEmptyString(primary?: string, fallback?: string): string | undefined {
  if (primary && primary.trim() !== "") return primary;
  if (fallback && fallback.trim() !== "") return fallback;
  return undefined;
}

function mergeDetailTruth(
  storyTruth: EshuTruth | null,
  statsTruth: EshuTruth | null,
): EshuTruth | null {
  if (!storyTruth) return statsTruth;
  if (!statsTruth) return storyTruth;

  const mergedLevel = lowerTruthLevel(storyTruth.level, statsTruth.level);
  const storyRank = freshnessSeverityRank(storyTruth.freshness?.state);
  const statsRank = freshnessSeverityRank(statsTruth.freshness?.state);
  if (statsRank > storyRank) {
    return {
      ...storyTruth,
      level: mergedLevel,
      freshness: statsTruth.freshness,
    };
  }
  if (storyRank > statsRank) {
    return {
      ...storyTruth,
      level: mergedLevel,
    };
  }
  // Equal severity: prefer the older valid observed_at timestamp and lower truth level.
  const storyF = storyTruth.freshness;
  const statsF = statsTruth.freshness;
  if (!storyF && !statsF) {
    return {
      ...storyTruth,
      level: mergedLevel,
    };
  }
  const storyMs = parseIsoTimestampMs(storyF?.observed_at);
  const statsMs = parseIsoTimestampMs(statsF?.observed_at);
  const preferStats = statsMs !== null && (storyMs === null || statsMs < storyMs);
  const primaryF = preferStats ? statsF : storyF;
  const fallbackF = preferStats ? storyF : statsF;
  const observedAt = pickNonEmptyString(primaryF?.observed_at, fallbackF?.observed_at);
  const cause = pickNonEmptyString(primaryF?.cause, fallbackF?.cause);
  const detail = pickNonEmptyString(primaryF?.detail, fallbackF?.detail);
  const nextCheck = primaryF?.next_check ?? fallbackF?.next_check;
  return {
    ...storyTruth,
    level: mergedLevel,
    freshness: {
      ...fallbackF,
      ...primaryF,
      ...(observedAt !== undefined ? { observed_at: observedAt } : {}),
      ...(cause !== undefined ? { cause } : {}),
      ...(detail !== undefined ? { detail } : {}),
      ...(nextCheck !== undefined ? { next_check: nextCheck } : {}),
    },
  };
}

export async function fetchLiveRepositoryDetail(
  repoId: string,
): Promise<ApiResult<LiveRepoDetail>> {
  const encoded = encodeURIComponent(repoId);
  const [storyRes, statsRes] = await Promise.all([
    eshuClient.get<JsonMap>(`/api/v0/repositories/${encoded}/story`, 15000),
    eshuClient.get<JsonMap>(`/api/v0/repositories/${encoded}/stats`, 15000),
  ]);

  if (storyRes.status !== "ready" && statsRes.status !== "ready") {
    return {
      status: "degraded",
      data: null,
      truth: mergeDetailTruth(storyRes.truth, statsRes.truth),
      latencyMs: Math.max(storyRes.latencyMs, statsRes.latencyMs),
      httpStatus: storyRes.httpStatus || statsRes.httpStatus,
      errorMessage: storyRes.errorMessage ?? statsRes.errorMessage,
    };
  }

  const story = asMap(storyRes.data);
  const stats = asMap(statsRes.data);
  const sem = asMap(story.semantic_overview);
  const langCounts = asMap(sem.language_counts);
  const fwCounts = asMap(sem.framework_counts);
  const artifactCounts = asMap(sem.artifact_family_counts);
  const surfaceCounts = asMap(sem.surface_kind_counts);
  const relOverview = asMap(story.relationship_overview);
  const statsLangs = asArr(stats.languages)
    .map((l) => asStr(l))
    .filter(Boolean);
  const languages = statsLangs.length > 0 ? statsLangs : Object.keys(langCounts);
  const depOverview = asMap(story.deployment_overview);
  const workloadsArr = asArr(depOverview.workloads ?? story.workloads);
  const firstWorkload = workloadsArr[0];
  const serviceId =
    typeof firstWorkload === "string"
      ? asStr(firstWorkload) || null
      : asStr(asMap(firstWorkload).service_id || asMap(firstWorkload).id) || null;
  const apiSpecs = asNum(
    artifactCounts.openapi ||
      artifactCounts.api_spec ||
      surfaceCounts.openapi ||
      surfaceCounts.api_spec,
  );
  const graphEdges = asNum(relOverview.relationship_count, asArr(relOverview.relationships).length);
  const deliveryPaths =
    asArr(depOverview.delivery_paths).length || asArr(depOverview.delivery_family_paths).length;

  return {
    status: "ready",
    data: {
      repoId,
      summary: asStr(story.story, "Repository indexed in Eshu graph."),
      files: asNum(stats.file_count),
      entities: asNum(stats.entity_count, asNum(sem.entity_count)),
      apiSpecs,
      graphEdges,
      deliveryPaths,
      languages,
      frameworks: Object.keys(fwCounts),
      serviceId,
      workloads: asNum(depOverview.workload_count, workloadsArr.length),
    },
    truth: mergeDetailTruth(storyRes.truth, statsRes.truth),
    latencyMs: Math.max(storyRes.latencyMs, statsRes.latencyMs),
    httpStatus: 200,
  };
}

// ---------------------------------------------------------------------------
// 4. Live Security Command & CVE Correlation (/security)
// ---------------------------------------------------------------------------
export interface CveCorrelationModel {
  readonly cveId: string;
  readonly ghsaId: string;
  readonly packageLabel: string;
  readonly sources: string;
  readonly epss: string;
  readonly fixedVersions: string;
  readonly correlatesCodeAndCloud: boolean;
  readonly latencyMs: number;
  readonly affectedServiceId: string;
  readonly affectedServiceLabel: string;
  readonly codeRepos: readonly { readonly name: string; readonly detail: string }[];
  readonly providerAlert: {
    readonly provider: string;
    readonly state: string;
    readonly count: number;
  };
  readonly containers: {
    readonly count: number;
    readonly label: string;
    readonly sbomCount: number;
  };
  readonly cloudRuntime: {
    readonly source: string;
    readonly status: string;
    readonly count: number;
  };
  readonly blastRadiusHost: {
    readonly hostId: string;
    readonly riskScore: number;
    readonly account: string;
  };
  readonly missingBridges: readonly { readonly code: string; readonly explanation: string }[];
  readonly remediationCmd: string;
}

export interface FindingsUnsupportedTarget {
  readonly targetKind: string;
  readonly reason: string;
  readonly count: number;
  readonly ecosystem?: string;
}

export interface FindingsReadiness {
  readonly state: string;
  readonly freshness: string | null;
  readonly missingEvidence: readonly string[];
  readonly incompleteReasons: readonly string[];
  readonly unsupportedTargets: readonly FindingsUnsupportedTarget[];
  readonly evidenceFactsTotal: number | null;
}

export interface SecurityWorkbenchModel {
  readonly posture: {
    readonly codeTotalFindings: number;
    readonly codeAffectedExact: number;
    readonly codeRuledOut: number;
    readonly codeAffectedRepos: number;
    readonly codeAffectedPackages: number;
    readonly cloudFindingsTotal: number;
    readonly cloudBySource: {
      readonly inspector2: number;
      readonly securityhub: number;
      readonly guardduty: number;
    };
    readonly cloudExploitAvailable: number;
    readonly cloudFixAvailable: number;
    readonly toxicHostsTotalFindings: number;
    readonly toxicHostsUnique: number;
    readonly toxicHostsCritical: number;
    readonly hardcodedSecretsCount: number;
    readonly securityGroupsMatched: number;
    readonly computeTotalResources: number;
    readonly computeTotalFindings: number;
    readonly computeCriticalExploitFix: number;
    readonly computeFixBuckets: {
      readonly osUpdate: number;
      readonly kernelReboot: number;
      readonly appDepUpgrade: number;
      readonly noFixYet: number;
    };
    readonly trustedAdvisor: {
      readonly totalChecks: number;
      readonly errorChecks: number;
      readonly errorResources: number;
      readonly warningChecks: number;
      readonly warningResources: number;
    };
    readonly correlationCoverage: readonly {
      readonly label: string;
      readonly pct: number | null;
      readonly detail: string;
      readonly tone: "emerald" | "amber" | "rose";
    }[];
  };
  readonly topActions: readonly {
    readonly rank: number;
    readonly actionId: string;
    readonly category: string;
    readonly score: number;
    readonly tone: "rose" | "amber" | "cyan";
    readonly impactText: string;
    readonly title: string;
  }[];
  readonly findings: readonly {
    readonly id: string;
    readonly cveId: string;
    readonly ghsaId: string;
    readonly packageName: string;
    readonly ecosystem: string;
    readonly observedVersion: string;
    readonly cvss: number;
    readonly severity: "critical" | "high" | "medium";
    readonly impactStatus: "affected_exact" | "ruled_out";
    readonly directDependency: boolean;
    readonly exploitAvailable: boolean;
    readonly fixAvailable: boolean;
    readonly repoSlug: string;
    readonly serviceName: string;
    readonly remediation: string;
    readonly correlatesCodeAndCloud: boolean;
  }[];
  readonly findingsReadiness?: FindingsReadiness | null;
  readonly findingsStatus?: "ready" | "degraded";
  readonly findingsError?: string | null;
  readonly cveCorrelations: readonly CveCorrelationModel[];
  readonly toxicHosts: readonly {
    readonly uid: string;
    readonly ruleId: string;
    readonly severity: string;
    readonly riskScore: number;
    readonly factorCount: number;
    readonly host: string;
    readonly account: string;
    readonly region: string;
    readonly profile: string;
  }[];
  readonly secretsAndCodeql: readonly {
    readonly id: string;
    readonly kind: string;
    readonly tool: string;
    readonly ruleId: string;
    readonly severity: string;
    readonly repoSlug: string;
    readonly filePath: string;
    readonly line: number;
    readonly meta: string;
  }[];
  readonly securityGroups: readonly {
    readonly id: string;
    readonly name: string;
    readonly account: string;
    readonly region: string;
    readonly attachedEnis: number;
    readonly internetIngress: number;
    readonly internetEgress: number;
    readonly riskFlags: number;
  }[];
}

export interface LiveSecurityBundle {
  readonly model: SecurityWorkbenchModel;
  readonly warnings: readonly string[];
}

function pctTone(pct: number | null): "emerald" | "amber" | "rose" {
  if (pct === null) return "amber";
  if (pct >= 80) return "emerald";
  if (pct >= 15) return "amber";
  return "rose";
}

function formatRatioDetail(num: number | null, denom: number | null, fallback: string): string {
  if (num !== null && denom !== null && denom > 0) {
    return `${num.toLocaleString()} / ${denom.toLocaleString()}`;
  }
  return fallback;
}

function buildCorrelationCoverage(cov: JsonMap): readonly {
  readonly label: string;
  readonly pct: number | null;
  readonly detail: string;
  readonly tone: "emerald" | "amber" | "rose";
}[] {
  const covObs = asMap(cov.observed_counts);
  const ociPct = asOptNum(cov.oci_labeled_pct);
  const iacPct = asOptNum(cov.iac_owned_pct);
  const k8sPct = asOptNum(cov.k8s_workload_linked_pct);
  const sbomPct = asOptNum(cov.sbom_coverage_pct);
  const depPct = asOptNum(cov.dependabot_matched_pct);

  const ociNum = asOptNum(covObs.container_images_exact_digest ?? covObs.oci_labeled);
  const ociDen = asOptNum(covObs.container_images_total ?? covObs.container_images);
  const iacNum = asOptNum(covObs.cloud_resources_iac_owned ?? covObs.iac_owned);
  const iacDen = asOptNum(covObs.cloud_resources_total ?? covObs.cloud_resources);
  const k8sNum = asOptNum(covObs.k8s_workloads_linked ?? covObs.k8s_linked);
  const k8sDen = asOptNum(covObs.k8s_workloads_total ?? covObs.k8s_workloads);
  const sbomNum = asOptNum(covObs.sbom_attached_distinct_digests ?? covObs.sbom_attached);
  const depNum = asOptNum(covObs.security_alerts_matched);
  const depDen = asOptNum(covObs.security_alerts_total);

  return [
    {
      label: "OCI Image Digests",
      pct: ociPct,
      detail: ociPct !== null ? formatRatioDetail(ociNum, ociDen, "Observed") : "Not observed",
      tone: pctTone(ociPct),
    },
    {
      label: "Cloud → IaC Owned",
      pct: iacPct,
      detail: iacPct !== null ? formatRatioDetail(iacNum, iacDen, "Observed") : "Not observed",
      tone: pctTone(iacPct),
    },
    {
      label: "K8s Workloads Linked",
      pct: k8sPct,
      detail: k8sPct !== null ? formatRatioDetail(k8sNum, k8sDen, "Observed") : "Not observed",
      tone: pctTone(k8sPct),
    },
    {
      label: "SBOM Attestations",
      pct: sbomPct,
      detail:
        sbomPct !== null
          ? sbomNum !== null
            ? `${sbomNum.toLocaleString()} attached`
            : "Observed"
          : "Not observed",
      tone: pctTone(sbomPct),
    },
    {
      label: "Dependabot Reconciled",
      pct: depPct,
      detail:
        depPct !== null
          ? formatRatioDetail(depNum, depDen, `${depPct.toFixed(1)}% reconciled`)
          : "Degraded · pending reconciliation",
      tone: pctTone(depPct),
    },
  ];
}

function parseFindingsReadiness(raw: unknown): FindingsReadiness | null {
  const r = asMap(raw);
  const state = asStr(r.readiness_state || r.state);
  if (!state) return null;

  const missingEvidence = [
    ...new Set(
      asArr(r.missing_evidence)
        .map((x) => asStr(x))
        .filter(Boolean),
    ),
  ];
  const incompleteReasons = [
    ...new Set(
      [...asArr(r.incomplete_reasons), ...asArr(r.reasons)].map((x) => asStr(x)).filter(Boolean),
    ),
  ];
  const unsupportedTargets: FindingsUnsupportedTarget[] = asArr(r.unsupported_targets)
    .map((item) => {
      const m = asMap(item);
      const targetKind = asStr(m.target_kind);
      const reason = asStr(m.reason);
      if (!targetKind && !reason) return null;
      const eco = asStr(m.ecosystem);
      return {
        targetKind: targetKind || "target",
        reason: reason || "unsupported",
        count: Math.max(1, asNum(m.count, 1)),
        ...(eco ? { ecosystem: eco } : {}),
      };
    })
    .filter((x): x is FindingsUnsupportedTarget => x !== null);

  const counts = asMap(r.counts);
  return {
    state,
    freshness: asStr(r.freshness) || null,
    missingEvidence,
    incompleteReasons,
    unsupportedTargets,
    evidenceFactsTotal: asOptNum(counts.evidence_facts_total),
  };
}

export async function fetchLiveSecurityWorkbench(): Promise<ApiResult<LiveSecurityBundle>> {
  const started = performance.now();
  const [
    postureRes,
    actionsRes,
    computeRes,
    findingsRes,
    toxicRes,
    codeScanRes,
    secretScanRes,
    sgRes,
    taRes,
  ] = await Promise.all([
    eshuClient.get<JsonMap>("/api/v0/security/posture", 20000),
    eshuClient.get<JsonMap>("/api/v0/security/remediation/top-actions?limit=25", 15000),
    eshuClient.get<JsonMap>("/api/v0/security/compute-posture/summary", 15000),
    eshuClient.get<JsonMap>(
      "/api/v0/supply-chain/impact/findings?impact_status=affected_exact&limit=50",
      15000,
    ),
    eshuClient.get<JsonMap>("/api/v0/security/toxic-combinations?limit=30", 15000),
    eshuClient.get<JsonMap>("/api/v0/supply-chain/code-scanning/alerts?limit=30", 12000),
    eshuClient.get<JsonMap>("/api/v0/supply-chain/secret-scanning/alerts?limit=30", 12000),
    eshuClient.get<JsonMap>("/api/v0/security/network/security-groups?limit=30", 12000),
    eshuClient.get<JsonMap>("/api/v0/security/trusted-advisor/checks/summary", 12000),
  ]);

  const warnings: string[] = [];
  const track = (label: string, r: ApiResult<JsonMap>) => {
    if (r.status !== "ready") {
      warnings.push(`${label}: ${r.errorMessage ?? `HTTP ${r.httpStatus}`}`);
    }
  };
  track("security/posture", postureRes);
  track("remediation/top-actions", actionsRes);
  track("compute-posture/summary", computeRes);
  track("supply-chain/impact/findings", findingsRes);
  track("security/toxic-combinations", toxicRes);
  track("security/network/security-groups", sgRes);

  const readyAny = [postureRes, actionsRes, computeRes, findingsRes, toxicRes, sgRes].some(
    (r) => r.status === "ready",
  );
  if (!readyAny) {
    return {
      status: "degraded",
      data: null,
      truth: postureRes.truth,
      latencyMs: Math.round(performance.now() - started),
      httpStatus: postureRes.httpStatus,
      errorMessage: postureRes.errorMessage ?? "Security API endpoints unavailable",
    };
  }

  const p = asMap(postureRes.data);
  const codeSc = asMap(p.code_supply_chain);
  const cloudF = asMap(p.cloud_findings);
  const cloudSrc = asMap(cloudF.by_source_service);
  const toxicP = asMap(p.toxic_hosts);
  const toxicSev = asMap(toxicP.by_severity);
  const secretsP = asMap(p.hardcoded_secrets);
  const cov = asMap(p.correlation_coverage);

  const compTotals = asMap(asMap(computeRes.data).totals);
  const taSummary = asMap(asMap(taRes.data).summary);
  const sgData = asMap(sgRes.data);

  const codeTotal = asNum(codeSc.total_findings);
  const codeAffected = asNum(codeSc.affected_findings);

  const correlationCoverage = buildCorrelationCoverage(cov);

  const topActions = asArr(asMap(actionsRes.data).actions).map((item, idx) => {
    const m = asMap(item);
    const score = asNum(m.score);
    const tone: "rose" | "amber" | "cyan" = score >= 500 ? "rose" : score >= 100 ? "amber" : "cyan";
    const parts: string[] = [];
    if (asNum(m.affected_toxic_hosts) > 0)
      parts.push(`${asNum(m.affected_toxic_hosts)} toxic hosts`);
    if (asNum(m.affected_cloud_findings) > 0)
      parts.push(`${asNum(m.affected_cloud_findings)} cloud`);
    if (asNum(m.affected_code_repos) > 0) parts.push(`${asNum(m.affected_code_repos)} repos`);
    return {
      rank: asNum(m.rank, idx + 1),
      actionId: asStr(m.action_id, `action-${idx + 1}`),
      category: asStr(m.category, "Remediation"),
      score,
      tone,
      impactText: parts.join(" · ") || asStr(m.recommended_fix, "Review action"),
      title: asStr(m.title || m.recommended_fix, "Security remediation action"),
    };
  });

  const findingsData = asMap(findingsRes.data);
  const findingsStatus: "ready" | "degraded" = findingsRes.status;
  const findingsError =
    findingsRes.status === "ready"
      ? null
      : (findingsRes.errorMessage ??
        (findingsRes.httpStatus ? `HTTP ${findingsRes.httpStatus}` : "request failed"));
  const findingsReadiness =
    findingsRes.status === "ready" ? parseFindingsReadiness(findingsData.readiness) : null;

  const findings = asArr(findingsData.findings).map((item, idx) => {
    const m = asMap(item);
    const rem = asMap(m.remediation);
    const prov = asMap(m.provenance);
    const runtimeCtx = asMap(m.runtime_context);
    const sevRaw = asStr(
      m.priority_bucket || prov.selected_severity_label || m.severity,
      "medium",
    ).toLowerCase();
    const severity: "critical" | "high" | "medium" = sevRaw.includes("critical")
      ? "critical"
      : sevRaw.includes("high")
        ? "high"
        : "medium";
    const impactStatus: "affected_exact" | "ruled_out" =
      asStr(m.impact_status) === "ruled_out" ? "ruled_out" : "affected_exact";
    const cveId = asStr(m.cve_id || m.advisory_id, `FINDING-${idx + 1}`);
    const fixed = asStr(rem.first_patched_version || m.first_patched_version || m.fixed_version);
    const parentPkg = asStr(rem.parent_package || m.parent_package);
    const serviceFromArr = asStr(asArr(m.service_ids)[0] ?? asArr(runtimeCtx.service_ids)[0]);
    return {
      id: asStr(m.finding_id, `finding-${idx + 1}`),
      cveId,
      ghsaId: asStr(m.ghsa_id || m.advisory_id, cveId),
      packageName: asStr(m.package_name || m.package_id, "package"),
      ecosystem: asStr(m.ecosystem, "unknown"),
      observedVersion: asStr(m.observed_version, "—"),
      cvss: asNum(m.cvss_score),
      severity,
      impactStatus,
      directDependency: asBool(m.direct_dependency),
      exploitAvailable: asBool(m.known_exploited) || asBool(m.exploit_available) || asBool(m.kev),
      fixAvailable: fixed !== "" || asBool(m.fix_available),
      repoSlug: asStr(m.repository_name || m.repository_id, "—"),
      serviceName: asStr(
        serviceFromArr || m.service_name || m.service_id || m.repository_name,
        "unattributed",
      ),
      remediation: parentPkg
        ? `Upgrade parent ${parentPkg}${fixed ? ` → ${fixed}` : ""}`
        : fixed
          ? `Upgrade to ${fixed}`
          : "Review advisory",
      correlatesCodeAndCloud: asBool(m.correlates_code_and_cloud),
    };
  });

  const toxicHosts = asArr(asMap(toxicRes.data).findings).map((item, idx) => {
    const m = asMap(item);
    const host = asMap(m.host);
    return {
      uid: asStr(m.uid, `toxic-${idx + 1}`),
      ruleId: asStr(m.rule_id || m.title, "toxic_combination"),
      severity: asStr(m.severity, "high"),
      riskScore: asNum(m.risk_score),
      factorCount: asNum(m.factor_count, asArr(m.factors).length),
      host: asStr(
        host.resource_id ||
          host.name ||
          host.uid ||
          m.host_id ||
          m.resource_id ||
          m.instance_id ||
          m.title,
        `host-${idx + 1}`,
      ),
      account: asStr(host.account_name || host.account_id || m.account_name || m.account_id, "—"),
      region: asStr(host.region || m.region, "—"),
      profile: asStr(host.instance_profile || m.iam_profile || m.instance_profile, "—"),
    };
  });

  const codeAlerts = asArr(asMap(codeScanRes.data).alerts).map((item, idx) => {
    const m = asMap(item);
    return {
      id: asStr(m.alert_key || m.fact_id, `codeql-${idx + 1}`),
      kind: "CodeQL",
      tool: asStr(m.tool_name || m.provider, "Code Scanning"),
      ruleId: asStr(m.rule_id || m.rule_name, "code-scanning"),
      severity: asStr(m.severity, "MEDIUM").toUpperCase(),
      repoSlug: asStr(m.repository_name || m.repository_id, "—"),
      filePath: asStr(m.file_path || m.path, "—"),
      line: asNum(m.start_line || m.line),
      meta: `${asStr(m.state, "open")} · ${asStr(m.provider, "github")}`,
    };
  });

  const secretAlerts = asArr(asMap(secretScanRes.data).alerts).map((item, idx) => {
    const m = asMap(item);
    return {
      id: asStr(m.alert_key || m.fact_id, `secret-${idx + 1}`),
      kind: "Secret Scanning",
      tool: asStr(m.provider, "Secret Scanning"),
      ruleId: asStr(m.secret_type || m.secret_type_display_name, "secret"),
      severity: "HIGH",
      repoSlug: asStr(m.repository_name || m.repository_id, "—"),
      filePath: asStr(m.file_path || m.path, "metadata_only"),
      line: asNum(m.start_line || m.line),
      meta: `validity: ${asStr(m.validity, "unknown")} · ${asStr(m.state, "open")}`,
    };
  });

  const securityGroups = asArr(sgData.security_groups).map((item, idx) => {
    const m = asMap(item);
    return {
      id: asStr(m.resource_id || m.uid, `sg-${idx + 1}`),
      name: asStr(m.name || m.resource_id, "security-group"),
      account: asStr(m.account_name || m.account_id, "—"),
      region: asStr(m.region, "—"),
      attachedEnis: asNum(m.attached_eni_count || m.attached_enis),
      internetIngress: asNum(m.internet_ingress_count),
      internetEgress: asNum(m.internet_egress_count),
      riskFlags: asArr(m.risk_flags).length,
    };
  });

  const model: SecurityWorkbenchModel = {
    posture: {
      codeTotalFindings: codeTotal,
      codeAffectedExact: codeAffected,
      codeRuledOut: Math.max(0, codeTotal - codeAffected),
      codeAffectedRepos: asNum(codeSc.affected_repos),
      codeAffectedPackages: asNum(codeSc.affected_packages),
      cloudFindingsTotal: asNum(cloudF.total_findings),
      cloudBySource: {
        inspector2: asNum(cloudSrc.inspector2 || cloudSrc.aws_inspector2),
        securityhub: asNum(cloudSrc.securityhub || cloudSrc.aws_securityhub),
        guardduty: asNum(cloudSrc.guardduty || cloudSrc.aws_guardduty),
      },
      cloudExploitAvailable: asNum(cloudF.exploit_available),
      cloudFixAvailable: asNum(cloudF.fix_available),
      toxicHostsTotalFindings: asNum(toxicP.total_findings, toxicHosts.length),
      toxicHostsUnique: asNum(toxicP.unique_hosts, toxicHosts.length),
      toxicHostsCritical: asNum(toxicSev.critical),
      hardcodedSecretsCount: asNum(secretsP.candidate_count, secretAlerts.length),
      securityGroupsMatched: asNum(sgData.total_matched, securityGroups.length),
      computeTotalResources: asNum(compTotals.total_resources),
      computeTotalFindings: asNum(compTotals.total_findings_count),
      computeCriticalExploitFix: asNum(compTotals.critical_with_exploit_and_fix_count),
      computeFixBuckets: {
        osUpdate: asNum(compTotals.fix_os_update),
        kernelReboot: asNum(compTotals.fix_kernel_reboot),
        appDepUpgrade: asNum(compTotals.fix_app_dep),
        noFixYet: asNum(compTotals.no_fix_yet),
      },
      trustedAdvisor: {
        totalChecks: asNum(taSummary.total_checks),
        errorChecks: asNum(taSummary.error_checks),
        errorResources: asNum(taSummary.error_resources),
        warningChecks: asNum(taSummary.warning_checks),
        warningResources: asNum(taSummary.warning_resources),
      },
      correlationCoverage,
    },
    topActions,
    findings,
    findingsReadiness,
    findingsStatus,
    findingsError,
    cveCorrelations: [],
    toxicHosts,
    secretsAndCodeql: [...secretAlerts, ...codeAlerts],
    securityGroups,
  };

  return {
    status: "ready",
    data: { model, warnings },
    truth: postureRes.truth,
    latencyMs: Math.round(performance.now() - started),
    httpStatus: 200,
  };
}

export async function fetchLiveCveCorrelation(
  cveId: string,
): Promise<ApiResult<CveCorrelationModel>> {
  const cleanId = cveId.trim();
  const res = await eshuClient.get<JsonMap>(
    `/api/v0/security/cve/${encodeURIComponent(cleanId)}/correlation`,
    20000,
  );
  if (res.status !== "ready" || !res.data) {
    return { ...res, data: null };
  }

  const d = asMap(res.data);
  const vuln = asMap(d.vulnerability);
  const sum = asMap(d.summary);
  const containers = asMap(d.containers_and_sboms);
  const codeImpact = asArr(d.code_impact);
  const alerts = asArr(d.security_alerts);
  const cloudRuntime = asArr(d.cloud_runtime);
  const blastRadius = asArr(d.blast_radius);
  const missingBridges = asArr(d.missing_bridges);

  const firstCode = asMap(codeImpact[0]);
  const firstAlert = asMap(alerts[0]);
  const firstCloud = asMap(cloudRuntime[0]);
  const firstHost = asMap(blastRadius[0]);

  const epssScore = asOptNum(vuln.epss_score);
  const epssPct = asOptNum(vuln.epss_percentile);
  const epssLabel =
    epssScore !== null
      ? `${(epssScore * 100).toFixed(2)}%${epssPct !== null ? ` (${(epssPct * 100).toFixed(1)}th pct)` : ""}`
      : "Not observed";

  const fixedVersionsArr = asArr(vuln.fixed_versions)
    .map((v) => asStr(v))
    .filter(Boolean);

  return {
    ...res,
    data: {
      cveId: asStr(d.cve_id, cleanId),
      ghsaId: asStr(vuln.ghsa_id || vuln.advisory_id, cleanId),
      packageLabel: asStr(vuln.package_name || firstCode.package_name, "Vulnerability correlation"),
      sources:
        asArr(vuln.sources)
          .map((s) => asStr(s))
          .filter(Boolean)
          .join(", ") || "Eshu vulnerability graph",
      epss: epssLabel,
      fixedVersions: fixedVersionsArr.join(" / ") || asStr(vuln.fixed_version, "See advisory"),
      correlatesCodeAndCloud: asBool(sum.correlates_code_and_cloud),
      latencyMs: res.latencyMs,
      affectedServiceId: asStr(firstCode.service_id || firstCode.workload_id),
      affectedServiceLabel: asStr(firstCode.service_name || firstCode.repository_name, "service"),
      codeRepos: codeImpact.slice(0, 8).map((item) => {
        const m = asMap(item);
        return {
          name: asStr(m.repository_name || m.repo_name || m.repository_id, "repository"),
          detail: asStr(m.manifest_path || m.package_name || m.impact_status, "Observed in code"),
        };
      }),
      providerAlert: {
        provider: asStr(firstAlert.provider, "Provider Alert"),
        state: asStr(firstAlert.state, alerts.length > 0 ? "Open" : "None"),
        count: asNum(sum.alerts_count, alerts.length),
      },
      containers: {
        count: asNum(sum.container_images_count, asArr(containers.container_images).length),
        label: `${asNum(sum.container_images_count, asArr(containers.container_images).length)} OCI Images`,
        sbomCount: asNum(sum.sbom_attachments_count, asArr(containers.sbom_attachments).length),
      },
      cloudRuntime: {
        source: asStr(firstCloud.source_service || firstCloud.provider, "Cloud Runtime"),
        status:
          asNum(sum.cloud_findings_count, cloudRuntime.length) > 0 ? "Active" : "Not observed",
        count: asNum(sum.cloud_findings_count, cloudRuntime.length),
      },
      blastRadiusHost: (() => {
        const nestedHost = asMap(firstHost.host);
        return {
          hostId: asStr(
            nestedHost.resource_id ||
              nestedHost.name ||
              nestedHost.uid ||
              firstHost.host_id ||
              firstHost.resource_id ||
              firstHost.uid ||
              firstHost.name ||
              firstHost.account_name ||
              firstHost.account_id,
            "No host finding",
          ),
          riskScore: asNum(firstHost.risk_score),
          account: asStr(
            nestedHost.account_name ||
              nestedHost.account_id ||
              firstHost.account_name ||
              firstHost.account_id,
            "—",
          ),
        };
      })(),
      missingBridges: missingBridges.map((item) => {
        const m = asMap(item);
        return {
          code: asStr(m.code, "missing_bridge"),
          explanation: asStr(m.detail, "Bridge evidence not observed in graph."),
        };
      }),
      remediationCmd:
        fixedVersionsArr.length > 0
          ? `Upgrade affected package to >= ${fixedVersionsArr[0]} and rebuild artifacts`
          : `Inspect ${cleanId} advisory and patch affected dependencies`,
    },
  };
}

// ---------------------------------------------------------------------------
// 5. Live Infra, Containers & Kubernetes (/infra)
// ---------------------------------------------------------------------------
export interface InfraWorkbenchModel {
  readonly totalK8sObjects: number;
  readonly totalKinds: number;
  readonly totalNodes: number;
  readonly totalImages: number;
  readonly exactDigestImages: number;
  readonly ociSourceLabeledImages: number;
  readonly argocdAppSets: number;
  readonly argocdApps: number;
  readonly gitopsSynced: number;
  readonly sbomCoveragePct: number;
  readonly clusters: readonly {
    readonly id: string;
    readonly label: string;
    readonly count: number;
  }[];
  readonly kinds: readonly { readonly kind: string; readonly count: number }[];
  readonly workloads: readonly {
    readonly id: string;
    readonly name: string;
    readonly kind: string;
    readonly namespace: string;
    readonly cluster: string;
    readonly status: string;
    readonly tone: "proven" | "cyan";
    readonly linkage: string;
    readonly gitCommit: string;
    readonly digest: string;
    readonly serviceId: string | null;
    readonly sbomObserved: boolean;
  }[];
  readonly cloudResources: readonly {
    readonly name: string;
    readonly provider: string;
    readonly type: string;
    readonly account: string;
    readonly region: string;
    readonly iacRepo: string;
    readonly drift: string;
  }[];
  readonly driftDiff: readonly { readonly sign: string; readonly text: string }[];
}

export interface LiveInfraBundle {
  readonly model: InfraWorkbenchModel;
  readonly replatformingSummary: {
    readonly totalResources: number;
    readonly managedByIac: number;
    readonly iacCoveragePct: number;
    readonly rogueActionable: number;
    readonly targetCloud: string;
  };
  readonly warnings: readonly string[];
}

export async function fetchLiveInfraWorkbench(): Promise<ApiResult<LiveInfraBundle>> {
  const started = performance.now();
  const [clustersRes, kindsRes, resourcesRes, imagesRes, cloudRes, replatformRes] =
    await Promise.all([
      eshuClient.get<JsonMap>(
        "/api/v0/kubernetes/resources/summary?group_by=cluster&limit=20",
        15000,
      ),
      eshuClient.get<JsonMap>("/api/v0/kubernetes/resources/summary?group_by=kind&limit=30", 15000),
      eshuClient.get<JsonMap>("/api/v0/kubernetes/resources?limit=60", 15000),
      eshuClient.get<JsonMap>("/api/v0/images?limit=40", 15000),
      eshuClient.get<JsonMap>(
        "/api/v0/cloud/resources/summary?group_by=resource_type&limit=20",
        15000,
      ),
      eshuClient.get<JsonMap>("/api/v0/replatforming/posture", 15000),
    ]);

  const warnings: string[] = [];
  if (clustersRes.status !== "ready")
    warnings.push("kubernetes/resources/summary (clusters) unavailable");
  if (resourcesRes.status !== "ready") warnings.push("kubernetes/resources unavailable");
  if (imagesRes.status !== "ready") warnings.push("images unavailable");
  if (replatformRes.status !== "ready") warnings.push("replatforming/posture unavailable");

  const readyAny = [clustersRes, kindsRes, resourcesRes, imagesRes, cloudRes, replatformRes].some(
    (r) => r.status === "ready",
  );
  if (!readyAny) {
    return {
      status: "degraded",
      data: null,
      truth: clustersRes.truth,
      latencyMs: Math.round(performance.now() - started),
      httpStatus: clustersRes.httpStatus,
      errorMessage: clustersRes.errorMessage ?? "Infrastructure API endpoints unavailable",
    };
  }

  const cData = asMap(clustersRes.data);
  const kData = asMap(kindsRes.data);
  const rData = asMap(resourcesRes.data);
  const iData = asMap(imagesRes.data);
  const cloudData = asMap(cloudRes.data);
  const repData = asMap(replatformRes.data);
  const repSummary = asMap(repData.summary);

  const totalK8s = asNum(cData.total_objects, asNum(kData.total_objects));
  const clusterBuckets = asArr(cData.buckets).map((item) => {
    const m = asMap(item);
    const id = asStr(m.value, "unknown");
    return { id, label: id, count: asNum(m.count) };
  });
  const kindBuckets = asArr(kData.buckets).map((item) => {
    const m = asMap(item);
    return { kind: asStr(m.value, "Object"), count: asNum(m.count) };
  });

  const findKind = (name: string) =>
    kindBuckets.find((k) => k.kind.toLowerCase() === name.toLowerCase())?.count ?? 0;

  const k8sWorkloads = asArr(rData.resources).map((item, idx) => {
    const m = asMap(item);
    const desired = asOptNum(m.desired_replicas);
    const ready = asOptNum(m.ready_replicas);
    const phase = asStr(m.pod_phase);
    const status =
      desired !== null && ready !== null ? `${ready} / ${desired} ready` : phase || "Observed";
    const healthy =
      (desired !== null && ready === desired) || phase === "Running" || status === "Observed";
    const tone: "proven" | "cyan" = healthy ? "proven" : "cyan";
    return {
      id: asStr(m.object_id, `k8s-${idx + 1}`),
      name: asStr(m.name, `object-${idx + 1}`),
      kind: asStr(m.kind, "Workload"),
      namespace: asStr(m.namespace, "default"),
      cluster: asStr(m.cluster_id, "unknown"),
      status,
      tone,
      linkage: asStr(m.api_version, "kubernetes"),
      gitCommit: "—",
      digest: "—",
      serviceId: null as string | null,
      sbomObserved: false,
    };
  });

  const imageWorkloads = asArr(iData.images)
    .slice(0, 15)
    .map((item, idx) => {
      const m = asMap(item);
      const digest = asStr(m.digest, "—");
      return {
        id: asStr(m.id, `img-${idx + 1}`),
        name: asStr(m.repository || m.name, `image-${idx + 1}`),
        kind: "OCI Image",
        namespace: asStr(m.registry, "registry"),
        cluster: clusterBuckets[0]?.id ?? "all",
        status: asStr(m.tag, "digest"),
        tone: "cyan" as const,
        linkage: digest.length > 22 ? `${digest.slice(0, 22)}…` : digest,
        gitCommit: "—",
        digest,
        serviceId: null as string | null,
        sbomObserved: false,
      };
    });

  const cloudResources = asArr(cloudData.groups).map((item) => {
    const m = asMap(item);
    const key = asStr(m.key, "CloudResource");
    const lowerKey = key.toLowerCase();
    const provider = lowerKey.startsWith("aws")
      ? "aws"
      : lowerKey.startsWith("gcp") || lowerKey.startsWith("google")
        ? "gcp"
        : lowerKey.startsWith("cloudflare")
          ? "cloudflare"
          : lowerKey.startsWith("github")
            ? "github"
            : lowerKey.startsWith("k8s") || lowerKey.startsWith("kubernetes")
              ? "kubernetes"
              : "cloud";
    return {
      name: `${key} (${asNum(m.count).toLocaleString()})`,
      provider,
      type: key,
      account: "observed",
      region: "multi-region",
      iacRepo: "—",
      drift: "Observed",
    };
  });

  const totalImages = asNum(asMap(iData.pagination).total_count, asArr(iData.images).length);

  const model: InfraWorkbenchModel = {
    totalK8sObjects: totalK8s,
    totalKinds: asNum(kData.total_buckets, kindBuckets.length),
    totalNodes: findKind("Node"),
    totalImages,
    exactDigestImages: asArr(iData.images).filter((x) => asStr(asMap(x).digest) !== "").length,
    ociSourceLabeledImages: 0,
    argocdAppSets: findKind("ApplicationSet"),
    argocdApps: findKind("Application"),
    gitopsSynced: findKind("Deployment"),
    sbomCoveragePct: 0,
    clusters: [{ id: "all", label: "All Clusters", count: totalK8s }, ...clusterBuckets],
    kinds: kindBuckets.slice(0, 12),
    workloads: [...k8sWorkloads, ...imageWorkloads],
    cloudResources,
    driftDiff: [],
  };

  return {
    status: "ready",
    data: {
      model,
      replatformingSummary: {
        totalResources: asNum(repSummary.total_cloud_resources, asNum(cloudData.total)),
        managedByIac: asNum(repSummary.managed_by_iac),
        iacCoveragePct: asNum(repSummary.iac_coverage_percent),
        rogueActionable: asNum(repSummary.rogue_actionable_count),
        targetCloud: asStr(repData.target_cloud, "gcp"),
      },
      warnings,
    },
    truth: clustersRes.truth ?? replatformRes.truth,
    latencyMs: Math.round(performance.now() - started),
    httpStatus: 200,
  };
}

// ---------------------------------------------------------------------------
// 6. Live System, Operations & On-Call (/system)
// ---------------------------------------------------------------------------
export interface SystemOpsModel {
  readonly collectorsTotal: number;
  readonly collectorsFresh: number;
  readonly collectorsCatchingUp: number;
  readonly collectorsStalled: number;
  readonly queueOutstanding: number;
  readonly queueInFlight: number;
  readonly queueDeadLetter: number;
  readonly graphNodes: number;
  readonly graphEdges: number;
  readonly apiSloPct: number;
  readonly changedSince: readonly {
    readonly service: string;
    readonly version: string;
    readonly env: string;
    readonly commit: string;
    readonly build: string;
    readonly rollout: string;
  }[];
  readonly observabilityMatrix: readonly {
    readonly service: string;
    readonly prometheus: boolean;
    readonly loki: boolean;
    readonly tempo: boolean;
    readonly dashboards: number;
    readonly alerts: number;
  }[];
  readonly collectors: readonly {
    readonly id?: string;
    readonly name: string;
    readonly scope?: string;
    readonly promotion: string;
    readonly freshness: string;
    readonly backlog: number;
    readonly status: string;
  }[];
  readonly authProviders: readonly {
    readonly name: string;
    readonly detail: string;
    readonly state: string;
    readonly tone: "proven" | "cyan" | "warn";
  }[];
}

export interface LiveSystemBundle {
  readonly model: SystemOpsModel;
  readonly onCallRows: readonly OnCallResponder[];
  readonly asOf: string;
  readonly completenessState: string;
  readonly activeWorkSource: string;
  readonly overdueClaims: number;
  readonly warnings: readonly string[];
}

export async function fetchLiveSystemWorkbench(): Promise<ApiResult<LiveSystemBundle>> {
  const started = performance.now();
  const [opsRes, readinessRes, oncallRes, providersRes, overviewRes] = await Promise.all([
    eshuClient.get<JsonMap>("/api/v0/status/operations?limit=50", 15000),
    eshuClient.get<JsonMap>("/api/v0/status/collector-readiness?limit=50", 15000),
    eshuClient.get<JsonMap>("/api/v0/incidents/oncall?limit=50", 12000),
    eshuClient.get<JsonMap>("/api/v0/auth/providers", 10000),
    eshuClient.get<JsonMap>("/api/v0/ecosystem/overview", 10000),
  ]);

  const warnings: string[] = [];
  if (opsRes.status !== "ready") warnings.push("status/operations unavailable");
  if (readinessRes.status !== "ready") warnings.push("status/collector-readiness unavailable");
  if (oncallRes.status !== "ready") warnings.push("incidents/oncall unavailable");

  const readyAny = [opsRes, readinessRes, oncallRes].some((r) => r.status === "ready");
  if (!readyAny) {
    return {
      status: "degraded",
      data: null,
      truth: opsRes.truth,
      latencyMs: Math.round(performance.now() - started),
      httpStatus: opsRes.httpStatus,
      errorMessage: opsRes.errorMessage ?? "System operations endpoints unavailable",
    };
  }

  const ops = asMap(opsRes.data);
  const queue = asMap(ops.queue);
  const readinessArr = asArr(asMap(readinessRes.data).readiness);
  const opsCollectors = asArr(ops.collectors);

  const collectorRows = (readinessArr.length > 0 ? readinessArr : opsCollectors).map(
    (item, idx) => {
      const m = asMap(item);
      const health = asStr(m.health || m.status_category, "unknown").toLowerCase();
      const status =
        health === "healthy" || health === "live" || health === "fresh"
          ? "Healthy"
          : health === "degraded" || health === "stalled" || health === "dead_letter"
            ? "Dead-Letter"
            : "Catching Up";
      const displayName = asStr(
        m.display_name || m.collector_kind || m.instance_id,
        `collector-${idx + 1}`,
      );
      const instanceId = asStr(m.instance_id || m.collector_kind);
      return {
        id: `${instanceId || displayName}-${idx}`,
        name: displayName,
        scope: instanceId && instanceId !== displayName ? instanceId : undefined,
        promotion: asStr(m.promotion_state || m.runtime_category || m.mode, "Active"),
        freshness: asStr(m.last_proof_at || m.last_observed_at || m.updated_at, "—"),
        backlog: asNum(m.observation_count),
        status,
      };
    },
  );

  const collectorsFresh = collectorRows.filter((c) => c.status === "Healthy").length;
  const collectorsStalled = collectorRows.filter((c) => c.status === "Dead-Letter").length;
  const collectorsCatchingUp = collectorRows.length - collectorsFresh - collectorsStalled;

  const onCallRows: OnCallResponder[] = [];
  for (const schedRaw of asArr(asMap(oncallRes.data).schedules)) {
    const s = asMap(schedRaw);
    const scheduleName = asStr(s.name, "On-Call Schedule");
    const defaultPolicy = asStr(asArr(s.escalation_policy_ids)[0], asStr(s.provider, "EP"));
    for (const ocRaw of asArr(s.current_on_calls)) {
      const oc = asMap(ocRaw);
      const responder = asStr(oc.display_name || oc.user_name || oc.user_id, "Unassigned");
      const rawLevel = asNum(oc.escalation_level, 1);
      onCallRows.push({
        schedule: scheduleName,
        policy: asStr(oc.escalation_policy_id, defaultPolicy),
        level: `L${rawLevel}`,
        responder,
        untilIso: asStr(oc.end || oc.ends_at, new Date(Date.now() + 86_400_000).toISOString()),
      });
    }
  }

  const providersRaw = asArr(asMap(providersRes.data).providers ?? providersRes.data);
  const authProviders: SystemOpsModel["authProviders"] = [
    ...providersRaw.map((item) => {
      const m = asMap(item);
      const kind = asStr(m.provider_kind || m.kind, "sso").toUpperCase();
      return {
        name: asStr(m.display_label || m.display_name || kind),
        detail: `${kind} · Browser Session SSO`,
        state: "Configured",
        tone: "proven" as const,
      };
    }),
    {
      name: "Local Admin",
      detail: "Break-glass · CSRF session",
      state: "Enabled",
      tone: "warn" as const,
    },
  ];

  const ov = asMap(overviewRes.data);
  const model: SystemOpsModel = {
    collectorsTotal: collectorRows.length,
    collectorsFresh,
    collectorsCatchingUp,
    collectorsStalled,
    queueOutstanding: asNum(queue.outstanding),
    queueInFlight: asNum(queue.in_flight),
    queueDeadLetter: asNum(queue.dead_letter),
    graphNodes: asNum(ov.workload_count) + asNum(ov.repo_count) + asNum(ov.instance_count),
    graphEdges: asNum(queue.succeeded),
    apiSloPct: 100,
    changedSince: [],
    observabilityMatrix: [],
    collectors: collectorRows,
    authProviders,
  };

  return {
    status: "ready",
    data: {
      model,
      onCallRows,
      asOf: asStr(ops.as_of || asMap(readinessRes.data).generated_at, new Date().toISOString()),
      completenessState: asStr(ops.completeness_state, "observed"),
      activeWorkSource: asStr(asMap(ops.active_work_source).source, "unknown"),
      overdueClaims: asNum(queue.overdue_claims),
      warnings,
    },
    truth: opsRes.truth ?? readinessRes.truth,
    latencyMs: Math.round(performance.now() - started),
    httpStatus: 200,
  };
}

// ---------------------------------------------------------------------------
// 7. Extensions & Rule Packs (/system → Extensions & Rule Packs)
// ---------------------------------------------------------------------------

// "unavailable" means the connected API does not serve the rule-pack routes
// yet (HTTP 404 from an older eshu-api). It is an honest empty state, not an
// error, so the console renders a notice instead of a failure banner.
export type RulePackAvailability = "available" | "unavailable";

export const RULE_PACKS_UNAVAILABLE_NOTICE =
  "This Eshu API does not serve /api/v0/rule-packs yet. Upgrade eshu-api to list installed extensions and rule packs.";

export interface LiveRulePacksModel {
  readonly availability: RulePackAvailability;
  readonly packs: readonly RulePackSummary[];
  readonly notice?: string;
}

export interface LiveRulePackDetailModel {
  readonly availability: RulePackAvailability;
  readonly detail: RulePackDetail | null;
  readonly notice?: string;
}

type ShapedList = readonly unknown[] | Readonly<JsonMap> | null;

function asShaped(v: unknown): ShapedList | undefined {
  if (v === null) return null;
  if (Array.isArray(v)) return v as unknown[];
  if (v && typeof v === "object") return v as JsonMap;
  return undefined;
}

function asGrantedOutputs(v: unknown): RulePackSummary["granted_outputs"] {
  if (v === null) return null;
  if (Array.isArray(v)) {
    return v.map((item) => asStr(item)).filter(Boolean);
  }
  if (v && typeof v === "object") return v as JsonMap;
  return undefined;
}

function asDecisionCounts(v: unknown): RulePackDetail["decision_counts"] {
  if (v === null) return null;
  if (Array.isArray(v)) return v as unknown[];
  if (v && typeof v === "object") {
    const counts: Record<string, number> = {};
    for (const [k, n] of Object.entries(v as JsonMap)) {
      if (typeof n === "number" && Number.isFinite(n)) counts[k] = n;
    }
    return counts;
  }
  return undefined;
}

function asOptNullableStr(v: unknown): string | null | undefined {
  if (v === null) return null;
  return asOptStr(v);
}

export function normalizeRulePackSummary(raw: unknown): RulePackSummary | null {
  const m = asMap(raw);
  const name = asStr(m.name);
  if (!name) return null;
  return {
    name,
    version: asStr(m.version),
    domain: asStr(m.domain),
    source: asStr(m.source),
    status: asStr(m.status),
    pack_digest: asStr(m.pack_digest),
    evidence_source: asOptStr(m.evidence_source),
    worker_lane: asOptStr(m.worker_lane),
    provenance_prefix: asOptStr(m.provenance_prefix),
    description: asOptStr(m.description),
    granted_outputs: asGrantedOutputs(m.granted_outputs),
    updated_at: asOptNullableStr(m.updated_at),
  };
}

export function normalizeRulePackDetail(raw: unknown): RulePackDetail | null {
  const summary = normalizeRulePackSummary(raw);
  if (!summary) return null;
  const m = asMap(raw);
  return {
    ...summary,
    created_at: asOptNullableStr(m.created_at),
    readiness_phase: asOptStr(m.readiness_phase),
    rule_count: asOptNum(m.rule_count) ?? undefined,
    inputs: asShaped(m.inputs),
    grants: asShaped(m.grants),
    rules: asShaped(m.rules),
    decision_counts: asDecisionCounts(m.decision_counts),
  };
}

function rulePacksUnconfiguredNotice(errorMessage: string | undefined): string {
  const reason = errorMessage && errorMessage !== "HTTP 503" ? `: ${errorMessage}` : "";
  return `Rule packs are unavailable on this Eshu API (HTTP 503${reason}). The rule-pack registry may not be configured on this deployment.`;
}

export async function fetchLiveRulePacks(): Promise<ApiResult<LiveRulePacksModel>> {
  const res = await eshuClient.get<unknown>("/api/v0/rule-packs", 12000);
  if (res.httpStatus === 404) {
    return {
      status: "ready",
      data: { availability: "unavailable", packs: [], notice: RULE_PACKS_UNAVAILABLE_NOTICE },
      truth: res.truth,
      latencyMs: res.latencyMs,
      httpStatus: 404,
    };
  }
  // The rule-pack routes answer 503 when the deployment has no rule-pack
  // registry configured. Surface the server's reason as a notice.
  if (res.httpStatus === 503) {
    return {
      status: "ready",
      data: {
        availability: "unavailable",
        packs: [],
        notice: rulePacksUnconfiguredNotice(res.errorMessage),
      },
      truth: res.truth,
      latencyMs: res.latencyMs,
      httpStatus: 503,
    };
  }
  if (res.status !== "ready") {
    return { ...res, data: null };
  }
  const d = res.data;
  const rawList = Array.isArray(d)
    ? d
    : asArr(asMap(d).rule_packs ?? asMap(d).packs ?? asMap(d).items);
  const packs = rawList
    .map(normalizeRulePackSummary)
    .filter((p): p is RulePackSummary => p !== null);
  return { ...res, data: { availability: "available", packs } };
}

export async function fetchLiveRulePackDetail(
  name: string,
): Promise<ApiResult<LiveRulePackDetailModel>> {
  const res = await eshuClient.get<unknown>(
    `/api/v0/rule-packs/${encodeURIComponent(name)}`,
    12000,
  );
  if (res.httpStatus === 404) {
    return {
      status: "ready",
      data: {
        availability: "unavailable",
        detail: null,
        notice: `Rule pack ${name} was not found, or this Eshu API does not serve rule-pack detail yet (HTTP 404).`,
      },
      truth: res.truth,
      latencyMs: res.latencyMs,
      httpStatus: 404,
    };
  }
  // Same unconfigured-registry 503 as the list route: an honest empty state
  // that keeps the catalog summary fields, not a degraded error.
  if (res.httpStatus === 503) {
    return {
      status: "ready",
      data: {
        availability: "unavailable",
        detail: null,
        notice: rulePacksUnconfiguredNotice(res.errorMessage),
      },
      truth: res.truth,
      latencyMs: res.latencyMs,
      httpStatus: 503,
    };
  }
  if (res.status !== "ready") {
    return { ...res, data: null };
  }
  const d = asMap(res.data);
  const detail = normalizeRulePackDetail(
    Object.keys(asMap(d.rule_pack)).length > 0 ? d.rule_pack : d,
  );
  if (!detail) {
    return {
      ...res,
      status: "degraded",
      data: null,
      errorMessage: `Rule pack detail response for ${name} carried no pack name`,
    };
  }
  return { ...res, data: { availability: "available", detail } };
}

export type { EshuTruth, NodeLayer };
