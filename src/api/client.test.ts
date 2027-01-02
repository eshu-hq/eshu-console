// SPDX-License-Identifier: MIT
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ESHU_ENVELOPE_ACCEPT,
  EshuApiClient,
  isTruthLevel,
  readCsrfCookie,
  TRUTH_LEVELS,
} from "./client";
import {
  normalizeServiceStory,
  probeBrowserSession,
  sanitizeLoginUrl,
  signInLocal,
} from "./liveAdapters";

describe("TruthLevel", () => {
  it("accepts API fallback and missing_evidence alongside the console truth scale", () => {
    expect(TRUTH_LEVELS).toEqual([
      "exact",
      "derived",
      "heuristic",
      "partial",
      "fallback",
      "missing_evidence",
      "not_observed",
    ]);
    expect(isTruthLevel("fallback")).toBe(true);
    expect(isTruthLevel("missing_evidence")).toBe(true);
    expect(isTruthLevel("FALLBACK")).toBe(false);
    expect(isTruthLevel("bogus")).toBe(false);
  });
});

describe("readCsrfCookie", () => {
  it("prefers __Host-eshu_csrf over eshu_csrf and ignores malformed sibling % cookies", () => {
    const header = "bad=%E0%A4%A; eshu_csrf=fallback-token; __Host-eshu_csrf=secure%2Btoken";
    expect(readCsrfCookie(header)).toBe("secure+token");
  });

  it("falls back to eshu_csrf when __Host-eshu_csrf is absent", () => {
    const header = "broken=100%; eshu_csrf=local-token";
    expect(readCsrfCookie(header)).toBe("local-token");
  });
});

describe("sanitizeLoginUrl", () => {
  it("allows same-origin /eshu-api/api/v0/auth paths and rewrites /api/v0/auth paths", () => {
    expect(sanitizeLoginUrl("/eshu-api/api/v0/auth/oidc/login", "oidc")).toBe(
      "/eshu-api/api/v0/auth/oidc/login",
    );
    expect(sanitizeLoginUrl("/api/v0/auth/github/login?provider_config_id=gh-1", "github")).toBe(
      "/eshu-api/api/v0/auth/github/login?provider_config_id=gh-1",
    );
    expect(sanitizeLoginUrl("/eshu-api/api/v0/auth/oidc/login#frag", "oidc")).toBe(
      "/eshu-api/api/v0/auth/oidc/login",
    );
  });

  it("builds canonical SAML and OIDC/GitHub provider URLs when raw URL is missing or invalid", () => {
    expect(sanitizeLoginUrl(undefined, "saml", "okta-prod")).toBe(
      "/eshu-api/api/v0/auth/saml/providers/okta-prod/login",
    );
    expect(sanitizeLoginUrl(undefined, "oidc", "corp-oidc")).toBe(
      "/eshu-api/api/v0/auth/oidc/login?provider_config_id=corp-oidc",
    );
  });

  it("rejects javascript:, data:, protocol-relative //, traversal .., backslashes, and external URLs", () => {
    expect(sanitizeLoginUrl("javascript:alert(1)", "oidc")).toBe(
      "/eshu-api/api/v0/auth/oidc/login",
    );
    expect(sanitizeLoginUrl("data:text/html,<script>", "oidc")).toBe(
      "/eshu-api/api/v0/auth/oidc/login",
    );
    expect(sanitizeLoginUrl("//evil.example/steal", "github")).toBe(
      "/eshu-api/api/v0/auth/github/login",
    );
    expect(sanitizeLoginUrl("https://evil.example/phish", "saml", "idp-1")).toBe(
      "/eshu-api/api/v0/auth/saml/providers/idp-1/login",
    );
    expect(sanitizeLoginUrl("/eshu-api/api/v0/auth/../../../../evil", "oidc", "p1")).toBe(
      "/eshu-api/api/v0/auth/oidc/login?provider_config_id=p1",
    );
    expect(sanitizeLoginUrl("/eshu-api/api/v0/auth/\\evil.example", "github", "g1")).toBe(
      "/eshu-api/api/v0/auth/github/login?provider_config_id=g1",
    );
  });
});

