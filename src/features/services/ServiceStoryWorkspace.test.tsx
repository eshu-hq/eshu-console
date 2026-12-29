// SPDX-License-Identifier: MIT
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { ServiceStoryWorkspace } from "./ServiceStoryWorkspace";
import { SERVICE_STORIES } from "../../data/realShapeFixtures";

describe("ServiceStoryWorkspace", () => {
  it("renders Hero, Export controls, 5-Stage Visual Spine, and Environment Parity Matrix", () => {
    const html = renderToStaticMarkup(
      React.createElement(ServiceStoryWorkspace, {
        selectedServiceId: SERVICE_STORIES[0].serviceId,
        onSelectServiceId: () => {},
        onOpenSecurity: () => {},
        onOpenAtlasGraph: () => {},
      }),
    );
    expect(html).toContain("checkout-api");
    expect(html).toContain("Export MD");
    expect(html).toContain("1 · Code &amp; Repo");
    expect(html).toContain("5 · Security &amp; Risk");
    expect(html).toContain("Environment Parity Matrix");
    expect(html).toContain("Legacy Runtime");
  });

  it("does not leak synthetic fixture services when dataMode is live", () => {
    const html = renderToStaticMarkup(
      React.createElement(ServiceStoryWorkspace, {
        dataMode: "live",
        selectedServiceId: "",
        onSelectServiceId: () => {},
        onOpenSecurity: () => {},
        onOpenAtlasGraph: () => {},
      }),
    );
    expect(html).not.toContain("acme-org/checkout-api");
    expect(html).toContain("Loading live service story");
  });
});
