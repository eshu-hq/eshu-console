// mockApi.ts — Playwright route-based mock for Eshu Console v2 live API endpoints.
//
// Installed via page.route('**/eshu-api/**', ...) before the app boots.

import type { Page } from "playwright";

export const truth = {
  basis: "e2e_mock",
  capability: "e2e_mock",
  freshness: { state: "fresh" as const },
  level: "exact" as const,
  profile: "e2e",
};

export function envelope<T>(data: T, capability: string, error: unknown = null) {
  return { data, error, truth: { ...truth, capability } };
}

// Synthetic rule-pack catalog served by GET /api/v0/rule-packs{,/:name}.
export const mockRulePacks = [
  {
    name: "aws-ec2-uses-profile",
    version: "1.2.0",
    domain: "cloud.aws",
    source: "builtin",
    status: "active",
    pack_digest: "sha256:3f9a1c27b84e5d0a6c1f2e3d4b5a69788796a5b4c3d2e1f00112233445566778",
    evidence_source: "aws_cloud.ec2_instance",
    worker_lane: "reducer.cloud",
    provenance_prefix: "rule_pack:aws-ec2-uses-profile",
    description: "Links EC2 instances to the IAM instance profile they launch with.",
    granted_outputs: ["edge:USES_PROFILE"],
    updated_at: "2026-12-28T18:04:11Z",
    created_at: "2026-11-02T09:15:00Z",
    readiness_phase: "serving",
    rule_count: 2,
    inputs: ["aws_cloud.ec2_instance", "aws_cloud.iam_instance_profile"],
    grants: [{ output: "edge:USES_PROFILE", scope: "cloud.aws" }],
    rules: [
      { id: "instance-profile-arn-match", kind: "join" },
      { id: "terminated-instance-skip", kind: "filter" },
    ],
    decision_counts: { admitted: 1184, rejected: 22 },
  },
  {
    name: "codeowners-ownership",
    version: "2.0.0",
    domain: "ownership",
    source: "builtin",
    status: "shadow",
    pack_digest: "sha256:5b2d8e4f6a1c3b7d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d",
    evidence_source: "git.codeowners",
    worker_lane: "reducer.ownership",
    provenance_prefix: "rule_pack:codeowners-ownership",
    description: "Maps CODEOWNERS path patterns to owning teams.",
    granted_outputs: { edges: ["OWNED_BY"] },
    updated_at: "2026-12-29T00:12:40Z",
    created_at: "2026-10-14T16:30:00Z",
    readiness_phase: "shadow",
    rule_count: 1,
    inputs: { facts: ["git.codeowners"] },
    grants: { OWNED_BY: "repository" },
    rules: [{ id: "longest-path-wins", kind: "resolve" }],
    decision_counts: { admitted: 3104, rejected: 57 },
  },
];

const mockRulePackProvenance = {
  name: "codeowners-ownership",
  version: "2.0.0",
  pack_digest: mockRulePacks[1]!.pack_digest,
  truth_level: "derived" as const,
  evidence_source: "git.codeowners",
  matched_rules: ["longest-path-wins"],
};

function rulePackSummary(pack: (typeof mockRulePacks)[number]) {
  return {
    name: pack.name,
    version: pack.version,
    domain: pack.domain,
    source: pack.source,
    status: pack.status,
    pack_digest: pack.pack_digest,
    evidence_source: pack.evidence_source,
    worker_lane: pack.worker_lane,
    provenance_prefix: pack.provenance_prefix,
    description: pack.description,
    granted_outputs: pack.granted_outputs,
    updated_at: pack.updated_at,
  };
}

