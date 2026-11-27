// tests/setup.ts
// Global Vitest test setup registering Testing Library jest-dom and vitest-axe matchers.
import "@testing-library/jest-dom/vitest";

import { cleanup } from "@testing-library/react";
import { afterEach, expect } from "vitest";
import * as axeMatchers from "vitest-axe/matchers";

import type { NoViolationsMatcherResult } from "vitest-axe/matchers";

expect.extend(axeMatchers);

declare module "vitest" {
  interface Assertion<R, T> {
    /** Asserts that an `axe-core` audit result contains zero WCAG violations. */
    toHaveNoViolations(this: Assertion<R, T>): R;
  }
  interface AsymmetricMatchersContaining {
    /** Asserts that an `axe-core` audit result contains zero WCAG violations. */
    toHaveNoViolations(): NoViolationsMatcherResult;
  }
}

afterEach(() => {
  // Guard DOM cleanup so fast `node`-environment unit tests remain unaffected.
  if (typeof document !== "undefined") {
    cleanup();
  }
});
