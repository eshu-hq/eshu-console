// SPDX-License-Identifier: MIT
// Real Eshu API client implementing canonical envelope parsing, CSRF cookie handling,
// concurrent request coalescing with per-caller timeout isolation, and explicit degradation.

import { isValidTraceparent, resolveTraceparent, TRACEPARENT_HEADER } from "./traceparent";

export type TruthLevel =
  "exact" | "derived" | "heuristic" | "partial" | "fallback" | "missing_evidence" | "not_observed";

// Canonical ordering of truth levels, strongest evidence first.
// `fallback` is an API wire level. `missing_evidence` is the evidence-gap
// label the API and UI emit when required proof is absent. `heuristic` and
// `not_observed` remain console display levels used by fixtures and empty reads.
export const TRUTH_LEVELS: readonly TruthLevel[] = [
  "exact",
  "derived",
  "heuristic",
  "partial",
  "fallback",
  "missing_evidence",
  "not_observed",
];

export function isTruthLevel(value: unknown): value is TruthLevel {
  return typeof value === "string" && (TRUTH_LEVELS as readonly string[]).includes(value);
}

// Rule-pack provenance attached to a fact, edge, or truth envelope when a
// declarative rule pack produced or admitted it.
export interface ProvenanceRulePack {
  readonly name: string;
  readonly version?: string;
  readonly pack_digest?: string;
  readonly truth_level?: TruthLevel;
  readonly evidence_source?: string;
  readonly matched_rules?: readonly string[];
}

// One row of GET /api/v0/rule-packs.
export interface RulePackSummary {
  readonly name: string;
  readonly version: string;
  readonly domain: string;
  readonly source: string;
  readonly status: string;
  readonly pack_digest: string;
  readonly evidence_source?: string;
  readonly worker_lane?: string;
  readonly provenance_prefix?: string;
  readonly description?: string;
  readonly granted_outputs?: readonly string[] | Readonly<Record<string, unknown>> | null;
  readonly updated_at?: string | null;
}

// GET /api/v0/rule-packs/{name}.
export interface RulePackDetail extends RulePackSummary {
  readonly created_at?: string | null;
  readonly readiness_phase?: string;
  readonly rule_count?: number;
  readonly inputs?: readonly unknown[] | Readonly<Record<string, unknown>> | null;
  readonly grants?: readonly unknown[] | Readonly<Record<string, unknown>> | null;
  readonly rules?: readonly unknown[] | Readonly<Record<string, unknown>> | null;
  readonly decision_counts?: Readonly<Record<string, number>> | readonly unknown[] | null;
}

export interface EshuTruthFreshness {
  readonly state?: string;
  readonly observed_at?: string;
  readonly detail?: string;
  readonly cause?: string;
  readonly next_check?: {
    readonly tool?: string;
    readonly route?: string;
    readonly reason?: string;
    readonly params?: Readonly<Record<string, string>>;
  };
}

export interface EshuTruth {
  readonly level: TruthLevel;
  readonly capability?: string;
  readonly profile?: string;
  readonly basis?: string;
  readonly reason?: string;
  readonly freshness?: EshuTruthFreshness;
  readonly rule_pack?: ProvenanceRulePack;
}

export interface EshuError {
  readonly code: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface EshuEnvelope<T> {
  readonly data: T | null;
  readonly truth: EshuTruth | null;
  readonly error: EshuError | null;
}

export interface ApiResult<T> {
  readonly status: "ready" | "degraded";
  readonly data: T | null;
  readonly truth: EshuTruth | null;
  readonly latencyMs: number;
  readonly httpStatus: number;
  readonly errorMessage?: string;
  readonly ambiguousCandidates?: boolean;
}

export interface ApiRequestOptions {
  readonly traceparent?: string;
}

export const ESHU_ENVELOPE_ACCEPT = "application/eshu.envelope+json";
const CSRF_SECURE = "__Host-eshu_csrf";
const CSRF_INSECURE = "eshu_csrf";

export function readCsrfCookie(cookieHeader = globalThis.document?.cookie ?? ""): string {
  let fallback = "";
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const name = part.slice(0, idx).trim();
    if (name !== CSRF_SECURE && name !== CSRF_INSECURE) continue;
    const rawVal = part.slice(idx + 1).trim();
    let decoded = rawVal;
    try {
      decoded = decodeURIComponent(rawVal);
    } catch {
      decoded = rawVal;
    }
    if (name === CSRF_SECURE) return decoded;
    if (name === CSRF_INSECURE) fallback = decoded;
  }
  return fallback;
}

function raceWithTimeout<T>(
  promise: Promise<ApiResult<T>>,
  timeoutMs: number,
): Promise<ApiResult<T>> {
  if (timeoutMs <= 0) return promise;
  return new Promise<ApiResult<T>>((resolve) => {
    const started = performance.now();
    const timer = globalThis.setTimeout(() => {
      resolve({
        status: "degraded",
        data: null,
        truth: null,
        latencyMs: Math.round(performance.now() - started),
        httpStatus: 408,
        errorMessage: `Request timed out after ${timeoutMs}ms`,
      });
    }, timeoutMs);
    void promise.then((res) => {
      globalThis.clearTimeout(timer);
      resolve(res);
    });
  });
}

