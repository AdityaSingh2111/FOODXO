// src/server/domains/operations/sla-enforcer.helpers.ts
// Focused escalation, automated refund routing, and timeout notification helpers for SLA enforcer.
import "server-only";

import { getServerEnv } from "@/config/env.server";
import { routes } from "@/config/routes";
import { sendTelegramMessage } from "@/server/adapters/notifications/telegram.adapter";
import {
  applyRazorpayRefundProcessedRpc,
  claimOrderSlaEscalationRepo,
  createAndApproveRefundRow,
  createRequestedRefundRowRepo,
  getRefundTargetContext,
  insertAuditLog,
  listActiveAdminUserIds,
  updateRefundGatewayTracking,
} from "@/server/data/repositories";
import {
  dispatchToActiveAdmins,
  tryDispatchNotification,
} from "@/server/domains/notifications/notification-bus.service";
import { createRazorpayRefund } from "@/server/integrations/payments/razorpay-refund.adapter";

import type { OverduePlacedOrderRow } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Sends a best-effort Telegram alert when `TELEGRAM_ADMIN_CHAT_ID` is configured. */
export async function sendOptionalOpsTelegram(text: string): Promise<void> {
  const chatId = getServerEnv().TELEGRAM_ADMIN_CHAT_ID?.trim();
  if (!chatId) return;
  await sendTelegramMessage({ chatId, text }).catch(() => undefined);
}

/** Atomically claims 10m SLA escalation and sends urgent Chef & Admin alerts once per order. */
export async function executeOrderSlaEscalation(
  svc: TypedSupabaseClient,
  order: OverduePlacedOrderRow,
  escalationMins: number
): Promise<boolean> {
  const claimed = await claimOrderSlaEscalationRepo(svc, order.id);
  if (!claimed) return false;

  const kitchenName = order.kitchens?.display_name ?? "Kitchen";
  const ownerId = order.kitchens?.owner_profile_id;

  await insertAuditLog(svc, {
    actorId: null,
    actorRole: "system",
    action: "system.sla.escalated",
    entityType: "orders",
    entityId: order.id,
    metadata: { order_number: order.order_number, kitchen_id: order.kitchen_id },
  }).catch(() => undefined);

  if (ownerId) {
    await tryDispatchNotification(
      {
        userId: ownerId,
        category: "order",
        title: `Action urgent — accept ${order.order_number}`,
        body: `Order ${order.order_number} has waited over ${escalationMins} minutes. Accept immediately before auto-cancel.`,
        actionUrl: routes.chef.orders,
        dedupeKey: `sla-escalate:chef:${order.id}`,
        metadata: { order_id: order.id, order_number: order.order_number },
        sendEmail: true,
        emailTemplateKey: "chef_new_order_placed",
      },
      { serviceClient: svc }
    );
  }

  await Promise.allSettled([
    dispatchToActiveAdmins(
      {
        category: "admin",
        severity: "action_required",
        title: `Chef SLA warning — ${order.order_number}`,
        body: `${kitchenName} has not accepted order ${order.order_number} after ${escalationMins} minutes.`,
        actionUrl: routes.admin.refunds,
        dedupeKey: `sla-escalate:admin:${order.id}`,
        metadata: { order_id: order.id, order_number: order.order_number },
      },
      { serviceClient: svc }
    ),
    sendOptionalOpsTelegram(
      `SLA Warning: Order ${order.order_number} (${kitchenName}) awaiting chef acceptance > ${escalationMins}m.`
    ),
  ]);

  return true;
}

export interface SlaTimeoutRefundResult {
  readonly railOutcome: "razorpay" | "manual_upi" | "skipped";
  readonly gatewayFailed?: boolean | undefined;
}

