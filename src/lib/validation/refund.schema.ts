// src/lib/validation/refund.schema.ts
// Zod schemas for the manual four-state admin refund workflow (zero automation).
import { z } from "zod";

import { positivePaiseSchema, uuidSchema } from "@/lib/validation/common.schema";

export const MANUAL_REFUND_REASON_CODES = [
  "customer_cancelled",
  "chef_rejected",
  "item_unavailable",
  "quality_issue",
  "duplicate_payment",
  "delivery_failed",
  "other",
] as const;

export type ManualRefundReasonCode = (typeof MANUAL_REFUND_REASON_CODES)[number];

/**
 * Creates a manual refund request referencing the original order and verified payment.
 */
export const createManualRefundRequestSchema = z.object({
  orderId: uuidSchema,
  paymentId: uuidSchema,
  amountPaise: positivePaiseSchema,
  reasonCode: z.enum(MANUAL_REFUND_REASON_CODES),
  reasonNote: z
    .string()
    .trim()
    .min(5, "Reason note must be at least 5 characters.")
    .max(500, "Reason note cannot exceed 500 characters."),
  idempotencyKey: z
    .string()
    .trim()
    .min(8, "Idempotency key must be at least 8 characters.")
    .max(128, "Idempotency key cannot exceed 128 characters."),
});

export type CreateManualRefundRequestInput = z.infer<typeof createManualRefundRequestSchema>;

/**
 * Admin payload recording manual execution of an approved refund (`approved -> processed`).
 */
export const adminProcessManualRefundSchema = z.object({
  refundId: uuidSchema,
  externalRefundReference: z
    .string()
    .trim()
    .min(1, "External refund reference is required.")
    .max(120, "External refund reference cannot exceed 120 characters."),
  adminNotes: z
    .string()
    .trim()
    .min(3, "Admin notes must be at least 3 characters.")
    .max(500, "Admin notes cannot exceed 500 characters."),
});

export type AdminProcessManualRefundInput = z.infer<typeof adminProcessManualRefundSchema>;

/**
 * Admin payload rejecting a requested refund (`requested -> rejected`).
 */
export const adminRejectManualRefundSchema = z.object({
  refundId: uuidSchema,
  adminNotes: z
    .string()
    .trim()
    .min(5, "Rejection notes must be at least 5 characters.")
    .max(500, "Rejection notes cannot exceed 500 characters."),
});

export type AdminRejectManualRefundInput = z.infer<typeof adminRejectManualRefundSchema>;

export const SUBSCRIPTION_CANCEL_MODES = [
  "pre_start",
  "mid_plan_customer",
  "kitchen_failure",
] as const;

export const REFUND_DESTINATIONS = ["original_source", "wallet_credits"] as const;

/** Validated AAL2 admin payload cancelling a tiffin subscription with pro-rata UPI or wallet refund. */
export const cancelSubscriptionAdminSchema = z.object({
  subscriptionId: uuidSchema,
  mode: z.enum(SUBSCRIPTION_CANCEL_MODES),
  singleMealRatePaise: z.number().int().min(0).max(500_000).optional(),
  destination: z.enum(REFUND_DESTINATIONS).optional(),
  note: z
    .string()
    .trim()
    .min(3, "Admin note must be at least 3 characters.")
    .max(300, "Admin note cannot exceed 300 characters."),
});

export type CancelSubscriptionAdminInput = z.infer<typeof cancelSubscriptionAdminSchema>;

const DATE_ISO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** Admin AAL2 payload executing a Razorpay, Manual UPI, or Instant Wallet refund across orders/subscriptions. */
export const adminExecuteRefundSchema = z.object({
  refundId: uuidSchema.optional(),
  targetType: z.enum(["order", "subscription"]),
  targetId: uuidSchema,
  amountPaise: positivePaiseSchema.optional(),
  destination: z.enum(REFUND_DESTINATIONS).optional(),
  reasonCode: z.enum(MANUAL_REFUND_REASON_CODES).optional(),
  reasonNote: z.string().trim().min(5).max(500).optional(),
  externalRefundReference: z.string().trim().min(1).max(120).optional(),
  adminNotes: z.string().trim().min(3).max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export type AdminExecuteRefundInput = z.infer<typeof adminExecuteRefundSchema>;

/** Admin AAL2 payload creating an approved kitchen settlement payout batch over a period. */
export const createKitchenPayoutBatchSchema = z
  .object({
    kitchenId: uuidSchema,
    periodStart: z.string().trim().regex(DATE_ISO_REGEX, "Period start must be YYYY-MM-DD."),
    periodEnd: z.string().trim().regex(DATE_ISO_REGEX, "Period end must be YYYY-MM-DD."),
    notes: z.string().trim().max(300).optional(),
  })
  .refine((val) => val.periodStart <= val.periodEnd, {
    message: "Period start date cannot exceed period end date.",
    path: ["periodEnd"],
  });

export type CreateKitchenPayoutBatchInput = z.infer<typeof createKitchenPayoutBatchSchema>;

/** Admin AAL2 payload marking a settlement payout batch paid with a NEFT/IMPS/UPI UTR reference. */
export const markKitchenPayoutPaidSchema = z.object({
  payoutId: uuidSchema,
  bankReference: z
    .string()
    .trim()
    .min(4, "Bank UTR / NEFT reference must be at least 4 characters.")
    .max(64, "Bank UTR reference cannot exceed 64 characters."),
  notes: z.string().trim().max(300).optional(),
});

export type MarkKitchenPayoutPaidInput = z.infer<typeof markKitchenPayoutPaidSchema>;
