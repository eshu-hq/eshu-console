// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";

import { APP_ROUTE_PATHS, type WorkspaceId as CanonicalWorkspaceId } from "../appRoutePaths";
import { FLEET_TRUTH, GRAPH_EDGES, GRAPH_NODES, type WorkspaceId } from "./mockGraph";
import {
  INFRA_K8S_REAL_DATA,
  REPOSITORIES_REAL_DATA,
  SECURITY_REAL_DATA,
  SERVICE_STORIES,
  SYNTHETIC_FLEET,
} from "./realShapeFixtures";

describe("synthetic fixtures integrity", () => {
  it("keeps graph edges strictly bound to declared graph nodes", () => {
    const ids = new Set(GRAPH_NODES.map((n) => n.id));
    for (const edge of GRAPH_EDGES) {
      expect(ids.has(edge.source)).toBe(true);
      expect(ids.has(edge.target)).toBe(true);
    }
  });

  it("keeps fleet totals consistent across Atlas, Repos, Security, and Infra fixtures", () => {
    expect(FLEET_TRUTH.repositories).toBe(SYNTHETIC_FLEET.repositories);
    expect(REPOSITORIES_REAL_DATA.total).toBe(SYNTHETIC_FLEET.repositories);
    expect(SECURITY_REAL_DATA.posture.codeTotalFindings).toBe(SYNTHETIC_FLEET.codeTotalFindings);
    expect(INFRA_K8S_REAL_DATA.exactDigestImages).toBeLessThanOrEqual(
      INFRA_K8S_REAL_DATA.totalImages,
    );
    expect(SERVICE_STORIES.length).toBeGreaterThanOrEqual(3);
    expect(typeof SYNTHETIC_FLEET.repositories).toBe("number");
  });

  it("re-exports the canonical WorkspaceId from appRoutePaths", () => {
    const ids: readonly WorkspaceId[] = Object.keys(APP_ROUTE_PATHS) as CanonicalWorkspaceId[];
    expect(ids).toEqual(["atlas", "services", "repositories", "security", "infra", "system"]);
  });
});
