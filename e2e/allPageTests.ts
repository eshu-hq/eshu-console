// allPageTests.ts — Per-workspace Playwright E2E assertions for the 6 v2 workspaces.

import type { Page } from "playwright";

import type { PageTest } from "./types.ts";

async function expectHeadingOrText(page: Page, text: string): Promise<void> {
  await page
    .getByText(text, { exact: false })
    .first()
    .waitFor({ state: "visible", timeout: 10000 });
}

export const allTests: readonly PageTest[] = [
  {
    path: "/",
    label: "Knowledge Atlas",
    area: "atlas",
    async assert(page) {
      await page.locator('button[aria-current="page"]').first().waitFor({ state: "visible" });
      await expectHeadingOrText(page, "3D Globe");
      await page.getByRole("radio", { name: "Blast Graph" }).click();
      await page.getByRole("radio", { name: "Table" }).click();
      await page.getByRole("radio", { name: "3D Globe" }).click();
    },
  },
  {
    path: "/services",
    label: "Service Story Dossier",
    area: "services",
    async assert(page) {
      await expectHeadingOrText(page, "Export MD");
      await expectHeadingOrText(page, "checkout-api");
    },
  },
  {
    path: "/repositories",
    label: "Repositories Hub",
    area: "repositories",
    async assert(page) {
      await expectHeadingOrText(page, "Repositories Hub");
      await page.getByRole("button", { name: "Has Workloads" }).click();
      await page.getByRole("button", { name: "Has Workloads" }).click();
    },
  },
  {
    path: "/security",
    label: "Security Command & CVE Correlation",
    area: "security",
    async assert(page) {
      await expectHeadingOrText(page, "Security Command");
      await page.getByRole("tab", { name: /Vulnerability Search/i }).click();
      await page.getByRole("tab", { name: /CVE Correlation/i }).click();
    },
    a11yViews: [
      {
        label: "Security — CVE Correlation",
        async prepare(page) {
          await page.getByRole("tab", { name: /CVE Correlation/i }).click();
        },
      },
    ],
  },
  {
    path: "/infra",
    label: "Containers, Kubernetes & Cloud",
    area: "infra",
    async assert(page) {
      await expectHeadingOrText(page, "Kubernetes Live");
      await page.getByRole("tab", { name: /Cloud Fleet & Drift/i }).click();
      await page.getByRole("tab", { name: /Replatforming/i }).click();
    },
    a11yViews: [
      {
        label: "Infra — Cloud Fleet & Drift",
        async prepare(page) {
          await page.getByRole("tab", { name: /Cloud Fleet & Drift/i }).click();
        },
      },
    ],
  },
  {
    path: "/system",
    label: "System, Pipeline & On-Call",
    area: "system",
    async assert(page) {
      await expectHeadingOrText(page, "Pipeline");
      await expectHeadingOrText(page, "On-Call");
      await page.getByRole("tab", { name: /Extensions & Rule Packs/i }).click();
      await page
        .getByRole("button", { name: "Inspect rule pack aws-ec2-uses-profile@1.2.0" })
        .click();
      await expectHeadingOrText(page, "Rule Pack: aws-ec2-uses-profile@1.2.0");
      await expectHeadingOrText(page, "instance-profile-arn-match");
    },
    a11yViews: [
      {
        label: "System — Extensions & Rule Packs",
        async prepare(page) {
          await page.getByRole("tab", { name: /Extensions & Rule Packs/i }).click();
          await page
            .getByRole("button", { name: "Inspect rule pack aws-ec2-uses-profile@1.2.0" })
            .click();
          await expectHeadingOrText(page, "Rule Pack: aws-ec2-uses-profile@1.2.0");
          await expectHeadingOrText(page, "instance-profile-arn-match");
        },
      },
    ],
  },
];
