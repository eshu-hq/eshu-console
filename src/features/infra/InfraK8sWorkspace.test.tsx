// SPDX-License-Identifier: MIT
import { cleanup, render, waitFor } from "@testing-library/react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { InfraK8sWorkspace } from "./InfraK8sWorkspace";

function jsonEnvelope(data: unknown): Response {
  return new Response(JSON.stringify({ data, truth: { level: "exact" }, error: null }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("InfraK8sWorkspace", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders Kubernetes Live counts, consistent exact-digest percentage, and 4-Hop Inspector", () => {
    const html = renderToStaticMarkup(
      React.createElement(InfraK8sWorkspace, {
        onOpenGlobe: () => {},
        onOpenSecurity: () => {},
        onOpenServiceStory: () => {},
      }),
    );
    expect(html).toContain("18,420");
    expect(html).toContain("840");
    expect(html).toContain("98.2%");
    expect(html).toContain("840 digests");
    expect(html).toContain("Cloud Fleet &amp; Drift (5)");
    expect(html).toContain("1 · Git Commit");
  });

  it("fetches live Kubernetes and cloud telemetry without leaking synthetic fleet fixtures when dataMode is live", async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes("/api/v0/kubernetes/resources/summary?group_by=cluster")) {
          return jsonEnvelope({
            total_objects: 77,
            total_buckets: 1,
            buckets: [{ value: "eks-live-west", count: 77 }],
          });
        }
        if (url.includes("/api/v0/kubernetes/resources/summary?group_by=kind")) {
          return jsonEnvelope({
            total_objects: 77,
            total_buckets: 1,
            buckets: [{ value: "Deployment", count: 12 }],
          });
        }
        if (url.includes("/api/v0/kubernetes/resources")) {
          return jsonEnvelope({
            resources: [
              {
                object_id: "k8s-live-1",
                cluster_id: "eks-live-west",
                namespace: "settlement",
                kind: "Deployment",
                name: "live-ledger-worker",
                desired_replicas: 3,
                ready_replicas: 3,
              },
            ],
          });
        }
        if (url.includes("/api/v0/images")) {
          return jsonEnvelope({
            images: [
              {
                id: "img-live-1",
                repository: "registry.live/live-ledger-worker",
                tag: "v2",
                digest: "sha256:9911aa22",
              },
            ],
          });
        }
        if (url.includes("/api/v0/cloud/resources/summary")) {
          return jsonEnvelope({ total_resources: 14, buckets: [] });
        }
        if (url.includes("/api/v0/replatforming/posture")) {
          return jsonEnvelope({
            target_cloud: "aws",
            summary: {
              total_cloud_resources: 14,
              managed_by_iac: 12,
              iac_coverage_percent: 85.7,
              rogue_actionable_count: 2,
            },
          });
        }
        return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
      }),
    );

    const { container } = render(
      <InfraK8sWorkspace
        dataMode="live"
        onOpenGlobe={() => {}}
        onOpenSecurity={() => {}}
        onOpenServiceStory={() => {}}
      />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain("eks-live-west");
      expect(container.textContent).toContain("live-ledger-worker");
    });

    expect(
      requestedUrls.some((u) =>
        u.includes("/api/v0/kubernetes/resources/summary?group_by=cluster"),
      ),
    ).toBe(true);
    expect(container.textContent).not.toContain("18,420");
    expect(container.textContent).not.toContain("840 digests");
    expect(container.textContent).not.toContain("98.2%");
  });
});
