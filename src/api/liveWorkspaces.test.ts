// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";

import { afterEach, describe, expect, it, vi } from "vitest";

import { normalizeServiceStory } from "./liveAdapters";
import {
  fetchLiveAtlasGraph,
  fetchLiveCveCorrelation,
  fetchLiveInfraWorkbench,
  fetchLiveRepositoriesHub,
  fetchLiveRepositoryDetail,
  fetchLiveRulePackDetail,
  fetchLiveRulePacks,
  fetchLiveSecurityWorkbench,
  fetchLiveServiceCatalog,
  fetchLiveSystemWorkbench,
  itemRulePack,
  parseProvenanceRulePack,
} from "./liveWorkspaces";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify({ data: body, truth: { level: "exact" }, error: null }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface OpenApiParam {
  readonly name: string;
  readonly in: string;
  readonly required?: boolean;
  readonly schema?: { readonly enum?: readonly string[] };
}

interface OpenApiSpec {
  readonly paths: Record<string, Record<string, { readonly parameters?: readonly OpenApiParam[] }>>;
}

// Routes added upstream by eshu-hq/eshu#13811 that the vendored snapshot
// predates. Their loaders degrade to an explicit "unavailable" state on 404,
// so the console works against APIs with and without them. The tripwire test
// below fails as soon as a refreshed snapshot serves one of these paths, which
// forces its removal here: this list can only shrink.
const PENDING_OPENAPI_SNAPSHOT_PATHS: readonly string[] = [
  "/api/v0/rule-packs",
  "/api/v0/rule-packs/placeholder",
];

describe("liveWorkspaces OpenAPI contract verification", () => {
  const specPath = resolve(import.meta.dirname, "../../testdata/openapi.generated.json.gz");
  const spec = JSON.parse(gunzipSync(readFileSync(specPath)).toString("utf8")) as OpenApiSpec;
  const sourceText = readFileSync(resolve(import.meta.dirname, "./liveWorkspaces.ts"), "utf8");

  it("validates every /api/v0/* endpoint, required query param, and enum value in liveWorkspaces.ts against openapi.generated.json.gz", () => {
    const literalUrls = [...sourceText.matchAll(/["'`](\/api\/v0\/[^"'`]+)["'`]/g)].map(
      (m) => m[1] ?? "",
    );
    expect(literalUrls.length).toBeGreaterThanOrEqual(15);

    const openApiPathKeys = Object.keys(spec.paths);
    const matchOpenApiPath = (rawPath: string): string | undefined => {
      if (spec.paths[rawPath]) return rawPath;
      const segs = rawPath.split("/").filter(Boolean);
      return openApiPathKeys.find((candidate) => {
        const cSegs = candidate.split("/").filter(Boolean);
        if (cSegs.length !== segs.length) return false;
        return cSegs.every((c, i) => (c.startsWith("{") && c.endsWith("}")) || c === segs[i]);
      });
    };

    for (const rawUrl of literalUrls) {
      const normalizedTemplate = rawUrl.replace(/\$\{[^}]+\}/g, "placeholder");
      const parsed = new URL(normalizedTemplate, "https://eshu.local");
      if (PENDING_OPENAPI_SNAPSHOT_PATHS.includes(parsed.pathname)) continue;
      const matchedKey = matchOpenApiPath(parsed.pathname);
      expect(matchedKey, `OpenAPI path missing for ${rawUrl}`).toBeDefined();

      const getOp = spec.paths[matchedKey!]?.get;
      expect(getOp, `GET operation missing for ${matchedKey}`).toBeDefined();
      const queryParams = (getOp?.parameters ?? []).filter((p) => p.in === "query");

      for (const param of queryParams) {
        if (param.required) {
          expect(
            parsed.searchParams.has(param.name),
            `Required query param "${param.name}" missing on ${rawUrl}`,
          ).toBe(true);
        }
        const enumValues = param.schema?.enum;
        if (enumValues && parsed.searchParams.has(param.name)) {
          const val = parsed.searchParams.get(param.name)!;
          expect(
            enumValues,
            `Invalid enum value "${val}" for "${param.name}" on ${rawUrl}`,
          ).toContain(val);
        }
      }
    }
  });

  it("keeps the pending-snapshot exception list shrink-only and in use", () => {
    // Ceiling and uniqueness: new entries cannot be appended to dodge the
    // contract check; a refreshed snapshot may only remove them.
    expect(PENDING_OPENAPI_SNAPSHOT_PATHS.length).toBeLessThanOrEqual(2);
    expect(new Set(PENDING_OPENAPI_SNAPSHOT_PATHS).size).toBe(
      PENDING_OPENAPI_SNAPSHOT_PATHS.length,
    );
    const literalPaths = [...sourceText.matchAll(/["'`](\/api\/v0\/[^"'`]+)["'`]/g)].map(
      (m) =>
        new URL((m[1] ?? "").replace(/\$\{[^}]+\}/g, "placeholder"), "https://eshu.local").pathname,
    );
    for (const pending of PENDING_OPENAPI_SNAPSHOT_PATHS) {
      expect(literalPaths, `${pending} is no longer requested; drop it`).toContain(pending);
      const segs = pending.split("/").filter(Boolean);
      const served = Object.keys(spec.paths).some((candidate) => {
        const cSegs = candidate.split("/").filter(Boolean);
        return (
          cSegs.length === segs.length &&
          cSegs.every((c, i) => (c.startsWith("{") && c.endsWith("}")) || c === segs[i])
        );
      });
      expect(
        served,
        `snapshot now serves ${pending}; remove it from PENDING_OPENAPI_SNAPSHOT_PATHS`,
      ).toBe(false);
    }
  });
});

describe("liveWorkspaces OpenAPI payload adapters", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("builds a live Atlas graph using OpenAPI group_by=cluster and links repos, services, k8s, and incidents", async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        requestedUrls.push(url);
        if (url.includes("/ecosystem/overview")) {
          return jsonResponse({
            repo_count: 12,
            workload_count: 4,
            instance_count: 16,
            platform_count: 2,
          });
        }
        if (url.includes("/catalog")) {
          return jsonResponse({
            services: [
              {
                id: "workload:svc-a",
                name: "svc-a",
                kind: "service",
                repo_id: "repo:a",
                repo_name: "repo-a",
                environments: ["prod-us"],
              },
            ],
            repositories: [{ id: "repo:a", name: "repo-a", repo_slug: "org/repo-a" }],
          });
        }
        if (url.includes("/ecosystem/dependency-graph")) {
          return jsonResponse({
            repositories: [
              {
                id: "repo:a",
                name: "repo-a",
                repo_slug: "org/repo-a",
                file_count: 42,
                entity_count: 120,
                languages: ["go"],
                edges: [],
              },
            ],
          });
        }
        if (url.includes("/security/posture")) {
          return jsonResponse({
            code_supply_chain: { affected_findings: 9, affected_repos: 2, total_findings: 20 },
            cloud_findings: { total_findings: 5 },
            toxic_hosts: { unique_hosts: 1 },
          });
        }
        if (url.includes("/kubernetes/resources/summary")) {
          expect(url).toContain("group_by=cluster");
          expect(url).not.toContain("group_by=cluster_id");
          return jsonResponse({ buckets: [{ value: "prod-us", count: 420 }] });
        }
        if (url.includes("/incidents")) {
          return jsonResponse({
            incidents: [
              {
                incident_id: "inc-1",
                title: "Latency spike",
                status: "triggered",
                service_id: "workload:svc-a",
              },
            ],
          });
        }
        return jsonResponse({});
      }),
    );

    const res = await fetchLiveAtlasGraph();
    expect(res.status).toBe("ready");
    expect(res.data?.repositories).toBe(12);
    expect(res.data?.workloads).toBe(4);
    expect(res.data?.nodes.map((n) => n.layer)).toEqual(
      expect.arrayContaining(["service", "repo", "cloud", "security", "incident"]),
    );
    expect(res.data?.edges.some((e) => e.verb === "BUILDS")).toBe(true);
    expect(res.data?.edges.some((e) => e.verb === "RUNS_ON")).toBe(true);
    expect(res.data?.edges.some((e) => e.verb === "AFFECTS")).toBe(true);
    expect(requestedUrls.some((u) => u.includes("group_by=cluster&"))).toBe(true);
  });

  it("normalizes exact OpenAPI shapes for catalog, repos, security, CVE correlation, infra, and system ops", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/catalog")) {
          return jsonResponse({
            services: [
              {
                id: "workload:payments",
                name: "payments",
                repo_id: "repo:1",
                repo_name: "payments",
                kind: "service",
                environments: ["prod"],
              },
            ],
          });
        }
        if (url.includes("/repositories/language-inventory")) {
          return jsonResponse({
            languages: [{ language: "go", repository_count: 10, file_count: 500 }],
          });
        }
        if (url.includes("/repositories/repo%3A1/story")) {
          return jsonResponse({
            story: "Payments repo story",
            semantic_overview: {
              entity_count: 900,
              language_counts: { go: 80 },
              framework_counts: { gin: 1 },
            },
            deployment_overview: {
              workload_count: 3,
              workloads: ["workload:payments"],
            },
          });
        }
        if (url.includes("/repositories/repo%3A1/stats")) {
          return jsonResponse({ file_count: 120, entity_count: 900, languages: ["go"] });
        }
        if (url.includes("/repositories")) {
          return jsonResponse({
            total: 10,
            repositories: [
              { id: "repo:1", name: "payments", repo_slug: "org/payments", workload_count: 3 },
            ],
          });
        }
        if (url.includes("/security/cve/")) {
          return jsonResponse({
            cve_id: "CVE-2026-1234",
            vulnerability: {
              ghsa_id: "GHSA-1234",
              package_name: "openssl",
              epss_score: 0.12,
              epss_percentile: 0.94,
              fixed_versions: ["3.2.1"],
            },
            code_impact: [
              {
                repository_name: "payments",
                service_id: "workload:payments",
                service_name: "payments",
              },
            ],
            security_alerts: [{ provider: "dependabot", state: "open" }],
            containers_and_sboms: { container_images: [{}], sbom_attachments: [] },
            cloud_runtime: [{ source_service: "inspector2" }],
            blast_radius: [
              {
                host: { resource_id: "i-live-blast-1", account_name: "prod-core" },
                risk_score: 80,
              },
            ],
            missing_bridges: [
              { stage: "sbom", code: "no_sbom_attachment", detail: "Missing SBOM" },
            ],
            summary: {
              correlates_code_and_cloud: true,
              alerts_count: 1,
              container_images_count: 1,
              sbom_attachments_count: 0,
              cloud_findings_count: 1,
            },
          });
        }
        if (url.includes("/security/posture")) {
          return jsonResponse({
            code_supply_chain: {
              total_findings: 50,
              affected_findings: 12,
              affected_repos: 3,
              affected_packages: 5,
            },
            cloud_findings: {
              total_findings: 8,
              by_source_service: { inspector2: 8 },
              exploit_available: 2,
              fix_available: 6,
            },
            toxic_hosts: { total_findings: 2, unique_hosts: 2, by_severity: { critical: 1 } },
            hardcoded_secrets: { candidate_count: 1 },
            correlation_coverage: {
              oci_labeled_pct: 95,
              iac_owned_pct: 40,
              k8s_workload_linked_pct: 10,
              sbom_coverage_pct: 0,
              dependabot_matched_pct: null,
              observed_counts: {
                container_images_exact_digest: 95,
                container_images_total: 100,
                cloud_resources_iac_owned: 40,
                cloud_resources_total: 100,
                k8s_workloads_linked: 10,
                k8s_workloads_total: 100,
                sbom_attached_distinct_digests: 0,
              },
            },
          });
        }
        if (url.includes("/security/remediation/top-actions")) {
          return jsonResponse({
            actions: [
              {
                rank: 1,
                action_id: "act-1",
                category: "Dependency",
                title: "Patch openssl",
                score: 600,
                affected_code_repos: 3,
              },
            ],
          });
        }
        if (url.includes("/security/compute-posture/summary")) {
          return jsonResponse({
            totals: {
              total_resources: 10,
              total_findings_count: 25,
              critical_with_exploit_and_fix_count: 2,
              fix_os_update: 10,
              fix_kernel_reboot: 5,
              fix_app_dep: 8,
              no_fix_yet: 2,
            },
          });
        }
        if (url.includes("/supply-chain/impact/findings")) {
          return jsonResponse({
            findings: [
              {
                finding_id: "f1",
                cve_id: "CVE-2026-1234",
                package_name: "openssl",
                ecosystem: "deb",
                observed_version: "3.0.0",
                cvss_score: 9.1,
                priority_bucket: "critical_immediate",
                provenance: { selected_severity_label: "critical" },
                impact_status: "affected_exact",
                known_exploited: true,
                remediation: { first_patched_version: "3.2.1", parent_package: "libssl-parent" },
                repository_name: "payments",
                service_ids: ["workload:payments"],
              },
            ],
          });
        }
        if (url.includes("/security/toxic-combinations")) {
          return jsonResponse({
            findings: [
              {
                uid: "t1",
                rule_id: "exposed",
                severity: "critical",
                risk_score: 90,
                factor_count: 3,
                host: {
                  resource_id: "i-nested-1",
                  account_name: "prod-core",
                  region: "us-east-1",
                  instance_profile: "ec2-admin-role",
                },
              },
            ],
          });
        }
        if (url.includes("/security/network/security-groups")) {
          return jsonResponse({
            total_matched: 4,
            security_groups: [
              {
                resource_id: "sg-1",
                name: "web-sg",
                region: "us-east-1",
                ingress_rule_count: 20,
                egress_rule_count: 15,
                internet_ingress_count: 2,
                internet_egress_count: 1,
                risk_flags: ["public_ssh"],
              },
            ],
          });
        }
        if (url.includes("/kubernetes/resources/summary")) {
          expect(url).not.toContain("group_by=cluster_id");
          return jsonResponse({
            total_objects: 100,
            total_buckets: 2,
            buckets: [{ value: "prod-k8s", count: 100 }],
          });
        }
        if (url.includes("/kubernetes/resources")) {
          return jsonResponse({
            resources: [
              {
                object_id: "k1",
                cluster_id: "prod-k8s",
                namespace: "app",
                kind: "Deployment",
                name: "payments",
                desired_replicas: 3,
                ready_replicas: 3,
              },
            ],
          });
        }
        if (url.includes("/images")) {
          return jsonResponse({
            images: [{ id: "img-1", repository: "payments", tag: "v1", digest: "sha256:abc" }],
          });
        }
        if (url.includes("/cloud/resources/summary")) {
          return jsonResponse({
            groups: [
              { key: "aws_ssm_parameter", count: 90 },
              { key: "cloudflare_dns_record", count: 25 },
            ],
          });
        }
        if (url.includes("/replatforming/posture")) {
          return jsonResponse({
            target_cloud: "gcp",
            summary: {
              total_cloud_resources: 20,
              managed_by_iac: 15,
              iac_coverage_percent: 75,
              rogue_actionable_count: 5,
            },
          });
        }
        if (url.includes("/status/operations")) {
          return jsonResponse({
            as_of: "2026-12-29T00:00:00Z",
            completeness_state: "complete",
            active_work_source: { source: "postgres_queue" },
            queue: {
              outstanding: 2,
              in_flight: 1,
              dead_letter: 0,
              overdue_claims: 0,
              succeeded: 100,
            },
            collectors: [],
          });
        }
        if (url.includes("/status/collector-readiness")) {
          return jsonResponse({
            readiness: [
              {
                collector_kind: "aws_cloud",
                instance_id: "aws-prod-east",
                display_name: "AWS Cloud",
                promotion_state: "live",
                health: "healthy",
                observation_count: 50,
              },
              {
                collector_kind: "aws_cloud",
                instance_id: "aws-qa-west",
                display_name: "AWS Cloud",
                promotion_state: "live",
                health: "healthy",
                observation_count: 20,
              },
            ],
          });
        }
        if (url.includes("/incidents/oncall")) {
          return jsonResponse({
            schedules: [
              {
                name: "Primary",
                escalation_policy_ids: ["EP-Fallback"],
                current_on_calls: [
                  {
                    user_id: "u-9",
                    display_name: "Dana Patel",
                    escalation_policy_id: "EP-Override",
                    end: new Date(Date.now() + 3600_000).toISOString(),
                    escalation_level: 1,
                  },
                ],
              },
            ],
          });
        }
        return jsonResponse({});
      }),
    );

    const cat = await fetchLiveServiceCatalog();
    expect(cat.data?.[0]?.serviceId).toBe("workload:payments");

    const repos = await fetchLiveRepositoriesHub();
    expect(repos.data?.total).toBe(10);
    expect(repos.data?.items[0]?.workloads).toBe(3);

    const repoDetail = await fetchLiveRepositoryDetail("repo:1");
    expect(repoDetail.data?.workloads).toBe(3);
    expect(repoDetail.data?.serviceId).toBe("workload:payments");

    const sec = await fetchLiveSecurityWorkbench();
    expect(sec.data?.model.posture.codeAffectedExact).toBe(12);
    expect(sec.data?.model.findings[0]?.severity).toBe("critical");
    expect(sec.data?.model.findings[0]?.exploitAvailable).toBe(true);
    expect(sec.data?.model.findings[0]?.serviceName).toBe("workload:payments");
    expect(sec.data?.model.findings[0]?.remediation).toContain("libssl-parent");
    expect(sec.data?.model.toxicHosts[0]).toMatchObject({
      host: "i-nested-1",
      account: "prod-core",
      region: "us-east-1",
      profile: "ec2-admin-role",
    });
    expect(sec.data?.model.securityGroups[0]).toMatchObject({
      internetIngress: 2,
      internetEgress: 1,
    });

    expect(sec.data?.model.posture.correlationCoverage[0]?.detail).toBe("95 / 100");
    expect(sec.data?.model.posture.correlationCoverage[1]?.detail).toBe("40 / 100");
    expect(sec.data?.model.posture.correlationCoverage[2]?.detail).toBe("10 / 100");

    const corr = await fetchLiveCveCorrelation("CVE-2026-1234");
    expect(corr.data?.correlatesCodeAndCloud).toBe(true);
    expect(corr.data?.blastRadiusHost.hostId).toBe("i-live-blast-1");
    expect(corr.data?.missingBridges[0]?.code).toBe("no_sbom_attachment");

    const infra = await fetchLiveInfraWorkbench();
    expect(infra.data?.model.totalK8sObjects).toBe(100);
    expect(infra.data?.replatformingSummary.iacCoveragePct).toBe(75);
    expect(
      infra.data?.model.cloudResources.find((r) => r.type === "cloudflare_dns_record")?.provider,
    ).toBe("cloudflare");

    const sys = await fetchLiveSystemWorkbench();
    expect(sys.data?.model.collectorsTotal).toBe(2);
    expect(new Set(sys.data?.model.collectors.map((c) => c.id)).size).toBe(2);
    expect(sys.data?.model.collectors[0]?.scope).toBe("aws-prod-east");
    expect(sys.data?.completenessState).toBe("complete");
    expect(sys.data?.activeWorkSource).toBe("postgres_queue");
    expect(sys.data?.onCallRows[0]?.responder).toBe("Dana Patel");
    expect(sys.data?.onCallRows[0]?.policy).toBe("EP-Override");

    // Verify normalizeServiceStory handles OpenAPI object hostnames, deployment_lanes, and deduplicates cloud resources.
    const story = normalizeServiceStory(
      {
        service_name: "live-orders",
        hostnames: [{ hostname: "orders.live.example.com", environment: "prod" }],
        deployment_overview: { delivery_path_count: 3 },
        deployment_lanes: [
          {
            lane_type: "k8s_gitops",
            environments: ["prod"],
            runtime_platforms: ["eks-prod"],
            platform_kinds: ["kubernetes"],
          },
        ],
        uncorrelated_cloud_resources: [
          { resource_type: "aws_ssm_parameter", name: "/cfg/db", region: "us-east-1" },
          { resource_type: "aws_ssm_parameter", name: "/cfg/db", region: "us-east-1" },
        ],
      },
      12,
      "live-orders",
    );
    expect(story.hostnames).toEqual(["orders.live.example.com"]);
    expect(story.stats.deliveryPaths).toBe(3);
    expect(story.environments[0]?.lane).toBe("K8s / GitOps");
    expect(story.environments[0]?.runtimeOrEndpoint).toBe("eks-prod");
    expect(story.uncorrelatedCloudSamples).toHaveLength(1);

    // Non-leak invariant: normalized live models must contain zero synthetic fixture identifiers.
    const serialized = JSON.stringify({ cat, repos, repoDetail, sec, corr, infra, sys });
    for (const fixtureMarker of [
      "checkout-api",
      "acme-org/",
      "CVE-2026-00101",
      "CVE-2026-00912",
      "2026-12-29T00:42:49Z",
      "4 / 12 conns",
    ]) {
      expect(serialized, `Synthetic fixture marker leaked: ${fixtureMarker}`).not.toContain(
        fixtureMarker,
      );
    }
  });

  it("preserves supply-chain findings readiness state and missing evidence reasons", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/supply-chain/impact/findings")) {
          return jsonResponse({
            findings: [],
            readiness: {
              readiness_state: "evidence_incomplete",
              freshness: "partial",
              missing_evidence: ["advisory_sources", "sbom_or_image_evidence"],
              incomplete_reasons: ["osv:failed:alpine:v3.17"],
              counts: {
                findings_returned: 0,
                findings_truncated: false,
                evidence_facts_total: 12,
              },
            },
          });
        }
        return jsonResponse({});
      }),
    );

    const sec = await fetchLiveSecurityWorkbench();
    expect(sec.status).toBe("ready");
    expect(sec.data?.model.findings).toHaveLength(0);
    expect(sec.data?.model.findingsReadiness).toMatchObject({
      state: "evidence_incomplete",
      freshness: "partial",
      missingEvidence: ["advisory_sources", "sbom_or_image_evidence"],
      incompleteReasons: ["osv:failed:alpine:v3.17"],
      evidenceFactsTotal: 12,
    });
  });

  it("preserves worst-case stale truth.freshness across repository story and stats responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/repositories/repo%3Astale-stats/story")) {
          return new Response(
            JSON.stringify({
              data: { story: "Repo story" },
              truth: {
                level: "exact",
                freshness: {
                  state: "fresh",
                  observed_at: "2026-12-30T10:00:00Z",
                },
              },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/repositories/repo%3Astale-stats/stats")) {
          return new Response(
            JSON.stringify({
              data: { file_count: 14, entity_count: 88, languages: ["go"] },
              truth: {
                level: "partial",
                freshness: {
                  state: "stale",
                  observed_at: "2026-12-29T08:15:00Z",
                  cause: "collector_lag",
                  detail: "Repository index is behind latest commit",
                },
              },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return jsonResponse({});
      }),
    );

    const detail = await fetchLiveRepositoryDetail("repo:stale-stats");
    expect(detail.status).toBe("ready");
    expect(detail.truth?.freshness).toMatchObject({
      state: "stale",
      observed_at: "2026-12-29T08:15:00Z",
      cause: "collector_lag",
      detail: "Repository index is behind latest commit",
    });
  });

  it("picks the older observed_at and lower truth level when story and stats tie on freshness severity", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/repositories/repo%3Atie-stale/story")) {
          return new Response(
            JSON.stringify({
              data: { story: "Repo story" },
              truth: {
                level: "exact",
                freshness: {
                  state: "stale",
                  observed_at: "2026-12-30T00:00:00Z",
                  cause: "story_lag",
                  detail: "Story index lagged",
                },
              },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/repositories/repo%3Atie-stale/stats")) {
          return new Response(
            JSON.stringify({
              data: { file_count: 14, entity_count: 88, languages: ["go"] },
              truth: {
                level: "partial",
                freshness: {
                  state: "stale",
                  observed_at: "2026-12-29T00:00:00Z",
                  cause: "stats_lag",
                  detail: "Stats index lagged",
                },
              },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return jsonResponse({});
      }),
    );

    const detail = await fetchLiveRepositoryDetail("repo:tie-stale");
    expect(detail.status).toBe("ready");
    expect(detail.truth?.level).toBe("partial");
    expect(detail.truth?.freshness).toMatchObject({
      state: "stale",
      observed_at: "2026-12-29T00:00:00Z",
      cause: "stats_lag",
      detail: "Stats index lagged",
    });
  });

  it("carries findings-only failure state on the security workbench model when other endpoints succeed", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/supply-chain/impact/findings")) {
          return new Response(
            JSON.stringify({
              data: null,
              truth: null,
              error: { code: "upstream_unavailable", message: "Findings store unavailable" },
            }),
            { status: 503, headers: { "Content-Type": "application/json" } },
          );
        }
        return jsonResponse({});
      }),
    );

    const sec = await fetchLiveSecurityWorkbench();
    expect(sec.status).toBe("ready");
    expect(sec.data?.model.findings).toHaveLength(0);
    expect(sec.data?.model.findingsReadiness).toBeNull();
    expect(sec.data?.model.findingsStatus).toBe("degraded");
    expect(sec.data?.model.findingsError).toBe("Findings store unavailable");
  });
});

