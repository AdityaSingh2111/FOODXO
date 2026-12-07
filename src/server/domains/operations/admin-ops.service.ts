// src/server/domains/operations/admin-ops.service.ts
// AAL2-enforced Admin Ops service powering /admin KPIs, /admin/partners KYC review, and /admin/demand radar.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { calculateProRataSubscriptionRefund } from "@/lib/subscriptions/prorata-refund";
import { getIstDateString } from "@/lib/utils/time";
import {
  cancelSubscriptionAdminSchema,
  kycDocKeysSchema,
  reviewChefApplicationSchema,
} from "@/lib/validation";
import { promotePrivateKycPhotoToPublicCover } from "@/server/adapters/storage/kitchen-cover-storage";
import { isR2StorageConfigured } from "@/server/adapters/storage/r2-read.adapter";
import { authorize } from "@/server/auth/authorize";
import { resolveAndRevalidateSeoSurface } from "@/server/cache/seo-revalidation";
import {
  cancelTiffinSubscriptionAdminRpc,
  getAdminChefApplicationKycMeta,
  getAdminDailyOpsSummary,
  getKitchenSlugById,
  listAdminCancellableSubscriptionsRepo,
  listAdminChefApplications,
  listAdminLocationDemandWaitlist,
  listFailedOutboxNotificationsRepo,
  listFailedWebhookEvents,
  reviewChefApplicationRpc,
  updateKitchenCoverImageUrl,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import {
  notifyAdminSubscriptionCancelled,
  notifyPartnerApplicationDecision,
} from "./admin-ops-notifications";
import { buildDemandRadarReport, mapChefApplicationToQueueItem } from "./admin-ops.mappers";
import { recordKycDocumentAccessAudit } from "./kyc-audit";

import type {
  AdminOpsCommandSummary,
  DemandRadarReport,
  PartnerKycQueueResponse,
} from "./admin-ops.mappers";
import type {
  AdminCancellableSubscriptionRow,
  CancelSubscriptionAdminRpcResult,
  ReviewChefApplicationRpcResult,
} from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type {
  AdminOpsCommandSummary,
  DemandRadarAreaRow,
  DemandRadarReport,
  PartnerKycDocumentLink,
  PartnerKycQueueItem,
  PartnerKycQueueResponse,
} from "./admin-ops.mappers";

function getTodayIstDate(): string {
  return getIstDateString();
}

/** Loads real-time Today IST operational KPIs strictly for `aal2` admin sessions. */
export async function getAdminOpsCommandSummary(
  client?: TypedSupabaseClient
): Promise<AdminOpsCommandSummary> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });

  const todayIst = getTodayIstDate();
  const [counts, failedRows, outboxFailures] = await Promise.all([
    getAdminDailyOpsSummary(db, todayIst),
    listFailedWebhookEvents(db, 5).catch(() => []),
    listFailedOutboxNotificationsRepo(db, 5).catch(() => ({
      failedOutboxCount: 0,
      items: [],
    })),
  ]);
  const failedWebhookCount = counts.failedWebhookCount ?? failedRows.length;
  const failedOutboxCount = outboxFailures.failedOutboxCount;
  const pendingPaymentsTotal = counts.pendingOrderUtrs + counts.pendingSubscriptionUtrs;

  return {
    ...counts,
    todayIst,
    pendingPaymentsTotal,
    failedWebhookCount,
    failedWebhooks: failedRows.map((row) => ({
      id: row.id,
      provider: row.provider,
      eventType: row.event_type,
      externalEventId: row.external_event_id,
      errorMessage: row.error_message,
      attemptCount: row.attempt_count,
      createdAt: row.created_at,
    })),
    failedOutboxCount,
    failedOutboxItems: outboxFailures.items,
    hasActionNeeded:
      pendingPaymentsTotal > 0 ||
      counts.pendingPartnerApplications > 0 ||
      counts.pendingVerificationRequests > 0 ||
      counts.totalDemandPings > 0 ||
      failedWebhookCount > 0 ||
      failedOutboxCount > 0,
  };
}

