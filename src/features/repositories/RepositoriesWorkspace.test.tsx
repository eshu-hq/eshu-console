// SPDX-License-Identifier: MIT
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { RepositoriesWorkspace } from "./RepositoriesWorkspace";

describe("RepositoriesWorkspace", () => {
  it("renders synthetic repo counts, Hide non-code toggle, and Selected Repository Story", () => {
    const html = renderToStaticMarkup(
      React.createElement(RepositoriesWorkspace, {
        onOpenServiceStory: () => {},
        onOpenBlastGraph: () => {},
      }),
    );
    expect(html).toContain("420");
    expect(html).toContain("Hide non-code (raw_text, codeowners)");
    expect(html).toContain("acme-org/checkout-api");
    expect(html).toContain("Open Service Story");
  });
});