describe("signInLocal and probeBrowserSession OpenAPI contracts", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sends exact LocalIdentityLoginRequest keys (login_id + password, no extra keys)", async () => {
    let capturedBody = "";
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      capturedBody = typeof init?.body === "string" ? init.body : "";
      return new Response(JSON.stringify({ status: "authenticated" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await signInLocal("  admin  ", "secret-pass");
    expect(res.status).toBe("ready");
    expect(JSON.parse(capturedBody)).toEqual({
      login_id: "admin",
      password: "secret-pass",
    });

    await signInLocal("admin", "secret-pass", { totpCode: "123456" });
    expect(JSON.parse(capturedBody)).toEqual({
      login_id: "admin",
      password: "secret-pass",
      totp_code: "123456",
    });
  });

  it("parses eshu-api OpenAPI GET /api/v0/auth/providers shape (provider_kind, display_label, provider_config_id)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("/auth/providers")) {
          return new Response(
            JSON.stringify({
              providers: [
                {
                  provider_config_id: "idp_okta_saml",
                  display_label: "Okta SAML",
                  provider_kind: "saml",
                  icon_hint: "saml",
                },
                {
                  provider_config_id: "idp_github_org",
                  display_label: "GitHub Enterprise",
                  provider_kind: "github",
                  icon_hint: "github",
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ authenticated: false, auth: {} }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }),
    );

    const state = await probeBrowserSession();
    expect(state.authenticated).toBe(false);
    expect(state.apiReachable).toBe(true);
    expect(state.providers).toEqual([
      {
        id: "idp_okta_saml",
        kind: "saml",
        displayName: "Okta SAML",
        loginUrl: "/eshu-api/api/v0/auth/saml/providers/idp_okta_saml/login",
      },
      {
        id: "idp_github_org",
        kind: "github",
        displayName: "GitHub Enterprise",
        loginUrl: "/eshu-api/api/v0/auth/github/login?provider_config_id=idp_github_org",
      },
    ]);
  });
});

describe("EshuApiClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (typeof document !== "undefined") {
      document.cookie = "eshu_csrf=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
    }
  });

  it("injects a fresh W3C traceparent alongside Accept on GET requests", async () => {
    const capturedHeaders: Record<string, string>[] = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      capturedHeaders.push({ ...(init?.headers as Record<string, string>) });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = new EshuApiClient("/eshu-api", 5000);
    await client.get("/api/v0/ecosystem/overview");
    await client.get("/api/v0/ecosystem/overview");

    expect(capturedHeaders).toHaveLength(2);
    for (const headers of capturedHeaders) {
      expect(headers.Accept).toBe(ESHU_ENVELOPE_ACCEPT);
      expect(headers.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    }
    expect(capturedHeaders[0]?.traceparent).not.toBe(capturedHeaders[1]?.traceparent);
  });

  it("injects a valid W3C traceparent alongside Accept and X-Eshu-CSRF on POST requests", async () => {
    document.cookie = "eshu_csrf=csrf-token-123; path=/";
    let capturedHeaders: Record<string, string> = {};
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      capturedHeaders = { ...(init?.headers as Record<string, string>) };
      return new Response(JSON.stringify({ status: "authenticated" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = new EshuApiClient("/eshu-api", 5000);
    const res = await client.post("/api/v0/auth/local/login", {
      login_id: "admin",
      password: "secret",
    });

    expect(res.status).toBe("ready");
    expect(capturedHeaders.Accept).toBe(ESHU_ENVELOPE_ACCEPT);
    expect(capturedHeaders["Content-Type"]).toBe("application/json");
    expect(capturedHeaders["X-Eshu-CSRF"]).toBe("csrf-token-123");
    expect(capturedHeaders.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
  });

  it("honors a valid caller-supplied traceparent and replaces invalid values", async () => {
    const capturedHeaders: Record<string, string>[] = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      capturedHeaders.push({ ...(init?.headers as Record<string, string>) });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const callerTraceparent = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    const client = new EshuApiClient("/eshu-api", 5000);

    await client.get("/api/v0/ecosystem/overview", 5000, { traceparent: callerTraceparent });
    await client.post("/api/v0/auth/local/login", { ok: true }, 5000, {
      traceparent: callerTraceparent,
    });
    await client.get("/api/v0/ecosystem/overview", 5000, { traceparent: "invalid-header" });

    expect(capturedHeaders[0]?.traceparent).toBe(callerTraceparent);
    expect(capturedHeaders[1]?.traceparent).toBe(callerTraceparent);
    expect(capturedHeaders[2]?.traceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/);
    expect(capturedHeaders[2]?.traceparent).not.toBe("invalid-header");
  });

  it("coalesces identical concurrent GET requests and isolates per-caller timeouts", async () => {
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = new EshuApiClient("/eshu-api", 5000);
    const shortCaller = client.get<{ repo_count: number }>("/api/v0/ecosystem/overview", 20);
    const longCaller = client.get<{ repo_count: number }>("/api/v0/ecosystem/overview", 5000);

    const shortResult = await shortCaller;
    expect(shortResult.status).toBe("degraded");
    expect(shortResult.httpStatus).toBe(408);

    resolveFetch(
      new Response(
        JSON.stringify({
          data: { repo_count: 420 },
          truth: { level: "exact" },
          error: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const longResult = await longCaller;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(longResult.status).toBe("ready");
    expect(longResult.data?.repo_count).toBe(420);
    expect(longResult.truth?.level).toBe("exact");
  });

  it("treats 200 OK HTML fallback responses as degraded instead of ready", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response("<!doctype html><div id=root></div>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = new EshuApiClient("/eshu-api", 5000);
    const res = await client.get("/api/v0/auth/browser-session");

    expect(res.status).toBe("degraded");
    expect(res.httpStatus).toBe(200);
    expect(res.errorMessage).toContain("Expected JSON");
  });

  it("surfaces 409 Conflict envelope message and truth with ambiguousCandidates on GET", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            data: null,
            truth: { level: "partial" },
            error: { code: "conflict", message: "pass canonical service_id" },
          }),
          { status: 409, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = new EshuApiClient("/eshu-api", 5000);
    const res = await client.get("/api/v0/services/shared-name/story");

    expect(res.status).toBe("degraded");
    expect(res.httpStatus).toBe(409);
    expect(res.ambiguousCandidates).toBe(true);
    expect(res.truth?.level).toBe("partial");
    expect(res.errorMessage).toContain("service_id");
  });

  it("degrades cleanly on 503 unconfigured relay responses", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            error_code: "backend_unavailable",
            message: "eshu-api: local compute lane is not configured",
          }),
          { status: 503, headers: { "Content-Type": "application/json" } },
        ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = new EshuApiClient("/eshu-api", 5000);
    const res = await client.get("/api/v0/security/edge/cloudflare");

    expect(res.status).toBe("degraded");
    expect(res.httpStatus).toBe(503);
    expect(res.errorMessage).toContain("not configured");
  });

  it("probeBrowserSession rejects 200 OK HTML and unauthenticated payloads", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response("<!doctype html><div>fallback</div>", {
            status: 200,
            headers: { "Content-Type": "text/html" },
          }),
      ),
    );
    const htmlProbe = await probeBrowserSession();
    expect(htmlProbe.authenticated).toBe(false);
    expect(htmlProbe.apiReachable).toBe(false);

    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ authenticated: false, auth: {} }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    );
    const unauthProbe = await probeBrowserSession();
    expect(unauthProbe.authenticated).toBe(false);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new DOMException("The operation was aborted.", "AbortError");
      }),
    );
    const timeoutProbe = await probeBrowserSession();
    expect(timeoutProbe.authenticated).toBe(false);
    expect(timeoutProbe.apiReachable).toBe(false);
  });
});

