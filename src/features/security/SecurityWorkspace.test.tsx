// SPDX-License-Identifier: MIT
import { cleanup, render, waitFor } from "@testing-library/react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SecurityWorkspace } from "./SecurityWorkspace";

function jsonEnvelope(data: unknown): Response {
  return new Response(JSON.stringify({ data, truth: { level: "exact" }, error: null }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("SecurityWorkspace", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders Command & Top Actions with real correlation bridges and fix buckets", () => {
    const html = renderToStaticMarkup(
      React.createElement(SecurityWorkspace, {
        initialTab: "command",
        onOpenServiceStory: () => {},
      }),
    );
    expect(html).toContain("Top Ranked Remediation Actions (4 candidates)");
    expect(html).toContain("Actionable Compute Fix Buckets");
    expect(html).toContain("98.2%");
  });

  it("renders 5-Column CVE Correlation Explainer with explicit Missing Bridges", () => {
    const html = renderToStaticMarkup(
      React.createElement(SecurityWorkspace, {
        initialTab: "correlation",
        initialCveId: "CVE-2026-00101",
        onOpenServiceStory: () => {},
      }),
    );
    expect(html).toContain("CVE-2026-00101");
    expect(html).toContain("Why Some Hops Are Unproven");
    expect(html).toContain("no_sbom_attachment");
    expect(html).toContain("no_direct_code_to_cloud_artifact_bridge");
  });

  it("renders Network & Edge tab with non-assertive Cloudflare status heading", () => {
    const html = renderToStaticMarkup(
      React.createElement(SecurityWorkspace, {
        initialTab: "network",
        onOpenServiceStory: () => {},
      }),
    );
    expect(html).toContain("Cloudflare Edge &amp; DNS (Status Not Queried)");
    expect(html).not.toContain("Cloudflare Edge &amp; DNS Unavailable (Collector Unconfigured)");
    expect(html).toContain("GET /api/v0/security/network/security-groups");
  });

  it("fetches live security telemetry and does not leak synthetic findings when dataMode is live", async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes("/api/v0/security/posture")) {
          return jsonEnvelope({
            code_supply_chain: {
              total_findings: 19,
              affected_findings: 6,
              affected_repos: 2,
              affected_packages: 3,
            },
            cloud_findings: {
              total_findings: 4,
              by_source_service: { inspector2: 4 },
              exploit_available: 1,
              fix_available: 3,
            },
            toxic_hosts: { total_findings: 1, unique_hosts: 1, by_severity: { critical: 1 } },
            hardcoded_secrets: { candidate_count: 0 },
            correlation_coverage: {
              oci_labeled_pct: 77.5,
              iac_owned_pct: 52,
              k8s_workload_linked_pct: 41,
              sbom_coverage_pct: 12,
              dependabot_matched_pct: null,
              observed_counts: {},
            },
          });
        }
        if (url.includes("/api/v0/security/remediation/top-actions")) {
          return jsonEnvelope({
            actions: [
              {
                rank: 1,
                action_id: "act-live-99",
                category: "Dependency",
                title: "Upgrade live-crypto for CVE-2026-99404",
                score: 880,
                affected_code_repos: 2,
              },
            ],
          });
        }
        if (url.includes("/api/v0/security/compute-posture/summary")) {
          return jsonEnvelope({
            totals: {
              total_resources: 8,
              total_findings_count: 14,
              critical_with_exploit_and_fix_count: 1,
              fix_os_update: 5,
              fix_kernel_reboot: 2,
              fix_app_dep: 6,
              no_fix_yet: 1,
            },
          });
        }
        if (url.includes("/api/v0/supply-chain/impact/findings")) {
          return jsonEnvelope({
            findings: [
              {
                finding_id: "live-f-1",
                cve_id: "CVE-2026-99404",
                package_name: "live-crypto",
                ecosystem: "npm",
                observed_version: "1.2.3",
                cvss_score: 9.4,
                priority_bucket: "critical_immediate",
                provenance: { selected_severity_label: "critical" },
                impact_status: "affected_exact",
                known_exploited: true,
                remediation: { first_patched_version: "1.2.9", parent_package: "live-sdk" },
                repository_name: "live-org/live-ledger-worker",
                service_ids: ["workload:live-ledger"],
              },
            ],
          });
        }
        if (url.includes("/api/v0/security/toxic-combinations")) {
          return jsonEnvelope({
            findings: [
              {
                uid: "tox-live-1",
                rule_id: "public_admin",
                severity: "critical",
                risk_score: 92,
                factor_count: 3,
                host: {
                  resource_id: "i-live-bastion",
                  account_name: "live-sec",
                  region: "us-west-2",
                  instance_profile: "live-ops-role",
                },
              },
            ],
          });
        }
        if (url.includes("/api/v0/security/code-scanning/alerts")) {
          return jsonEnvelope({ alerts: [] });
        }
        if (url.includes("/api/v0/security/secret-scanning/alerts")) {
          return jsonEnvelope({ alerts: [] });
        }
        if (url.includes("/api/v0/security/network/security-groups")) {
          return jsonEnvelope({ total_matched: 0, security_groups: [] });
        }
        if (url.includes("/api/v0/security/trusted-advisor/checks/summary")) {
          return jsonEnvelope({ checks: [] });
        }
        return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
      }),
    );

    const { container } = render(
      <SecurityWorkspace dataMode="live" initialTab="command" onOpenServiceStory={() => {}} />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain("act-live-99");
      expect(container.textContent).toContain("Inspect CVE-2026-99404 Correlation");
    });

    expect(requestedUrls.some((u) => u.includes("/api/v0/security/posture"))).toBe(true);
    expect(requestedUrls.some((u) => u.includes("/api/v0/supply-chain/impact/findings"))).toBe(
      true,
    );
    expect(container.textContent).toContain("77.5%");
    expect(container.textContent).not.toContain("CVE-2026-00101");
    expect(container.textContent).not.toContain("CVE-2026-00912");
    expect(container.textContent).not.toContain("98.2%");
  });

  it("distinguishes ready_zero_findings from evidence_incomplete in the empty vulnerability table", async () => {
    const stubSecurityApi = (readiness: Record<string, unknown>) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL) => {
          const url = String(input);
          if (url.includes("/api/v0/supply-chain/impact/findings")) {
            return jsonEnvelope({
              findings: [],
              readiness,
            });
          }
          if (url.includes("/api/v0/security/posture")) {
            return jsonEnvelope({
              code_supply_chain: { total_findings: 0, affected_findings: 0 },
              cloud_findings: { total_findings: 0 },
              toxic_hosts: { total_findings: 0, unique_hosts: 0 },
              hardcoded_secrets: { candidate_count: 0 },
              correlation_coverage: {},
            });
          }
          if (url.includes("/api/v0/security/remediation/top-actions")) {
            return jsonEnvelope({ actions: [] });
          }
          if (url.includes("/api/v0/security/compute-posture/summary")) {
            return jsonEnvelope({ totals: {} });
          }
          if (url.includes("/api/v0/security/toxic-combinations")) {
            return jsonEnvelope({ findings: [] });
          }
          if (url.includes("/api/v0/supply-chain/code-scanning/alerts")) {
            return jsonEnvelope({ alerts: [] });
          }
          if (url.includes("/api/v0/supply-chain/secret-scanning/alerts")) {
            return jsonEnvelope({ alerts: [] });
          }
          if (url.includes("/api/v0/security/network/security-groups")) {
            return jsonEnvelope({ total_matched: 0, security_groups: [] });
          }
          if (url.includes("/api/v0/security/trusted-advisor/checks/summary")) {
            return jsonEnvelope({ summary: {} });
          }
          return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
        }),
      );
    };

    // Case 1: Checks finished cleanly with zero findings
    stubSecurityApi({
      readiness_state: "ready_zero_findings",
      freshness: "fresh",
      missing_evidence: [],
      incomplete_reasons: [],
      counts: { findings_returned: 0, findings_truncated: false, evidence_facts_total: 42 },
    });

    const readyRender = render(
      <SecurityWorkspace dataMode="live" initialTab="vulns" onOpenServiceStory={() => {}} />,
    );
    await waitFor(() => {
      expect(readyRender.container.textContent).toContain("ready_zero_findings");
    });
    expect(readyRender.container.textContent).toMatch(/checks completed/i);
    expect(readyRender.container.textContent).not.toMatch(/did not finish/i);

    readyRender.unmount();
    vi.restoreAllMocks();

    // Case 2: Evidence incomplete with missing evidence reasons
    stubSecurityApi({
      readiness_state: "evidence_incomplete",
      freshness: "partial",
      missing_evidence: ["advisory_sources", "sbom_or_image_evidence"],
      incomplete_reasons: ["osv:failed:alpine:v3.17"],
      counts: { findings_returned: 0, findings_truncated: false, evidence_facts_total: 0 },
    });

    const incompleteRender = render(
      <SecurityWorkspace dataMode="live" initialTab="vulns" onOpenServiceStory={() => {}} />,
    );
    await waitFor(() => {
      expect(incompleteRender.container.textContent).toContain("evidence_incomplete");
    });
    expect(incompleteRender.container.textContent).toMatch(/did not finish/i);
    expect(incompleteRender.container.textContent).toContain("advisory_sources");
    expect(incompleteRender.container.textContent).toContain("sbom_or_image_evidence");
    expect(incompleteRender.container.textContent).toContain("osv:failed:alpine:v3.17");
    expect(incompleteRender.container.textContent).not.toContain("ready_zero_findings");

    incompleteRender.unmount();
    vi.restoreAllMocks();

    // Case 3: Target collection still in progress (target_incomplete)
    stubSecurityApi({
      readiness_state: "target_incomplete",
      freshness: "pending",
      missing_evidence: ["target_collection_incomplete"],
      incomplete_reasons: ["osv:pending:debian:12"],
      counts: { findings_returned: 0, findings_truncated: false, evidence_facts_total: 4 },
    });

    const targetIncompleteRender = render(
      <SecurityWorkspace dataMode="live" initialTab="vulns" onOpenServiceStory={() => {}} />,
    );
    await waitFor(() => {
      expect(targetIncompleteRender.container.textContent).toContain("target_incomplete");
    });
    expect(targetIncompleteRender.container.textContent).toMatch(
      /target collection is still in progress/i,
    );
    expect(targetIncompleteRender.container.textContent).toContain("target_collection_incomplete");
    expect(targetIncompleteRender.container.textContent).toContain("osv:pending:debian:12");
  });

  it("surfaces coverage-limited unsupported targets and missing evidence on ready_zero_findings and ready_with_findings", async () => {
    const stubSecurityApi = (findingsResponse: Response) => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL) => {
          const url = String(input);
          if (url.includes("/api/v0/supply-chain/impact/findings")) {
            return findingsResponse;
          }
          if (url.includes("/api/v0/security/posture")) {
            return jsonEnvelope({
              code_supply_chain: { total_findings: 1, affected_findings: 1 },
              cloud_findings: { total_findings: 0 },
              toxic_hosts: { total_findings: 0, unique_hosts: 0 },
              hardcoded_secrets: { candidate_count: 0 },
              correlation_coverage: {},
            });
          }
          if (url.includes("/api/v0/security/remediation/top-actions")) {
            return jsonEnvelope({ actions: [] });
          }
          if (url.includes("/api/v0/security/compute-posture/summary")) {
            return jsonEnvelope({ totals: {} });
          }
          if (url.includes("/api/v0/security/toxic-combinations")) {
            return jsonEnvelope({ findings: [] });
          }
          if (url.includes("/api/v0/supply-chain/code-scanning/alerts")) {
            return jsonEnvelope({ alerts: [] });
          }
          if (url.includes("/api/v0/supply-chain/secret-scanning/alerts")) {
            return jsonEnvelope({ alerts: [] });
          }
          if (url.includes("/api/v0/security/network/security-groups")) {
            return jsonEnvelope({ total_matched: 0, security_groups: [] });
          }
          if (url.includes("/api/v0/security/trusted-advisor/checks/summary")) {
            return jsonEnvelope({ summary: {} });
          }
          return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
        }),
      );
    };

    // Case 1: ready_zero_findings with unsupported_targets must warn about limited coverage
    stubSecurityApi(
      jsonEnvelope({
        findings: [],
        readiness: {
          readiness_state: "ready_zero_findings",
          freshness: "fresh",
          missing_evidence: [],
          incomplete_reasons: [],
          unsupported_targets: [
            {
              target_kind: "container_image",
              ecosystem: "alpine",
              reason: "unsupported_os_release",
              count: 3,
            },
          ],
          counts: { findings_returned: 0, findings_truncated: false, evidence_facts_total: 18 },
        },
      }),
    );

    const zeroUnsupportedRender = render(
      <SecurityWorkspace dataMode="live" initialTab="vulns" onOpenServiceStory={() => {}} />,
    );
    await waitFor(() => {
      expect(zeroUnsupportedRender.container.textContent).toContain("ready_zero_findings");
    });
    expect(zeroUnsupportedRender.container.textContent).toContain("Unsupported targets:");
    expect(zeroUnsupportedRender.container.textContent).toContain(
      "container_image (alpine): unsupported_os_release ×3",
    );
    expect(zeroUnsupportedRender.container.textContent).toMatch(
      /evaluated targets only.*some targets are unsupported/i,
    );
    expect(zeroUnsupportedRender.container.textContent).not.toContain(
      "completed with zero findings",
    );

    zeroUnsupportedRender.unmount();
    vi.restoreAllMocks();

    // Case 2: ready_with_findings with unsupported_targets and missing_evidence must render above-table notice
    stubSecurityApi(
      jsonEnvelope({
        findings: [
          {
            finding_id: "live-f-2",
            cve_id: "CVE-2026-88100",
            package_name: "openssl",
            ecosystem: "deb",
            observed_version: "3.0.1",
            cvss_score: 8.8,
            priority_bucket: "high",
            impact_status: "affected_exact",
            known_exploited: false,
            remediation: { first_patched_version: "3.0.9" },
            repository_name: "live-org/payments",
            service_ids: ["workload:payments"],
          },
        ],
        readiness: {
          readiness_state: "ready_with_findings",
          freshness: "fresh",
          missing_evidence: ["sbom_or_image_evidence"],
          incomplete_reasons: [],
          unsupported_targets: [
            {
              target_kind: "package_lock",
              ecosystem: "cargo",
              reason: "parser_unsupported",
              count: 2,
            },
          ],
          counts: { findings_returned: 1, findings_truncated: false, evidence_facts_total: 30 },
        },
      }),
    );

    const withFindingsUnsupportedRender = render(
      <SecurityWorkspace dataMode="live" initialTab="vulns" onOpenServiceStory={() => {}} />,
    );
    await waitFor(() => {
      expect(withFindingsUnsupportedRender.container.textContent).toContain("CVE-2026-88100");
    });
    expect(withFindingsUnsupportedRender.container.textContent).toContain("ready_with_findings");
    expect(withFindingsUnsupportedRender.container.textContent).toContain("Unsupported targets:");
    expect(withFindingsUnsupportedRender.container.textContent).toContain(
      "package_lock (cargo): parser_unsupported ×2",
    );
    expect(withFindingsUnsupportedRender.container.textContent).toContain("Missing evidence:");
    expect(withFindingsUnsupportedRender.container.textContent).toContain("sbom_or_image_evidence");
    expect(withFindingsUnsupportedRender.container.textContent).toMatch(
      /evaluated targets only.*some targets are unsupported/i,
    );
  });

  it("shows load-failure state in the vulnerability table when only the findings endpoint fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes("/api/v0/supply-chain/impact/findings")) {
          return new Response(
            JSON.stringify({
              data: null,
              truth: null,
              error: { code: "upstream_unavailable", message: "Findings store unavailable" },
            }),
            { status: 503, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/api/v0/security/posture")) {
          return jsonEnvelope({
            code_supply_chain: { total_findings: 5, affected_findings: 2 },
            cloud_findings: { total_findings: 1 },
            toxic_hosts: { total_findings: 0, unique_hosts: 0 },
            hardcoded_secrets: { candidate_count: 0 },
            correlation_coverage: {},
          });
        }
        if (url.includes("/api/v0/security/remediation/top-actions")) {
          return jsonEnvelope({ actions: [] });
        }
        if (url.includes("/api/v0/security/compute-posture/summary")) {
          return jsonEnvelope({ totals: {} });
        }
        if (url.includes("/api/v0/security/toxic-combinations")) {
          return jsonEnvelope({ findings: [] });
        }
        if (url.includes("/api/v0/supply-chain/code-scanning/alerts")) {
          return jsonEnvelope({ alerts: [] });
        }
        if (url.includes("/api/v0/supply-chain/secret-scanning/alerts")) {
          return jsonEnvelope({ alerts: [] });
        }
        if (url.includes("/api/v0/security/network/security-groups")) {
          return jsonEnvelope({ total_matched: 0, security_groups: [] });
        }
        if (url.includes("/api/v0/security/trusted-advisor/checks/summary")) {
          return jsonEnvelope({ summary: {} });
        }
        return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
      }),
    );

    const { container } = render(
      <SecurityWorkspace dataMode="live" initialTab="vulns" onOpenServiceStory={() => {}} />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain("Vulnerability findings could not be loaded");
    });
    expect(container.textContent).toContain("Findings store unavailable");
    expect(container.textContent).not.toContain("No vulnerability findings returned.");
  });
});
