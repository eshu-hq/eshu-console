// SPDX-License-Identifier: MIT
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SecurityWorkspace } from "./SecurityWorkspace";

describe("SecurityWorkspace", () => {
  it("renders Command & Top Actions with real correlation bridges and fix buckets", () => {
    const html = renderToStaticMarkup(
      React.createElement(SecurityWorkspace, {
        initialTab: "command",
        onOpenServiceStory: () => {},
      }),
    );
    expect(html).toContain("Top Ranked Remediation Actions (4 candidates)");
    expect(html).toContain("Actionable Compute Fix Buckets");
    expect(html).toContain("98.2%");
  });

  it("renders 5-Column CVE Correlation Explainer with explicit Missing Bridges", () => {
    const html = renderToStaticMarkup(
      React.createElement(SecurityWorkspace, {
        initialTab: "correlation",
        initialCveId: "CVE-2026-00101",
        onOpenServiceStory: () => {},
      }),
    );
    expect(html).toContain("CVE-2026-00101");
    expect(html).toContain("Why Some Hops Are Unproven");
    expect(html).toContain("no_sbom_attachment");
    expect(html).toContain("no_direct_code_to_cloud_artifact_bridge");
  });

  it("does not leak synthetic findings when dataMode is live", () => {
    const html = renderToStaticMarkup(
      React.createElement(SecurityWorkspace, {
        dataMode: "live",
        initialTab: "command",
        onOpenServiceStory: () => {},
      }),
    );
    expect(html).not.toContain("CVE-2026-00101");
    expect(html).toContain("Loading live security posture");
  });
});
