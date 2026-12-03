// src/server/domains/notifications/broadcasts.validation.ts
// Zod schemas and category resolution rules for AAL2 manual admin broadcasts.
import "server-only";

import { z } from "zod";

import { BROADCAST_SEGMENTS } from "@/lib/domain/notifications.types";
import { AppError } from "@/lib/errors/app-error";
import { uuidSchema } from "@/lib/validation";

import type {
  BroadcastAudienceSegment,
  NotificationCategory,
} from "@/lib/domain/notifications.types";

export const broadcastPreviewSchema = z.object({
  audienceSegment: z.enum(BROADCAST_SEGMENTS),
  audienceLocalityId: uuidSchema.optional().nullable(),
  singleUserTarget: z.string().trim().max(160).optional().nullable(),
  operationalNotice: z.boolean().optional(),
});

export const sendBroadcastSchema = broadcastPreviewSchema.extend({
  title: z.string().trim().min(2, "Title must be at least 2 characters.").max(160),
  body: z.string().trim().min(5, "Message must be at least 5 characters.").max(600),
  actionUrl: z.string().trim().max(250).optional().nullable(),
  confirmMassSend: z.boolean().optional(),
});

/** Validates segment-conditional locality/single-user parameters. */
export function validateBroadcastTarget<T extends z.infer<typeof broadcastPreviewSchema>>(
  parsed: T
): T {
  if (parsed.audienceSegment === "locality_customers" && !parsed.audienceLocalityId) {
    throw new AppError("VALIDATION_ERROR", "Select a service locality for locality broadcasts.");
  }
  if (parsed.audienceSegment === "single_user" && !parsed.singleUserTarget?.trim()) {
    throw new AppError("VALIDATION_ERROR", "Enter a user UUID or email address for direct alerts.");
  }
  return parsed;
}

/** Resolves strict category (`marketing` vs operational `partner`/`subscription`/`system`). */
export function resolveBroadcastCategory(
  segment: BroadcastAudienceSegment,
  operationalNotice?: boolean
): NotificationCategory {
  if (segment === "all_chefs") return "partner";
  if (segment === "single_user") return operationalNotice === false ? "marketing" : "system";
  if (segment === "active_subscribers" && operationalNotice) return "subscription";
  return "marketing";
}
