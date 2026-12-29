// mockApi.ts — Playwright route-based mock for Eshu Console v2 API endpoints.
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

export async function installMockApi(page: Page): Promise<void> {
  await page.route("**/eshu-api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    let path = url.pathname;
    if (path.startsWith("/eshu-api")) {
      path = path.slice("/eshu-api".length);
    }
    const method = request.method();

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
            allowed_permission_features: [
              "identity_admin",
              "runtime_operations",
              "security_read",
              "cloud_read",
              "supply_chain_read",
              "graph_read",
              "ci_cd_read",
            ],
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
        body: JSON.stringify({ providers: [] }),
      });
    }

    if (method === "GET" && path === "/api/v0/ecosystem/overview") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(
          envelope(
            {
              repo_count: 142,
              workload_count: 38,
              platform_count: 2,
              instance_count: 184,
            },
            "ecosystem.overview",
          ),
        ),
      });
    }

    if (method === "GET" && path === "/api/v0/index-status") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: "complete",
          repository_count: 142,
          queue: { outstanding: 0, pending: 0, in_flight: 0, dead_letter: 0, succeeded: 41280 },
          coordinator: { collector_instances: [] },
        }),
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
                service_id: "workload:checkout-api",
                service_name: "checkout-api",
                repo_id: "repository:r_10000001",
                repo_name: "checkout-api",
                domain: "commerce",
                kind: "service",
              },
              story: "Mocked live service story for checkout-api.",
              api_surface: { endpoint_count: 12, method_count: 18, operation_id_count: 12 },
              supply_chain_posture: {
                cve_impact: { total_findings: 6, affected_findings: 2, kev_findings: 1 },
              },
              answer_packet: { truth },
            },
            "service.story",
          ),
        ),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(envelope({}, "e2e.fallback")),
    });
  });
}
