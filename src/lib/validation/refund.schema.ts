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
