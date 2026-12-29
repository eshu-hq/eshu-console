// SPDX-License-Identifier: MIT
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CommandPalette } from "./CommandPalette";
import { InspectorDrawer } from "./InspectorDrawer";
import { ServiceBlastGraph } from "./ServiceBlastGraph";
import { GRAPH_EDGES, GRAPH_NODES } from "../data/mockGraph";

describe("spatial Atlas components", () => {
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
