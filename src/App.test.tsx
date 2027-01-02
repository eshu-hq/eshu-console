// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";
import { SignInShell } from "./components/auth/SignInShell";
import { truthLevelLabel } from "./components/TruthBadge";

describe("App and SignInShell", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("defaults to Live API mode on fresh boot and prompts sign-in when unauthenticated", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ authenticated: false, providers: [] }), {
            status: 401,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    render(<App />);
    await waitFor(() => {
      expect(screen.getByText("Sign in to Eshu Console")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Explore sample data/i }));
    const storedAfter = JSON.parse(
      window.localStorage.getItem("eshu.console.environment") ?? "{}",
    ) as { mode?: string };
    expect(storedAfter.mode).toBe("demo");
    expect(screen.getByText("148 workloads", { exact: false })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Fixtures" }));
    await waitFor(() => {
      const storedLive = JSON.parse(
        window.localStorage.getItem("eshu.console.environment") ?? "{}",
      ) as { mode?: string };
      expect(storedLive.mode).toBe("private");
    });
  });

  it("renders the 6-workspace shell in explicit demo mode", () => {
    window.localStorage.setItem(
      "eshu.console.environment",
      JSON.stringify({ mode: "demo", apiBaseUrl: "/eshu-api/" }),
    );
    const html = renderToStaticMarkup(React.createElement(App));
    expect(html).toContain("Eshu Console");
    expect(html).toContain("Atlas");
    expect(html).toContain("Services");
    expect(html).toContain("Repos");
    expect(html).toContain("Security");
    expect(html).toContain("Infra &amp; K8s");
    expect(html).toContain("System");
    expect(html).toContain("148 workloads");
    expect(html).toContain("312 instances");
    expect(html).not.toContain("rail-badge");
    expect(html).not.toContain(">ui-sdk<");
    expect(html).not.toContain("Single-source-of-truth envelope");
  });

  it("renders formatted human-readable truth level labels in the live topbar pill", async () => {
    window.localStorage.setItem(
      "eshu.console.environment",
      JSON.stringify({ mode: "private", apiBaseUrl: "/eshu-api/" }),
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string | URL | Request) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
        if (url.includes("/api/v0/auth/browser-session")) {
          return new Response(
            JSON.stringify({
              data: {
                authenticated: true,
                auth: { authenticated: true, mode: "browser_session", username: "ops" },
                workspace_id: "ws-1",
                workspaces: [{ id: "ws-1", name: "Default" }],
              },
              truth: { level: "exact" },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes("/api/v0/ecosystem/overview")) {
          return new Response(
            JSON.stringify({
              data: { repo_count: 1, workload_count: 2, instance_count: 3, platform_count: 1 },
              truth: { level: "missing_evidence" },
              error: null,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            data: { items: [], edges: [] },
            truth: { level: "missing_evidence" },
            error: null,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }),
    );

    const { container } = render(<App />);
    await waitFor(() => {
      const pill = container.querySelector(".truth-pill");
      expect(pill?.textContent).toContain("Truth: missing evidence");
    });
    const pill = container.querySelector(".truth-pill");
    expect(pill?.textContent).not.toContain("missing_evidence");
    expect(pill?.classList.contains("truth-missing-evidence")).toBe(true);
    expect(truthLevelLabel("not_observed")).toBe("not observed");
  });

  it("renders SignInShell with validated SSO links and offline fixtures option", () => {
    const html = renderToStaticMarkup(
      React.createElement(SignInShell, {
        providers: [
          {
            id: "oidc-1",
            kind: "oidc",
            displayName: "SSO",
            loginUrl: "/eshu-api/api/v0/auth/oidc/login?provider_config_id=oidc-1",
          },
        ],
        apiReachable: true,
        latencyMs: 42,
        onAuthenticated: () => {},
        onSwitchToFixtures: () => {},
      }),
    );
    expect(html).toContain("Sign in to Eshu Console");
    expect(html).toContain("Continue with SSO");
    expect(html).toContain("/eshu-api/api/v0/auth/oidc/login?provider_config_id=oidc-1");
    expect(html).toContain("API connected · 42ms");
    expect(html).not.toContain("CSRF Protected");
  });
});
