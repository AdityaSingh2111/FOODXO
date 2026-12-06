// src/server/domains/payments/payment-notifications.ts
// Non-blocking customer, private chef, and admin alert emitters for manual UPI and refunds.
import "server-only";

import { routes } from "@/config/routes";
import { getKitchenOwnerProfileId, getOrderByIdWithItems } from "@/server/data/repositories";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import {
  dispatchToActiveAdmins,
  tryDispatchNotification,
} from "@/server/domains/notifications/notification-bus.service";

import type {
  ManageManualRefundResult,
  SubmitManualUpiUtrResult,
  VerifyManualUpiPaymentResult,
} from "@/server/data/repositories";

/** Emits customer receipt + admin verification alerts after 12-digit UTR submission. */
export async function notifyManualUtrSubmitted(
  actorUserId: string,
  result: SubmitManualUpiUtrResult
): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    const order = await getOrderByIdWithItems(svc, result.order_id);
    const orderRef = order?.order_number ?? result.order_id;

    await Promise.allSettled([
      tryDispatchNotification(
        {
          userId: actorUserId,
          category: "payment",
          title: `UTR submitted — ${orderRef}`,
          body: `Your 12-digit UTR ending in ${result.submitted_utr.slice(-4)} is queued for verification.`,
          actionUrl: routes.customer.orderDetail(result.order_id),
          dedupeKey: `utr-submitted:cust:${result.payment_id}:${result.submitted_utr}`,
          metadata: { order_id: result.order_id, order_number: orderRef },
        },
        { serviceClient: svc }
      ),
      dispatchToActiveAdmins(
        {
          category: "payment",
          severity: "action_required",
          title: `Manual UPI check needed — ${orderRef}`,
          body: `Verify UTR ending ${result.submitted_utr.slice(-4)} in Admin Payments.`,
          actionUrl: routes.admin.payments,
          dedupeKey: `utr-submitted:admin:${result.payment_id}:${result.submitted_utr}`,
          metadata: {
            order_id: result.order_id,
            order_number: orderRef,
            payment_id: result.payment_id,
          },
        },
        { serviceClient: svc }
      ),
    ]);
  } catch {
    // Non-blocking in isolated unit tests without service role.
  }
}

/** Emits customer verification outcome and private per-chef new order alerts (zero shared Telegram). */
export async function notifyManualUpiVerified(
  result: VerifyManualUpiPaymentResult,
  note?: string
): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    const order = await getOrderByIdWithItems(svc, result.order_id);
    if (!order) return;

    const approved = result.payment_status === "verified";
    await tryDispatchNotification(
      {
        userId: order.customer_id,
        category: "payment",
        title: approved
          ? `Payment verified — ${order.order_number}`
          : `Payment verification rejected — ${order.order_number}`,
        body: approved
          ? `Your payment for order ${order.order_number} is confirmed and routed to ${order.kitchen_id ? "your home kitchen" : "kitchen"}.`
          : note
            ? `Your UTR submission was rejected: ${note}`
            : `Your UTR submission for ${order.order_number} could not be verified.`,
        actionUrl: routes.customer.orderDetail(order.id),
        dedupeKey: `payment-verify:cust:${result.payment_id}:${result.payment_status}`,
        // Align outbox idempotency key with rpc_verify_manual_upi_payment to prevent duplicate emails.
        emailIdempotencyKey: approved
          ? `notify-verify-cust:${result.payment_id}`
          : `notify-reject-cust:${result.payment_id}`,
        metadata: {
          order_id: order.id,
          order_number: order.order_number,
          ...(note ? { note } : {}),
        },
        sendEmail: true,
        emailTemplateKey: approved
          ? "customer_order_payment_verified"
          : "customer_manual_upi_rejected",
        mandatoryTransactional: true,
      },
      { serviceClient: svc }
    );

    if (approved) {
      const owner = await getKitchenOwnerProfileId(svc, order.kitchen_id);
      if (owner) {
        await tryDispatchNotification(
          {
            userId: owner.ownerProfileId,
            category: "order",
            title: `New confirmed order — ${order.order_number}`,
            body: `Payment verified for order ${order.order_number}. Open Chef Orders to accept and start prep.`,
            actionUrl: routes.chef.orders,
            dedupeKey: `chef-new-order:${result.payment_id}`,
            metadata: { order_id: order.id, order_number: order.order_number },
            sendEmail: true,
            emailTemplateKey: "chef_new_order_placed",
          },
          { serviceClient: svc }
        );
      }
    }
  } catch {
    // Non-blocking fallback when service role is unavailable.
  }
}

