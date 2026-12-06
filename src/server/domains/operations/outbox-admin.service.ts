// src/server/domains/operations/outbox-admin.service.ts
// AAL2-enforced admin outbox replay service resetting failed/dead-letter notification jobs with audit logging.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { uuidSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import { insertAuditLog, resetFailedOutboxNotificationRepo } from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { scheduleOutboxFlush } from "@/server/domains/notifications/after-flush";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface RetryFailedOutboxResult {
  readonly notificationId: string;
  readonly status: string;
  readonly templateKey: string;
}

const retryOutboxInputSchema = z.union([
  uuidSchema.transform((notificationId) => ({ notificationId })),
  z.object({ notificationId: uuidSchema }),
]);

/**
 * Requeues a permanently `failed` or `dead_letter` notification_outbox row back to `pending`
 * under strict `aal2` Admin authorization, appends `audit_logs`, and schedules an `after()` flush.
 */
export async function retryFailedOutboxItem(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<RetryFailedOutboxResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });

  await enforceActionRateLimit(
    { key: `admin:outbox_retry:${actor.userId}`, limit: 30, windowSeconds: 300 },
    "Too many outbox replay requests. Please wait briefly before retrying."
  );

  const parsed = retryOutboxInputSchema.parse(input);
  const svc = serviceClient ?? createServiceRoleClient();
  const replayed = await resetFailedOutboxNotificationRepo(svc, parsed.notificationId);
  if (!replayed) {
    throw new AppError(
      "NOT_FOUND",
      "Failed notification item was not found or is no longer in a failed state."
    );
  }

  await insertAuditLog(svc, {
    actorId: actor.userId,
    actorRole: "admin",
    action: "admin.outbox.retried",
    entityType: "notification_outbox",
    entityId: replayed.id,
    metadata: {
      channel: replayed.channel,
      templateKey: replayed.template_key,
      resetStatus: replayed.status,
    },
  });

  scheduleOutboxFlush(svc);

  return {
    notificationId: replayed.id,
    status: replayed.status,
    templateKey: replayed.template_key,
  };
}
