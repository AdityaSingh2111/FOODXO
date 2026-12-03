// src/server/domains/notifications/broadcasts.service.ts
// AAL2-gated manual admin broadcast composer, audience estimator, rate limits, and audit logger.
import "server-only";

import { sanitizeInternalActionUrl } from "@/lib/domain/notifications.types";
import { AppError } from "@/lib/errors/app-error";
import { authorize } from "@/server/auth/authorize";
import {
  createBroadcastCampaignRow,
  finalizeBroadcastCampaignRow,
  insertAuditLog,
  listAllLocalities,
  listRecentBroadcastCampaigns,
  resolveBroadcastRecipientIds,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { scheduleAfterTask } from "@/server/domains/notifications/after-flush";
import {
  broadcastPreviewSchema,
  resolveBroadcastCategory,
  sendBroadcastSchema,
  validateBroadcastTarget,
} from "@/server/domains/notifications/broadcasts.validation";
import { tryDispatchNotification } from "@/server/domains/notifications/notification-bus.service";
import { deliverWebPushForNotification } from "@/server/domains/notifications/push-dispatch.service";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { BroadcastCampaignView, NotificationCategory } from "@/lib/domain/notifications.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface BroadcastConsoleData {
  readonly campaigns: readonly BroadcastCampaignView[];
  readonly localities: readonly {
    readonly id: string;
    readonly name: string;
    readonly isActive: boolean;
  }[];
}

/** Loads recent broadcast campaigns and localities strictly for `aal2` admin sessions. */
export async function getAdminBroadcastConsoleData(
  client?: TypedSupabaseClient
): Promise<BroadcastConsoleData> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });

  const [campaignRows, localityRows] = await Promise.all([
    listRecentBroadcastCampaigns(db, 25),
    listAllLocalities(db),
  ]);

  const localityNames = new Map(localityRows.map((loc) => [loc.id, loc.name]));

  return {
    campaigns: campaignRows.map((row) => ({
      id: row.id,
      title: row.title,
      body: row.body,
      actionUrl: row.action_url,
      audienceSegment: row.audience_segment,
      audienceLocalityName: row.audience_locality_id
        ? (localityNames.get(row.audience_locality_id) ?? null)
        : null,
      status: row.status,
      targetCount: row.target_count,
      sentCount: row.sent_count,
      sentAt: row.sent_at,
      createdAt: row.created_at,
    })),
    localities: localityRows.map((loc) => ({
      id: loc.id,
      name: loc.name,
      isActive: loc.is_active,
    })),
  };
}

/** Previews exact eligible recipient count prior to sending under `aal2` admin authorization. */
export async function previewAdminBroadcastAudience(
  input: unknown,
  options?: { readonly client?: TypedSupabaseClient; readonly serviceClient?: TypedSupabaseClient }
): Promise<{ readonly targetCount: number; readonly category: NotificationCategory }> {
  const db = options?.client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });

  const parsed = validateBroadcastTarget(broadcastPreviewSchema.parse(input));
  const svc = options?.serviceClient ?? createServiceRoleClient();
  const recipientIds = await resolveBroadcastRecipientIds(svc, {
    segment: parsed.audienceSegment,
    localityId: parsed.audienceLocalityId,
    singleUserTarget: parsed.singleUserTarget,
    operationalNotice: parsed.operationalNotice,
  });

  return {
    targetCount: recipientIds.length,
    category: resolveBroadcastCategory(parsed.audienceSegment, parsed.operationalNotice),
  };
}

