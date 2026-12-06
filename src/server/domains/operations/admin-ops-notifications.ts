// src/server/domains/operations/admin-ops-notifications.ts
// Non-blocking admin decision notification helpers for partner approvals and tiffin cancellations.
import "server-only";

import { routes } from "@/config/routes";
import {
  getAdminChefApplicationSummaryById,
  getKitchenOwnerProfileId,
  getSubscriptionDetailById,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { tryDispatchNotification } from "@/server/domains/notifications/notification-bus.service";

import type { CancelSubscriptionAdminRpcResult } from "@/server/data/repositories";

/** Notifies chef partner applicant privately after AAL2 application review decision. */
export async function notifyPartnerApplicationDecision(params: {
  readonly applicationId: string;
  readonly decision: "approved" | "changes_requested" | "rejected";
  readonly note?: string | undefined;
}): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    const summary = await getAdminChefApplicationSummaryById(svc, params.applicationId);
    if (!summary) return;

    const titleMap = {
      approved: `Welcome Chef — ${summary.kitchen_name} approved`,
      changes_requested: `Changes needed — ${summary.kitchen_name}`,
      rejected: `Application update — ${summary.kitchen_name}`,
    } as const;
    const bodyMap = {
      approved: `Your home kitchen "${summary.kitchen_name}" is approved! Open Chef Portal to add dishes and publish meal schedules.`,
      changes_requested: params.note
        ? `Admin requested updates to "${summary.kitchen_name}": ${params.note}`
        : `Updates were requested on your "${summary.kitchen_name}" partner application.`,
      rejected: params.note
        ? `Your partner application for "${summary.kitchen_name}" was declined: ${params.note}`
        : `Your partner application for "${summary.kitchen_name}" was not approved.`,
    } as const;

    await tryDispatchNotification(
      {
        userId: summary.user_id,
        category: "partner",
        title: titleMap[params.decision],
        body: bodyMap[params.decision],
        actionUrl:
          params.decision === "approved" ? routes.chef.dashboard : routes.public.partnerApply,
        dedupeKey: `partner-review:${params.applicationId}:${params.decision}`,
        metadata: {
          application_id: params.applicationId,
          decision: params.decision,
          ...(params.note ? { admin_note: params.note } : {}),
        },
        sendEmail: true,
        emailTemplateKey: "partner_application_decided",
      },
      { serviceClient: svc }
    );
  } catch {
    // Non-blocking when service role is unavailable in isolated unit tests.
  }
}

/** Notifies customer and kitchen chef privately when admin cancels a tiffin subscription with pro-rata refund. */
export async function notifyAdminSubscriptionCancelled(
  result: CancelSubscriptionAdminRpcResult
): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    const detail = await getSubscriptionDetailById(svc, result.subscription_id);
    if (!detail) return;

    await tryDispatchNotification(
      {
        userId: detail.customer_id,
        category: "subscription",
        title: `Tiffin subscription cancelled — ${result.subscription_number}`,
        body: `Subscription ${result.subscription_number} was cancelled and ${result.cancelled_meal_days} upcoming meals were released.`,
        actionUrl: routes.customer.subscriptionDetail(result.subscription_id),
        dedupeKey: `sub-admin-cancel:cust:${result.subscription_id}`,
        metadata: {
          subscription_id: result.subscription_id,
          subscription_number: result.subscription_number,
        },
        sendEmail: true,
        emailTemplateKey: "subscription_cancelled",
        mandatoryTransactional: true,
      },
      { serviceClient: svc }
    );

    const owner = await getKitchenOwnerProfileId(svc, detail.kitchen_id);
    if (owner) {
      await tryDispatchNotification(
        {
          userId: owner.ownerProfileId,
          category: "subscription",
          title: `Subscription cancelled — ${result.subscription_number}`,
          body: `Tiffin subscription ${result.subscription_number} was cancelled by ops; remaining scheduled meals were removed from Daily Prep.`,
          actionUrl: routes.chef.prep,
          dedupeKey: `sub-admin-cancel:chef:${result.subscription_id}`,
        },
        { serviceClient: svc }
      );
    }
  } catch {
    // Non-blocking when service role is unavailable.
  }
}
