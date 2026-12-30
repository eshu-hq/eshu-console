import { describe, expect, it } from "vitest";

import { APP_ROUTE_PATHS } from "../src/appRoutePaths";
import { allTests } from "./allPageTests";
import { envelope, truth } from "./mockApi";

describe("v2 mocked Playwright suite contract", () => {
  it("covers every production route in APP_ROUTE_PATHS with unique paths", () => {
    const paths = allTests.map((t) => t.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const route of Object.values(APP_ROUTE_PATHS)) {
      expect(paths).toContain(route);
    }
  });

  it("wraps mock API responses in the canonical Eshu envelope shape", () => {
    const res = envelope({ repo_count: 142 }, "ecosystem.overview");
    expect(res.data).toEqual({ repo_count: 142 });
    expect(res.error).toBeNull();
    expect(res.truth).toEqual({ ...truth, capability: "ecosystem.overview" });
    expect(res.truth.level).toBe("exact");
  });
});
