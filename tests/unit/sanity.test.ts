// tests/unit/sanity.test.ts
// Minimal sanity test verifying the Vitest test runner is correctly configured.
// This test must always pass; if it fails, the test infrastructure itself is broken.

import { describe, it, expect } from "vitest";

describe("Test runner sanity", () => {
  it("resolves arithmetic correctly", () => {
    expect(2 + 2).toBe(4);
  });

  it("handles string operations", () => {
    expect("homefood".toUpperCase()).toBe("HOMEFOOD");
  });
});
