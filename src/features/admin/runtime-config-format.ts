// src/features/admin/runtime-config-format.ts
// Human-readable titles and unit formatters (₹, %, mins, IST, Enabled/Disabled) for runtime_configs.
import { formatInrFromPaise } from "@/lib/utils/money";

import type { RuntimeConfigKey } from "@/lib/validation";

const RUNTIME_CONFIG_TITLES: Readonly<Record<RuntimeConfigKey, string>> = {
  commissionBps: "Platform Commission Rate",
  minOrderPaise: "Minimum Order Value",
  deliveryFeePaise: "Flat Delivery Fee",
  freeDeliveryThresholdPaise: "Free Delivery Threshold",
  lunchCutoffIst: "Default Meal Cut-off (IST)",
  chefAcceptTimeoutMinutes: "Chef Accept Timeout",
  chefEscalationMinutes: "Chef Escalation Alert",
  paymentUpiExpiryMinutes: "UPI Payment Window",
  customerCancelBeforeAccept: "Cancel Before Chef Accepts",
  customerCancelCutoffMinutes: "Customer Cancel Cut-off",
  enabledMealCategories: "Active Meal Slots",
  foodTaxBps: "Food GST Rate",
  deliveryTaxBps: "Delivery GST Rate",
};

function formatBpsPercent(bps: number): string {
  const pct = bps / 100;
  return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(2).replace(/0+$/, "")}%`;
}

/** Converts snake/camelCase config keys into clear operational labels. */
export function formatRuntimeConfigTitle(key: string): string {
  if (key in RUNTIME_CONFIG_TITLES) {
    return RUNTIME_CONFIG_TITLES[key as RuntimeConfigKey]; // Key checked in static dictionary above.
  }
  return key
    .replaceAll("_", " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/^./, (ch) => ch.toUpperCase());
}

/** Formats raw runtime config JSON values into human-readable operational units (`₹40`, `15%`, `90 mins`, `Enabled`). */
export function formatRuntimeConfigValue(key: string, value: unknown): string {
  if (typeof value === "boolean") {
    return value ? "Enabled" : "Disabled";
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    if (key.endsWith("Paise")) return formatInrFromPaise(value);
    if (key.endsWith("Bps")) return formatBpsPercent(value);
    if (key.endsWith("Minutes")) return `${value} mins`;
    return String(value);
  }
  if (typeof value === "string") {
    if (key.endsWith("Ist")) return `${value} IST`;
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .map((entry) =>
        typeof entry === "string" ? entry.replace(/^./, (ch) => ch.toUpperCase()) : String(entry)
      )
      .join(", ");
  }
  if (value === null || value === undefined) return "Not configured";
  return typeof value === "object" ? Object.keys(value).join(", ") || "Configured" : String(value);
}
