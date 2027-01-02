// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SignInShell } from "./SignInShell";

describe("SignInShell", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders a main landmark and offline fallback pill when API upstream is not configured", () => {
    const html = renderToStaticMarkup(
      React.createElement(SignInShell, {
        providers: [],
        apiReachable: false,
        latencyMs: 0,
        onAuthenticated: () => {},
        onSwitchToFixtures: () => {},
      }),
    );
    expect(html).toContain("<main");
    expect(html).toContain("Sign in to Eshu Console");
    expect(html).toContain("Cannot reach the Eshu API");
    expect(html).toContain("Explore sample data");
    expect(html).not.toContain("CSRF");
    expect(html).not.toContain("Synthetic Demo Fixtures");
  });

  it("handles HTTP 202 mfa_required without calling onAuthenticated and reveals the MFA code input", async () => {
    const onAuthenticated = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ status: "mfa_required" }), {
            status: 202,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    render(
      <SignInShell
        providers={[]}
        apiReachable={true}
        latencyMs={18}
        onAuthenticated={onAuthenticated}
        onSwitchToFixtures={() => {}}
      />,
    );

    fireEvent.change(screen.getByLabelText("Email or Username"), { target: { value: "admin" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "super-secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByLabelText("Authenticator or Recovery Code")).toBeInTheDocument();
    });
    expect(onAuthenticated).not.toHaveBeenCalled();
  });

  it("handles HTTP 202 must_change_password without calling onAuthenticated", async () => {
    const onAuthenticated = vi.fn();
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ status: "must_change_password" }), {
            status: 202,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );

    render(
      <SignInShell
        providers={[]}
        apiReachable={true}
        latencyMs={18}
        onAuthenticated={onAuthenticated}
        onSwitchToFixtures={() => {}}
      />,
    );

    fireEvent.change(screen.getByLabelText("Email or Username"), { target: { value: "admin" } });
    fireEvent.change(screen.getByLabelText("Password"), { target: { value: "initial-pass" } });
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(screen.getByText(/Password rotation is required/i)).toBeInTheDocument();
    });
    expect(onAuthenticated).not.toHaveBeenCalled();
  });
});
