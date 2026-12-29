// SPDX-License-Identifier: MIT
import { afterEach, describe, expect, it, vi } from "vitest";

import { generateTraceparent, isValidTraceparent, resolveTraceparent } from "./traceparent";

const SAMPLED_TRACEPARENT_RE = /^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/;

describe("traceparent", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("generates valid sampled W3C traceparent values with distinct non-zero IDs", () => {
    const traceIds = new Set<string>();
    const spanIds = new Set<string>();

    for (let i = 0; i < 32; i += 1) {
      const header = generateTraceparent();
      expect(header).toMatch(SAMPLED_TRACEPARENT_RE);
      expect(isValidTraceparent(header)).toBe(true);

      const [, traceId, spanId] = header.split("-");
      expect(traceId).not.toBe("0".repeat(32));
      expect(spanId).not.toBe("0".repeat(16));
      traceIds.add(traceId!);
      spanIds.add(spanId!);
    }

    expect(traceIds.size).toBe(32);
    expect(spanIds.size).toBe(32);
  });

  it("retries when Web Crypto returns all-zero trace or span bytes", () => {
    let callCount = 0;
    const getRandomValues = vi.fn(<T extends ArrayBufferView>(array: T): T => {
      callCount += 1;
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      if (callCount === 1 || callCount === 3) {
        bytes.fill(0);
      } else if (bytes.length === 16) {
        bytes.fill(0xab);
      } else {
        bytes.fill(0xcd);
      }
      return array;
    });
    vi.stubGlobal("crypto", { getRandomValues });

    const header = generateTraceparent();
    expect(getRandomValues).toHaveBeenCalledTimes(4);
    expect(header).toBe(`00-${"ab".repeat(16)}-${"cd".repeat(8)}-01`);
  });

  it("terminates and emits a non-zero traceparent even if RNG always yields zeros", () => {
    const getRandomValues = vi.fn(<T extends ArrayBufferView>(array: T): T => {
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      bytes.fill(0);
      return array;
    });
    vi.stubGlobal("crypto", { getRandomValues });

    const header = generateTraceparent();
    expect(header).toMatch(SAMPLED_TRACEPARENT_RE);
    expect(isValidTraceparent(header)).toBe(true);
    expect(header).toBe(`00-${"0".repeat(31)}1-${"0".repeat(15)}1-01`);
  });

  it("falls back safely when globalThis.crypto is unavailable", () => {
    vi.stubGlobal("crypto", undefined);

    const first = generateTraceparent();
    const second = generateTraceparent();
    expect(first).toMatch(SAMPLED_TRACEPARENT_RE);
    expect(second).toMatch(SAMPLED_TRACEPARENT_RE);
    expect(isValidTraceparent(first)).toBe(true);
    expect(isValidTraceparent(second)).toBe(true);
    expect(first).not.toBe(second);
  });

  it("validates W3C traceparent format and rejects all-zero or malformed values", () => {
    expect(isValidTraceparent("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")).toBe(
      true,
    );
    expect(isValidTraceparent("00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-00")).toBe(
      true,
    );

    expect(isValidTraceparent("00-00000000000000000000000000000000-00f067aa0ba902b7-01")).toBe(
      false,
    );
    expect(isValidTraceparent("00-4bf92f3577b34da6a3ce929d0e0e4736-0000000000000000-01")).toBe(
      false,
    );
    expect(isValidTraceparent("00-4BF92F3577B34DA6A3CE929D0E0E4736-00f067aa0ba902b7-01")).toBe(
      false,
    );
    expect(isValidTraceparent("ff-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01")).toBe(
      false,
    );
    expect(isValidTraceparent("not-a-traceparent")).toBe(false);
    expect(isValidTraceparent("")).toBe(false);
  });

  it("preserves a valid caller-supplied traceparent and replaces invalid or omitted ones", () => {
    const valid = "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01";
    expect(resolveTraceparent(valid)).toBe(valid);
    expect(resolveTraceparent(undefined)).toMatch(SAMPLED_TRACEPARENT_RE);
    expect(resolveTraceparent("00-00000000000000000000000000000000-00f067aa0ba902b7-01")).toMatch(
      SAMPLED_TRACEPARENT_RE,
    );
    expect(resolveTraceparent("invalid")).toMatch(SAMPLED_TRACEPARENT_RE);
  });
});
