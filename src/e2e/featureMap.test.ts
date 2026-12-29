import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { APP_ROUTE_PATHS, workspaceForPathname } from "../appRoutePaths";
import { featureForPath, featureMapRouteDrift, parseFeatureMap } from "./featureMap";

describe("console feature map parity", () => {
  const mapSource = readFileSync(
    resolve(import.meta.dirname, "../../specs/console-feature-map.v1.yaml"),
    "utf8",
  );

  it("parses cleanly and has zero route drift against APP_ROUTE_PATHS", () => {
    const parsed = parseFeatureMap(mapSource);
    expect(parsed.features.length).toBe(Object.values(APP_ROUTE_PATHS).length);
    expect(featureMapRouteDrift(parsed.features)).toEqual({ missing: [], stale: [] });
  });

  it("maps every feature route back via featureForPath and workspaceForPathname", () => {
    const { features } = parseFeatureMap(mapSource);
    for (const f of features) {
      expect(featureForPath(features, f.entry)?.id).toBe(f.id);
    }
    expect(workspaceForPathname("/")).toBe("atlas");
    expect(workspaceForPathname("/services")).toBe("services");
    expect(workspaceForPathname("/vulnerabilities")).toBe("security");
    expect(workspaceForPathname("/status")).toBe("system");
  });
});
