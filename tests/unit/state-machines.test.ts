// tests/unit/state-machines.test.ts
// Unit tests verifying actor-scoped transitions and terminal locks across Orders,
// Stage-1 Manual UPI Payments, and Manual 4-State Refunds.

import { describe, expect, it } from "vitest";

import {
  MANUAL_REFUND_STATUSES,
  MANUAL_UPI_PAYMENT_STATUSES,
  ORDER_STATUSES,
  STATE_MACHINE_ACTORS,
  canTransitionManualRefund,
  canTransitionManualUpiPayment,
  canTransitionOrder,
} from "@/lib/domain/state-machines";

describe("Order state machine", () => {
  it("permits valid lifecycle transitions only for authorised actors", () => {
    expect(canTransitionOrder("awaiting_payment", "placed", "system")).toBe(true);
    expect(canTransitionOrder("awaiting_payment", "placed", "customer")).toBe(false);
    expect(canTransitionOrder("placed", "accepted", "chef")).toBe(true);
    expect(canTransitionOrder("placed", "accepted", "customer")).toBe(false);
    expect(canTransitionOrder("accepted", "preparing", "chef")).toBe(true);
    expect(canTransitionOrder("preparing", "ready_for_pickup", "chef")).toBe(true);
    expect(canTransitionOrder("ready_for_pickup", "out_for_delivery", "delivery_operator")).toBe(
      true
    );
    expect(canTransitionOrder("out_for_delivery", "delivered", "delivery_operator")).toBe(true);
    expect(canTransitionOrder("delivered", "completed", "customer")).toBe(true);
  });

  it("blocks all outgoing transitions from terminal order states", () => {
    for (const terminal of ["completed", "rejected", "cancelled", "expired"] as const) {
      for (const next of ORDER_STATUSES) {
        for (const actor of STATE_MACHINE_ACTORS) {
          expect(canTransitionOrder(terminal, next, actor)).toBe(false);
        }
      }
    }
  });
});

describe("Stage-1 Manual UPI payment state machine", () => {
  it("prevents customer UTR submission from directly verifying payment", () => {
    expect(canTransitionManualUpiPayment("initiated", "submitted", "customer")).toBe(true);
    expect(canTransitionManualUpiPayment("initiated", "verified", "customer")).toBe(false);
    expect(canTransitionManualUpiPayment("submitted", "verified", "customer")).toBe(false);
    expect(canTransitionManualUpiPayment("submitted", "verified", "admin")).toBe(false);
    expect(canTransitionManualUpiPayment("submitted", "under_review", "admin")).toBe(true);
    expect(canTransitionManualUpiPayment("under_review", "verified", "admin")).toBe(true);
    expect(canTransitionManualUpiPayment("under_review", "rejected", "admin")).toBe(true);
  });

  it("blocks transitions out of terminal payment states", () => {
    for (const terminal of ["verified", "rejected", "expired"] as const) {
      for (const next of MANUAL_UPI_PAYMENT_STATUSES) {
        for (const actor of STATE_MACHINE_ACTORS) {
          expect(canTransitionManualUpiPayment(terminal, next, actor)).toBe(false);
        }
      }
    }
  });
});

describe("Manual 4-state refund state machine", () => {
  it("restricts all refund transitions strictly to admin and blocks terminal exits", () => {
    expect(canTransitionManualRefund("requested", "approved", "admin")).toBe(true);
    expect(canTransitionManualRefund("requested", "rejected", "admin")).toBe(true);
    expect(canTransitionManualRefund("requested", "processed", "admin")).toBe(false);
    expect(canTransitionManualRefund("approved", "processed", "admin")).toBe(true);
    expect(canTransitionManualRefund("requested", "approved", "system")).toBe(false);
    expect(canTransitionManualRefund("approved", "processed", "system")).toBe(false);

    for (const terminal of ["processed", "rejected"] as const) {
      for (const next of MANUAL_REFUND_STATUSES) {
        for (const actor of STATE_MACHINE_ACTORS) {
          expect(canTransitionManualRefund(terminal, next, actor)).toBe(false);
        }
      }
    }
  });
});
