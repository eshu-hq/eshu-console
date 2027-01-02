// SPDX-License-Identifier: MIT
import { useCallback, useEffect, useRef, useState } from "react";

import type { ApiResult, EshuTruth } from "../api/client";

export interface AsyncResourceState<T> {
  readonly status: "idle" | "loading" | "ready" | "degraded";
  readonly data: T | null;
  readonly truth: EshuTruth | null;
  readonly errorMessage: string | null;
  readonly httpStatus: number;
  readonly latencyMs: number;
  readonly reload: () => void;
}

type StoredState<T> = Omit<AsyncResourceState<T>, "reload"> & { readonly key: string | null };

const IDLE_STATE = {
  status: "idle",
  data: null,
  truth: null,
  errorMessage: null,
  httpStatus: 0,
  latencyMs: 0,
} as const;

export function useAsyncResource<T>(
  enabled: boolean,
  key: string,
  fetcher: () => Promise<ApiResult<T>>,
): AsyncResourceState<T> {
  const [nonce, setNonce] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const lastKeyRef = useRef<string | null>(null);

  // `key` records which resource key the stored state belongs to, so a render
  // that changes the key never returns the previous key's data, error, or
  // status before the effect below has run.
  const [state, setState] = useState<StoredState<T>>(() => ({
    key: enabled ? key : null,
    status: enabled ? "loading" : "idle",
    data: null,
    truth: null,
    errorMessage: null,
    httpStatus: 0,
    latencyMs: 0,
  }));

  const reload = useCallback(() => {
    setNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled) {
      lastKeyRef.current = null;
      setState({
        key: null,
        status: "idle",
        data: null,
        truth: null,
        errorMessage: null,
        httpStatus: 0,
        latencyMs: 0,
      });
      return;
    }

    const keyChanged = lastKeyRef.current !== key;
    lastKeyRef.current = key;

    let cancelled = false;
    setState((prev) => ({
      ...prev,
      key,
      status: "loading",
      data: keyChanged ? null : prev.data,
      truth: keyChanged ? null : prev.truth,
      errorMessage: null,
    }));

    void fetcherRef
      .current()
      .then((res) => {
        if (cancelled) return;
        setState({
          key,
          status: res.status === "ready" ? "ready" : "degraded",
          data: res.data,
          truth: res.truth,
          errorMessage: res.errorMessage ?? null,
          httpStatus: res.httpStatus,
          latencyMs: res.latencyMs,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({
          key,
          status: "degraded",
          data: null,
          truth: null,
          errorMessage: err instanceof Error ? err.message : String(err),
          httpStatus: 0,
          latencyMs: 0,
        });
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, key, nonce]);

  const { key: stateKey, ...current } = state;
  if (!enabled) {
    return stateKey === null ? { ...current, reload } : { ...IDLE_STATE, reload };
  }
  if (stateKey !== key) {
    return { ...IDLE_STATE, status: "loading", reload };
  }
  return { ...current, reload };
}
