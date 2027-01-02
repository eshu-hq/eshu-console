// types.ts — Shared types for per-page e2e test modules.

import type { Page } from "playwright";

export interface A11yView {
  readonly label: string;
  prepare(page: Page): Promise<void>;
}

export interface PageTest {
  readonly path: string;
  readonly label: string;
  readonly area: string;
  assert(page: Page): Promise<void>;
  readonly a11yViews?: readonly A11yView[];
}

export interface PageTestResult {
  readonly path: string;
  readonly label: string;
  readonly passed: boolean;
  readonly error?: string;
  readonly durationMs: number;
}
