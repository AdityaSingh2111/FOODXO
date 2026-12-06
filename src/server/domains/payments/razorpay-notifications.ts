// src/server/domains/payments/razorpay-notifications.ts
// Idempotent customer and kitchen owner notifications for Razorpay captures & processed refunds.
import "server-only";

import { routes } from "@/config/routes";
import { formatInrFromPaise } from "@/lib/utils/money";
import {
  getKitchenOwnerProfileId,
  getOrderByIdWithItems,
  getSubscriptionDetailById,
} from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import {
  dispatchToActiveAdmins,
  tryDispatchNotification,
} from "@/server/domains/notifications/notification-bus.service";

import type {
  ApplyRazorpayPaymentVerifiedResult,
  ApplyRazorpayRefundProcessedResult,
} from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Dispatches non-blocking Customer + Kitchen Chef alerts after Razorpay capture verification. */
export async function notifyRazorpayPaymentConfirmed(
  result: ApplyRazorpayPaymentVerifiedResult,
  serviceClient?: TypedSupabaseClient
): Promise<void> {
  if (!result.applied || !result.targetId || !result.customerId) {
    return;
  }

  try {
    const svc = serviceClient ?? createServiceRoleClient();
    if (result.targetType === "order") {
      const orderRef = result.orderNumber ?? result.targetId.slice(0, 8);
      await tryDispatchNotification(
        {
          userId: result.customerId,
          category: "payment",
          title: `Payment confirmed — ${orderRef}`,
          body: result.invoiceNumber
            ? `Payment captured for ${orderRef} (Invoice ${result.invoiceNumber}). Kitchen prep is next.`
            : `Your Razorpay payment for order ${orderRef} is confirmed.`,
          actionUrl: routes.customer.orderDetail(result.targetId),
          dedupeKey: `rzp-capture:cust:${result.paymentId ?? result.targetId}`,
          metadata: { order_id: result.targetId, order_number: orderRef },
          sendEmail: true,
          emailTemplateKey: "customer_order_payment_verified",
          mandatoryTransactional: true,
        },
        { serviceClient: svc }
      );

      if (result.kitchenId) {
        const owner = await getKitchenOwnerProfileId(svc, result.kitchenId);
        if (owner) {
          await tryDispatchNotification(
            {
              userId: owner.ownerProfileId,
              category: "order",
              title: `New confirmed order — ${orderRef}`,
              body: `Instant Razorpay payment confirmed for ${orderRef}. Open Chef Orders to accept.`,
              actionUrl: routes.chef.orders,
              dedupeKey: `rzp-capture:chef:${result.paymentId ?? result.targetId}`,
              metadata: { order_id: result.targetId, order_number: orderRef },
              sendEmail: true,
              emailTemplateKey: "chef_new_order_placed",
            },
            { serviceClient: svc }
          );
        }
      }
      return;
    }

    if (result.targetType === "subscription") {
      const subRef = result.subscriptionNumber ?? result.targetId.slice(0, 8);
      await tryDispatchNotification(
        {
          userId: result.customerId,
          category: "subscription",
          title: `Tiffin plan active — ${subRef}`,
          body: `Payment confirmed for subscription ${subRef}. Your daily meal schedule is now active.`,
          actionUrl: routes.customer.subscriptionDetail(result.targetId),
          dedupeKey: `rzp-sub:cust:${result.targetId}`,
          metadata: {
            subscription_id: result.targetId,
            subscription_number: subRef,
            approved: true,
          },
          sendEmail: true,
          emailTemplateKey: "subscription_payment_decided",
        },
        { serviceClient: svc }
      );

      if (result.kitchenId) {
        const owner = await getKitchenOwnerProfileId(svc, result.kitchenId);
        if (owner) {
          await tryDispatchNotification(
            {
              userId: owner.ownerProfileId,
              category: "subscription",
              title: `New active tiffin — ${subRef}`,
              body: `Instant Razorpay payment activated tiffin subscription ${subRef}. Review Daily Prep.`,
              actionUrl: routes.chef.prep,
              dedupeKey: `rzp-sub:chef:${result.targetId}`,
              metadata: {
                subscription_id: result.targetId,
                subscription_number: subRef,
                approved: true,
              },
              sendEmail: true,
              emailTemplateKey: "subscription_payment_decided",
            },
            { serviceClient: svc }
          );
        }
      }
    }
  } catch {
    // Non-blocking notification failure must never abort verified payment handling.
  }
}

