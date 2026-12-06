// src/server/domains/payments/razorpay-checkout.service.ts
// Gateway availability resolver and server-authoritative Razorpay order initiation.
import "server-only";

import { z } from "zod";

import { appConfig } from "@/config/app";
import { getClientEnv } from "@/config/env.client";
import { AppError } from "@/lib/errors/app-error";
import { authorize } from "@/server/auth/authorize";
import {
  attachRazorpayOrderToOrderPayment,
  getOrderByIdWithItems,
  getPaymentByOrderId,
  getSubscriptionDetailById,
  switchOrderPaymentToManualUpiRepo,
  upsertRazorpayPaymentForSubscription,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { createServiceRoleClient } from "@/server/data/supabase/service";
import { getPaymentRuntimeFlags } from "@/server/domains/operations/operations.service";
import {
  assertPaymentWindowActive,
  resolveCheckoutPrefill,
} from "@/server/domains/payments/razorpay-checkout.helpers";
import {
  createRazorpayOrder,
  isRazorpayConfigured,
} from "@/server/integrations/payments/razorpay.adapter";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface PaymentGatewayAvailability {
  readonly razorpayAvailable: boolean;
  readonly manualUpiAvailable: boolean;
  readonly keyId: string | null;
}

export interface RazorpayLaunchPayload {
  readonly settledByWallet?: boolean | undefined;
  readonly paymentId: string;
  readonly targetType: "order" | "subscription";
  readonly targetId: string;
  readonly referenceNumber: string;
  readonly razorpayOrderId: string;
  readonly amountPaise: number;
  readonly currency: "INR";
  readonly keyId: string;
  readonly prefill: {
    readonly name: string;
    readonly email?: string | undefined;
  };
}

/** Resolves gateway availability synchronously from preloaded payment runtime flags + env. */
export function resolvePaymentGatewayAvailability(flags: {
  readonly razorpayEnabled: boolean;
  readonly manualUpiFallbackEnabled: boolean;
}): PaymentGatewayAvailability {
  const keyId = getClientEnv().NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() || null;
  const razorpayAvailable = Boolean(
    appConfig.flags.enableAutomatedGateway &&
    isRazorpayConfigured() &&
    keyId &&
    flags.razorpayEnabled
  );

  return {
    razorpayAvailable,
    manualUpiAvailable: flags.manualUpiFallbackEnabled || !razorpayAvailable,
    keyId: razorpayAvailable ? keyId : null,
  };
}

/** Resolves active Stage-2 Razorpay & Stage-1 Manual UPI availability from env + runtime_configs. */
export async function getPaymentGatewayAvailability(
  client?: TypedSupabaseClient
): Promise<PaymentGatewayAvailability> {
  const flags = await getPaymentRuntimeFlags(client);
  return resolvePaymentGatewayAvailability(flags);
}

/** Creates or reuses an authoritative Razorpay order for an existing awaiting-payment single order. */
export async function createGatewayOrderForExistingOrder(
  orderId: string,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<RazorpayLaunchPayload> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const svc = serviceClient ?? createServiceRoleClient();
  const availability = await getPaymentGatewayAvailability(db);

  if (!availability.razorpayAvailable || !availability.keyId) {
    throw new AppError(
      "CONFLICT",
      "Automated UPI/Card payments are temporarily paused. Use Manual UPI fallback."
    );
  }

  const order = await getOrderByIdWithItems(db, z.string().uuid().parse(orderId));
  if (!order || order.customer_id !== actor.userId) {
    throw new AppError("NOT_FOUND", "Order not found for your account.");
  }
  if (order.status !== "awaiting_payment") {
    throw new AppError("INVALID_STATE_TRANSITION", "This order is no longer awaiting payment.");
  }

  const existingPayment = await getPaymentByOrderId(db, order.id);
  if (!existingPayment) {
    throw new AppError("NOT_FOUND", "Payment record not found for order.");
  }
  if (existingPayment.status === "verified" || existingPayment.status === "submitted") {
    throw new AppError("CONFLICT", "Payment is already verified or pending UTR review.");
  }
  assertPaymentWindowActive(existingPayment.expires_at);

  const netPayablePaise = Math.max(0, order.grand_total_paise - (order.wallet_applied_paise ?? 0));
  if (netPayablePaise <= 0) {
    throw new AppError(
      "INVALID_STATE_TRANSITION",
      "This order is already fully settled by platform wallet credits."
    );
  }

  const razorpayOrderId =
    existingPayment.razorpay_order_id ??
    (
      await createRazorpayOrder({
        amountPaise: netPayablePaise,
        receipt: order.order_number,
        notes: { target_type: "order", target_id: order.id, reference: order.order_number },
      })
    ).id;

  const updated = await attachRazorpayOrderToOrderPayment(svc, {
    paymentId: existingPayment.id,
    razorpayOrderId,
  });
  return {
    paymentId: updated.id,
    targetType: "order",
    targetId: order.id,
    referenceNumber: order.order_number,
    razorpayOrderId: updated.razorpay_order_id ?? razorpayOrderId,
    amountPaise: netPayablePaise,
    currency: "INR",
    keyId: availability.keyId,
    prefill: await resolveCheckoutPrefill(db, actor.fullName),
  };
}

/** Switches an unverified `initiated` / `rejected` order payment back to Manual UPI QR/UTR mode. */
export async function switchOrderToManualUpi(
  orderId: string,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<void> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const svc = serviceClient ?? createServiceRoleClient();
  const availability = await getPaymentGatewayAvailability(db);

  if (!availability.manualUpiAvailable) {
    throw new AppError("CONFLICT", "Manual UPI fallback is currently disabled.");
  }

  const order = await getOrderByIdWithItems(db, z.string().uuid().parse(orderId));
  if (!order || order.customer_id !== actor.userId || order.status !== "awaiting_payment") {
    throw new AppError("INVALID_STATE_TRANSITION", "Order is not eligible for Manual UPI switch.");
  }

  const payment = await getPaymentByOrderId(db, order.id);
  if (!payment || (payment.status !== "initiated" && payment.status !== "rejected")) {
    throw new AppError("CONFLICT", "Payment cannot switch to Manual UPI in its current state.");
  }

  await switchOrderPaymentToManualUpiRepo(svc, payment.id);
}

/** Creates or reuses an authoritative Razorpay order for an awaiting-payment tiffin subscription. */
export async function createGatewayOrderForSubscription(
  subscriptionId: string,
  client?: TypedSupabaseClient,
  serviceClient?: TypedSupabaseClient
): Promise<RazorpayLaunchPayload> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const svc = serviceClient ?? createServiceRoleClient();
  const availability = await getPaymentGatewayAvailability(db);

  if (!availability.razorpayAvailable || !availability.keyId) {
    throw new AppError(
      "CONFLICT",
      "Automated UPI/Card payments are temporarily paused. Use Manual UPI fallback."
    );
  }

  const sub = await getSubscriptionDetailById(db, z.string().uuid().parse(subscriptionId));
  if (!sub || sub.customer_id !== actor.userId) {
    throw new AppError("NOT_FOUND", "Subscription not found for your account.");
  }
  if (sub.status !== "awaiting_payment") {
    throw new AppError("INVALID_STATE_TRANSITION", "Subscription is not awaiting payment.");
  }

  const razorpayOrderId =
    sub.razorpay_order_id ??
    (
      await createRazorpayOrder({
        amountPaise: sub.total_paise,
        receipt: sub.subscription_number,
        notes: {
          target_type: "subscription",
          target_id: sub.id,
          reference: sub.subscription_number,
        },
      })
    ).id;

  const payment = await upsertRazorpayPaymentForSubscription(svc, {
    subscriptionId: sub.id,
    amountPaise: sub.total_paise,
    razorpayOrderId,
  });
  assertPaymentWindowActive(payment.expires_at);
  return {
    paymentId: payment.id,
    targetType: "subscription",
    targetId: sub.id,
    referenceNumber: sub.subscription_number,
    razorpayOrderId: payment.razorpay_order_id ?? razorpayOrderId,
    amountPaise: sub.total_paise,
    currency: "INR",
    keyId: availability.keyId,
    prefill: await resolveCheckoutPrefill(db, actor.fullName),
  };
}
