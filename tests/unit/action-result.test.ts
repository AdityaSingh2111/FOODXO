// tests/unit/action-result.test.ts
// Unit tests for runServerAction AppResult normalisation, ZodError formatting, and SQL leak prevention.

import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors/app-error";
import { runServerAction } from "@/server/actions/action-result";

describe("runServerAction()", () => {
  it("returns ok(data) when the wrapped action succeeds", async () => {
    const result = await runServerAction(() =>
      Promise.resolve({ orderId: "ord_123", total: 18000 })
    );
    expect(result).toEqual({
      ok: true,
      data: { orderId: "ord_123", total: 18000 },
    });
  });

  it("maps AppError with and without details into structured AppErrorPayload", async () => {
    const simple = await runServerAction(() =>
      Promise.reject(new AppError("MFA_REQUIRED", "Verification aal2 required."))
    );
    expect(simple).toEqual({
      ok: false,
      error: {
        code: "MFA_REQUIRED",
        message: "Verification aal2 required.",
      },
    });

    const withDetails = await runServerAction(() =>
      Promise.reject(
        new AppError("REFUND_EXCEEDS_CAPTURED", "Exceeds limit.", { remainingPaise: 5000 })
      )
    );
    expect(withDetails).toEqual({
      ok: false,
      error: {
        code: "REFUND_EXCEEDS_CAPTURED",
        message: "Exceeds limit.",
        details: { remainingPaise: 5000 },
      },
    });
  });

  it("maps ZodError to VALIDATION_ERROR with normalized issue metadata", async () => {
    const schema = z.object({ utr: z.string().regex(/^\d{12}$/) });
    const result = await runServerAction(() => Promise.resolve(schema.parse({ utr: "abc" })));

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error.code).toBe("VALIDATION_ERROR");
      expect(Array.isArray(result.error.details?.issues)).toBe(true);
    }
  });

  it("masks unknown errors and raw SQL errors as INTERNAL_ERROR without leaking details", async () => {
    const errObjResult = await runServerAction(() =>
      Promise.reject(new Error('SELECT * FROM payments WHERE submitted_utr = "123456789012"'))
    );
    expect(errObjResult).toEqual({
      ok: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred.",
      },
    });

    const stringErrResult = await runServerAction(() =>
      Promise.reject(new AppError("INTERNAL_ERROR", "Internal error check."))
    );
    expect(stringErrResult.ok).toBe(false);
  });
});
