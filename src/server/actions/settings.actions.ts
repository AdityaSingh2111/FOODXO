// src/server/actions/settings.actions.ts
// Authenticated Next.js Server Actions for notification preferences, test push, and DPDP deletion requests.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import {
  cancelCallerAccountDeletion,
  requestCallerAccountDeletion,
} from "@/server/domains/identity/dpdp.service";
import {
  sendCallerTestPush,
  updateCallerNotificationPreferences,
} from "@/server/domains/identity/settings.service";

import type { NotificationPreferenceView } from "@/lib/domain/notifications.types";
import type { AppResult } from "@/lib/errors/app-error";

/** Updates the caller's notification channel & category opt-in preferences. */
export async function updateNotificationPreferencesAction(
  input: unknown
): Promise<AppResult<NotificationPreferenceView>> {
  return runServerAction(async () => {
    const updated = await updateCallerNotificationPreferences(input);
    revalidatePath(routes.customer.settings);
    return updated;
  });
}

/** Sends a rate-limited test Web Push notification to the caller's active devices. */
export async function sendTestPushNotificationAction(): Promise<
  AppResult<{ readonly sentCount: number }>
> {
  return runServerAction(() => sendCallerTestPush());
}

/** Records a DPDP self-serve account deletion request when no active orders/tiffins remain. */
export async function requestAccountDeletionAction(
  input: unknown
): Promise<AppResult<{ readonly deletionRequestedAt: string }>> {
  return runServerAction(async () => {
    const res = await requestCallerAccountDeletion(input);
    revalidatePath(routes.customer.settings);
    return res;
  });
}

/** Withdraws a pending self-serve DPDP account deletion request cleanly. */
export async function cancelAccountDeletionAction(): Promise<AppResult<{ readonly ok: true }>> {
  return runServerAction(async () => {
    await cancelCallerAccountDeletion();
    revalidatePath(routes.customer.settings);
    return { ok: true as const };
  });
}
