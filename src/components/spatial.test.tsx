// SPDX-License-Identifier: MIT
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { CommandPalette } from "./CommandPalette";
import { InspectorDrawer } from "./InspectorDrawer";
import { ServiceBlastGraph } from "./ServiceBlastGraph";
import { GRAPH_EDGES, GRAPH_NODES } from "../data/mockGraph";

describe("spatial Atlas components", () => {
  afterEach(() => {
    cleanup();
  });
  it("renders ServiceBlastGraph centered on focal node with typed verb edges", () => {
    const html = renderToStaticMarkup(
      React.createElement(ServiceBlastGraph, {
        focusNode: GRAPH_NODES[0],
        nodes: GRAPH_NODES,
        edges: GRAPH_EDGES,
        onSelectNode: () => {},
      }),
    );
    expect(html).toContain("checkout-api");
    expect(html).toContain("BUILDS");
    expect(html).toContain("RUNS_ON");
    expect(html).toContain("AFFECTS");
  });

  it("renders InspectorDrawer with provenance hops and honest vulnerability counts", () => {
    const html = renderToStaticMarkup(
      React.createElement(InspectorDrawer, {
        node: GRAPH_NODES[0],
        nodes: GRAPH_NODES,
        edges: GRAPH_EDGES,
        viewMode: "globe",
        onFocusGraph: () => {},
        onSelectNode: () => {},
      }),
    );
    expect(html).toContain("Provenance Chain");
    expect(html).toContain("Not observed");
    expect(html).toContain("Focus Service Graph");
  });

  it("renders InspectorDrawer in live mode with live fleet security and zero static fixture counts", () => {
    const { container } = render(
      <InspectorDrawer
        dataMode="live"
        liveFleetSecurity={{
          affectedCodeCves: 42,
          codeTotalFindings: 100,
          codeRuledOut: 58,
          cloudFindingsTotal: 19,
          correlationCoverage: [
            { label: "OCI Image Digests", pct: 99.4, detail: "994 / 1,000", tone: "emerald" },
          ],
        }}
        node={GRAPH_NODES[0]}
        nodes={GRAPH_NODES}
        edges={GRAPH_EDGES}
        viewMode="globe"
        onFocusGraph={() => {}}
        onSelectNode={() => {}}
      />,
    );
    fireEvent.click(screen.getByRole("tab", { name: "Security" }));
    expect(container.textContent).toContain("42 affected / 100 total");
    expect(container.textContent).toContain("99.4% (994 / 1,000)");
    expect(container.textContent).not.toContain("18,400");
    expect(container.textContent).not.toContain("13,780");

    fireEvent.click(screen.getByRole("tab", { name: "Evidence" }));
    expect(container.textContent).toContain("Live /eshu-api");
    expect(container.textContent).not.toContain("Tracked Backend Fixes");
    expect(container.textContent).not.toContain("Fixture Mode Notes");
  });

  it("renders InspectorDrawer in fixture mode Evidence tab without malformed stub rows", () => {
    const { container } = render(
      <InspectorDrawer
        dataMode="fixtures"
        node={GRAPH_NODES[0]}
        nodes={GRAPH_NODES}
        edges={GRAPH_EDGES}
        viewMode="globe"
        onFocusGraph={() => {}}
        onSelectNode={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Evidence" }));
    expect(container.textContent).toContain("Truth Envelope");
    expect(container.textContent).not.toContain("Fixture Mode Notes");
    expect(container.textContent).not.toContain("fixture / reconciliation");
    expect(container.textContent).not.toContain("fixture / edge-dns");
    expect(container.textContent).not.toContain("eshu-api native");
  });

  it("renders CommandPalette dialog markup when closed without throwing", () => {
    const html = renderToStaticMarkup(
      React.createElement(CommandPalette, {
        open: false,
        onOpenChange: () => {},
        nodes: GRAPH_NODES,
        onJump: () => {},
      }),
    );
    expect(typeof html).toBe("string");
  });
});