/** Sends a manual rate-limited admin broadcast campaign in batches and appends `audit_logs`. */
export async function sendManualAdminBroadcast(
  input: unknown,
  options?: { readonly client?: TypedSupabaseClient; readonly serviceClient?: TypedSupabaseClient }
): Promise<{
  readonly campaignId: string;
  readonly targetCount: number;
  readonly sentCount: number;
}> {
  const db = options?.client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });

  const parsed = validateBroadcastTarget(sendBroadcastSchema.parse(input));
  if (parsed.audienceSegment !== "single_user" && parsed.confirmMassSend !== true) {
    throw new AppError("VALIDATION_ERROR", "Confirm mass broadcast before dispatching.");
  }

  let safeActionUrl: string | null = null;
  if (parsed.actionUrl && parsed.actionUrl.trim().length > 0) {
    safeActionUrl = sanitizeInternalActionUrl(parsed.actionUrl);
    if (!safeActionUrl) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Action path must be an internal relative path starting with / (e.g. /kitchens)."
      );
    }
  }

  await enforceActionRateLimit(
    { key: "broadcasts:hourly:global", limit: 5, windowSeconds: 3600 },
    "Hourly broadcast limit reached (max 5/hour). Try again later."
  );
  if (parsed.audienceSegment !== "single_user") {
    await enforceActionRateLimit(
      { key: "broadcasts:mass:cooldown", limit: 1, windowSeconds: 900 },
      "Mass broadcasts have a 15-minute cooldown between sends to prevent notification fatigue."
    );
  }

  const svc = options?.serviceClient ?? createServiceRoleClient();
  const category = resolveBroadcastCategory(parsed.audienceSegment, parsed.operationalNotice);
  const recipientIds = await resolveBroadcastRecipientIds(svc, {
    segment: parsed.audienceSegment,
    localityId: parsed.audienceLocalityId,
    singleUserTarget: parsed.singleUserTarget,
    operationalNotice: parsed.operationalNotice,
  });

  if (recipientIds.length === 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "No eligible opted-in active recipients matched that audience."
    );
  }

  const campaignId = await createBroadcastCampaignRow(svc, {
    createdBy: actor.userId,
    title: parsed.title,
    body: parsed.body,
    actionUrl: safeActionUrl,
    audienceSegment: parsed.audienceSegment,
    audienceLocalityId:
      parsed.audienceSegment === "locality_customers" ? (parsed.audienceLocalityId ?? null) : null,
    targetCount: recipientIds.length,
  });

  let sentCount = 0;
  try {
    for (let i = 0; i < recipientIds.length; i += 25) {
      const batch = recipientIds.slice(i, i + 25);
      const batchResults = await Promise.all(
        batch.map(async (uid) => {
          const res = await tryDispatchNotification(
            {
              userId: uid,
              category,
              title: parsed.title,
              body: parsed.body,
              actionUrl: safeActionUrl,
              dedupeKey: `broadcast:${campaignId}:${uid}`.slice(0, 160),
              metadata: { campaign_id: campaignId },
              skipOutboxFlush: true,
            },
            { serviceClient: svc }
          );
          return res.inAppWritten ? 1 : 0;
        })
      );
      for (const n of batchResults) sentCount += n;
    }

    scheduleAfterTask(async () => {
      for (let i = 0; i < recipientIds.length; i += 25) {
        const batch = recipientIds.slice(i, i + 25);
        await Promise.allSettled(
          batch.map((uid) =>
            deliverWebPushForNotification(
              {
                userId: uid,
                category,
                title: parsed.title,
                body: parsed.body,
                actionUrl: safeActionUrl,
                tag: `broadcast-${campaignId.slice(0, 12)}`,
              },
              { serviceClient: svc }
            )
          )
        );
      }
    });

    await finalizeBroadcastCampaignRow(svc, campaignId, {
      status: sentCount > 0 ? "sent" : "failed",
      sentCount,
    });
  } catch (error: unknown) {
    await finalizeBroadcastCampaignRow(svc, campaignId, { status: "failed", sentCount }).catch(
      () => undefined
    );
    throw error;
  }

  await insertAuditLog(svc, {
    actorId: actor.userId,
    actorRole: "admin",
    action: "admin.broadcast.sent",
    entityType: "broadcast_campaigns",
    entityId: campaignId,
    metadata: {
      segment: parsed.audienceSegment,
      category,
      targetCount: recipientIds.length,
      sentCount,
    },
  });

  return { campaignId, targetCount: recipientIds.length, sentCount };
}
