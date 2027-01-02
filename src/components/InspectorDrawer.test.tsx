// SPDX-License-Identifier: MIT
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { InspectorDrawer } from "./InspectorDrawer";
import { shortDigest } from "./RulePackProvenance";
import { normalizeTruthLevel, TruthBadge, truthToneClass } from "./TruthBadge";
import { TRUTH_LEVELS, type ProvenanceRulePack } from "../api/client";
import { GRAPH_EDGES, GRAPH_NODES, type GraphEdge, type GraphNode } from "../data/mockGraph";

const RULE_PACK: ProvenanceRulePack = {
  name: "aws-ec2-uses-profile",
  version: "1.2.0",
  pack_digest: "sha256:3f9a1c27b84e5d0a6c1f2e3d4b5a69788796a5b4c3d2e1f00112233445566778",
  truth_level: "derived",
  evidence_source: "aws_cloud.ec2_instance",
  matched_rules: ["instance-profile-arn-match"],
};

function node(overrides: Partial<GraphNode> = {}): GraphNode {
  return {
    id: "svc:test",
    name: "test-svc",
    layer: "service",
    kind: "Service Workload",
    domain: "Test",
    region: "us-east-1",
    owner: "team-a",
    lat: 0,
    lon: 0,
    truthLevel: "exact",
    latencyMs: 12,
    summary: "Test service",
    provenCves: 0,
    rawFindings: 0,
    provenance: [{ label: "Repo → Image", status: "proven", detail: "test@v1" }],
    metadata: {},
    ...overrides,
  };
}

function renderDrawer(
  target: GraphNode,
  opts: { dataMode?: "live" | "fixtures"; edges?: readonly GraphEdge[]; nodes?: GraphNode[] } = {},
) {
  const nodes = opts.nodes ?? [target];
  return render(
    <InspectorDrawer
      dataMode={opts.dataMode ?? "fixtures"}
      node={target}
      nodes={nodes}
      edges={opts.edges ?? []}
      viewMode="globe"
      onFocusGraph={() => {}}
      onSelectNode={() => {}}
    />,
  );
}

