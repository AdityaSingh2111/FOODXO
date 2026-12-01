// src/lib/validation/payment.schema.ts
// Zod schemas for Stage-1 Manual UPI UTR submission and admin verification decisions.
// UTR submission records a pending reference only; it never confirms payment.
import { z } from "zod";

import { idempotencyKeySchema, uuidSchema } from "@/lib/validation/common.schema";

const STRICT_12_DIGIT_UTR_REGEX = /^\d{12}$/;

/**
 * Customer Stage-1 manual UPI 12-digit UTR submission payload.
 */
export const submitManualUpiUtrSchema = z.object({
  orderId: uuidSchema,
  paymentId: uuidSchema,
  utr: z
    .string()
    .trim()
    .regex(STRICT_12_DIGIT_UTR_REGEX, "UTR must be an exact 12-digit numeric reference."),
  idempotencyKey: idempotencyKeySchema.optional(),
});

export type SubmitManualUpiUtrInput = z.infer<typeof submitManualUpiUtrSchema>;

/**
 * Authorised admin (`aal2`) verification or rejection decision on a submitted manual UPI payment.
 */
export const adminVerifyManualUpiSchema = z.object({
  paymentId: uuidSchema,
  decision: z.enum(["verified", "rejected"]),
  verificationNote: z
    .string()
    .trim()
    .min(3, "Verification note must be at least 3 characters.")
    .max(500, "Verification note cannot exceed 500 characters."),
});

export type AdminVerifyManualUpiInput = z.infer<typeof adminVerifyManualUpiSchema>;
