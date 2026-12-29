// SPDX-License-Identifier: MIT
import { describe, expect, it } from "vitest";

import { activeDeduplicatedOnCall, filterRogueForTargetCloud, isNoisePath } from "./exportDossier";
import { FLEET_TRUTH } from "../data/mockGraph";
import {
  buildSyntheticOnCallRows,
  SECURITY_REAL_DATA,
  SYSTEM_OPS_REAL_DATA,
} from "../data/realShapeFixtures";

describe("console truth invariants", () => {
  it("filters POSIX and Windows test, fixture, e2e, and doc paths in hardcoded secrets", () => {
    expect(isNoisePath("cypress/support/commands.ts")).toBe(true);
    expect(isNoisePath("apps/console/e2e/login.e2e.ts")).toBe(true);
    expect(isNoisePath("src/auth/login.test.ts")).toBe(true);
    expect(isNoisePath("test/unit/helper.ts")).toBe(true);
    expect(isNoisePath("tests\\integration\\sample.ts")).toBe(true);
    expect(isNoisePath("go/internal/collector/testdata/sample.json")).toBe(true);
    expect(isNoisePath("config/runtime/service.json")).toBe(false);
    expect(isNoisePath(".github/workflows/deploy.yml")).toBe(false);

    const visible = SECURITY_REAL_DATA.secretsAndCodeql.filter((s) => !isNoisePath(s.filePath));
    expect(SECURITY_REAL_DATA.secretsAndCodeql.length - visible.length).toBe(2);
  });

  it("never sums ruled-out (not_affected) findings into affected counts and aligns Atlas with Security", () => {
    const p = SECURITY_REAL_DATA.posture;
    expect(p.codeAffectedExact + p.codeRuledOut).toBe(p.codeTotalFindings);
    expect(p.codeAffectedExact).toBeLessThan(p.codeTotalFindings);
    expect(FLEET_TRUTH.rawPackageFindings).toBe(p.codeTotalFindings);
    expect(FLEET_TRUTH.affectedPackageFindings).toBe(p.codeAffectedExact);
  });

  it("excludes target_cloud resources from replatforming rogue list", () => {
    const resources = [
      { name: "eks-prod", provider: "aws" },
      { name: "gke-analytics", provider: "gcp" },
      { name: "cf-edge", provider: "cloudflare" },
    ];
    const gcpRogue = filterRogueForTargetCloud(resources, "gcp");
    expect(gcpRogue.map((r) => r.name)).toEqual(["eks-prod", "cf-edge"]);
  });

  it("deduplicates active on-call responders and excludes expired shifts using relative time", () => {
    const now = Date.now();
    const active = activeDeduplicatedOnCall(buildSyntheticOnCallRows(now), now);
    expect(active).toHaveLength(3);
    expect(active.some((r) => r.responder === "Expired Responder")).toBe(false);
    expect(active.filter((r) => r.responder === "Alex Rivera")).toHaveLength(1);
  });

  it("reconciles collector breakdown sum cleanly to total", () => {
    const s = SYSTEM_OPS_REAL_DATA;
    expect(s.collectorsFresh + s.collectorsCatchingUp + s.collectorsStalled).toBe(
      s.collectorsTotal,
    );
  });
});