/** Routes a timed-out order's verified payment to automated Razorpay refund or Manual UPI queue. */
export async function routeSlaTimeoutRefund(
  svc: TypedSupabaseClient,
  order: OverduePlacedOrderRow
): Promise<SlaTimeoutRefundResult> {
  const ctx = await getRefundTargetContext(svc, { targetType: "order", targetId: order.id });
  if (!ctx || ctx.payment.payment_method === "wallet_credits" || ctx.payment.amount_paise <= 0) {
    return { railOutcome: "skipped" };
  }

  const hasNonRejectedRefund = ctx.existingRefunds.some((r) => r.status !== "rejected");
  if (hasNonRejectedRefund) return { railOutcome: "skipped" };

  const idempotencyKey = `sla-cancel:${order.id}`;
  const reasonNote = "Auto-cancelled: kitchen did not accept within 15 minutes";

  if (ctx.payment.payment_method === "razorpay" && ctx.payment.razorpay_payment_id) {
    const activeAdmins = await listActiveAdminUserIds(svc).catch(() => []);
    const slaAdminId = activeAdmins.find((id) => id !== order.customer_id);

    const refundRow = slaAdminId
      ? await createAndApproveRefundRow(svc, {
          targetType: "order",
          targetId: order.id,
          paymentId: ctx.payment.id,
          amountPaise: ctx.payment.amount_paise,
          reasonCode: "chef_rejected",
          reasonNote,
          idempotencyKey,
          adminId: slaAdminId,
          adminNotes: "Automated Razorpay refund initiated by Chef SLA timeout enforcer",
        })
      : await createRequestedRefundRowRepo(svc, {
          orderId: order.id,
          paymentId: ctx.payment.id,
          amountPaise: ctx.payment.amount_paise,
          requestedBy: order.customer_id,
          reasonNote,
          idempotencyKey,
        });

    let gatewayFailed = false;
    try {
      const gw = await createRazorpayRefund({
        razorpayPaymentId: ctx.payment.razorpay_payment_id,
        amountPaise: refundRow.amount_paise,
        receipt: refundRow.id,
        notes: { refund_id: refundRow.id, order_id: order.id, trigger: "sla_timeout" },
      });

      await updateRefundGatewayTracking(svc, {
        refundId: refundRow.id,
        providerRefundId: gw.id,
        providerRefundStatus: "pending",
        failureReason: null,
      });

      if (gw.status === "processed") {
        await applyRazorpayRefundProcessedRpc(svc, {
          razorpayPaymentId: ctx.payment.razorpay_payment_id,
          razorpayRefundId: gw.id,
          amountPaise: refundRow.amount_paise,
          status: "processed",
        });
      }
    } catch (error: unknown) {
      gatewayFailed = true;
      const msg = error instanceof Error ? error.message.slice(0, 300) : "Gateway refund error";
      await updateRefundGatewayTracking(svc, {
        refundId: refundRow.id,
        providerRefundStatus: "failed",
        failureReason: msg,
      }).catch(() => undefined);
    }

    return { railOutcome: "razorpay", gatewayFailed };
  }

  await createRequestedRefundRowRepo(svc, {
    orderId: order.id,
    paymentId: ctx.payment.id,
    amountPaise: ctx.payment.amount_paise,
    requestedBy: order.customer_id,
    reasonNote,
    idempotencyKey,
  });

  return { railOutcome: "manual_upi" };
}

/** Dispatches post-cancellation notifications across Customer, Kitchen Chef, Admins, and Telegram. */
export async function notifySlaAutoCancellation(input: {
  readonly svc: TypedSupabaseClient;
  readonly order: OverduePlacedOrderRow;
  readonly railOutcome: "razorpay" | "manual_upi" | "skipped";
  readonly gatewayFailed?: boolean | undefined;
  readonly timeoutMins: number;
}): Promise<void> {
  const { svc, order, railOutcome, gatewayFailed, timeoutMins } = input;
  const kitchenName = order.kitchens?.display_name ?? "Kitchen";
  const ownerId = order.kitchens?.owner_profile_id;
  const adminSeverity =
    gatewayFailed === true ? "critical" : railOutcome === "manual_upi" ? "action_required" : "info";
  const adminBody =
    gatewayFailed === true
      ? `CRITICAL: Automated Razorpay refund FAILED for timed-out order ${order.order_number}. Manual retry required in Admin Refunds.`
      : railOutcome === "manual_upi"
        ? `Priority Manual UPI refund queued for timed-out order ${order.order_number}.`
        : `Automated Razorpay refund triggered for timed-out order ${order.order_number}.`;

  await Promise.allSettled([
    tryDispatchNotification(
      {
        userId: order.customer_id,
        category: "order",
        title: `Order auto-cancelled — ${order.order_number}`,
        body:
          railOutcome === "manual_upi"
            ? `${kitchenName} did not accept in time. A priority Manual UPI refund has been queued.`
            : `${kitchenName} did not accept in time. Your refund has been initiated automatically.`,
        actionUrl: routes.customer.orderDetail(order.id),
        dedupeKey: `sla-cancel:cust:${order.id}`,
        metadata: { order_id: order.id, order_number: order.order_number },
        sendEmail: true,
        emailTemplateKey: "order_sla_cancelled",
        mandatoryTransactional: true,
      },
      { serviceClient: svc }
    ),
    ...(ownerId
      ? [
          tryDispatchNotification(
            {
              userId: ownerId,
              category: "order",
              title: `Missed order auto-cancelled — ${order.order_number}`,
              body: `Order ${order.order_number} exceeded the ${timeoutMins}m acceptance window and was cancelled.`,
              actionUrl: routes.chef.orders,
              dedupeKey: `sla-cancel:chef:${order.id}`,
            },
            { serviceClient: svc }
          ),
        ]
      : []),
    dispatchToActiveAdmins(
      {
        category: "refund",
        severity: adminSeverity,
        title:
          gatewayFailed === true
            ? `SLA refund failed — ${order.order_number}`
            : `Auto-cancelled (${timeoutMins}m SLA) — ${order.order_number}`,
        body: adminBody,
        actionUrl: routes.admin.refunds,
        dedupeKey: `sla-cancel:admin:${order.id}`,
      },
      { serviceClient: svc }
    ),
    sendOptionalOpsTelegram(
      gatewayFailed === true
        ? `CRITICAL: SLA Auto-cancel (${timeoutMins}m) Order ${order.order_number} (${kitchenName}) — Razorpay refund API FAILED. Check Admin Refunds.`
        : `Auto-cancelled (${timeoutMins}m SLA): Order ${order.order_number} at ${kitchenName}. Refund rail: ${railOutcome}.`
    ),
  ]);
}