export async function installMockApi(page: Page): Promise<void> {
  await page.route("**/eshu-api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    let path = url.pathname;
    if (path.startsWith("/eshu-api")) {
      path = path.slice("/eshu-api".length);
    }
    const method = request.method();
    const params = url.searchParams;

    if (method === "GET" && path === "/api/v0/auth/browser-session") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          authenticated: true,
          auth: {
            mode: "browser_session",
            username: "operator",
            all_scopes: true,
            permission_catalog_enforced: true,
          },
          csrf_token: "mock-csrf-token",
          idle_expires_at: new Date(Date.now() + 86_400_000).toISOString(),
          absolute_expires_at: new Date(Date.now() + 86_400_000 * 7).toISOString(),
        }),
      });
    }

    if (method === "GET" && path === "/api/v0/auth/providers") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          providers: [
            {
              provider_config_id: "okta-sso",
              display_label: "Okta SSO",
              provider_kind: "oidc",
              icon_hint: "oidc",
            },
          ],
        }),
      });
    }

    if (method === "GET" && path === "/api/v0/ecosystem/overview") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            { repo_count: 142, workload_count: 38, platform_count: 2, instance_count: 184 },
            "ecosystem.overview",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/catalog") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              services: [
                {
                  id: "workload:repository:r_10000001:checkout-api",
                  name: "checkout-api",
                  kind: "service",
                  repo_id: "repository:r_10000001",
                  repo_name: "checkout-api",
                  domain: "commerce",
                  environments: ["prod-us-east-1", "staging-us-east-1"],
                  instance_count: 6,
                  rule_pack: mockRulePackProvenance,
                },
                {
                  id: "workload:repository:r_10000002:edge-ab-proxy",
                  name: "edge-ab-proxy",
                  kind: "service",
                  repo_id: "repository:r_10000002",
                  repo_name: "edge-ab-proxy",
                  domain: "edge",
                  environments: ["prod-us-east-1"],
                  instance_count: 4,
                },
              ],
              repositories: [
                {
                  id: "repository:r_10000001",
                  name: "checkout-api",
                  repo_slug: "acme/checkout-api",
                },
                {
                  id: "repository:r_10000002",
                  name: "edge-ab-proxy",
                  repo_slug: "acme/edge-ab-proxy",
                },
              ],
            },
            "catalog.list",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/ecosystem/dependency-graph") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              repositories: [
                {
                  id: "repository:r_10000001",
                  name: "checkout-api",
                  repo_slug: "acme/checkout-api",
                  file_count: 540,
                  entity_count: 4820,
                  languages: ["typescript", "yaml"],
                  edges: [
                    {
                      target_id: "repository:r_10000002",
                      verb: "CALLS",
                      truth_level: "derived",
                      rule_pack: mockRulePackProvenance,
                    },
                  ],
                },
                {
                  id: "repository:r_10000002",
                  name: "edge-ab-proxy",
                  repo_slug: "acme/edge-ab-proxy",
                  file_count: 240,
                  entity_count: 2150,
                  languages: ["typescript"],
                  edges: [],
                },
              ],
            },
            "ecosystem.dependency_graph",
          ),
        ),
      });
    }

    if (method === "GET" && path.startsWith("/api/v0/services/") && path.endsWith("/story")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              service_identity: {
                service_id: "workload:repository:r_10000001:checkout-api",
                service_name: "checkout-api",
                repo_id: "repository:r_10000001",
                repo_name: "acme/checkout-api",
                domain: "commerce",
                kind: "service",
              },
              story: "Live checkout-api service story served via /api/v0/services/{id}/story.",
              api_surface: {
                endpoint_count: 12,
                method_count: 18,
                operation_id_count: 12,
                endpoints: [
                  {
                    id: "ep-1",
                    path: "/v1/orders",
                    methods: ["POST"],
                    operation_ids: ["createOrder"],
                  },
                ],
              },
              deployment_lanes: [
                { lane: "k8s_gitops", runtime: "eks", environments: ["prod-us-east-1"] },
              ],
              supply_chain_posture: {
                cve_impact: {
                  total_findings: 20,
                  affected_findings: 6,
                  kev_findings: 1,
                  reachable_findings: 2,
                  by_severity: { critical: 1, high: 2, medium: 2, low: 1 },
                },
                dependabot_alerts: { open: 4 },
                code_scanning_alerts: { open: 1, total: 2 },
              },
              answer_packet: { truth },
            },
            "service.story",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/repositories/language-inventory") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              languages: [
                { language: "typescript", repository_count: 64, file_count: 5200 },
                { language: "go", repository_count: 38, file_count: 3400 },
                { language: "codeowners", repository_count: 120, file_count: 120 },
              ],
            },
            "repositories.language_inventory",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/repositories") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              total: 142,
              repositories: [
                {
                  id: "repository:r_10000001",
                  name: "checkout-api",
                  repo_slug: "acme/checkout-api",
                  group_key: "commerce",
                  workload_count: 2,
                },
                {
                  id: "repository:r_10000002",
                  name: "edge-ab-proxy",
                  repo_slug: "acme/edge-ab-proxy",
                  group_key: "edge",
                  workload_count: 1,
                },
              ],
            },
            "repositories.list",
          ),
        ),
      });
    }

    if (method === "GET" && path.startsWith("/api/v0/repositories/") && path.endsWith("/story")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              story: "Live repository story for acme/checkout-api.",
              semantic_overview: {
                entity_count: 4820,
                language_counts: { typescript: 320, yaml: 42 },
                framework_counts: { "OpenAPI · Node": 1 },
              },
              deployment_overview: {
                workload_count: 2,
                workloads: ["workload:repository:r_10000001:checkout-api"],
              },
            },
            "repositories.story",
          ),
        ),
      });
    }

    if (method === "GET" && path.startsWith("/api/v0/repositories/") && path.endsWith("/stats")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            { file_count: 540, entity_count: 4820, languages: ["typescript", "yaml"] },
            "repositories.stats",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/security/posture") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              code_supply_chain: {
                total_findings: 520,
                affected_findings: 118,
                affected_repos: 24,
                affected_packages: 48,
              },
              cloud_findings: {
                total_findings: 310,
                by_source_service: { inspector2: 240, securityhub: 50, guardduty: 20 },
                exploit_available: 14,
                fix_available: 260,
              },
              toxic_hosts: { total_findings: 12, unique_hosts: 8, by_severity: { critical: 2 } },
              hardcoded_secrets: { candidate_count: 6 },
              correlation_coverage: {
                oci_labeled_pct: 96.4,
                iac_owned_pct: 42.1,
                k8s_workload_linked_pct: 18.5,
                sbom_coverage_pct: 8.2,
                dependabot_matched_pct: null,
                observed_counts: {
                  oci_labeled: 482,
                  container_images: 500,
                  iac_owned: 421,
                  cloud_resources: 1000,
                  k8s_linked: 37,
                  k8s_workloads: 200,
                  sbom_attached: 41,
                },
              },
            },
            "security.posture",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/security/remediation/top-actions") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              actions: [
                {
                  rank: 1,
                  action_id: "dep:CVE-2026-00101",
                  category: "Dependency",
                  title: "Upgrade jackson-databind across affected workloads",
                  score: 840,
                  affected_code_repos: 4,
                  affected_cloud_findings: 2,
                  affected_toxic_hosts: 1,
                },
              ],
            },
            "security.remediation.top_actions",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/security/compute-posture/summary") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              totals: {
                total_resources: 210,
                total_findings_count: 1420,
                critical_with_exploit_and_fix_count: 18,
                fix_os_update: 620,
                fix_kernel_reboot: 340,
                fix_app_dep: 390,
                no_fix_yet: 70,
              },
            },
            "security.compute_posture.summary",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/supply-chain/impact/findings") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              findings: [
                {
                  finding_id: "f-1",
                  cve_id: "CVE-2026-00101",
                  advisory_id: "GHSA-0001-demo-0101",
                  package_name: "jackson-databind",
                  ecosystem: "maven",
                  observed_version: "2.9.6",
                  cvss_score: 9.8,
                  priority_bucket: "critical_immediate",
                  provenance: { selected_severity_label: "critical" },
                  impact_status: "affected_exact",
                  known_exploited: true,
                  fixed_version: "2.9.7",
                  remediation: {
                    first_patched_version: "2.9.7",
                    parent_package: "com.acme:web-core",
                  },
                  repository_name: "acme/checkout-api",
                  service_ids: ["workload:repository:r_10000001:checkout-api"],
                },
              ],
            },
            "supply_chain.impact.findings",
          ),
        ),
      });
    }

    if (
      method === "GET" &&
      path.startsWith("/api/v0/security/cve/") &&
      path.endsWith("/correlation")
    ) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              cve_id: "CVE-2026-00101",
              vulnerability: {
                ghsa_id: "GHSA-0001-demo-0101",
                package_name: "jackson-databind",
                sources: ["NVD", "OSV"],
                epss_score: 0.0968,
                epss_percentile: 0.958,
                fixed_versions: ["2.9.7"],
              },
              code_impact: [
                {
                  repository_name: "acme/checkout-api",
                  manifest_path: "pom.xml",
                  service_id: "workload:repository:r_10000001:checkout-api",
                  service_name: "checkout-api",
                },
              ],
              security_alerts: [{ provider: "GitHub Dependabot", state: "open" }],
              containers_and_sboms: { container_images: [{}], sbom_attachments: [] },
              cloud_runtime: [{ source_service: "AWS Inspector2" }],
              blast_radius: [
                { host_id: "i-0000000000000001", risk_score: 75, account_name: "prod" },
              ],
              missing_bridges: [
                {
                  stage: "sbom",
                  code: "no_sbom_attachment",
                  detail: "No CycloneDX/SPDX SBOM attached to matched OCI digests.",
                },
              ],
              summary: {
                correlates_code_and_cloud: true,
                alerts_count: 1,
                container_images_count: 1,
                sbom_attachments_count: 0,
                cloud_findings_count: 1,
              },
            },
            "security.cve.correlation",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/security/toxic-combinations") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              findings: [
                {
                  uid: "tcf-1",
                  rule_id: "internet_exposed_imdsv1_broad_iam",
                  severity: "critical",
                  risk_score: 95,
                  factor_count: 4,
                  host: {
                    uid: "host-uid-1",
                    resource_id: "i-0000000000000001",
                    name: "prod-web-01",
                    account_id: "111122223333",
                    account_name: "prod-core",
                    region: "us-east-1",
                    instance_profile: "web-role",
                  },
                },
              ],
            },
            "security.toxic_combinations",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/supply-chain/code-scanning/alerts") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              alerts: [
                {
                  alert_key: "codeql-1",
                  provider: "github",
                  repository_name: "acme/checkout-api",
                  rule_id: "js/sql-injection",
                  severity: "high",
                  state: "open",
                  file_path: "src/orders.ts",
                  start_line: 42,
                },
              ],
            },
            "supply_chain.code_scanning.alerts",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/supply-chain/secret-scanning/alerts") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              alerts: [
                {
                  alert_key: "secret-1",
                  provider: "github",
                  repository_name: "acme/checkout-api",
                  secret_type: "generic_api_token",
                  validity: "inactive",
                  state: "open",
                },
              ],
            },
            "supply_chain.secret_scanning.alerts",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/security/trusted-advisor/checks/summary") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              summary: {
                total_checks: 40,
                error_checks: 2,
                error_resources: 5,
                warning_checks: 8,
                warning_resources: 19,
              },
            },
            "security.trusted_advisor.summary",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/security/network/security-groups") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              total_matched: 18,
              security_groups: [
                {
                  resource_id: "sg-0000000000000001",
                  name: "edge-gateway-sg",
                  account_name: "prod-edge",
                  region: "us-east-1",
                  ingress_rule_count: 14,
                  egress_rule_count: 8,
                  internet_ingress_count: 2,
                  internet_egress_count: 1,
                  risk_flags: ["public_ingress"],
                },
              ],
            },
            "security.network.security_groups",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/kubernetes/resources/summary") {
      const groupBy = params.get("group_by") ?? "";
      const allowedGroupBy = new Set([
        "cluster",
        "namespace",
        "kind",
        "environment",
        "node_instance_type",
      ]);
      if (!allowedGroupBy.has(groupBy)) {
        return route.fulfill({
          status: 400,
          contentType: "application/json",
          body: JSON.stringify({
            error: { code: "bad_request", message: `invalid group_by "${groupBy}"` },
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              group_by: groupBy,
              total_objects: 2450,
              total_buckets: 2,
              buckets:
                groupBy === "kind"
                  ? [
                      { value: "Deployment", count: 84 },
                      { value: "Pod", count: 1200 },
                      { value: "ApplicationSet", count: 18 },
                      { value: "Node", count: 32 },
                    ]
                  : [
                      { value: "prod-us-east-1", count: 1800 },
                      { value: "staging-us-east-1", count: 650 },
                    ],
            },
            "kubernetes.resources.summary",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/kubernetes/resources") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              resources: [
                {
                  object_id: "k8s-dep-1",
                  cluster_id: "prod-us-east-1",
                  namespace: "commerce",
                  kind: "Deployment",
                  api_version: "apps/v1",
                  name: "checkout-api",
                  desired_replicas: 3,
                  ready_replicas: 3,
                },
              ],
            },
            "kubernetes.resources",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/images") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              images: [
                {
                  id: "img-1",
                  registry: "ghcr.io",
                  repository: "acme/checkout-api",
                  tag: "v2.4.1",
                  digest: "sha256:0000111122223333",
                },
              ],
            },
            "images.list",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/cloud/resources/summary") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              total: 410,
              groups: [
                { key: "aws_eks_cluster", count: 4 },
                { key: "aws_rds_instance", count: 16 },
              ],
            },
            "cloud.resources.summary",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/replatforming/posture") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              target_cloud: "gcp",
              summary: {
                total_cloud_resources: 410,
                managed_by_iac: 310,
                iac_coverage_percent: 75.6,
                rogue_actionable_count: 24,
              },
            },
            "replatforming.posture",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/status/operations") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              as_of: "2026-12-29T17:00:00Z",
              completeness_state: "complete",
              active_work_source: { source: "postgres_queue" },
              queue: {
                outstanding: 3,
                in_flight: 1,
                dead_letter: 0,
                overdue_claims: 0,
                succeeded: 18420,
              },
              collectors: [],
            },
            "status.operations",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/status/collector-readiness") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              generated_at: "2026-12-29T17:00:00Z",
              readiness: [
                {
                  collector_kind: "git",
                  display_name: "GitHub Repository Sync",
                  promotion_state: "live",
                  health: "healthy",
                  observation_count: 4200,
                  last_proof_at: "2026-12-29T16:59:50Z",
                },
              ],
            },
            "status.collector_readiness",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/incidents/oncall") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              schedules: [
                {
                  name: "Platform Primary",
                  escalation_policy_ids: ["EP-Platform"],
                  current_on_calls: [
                    {
                      user_id: "u-1",
                      display_name: "Alex Rivera",
                      escalation_level: 1,
                      escalation_policy_id: "EP-Platform",
                      end: new Date(Date.now() + 8 * 3600_000).toISOString(),
                    },
                  ],
                },
              ],
            },
            "incidents.oncall",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/rule-packs") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope({ rule_packs: mockRulePacks.map(rulePackSummary) }, "rule_packs.list"),
        ),
      });
    }

    if (method === "GET" && path.startsWith("/api/v0/rule-packs/")) {
      const name = decodeURIComponent(path.slice("/api/v0/rule-packs/".length));
      const pack = mockRulePacks.find((p) => p.name === name);
      if (!pack) {
        return route.fulfill({
          status: 404,
          contentType: "application/json",
          body: JSON.stringify({
            error: { code: "not_found", message: `rule pack ${name} not found` },
          }),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(envelope(pack, "rule_packs.detail")),
      });
    }

    if (method === "GET" && path === "/api/v0/incidents") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(envelope({ incidents: [] }, "incidents.list")),
      });
    }

    return route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({
        error: { code: "not_found", message: `Unmocked E2E route: ${method} ${path}` },
      }),
    });
  });
}
