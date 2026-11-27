// src/lib/validation/config.schema.ts
// Typed Zod registry validating runtime_configs updates against bounds aligned with defaults.ts.
import { z } from "zod";

import { runtimeFallbackDefaults } from "@/config/defaults";
import { MEAL_CATEGORIES } from "@/lib/validation/catalog.schema";
import { istTimeSchema, paiseSchema, positivePaiseSchema } from "@/lib/validation/common.schema";

import type { RuntimeFallbackDefaults } from "@/config/defaults";

export type RuntimeConfigKey = keyof RuntimeFallbackDefaults;

export const RUNTIME_CONFIG_KEYS = [
  "commissionBps",
  "minOrderPaise",
  "deliveryFeePaise",
  "freeDeliveryThresholdPaise",
  "lunchCutoffIst",
  "chefAcceptTimeoutMinutes",
  "chefEscalationMinutes",
  "paymentUpiExpiryMinutes",
  "customerCancelBeforeAccept",
  "customerCancelCutoffMinutes",
  "enabledMealCategories",
  "foodTaxBps",
  "deliveryTaxBps",
] as const satisfies readonly RuntimeConfigKey[];

/**
 * Authoritative value-validation registry keyed by every `RuntimeFallbackDefaults` entry.
 */
export const runtimeConfigValueSchemas = {
  commissionBps: z.number().int().min(0).max(4000),
  minOrderPaise: positivePaiseSchema,
  deliveryFeePaise: paiseSchema,
  freeDeliveryThresholdPaise: paiseSchema,
  lunchCutoffIst: istTimeSchema,
  chefAcceptTimeoutMinutes: z.number().int().min(5).max(30),
  chefEscalationMinutes: z.number().int().min(2).max(15),
  paymentUpiExpiryMinutes: z.number().int().min(10).max(120),
  customerCancelBeforeAccept: z.boolean(),
  customerCancelCutoffMinutes: z.number().int().min(0).max(360),
  enabledMealCategories: z.array(z.enum(MEAL_CATEGORIES)).min(1),
  foodTaxBps: z.number().int().min(0).max(2800),
  deliveryTaxBps: z.number().int().min(0).max(2800),
} satisfies Record<RuntimeConfigKey, z.ZodType>;

// Compile-time check ensuring every key in `runtimeFallbackDefaults` has a schema entry.
const _defaultsParityCheck: Record<RuntimeConfigKey, unknown> = runtimeFallbackDefaults;
void _defaultsParityCheck;

/**
 * Admin payload for updating a centralised `runtime_configs` entry with mandatory audit reason.
 */
export const updateRuntimeConfigSchema = z
  .object({
    key: z.enum(RUNTIME_CONFIG_KEYS),
    value: z.unknown(),
    changeReason: z
      .string()
      .trim()
      .min(5, "Change reason must be at least 5 characters.")
      .max(300, "Change reason cannot exceed 300 characters."),
  })
  .superRefine((payload, ctx) => {
    const valueSchema = runtimeConfigValueSchemas[payload.key];
    const parsed = valueSchema.safeParse(payload.value);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({
          code: "custom",
          path: ["value", ...issue.path],
          message: issue.message,
        });
      }
    }
  });

export type UpdateRuntimeConfigInput = z.infer<typeof updateRuntimeConfigSchema>;
