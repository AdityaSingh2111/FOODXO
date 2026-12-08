// tests/unit/pg-error-mapper.test.ts
// Unit tests verifying safe mapping of PostgreSQL/PostgREST errors to typed AppError codes.

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { AppError } from "@/lib/errors/app-error";
import { mapPostgresError } from "@/server/data/pg-error";

describe("mapPostgresError()", () => {
  it("maps PGRST116 to NOT_FOUND without leaking internal query text", () => {
    const mapped = mapPostgresError({
      code: "PGRST116",
      message: "JSON object requested, multiple (or no) rows returned",
      details: "Results contain 0 rows on public.orders",
    });

    expect(mapped).toBeInstanceOf(AppError);
    expect(mapped.code).toBe("NOT_FOUND");
    expect(mapped.message).not.toContain("public.orders");
  });

  it("maps 23505 unique violations to DUPLICATE_UTR vs generic CONFLICT safely", () => {
    const utrDup = mapPostgresError({
      code: "23505",
      message: 'duplicate key value violates unique constraint "uq_payments_submitted_utr_active"',
      details: "Key (submitted_utr)=(123456789012) already exists.",
    });

    expect(utrDup.code).toBe("DUPLICATE_UTR");
    expect(utrDup.message).not.toContain("uq_payments_submitted_utr_active");
    expect(utrDup.message).not.toContain("123456789012");

    const genericDup = mapPostgresError({
      code: "23505",
      message: 'duplicate key value violates unique constraint "orders_idempotency_key_key"',
      details: "Key (idempotency_key)=(abc) already exists.",
    });

    expect(genericDup.code).toBe("CONFLICT");
    expect(genericDup.message).not.toContain("orders_idempotency_key_key");

    const waitlistDup = mapPostgresError({
      code: "23505",
      message: "WAITLIST_DUPLICATE_AREA: Kitchens have already been requested for this area",
    });
    expect(waitlistDup.code).toBe("CONFLICT");
    expect(waitlistDup.message).toBe("You have already requested kitchens for this area.");

    const fssaiDup = mapPostgresError({
      code: "23505",
      message: 'duplicate key value violates unique constraint "uq_chef_onboarding_fssai_active"',
    });
    expect(fssaiDup.code).toBe("CONFLICT");
    expect(fssaiDup.message).not.toContain("uq_chef_onboarding_fssai_active");

    const ownedKitchenDup = mapPostgresError({
      code: "23505",
      message: "CHEF_KITCHEN_ALREADY_EXISTS: Account already owns a registered kitchen",
    });
    expect(ownedKitchenDup.code).toBe("CONFLICT");
    expect(ownedKitchenDup.message).toBe("Your account already owns a registered kitchen.");
  });

  it("maps 42501 privilege errors to MFA_REQUIRED or FORBIDDEN", () => {
    const mfaRequired = mapPostgresError({
      code: "42501",
      message: "Manual UPI verification requires an active admin with aal2 MFA",
    });
    expect(mfaRequired.code).toBe("MFA_REQUIRED");

    const invalidKycKey = mapPostgresError({
      code: "42501",
      message: "Invalid or unauthorized KYC document key",
    });
    expect(invalidKycKey.code).toBe("FORBIDDEN");
    expect(invalidKycKey.message).toBe(
      "One or more uploaded KYC document references are invalid or belong to another account."
    );

    const forbidden = mapPostgresError({
      code: "42501",
      message: "new row violates row-level security policy for table orders",
    });
    expect(forbidden.code).toBe("FORBIDDEN");
    expect(forbidden.message).not.toContain("row-level security");
  });

  it("maps P0001/23514 custom RPC domain failures accurately without exposing SQL", () => {
    expect(
      mapPostgresError({
        code: "23514",
        message: "Insufficient stock for item Thali (requested 2, remaining 1)",
      }).code
    ).toBe("OUT_OF_STOCK");

    expect(
      mapPostgresError({
        code: "P0001",
        message: "CUTOFF_PASSED: Order cutoff time has passed",
      }).code
    ).toBe("CUTOFF_PASSED");

    expect(
      mapPostgresError({
        code: "23514",
        message: "Invalid order status transition from awaiting_payment to completed",
      }).code
    ).toBe("INVALID_STATE_TRANSITION");

    expect(
      mapPostgresError({
        code: "23514",
        message: "Cumulative refunds (10000 + 15000) exceed verified payment amount (24000)",
      }).code
    ).toBe("REFUND_EXCEEDS_CAPTURED");

    expect(
      mapPostgresError({
        code: "P0001",
        message: "MFA_REQUIRED: admin session is not aal2",
      }).code
    ).toBe("MFA_REQUIRED");

    const genericCheck = mapPostgresError({
      code: "23514",
      message:
        'new row for relation "orders" violates check constraint "chk_orders_grand_total_math"',
    });
    expect(genericCheck.code).toBe("VALIDATION_ERROR");
    expect(genericCheck.message).not.toContain("chk_orders_grand_total_math");

    expect(
      mapPostgresError({
        code: "23514",
        message: "Application in status rejected cannot be edited or resubmitted",
      }).code
    ).toBe("INVALID_STATE_TRANSITION");
  });

  it("maps subscription/checkout delivery area, start date, UTR format, and promo 23514 constraints cleanly", () => {
    const radiusErr = mapPostgresError({
      code: "23514",
      message: "Delivery address is outside kitchen delivery radius (5.00 km)",
    });
    expect(radiusErr.code).toBe("VALIDATION_ERROR");
    expect(radiusErr.message).toBe(
      "Delivery address is outside this kitchen's delivery radius or service locality."
    );

    const localityMismatch = mapPostgresError({
      code: "23514",
      message: "Delivery address locality does not match kitchen service locality",
    });
    expect(localityMismatch.code).toBe("VALIDATION_ERROR");
    expect(localityMismatch.message).toContain("delivery radius or service locality");

    const startDateErr = mapPostgresError({
      code: "23514",
      message: "Start date must be between today and 60 days ahead",
    });
    expect(startDateErr.code).toBe("VALIDATION_ERROR");
    expect(startDateErr.message).toBe(
      "Subscription start date must be between today and 60 days ahead."
    );

    const minOrderErr = mapPostgresError({
      code: "23514",
      message: "Order subtotal is below minimum order (15000 paise)",
    });
    expect(minOrderErr.code).toBe("VALIDATION_ERROR");
    expect(minOrderErr.message).toBe("Order subtotal is below the minimum order amount.");

    const utrFormatErr = mapPostgresError({
      code: "23514",
      message: "UTR must be a 12-digit numeric reference",
    });
    expect(utrFormatErr.code).toBe("VALIDATION_ERROR");

    const promoFirstOrderErr = mapPostgresError({
      code: "23514",
      message: "This promo is valid strictly on your first order",
    });
    expect(promoFirstOrderErr.code).toBe("VALIDATION_ERROR");
    expect(promoFirstOrderErr.message).toBe("This promo code is valid strictly on first orders.");

    const promoAddrErr = mapPostgresError({
      code: "23514",
      message: "First-order promo already redeemed at this delivery address",
    });
    expect(promoAddrErr.code).toBe("VALIDATION_ERROR");
    expect(promoAddrErr.message).toContain("already been redeemed at this delivery address");

    const promoLimitErr = mapPostgresError({
      code: "23514",
      message: "Promo redemption limit reached",
    });
    expect(promoLimitErr.code).toBe("CONFLICT");
  });

  it("passes through existing AppError and masks unknown/primitive errors", () => {
    const original = new AppError("CONFLICT", "Already exists");
    expect(mapPostgresError(original)).toBe(original);

    const unknownMapped = mapPostgresError("SELECT * FROM profiles WHERE id=1", "Safe fallback");
    expect(unknownMapped.code).toBe("INTERNAL_ERROR");
    expect(unknownMapped.message).toBe("Safe fallback");
    expect(unknownMapped.message).not.toContain("SELECT *");
  });
});
