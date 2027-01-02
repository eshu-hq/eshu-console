// SPDX-License-Identifier: MIT
import { cleanup, render, waitFor } from "@testing-library/react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ServiceStoryWorkspace } from "./ServiceStoryWorkspace";
import { SERVICE_STORIES } from "../../data/realShapeFixtures";

function jsonEnvelope(data: unknown): Response {
  return new Response(JSON.stringify({ data, truth: { level: "exact" }, error: null }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("ServiceStoryWorkspace", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders Hero, Export controls, 5-Stage Visual Spine, and Environment Parity Matrix", () => {
    const html = renderToStaticMarkup(
      React.createElement(ServiceStoryWorkspace, {
        selectedServiceId: SERVICE_STORIES[0].serviceId,
        onSelectServiceId: () => {},
        onOpenSecurity: () => {},
        onOpenAtlasGraph: () => {},
      }),
    );
    expect(html).toContain("checkout-api");
    expect(html).toContain("Export MD");
    expect(html).toContain("1 · Code &amp; Repo");
    expect(html).toContain("5 · Security &amp; Risk");
    expect(html).toContain("Environment Parity Matrix");
    expect(html).toContain("Legacy Runtime");
  });

  it("fetches live catalog and story and does not leak synthetic fixture services when dataMode is live", async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes("/api/v0/catalog")) {
          return jsonEnvelope({
            services: [
              {
                id: "workload:live-ledger",
                name: "live-ledger-worker",
                kind: "service",
                repo_id: "repo:live-ledger",
                repo_name: "live-org/live-ledger-worker",
                environments: ["staging-west"],
              },
            ],
          });
        }
        if (url.includes("/api/v0/services/workload%3Alive-ledger/story")) {
          return jsonEnvelope({
            story: "Live ledger worker processes settlement jobs.",
            service_context: {
              workload: { id: "workload:live-ledger", name: "live-ledger-worker", kind: "service" },
              repository: {
                id: "repo:live-ledger",
                name: "live-org/live-ledger-worker",
                default_branch: "main",
              },
              instances: [
                {
                  environment: "staging-west",
                  platform_kind: "kubernetes",
                  cluster: "eks-live-west",
                  namespace: "settlement",
                },
              ],
            },
          });
        }
        return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
      }),
    );

    const { container } = render(
      <ServiceStoryWorkspace
        dataMode="live"
        selectedServiceId=""
        onSelectServiceId={() => {}}
        onOpenSecurity={() => {}}
        onOpenAtlasGraph={() => {}}
      />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain("live-ledger-worker");
    });

    expect(requestedUrls.some((u) => u.includes("/api/v0/catalog"))).toBe(true);
    expect(
      requestedUrls.some((u) => u.includes("/api/v0/services/workload%3Alive-ledger/story")),
    ).toBe(true);
    expect(container.textContent).not.toContain("checkout-api");
    expect(container.textContent).not.toContain("acme-org/checkout-api");
    expect(container.textContent).not.toContain("Legacy Runtime");
  });

  it("renders an empty live catalog without literal markdown backticks", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes("/api/v0/catalog")) {
          return jsonEnvelope({ services: [] });
        }
        return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
      }),
    );

    const { container } = render(
      <ServiceStoryWorkspace
        dataMode="live"
        selectedServiceId=""
        onSelectServiceId={() => {}}
        onOpenSecurity={() => {}}
        onOpenAtlasGraph={() => {}}
      />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain("No services observed");
    });
    expect(container.textContent).not.toContain("`");
    expect(container.querySelector("code")?.textContent).toBe("/api/v0/catalog");
  });
});
