// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";

import { TRUTH_LEVELS, type TruthLevel as CanonicalTruthLevel } from "../api/client";
import { APP_ROUTE_PATHS, type WorkspaceId as CanonicalWorkspaceId } from "../appRoutePaths";
import {
  FLEET_TRUTH,
  GRAPH_EDGES,
  GRAPH_NODES,
  type TruthLevel,
  type WorkspaceId,
} from "./mockGraph";
import {
  INFRA_K8S_REAL_DATA,
  REPOSITORIES_REAL_DATA,
  RULE_PACK_DETAILS,
  RULE_PACK_SUMMARIES,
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

  it("shares the canonical TruthLevel and uses it on every graph node and edge", () => {
    const level: TruthLevel = "heuristic";
    const canonical: CanonicalTruthLevel = level;
    expect(TRUTH_LEVELS).toContain(canonical);
    for (const n of GRAPH_NODES) {
      expect(TRUTH_LEVELS).toContain(n.truthLevel);
    }
    for (const e of GRAPH_EDGES) {
      if (e.truthLevel) expect(TRUTH_LEVELS).toContain(e.truthLevel);
    }
  });

  it("drops the malformed fixture stub rows", () => {
    expect("trackedIssues" in FLEET_TRUTH).toBe(false);
    const serialized = JSON.stringify(FLEET_TRUTH);
    expect(serialized).not.toContain(" / reconciliation");
    expect(serialized).not.toContain(" / edge-dns");
  });

  it("keeps rule-pack fixtures complete and consistent with graph provenance", () => {
    expect(RULE_PACK_DETAILS.map((p) => p.name)).toEqual([
      "aws-ec2-uses-profile",
      "aws-s3-logs-to",
      "codeowners-ownership",
      "k8s-workload-image",
    ]);
    expect(RULE_PACK_SUMMARIES.map((p) => p.name)).toEqual(RULE_PACK_DETAILS.map((p) => p.name));
    for (const pack of RULE_PACK_DETAILS) {
      expect(pack.pack_digest).toMatch(/^sha256:[0-9a-f]{64}$/);
      expect(pack.version).toMatch(/^\d+\.\d+\.\d+$/);
      expect(pack.provenance_prefix).toBe(`rule_pack:${pack.name}`);
      expect(Array.isArray(pack.rules) ? pack.rules.length : 0).toBe(pack.rule_count);
    }
    for (const summary of RULE_PACK_SUMMARIES) {
      expect("rules" in summary).toBe(false);
      expect("decision_counts" in summary).toBe(false);
    }

    const byName = new Map(RULE_PACK_DETAILS.map((p) => [p.name, p]));
    const provenance = [
      ...GRAPH_NODES.flatMap((n) => [
        ...n.provenance.map((h) => h.rulePack),
        n.rulePack,
        n.truth?.rule_pack,
      ]),
      ...GRAPH_EDGES.map((e) => e.rulePack),
    ].filter((rp) => rp !== undefined);
    expect(provenance.length).toBeGreaterThan(0);
    for (const rp of provenance) {
      const pack = byName.get(rp.name);
      expect(pack, rp.name).toBeDefined();
      expect(rp.version).toBe(pack?.version);
      expect(rp.pack_digest).toBe(pack?.pack_digest);
      expect(rp.evidence_source).toBe(pack?.evidence_source);
    }
  });
});
