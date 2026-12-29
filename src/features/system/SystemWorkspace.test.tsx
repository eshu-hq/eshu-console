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
});