export class EshuApiClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly inFlight = new Map<string, Promise<ApiResult<unknown>>>();

  constructor(baseUrl = "/eshu-api", timeoutMs = 15000) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.timeoutMs = timeoutMs;
  }

  // Coalesces identical concurrent GET requests while isolating per-caller timeout budgets.
  async get<T>(
    path: string,
    timeoutMs = this.timeoutMs,
    options?: ApiRequestOptions,
  ): Promise<ApiResult<T>> {
    const callerTraceparent =
      options?.traceparent !== undefined && isValidTraceparent(options.traceparent)
        ? options.traceparent
        : undefined;
    const key = callerTraceparent ? `GET:${path}:${callerTraceparent}` : `GET:${path}`;
    let shared = this.inFlight.get(key) as Promise<ApiResult<T>> | undefined;
    if (!shared) {
      const upstreamBudget = Math.max(this.timeoutMs, timeoutMs);
      shared = this.execute<T>("GET", path, undefined, upstreamBudget, {
        traceparent: callerTraceparent,
      }).finally(() => {
        this.inFlight.delete(key);
      });
      this.inFlight.set(key, shared);
    }
    return raceWithTimeout(shared, timeoutMs);
  }

  async post<T>(
    path: string,
    body: unknown,
    timeoutMs = this.timeoutMs,
    options?: ApiRequestOptions,
  ): Promise<ApiResult<T>> {
    return this.execute<T>("POST", path, body, timeoutMs, options);
  }

  private async execute<T>(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    timeoutMs = this.timeoutMs,
    options?: ApiRequestOptions,
  ): Promise<ApiResult<T>> {
    const started = performance.now();
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const headers: Record<string, string> = {
        Accept: ESHU_ENVELOPE_ACCEPT,
        [TRACEPARENT_HEADER]: resolveTraceparent(options?.traceparent),
      };
      if (method === "POST") {
        headers["Content-Type"] = "application/json";
        const csrf = readCsrfCookie();
        if (csrf) headers["X-Eshu-CSRF"] = csrf;
      }

      const res = await fetch(`${this.baseUrl}${path}`, {
        method,
        credentials: "same-origin",
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal,
      });

      const latencyMs = Math.round(performance.now() - started);

      if (res.status === 204) {
        return { status: "ready", data: null, truth: null, latencyMs, httpStatus: 204 };
      }

      const contentType = res.headers.get("content-type") ?? "";
      let raw: unknown = null;
      let parseFailed = false;
      try {
        raw = await res.json();
      } catch {
        parseFailed = true;
      }

      const rawObj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
      const envelopeTruth =
        rawObj && rawObj.truth && typeof rawObj.truth === "object"
          ? (rawObj.truth as EshuTruth)
          : null;

      if (res.status === 409) {
        const errObj =
          rawObj?.error && typeof rawObj.error === "object"
            ? (rawObj.error as Record<string, unknown>)
            : null;
        const msg =
          (typeof errObj?.message === "string" && errObj.message) ||
          (typeof rawObj?.detail === "string" && rawObj.detail) ||
          (typeof rawObj?.message === "string" && rawObj.message) ||
          "Selector matched multiple candidates; pass canonical service_id.";
        return {
          status: "degraded",
          data: null,
          truth: envelopeTruth,
          latencyMs,
          httpStatus: 409,
          ambiguousCandidates: method === "GET",
          errorMessage: msg,
        };
      }

      if (!res.ok) {
        const errObj =
          rawObj?.error && typeof rawObj.error === "object"
            ? (rawObj.error as Record<string, unknown>)
            : null;
        const msg =
          (typeof errObj?.message === "string" && errObj.message) ||
          (typeof rawObj?.message === "string" && rawObj.message) ||
          (typeof rawObj?.detail === "string" && rawObj.detail) ||
          `HTTP ${res.status}`;
        return {
          status: "degraded",
          data: null,
          truth: envelopeTruth,
          latencyMs,
          httpStatus: res.status,
          errorMessage: String(msg),
        };
      }

      // Reject non-JSON 200 responses (e.g., HTML fallback or proxy login pages)
      if (parseFailed || raw === null) {
        return {
          status: "degraded",
          data: null,
          truth: null,
          latencyMs,
          httpStatus: res.status,
          errorMessage: `Expected JSON response from API (received ${contentType || "non-JSON"})`,
        };
      }

      if (rawObj && "data" in rawObj && "truth" in rawObj) {
        const env = raw as EshuEnvelope<T>;
        if (env.error) {
          return {
            status: "degraded",
            data: null,
            truth: env.truth,
            latencyMs,
            httpStatus: res.status,
            errorMessage: env.error.message,
          };
        }
        return {
          status: "ready",
          data: env.data,
          truth: env.truth,
          latencyMs,
          httpStatus: res.status,
        };
      }

      return {
        status: "ready",
        data: raw as T,
        truth: null,
        latencyMs,
        httpStatus: res.status,
      };
    } catch (err) {
      const latencyMs = Math.round(performance.now() - started);
      const isAbort = err instanceof DOMException && err.name === "AbortError";
      return {
        status: "degraded",
        data: null,
        truth: null,
        latencyMs,
        httpStatus: isAbort ? 408 : 0,
        errorMessage: isAbort ? `Request timed out after ${timeoutMs}ms` : String(err),
      };
    } finally {
      globalThis.clearTimeout(timer);
    }
  }
}

export const eshuClient = new EshuApiClient();
