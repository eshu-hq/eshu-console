// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";
import { SignInShell } from "./components/auth/SignInShell";

describe("App and SignInShell", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders the 6-workspace shell with Atlas active and single-source truth pill", () => {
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
  });

  it("persists dataMode changes to localStorage so SSO redirects and reloads stay in Live mode", async () => {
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
    fireEvent.click(screen.getByRole("button", { name: "Fixtures" }));

    await waitFor(() => {
      const stored = JSON.parse(
        window.localStorage.getItem("eshu.console.environment") ?? "{}",
      ) as {
        mode?: string;
      };
      expect(stored.mode).toBe("private");
    });

    await waitFor(() => {
      expect(screen.getByText("Sign in to Eshu Console")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Explore Synthetic Demo Fixtures/i }));
    const storedAfter = JSON.parse(
      window.localStorage.getItem("eshu.console.environment") ?? "{}",
    ) as { mode?: string };
    expect(storedAfter.mode).toBe("demo");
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
    expect(html).toContain("API Connected · 42ms");
  });
});
