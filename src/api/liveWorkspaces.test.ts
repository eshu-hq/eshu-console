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
  fetchLiveSecurityWorkbench,
  fetchLiveServiceCatalog,
  fetchLiveSystemWorkbench,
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
