// SPDX-License-Identifier: MIT
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { InfraK8sWorkspace } from "./InfraK8sWorkspace";

describe("InfraK8sWorkspace", () => {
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
    expect(html).toContain("35 attachments");
    expect(html).toContain("Cloud Fleet &amp; Drift (13.0k)");
    expect(html).toContain("1 · Git Commit");
  });
});
