// SPDX-License-Identifier: MIT
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React, { Profiler } from "react";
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
      expect(container.textContent).not.toContain("GET /api/v0/rule-packs");

      const inspect = screen.getByRole("button", {
        name: "Inspect rule pack codeowners-ownership@2.0.0",
      });
      fireEvent.click(inspect);
      expect(inspect.getAttribute("aria-pressed")).toBe("true");
      expect(detail.textContent).toContain("Rule Pack: codeowners-ownership@2.0.0");
      expect(detail.textContent).toContain("rule_pack:codeowners-ownership");
      expect(detail.textContent).not.toContain("pack_digest");
      expect(detail.textContent).not.toContain("worker_lane");
      expect(detail.textContent).not.toContain("decision_counts");
      expect(detail.textContent).toContain("Digest");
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
      expect(container.textContent).toContain("This API does not provide a rule-pack catalog.");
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
      expect(detail.textContent).toContain("Showing the catalog summary only.");
      expect(detail.textContent).toContain("rule_pack:orphan");
      expect(detail.textContent).not.toContain("Rule pack detail unavailable:");
      expect(requestedUrls.some((u) => u.endsWith("/api/v0/rule-packs/orphan%2Fpack"))).toBe(true);
    });

    it("never renders one pack's detail, notice, or error under another pack across rapid or out-of-order switches", async () => {
      const packSummary = (name: string, status: string) => ({
        name,
        version: "1.0.0",
        domain: "d",
        source: "extension",
        status,
        pack_digest: `sha256:${name === "pack-a" ? "aaaa" : "bbbb"}111122223333444455556666`,
      });
      const packDetail = (name: string, description: string) =>
        jsonEnvelope({ ...packSummary(name, "active"), description });
      const pending: { name: string; resolve: (res: Response) => void }[] = [];
      const resolveNext = async (name: string, res: Response): Promise<void> => {
        const idx = pending.findIndex((p) => p.name === name);
        expect(idx, `no pending detail request for ${name}`).toBeGreaterThanOrEqual(0);
        const [entry] = pending.splice(idx, 1);
        await act(async () => {
          entry?.resolve(res);
        });
      };
      vi.stubGlobal(
        "fetch",
        vi.fn(async (input: string | URL) => {
          const url = String(input);
          const sys = systemStatusFetch(url);
          if (sys) return sys;
          if (url.endsWith("/api/v0/rule-packs")) {
            return jsonEnvelope([
              packSummary("pack-a", "active"),
              packSummary("pack-b", "decommissioned"),
            ]);
          }
          const [, rawName] = url.split("/api/v0/rule-packs/");
          if (!rawName) {
            return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
          }
          const name = decodeURIComponent(rawName);
          return new Promise<Response>((resolve) => pending.push({ name, resolve }));
        }),
      );

      // Snapshot the detail region on every commit, including the render that
      // precedes the detail effect, so a one-commit bleed is still caught.
      const snapshots: string[] = [];
      const onRender = () => {
        const region = document.querySelector('[aria-label="Rule pack detail"]');
        if (region) snapshots.push(region.textContent ?? "");
      };
      render(
        <Profiler id="rule-packs" onRender={onRender}>
          <SystemWorkspace dataMode="live" />
        </Profiler>,
      );
      openRulePacksTab();
      const detail = screen.getByRole("region", { name: "Rule pack detail" });
      const inspectA = await screen.findByRole("button", {
        name: "Inspect rule pack pack-a@1.0.0",
      });
      const inspectB = screen.getByRole("button", { name: "Inspect rule pack pack-b@1.0.0" });

      const table = screen.getByRole("table", { name: "Installed rule packs" });
      const decommissioned = within(table).getByText("decommissioned");
      expect(decommissioned.classList.contains("rose")).toBe(true);

      fireEvent.click(inspectA);
      await resolveNext("pack-a", packDetail("pack-a", "Pack A description"));
      await waitFor(() => expect(detail.textContent).toContain("Pack A description"));

      // Pack A is loaded; switching to B must show B as loading, not A's body.
      fireEvent.click(inspectB);
      expect(detail.textContent).toContain("Rule Pack: pack-b@1.0.0");
      expect(detail.textContent).toContain("Loading rule pack detail");
      expect(detail.textContent).not.toContain("Pack A description");

      // Rapid A -> B while both are in flight. The client shares the still
      // in-flight B request, so A's later-issued response lands first.
      fireEvent.click(inspectA);
      fireEvent.click(inspectB);
      await resolveNext(
        "pack-a",
        new Response(JSON.stringify({ error: { message: "registry offline" } }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        }),
      );
      expect(detail.textContent).toContain("Loading rule pack detail");
      expect(detail.textContent).not.toContain("registry offline");
      await resolveNext("pack-b", packDetail("pack-b", "Pack B description"));
      await waitFor(() => expect(detail.textContent).toContain("Pack B description"));

      // Rapid A -> B again; B answers first and A's stale success lands late.
      fireEvent.click(inspectA);
      fireEvent.click(inspectB);
      await resolveNext("pack-b", packDetail("pack-b", "Pack B description"));
      await resolveNext("pack-a", packDetail("pack-a", "Pack A description"));
      await waitFor(() => expect(detail.textContent).toContain("Pack B description"));
      expect(detail.textContent).toContain("Rule Pack: pack-b@1.0.0");
      expect(detail.textContent).not.toContain("Pack A description");
      expect(detail.textContent).not.toContain("registry offline");
      expect(pending).toHaveLength(0);

      const underB = snapshots.filter((s) => s.includes("Rule Pack: pack-b@1.0.0"));
      expect(underB.length).toBeGreaterThan(0);
      for (const snap of underB) {
        expect(snap).not.toContain("Pack A description");
        expect(snap).not.toContain("registry offline");
        expect(snap).not.toContain("HTTP 503");
      }
      const underA = snapshots.filter((s) => s.includes("Rule Pack: pack-a@1.0.0"));
      for (const snap of underA) {
        expect(snap).not.toContain("Pack B description");
      }
    });

    it("does not request a fixture pack's detail from the live API after switching data modes", async () => {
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
                name: "live-only-pack",
                version: "9.0.0",
                domain: "d",
                source: "extension",
                status: "active",
                pack_digest: "sha256:cccc111122223333444455556666",
              },
            ]);
          }
          return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
        }),
      );

      const { rerender } = render(<SystemWorkspace dataMode="fixtures" />);
      openRulePacksTab();
      fireEvent.click(
        screen.getByRole("button", { name: "Inspect rule pack codeowners-ownership@2.0.0" }),
      );
      const detail = screen.getByRole("region", { name: "Rule pack detail" });
      expect(detail.textContent).toContain("Rule Pack: codeowners-ownership@2.0.0");

      rerender(<SystemWorkspace dataMode="live" />);
      await screen.findByRole("button", { name: "Inspect rule pack live-only-pack@9.0.0" });
      expect(requestedUrls.some((u) => u.includes("/api/v0/rule-packs/"))).toBe(false);
      expect(detail.textContent).toContain("Select a rule pack");
      expect(detail.textContent).not.toContain("codeowners-ownership");
    });
  });
});
