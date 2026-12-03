// src/lib/validation/vacations.schema.ts
// Zod schemas validating Chef leave date ranges (<= 30 days) and cancellation requests.
import { z } from "zod";

import { istDateSchema, uuidSchema } from "@/lib/validation/common.schema";

function diffIsoDaysInclusive(startIso: string, endIso: string): number {
  const start = Date.parse(`${startIso}T00:00:00Z`);
  const end = Date.parse(`${endIso}T00:00:00Z`);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return -1;
  return Math.floor((end - start) / 86_400_000) + 1;
}

export const scheduleChefVacationSchema = z
  .object({
    startDate: istDateSchema,
    endDate: istDateSchema,
    reason: z.string().trim().max(240, "Leave reason cannot exceed 240 characters.").optional(),
  })
  .superRefine((val, ctx) => {
    if (val.endDate < val.startDate) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "End date must be on or after start date.",
      });
      return;
    }
    const days = diffIsoDaysInclusive(val.startDate, val.endDate);
    if (days < 1 || days > 31) {
      ctx.addIssue({
        code: "custom",
        path: ["endDate"],
        message: "Leave duration cannot exceed 30 calendar days at once.",
      });
    }
  });

export const cancelChefVacationSchema = z.object({
  vacationId: uuidSchema,
});

export type ScheduleChefVacationInput = z.infer<typeof scheduleChefVacationSchema>;
export type CancelChefVacationInput = z.infer<typeof cancelChefVacationSchema>;
