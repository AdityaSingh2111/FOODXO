// tests/unit/safe-redirect.test.ts
// Unit tests ensuring strict open-redirect protection on auth callback and login redirect targets.
import { describe, expect, it } from "vitest";

import { readSingleQueryParam, sanitizeRedirectPath } from "@/lib/auth/safe-redirect";

describe("sanitizeRedirectPath", () => {
  it("accepts internal relative paths with query strings and hash fragments", () => {
    expect(sanitizeRedirectPath("/orders/123?tab=upi")).toBe("/orders/123?tab=upi");
    expect(sanitizeRedirectPath("  /checkout#payment  ")).toBe("/checkout#payment");
    expect(sanitizeRedirectPath("/")).toBe("/");
  });

  it("blocks external URLs, protocol-relative URLs, backslashes, and dangerous schemes", () => {
    expect(sanitizeRedirectPath("https://evil.com")).toBe("/");
    expect(sanitizeRedirectPath("http://evil.com/orders")).toBe("/");
    expect(sanitizeRedirectPath("//evil.com")).toBe("/");
    expect(sanitizeRedirectPath("///evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/%2fevil.com")).toBe("/");
    expect(sanitizeRedirectPath("/foo%5cevil.com")).toBe("/");
    expect(sanitizeRedirectPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeRedirectPath("/orders\u0000/evil")).toBe("/");
  });

  it("falls back cleanly when empty or invalid values are provided", () => {
    expect(sanitizeRedirectPath(undefined, "/admin")).toBe("/admin");
    expect(sanitizeRedirectPath(null, "/admin")).toBe("/admin");
    expect(sanitizeRedirectPath("   ", "/admin")).toBe("/admin");
    expect(sanitizeRedirectPath("https://evil.com", "/admin")).toBe("/admin");
    expect(sanitizeRedirectPath("https://evil.com", "https://unsafe-fallback.com")).toBe("/");
  });

  it("extracts single search parameters safely", () => {
    expect(readSingleQueryParam("/orders/1")).toBe("/orders/1");
    expect(readSingleQueryParam(["/orders/1", "/ignored"])).toBe("/orders/1");
    expect(readSingleQueryParam(undefined)).toBeUndefined();
  });
});