describe("liveWorkspaces rule-pack provenance and catalog", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function errorResponse(status: number, message: string): Response {
    return new Response(JSON.stringify({ error: { code: "err", message } }), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  it("parses rule_pack provenance and drops unnamed or malformed packs", () => {
    expect(parseProvenanceRulePack(undefined)).toBeUndefined();
    expect(parseProvenanceRulePack({ version: "1.0.0" })).toBeUndefined();
    expect(
      parseProvenanceRulePack({
        name: "pack-a",
        version: "1.0.0",
        pack_digest: "sha256:abc",
        truth_level: "HEURISTIC",
        evidence_source: "git.codeowners",
        matched_rules: ["r1", 7, ""],
      }),
    ).toEqual({
      name: "pack-a",
      version: "1.0.0",
      pack_digest: "sha256:abc",
      truth_level: "heuristic",
      evidence_source: "git.codeowners",
      matched_rules: ["r1"],
    });
    expect(parseProvenanceRulePack({ name: "pack-b", truth_level: "bogus" })?.truth_level).toBe(
      undefined,
    );
    expect(parseProvenanceRulePack({ name: "pack-c", truth_level: "fallback" })?.truth_level).toBe(
      "fallback",
    );
    expect(
      parseProvenanceRulePack({ name: "pack-d", truth_level: "missing_evidence" })?.truth_level,
    ).toBe("missing_evidence");
  });

  it("carries rule_pack and truth envelopes onto live Atlas nodes and dependency edges", async () => {
    const rulePack = {
      name: "codeowners-ownership",
      version: "2.0.0",
      pack_digest: "sha256:5b2d8e4f6a1c",
      truth_level: "derived",
      evidence_source: "git.codeowners",
      matched_rules: ["longest-path-wins"],
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/catalog")) {
          return new Response(
            JSON.stringify({
              data: {
                services: [
                  {
                    id: "workload:svc-a",
                    name: "svc-a",
                    repo_id: "repo:a",
                    environments: ["prod-us"],
                    rule_pack: rulePack,
                  },
                ],
              },
              truth: {
                level: "exact",
                basis: "catalog_read_model",
                capability: "catalog.list",
                freshness: { state: "fresh" },
              },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/ecosystem/dependency-graph")) {
          return jsonResponse({
            repositories: [
              {
                id: "repo:a",
                name: "repo-a",
                edges: [
                  {
                    target_id: "repo:b",
                    truth: { level: "heuristic" },
                    provenance: { rule_pack: rulePack },
                  },
                ],
              },
              { id: "repo:b", name: "repo-b", edges: [] },
            ],
          });
        }
        return jsonResponse({});
      }),
    );

    const res = await fetchLiveAtlasGraph();
    const svc = res.data?.nodes.find((n) => n.id === "workload:svc-a");
    expect(svc?.rulePack?.name).toBe("codeowners-ownership");
    expect(svc?.provenance[0]?.rulePack?.truth_level).toBe("derived");
    expect(svc?.truth?.basis).toBe("catalog_read_model");
    expect(svc?.truth?.rule_pack?.name).toBe("codeowners-ownership");
    const depEdge = res.data?.edges.find((e) => e.source === "repo:a" && e.target === "repo:b");
    expect(depEdge?.truthLevel).toBe("heuristic");
    expect(depEdge?.rulePack?.matched_rules).toEqual(["longest-path-wins"]);
  });

  it("parses eshu-api catalog, cloud, topology, and compare rule_pack_provenance wire shapes for reuse", () => {
    // Only Atlas catalog and dependency-graph reads call itemRulePack today;
    // these unit fixtures guard parsing of the shared eshu-api wire shapes.

    // Relationships catalog edge wire shape (POST /api/v0/relationships/edges):
    // rule_pack_provenance carries version/digest/matched_rules distinct from flat siblings.
    expect(
      itemRulePack({
        source_id: "i-123",
        target_id: "arn:aws:iam::123:instance-profile/web",
        evidence_source: "reducer/rule-pack/ec2_uses_profile",
        truth_level: "derived",
        rule_pack: "ec2_uses_profile",
        rule_pack_version: "1.0.0",
        rule_pack_provenance: {
          name: "ec2_uses_profile",
          version: "1.0.1",
          pack_digest: "sha256:ec2prof1234",
          truth_level: "derived",
          evidence_source: "reducer/rule-pack/ec2_uses_profile",
          matched_rules: ["ec2-profile-arn"],
        },
      }),
    ).toEqual({
      name: "ec2_uses_profile",
      version: "1.0.1",
      pack_digest: "sha256:ec2prof1234",
      truth_level: "derived",
      evidence_source: "reducer/rule-pack/ec2_uses_profile",
      matched_rules: ["ec2-profile-arn"],
    });

    // Cloud resource relationship wire shape with structured rule_pack_provenance only
    // (no flat rule_pack sibling, so dropping parseProvenanceRulePack(m.rule_pack_provenance) fails).
    expect(
      itemRulePack({
        rule_pack_provenance: {
          name: "s3_logs_to",
          version: "2.0.0",
          truth_level: "derived",
          evidence_source: "reducer/rule-pack/s3_logs_to",
        },
      }),
    ).toEqual({
      name: "s3_logs_to",
      version: "2.0.0",
      truth_level: "derived",
      evidence_source: "reducer/rule-pack/s3_logs_to",
    });

    // Platform topology edge wire shape where structured rule_pack_provenance
    // supplies truth_level/version distinct from flat siblings.
    expect(
      itemRulePack({
        evidence_source: "reducer/rule-pack/k8s_platform",
        truth_level: "heuristic",
        rule_pack: "k8s_platform",
        rule_pack_provenance: {
          name: "k8s_platform",
          version: "1.3.0",
          truth_level: "derived",
          evidence_source: "reducer/rule-pack/k8s_platform",
        },
      }),
    ).toEqual({
      name: "k8s_platform",
      version: "1.3.0",
      truth_level: "derived",
      evidence_source: "reducer/rule-pack/k8s_platform",
    });

    // Compare environment snapshot wire shape
    expect(
      itemRulePack({
        environment: "prod",
        evidence_source: "reducer/rule-pack/s3_logs_to",
        truth_level: "derived",
        rule_pack: "s3_logs_to",
        rule_pack_version: "1.0.0",
        rule_pack_provenance: {
          name: "s3_logs_to",
          version: "1.0.0",
          pack_digest: "sha256:s3compare5678",
          truth_level: "derived",
          evidence_source: "reducer/rule-pack/s3_logs_to",
        },
      }),
    ).toEqual({
      name: "s3_logs_to",
      version: "1.0.0",
      pack_digest: "sha256:s3compare5678",
      truth_level: "derived",
      evidence_source: "reducer/rule-pack/s3_logs_to",
    });
  });

  it("parses flat string rule_pack with rule_pack_version, truth_level, and evidence_source", () => {
    expect(
      itemRulePack({
        rule_pack: "rds_bind",
        rule_pack_version: "1.1.0",
        truth_level: "EXACT",
        evidence_source: "reducer/rule-pack/rds_bind",
        pack_digest: "sha256:deadbeef1234",
        matched_rules: ["rds-host-match", 42, ""],
      }),
    ).toEqual({
      name: "rds_bind",
      version: "1.1.0",
      pack_digest: "sha256:deadbeef1234",
      truth_level: "exact",
      evidence_source: "reducer/rule-pack/rds_bind",
      matched_rules: ["rds-host-match"],
    });

    expect(itemRulePack({ rule_pack: "minimal_pack" })).toEqual({
      name: "minimal_pack",
    });

    expect(
      itemRulePack({
        rule_pack: "invalid_truth_pack",
        rule_pack_version: "0.1.0",
        truth_level: "bogus",
      }),
    ).toEqual({
      name: "invalid_truth_pack",
      version: "0.1.0",
    });
  });

  it("enforces structured precedence, partial same-pack backfill, and safe empty/malformed drops", () => {
    // Nested provenance.rule_pack (code relationship story) takes precedence over
    // flat string rule_pack so pack_digest and matched_rules are preserved.
    expect(
      itemRulePack({
        rule_pack: "ec2_uses_profile",
        rule_pack_version: "1.2.0",
        truth_level: "derived",
        evidence_source: "reducer/rule-pack/ec2_uses_profile",
        provenance: {
          rule_pack: {
            name: "ec2_uses_profile",
            version: "1.2.0",
            pack_digest: "sha256:abcdef123456",
            truth_level: "derived",
            evidence_source: "reducer/rule-pack/ec2_uses_profile",
            matched_rules: ["instance-profile-match"],
          },
        },
      }),
    ).toEqual({
      name: "ec2_uses_profile",
      version: "1.2.0",
      pack_digest: "sha256:abcdef123456",
      truth_level: "derived",
      evidence_source: "reducer/rule-pack/ec2_uses_profile",
      matched_rules: ["instance-profile-match"],
    });

    // Structured rule_pack object and nested provenance/truth rule_pack_provenance & flat truth shapes.
    expect(
      itemRulePack({
        rule_pack: {
          name: "object-pack",
          version: "3.0.0",
          truth_level: "heuristic",
        },
      }),
    ).toEqual({
      name: "object-pack",
      version: "3.0.0",
      truth_level: "heuristic",
    });
    expect(
      itemRulePack({
        provenance: {
          rule_pack_provenance: {
            name: "prov-struct-pack",
            version: "1.2.0",
            pack_digest: "sha256:provstruct12",
            truth_level: "derived",
            matched_rules: ["prov-struct-rule"],
          },
        },
      }),
    ).toEqual({
      name: "prov-struct-pack",
      version: "1.2.0",
      pack_digest: "sha256:provstruct12",
      truth_level: "derived",
      matched_rules: ["prov-struct-rule"],
    });
    expect(
      itemRulePack({
        truth: {
          level: "exact",
          rule_pack_provenance: {
            name: "truth-struct-pack",
            version: "2.0.0",
            truth_level: "exact",
            evidence_source: "reducer/rule-pack/truth-struct-pack",
          },
        },
      }),
    ).toEqual({
      name: "truth-struct-pack",
      version: "2.0.0",
      truth_level: "exact",
      evidence_source: "reducer/rule-pack/truth-struct-pack",
    });
    expect(
      itemRulePack({
        truth: {
          level: "exact",
          rule_pack: { name: "truth-pack", version: "1.0.0" },
        },
      }),
    ).toEqual({
      name: "truth-pack",
      version: "1.0.0",
    });
    expect(
      itemRulePack({
        truth: {
          level: "derived",
          rule_pack: "truth-flat-pack",
          rule_pack_version: "0.8.0",
          truth_level: "derived",
          evidence_source: "reducer/rule-pack/truth-flat-pack",
        },
      }),
    ).toEqual({
      name: "truth-flat-pack",
      version: "0.8.0",
      truth_level: "derived",
      evidence_source: "reducer/rule-pack/truth-flat-pack",
    });

    // Partial rule_pack_provenance backfills missing fields from matching flat siblings
    // without overwriting fields already set on rule_pack_provenance (covering both
    // primary-precedence and fallback-backfill directions for every optional field).
    expect(
      itemRulePack({
        rule_pack: "s3_logs_to",
        rule_pack_version: "2.0.0",
        pack_digest: "sha256:flat-digest",
        truth_level: "derived",
        evidence_source: "reducer/rule-pack/s3_logs_to",
        matched_rules: ["flat-rule"],
        rule_pack_provenance: {
          name: "s3_logs_to",
          version: "2.1.0",
          pack_digest: "sha256:primary-digest",
        },
      }),
    ).toEqual({
      name: "s3_logs_to",
      version: "2.1.0",
      pack_digest: "sha256:primary-digest",
      truth_level: "derived",
      evidence_source: "reducer/rule-pack/s3_logs_to",
      matched_rules: ["flat-rule"],
    });
    expect(
      itemRulePack({
        rule_pack: "s3_logs_to",
        rule_pack_version: "2.0.0",
        pack_digest: "sha256:backfilled-digest",
        truth_level: "heuristic",
        evidence_source: "flat_source_ignored",
        matched_rules: ["flat-rule-ignored"],
        rule_pack_provenance: {
          name: "s3_logs_to",
          truth_level: "exact",
          evidence_source: "structured_source",
          matched_rules: ["primary-rule"],
        },
      }),
    ).toEqual({
      name: "s3_logs_to",
      version: "2.0.0",
      pack_digest: "sha256:backfilled-digest",
      truth_level: "exact",
      evidence_source: "structured_source",
      matched_rules: ["primary-rule"],
    });

    // Conflicting pack names never cross-contaminate fields across packs;
    // rule_pack_provenance wins cleanly.
    expect(
      itemRulePack({
        rule_pack: "pack-b",
        rule_pack_version: "9.9.9",
        truth_level: "heuristic",
        evidence_source: "reducer/rule-pack/pack-b",
        rule_pack_provenance: {
          name: "pack-a",
          version: "1.0.0",
        },
      }),
    ).toEqual({
      name: "pack-a",
      version: "1.0.0",
    });

    // Malformed rule_pack_provenance (missing name) falls back to valid flat rule_pack.
    expect(
      itemRulePack({
        rule_pack_provenance: { version: "1.0.0" },
        rule_pack: "fallback-pack",
        rule_pack_version: "1.4.0",
        truth_level: "derived",
      }),
    ).toEqual({
      name: "fallback-pack",
      version: "1.4.0",
      truth_level: "derived",
    });

    // Nested provenance flat string fallback.
    expect(
      itemRulePack({
        provenance: {
          rule_pack: "nested-flat-pack",
          rule_pack_version: "0.9.0",
          truth_level: "heuristic",
        },
      }),
    ).toEqual({
      name: "nested-flat-pack",
      version: "0.9.0",
      truth_level: "heuristic",
    });

    // Empty, unnamed, and malformed items return undefined.
    expect(itemRulePack(undefined)).toBeUndefined();
    expect(itemRulePack(null)).toBeUndefined();
    expect(itemRulePack({})).toBeUndefined();
    expect(itemRulePack({ rule_pack: "" })).toBeUndefined();
    expect(itemRulePack({ rule_pack: "   " })).toBeUndefined();
    expect(itemRulePack({ rule_pack: 42 })).toBeUndefined();
    expect(itemRulePack({ rule_pack_version: "1.0.0", truth_level: "derived" })).toBeUndefined();
    expect(itemRulePack({ rule_pack_provenance: {} })).toBeUndefined();
    expect(itemRulePack({ rule_pack_provenance: { version: "1.0.0" } })).toBeUndefined();
  });

  it("carries live eshu-api rule_pack_provenance and flat rule_pack onto Atlas nodes and edges", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/catalog")) {
          return new Response(
            JSON.stringify({
              data: {
                services: [
                  {
                    id: "workload:svc-live",
                    name: "svc-live",
                    repo_id: "repo:live-a",
                    environments: ["prod"],
                    // Structured rule_pack_provenance without flat rule_pack sibling.
                    rule_pack_provenance: {
                      name: "k8s_platform",
                      version: "1.3.0",
                      pack_digest: "sha256:k8splat1300",
                      truth_level: "derived",
                      evidence_source: "reducer/rule-pack/k8s_platform",
                    },
                  },
                ],
              },
              truth: {
                level: "exact",
                basis: "catalog_read_model",
                capability: "catalog.list",
                freshness: { state: "fresh" },
              },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/ecosystem/dependency-graph")) {
          return jsonResponse({
            repositories: [
              {
                id: "repo:live-a",
                name: "repo-live-a",
                rule_pack: "codeowners_ownership",
                rule_pack_version: "2.0.0",
                truth_level: "derived",
                edges: [
                  {
                    target_id: "repo:live-b",
                    truth_level: "derived",
                    evidence_source: "reducer/rule-pack/ec2_uses_profile",
                    rule_pack: "ec2_uses_profile",
                    rule_pack_version: "1.0.0",
                    rule_pack_provenance: {
                      name: "ec2_uses_profile",
                      version: "1.0.1",
                      pack_digest: "sha256:ec2edge9999",
                      truth_level: "derived",
                      evidence_source: "reducer/rule-pack/ec2_uses_profile",
                      matched_rules: ["ec2-profile-edge"],
                    },
                  },
                ],
              },
              { id: "repo:live-b", name: "repo-live-b", edges: [] },
            ],
          });
        }
        return jsonResponse({});
      }),
    );

    const res = await fetchLiveAtlasGraph();
    const svc = res.data?.nodes.find((n) => n.id === "workload:svc-live");
    expect(svc?.rulePack).toEqual({
      name: "k8s_platform",
      version: "1.3.0",
      pack_digest: "sha256:k8splat1300",
      truth_level: "derived",
      evidence_source: "reducer/rule-pack/k8s_platform",
    });
    expect(svc?.provenance[0]?.rulePack?.name).toBe("k8s_platform");
    expect(svc?.truth?.rule_pack?.version).toBe("1.3.0");

    const repo = res.data?.nodes.find((n) => n.id === "repo:live-a");
    expect(repo?.rulePack).toEqual({
      name: "codeowners_ownership",
      version: "2.0.0",
      truth_level: "derived",
    });

    const depEdge = res.data?.edges.find(
      (e) => e.source === "repo:live-a" && e.target === "repo:live-b",
    );
    expect(depEdge?.truthLevel).toBe("derived");
    expect(depEdge?.rulePack).toEqual({
      name: "ec2_uses_profile",
      version: "1.0.1",
      pack_digest: "sha256:ec2edge9999",
      truth_level: "derived",
      evidence_source: "reducer/rule-pack/ec2_uses_profile",
      matched_rules: ["ec2-profile-edge"],
    });
  });

  it("normalizes flat-string and structured rule_pack_provenance truth envelopes in fetchLiveAtlasGraph", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/catalog")) {
          return new Response(
            JSON.stringify({
              data: {
                services: [
                  {
                    id: "workload:svc-env-flat",
                    name: "svc-env-flat",
                    repo_id: "repo:env-struct",
                    environments: ["prod"],
                  },
                ],
              },
              truth: {
                level: "exact",
                basis: "catalog_read_model",
                rule_pack: "catalog_env_pack",
                rule_pack_version: "1.5.0",
                truth_level: "derived",
                evidence_source: "reducer/rule-pack/catalog_env_pack",
              },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/ecosystem/dependency-graph")) {
          return new Response(
            JSON.stringify({
              data: {
                repositories: [{ id: "repo:env-struct", name: "repo-env-struct", edges: [] }],
              },
              truth: {
                level: "exact",
                basis: "dependency_graph",
                rule_pack_provenance: {
                  name: "dep_env_pack",
                  version: "2.2.0",
                  pack_digest: "sha256:depenv2200",
                  truth_level: "exact",
                  evidence_source: "reducer/rule-pack/dep_env_pack",
                  matched_rules: ["dep-graph-rule"],
                },
              },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return jsonResponse({});
      }),
    );

    const res = await fetchLiveAtlasGraph();
    const svc = res.data?.nodes.find((n) => n.id === "workload:svc-env-flat");
    expect(svc?.truth?.rule_pack).toEqual({
      name: "catalog_env_pack",
      version: "1.5.0",
      truth_level: "derived",
      evidence_source: "reducer/rule-pack/catalog_env_pack",
    });

    const repo = res.data?.nodes.find((n) => n.id === "repo:env-struct");
    expect(repo?.truth?.rule_pack).toEqual({
      name: "dep_env_pack",
      version: "2.2.0",
      pack_digest: "sha256:depenv2200",
      truth_level: "exact",
      evidence_source: "reducer/rule-pack/dep_env_pack",
      matched_rules: ["dep-graph-rule"],
    });
  });

  it("handles malformed truth.rule_pack envelopes by falling back to item rulePack or omitting rule_pack", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/catalog")) {
          return new Response(
            JSON.stringify({
              data: {
                services: [
                  {
                    id: "workload:svc-fallback",
                    name: "svc-fallback",
                    repo_id: "repo:blank-env",
                    environments: ["prod"],
                    rule_pack_provenance: {
                      name: "item_fallback_pack",
                      version: "3.1.0",
                      truth_level: "derived",
                    },
                  },
                  {
                    id: "workload:svc-malformed-only",
                    name: "svc-malformed-only",
                    repo_id: "repo:blank-env",
                    environments: ["prod"],
                  },
                ],
              },
              truth: {
                level: "exact",
                basis: "catalog_read_model",
                rule_pack: { version: "9.9.9" },
              },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/ecosystem/dependency-graph")) {
          return new Response(
            JSON.stringify({
              data: {
                repositories: [{ id: "repo:blank-env", name: "repo-blank-env", edges: [] }],
              },
              truth: {
                level: "exact",
                basis: "dependency_graph",
                rule_pack: "   ",
              },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return jsonResponse({});
      }),
    );

    const res = await fetchLiveAtlasGraph();
    const svcFallback = res.data?.nodes.find((n) => n.id === "workload:svc-fallback");
    expect(svcFallback?.truth?.rule_pack).toEqual({
      name: "item_fallback_pack",
      version: "3.1.0",
      truth_level: "derived",
    });

    const svcMalformedOnly = res.data?.nodes.find((n) => n.id === "workload:svc-malformed-only");
    expect(svcMalformedOnly?.truth?.basis).toBe("catalog_read_model");
    expect(svcMalformedOnly?.truth?.rule_pack).toBeUndefined();
    expect("rule_pack" in (svcMalformedOnly?.truth ?? {})).toBe(false);

    const repoBlankEnv = res.data?.nodes.find((n) => n.id === "repo:blank-env");
    expect(repoBlankEnv?.truth?.basis).toBe("dependency_graph");
    expect(repoBlankEnv?.truth?.rule_pack).toBeUndefined();
    expect("rule_pack" in (repoBlankEnv?.truth ?? {})).toBe(false);
  });

  it("normalizes GET /api/v0/rule-packs list payloads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({
          rule_packs: [
            {
              name: "pack-a",
              version: "1.0.0",
              domain: "cloud.aws",
              source: "builtin",
              status: "active",
              pack_digest: "sha256:aaaa",
              granted_outputs: ["edge:USES_PROFILE", 3],
              updated_at: null,
            },
            { version: "no-name" },
          ],
        }),
      ),
    );
    const res = await fetchLiveRulePacks();
    expect(res.status).toBe("ready");
    expect(res.data?.availability).toBe("available");
    expect(res.data?.packs).toHaveLength(1);
    expect(res.data?.packs[0]).toMatchObject({
      name: "pack-a",
      domain: "cloud.aws",
      granted_outputs: ["edge:USES_PROFILE"],
      updated_at: null,
    });
  });

  it("returns an unavailable notice on 404 and 503 instead of a degraded error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => errorResponse(404, "route not found")),
    );
    const missing = await fetchLiveRulePacks();
    expect(missing.status).toBe("ready");
    expect(missing.httpStatus).toBe(404);
    expect(missing.data?.availability).toBe("unavailable");
    expect(missing.data?.notice).toContain("/api/v0/rule-packs");
    expect(missing.errorMessage).toBeUndefined();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => errorResponse(503, "rule pack registry not configured")),
    );
    const unconfigured = await fetchLiveRulePacks();
    expect(unconfigured.status).toBe("ready");
    expect(unconfigured.data?.availability).toBe("unavailable");
    expect(unconfigured.data?.notice).toContain("rule pack registry not configured");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => errorResponse(500, "boom")),
    );
    const broken = await fetchLiveRulePacks();
    expect(broken.status).toBe("degraded");
    expect(broken.data).toBeNull();
    expect(broken.errorMessage).toBe("boom");
  });

  it("normalizes rule-pack detail, encodes the name, and falls back on 404", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        if (url.endsWith("/api/v0/rule-packs/pack%20a")) {
          return jsonResponse({
            rule_pack: {
              name: "pack a",
              version: "1.0.0",
              domain: "d",
              source: "s",
              status: "active",
              pack_digest: "sha256:bbbb",
              rule_count: 2,
              rules: [{ id: "r1" }, { id: "r2" }],
              decision_counts: { admitted: 5, bogus: "x" },
              inputs: null,
            },
          });
        }
        return errorResponse(404, "unknown pack");
      }),
    );
    const res = await fetchLiveRulePackDetail("pack a");
    expect(urls[0]).toContain("/api/v0/rule-packs/pack%20a");
    expect(res.data?.availability).toBe("available");
    expect(res.data?.detail).toMatchObject({
      name: "pack a",
      rule_count: 2,
      decision_counts: { admitted: 5 },
      inputs: null,
    });

    const missing = await fetchLiveRulePackDetail("ghost");
    expect(missing.status).toBe("ready");
    expect(missing.data?.availability).toBe("unavailable");
    expect(missing.data?.detail).toBeNull();
    expect(missing.data?.notice).toContain("ghost");
  });

  it("returns an unavailable notice instead of a degraded error when pack detail answers 503", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => errorResponse(503, "rule pack registry not configured")),
    );
    const res = await fetchLiveRulePackDetail("pack-a");
    expect(res.status).toBe("ready");
    expect(res.httpStatus).toBe(503);
    expect(res.data?.availability).toBe("unavailable");
    expect(res.data?.detail).toBeNull();
    expect(res.data?.notice).toContain("HTTP 503");
    expect(res.data?.notice).toContain("rule pack registry not configured");
    expect(res.errorMessage).toBeUndefined();
  });

  it("merges repository detail truth levels preserving fallback and missing_evidence rank", async () => {
    const cases: ReadonlyArray<readonly [string, string, string]> = [
      ["partial", "fallback", "fallback"],
      ["fallback", "missing_evidence", "missing_evidence"],
      ["missing_evidence", "not_observed", "not_observed"],
    ];
    for (const [storyLevel, statsLevel, wantLevel] of cases) {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          const level = url.includes("/stats") ? statsLevel : storyLevel;
          return new Response(
            JSON.stringify({
              data: { id: "repo:1", name: "payments", workloads: 1 },
              truth: { level },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }),
      );
      const res = await fetchLiveRepositoryDetail("repo:1");
      expect(res.truth?.level).toBe(wantLevel);
    }
  });
});
