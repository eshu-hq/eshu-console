import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));

describe("private-identifier-pattern.sh public-safe contract", () => {
  it("defines only synthetic example tokens and the external denylist hook", () => {
    const pattern = readFileSync(join(here, "private-identifier-pattern.sh"), "utf8");
    expect(pattern).toContain("PRIVATE_IDENTIFIER_PATTERN=");
    expect(pattern).toContain("acme-corp-internal");
    expect(pattern).toContain("example-private-tenant");
    expect(pattern).toContain("ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE");

    const gate = readFileSync(join(here, "..", "verify-answer-demo-fixtures-sanitized.sh"), "utf8");
    expect(gate).toContain("ESHU_PRIVATE_IDENTIFIER_DENYLIST_FILE");
    expect(gate).toContain("exit 2");
  });
});
