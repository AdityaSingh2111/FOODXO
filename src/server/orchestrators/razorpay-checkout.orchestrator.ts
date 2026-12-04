// src/server/orchestrators/razorpay-checkout.orchestrator.ts
// Cross-domain orchestrator coordinating server-computed single-order and subscription Razorpay checkouts.
import "server-only";

import { z } from "zod";

import { uuidSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import {
  createGatewayOrderForExistingOrder,
  createGatewayOrderForSubscription,
} from "@/server/domains/payments/razorpay-checkout.service";
import { createCustomerSubscription } from "@/server/domains/subscriptions/subscriptions.service";
import { placeManualUpiOrder } from "@/server/orchestrators/checkout.orchestrator";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";
import type { RazorpayLaunchPayload } from "@/server/domains/payments/razorpay-checkout.service";

const existingSubscriptionGatewaySchema = z.object({
  subscriptionId: uuidSchema,
});

/**
 * Reserves stock, computes server-authoritative INR paise totals, creates a persistent order,
 * and issues a matching Razorpay Order ID ready for lazy Standard Checkout modal launch.
 */
export async function initiateRazorpayOrderCheckout(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<RazorpayLaunchPayload> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ client: db });

  const placed = await placeManualUpiOrder(input, db);
  if (placed.orderPlacedImmediately) {
    return {
      settledByWallet: true,
      paymentId: placed.payment_id,
      targetType: "order",
      targetId: placed.order_id,
      referenceNumber: placed.order_number,
      razorpayOrderId: "",
      amountPaise: 0,
      currency: "INR",
      keyId: "",
      prefill: { name: "Customer" },
    };
  }
  return createGatewayOrderForExistingOrder(placed.order_id, db);
}

/**
 * Initiates a Razorpay order either for an existing awaiting-payment subscription (`subscriptionId`)
 * or by creating a new subscription cleanly using server plan pricing first.
 */
export async function initiateRazorpaySubscriptionCheckout(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<RazorpayLaunchPayload> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ client: db });

  const existing = existingSubscriptionGatewaySchema.safeParse(input);
  if (existing.success) {
    return createGatewayOrderForSubscription(existing.data.subscriptionId, db);
  }

  const created = await createCustomerSubscription(input, db);
  return createGatewayOrderForSubscription(created.subscription_id, db);
}
