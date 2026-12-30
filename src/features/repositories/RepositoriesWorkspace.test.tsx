// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { RepositoriesWorkspace } from "./RepositoriesWorkspace";

function jsonEnvelope(data: unknown): Response {
  return new Response(JSON.stringify({ data, truth: { level: "exact" }, error: null }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("RepositoriesWorkspace", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders synthetic repo counts, Hide non-code toggle, and Selected Repository Story", () => {
    const html = renderToStaticMarkup(
      React.createElement(RepositoriesWorkspace, {
        onOpenServiceStory: () => {},
        onOpenBlastGraph: () => {},
      }),
    );
    expect(html).toContain("420");
    expect(html).toContain("Hide non-code (raw_text, codeowners)");
    expect(html).toContain("acme-org/checkout-api");
    expect(html).toContain("Open Service Story");
  });

  it("fetches live repositories and detail without leaking synthetic fixtures when dataMode is live", async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        if (url.includes("/api/v0/repositories/language-inventory")) {
          return jsonEnvelope({
            languages: [{ language: "rust", repository_count: 7, file_count: 340 }],
          });
        }
        if (url.includes("/api/v0/repositories/repo%3Alive-ledger/story")) {
          return jsonEnvelope({
            story: "Live ledger repository story.",
            semantic_overview: {
              entity_count: 512,
              language_counts: { rust: 90 },
              framework_counts: { axum: 1 },
            },
            deployment_overview: {
              workload_count: 2,
              workloads: ["workload:live-ledger"],
            },
          });
        }
        if (url.includes("/api/v0/repositories/repo%3Alive-ledger/stats")) {
          return jsonEnvelope({ file_count: 95, entity_count: 512, languages: ["rust"] });
        }
        if (url.includes("/api/v0/repositories")) {
          return jsonEnvelope({
            total: 7,
            repositories: [
              {
                id: "repo:live-ledger",
                name: "live-ledger-worker",
                repo_slug: "live-org/live-ledger-worker",
                workload_count: 2,
              },
            ],
          });
        }
        return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
      }),
    );

    const { container } = render(
      <RepositoriesWorkspace
        dataMode="live"
        onOpenServiceStory={() => {}}
        onOpenBlastGraph={() => {}}
      />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain("live-org/live-ledger-worker");
      expect(container.textContent).toContain("Live ledger repository story.");
    });

    expect(requestedUrls.some((u) => u.includes("/api/v0/repositories"))).toBe(true);
    expect(
      requestedUrls.some((u) => u.includes("/api/v0/repositories/repo%3Alive-ledger/story")),
    ).toBe(true);
    expect(container.textContent).not.toContain("acme-org/checkout-api");
    expect(container.textContent).not.toContain("420");
  });

  it("ignores hidden fixture-only CodeQL/OpenAPI filters after switching from fixtures to live mode", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.includes("/api/v0/repositories/language-inventory")) {
          return jsonEnvelope({
            languages: [{ language: "go", repository_count: 1, file_count: 10 }],
          });
        }
        if (url.includes("/api/v0/repositories/repo%3Alive-only/story")) {
          return jsonEnvelope({ story: "Live repo story." });
        }
        if (url.includes("/api/v0/repositories/repo%3Alive-only/stats")) {
          return jsonEnvelope({ file_count: 10, entity_count: 20, languages: ["go"] });
        }
        if (url.includes("/api/v0/repositories")) {
          return jsonEnvelope({
            total: 1,
            repositories: [
              { id: "repo:live-only", name: "live-only", repo_slug: "live-org/live-only" },
            ],
          });
        }
        return new Response(JSON.stringify({ error: "not_found" }), { status: 404 });
      }),
    );

    const { container, rerender } = render(
      <RepositoriesWorkspace
        dataMode="fixtures"
        onOpenServiceStory={() => {}}
        onOpenBlastGraph={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Has CodeQL Alerts" }));
    fireEvent.click(screen.getByRole("button", { name: "Has OpenAPI Specs" }));

    rerender(
      <RepositoriesWorkspace
        dataMode="live"
        onOpenServiceStory={() => {}}
        onOpenBlastGraph={() => {}}
      />,
    );

    await waitFor(() => {
      expect(container.textContent).toContain("live-org/live-only");
    });
  });
});
