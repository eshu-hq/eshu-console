import { describe, expect, it } from "vitest";

import config from "./eslint.config.js";

describe("eslint.config.js v2 layer and raw-effect guards", () => {
  it("enforces console-guard/no-raw-page-effects across src/features", () => {
    const guardBlock = config.find(
      (entry) =>
        Array.isArray(entry.files) &&
        entry.files.some((pattern) => pattern === "src/features/**/*.{ts,tsx}"),
    );
    expect(guardBlock).toBeDefined();
    expect(guardBlock?.rules).toHaveProperty("console-guard/no-raw-page-effects");
  });

  it("blocks src/api and src/components from importing src/features", () => {
    const srcBlock = config.find(
      (entry) =>
        entry.rules &&
        Object.prototype.hasOwnProperty.call(entry.rules, "import/no-restricted-paths"),
    );
    const rule = srcBlock?.rules?.["import/no-restricted-paths"];
    expect(Array.isArray(rule)).toBe(true);
    const options = Array.isArray(rule) ? rule[1] : undefined;
    const zones = options?.zones ?? [];
    expect(zones).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ target: "./src/api", from: "./src/features" }),
        expect.objectContaining({ target: "./src/components", from: "./src/features" }),
      ]),
    );
  });

  it("does not ignore a removed prototype tree", () => {
    const ignoreBlock = config.find((entry) => Array.isArray(entry.ignores));
    expect(ignoreBlock?.ignores).not.toContain("prototype/**");
  });
});
