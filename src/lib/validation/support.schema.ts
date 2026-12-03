// src/lib/validation/support.schema.ts
// Shared Zod validation schemas for authenticated support ticket submission, replies, and status transitions.
import { z } from "zod";

import { SUPPORT_CATEGORIES, SUPPORT_STATUSES } from "@/lib/domain/support.types";
import { uuidSchema } from "@/lib/validation/common.schema";

export const createSupportTicketSchema = z.object({
  category: z.enum(SUPPORT_CATEGORIES, { error: "Select a valid support category." }),
  orderId: uuidSchema.optional(),
  subscriptionId: uuidSchema.optional(),
  subject: z
    .string()
    .trim()
    .min(4, "Subject must be at least 4 characters.")
    .max(160, "Subject cannot exceed 160 characters."),
  description: z
    .string()
    .trim()
    .min(10, "Please describe the issue with at least 10 characters.")
    .max(2000, "Description cannot exceed 2000 characters."),
});

export const replySupportTicketSchema = z.object({
  ticketId: uuidSchema,
  body: z
    .string()
    .trim()
    .min(1, "Reply cannot be empty.")
    .max(2000, "Reply cannot exceed 2000 characters."),
});

export const updateSupportTicketStatusSchema = z.object({
  ticketId: uuidSchema,
  status: z.enum(SUPPORT_STATUSES),
});

export type CreateSupportTicketInput = z.infer<typeof createSupportTicketSchema>;
export type ReplySupportTicketInput = z.infer<typeof replySupportTicketSchema>;
export type UpdateSupportTicketStatusInput = z.infer<typeof updateSupportTicketStatusSchema>;
