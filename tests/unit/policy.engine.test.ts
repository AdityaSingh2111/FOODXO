// tests/unit/policy.engine.test.ts
// Unit tests for customer cancellation policy and cumulative manual refund capacity checks.

import { describe, expect, it } from "vitest";

import { evaluateCustomerCancellation, evaluateRefundCapacity } from "@/lib/domain/policy.engine";

describe("evaluateCustomerCancellation", () => {
  const deliveryWindowStart = new Date("2026-11-28T07:00:00Z"); // 12:30 IST

  it("allows cancellation when placed, enabled, and >= cutoff minutes before delivery", () => {
    const decision = evaluateCustomerCancellation({
      orderStatus: "placed",
      cancelBeforeAccept: true,
      cancelCutoffMinutes: 90,
      now: new Date("2026-11-28T05:30:00Z"), // exactly 90 mins remaining
      deliveryWindowStart,
    });

    expect(decision.ok).toBe(true);
    if (decision.ok) {
      expect(decision.data.minutesRemaining).toBe(90);
    }
  });

  it("blocks cancellation when accepted, disabled, or inside cutoff window", () => {
    const afterAccept = evaluateCustomerCancellation({
      orderStatus: "accepted",
      cancelBeforeAccept: true,
      cancelCutoffMinutes: 90,
      now: new Date("2026-11-28T05:00:00Z"),
      deliveryWindowStart,
    });
    expect(afterAccept.ok).toBe(false);
    if (!afterAccept.ok) {
      expect(afterAccept.error.code).toBe("INVALID_STATE_TRANSITION");
    }

    const disabled = evaluateCustomerCancellation({
      orderStatus: "placed",
      cancelBeforeAccept: false,
      cancelCutoffMinutes: 90,
      now: new Date("2026-11-28T05:00:00Z"),
      deliveryWindowStart,
    });
    expect(disabled.ok).toBe(false);
    if (!disabled.ok) {
      expect(disabled.error.code).toBe("FORBIDDEN");
    }

    const pastCutoff = evaluateCustomerCancellation({
      orderStatus: "placed",
      cancelBeforeAccept: true,
      cancelCutoffMinutes: 90,
      now: new Date("2026-11-28T05:31:00Z"), // 89 mins remaining
      deliveryWindowStart,
    });
    expect(pastCutoff.ok).toBe(false);
    if (!pastCutoff.ok) {
      expect(pastCutoff.error.code).toBe("CUTOFF_PASSED");
    }
  });
});

describe("evaluateRefundCapacity", () => {
  it("allows partial refunds summing up to capturedPaise and releases rejected capacity", () => {
    const withinCapacity = evaluateRefundCapacity(
      30000,
      [
        { status: "processed", amountPaise: 10000 },
        { status: "approved", amountPaise: 5000 },
        { status: "requested", amountPaise: 5000 },
        { status: "rejected", amountPaise: 15000 }, // excluded from consumed capacity
      ],
      10000
    );

    expect(withinCapacity.ok).toBe(true);
    if (withinCapacity.ok) {
      expect(withinCapacity.data.reservedPaise).toBe(20000);
      expect(withinCapacity.data.remainingPaise).toBe(10000);
      expect(withinCapacity.data.remainingAfterPaise).toBe(0);
    }
  });

  it("blocks cumulative refunds exceeding captured payment amount or invalid zero requests", () => {
    const exceeded = evaluateRefundCapacity(
      30000,
      [{ status: "approved", amountPaise: 20000 }],
      10001
    );
    expect(exceeded.ok).toBe(false);
    if (!exceeded.ok) {
      expect(exceeded.error.code).toBe("REFUND_EXCEEDS_CAPTURED");
    }

    const zeroRequest = evaluateRefundCapacity(30000, [], 0);
    expect(zeroRequest.ok).toBe(false);
    if (!zeroRequest.ok) {
      expect(zeroRequest.error.code).toBe("VALIDATION_ERROR");
    }
  });
});
