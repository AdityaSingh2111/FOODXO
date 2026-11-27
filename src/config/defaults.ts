// src/config/defaults.ts
// Safe compile-time fallback defaults for centrally managed runtime_configs values.
// Never hardcodes a pilot locality; tax basis points remain 0 pending CA sign-off.

export type MealCategory = "breakfast" | "lunch" | "snacks" | "dinner";

/**
 * Authoritative compile-time fallback thresholds used only when runtime_configs is unavailable.
 */
export const runtimeFallbackDefaults = {
  // Commission rate in basis points (1500 = 15.00%; actual rate PENDING BUSINESS APPROVAL).
  commissionBps: 1500,
  // Order minimums and delivery charges in integer paise.
  minOrderPaise: 15000,
  deliveryFeePaise: 3000,
  freeDeliveryThresholdPaise: 49900,
  // Operational cutoffs and SLA timers in IST / minutes.
  lunchCutoffIst: "10:30",
  chefAcceptTimeoutMinutes: 15,
  chefEscalationMinutes: 10,
  paymentUpiExpiryMinutes: 30,
  customerCancelBeforeAccept: true,
  customerCancelCutoffMinutes: 90,
  enabledMealCategories: ["lunch", "dinner"] as readonly MealCategory[],
  // Tax basis points remain 0 by default until Chartered Accountant sign-off.
  foodTaxBps: 0,
  deliveryTaxBps: 0,
} as const;

export type RuntimeFallbackDefaults = typeof runtimeFallbackDefaults;
