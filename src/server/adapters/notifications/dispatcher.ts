// src/server/adapters/notifications/dispatcher.ts
// Claims due notification_outbox rows with SKIP LOCKED and dispatches them in bounded concurrent chunks.
import "server-only";

import {
  claimOutboxNotifications,
  markOutboxNotificationFailed,
  markOutboxNotificationRetry,
  markOutboxNotificationSent,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";

import { notifyDeadLetterOutboxFailure } from "./dead-letter-alert";
import { deliverSingleNotification } from "./outbox-delivery";

import type { UserEmailLookupCache } from "./outbox-delivery";
import type { NotificationDeliveryResult } from "./resend.adapter";
import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface DispatchOutboxSummary {
  readonly processed: number;
  readonly sent: number;
  readonly retried: number;
  readonly failed: number;
}

export interface DispatchOutboxOptions {
  readonly client?: TypedSupabaseClient | undefined;
}

const MAX_OUTBOX_ATTEMPTS = 5;
const DISPATCH_CHUNK_SIZE = 5;

/** Computes exponential backoff (`2^attempts * 60` seconds) for transient delivery retries. */
export function computeOutboxRetryAt(attempts: number, nowMs = Date.now()): Date {
  const safeAttempts = Math.max(1, attempts);
  const backoffSeconds = Math.pow(2, safeAttempts) * 60;
  return new Date(nowMs + backoffSeconds * 1000);
}

async function processOutboxRow(
  db: TypedSupabaseClient,
  row: Tables<"notification_outbox">,
  emailCache: UserEmailLookupCache
): Promise<"sent" | "retried" | "failed"> {
  let result: NotificationDeliveryResult;
  try {
    result = await deliverSingleNotification(db, row, emailCache);
  } catch (error: unknown) {
    result = {
      delivered: false,
      permanent: false,
      error: error instanceof Error ? error.message.slice(0, 200) : "Unexpected dispatch error.",
    };
  }

  if (result.delivered) {
    await markOutboxNotificationSent(db, row.id, result.providerId);
    return "sent";
  }

  const errorMessage = result.error ?? "Notification delivery failed.";
  if (result.permanent === true || row.attempts >= MAX_OUTBOX_ATTEMPTS) {
    await markOutboxNotificationFailed(db, row.id, errorMessage);
    await notifyDeadLetterOutboxFailure(db, row, errorMessage).catch(() => undefined);
    return "failed";
  }

  const nextAttemptAtIso = computeOutboxRetryAt(row.attempts).toISOString();
  await markOutboxNotificationRetry(db, row.id, nextAttemptAtIso, errorMessage);
  return "retried";
}

/** Claims due `notification_outbox` entries via `SKIP LOCKED` and dispatches in chunks of 5. */
export async function dispatchPendingNotifications(
  batchLimit = 25,
  options?: DispatchOutboxOptions
): Promise<DispatchOutboxSummary> {
  const db = options?.client ?? createServiceRoleClient();
  const claimedRows = await claimOutboxNotifications(db, batchLimit);
  const emailCache: UserEmailLookupCache = new Map();

  let sent = 0;
  let retried = 0;
  let failed = 0;

  for (let i = 0; i < claimedRows.length; i += DISPATCH_CHUNK_SIZE) {
    const chunk = claimedRows.slice(i, i + DISPATCH_CHUNK_SIZE);
    const outcomes = await Promise.allSettled(
      chunk.map((row) => processOutboxRow(db, row, emailCache))
    );

    for (const outcome of outcomes) {
      if (outcome.status === "fulfilled") {
        if (outcome.value === "sent") sent += 1;
        else if (outcome.value === "retried") retried += 1;
        else failed += 1;
      } else {
        retried += 1;
      }
    }
  }

  return {
    processed: claimedRows.length,
    sent,
    retried,
    failed,
  };
}
