// SPDX-License-Identifier: MIT
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useAsyncResource } from "./useAsyncResource";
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
});