describe("normalizeServiceStory", () => {
  it("normalizes multi-lane service story payloads, ingress_posture, and envelope truth", () => {
    const story = normalizeServiceStory(
      {
        service_identity: {
          service_id: "workload:repository:r_10000001:payments-api",
          service_name: "payments-api",
          repo_id: "repository:r_10000001",
          repo_name: "payments-api",
          domain: "payments",
        },
        api_surface: {
          endpoint_count: 12,
          method_count: 18,
          operation_id_count: 10,
          endpoints: [
            { id: "e1", path: "/v1/pay", methods: ["post"], operation_ids: ["createPay"] },
          ],
        },
        ingress_posture: {
          tls_termination: "proven",
          waf_coverage: "unproven",
          edge_count: 3,
        },
        deployment_lanes: [
          { lane: "ecs_terraform", runtime: "node10", environments: ["dev", "prod"] },
          { lane: "k8s_gitops", runtime: "kubernetes", environments: ["prod"] },
        ],
        supply_chain_posture: {
          cve_impact: {
            total_findings: 100,
            affected_findings: 20,
            kev_findings: 1,
            reachable_findings: 4,
            by_severity: { critical: 2, high: 8, medium: 7, low: 3 },
          },
          dependabot_alerts: { open: 15 },
          code_scanning_alerts: { open: 2, total: 3 },
        },
        evidence_graph: { nodes: [{}, {}], edges: [{}] },
      },
      412,
      "fallback",
      { level: "exact", freshness: { state: "fresh" } },
    );

    expect(story.serviceId).toBe("workload:repository:r_10000001:payments-api");
    expect(story.truthLevel).toBe("exact");
    expect(story.ingressPosture.tlsTermination).toBe("proven");
    expect(story.ingressPosture.wafCoverage).toBe("unproven");
    expect(story.ingressPosture.edgeCount).toBe(3);
    expect(story.environments).toHaveLength(2);
    expect(story.environments.find((e) => e.env === "dev")?.legacyWarning).toBe("Legacy Runtime");
    expect(story.environments.find((e) => e.env === "prod")?.mode).toBe("Hybrid");
  });

  it("preserves fallback and missing_evidence envelope truth instead of upgrading them", () => {
    const fallbackStory = normalizeServiceStory(
      { service_identity: { service_id: "workload:fallback", service_name: "fallback-svc" } },
      12,
      "live",
      { level: "fallback", freshness: { state: "fresh" } },
    );
    expect(fallbackStory.truthLevel).toBe("fallback");

    const missingStory = normalizeServiceStory(
      { service_identity: { service_id: "workload:missing", service_name: "missing-svc" } },
      12,
      "live",
      { level: "missing_evidence", freshness: { state: "unavailable" } },
    );
    expect(missingStory.truthLevel).toBe("missing_evidence");
  });
});