/** Dispatches non-blocking Customer alert when a Razorpay refund is initiated or settled. */
export async function notifyRazorpayRefundProcessed(
  result: ApplyRazorpayRefundProcessedResult,
  serviceClient?: TypedSupabaseClient
): Promise<void> {
  if (
    !result.applied ||
    !result.status ||
    !result.customerId ||
    !result.targetId ||
    !result.refundId
  ) {
    return;
  }

  try {
    const svc = serviceClient ?? createServiceRoleClient();
    const amountLabel =
      typeof result.amountPaise === "number" ? formatInrFromPaise(result.amountPaise) : "Refund";
    const actionUrl =
      result.targetType === "subscription"
        ? routes.customer.subscriptionDetail(result.targetId)
        : routes.customer.orderDetail(result.targetId);

    const isProcessed = result.status === "processed";
    const isFailed = result.status === "failed";
    let targetMeta: Record<string, string> = {};
    if (result.targetType === "order") {
      const ord = await getOrderByIdWithItems(svc, result.targetId).catch(() => null);
      targetMeta = {
        order_id: result.targetId,
        ...(ord?.order_number ? { order_number: ord.order_number } : {}),
      };
    } else if (result.targetType === "subscription") {
      const sub = await getSubscriptionDetailById(svc, result.targetId).catch(() => null);
      targetMeta = {
        subscription_id: result.targetId,
        ...(sub?.subscription_number ? { subscription_number: sub.subscription_number } : {}),
      };
    }

    await tryDispatchNotification(
      {
        userId: result.customerId,
        category: "payment",
        title: isProcessed
          ? `Refund processed — ${amountLabel}`
          : isFailed
            ? `Refund requires manual review — ${amountLabel}`
            : `Refund initiated — ${amountLabel}`,
        body: isProcessed
          ? `${amountLabel} has been settled back to your original payment method.`
          : isFailed
            ? `Automated ${amountLabel} refund could not settle via Razorpay. Our operations team has been alerted to complete it manually.`
            : `${amountLabel} refund has been submitted to Razorpay and will credit shortly.`,
        actionUrl,
        dedupeKey: `rzp-refund:${result.status}:cust:${result.refundId}`,
        metadata: {
          refund_id: result.refundId,
          amount_paise: result.amountPaise ?? 0,
          ...targetMeta,
        },
        sendEmail: isProcessed || isFailed,
        emailTemplateKey: isFailed ? "customer_refund_rejected" : "customer_refund_processed",
        mandatoryTransactional: isProcessed || isFailed,
      },
      { serviceClient: svc }
    );

    if (isFailed) {
      const refLabel =
        targetMeta.order_number ?? targetMeta.subscription_number ?? result.targetId.slice(0, 8);
      await dispatchToActiveAdmins(
        {
          category: "refund",
          severity: "critical",
          title: `Razorpay refund failed — ${refLabel}`,
          body: `${amountLabel} automated refund (${result.refundId}) failed at Razorpay. Review and re-issue in Admin Refunds.`,
          actionUrl: routes.admin.refunds,
          dedupeKey: `rzp-refund:fail:admin:${result.refundId}`,
          metadata: {
            refund_id: result.refundId,
            amount_paise: result.amountPaise ?? 0,
            ...targetMeta,
          },
        },
        { serviceClient: svc }
      );
    }
  } catch {
    // Non-blocking.
  }
}

/** Dispatches critical admin alert when a signed Razorpay webhook fails processing and dead-letters. */
export async function notifyWebhookProcessingFailed(
  input: {
    readonly webhookId: string;
    readonly eventType: string;
    readonly externalEventId: string;
    readonly errorMessage: string;
  },
  serviceClient?: TypedSupabaseClient
): Promise<void> {
  try {
    const svc = serviceClient ?? createServiceRoleClient();
    await dispatchToActiveAdmins(
      {
        category: "admin",
        severity: "critical",
        title: `Razorpay webhook failed — ${input.eventType}`,
        body: `Webhook ${input.externalEventId} failed processing: ${input.errorMessage.slice(0, 200)}`,
        actionUrl: routes.admin.dashboard,
        dedupeKey: `webhook-fail:admin:${input.webhookId}`,
        metadata: {
          webhook_id: input.webhookId,
          event_type: input.eventType,
          external_event_id: input.externalEventId,
        },
      },
      { serviceClient: svc }
    );
  } catch {
    // Non-blocking.
  }
}
