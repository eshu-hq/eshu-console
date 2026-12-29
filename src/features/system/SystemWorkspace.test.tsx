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
});
