// tests/unit/validation.test.ts
// Unit tests for shared Zod validation schemas (identity, catalog, manual UPI, refunds, config).

import { describe, expect, it } from "vitest";

import {
  adminProcessManualRefundSchema,
  adminRejectManualRefundSchema,
  adminVerifyManualUpiSchema,
  createManualRefundRequestSchema,
  indianPhoneSchema,
  indianPincodeSchema,
  menuItemInputSchema,
  normalizeIndianPhone,
  publishScheduleSchema,
  submitManualUpiUtrSchema,
  updateProfileSchema,
  updateRuntimeConfigSchema,
} from "@/lib/validation";

const VALID_UUID_1 = "550e8400-e29b-41d4-a716-446655440000";
const VALID_UUID_2 = "550e8400-e29b-41d4-a716-446655440001";

describe("Common Indian phone & pincode schemas", () => {
  it("validates strict +91 Indian mobile numbers and normalizes common inputs", () => {
    expect(indianPhoneSchema.safeParse("+919876543210").success).toBe(true);
    expect(indianPhoneSchema.safeParse(normalizeIndianPhone("98765 43210")).success).toBe(true);
    expect(indianPhoneSchema.safeParse(normalizeIndianPhone("098765-43210")).success).toBe(true);

    expect(indianPhoneSchema.safeParse("9876543210").success).toBe(false);
    expect(indianPhoneSchema.safeParse("+915876543210").success).toBe(false);
    expect(indianPhoneSchema.safeParse("+91987654321").success).toBe(false);
    expect(
      updateProfileSchema.safeParse({ fullName: "Asha Devi", phone: "+919876543210" }).success
    ).toBe(true);
  });

  it("validates 6-digit Indian pincodes not starting with zero", () => {
    expect(indianPincodeSchema.safeParse("110001").success).toBe(true);
    expect(indianPincodeSchema.safeParse(" 560001 ").success).toBe(true);
    expect(indianPincodeSchema.safeParse("010001").success).toBe(false);
    expect(indianPincodeSchema.safeParse("11001").success).toBe(false);
    expect(indianPincodeSchema.safeParse("1100001").success).toBe(false);
  });
});

describe("Manual UPI payment & manual refund schemas", () => {
  it("accepts trimmed 12-digit numeric UTR and rejects 11/13 digits or alpha characters", () => {
    const valid = submitManualUpiUtrSchema.safeParse({
      orderId: VALID_UUID_1,
      paymentId: VALID_UUID_2,
      utr: " 123456789012 ",
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.utr).toBe("123456789012");
    }

    expect(
      submitManualUpiUtrSchema.safeParse({
        orderId: VALID_UUID_1,
        paymentId: VALID_UUID_2,
        utr: "12345678901",
      }).success
    ).toBe(false);

    expect(
      submitManualUpiUtrSchema.safeParse({
        orderId: VALID_UUID_1,
        paymentId: VALID_UUID_2,
        utr: "1234567890123",
      }).success
    ).toBe(false);

    expect(
      submitManualUpiUtrSchema.safeParse({
        orderId: VALID_UUID_1,
        paymentId: VALID_UUID_2,
        utr: "12345678901A",
      }).success
    ).toBe(false);

    expect(
      adminVerifyManualUpiSchema.safeParse({
        paymentId: VALID_UUID_2,
        decision: "verified",
        verificationNote: "Matched bank credit",
      }).success
    ).toBe(true);
    expect(
      adminVerifyManualUpiSchema.safeParse({
        paymentId: VALID_UUID_2,
        decision: "rejected",
        verificationNote: "No",
      }).success
    ).toBe(false);
  });

  it("validates manual refund request, process, and reject payloads", () => {
    expect(
      createManualRefundRequestSchema.safeParse({
        orderId: VALID_UUID_1,
        paymentId: VALID_UUID_2,
        amountPaise: 18000,
        reasonCode: "customer_cancelled",
        reasonNote: "Customer cancelled prior to cutoff",
        idempotencyKey: "refund-req-001",
      }).success
    ).toBe(true);

    expect(
      createManualRefundRequestSchema.safeParse({
        orderId: VALID_UUID_1,
        paymentId: VALID_UUID_2,
        amountPaise: 0,
        reasonCode: "customer_cancelled",
        reasonNote: "Customer cancelled prior to cutoff",
        idempotencyKey: "refund-req-001",
      }).success
    ).toBe(false);

    expect(
      adminProcessManualRefundSchema.safeParse({
        refundId: VALID_UUID_1,
        externalRefundReference: "UPI-REF-998877",
        adminNotes: "Transferred via bank portal",
      }).success
    ).toBe(true);

    expect(
      adminProcessManualRefundSchema.safeParse({
        refundId: VALID_UUID_1,
        externalRefundReference: "   ",
        adminNotes: "Transferred via bank portal",
      }).success
    ).toBe(false);

    expect(
      adminRejectManualRefundSchema.safeParse({
        refundId: VALID_UUID_1,
        adminNotes: "Duplicate claim",
      }).success
    ).toBe(true);
    expect(
      adminRejectManualRefundSchema.safeParse({
        refundId: VALID_UUID_1,
        adminNotes: "No",
      }).success
    ).toBe(false);
  });
});

