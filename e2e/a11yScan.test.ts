import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { auditAllPages, coverageFailures } from "./a11yScan.ts";
import { fakePage, fakePageLoggingOnce } from "./fakeReadyPage.ts";
import type { PageTest } from "./types.ts";

const placeholder =
  '<div class="page-shell"><section data-page-loading=""><h1>Loading workspace</h1></section></div>';
const realPage = '<div class="page-shell"><h1>checkout-api-service</h1></div>';

const route: PageTest = {
  path: "/workspace/services/checkout-api",
  label: "Workspace",
  area: "graph",
  async assert() {},
};

const notReady =
  "1 page(s) never became ready (navigation failed, placeholder still shown, blank, or the " +
  "wait itself failed), " +
  "so were not audited; see each one's 'on screen' line";

// An analyzer that records what was on screen when axe would have run.
function analyzer(scanned: string[]) {
  return async () => {
    scanned.push(document.body.textContent ?? "");
    return { violations: [], passes: [], incomplete: [] };
  };
}

describe("auditAllPages", () => {
  beforeEach(() => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("waits for the loading placeholder to leave before scanning", async () => {
    document.body.innerHTML = placeholder;
    const scanned: string[] = [];
    setTimeout(() => {
      document.body.innerHTML = realPage;
    }, 50);

    const result = await auditAllPages(fakePage(), "http://127.0.0.1:1", [route], {
      analyze: analyzer(scanned),
    });

    expect(scanned).toEqual(["checkout-api-service"]);
    expect(result.unreadyPages).toBe(0);
  });

  it("does not scan a page that never rendered, and reports what it showed", async () => {
    document.body.innerHTML = placeholder;
    const scanned: string[] = [];

    const result = await auditAllPages(fakePage(), "http://127.0.0.1:1", [route], {
      analyze: analyzer(scanned),
      readyTimeoutMs: 30,
    });

    expect(scanned).toEqual([]);
    expect(result.unreadyPages).toBe(1);
    expect(result.skippedPages).toBe(1);
    expect(result.pageResults[0]?.error).toContain('h1="Loading workspace"');
  });

  it("reports a blank page as never ready, with the empty screen", async () => {
    document.body.innerHTML = '<div class="page-shell"></div>';

    const result = await auditAllPages(fakePage(), "http://127.0.0.1:1", [route], {
      analyze: analyzer([]),
      readyTimeoutMs: 30,
    });

    expect(result.pageResults[0]?.error).toContain('loading=false text=""');
    expect(coverageFailures(result, 1)).toEqual([notReady]);
  });

  it("counts a rejected navigation as never ready, not as a tolerated skip", async () => {
    document.body.innerHTML = realPage;
    const page = fakePage();
    page.goto = async () => {
      throw new Error("page.goto: net::ERR_NETWORK_CHANGED");
    };
    const scanned: string[] = [];

    const result = await auditAllPages(page, "http://127.0.0.1:1", [route], {
      analyze: analyzer(scanned),
    });

    expect(scanned).toEqual([]);
    expect(result.unreadyPages).toBe(1);
    expect(result.pageResults[0]?.error).toContain("net::ERR_NETWORK_CHANGED");
    expect(coverageFailures(result, 86)).toEqual([notReady]);
  });

  it("keeps an axe scan error inside the skip allowance", async () => {
    document.body.innerHTML = realPage;

    const result = await auditAllPages(fakePage(), "http://127.0.0.1:1", [route], {
      analyze: async () => {
        throw new Error("axe crashed");
      },
    });

    expect(result.skippedPages).toBe(1);
    expect(result.unreadyPages).toBe(0);
    expect(coverageFailures(result, 86)).toEqual([]);
  });

  it("shows a skipped page's own console errors, and no other page's", async () => {
    document.body.innerHTML = '<div class="page-shell"></div>';
    const { page, listenerCount } = fakePageLoggingOnce("net::ERR_INSUFFICIENT_RESOURCES");

    const result = await auditAllPages(page, "http://127.0.0.1:1", [route, route], {
      analyze: analyzer([]),
      readyTimeoutMs: 30,
    });

    expect(result.pageResults[0]?.error).toContain(
      "console errors: net::ERR_INSUFFICIENT_RESOURCES",
    );
    expect(result.pageResults[1]?.error).not.toContain("ERR_INSUFFICIENT_RESOURCES");
    expect(listenerCount()).toBe(0);
  });

  it("scans secondary a11yViews and fails closed when view preparation throws", async () => {
    document.body.innerHTML = realPage;
    const scanned: string[] = [];
    const multiViewRoute: PageTest = {
      ...route,
      a11yViews: [
        {
          label: "Secondary — Broken Tab",
          async prepare() {
            throw new Error("tab button not found");
          },
        },
        {
          label: "Secondary — Working Tab",
          async prepare() {
            document.body.innerHTML = '<div class="page-shell"><h1>rule-packs-tab</h1></div>';
          },
        },
      ],
    };

    const result = await auditAllPages(fakePage(), "http://127.0.0.1:1", [multiViewRoute], {
      analyze: analyzer(scanned),
    });

    expect(scanned).toEqual(["checkout-api-service", "rule-packs-tab"]);
    expect(result.unreadyPages).toBe(1);
    expect(result.skippedPages).toBe(1);
    expect(result.pageResults.map((r) => r.label)).toEqual([
      "Workspace",
      "Secondary — Broken Tab",
      "Secondary — Working Tab",
    ]);
    expect(result.pageResults[0]?.error).toBeUndefined();
    expect(result.pageResults[1]?.error).toContain("tab button not found");
    expect(result.pageResults[2]?.error).toBeUndefined();
    expect(coverageFailures(result, 86)).toEqual([notReady]);
  });

  it("isolates parent and per-view console errors across secondary a11yViews", async () => {
    document.body.innerHTML = realPage;
    const listeners: ((msg: { type(): string; text(): string }) => void)[] = [];
    const base = fakePage();
    const emitConsoleError = (text: string): void => {
      for (const fn of [...listeners]) {
        fn({ type: () => "error", text: () => text });
      }
    };
    const page = {
      ...base,
      on(event: string, fn: (msg: { type(): string; text(): string }) => void) {
        if (event === "console") listeners.push(fn);
      },
      off(_event: string, fn: (msg: { type(): string; text(): string }) => void) {
        const idx = listeners.indexOf(fn);
        if (idx >= 0) listeners.splice(idx, 1);
      },
      async goto() {
        emitConsoleError("parent-only-console-error");
      },
    } as unknown as Parameters<typeof auditAllPages>[0];

    const multiViewRoute: PageTest = {
      ...route,
      a11yViews: [
        {
          label: "Secondary — First View",
          async prepare() {
            emitConsoleError("view-one-console-error");
            throw new Error("view one prepare failed");
          },
        },
        {
          label: "Secondary — Second View",
          async prepare() {
            throw new Error("view two prepare failed");
          },
        },
      ],
    };

    const result = await auditAllPages(page, "http://127.0.0.1:1", [multiViewRoute], {
      analyze: analyzer([]),
    });

    expect(result.pageResults[1]?.error).toContain("view one prepare failed");
    expect(result.pageResults[1]?.error).toContain("console errors: view-one-console-error");
    expect(result.pageResults[1]?.error).not.toContain("parent-only-console-error");
    expect(result.pageResults[2]?.error).toContain("view two prepare failed");
    expect(result.pageResults[2]?.error).not.toContain("view-one-console-error");
    expect(result.pageResults[2]?.error).not.toContain("parent-only-console-error");
    expect(listeners.length).toBe(0);
  });
});

describe("coverageFailures", () => {
  it("fails on a single page that never became ready, without guessing why", () => {
    expect(coverageFailures({ skippedPages: 1, unreadyPages: 1 }, 86)).toEqual([notReady]);
  });

  it("keeps the existing tolerance for other skipped pages", () => {
    expect(coverageFailures({ skippedPages: 9, unreadyPages: 0 }, 86)).toEqual([]);
    expect(coverageFailures({ skippedPages: 10, unreadyPages: 0 }, 86)).toEqual([
      "10 pages skipped (max allowed: 9), audit coverage degraded",
    ]);
  });
});
