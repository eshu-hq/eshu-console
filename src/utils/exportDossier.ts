// SPDX-License-Identifier: MIT
// Export utilities and truth-invariant filters.

export function downloadBlob(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  globalThis.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportJsonPacket(slug: string, payload: unknown): void {
  downloadBlob(
    `${slug}-eshu-packet.json`,
    JSON.stringify(payload, null, 2),
    "application/json;charset=utf-8",
  );
}

export function exportMarkdownPacket(slug: string, markdown: string): void {
  downloadBlob(`${slug}-eshu-brief.md`, markdown, "text/markdown;charset=utf-8");
}

export function exportPrintPdf(): void {
  window.print();
}

// Filters test/fixture/e2e/doc paths accurately (supports POSIX and Windows separators).
const NOISE_PATH_REGEX =
  /(?:^|[\\/])(?:test|tests|testdata|__tests__|__mocks__|fixtures?|cypress|e2e|docs?|examples?)(?:[\\/]|$)|\.(?:test|spec)\.[a-z0-9]+$|\.(?:md|mdx|txt)$/i;

export function isNoisePath(filePath: string): boolean {
  return NOISE_PATH_REGEX.test(filePath.trim());
}

export function filterRogueForTargetCloud<T extends { readonly provider: string }>(
  items: readonly T[],
  targetCloud: string,
): readonly T[] {
  const target = targetCloud.trim().toLowerCase();
  if (!target || target === "all") return items;
  return items.filter((item) => item.provider.trim().toLowerCase() !== target);
}

export interface OnCallResponder {
  readonly schedule: string;
  readonly policy: string;
  readonly level: string;
  readonly responder: string;
  readonly untilIso: string;
}

export function activeDeduplicatedOnCall(
  rows: readonly OnCallResponder[],
  nowMs: number = Date.now(),
): readonly OnCallResponder[] {
  const seen = new Set<string>();
  const out: OnCallResponder[] = [];
  for (const row of rows) {
    const endMs = Date.parse(row.untilIso);
    if (!Number.isNaN(endMs) && endMs < nowMs) continue;
    const key = `${row.schedule}|${row.level}|${row.responder}|${row.untilIso}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(row);
  }
  return out;
}
