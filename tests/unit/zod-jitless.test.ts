// tests/unit/zod-jitless.test.ts
// Verifies that client instrumentation enables Zod jitless mode so schema evaluation never invokes Function/eval.

import { afterEach, describe, expect, it, vi } from "vitest";

describe("Client Zod jitless configuration", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it("enables jitless mode and avoids invoking Function during schema construction and parsing", async () => {
    const functionSpy = vi.spyOn(globalThis, "Function");

    await import("@/instrumentation-client");
    const { z } = await import("zod");
    const { updateProfileSchema } = await import("@/lib/validation");

    expect(z.config().jitless).toBe(true);

    const localSchema = z.object({
      name: z.string().min(1),
      count: z.number().int().nonnegative(),
    });

    const localResult = localSchema.safeParse({ name: "HomeFood", count: 2 });
    const sharedResult = updateProfileSchema.safeParse({
      fullName: "Asha Devi",
      phone: "+919876543210",
    });

    expect(localResult.success).toBe(true);
    expect(sharedResult.success).toBe(true);
    expect(functionSpy).not.toHaveBeenCalled();
  });
});
