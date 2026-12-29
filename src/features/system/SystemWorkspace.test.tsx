// SPDX-License-Identifier: MIT
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { SystemWorkspace } from "./SystemWorkspace";

describe("SystemWorkspace", () => {
  it("renders reconciled collector sum and shared repository count", () => {
    const html = renderToStaticMarkup(React.createElement(SystemWorkspace));
    expect(html).toContain("48");
    expect(html).toContain("sum = 48");
    expect(html).toContain("64.2k");
    expect(html).toContain("420 repos");
  });

  it("does not leak synthetic collectors, timestamps, or pool counts when dataMode is live", () => {
    const html = renderToStaticMarkup(React.createElement(SystemWorkspace, { dataMode: "live" }));
    expect(html).not.toContain("420 repos");
    expect(html).not.toContain("2026-12-29T00:42:49Z");
    expect(html).not.toContain("4 / 12 conns");
    expect(html).toContain("Loading live pipeline health");
  });
});