/** Emits customer & admin alerts across the four manual refund workflow transitions. */
export async function notifyRefundTransition(params: {
  readonly action: "requested" | "approved" | "processed" | "rejected";
  readonly result: ManageManualRefundResult;
  readonly customerId?: string | undefined;
  readonly orderNumber?: string | undefined;
  readonly reasonNote?: string | undefined;
}): Promise<void> {
  try {
    const svc = createServiceRoleClient();
    const order =
      params.customerId && params.orderNumber
        ? null
        : await getOrderByIdWithItems(svc, params.result.order_id);
    const customerId = params.customerId ?? order?.customer_id;
    const orderRef = params.orderNumber ?? order?.order_number ?? params.result.order_id;
    if (!customerId) return;

    if (params.action === "requested") {
      await Promise.allSettled([
        tryDispatchNotification(
          {
            userId: customerId,
            category: "refund",
            title: `Refund requested — ${orderRef}`,
            body: `Your manual refund request for order ${orderRef} is under admin review.`,
            actionUrl: routes.customer.orderDetail(params.result.order_id),
            dedupeKey: `refund:req:cust:${params.result.refund_id}`,
          },
          { serviceClient: svc }
        ),
        dispatchToActiveAdmins(
          {
            category: "refund",
            severity: "action_required",
            title: `Refund review needed — ${orderRef}`,
            body: `Review refund request for order ${orderRef} in Admin Refunds.`,
            actionUrl: routes.admin.refunds,
            dedupeKey: `refund:req:admin:${params.result.refund_id}`,
            metadata: {
              refund_id: params.result.refund_id,
              order_id: params.result.order_id,
              amount_paise: params.result.amount_paise,
            },
          },
          { serviceClient: svc }
        ),
      ]);
      return;
    }

    const idempotencyPrefixMap = {
      approved: "notify-refund-app",
      processed: "notify-refund-proc",
      rejected: "notify-refund-rej",
    } as const;
    const templateMap = {
      approved: "customer_refund_approved",
      processed: "customer_refund_processed",
      rejected: "customer_refund_rejected",
    } as const;
    const titleMap = {
      approved: `Refund approved — ${orderRef}`,
      processed: `Refund paid — ${orderRef}`,
      rejected: `Refund request declined — ${orderRef}`,
    } as const;
    const bodyMap = {
      approved: `Your refund request for ${orderRef} was approved for payout.`,
      processed: `Your refund for ${orderRef} has been processed${params.result.external_refund_reference ? ` (Ref: ${params.result.external_refund_reference})` : ""}.`,
      rejected: params.reasonNote
        ? `Your refund request for ${orderRef} was declined: ${params.reasonNote}`
        : `Your refund request for ${orderRef} was declined.`,
    } as const;

    await tryDispatchNotification(
      {
        userId: customerId,
        category: "refund",
        title: titleMap[params.action],
        body: bodyMap[params.action],
        actionUrl: routes.customer.orderDetail(params.result.order_id),
        dedupeKey: `refund:${params.action}:cust:${params.result.refund_id}`,
        emailIdempotencyKey: `${idempotencyPrefixMap[params.action]}:${params.result.refund_id}`,
        metadata: {
          refund_id: params.result.refund_id,
          order_id: params.result.order_id,
          order_number: orderRef,
          amount_paise: params.result.amount_paise,
          ...(params.result.external_refund_reference
            ? { external_refund_reference: params.result.external_refund_reference }
            : {}),
          ...(params.reasonNote ? { reason: params.reasonNote } : {}),
        },
        sendEmail: true,
        emailTemplateKey: templateMap[params.action],
        mandatoryTransactional: true,
      },
      { serviceClient: svc }
    );
  } catch {
    // Non-blocking fallback when service role is unavailable.
  }
}
