// tests/unit/prorata-refund.test.ts
// Unit tests verifying all 3 pro-rata subscription cancellation refund formulas and floor/cap guards.

import { describe, expect, it } from "vitest";

import { calculateProRataSubscriptionRefund } from "@/lib/subscriptions/prorata-refund";

describe("calculateProRataSubscriptionRefund", () => {
  it("applies max(₹25, 2%) processing fee for pre_start cancellations", () => {
    const lowPlan = calculateProRataSubscriptionRefund({
      mode: "pre_start",
      totalPaidPaise: 42000,
      totalCredits: 3,
      consumedMeals: 0,
      remainingMeals: 3,
    });
    expect(lowPlan.deductionPaise).toBe(2500);
    expect(lowPlan.refundablePaise).toBe(39500);

    const highPlan = calculateProRataSubscriptionRefund({
      mode: "pre_start",
      totalPaidPaise: 336000,
      totalCredits: 28,
      consumedMeals: 0,
      remainingMeals: 28,
    });
    expect(highPlan.deductionPaise).toBe(6720);
    expect(highPlan.refundablePaise).toBe(329280);
  });

  it("caps deduction at totalPaidPaise so pre_start refund never goes negative", () => {
    const microPlan = calculateProRataSubscriptionRefund({
      mode: "pre_start",
      totalPaidPaise: 1000,
      totalCredits: 1,
      consumedMeals: 0,
      remainingMeals: 1,
    });
    expect(microPlan.deductionPaise).toBe(1000);
    expect(microPlan.refundablePaise).toBe(0);
  });

  it("re-prices consumed meals at singleMealRatePaise under mid_plan_customer with zero-floor guard", () => {
    const mid = calculateProRataSubscriptionRefund({
      mode: "mid_plan_customer",
      totalPaidPaise: 91000,
      totalCredits: 7,
      consumedMeals: 2,
      remainingMeals: 5,
      singleMealRatePaise: 15000,
    });
    expect(mid.deductionPaise).toBe(30000);
    expect(mid.refundablePaise).toBe(61000);

    const capped = calculateProRataSubscriptionRefund({
      mode: "mid_plan_customer",
      totalPaidPaise: 42000,
      totalCredits: 3,
      consumedMeals: 3,
      remainingMeals: 0,
      singleMealRatePaise: 20000,
    });
    expect(capped.deductionPaise).toBe(42000);
    expect(capped.refundablePaise).toBe(0);
  });

  it("computes penalty-free rounded pro-rata refund on remaining credits under kitchen_failure", () => {
    const rounded = calculateProRataSubscriptionRefund({
      mode: "kitchen_failure",
      totalPaidPaise: 100000,
      totalCredits: 7,
      consumedMeals: 2,
      remainingMeals: 5,
    });
    expect(rounded.refundablePaise).toBe(71429);
    expect(rounded.deductionPaise).toBe(28571);
  });
});
