// src/server/domains/payments/razorpay-verify.service.ts
// Browser checkout callback HMAC-SHA256 verification and live gateway capture settlement.
import "server-only";

import { z } from "zod";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import { authorize } from "@/server/auth/authorize";
import {
  applyRazorpayPaymentVerifiedRpc,
  getOrderByIdWithItems,
  getPaymentByRazorpayOrderId,
  getSubscriptionDetailById,
  recordRazorpayAttemptFailure,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { scheduleAfterTask } from "@/server/domains/notifications/after-flush";
import { notifyRazorpayPaymentConfirmed } from "@/server/domains/payments/razorpay-notifications";
import { fetchRazorpayPaymentById } from "@/server/integrations/payments/razorpay.adapter";
import { verifyRazorpayCheckoutSignature } from "@/server/integrations/payments/razorpay.crypto";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface VerifyRazorpayClientResult {
  readonly verified: boolean;
  readonly alreadyProcessed?: boolean | undefined;
  readonly pendingCapture?: boolean | undefined;
  readonly pendingWebhook?: boolean | undefined;
  readonly redirectUrl: string;
}

const verifyCheckoutSchema = z.object({
  razorpayOrderId: z.string().trim().min(4).max(120),
  razorpayPaymentId: z.string().trim().min(4).max(120),
  razorpaySignature: z.string().trim().min(16).max(256),
});

/**
 * Verifies a browser Razorpay Checkout completion callback via HMAC-SHA256 + live gateway lookup,
 * confirms caller ownership, and calls `apply_razorpay_payment_verified` atomically.
 */
export async function verifyCallerRazorpayPayment(
  input: unknown,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<VerifyRazorpayClientResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `payments:rzp_verify:user:${actor.userId}`, limit: 20, windowSeconds: 300 },
    "Too many payment verification requests. Please wait a moment."
  );

  const parsed = verifyCheckoutSchema.parse(input);
  const validSig = verifyRazorpayCheckoutSignature({
    razorpayOrderId: parsed.razorpayOrderId,
    razorpayPaymentId: parsed.razorpayPaymentId,
    signature: parsed.razorpaySignature,
  });
  if (!validSig) {
    throw new AppError("FORBIDDEN", "Invalid Razorpay payment signature.");
  }

  const svc = serviceClient ?? createServiceRoleClient();
  const payment = await getPaymentByRazorpayOrderId(svc, parsed.razorpayOrderId);
  if (!payment) {
    throw new AppError("NOT_FOUND", "Matching payment record was not found.");
  }

  const redirectUrl = payment.order_id
    ? routes.customer.orderDetail(payment.order_id)
    : routes.customer.subscriptionDetail(payment.subscription_id ?? "");

  let expectedAmountPaise = payment.amount_paise;
  let orderStatus: string | null = null;
  let subStatus: string | null = null;

  if (payment.order_id) {
    const order = await getOrderByIdWithItems(db, payment.order_id);
    if (!order || order.customer_id !== actor.userId) {
      throw new AppError("FORBIDDEN", "You do not have access to verify this payment.");
    }
    orderStatus = order.status ?? null;
    if (typeof order.grand_total_paise === "number") {
      expectedAmountPaise = Math.max(
        0,
        order.grand_total_paise - (order.wallet_applied_paise ?? 0)
      );
    }
  } else if (payment.subscription_id) {
    const sub = await getSubscriptionDetailById(db, payment.subscription_id);
    if (!sub || sub.customer_id !== actor.userId) {
      throw new AppError("FORBIDDEN", "You do not have access to verify this payment.");
    }
    subStatus = sub.status ?? null;
    if (typeof sub.total_paise === "number") {
      expectedAmountPaise = sub.total_paise;
    }
  }

  // Webhook may beat browser verification callback: short-circuit idempotently BEFORE status transition checks.
  if (payment.status === "verified") {
    if (payment.razorpay_payment_id === parsed.razorpayPaymentId) {
      return { verified: true, alreadyProcessed: true, redirectUrl };
    }
    throw new AppError(
      "INVALID_STATE_TRANSITION",
      "This payment is already settled under a different transaction reference."
    );
  }

  if (orderStatus && orderStatus !== "awaiting_payment") {
    throw new AppError("INVALID_STATE_TRANSITION", "Order is no longer awaiting payment.");
  }
  if (subStatus && subStatus !== "awaiting_payment" && subStatus !== "payment_submitted") {
    throw new AppError("INVALID_STATE_TRANSITION", "Subscription is no longer awaiting payment.");
  }

  const gatewayPayment = await fetchRazorpayPaymentById(parsed.razorpayPaymentId);
  if (
    gatewayPayment.id !== parsed.razorpayPaymentId ||
    gatewayPayment.order_id !== parsed.razorpayOrderId
  ) {
    throw new AppError("VALIDATION_ERROR", "Razorpay payment does not match this order.");
  }

  if (gatewayPayment.status !== "captured" && gatewayPayment.status !== "authorized") {
    const reason =
      gatewayPayment.error_description ??
      `Payment not completed (status: ${gatewayPayment.status}) — retry or switch payment method.`;
    await recordRazorpayAttemptFailure(svc, {
      razorpayOrderId: parsed.razorpayOrderId,
      reason,
    }).catch(() => undefined);
    throw new AppError("CONFLICT", "Payment not completed — retry or switch payment method.", {
      httpStatus: 402,
      gatewayStatus: gatewayPayment.status,
    });
  }

  if (
    gatewayPayment.currency.toUpperCase() !== "INR" ||
    gatewayPayment.amount !== payment.amount_paise ||
    gatewayPayment.amount !== expectedAmountPaise
  ) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Payment currency or captured amount mismatch — contact support if debited."
    );
  }

  if (gatewayPayment.status === "authorized") {
    return { verified: false, alreadyProcessed: false, pendingCapture: true, redirectUrl };
  }

  const rpcRes = await applyRazorpayPaymentVerifiedRpc(svc, {
    razorpayOrderId: parsed.razorpayOrderId,
    razorpayPaymentId: gatewayPayment.id,
    amountPaise: gatewayPayment.amount,
    currency: gatewayPayment.currency,
    gatewayFeePaise: gatewayPayment.fee ?? 0,
    gatewayTaxPaise: gatewayPayment.tax ?? 0,
  });

  if (rpcRes.applied) {
    scheduleAfterTask(async () => {
      await notifyRazorpayPaymentConfirmed(rpcRes, svc);
    });
  }

  return { verified: true, alreadyProcessed: rpcRes.alreadyProcessed, redirectUrl };
}
