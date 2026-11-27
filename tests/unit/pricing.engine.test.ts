// tests/unit/pricing.engine.test.ts
// Unit tests for pure integer-paise order pricing engine.

import { describe, expect, it } from "vitest";

import { calculateOrderPricing } from "@/lib/domain/pricing.engine";

describe("calculateOrderPricing", () => {
  it("charges delivery fee below threshold and waives it at or above threshold", () => {
    const belowThreshold = calculateOrderPricing({
      items: [{ unitPricePaise: 18000, packagingFeePaise: 1000, quantity: 2 }], // 36000
      deliveryFeePaise: 3000,
      freeDeliveryThresholdPaise: 49900,
      commissionBps: 1500,
      foodTaxBps: 0,
      deliveryTaxBps: 0,
    });

    expect(belowThreshold.ok).toBe(true);
    if (belowThreshold.ok) {
      expect(belowThreshold.data.subtotalPaise).toBe(36000);
      expect(belowThreshold.data.packagingFeePaise).toBe(2000);
      expect(belowThreshold.data.deliveryFeePaise).toBe(3000);
      expect(belowThreshold.data.platformFeePaise).toBe(5400);
      expect(belowThreshold.data.kitchenNetPaise).toBe(30600);
      expect(belowThreshold.data.grandTotalPaise).toBe(41000);
    }

    const atThreshold = calculateOrderPricing({
      items: [{ unitPricePaise: 49900, quantity: 1 }],
      deliveryFeePaise: 3000,
      freeDeliveryThresholdPaise: 49900,
      commissionBps: 1500,
      foodTaxBps: 0,
      deliveryTaxBps: 0,
    });

    expect(atThreshold.ok).toBe(true);
    if (atThreshold.ok) {
      expect(atThreshold.data.deliveryFeePaise).toBe(0);
      expect(atThreshold.data.grandTotalPaise).toBe(49900);
    }
  });

  it("applies integer commission rounding and parameterized taxes accurately", () => {
    const result = calculateOrderPricing({
      items: [{ unitPricePaise: 10033, quantity: 1 }],
      deliveryFeePaise: 2500,
      freeDeliveryThresholdPaise: 50000,
      discountPaise: 1000,
      commissionBps: 1250, // 12.50% -> 10033 * 1250 / 10000 = 1254.125 -> 1254
      foodTaxBps: 500, // 5% of (10033 - 1000) = 9033 * 500 / 10000 = 451.65 -> 452
      deliveryTaxBps: 1800, // 18% of 2500 = 450
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.platformFeePaise).toBe(1254);
      expect(result.data.kitchenNetPaise).toBe(10033 - 1254);
      expect(result.data.foodTaxPaise).toBe(452);
      expect(result.data.deliveryTaxPaise).toBe(450);
      expect(result.data.grandTotalPaise).toBe(10033 + 2500 - 1000 + 452 + 450);
    }
  });

  it("rejects empty items, zero/negative prices or quantities, and invalid bps", () => {
    expect(
      calculateOrderPricing({
        items: [],
        deliveryFeePaise: 3000,
        freeDeliveryThresholdPaise: 49900,
        commissionBps: 1500,
        foodTaxBps: 0,
        deliveryTaxBps: 0,
      }).ok
    ).toBe(false);

    expect(
      calculateOrderPricing({
        items: [{ unitPricePaise: 0, quantity: 1 }],
        deliveryFeePaise: 3000,
        freeDeliveryThresholdPaise: 49900,
        commissionBps: 1500,
        foodTaxBps: 0,
        deliveryTaxBps: 0,
      }).ok
    ).toBe(false);

    expect(
      calculateOrderPricing({
        items: [{ unitPricePaise: 10000, quantity: 0 }],
        deliveryFeePaise: 3000,
        freeDeliveryThresholdPaise: 49900,
        commissionBps: 1500,
        foodTaxBps: 0,
        deliveryTaxBps: 0,
      }).ok
    ).toBe(false);

    expect(
      calculateOrderPricing({
        items: [{ unitPricePaise: 10000, quantity: 1 }],
        deliveryFeePaise: -100,
        freeDeliveryThresholdPaise: 49900,
        commissionBps: 1500,
        foodTaxBps: 0,
        deliveryTaxBps: 0,
      }).ok
    ).toBe(false);

    expect(
      calculateOrderPricing({
        items: [{ unitPricePaise: 10000, quantity: 1 }],
        deliveryFeePaise: 3000,
        freeDeliveryThresholdPaise: 49900,
        commissionBps: 10001,
        foodTaxBps: 0,
        deliveryTaxBps: 0,
      }).ok
    ).toBe(false);
  });
});
