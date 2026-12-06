// src/server/domains/subscriptions/subscription-notifications.ts
// Non-blocking tiffin subscription lifecycle notification emitters for customers, chefs, and admins.
import "server-only";

import { routes } from "@/config/routes";
import {
  getKitchenOwnerProfileId,
  getMealDayNotificationContext,
  getSubscriptionDetailById,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import {
  dispatchToActiveAdmins,
  tryDispatchNotification,
} from "@/server/domains/notifications/notification-bus.service";

import type {
  SubmitSubscriptionUtrRpcResult,
  ToggleMealSkipRpcResult,
  VerifySubscriptionPaymentRpcResult,
} from "@/server/data/repositories";

/** Notifies customer receipt and admins after tiffin UTR submission. */
export async function notifySubscriptionUtrSubmitted(
  actorUserId: string,
  result: SubmitSubscriptionUtrRpcResult
): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    await Promise.allSettled([
      tryDispatchNotification(
        {
          userId: actorUserId,
          category: "subscription",
          title: `Tiffin UTR submitted — ${result.subscription_number}`,
          body: `Your 12-digit UTR ending ${result.upi_utr.slice(-4)} for ${result.subscription_number} is under verification.`,
          actionUrl: routes.customer.subscriptionDetail(result.subscription_id),
          dedupeKey: `sub-utr:cust:${result.subscription_id}:${result.upi_utr}`,
        },
        { serviceClient: svc }
      ),
      dispatchToActiveAdmins(
        {
          category: "subscription",
          severity: "action_required",
          title: `Tiffin payment verification — ${result.subscription_number}`,
          body: `Verify tiffin subscription UTR ending ${result.upi_utr.slice(-4)} in Admin Payments.`,
          actionUrl: routes.admin.payments,
          dedupeKey: `sub-utr:admin:${result.subscription_id}:${result.upi_utr}`,
        },
        { serviceClient: svc }
      ),
    ]);
  } catch {
    // Non-blocking when service client is unavailable.
  }
}

/** Notifies customer and (when active) the kitchen chef privately after subscription payment verification. */
export async function notifySubscriptionPaymentDecision(
  result: VerifySubscriptionPaymentRpcResult,
  approved: boolean,
  note?: string
): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    const detail = await getSubscriptionDetailById(svc, result.subscription_id);
    if (!detail) return;

    await tryDispatchNotification(
      {
        userId: detail.customer_id,
        category: "subscription",
        title: approved
          ? `Tiffin plan active — ${result.subscription_number}`
          : `Tiffin payment issue — ${result.subscription_number}`,
        body: approved
          ? `Your tiffin subscription ${result.subscription_number} is now active.`
          : note
            ? `Your tiffin UPI payment could not be verified: ${note}`
            : `Your tiffin UPI payment for ${result.subscription_number} was declined.`,
        actionUrl: routes.customer.subscriptionDetail(result.subscription_id),
        dedupeKey: `sub-verify:cust:${result.subscription_id}:${result.status}`,
        metadata: {
          subscription_id: result.subscription_id,
          subscription_number: result.subscription_number,
          approved,
        },
        sendEmail: true,
        emailTemplateKey: "subscription_payment_decided",
        mandatoryTransactional: true,
      },
      { serviceClient: svc }
    );

    if (approved) {
      const owner = await getKitchenOwnerProfileId(svc, detail.kitchen_id);
      if (owner) {
        await tryDispatchNotification(
          {
            userId: owner.ownerProfileId,
            category: "subscription",
            title: `New active tiffin — ${result.subscription_number}`,
            body: `A customer tiffin plan (${result.subscription_number}) is active. Review your Daily Prep count.`,
            actionUrl: routes.chef.prep,
            dedupeKey: `sub-verify:chef:${result.subscription_id}`,
            sendEmail: true,
            emailTemplateKey: "subscription_payment_decided",
          },
          { serviceClient: svc }
        );
      }
    }
  } catch {
    // Non-blocking when service client is unavailable.
  }
}

/** Notifies customer confirmation and chef Daily Prep update when a tiffin meal day is skipped or restored. */
export async function notifySubscriptionMealSkipToggled(
  result: ToggleMealSkipRpcResult
): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    const ctx = await getMealDayNotificationContext(svc, result.meal_day_id);
    if (!ctx) return;

    const skipped = result.new_status === "skipped";
    await tryDispatchNotification(
      {
        userId: ctx.customerId,
        category: "subscription",
        title: skipped
          ? `Meal skipped for ${ctx.serviceDate}`
          : `Meal restored for ${ctx.serviceDate}`,
        body:
          skipped && result.rollover_service_date
            ? `Skipped ${ctx.serviceDate} on ${ctx.subscriptionNumber}; a rollover day was added for ${result.rollover_service_date}.`
            : `Your ${ctx.serviceDate} meal on ${ctx.subscriptionNumber} is now ${result.new_status}.`,
        actionUrl: routes.customer.subscriptionDetail(ctx.subscriptionId),
        dedupeKey: `sub-skip:cust:${result.meal_day_id}:${result.new_status}`,
      },
      { serviceClient: svc }
    );

    const owner = await getKitchenOwnerProfileId(svc, ctx.kitchenId);
    if (owner) {
      await tryDispatchNotification(
        {
          userId: owner.ownerProfileId,
          category: "subscription",
          title: `Prep update: tiffin ${result.new_status}`,
          body: `Subscriber ${skipped ? "skipped" : "restored"} ${ctx.serviceDate} meal (${ctx.subscriptionNumber}).`,
          actionUrl: routes.chef.prep,
          dedupeKey: `sub-skip:chef:${result.meal_day_id}:${result.new_status}`,
        },
        { serviceClient: svc }
      );
    }
  } catch {
    // Non-blocking when service client is unavailable.
  }
}
