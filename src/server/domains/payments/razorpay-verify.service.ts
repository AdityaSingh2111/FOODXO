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
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { scheduleAfterTask } from "@/server/domains/notifications/after-flush";
import { notifyRazorpayPaymentConfirmed } from "@/server/domains/payments/razorpay-notifications";
import { fetchRazorpayOrderPayments } from "@/server/integrations/payments/razorpay.adapter";
import { verifyRazorpayCheckoutSignature } from "@/server/integrations/payments/razorpay.crypto";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface VerifyRazorpayClientResult {
  readonly verified: boolean;
  readonly alreadyProcessed?: boolean | undefined;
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

  if (payment.order_id) {
    const order = await getOrderByIdWithItems(db, payment.order_id);
    if (!order || order.customer_id !== actor.userId) {
      throw new AppError("FORBIDDEN", "You do not have access to verify this payment.");
    }
  } else if (payment.subscription_id) {
    const sub = await getSubscriptionDetailById(db, payment.subscription_id);
    if (!sub || sub.customer_id !== actor.userId) {
      throw new AppError("FORBIDDEN", "You do not have access to verify this payment.");
    }
  }

  if (payment.status === "verified" && payment.razorpay_payment_id === parsed.razorpayPaymentId) {
    return { verified: true, alreadyProcessed: true, redirectUrl };
  }

  const gatewayPayments = await fetchRazorpayOrderPayments(parsed.razorpayOrderId);
  const matched = gatewayPayments.find(
    (item) => item.id === parsed.razorpayPaymentId && item.status === "captured"
  );
  if (!matched) {
    return { verified: false, pendingWebhook: true, redirectUrl };
  }

  const rpcRes = await applyRazorpayPaymentVerifiedRpc(svc, {
    razorpayOrderId: parsed.razorpayOrderId,
    razorpayPaymentId: matched.id,
    amountPaise: matched.amount,
    currency: matched.currency,
    gatewayFeePaise: matched.fee ?? 0,
    gatewayTaxPaise: matched.tax ?? 0,
  });

  if (rpcRes.applied) {
    scheduleAfterTask(async () => {
      await notifyRazorpayPaymentConfirmed(rpcRes, svc);
    });
  }

  return { verified: true, alreadyProcessed: rpcRes.alreadyProcessed, redirectUrl };
}

