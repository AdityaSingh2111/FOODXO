// src/lib/validation/identity.schema.ts
// Zod schemas for customer/chef profile updates, delivery addresses, and deletion requests.
import { z } from "zod";

import { indianPhoneSchema, indianPincodeSchema, uuidSchema } from "@/lib/validation/common.schema";

/**
 * Profile update payload; phone capture is operational metadata only (not verification).
 */
export const updateProfileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Display name must be at least 2 characters.")
    .max(100, "Display name cannot exceed 100 characters."),
  phone: z.union([indianPhoneSchema, z.literal("")]).optional(),
});

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

/**
 * Customer delivery address creation/update payload linked to an active locality UUID.
 */
export const addressInputSchema = z.object({
  label: z
    .string()
    .trim()
    .min(1, "Address label is required.")
    .max(40, "Address label cannot exceed 40 characters."),
  recipientName: z
    .string()
    .trim()
    .min(2, "Recipient name must be at least 2 characters.")
    .max(100, "Recipient name cannot exceed 100 characters."),
  recipientPhone: indianPhoneSchema,
  line1: z
    .string()
    .trim()
    .min(5, "Address line 1 must be at least 5 characters.")
    .max(160, "Address line 1 cannot exceed 160 characters."),
  line2: z.string().trim().max(160, "Address line 2 cannot exceed 160 characters.").optional(),
  landmark: z
    .string()
    .trim()
    .min(2, "Landmark must be at least 2 characters.")
    .max(120, "Landmark cannot exceed 120 characters."),
  pincode: indianPincodeSchema,
  localityId: uuidSchema,
});

export type AddressInput = z.infer<typeof addressInputSchema>;

/**
 * Explicit user-confirmed account deletion request payload.
 */
export const accountDeletionRequestSchema = z.object({
  confirmation: z.literal("DELETE"),
  reason: z.string().trim().max(500, "Reason cannot exceed 500 characters.").optional(),
});

export type AccountDeletionRequestInput = z.infer<typeof accountDeletionRequestSchema>;
