// SPDX-License-Identifier: MIT
// Zero-dependency W3C Trace Context (traceparent) generator and validator
// for browser-to-Eshu API request correlation.

export const TRACEPARENT_HEADER = "traceparent";

const TRACEPARENT_PATTERN = /^00-([0-9a-f]{32})-([0-9a-f]{16})-[0-9a-f]{2}$/;
const ALL_ZERO_TRACE_ID = "00000000000000000000000000000000";
const ALL_ZERO_SPAN_ID = "0000000000000000";
const MAX_RANDOM_ATTEMPTS = 8;

function fillRandomBytes(bytes: Uint8Array<ArrayBuffer>): void {
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
    return;
  }
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
}

function isAllZero(bytes: Uint8Array): boolean {
  for (const byte of bytes) {
    if (byte !== 0) return false;
  }
  return true;
}

function bytesToHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

function randomNonZeroHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  for (let attempt = 0; attempt < MAX_RANDOM_ATTEMPTS; attempt += 1) {
    fillRandomBytes(bytes);
    if (!isAllZero(bytes)) {
      return bytesToHex(bytes);
    }
  }
  bytes[byteLength - 1] = 1;
  return bytesToHex(bytes);
}

export function isValidTraceparent(value: string): boolean {
  const match = TRACEPARENT_PATTERN.exec(value);
  if (!match) return false;
  return match[1] !== ALL_ZERO_TRACE_ID && match[2] !== ALL_ZERO_SPAN_ID;
}

export function generateTraceparent(): string {
  const traceId = randomNonZeroHex(16);
  const spanId = randomNonZeroHex(8);
  return `00-${traceId}-${spanId}-01`;
}

export function resolveTraceparent(traceparent?: string): string {
  if (traceparent !== undefined && isValidTraceparent(traceparent)) {
    return traceparent;
  }
  return generateTraceparent();
}