describe("Catalog schedule & runtime config schemas", () => {
  it("validates menu items and enforces schedule cutoff/window ordering", () => {
    expect(
      menuItemInputSchema.safeParse({
        name: "Dal Tadka Thali",
        description: "Freshly tempered yellow lentils with steamed rice and rotis.",
        portionDescription: "Serves 1 adult (550g)",
        category: "lunch",
        dietaryType: "veg",
        allergenTags: ["dairy"],
        basePricePaise: 18000,
        packagingFeePaise: 1000,
      }).success
    ).toBe(true);

    expect(
      publishScheduleSchema.safeParse({
        serviceDate: "2026-11-28",
        mealSlot: "lunch",
        orderCutoffAt: "2026-11-28T10:30:00+05:30",
        deliveryWindowStart: "2026-11-28T12:00:00+05:30",
        deliveryWindowEnd: "2026-11-28T13:30:00+05:30",
        items: [{ menuItemId: VALID_UUID_1, totalPortions: 20, maxPerOrder: 4 }],
      }).success
    ).toBe(true);

    // Invalid: deliveryWindowEnd <= deliveryWindowStart
    expect(
      publishScheduleSchema.safeParse({
        serviceDate: "2026-11-28",
        mealSlot: "lunch",
        orderCutoffAt: "2026-11-28T10:30:00+05:30",
        deliveryWindowStart: "2026-11-28T13:30:00+05:30",
        deliveryWindowEnd: "2026-11-28T12:00:00+05:30",
        items: [{ menuItemId: VALID_UUID_1, totalPortions: 20, maxPerOrder: 4 }],
      }).success
    ).toBe(false);

    // Invalid: orderCutoffAt > deliveryWindowStart
    expect(
      publishScheduleSchema.safeParse({
        serviceDate: "2026-11-28",
        mealSlot: "lunch",
        orderCutoffAt: "2026-11-28T12:30:00+05:30",
        deliveryWindowStart: "2026-11-28T12:00:00+05:30",
        deliveryWindowEnd: "2026-11-28T13:30:00+05:30",
        items: [{ menuItemId: VALID_UUID_1, totalPortions: 20, maxPerOrder: 4 }],
      }).success
    ).toBe(false);

    // Invalid calendar date
    expect(
      publishScheduleSchema.safeParse({
        serviceDate: "2026-02-30",
        mealSlot: "lunch",
        orderCutoffAt: "2026-02-28T10:30:00+05:30",
        deliveryWindowStart: "2026-02-28T12:00:00+05:30",
        deliveryWindowEnd: "2026-02-28T13:30:00+05:30",
        items: [{ menuItemId: VALID_UUID_1, totalPortions: 20, maxPerOrder: 4 }],
      }).success
    ).toBe(false);
  });

  it("enforces bounds in runtime config registry", () => {
    expect(
      updateRuntimeConfigSchema.safeParse({
        key: "commissionBps",
        value: 1500,
        changeReason: "Initial pilot launch commission alignment",
      }).success
    ).toBe(true);

    expect(
      updateRuntimeConfigSchema.safeParse({
        key: "commissionBps",
        value: 4500,
        changeReason: "Exceeds 4000 bps cap",
      }).success
    ).toBe(false);

    expect(
      updateRuntimeConfigSchema.safeParse({
        key: "chefAcceptTimeoutMinutes",
        value: 3,
        changeReason: "Below 5 minute minimum",
      }).success
    ).toBe(false);

    expect(
      updateRuntimeConfigSchema.safeParse({
        key: "chefEscalationMinutes",
        value: 16,
        changeReason: "Above 15 minute cap",
      }).success
    ).toBe(false);
  });
});
