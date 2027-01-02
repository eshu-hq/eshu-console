// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SystemWorkspace } from "./SystemWorkspace";

function jsonEnvelope(data: unknown): Response {
  return new Response(JSON.stringify({ data, truth: { level: "exact" }, error: null }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("SystemWorkspace", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders reconciled collector sum and shared repository count", () => {
    const html = renderToStaticMarkup(React.createElement(SystemWorkspace));
    expect(html).toContain("48");
    expect(html).toContain("sum = 48");
    expect(html).toContain("64.2k");
    expect(html).toContain("420 repos");
  });

  it("fetches live system ops and on-call without leaking synthetic collectors, timestamps, or pool counts", async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes("/api/v0/status/operations")) {
          return jsonEnvelope({
            as_of: "2026-12-30T11:22:33Z",
            completeness_state: "complete",
            active_work_source: { source: "postgres_live_queue" },
            queue: {
              outstanding: 3,
              in_flight: 1,
              dead_letter: 0,
              overdue_claims: 0,
              succeeded: 412,
            },
            collectors: [],
          });
        }
        if (url.includes("/api/v0/status/collector-readiness")) {
          return jsonEnvelope({
            readiness: [
              {
                collector_kind: "k8s",
                display_name: "Live Cluster Collector",
                promotion_state: "live",
                health: "healthy",
                observation_count: 912,
              },
            ],
          });
        }
        if (url.includes("/api/v0/incidents/oncall")) {
          return jsonEnvelope({
            schedules: [
              {
                name: "Live Primary",
                escalation_policy_ids: ["EP-Live-1"],
                current_on_calls: [
                  {
                    user_id: "u-live-1",
                    display_name: "Jordan Live",
                    escalation_policy_id: "EP-Live-1",
                    end: new Date(Date.now() + 3600_000).toISOString(),
                    escalation_level: 1,
                  },
                ],
              },
            ],
          });
        }
        if (url.includes("/api/v0/auth/providers")) {
          return jsonEnvelope({ providers: [] });
        }
        return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
      }),
    );

    const { container } = render(<SystemWorkspace dataMode="live" />);

    await waitFor(() => {
      expect(container.textContent).toContain("Live Cluster Collector");
      expect(container.textContent).toContain("postgres_live_queue");
    });

    expect(requestedUrls.some((u) => u.includes("/api/v0/status/operations"))).toBe(true);
    expect(requestedUrls.some((u) => u.includes("/api/v0/incidents/oncall"))).toBe(true);
    expect(container.textContent).toContain("2026-12-30T11:22:33Z");
    expect(container.textContent).not.toContain("420 repos");
    expect(container.textContent).not.toContain("2026-12-29T00:42:49Z");
    expect(container.textContent).not.toContain("4 / 12 conns");
    expect(container.textContent).not.toContain("sum = 48");

    fireEvent.click(screen.getByRole("tab", { name: /Changes, Observability & On-Call/i }));
    await waitFor(() => {
      expect(container.textContent).toContain("Jordan Live");
    });
  });

  describe("Extensions & Rule Packs tab", () => {
    function openRulePacksTab(): void {
      fireEvent.click(screen.getByRole("tab", { name: /Extensions & Rule Packs/i }));
    }

    function systemStatusFetch(url: string): Response | null {
      if (url.includes("/api/v0/status/operations")) {
        return jsonEnvelope({ queue: {}, collectors: [] });
      }
      if (url.includes("/api/v0/status/collector-readiness")) {
        return jsonEnvelope({ readiness: [] });
      }
      if (url.includes("/api/v0/incidents/oncall")) {
        return jsonEnvelope({ schedules: [] });
      }
      if (url.includes("/api/v0/auth/providers")) {
        return jsonEnvelope({ providers: [] });
      }
      return null;
    }

    it("lists fixture rule packs and inspects a pack detail in fixtures mode", () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal("fetch", fetchSpy);
      const { container } = render(<SystemWorkspace />);
      openRulePacksTab();

      const table = screen.getByRole("table", { name: "Installed rule packs" });
      for (const name of [
        "aws-ec2-uses-profile@1.2.0",
        "aws-s3-logs-to@0.9.1",
        "codeowners-ownership@2.0.0",
        "k8s-workload-image@1.4.3",
      ]) {
        expect(table.textContent).toContain(name);
      }
      expect(table.textContent).toContain("shadow");
      expect(table.textContent).toContain("reducer.cloud");
      expect(table.textContent).toContain("edge:USES_PROFILE");
      expect(table.textContent).toContain("3f9a1c27b84e");
      expect(fetchSpy).not.toHaveBeenCalled();

      const detail = screen.getByRole("region", { name: "Rule pack detail" });
      expect(detail.textContent).toContain("Select a rule pack");

      const inspect = screen.getByRole("button", {
        name: "Inspect rule pack codeowners-ownership@2.0.0",
      });
      fireEvent.click(inspect);
      expect(inspect.getAttribute("aria-pressed")).toBe("true");
      expect(detail.textContent).toContain("Rule Pack: codeowners-ownership@2.0.0");
      expect(detail.textContent).toContain("rule_pack:codeowners-ownership");
      expect(detail.textContent).toContain("serving");
      expect(detail.textContent).toContain("longest-path-wins");
      expect(detail.textContent).toContain("git.codeowners");
      expect(detail.textContent).toContain("3,104");
      expect(detail.textContent).toContain("2026-12-29T00:12:40Z");
      expect(container.textContent).not.toContain("Rule packs unavailable");
    });

    it("loads live rule packs and fetches pack detail by encoded name", async () => {
      const requestedUrls: string[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL) => {
          const url = String(input);
          requestedUrls.push(url);
          const sys = systemStatusFetch(url);
          if (sys) return sys;
          if (url.endsWith("/api/v0/rule-packs")) {
            return jsonEnvelope({
              rule_packs: [
                {
                  name: "live-pack",
                  version: "3.1.0",
                  domain: "cloud.gcp",
                  source: "extension",
                  status: "active",
                  pack_digest: "sha256:0123456789abcdef0123456789abcdef",
                  evidence_source: "gcp_cloud.instance",
                  worker_lane: "reducer.cloud",
                  granted_outputs: ["edge:RUNS_AS"],
                  updated_at: "2026-12-30T10:00:00Z",
                },
              ],
            });
          }
          if (url.endsWith("/api/v0/rule-packs/live-pack")) {
            return jsonEnvelope({
              name: "live-pack",
              version: "3.1.0",
              domain: "cloud.gcp",
              source: "extension",
              status: "active",
              pack_digest: "sha256:0123456789abcdef0123456789abcdef",
              provenance_prefix: "rule_pack:live-pack",
              readiness_phase: "serving",
              rule_count: 7,
              description: "Live detail description",
              inputs: ["gcp_cloud.instance"],
              grants: { RUNS_AS: "cloud.gcp" },
              rules: [{ id: "service-account-match", kind: "join" }],
              decision_counts: { admitted: 42, rejected: 1 },
            });
          }
          return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
        }),
      );

      const { container } = render(<SystemWorkspace dataMode="live" />);
      openRulePacksTab();
      await waitFor(() => {
        expect(container.textContent).toContain("live-pack@3.1.0");
      });
      expect(container.textContent).not.toContain("aws-ec2-uses-profile");
      expect(container.textContent).toContain("0123456789ab");

      fireEvent.click(screen.getByRole("button", { name: "Inspect rule pack live-pack@3.1.0" }));
      const detail = screen.getByRole("region", { name: "Rule pack detail" });
      await waitFor(() => {
        expect(detail.textContent).toContain("Live detail description");
      });
      expect(detail.textContent).toContain("rule_pack:live-pack");
      expect(detail.textContent).toContain("service-account-match");
      expect(detail.textContent).toContain("RUNS_AS: cloud.gcp");
      expect(detail.textContent).toContain("42");
      expect(requestedUrls.some((u) => u.endsWith("/api/v0/rule-packs/live-pack"))).toBe(true);
    });

    it("shows an informative notice instead of an error when the API lacks rule-pack routes (404)", async () => {
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL) => {
          const sys = systemStatusFetch(String(input));
          if (sys) return sys;
          return new Response(
            JSON.stringify({ error: { code: "not_found", message: "route not found" } }),
            { status: 404, headers: { "Content-Type": "application/json" } },
          );
        }),
      );

      const { container } = render(<SystemWorkspace dataMode="live" />);
      openRulePacksTab();
      await waitFor(() => {
        expect(container.textContent).toContain("does not serve /api/v0/rule-packs yet");
      });
      expect(screen.getAllByRole("note")[0]?.textContent).toContain("Upgrade eshu-api");
      expect(container.textContent).toContain("Rule-pack catalog not served by this API.");
      expect(container.textContent).not.toContain("Rule packs unavailable:");
      expect(container.textContent).not.toContain("aws-ec2-uses-profile");
    });

    it("keeps list summary fields and a notice when live pack detail returns 404", async () => {
      const requestedUrls: string[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL) => {
          const url = String(input);
          requestedUrls.push(url);
          const sys = systemStatusFetch(url);
          if (sys) return sys;
          if (url.endsWith("/api/v0/rule-packs")) {
            return jsonEnvelope([
              {
                name: "orphan/pack",
                version: "0.1.0",
                domain: "misc",
                source: "extension",
                status: "disabled",
                pack_digest: "sha256:ffffeeeeddddccccbbbbaaaa99998888",
                provenance_prefix: "rule_pack:orphan",
              },
            ]);
          }
          return new Response(JSON.stringify({ error: { message: "unknown pack" } }), {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }),
      );

      render(<SystemWorkspace dataMode="live" />);
      openRulePacksTab();
      const inspect = await screen.findByRole("button", {
        name: "Inspect rule pack orphan/pack@0.1.0",
      });
      fireEvent.click(inspect);
      const detail = screen.getByRole("region", { name: "Rule pack detail" });
      await waitFor(() => {
        expect(detail.textContent).toContain("was not found");
      });
      expect(detail.textContent).toContain("Showing catalog summary fields only.");
      expect(detail.textContent).toContain("rule_pack:orphan");
      expect(detail.textContent).not.toContain("Rule pack detail unavailable:");
      expect(requestedUrls.some((u) => u.endsWith("/api/v0/rule-packs/orphan%2Fpack"))).toBe(true);
    });
  });
});