describe("TruthBadge", () => {
  afterEach(() => cleanup());

  it("renders a distinct tone class for every canonical truth level", () => {
    const { container } = render(
      <>
        {TRUTH_LEVELS.map((level) => (
          <TruthBadge key={level} level={level} />
        ))}
      </>,
    );
    const badges = [...container.querySelectorAll("[data-truth-level]")];
    expect(badges.map((b) => b.getAttribute("data-truth-level"))).toEqual([...TRUTH_LEVELS]);
    const tones = badges.map((b) =>
      [...b.classList].find((c) => c.startsWith("truth-") && c !== "truth-badge"),
    );
    expect(new Set(tones).size).toBe(TRUTH_LEVELS.length);
    expect(tones).toEqual(TRUTH_LEVELS.map(truthToneClass));
    expect(container.textContent).toContain("not observed");
    expect(container.textContent).toContain("fallback");
    expect(container.textContent).toContain("missing evidence");
  });

  it("keeps API fallback and missing_evidence levels instead of remapping them to not observed", () => {
    expect(normalizeTruthLevel("fallback")).toBe("fallback");
    expect(normalizeTruthLevel(" FALLBACK ")).toBe("fallback");
    expect(normalizeTruthLevel("missing_evidence")).toBe("missing_evidence");
    expect(normalizeTruthLevel("Missing_Evidence")).toBe("missing_evidence");
    expect(truthToneClass("fallback")).toBe("truth-fallback");
    expect(truthToneClass("missing_evidence")).toBe("truth-missing-evidence");

    const { container } = render(
      <>
        <TruthBadge level={"fallback" as never} />
        <TruthBadge level={"missing_evidence" as never} />
      </>,
    );
    const badges = [...container.querySelectorAll("[data-truth-level]")];
    expect(badges.map((b) => b.getAttribute("data-truth-level"))).toEqual([
      "fallback",
      "missing_evidence",
    ]);
    expect(badges[0]?.textContent).toBe("fallback");
    expect(badges[1]?.textContent).toBe("missing evidence");
    expect(badges[0]?.classList.contains("truth-fallback")).toBe(true);
    expect(badges[1]?.classList.contains("truth-missing-evidence")).toBe(true);
  });

  it("defines a distinct CSS tone for every canonical truth level", () => {
    const rawCss = readFileSync(resolve("src/styles.css"), "utf8");
    const css = rawCss.replace(/\/\*[\s\S]*?\*\//g, "");

    const extractSignature = (prefix: string, tone: string): string => {
      const escaped = `${prefix}.${tone}`.replace(/\./g, "\\.");
      const re = new RegExp(`(^|[\\s},])${escaped}\\s*\\{([^}]+)\\}`, "m");
      const match = css.match(re);
      expect(match, `missing CSS rule for ${prefix}.${tone}`).not.toBeNull();
      const body = match![2]!;
      const props = ["color", "background", "border-color"].map((prop) => {
        const m = body.match(new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+);`, "i"));
        expect(m, `missing ${prop} in ${prefix}.${tone}`).not.toBeNull();
        return `${prop}:${m![1]!.trim().toLowerCase()}`;
      });
      return props.join("|");
    };

    const pillSignatures = new Set<string>();
    const truthPillSignatures = new Set<string>();
    for (const level of TRUTH_LEVELS) {
      const tone = truthToneClass(level);
      pillSignatures.add(extractSignature(".pill", tone));
      truthPillSignatures.add(extractSignature(".truth-pill", tone));
    }
    expect(pillSignatures.size).toBe(TRUTH_LEVELS.length);
    expect(truthPillSignatures.size).toBe(TRUTH_LEVELS.length);
  });

  it("normalizes uppercase, unknown, and non-string runtime truth levels safely", () => {
    expect(normalizeTruthLevel("EXACT")).toBe("exact");
    expect(normalizeTruthLevel(" Not_Observed ")).toBe("not_observed");
    expect(normalizeTruthLevel("unexpected", "partial")).toBe("partial");
    expect(normalizeTruthLevel(42)).toBe("not_observed");
    expect(truthToneClass("DERIVED")).toBe("truth-derived");
    expect(truthToneClass(null)).toBe("truth-not-observed");
    expect(truthToneClass({ bad: true })).toBe("truth-not-observed");

    const { container } = render(
      <>
        <TruthBadge level={"EXACT" as never} />
        <TruthBadge level={"bogus" as never} fallback="heuristic" />
        <TruthBadge level={123 as never} />
      </>,
    );
    const badges = [...container.querySelectorAll("[data-truth-level]")];
    expect(badges.map((b) => b.getAttribute("data-truth-level"))).toEqual([
      "exact",
      "heuristic",
      "not_observed",
    ]);
    expect(badges.every((b) => (b.textContent ?? "").trim().length > 0)).toBe(true);
  });
});

describe("InspectorDrawer truth and rule-pack provenance", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each(TRUTH_LEVELS)("maps node truth level %s to its own badge tone", (level) => {
    const { container } = renderDrawer(node({ truthLevel: level }));
    const header = container.querySelector(".inspector-sub");
    const badge = header?.querySelector(`[data-truth-level="${level}"]`);
    expect(badge).not.toBeNull();
    expect(badge?.classList.contains(truthToneClass(level))).toBe(true);
    expect(badge?.classList.contains("not-observed")).toBe(false);
  });

  it("renders rule_pack provenance on provenance hops with a copyable short digest", async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderDrawer(
      node({
        provenance: [
          { label: "Instance → Profile", status: "proven", detail: "i-1", rulePack: RULE_PACK },
        ],
      }),
    );

    const chip = screen.getByRole("group", {
      name: "Rule pack provenance aws-ec2-uses-profile@1.2.0",
    });
    expect(chip.textContent).toContain("aws-ec2-uses-profile@1.2.0");
    expect(chip.textContent).toContain("3f9a1c27b84e");
    expect(chip.textContent).not.toContain("3f9a1c27b84e5");
    expect(chip.textContent).toContain("evidence: aws_cloud.ec2_instance");
    expect(chip.textContent).toContain("rules: instance-profile-arn-match");
    expect(within(chip).getByText("derived").getAttribute("data-truth-level")).toBe("derived");

    const copy = within(chip).getByRole("button", {
      name: "Copy 3f9a1c27b84e full digest of rule pack aws-ec2-uses-profile",
    });
    expect(copy.getAttribute("title")).toBe(RULE_PACK.pack_digest);
    fireEvent.click(copy);
    expect(writeText).toHaveBeenCalledWith(RULE_PACK.pack_digest);
    await waitFor(() => expect(within(chip).getByRole("status").textContent).toBe("Copied"));
  });

  it("reports copy unavailable when the clipboard API is absent", () => {
    vi.stubGlobal("navigator", {});
    renderDrawer(
      node({
        provenance: [{ label: "Hop", status: "proven", detail: "d", rulePack: RULE_PACK }],
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /full digest of rule pack aws-ec2-uses-profile/ }),
    );
    expect(screen.getByRole("status").textContent).toBe("Copy unavailable");
  });

  it.each([
    [
      "rejects",
      () => Promise.reject(new DOMException("Document is not focused", "NotAllowedError")),
    ],
    [
      "throws synchronously",
      () => {
        throw new DOMException("Clipboard blocked by permissions policy", "SecurityError");
      },
    ],
  ])("reports copy unavailable with a failure tone when writeText %s", async (_label, impl) => {
    const writeText = vi.fn(impl);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderDrawer(
      node({
        provenance: [{ label: "Hop", status: "proven", detail: "d", rulePack: RULE_PACK }],
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /full digest of rule pack aws-ec2-uses-profile/ }),
    );
    expect(writeText).toHaveBeenCalledWith(RULE_PACK.pack_digest);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("Copy unavailable"));
    const status = screen.getByRole("status");
    expect(status.classList.contains("failed")).toBe(true);
    expect(status.classList.contains("copied")).toBe(false);
  });

  it("renders rule_pack provenance and edge truth on Blast Radius edges", () => {
    const focus = node();
    const peer = node({ id: "cloud:profile", name: "web-profile", kind: "IAM Profile" });
    const { container } = renderDrawer(focus, {
      nodes: [focus, peer],
      edges: [
        {
          id: "e-rp",
          source: focus.id,
          target: peer.id,
          verb: "DEPENDS_ON",
          confidence: "exact",
          truthLevel: "heuristic",
          rulePack: RULE_PACK,
        },
      ],
    });
    fireEvent.click(screen.getByRole("tab", { name: /Blast Radius/ }));
    const panel = container.querySelector(".edge-badges");
    expect(panel?.querySelector('[data-truth-level="heuristic"]')).not.toBeNull();
    expect(
      screen.getByRole("group", { name: "Rule pack provenance aws-ec2-uses-profile@1.2.0" }),
    ).toBeTruthy();
  });

  it("reads real truth envelope fields on the Evidence tab", () => {
    const { container } = renderDrawer(
      node({
        truthLevel: "exact",
        truth: {
          level: "heuristic",
          basis: "graph_traversal",
          capability: "atlas.node_story",
          profile: "production",
          reason: "owner inferred from path match",
          freshness: {
            state: "stale",
            observed_at: "2026-12-30T01:02:03Z",
            detail: "collector lagging",
          },
          rule_pack: RULE_PACK,
        },
      }),
      { dataMode: "live" },
    );
    fireEvent.click(screen.getByRole("tab", { name: "Evidence" }));
    const text = container.textContent ?? "";
    expect(text).toContain("graph_traversal");
    expect(text).toContain("atlas.node_story");
    expect(text).toContain("production");
    expect(text).toContain("owner inferred from path match");
    expect(text).toContain("stale");
    expect(text).toContain("2026-12-30T01:02:03Z");
    expect(text).toContain("collector lagging");
    expect(text).toContain("Live /eshu-api");
    expect(text).not.toContain("eshu-api native");
    const levelRow = [...container.querySelectorAll(".kv-row")].find((r) =>
      r.textContent?.startsWith("truth.level"),
    );
    expect(levelRow?.querySelector('[data-truth-level="heuristic"]')).not.toBeNull();
    expect(
      screen.getAllByRole("group", { name: "Rule pack provenance aws-ec2-uses-profile@1.2.0" })
        .length,
    ).toBeGreaterThan(0);
  });

  it("shows honest dashes for absent live truth fields instead of hardcoded owners", () => {
    const { container } = renderDrawer(node({ truth: null }), { dataMode: "live" });
    fireEvent.click(screen.getByRole("tab", { name: "Evidence" }));
    const rows = [...container.querySelectorAll(".kv-row")];
    const value = (key: string) =>
      rows.find((r) => r.firstElementChild?.textContent === key)?.lastElementChild?.textContent;
    expect(value("truth.basis")).toBe("—");
    expect(value("truth.capability")).toBe("—");
    expect(value("truth.profile")).toBe("—");
    expect(value("truth.freshness.state")).toBe("—");
    expect(value("truth.reason")).toBe("—");
    expect(value("truth.rule_pack")).toBe("—");
    expect(value("data.source")).toBe("Live /eshu-api");
    expect(container.textContent).not.toContain("eshu-api native");
    expect(container.textContent).not.toContain("canonical.owner");
  });

  it("uses present-tense ruled-out copy without legacy console comparisons", () => {
    const { container } = renderDrawer(GRAPH_NODES[0], {
      nodes: [...GRAPH_NODES],
      edges: GRAPH_EDGES,
    });
    fireEvent.click(screen.getByRole("tab", { name: "Security" }));
    expect(container.textContent).toContain("Ruled-out findings (");
    expect(container.textContent).toContain("are reported separately");
    expect(container.textContent).not.toMatch(/legacy console/i);
  });

  it("renders fixture rule-pack provenance on the checkout-api graph", () => {
    renderDrawer(GRAPH_NODES[0], { nodes: [...GRAPH_NODES], edges: GRAPH_EDGES });
    expect(
      screen.getAllByRole("group", { name: "Rule pack provenance k8s-workload-image@1.4.3" })
        .length,
    ).toBeGreaterThan(0);
  });
});

describe("shortDigest", () => {
  it("keeps the first 12 hex characters after the sha256 prefix", () => {
    expect(shortDigest("sha256:abcdef0123456789")).toBe("abcdef012345");
    expect(shortDigest("abcdef0123456789")).toBe("abcdef012345");
    expect(shortDigest("SHA256:ABCDEF0123456789")).toBe("ABCDEF012345");
  });
});
