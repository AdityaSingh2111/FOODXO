// src/server/actions/broadcasts.actions.ts
// AAL2-enforced Admin Next.js Server Actions for broadcast audience estimation and dispatch.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import {
  previewAdminBroadcastAudience,
  sendManualAdminBroadcast,
} from "@/server/domains/notifications/broadcasts.service";

import type { NotificationCategory } from "@/lib/domain/notifications.types";
import type { AppResult } from "@/lib/errors/app-error";

/** Estimates opted-in active recipient count for a selected admin broadcast segment. */
export async function previewBroadcastAudienceAction(
  input: unknown
): Promise<AppResult<{ readonly targetCount: number; readonly category: NotificationCategory }>> {
  return runServerAction(() => previewAdminBroadcastAudience(input));
}

/** Dispatches a verified manual admin broadcast campaign and revalidates `/admin/broadcasts`. */
export async function sendAdminBroadcastAction(input: unknown): Promise<
  AppResult<{
    readonly campaignId: string;
    readonly targetCount: number;
    readonly sentCount: number;
  }>
> {
  return runServerAction(async () => {
    const result = await sendManualAdminBroadcast(input);
    revalidatePath(routes.admin.broadcasts);
    return result;
  });
}