/** Lists chef KYC onboarding applications with presigned R2 preview links when configured. */
export async function listPartnerKycQueue(
  client?: TypedSupabaseClient,
  auditClient?: TypedSupabaseClient
): Promise<PartnerKycQueueResponse> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", client: db });

  const storageConfigured = isR2StorageConfigured();
  const rows = await listAdminChefApplications(db);
  const applications = rows.map((row) => mapChefApplicationToQueueItem(row, storageConfigured));

  await recordKycDocumentAccessAudit({
    actorId: actor?.userId ?? null,
    entityType: "chef_applications",
    targets: applications.map((application) => ({
      entityId: application.id,
      slots: application.documents.filter((doc) => doc.previewUrl !== null).map((doc) => doc.slot),
    })),
    auditClient,
  });

  return { storageConfigured, applications };
}

/** Approves, requests changes on, or rejects a chef application as an `aal2` admin. */
export async function reviewPartnerApplication(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<ReviewChefApplicationRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const parsed = reviewChefApplicationSchema.parse(input);
  const reviewResult = await reviewChefApplicationRpc(db, {
    applicationId: parsed.applicationId,
    decision: parsed.decision,
    ...(parsed.note !== undefined ? { note: parsed.note } : {}),
    ...(parsed.grantVerifiedBadge ? { grantVerifiedBadge: true } : {}),
    ...(parsed.fssaiVerified ? { fssaiVerified: true } : {}),
  });

  if (parsed.decision === "approved" && reviewResult.created_kitchen_id) {
    try {
      const rawKeys = await getAdminChefApplicationKycMeta(db, parsed.applicationId);
      const parsedKeys = kycDocKeysSchema.safeParse(rawKeys);
      const sourceKey = parsedKeys.success ? parsedKeys.data.kitchenPhotoKey : undefined;
      const shouldPublish = parsedKeys.success
        ? parsedKeys.data.publishKitchenPhoto !== false
        : true;
      if (shouldPublish && sourceKey) {
        const publicCoverUrl = await promotePrivateKycPhotoToPublicCover({
          sourceKey,
          kitchenId: reviewResult.created_kitchen_id,
        });
        if (publicCoverUrl) {
          await updateKitchenCoverImageUrl(db, reviewResult.created_kitchen_id, publicCoverUrl);
        }
      }
    } catch {
      // Non-blocking: storage/network issues must never roll back an approved kitchen.
    }
    const createdSlug = await getKitchenSlugById(db, reviewResult.created_kitchen_id).catch(
      () => null
    );
    await resolveAndRevalidateSeoSurface({
      kitchenId: reviewResult.created_kitchen_id,
      kitchenSlug: createdSlug,
      localityScope: true,
    });
  }

  await notifyPartnerApplicationDecision({
    applicationId: parsed.applicationId,
    decision: parsed.decision,
    note: parsed.note,
  });

  return reviewResult;
}

/** Aggregates unserviceable-area GPS waitlist pings by normalized area and PIN code. */
export async function getDemandRadarReport(
  client?: TypedSupabaseClient
): Promise<DemandRadarReport> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", client: db });

  const rows = await listAdminLocationDemandWaitlist(db);
  return buildDemandRadarReport(rows);
}

/** Lists active/paid tiffin subscriptions for the `aal2` Admin Pro-Rata Refund Calculator. */
export async function listAdminCancellableSubscriptions(
  client?: TypedSupabaseClient
): Promise<AdminCancellableSubscriptionRow[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  return listAdminCancellableSubscriptionsRepo(db);
}

/** Server-computes pro-rata refund from DB credits/rate and cancels subscription under `aal2`. */
export async function cancelSubscriptionWithRefund(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<CancelSubscriptionAdminRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });

  const parsed = cancelSubscriptionAdminSchema.parse(input);
  const matches = await listAdminCancellableSubscriptionsRepo(db, parsed.subscriptionId);
  const target = matches[0];
  if (!target) {
    throw new AppError("NOT_FOUND", "Active or cancellable subscription not found.");
  }

  const calculation = calculateProRataSubscriptionRefund({
    mode: parsed.mode,
    totalPaidPaise: target.totalPaise,
    totalCredits: target.totalCredits,
    consumedMeals: target.consumedMeals,
    remainingMeals: target.remainingMeals,
    singleMealRatePaise: parsed.singleMealRatePaise ?? target.defaultSingleMealRatePaise,
  });

  const result = await cancelTiffinSubscriptionAdminRpc(db, {
    subscriptionId: target.id,
    refundPaise: calculation.refundablePaise,
    reason: parsed.mode,
    note: parsed.note,
  });

  await notifyAdminSubscriptionCancelled(result);
  return result;
}
