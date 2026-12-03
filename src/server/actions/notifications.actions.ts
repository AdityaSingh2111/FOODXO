// src/server/actions/notifications.actions.ts
// Authenticated Next.js Server Actions for marking notifications read individually or in bulk.
"use server";

import { revalidatePath } from "next/cache";

import { routes } from "@/config/routes";
import { runServerAction } from "@/server/actions/action-result";
import {
  markAllAuthorizedNotificationsRead,
  markAuthorizedNotificationRead,
} from "@/server/domains/notifications/notification-bus.service";

import type { NotificationItemView } from "@/lib/domain/notifications.types";
import type { AppResult } from "@/lib/errors/app-error";

/** Marks a single notification owned by the active caller as read and revalidates `/notifications`. */
export async function markNotificationReadAction(
  notificationId: string
): Promise<AppResult<NotificationItemView>> {
  return runServerAction(async () => {
    const updated = await markAuthorizedNotificationRead(notificationId);
    revalidatePath(routes.customer.notifications);
    return updated;
  });
}

/** Marks all unread notifications belonging to the authenticated caller as read. */
export async function markAllNotificationsReadAction(): Promise<
  AppResult<{ readonly updatedCount: number }>
> {
  return runServerAction(async () => {
    const updatedCount = await markAllAuthorizedNotificationsRead();
    revalidatePath(routes.customer.notifications);
    return { updatedCount };
  });
}
