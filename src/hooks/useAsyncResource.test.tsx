// SPDX-License-Identifier: MIT
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useAsyncResource, type AsyncResourceState } from "./useAsyncResource";
import type { ApiResult } from "../api/client";

function Harness({
  enabled,
  resourceKey,
  fetcher,
}: {
  enabled: boolean;
  resourceKey: string;
  fetcher: () => Promise<ApiResult<string>>;
}) {
  const res = useAsyncResource(enabled, resourceKey, fetcher);
  return (
    <div>
      <span data-testid="status">{res.status}</span>
      <span data-testid="data">{res.data ?? ""}</span>
      <span data-testid="truth-freshness-state">{res.truth?.freshness?.state ?? ""}</span>
      <span data-testid="truth-freshness-cause">{res.truth?.freshness?.cause ?? ""}</span>
      <span data-testid="error">{res.errorMessage ?? ""}</span>
    </div>
  );
}

describe("useAsyncResource", () => {
  afterEach(() => {
    cleanup();
  });

  it("stays idle without fetching when disabled", () => {
    const fetcher = vi.fn(async () => ({
      status: "ready" as const,
      data: "live",
      truth: null,
      latencyMs: 10,
      httpStatus: 200,
    }));
    render(<Harness enabled={false} resourceKey="k1" fetcher={fetcher} />);
    expect(screen.getByTestId("status").textContent).toBe("idle");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("clears previous data on key change while loading and cancels stale in-flight results", async () => {
    let resolveFirst!: (val: ApiResult<string>) => void;
    let resolveSecond!: (val: ApiResult<string>) => void;
    const first = new Promise<ApiResult<string>>((r) => {
      resolveFirst = r;
    });
    const second = new Promise<ApiResult<string>>((r) => {
      resolveSecond = r;
    });

    const { rerender } = render(
      <Harness
        enabled={true}
        resourceKey="first"
        fetcher={() =>
          Promise.resolve({
            status: "ready",
            data: "first-value",
            truth: null,
            latencyMs: 5,
            httpStatus: 200,
          })
        }
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("data").textContent).toBe("first-value");
    });

    // Switch key to a pending promise: old data must clear immediately while loading
    rerender(<Harness enabled={true} resourceKey="second" fetcher={() => second} />);
    expect(screen.getByTestId("status").textContent).toBe("loading");
    expect(screen.getByTestId("data").textContent).toBe("");

    // Switch again and prove out-of-order stale resolution is ignored
    rerender(<Harness enabled={true} resourceKey="third" fetcher={() => first} />);
    resolveSecond({
      status: "ready",
      data: "stale-second",
      truth: null,
      latencyMs: 99,
      httpStatus: 200,
    });
    await Promise.resolve();
    expect(screen.getByTestId("data").textContent).toBe("");

    resolveFirst({
      status: "ready",
      data: "third-value",
      truth: null,
      latencyMs: 12,
      httpStatus: 200,
    });
    await waitFor(() => {
      expect(screen.getByTestId("data").textContent).toBe("third-value");
    });
  });

  it("transitions to degraded when a fetcher rejects unexpectedly", async () => {
    render(
      <Harness
        enabled={true}
        resourceKey="boom"
        fetcher={() => Promise.reject(new Error("unexpected normalizer crash"))}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("status").textContent).toBe("degraded");
    });
    expect(screen.getByTestId("error").textContent).toContain("unexpected normalizer crash");
  });

  it("preserves envelope truth metadata and clears it on key change", async () => {
    let resolveNext!: (val: ApiResult<string>) => void;
    const nextPromise = new Promise<ApiResult<string>>((r) => {
      resolveNext = r;
    });

    const { rerender } = render(
      <Harness
        enabled={true}
        resourceKey="repo-1"
        fetcher={() =>
          Promise.resolve({
            status: "ready",
            data: "repo-detail",
            truth: {
              level: "partial",
              freshness: {
                state: "stale",
                observed_at: "2026-12-29T08:15:00Z",
                cause: "collector_lag",
              },
            },
            latencyMs: 14,
            httpStatus: 200,
          })
        }
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("status").textContent).toBe("ready");
    });
    expect(screen.getByTestId("truth-freshness-state").textContent).toBe("stale");
    expect(screen.getByTestId("truth-freshness-cause").textContent).toBe("collector_lag");

    rerender(<Harness enabled={true} resourceKey="repo-2" fetcher={() => nextPromise} />);
    expect(screen.getByTestId("truth-freshness-state").textContent).toBe("");
    expect(screen.getByTestId("truth-freshness-cause").textContent).toBe("");

    resolveNext({
      status: "ready",
      data: "repo-2-detail",
      truth: {
        level: "exact",
        freshness: {
          state: "fresh",
          observed_at: "2026-12-30T10:00:00Z",
        },
      },
      latencyMs: 9,
      httpStatus: 200,
    });

    await waitFor(() => {
      expect(screen.getByTestId("truth-freshness-state").textContent).toBe("fresh");
    });
  });

  it("never returns the previous key's data, error, or status on the render that changes the key", async () => {
    const seen: { key: string; enabled: boolean; state: AsyncResourceState<string> }[] = [];
    function Recorder({ enabled, resourceKey }: { enabled: boolean; resourceKey: string }) {
      const state = useAsyncResource(enabled, resourceKey, async () =>
        resourceKey === "bad"
          ? {
              status: "degraded" as const,
              data: null,
              truth: null,
              errorMessage: "bad key failure",
              latencyMs: 1,
              httpStatus: 500,
            }
          : {
              status: "ready" as const,
              data: `${resourceKey}-value`,
              truth: null,
              latencyMs: 1,
              httpStatus: 200,
            },
      );
      seen.push({ key: resourceKey, enabled, state });
      return <span data-testid="status">{state.status}</span>;
    }

    const { rerender } = render(<Recorder enabled={true} resourceKey="bad" />);
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("degraded"));
    rerender(<Recorder enabled={true} resourceKey="good" />);
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("ready"));
    rerender(<Recorder enabled={true} resourceKey="other" />);
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("ready"));
    rerender(<Recorder enabled={false} resourceKey="other" />);
    await waitFor(() => expect(screen.getByTestId("status").textContent).toBe("idle"));

    for (const { key, enabled, state } of seen) {
      if (!enabled) {
        expect(state.status).toBe("idle");
        expect(state.data).toBeNull();
        continue;
      }
      if (key !== "bad") {
        expect(state.errorMessage).toBeNull();
        expect(state.status).not.toBe("degraded");
      }
      if (state.data !== null) expect(state.data).toBe(`${key}-value`);
    }
  });
});
