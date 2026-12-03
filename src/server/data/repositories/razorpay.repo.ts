// src/server/data/repositories/razorpay.repo.ts
// Typed repository for Razorpay order/subscription payment record initiation and failure logging.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Marks an awaiting-payment order row with Razorpay gateway metadata cleanly. */
export async function attachRazorpayOrderToOrderPayment(
  client: TypedSupabaseClient,
  input: {
    readonly paymentId: string;
    readonly razorpayOrderId: string;
  }
): Promise<Tables<"payments">> {
  const { data, error } = await client
    .from("payments")
    .update({
      method_type: "gateway",
      payment_method: "razorpay",
      razorpay_order_id: input.razorpayOrderId,
      provider_reference: input.razorpayOrderId,
      failure_reason: null,
    })
    .eq("id", input.paymentId)
    .in("status", ["initiated", "rejected"])
    .select("*")
    .single();

  if (error) throw mapPostgresError(error, "Unable to attach Razorpay order to payment.");
  return data;
}

/** Switches an unverified `initiated` / `rejected` payment back to Stage-1 Manual UPI fallback. */
export async function switchOrderPaymentToManualUpiRepo(
  client: TypedSupabaseClient,
  paymentId: string
): Promise<Tables<"payments">> {
  const { data, error } = await client
    .from("payments")
    .update({
      method_type: "manual_upi",
      payment_method: "manual_upi",
      status: "initiated",
      failure_reason: null,
    })
    .eq("id", paymentId)
    .in("status", ["initiated", "rejected"])
    .select("*")
    .single();

  if (error) throw mapPostgresError(error, "Unable to switch payment back to Manual UPI.");
  return data;
}

/** Ensures a payment row exists for an awaiting_payment subscription and attaches `razorpayOrderId`. */
export async function upsertRazorpayPaymentForSubscription(
  client: TypedSupabaseClient,
  input: {
    readonly subscriptionId: string;
    readonly amountPaise: number;
    readonly razorpayOrderId: string;
  }
): Promise<Tables<"payments">> {
  const { data: existing, error: selErr } = await client
    .from("payments")
    .select("*")
    .eq("subscription_id", input.subscriptionId)
    .in("status", ["initiated", "submitted", "under_review"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (selErr) throw mapPostgresError(selErr, "Unable to inspect subscription payment record.");

  let paymentRow: Tables<"payments">;
  if (existing) {
    const { data, error } = await client
      .from("payments")
      .update({
        method_type: "gateway",
        payment_method: "razorpay",
        amount_paise: input.amountPaise,
        razorpay_order_id: input.razorpayOrderId,
        provider_reference: input.razorpayOrderId,
        failure_reason: null,
      })
      .eq("id", existing.id)
      .select("*")
      .single();

    if (error) throw mapPostgresError(error, "Unable to update Razorpay subscription payment.");
    paymentRow = data;
  } else {
    const { data, error } = await client
      .from("payments")
      .insert({
        order_id: null,
        subscription_id: input.subscriptionId,
        method_type: "gateway",
        payment_method: "razorpay",
        status: "initiated",
        amount_paise: input.amountPaise,
        razorpay_order_id: input.razorpayOrderId,
        provider_reference: input.razorpayOrderId,
      })
      .select("*")
      .single();

    if (error) throw mapPostgresError(error, "Unable to create Razorpay subscription payment.");
    paymentRow = data;
  }

  const { error: subErr } = await client
    .from("tiffin_subscriptions")
    .update({
      payment_method: "razorpay",
      razorpay_order_id: input.razorpayOrderId,
    })
    .eq("id", input.subscriptionId);

  if (subErr) throw mapPostgresError(subErr, "Unable to store Razorpay order on subscription.");
  return paymentRow;
}

/** Fetches the payment record linked to `razorpayOrderId`, or `null`. */
export async function getPaymentByRazorpayOrderId(
  client: TypedSupabaseClient,
  razorpayOrderId: string
): Promise<Tables<"payments"> | null> {
  const { data, error } = await client
    .from("payments")
    .select("*")
    .eq("razorpay_order_id", razorpayOrderId)
    .maybeSingle();

  if (error) throw mapPostgresError(error, "Unable to fetch payment by Razorpay order ID.");
  return data;
}

/** Logs a failed Razorpay attempt cleanly without prematurely cancelling retryable orders. */
export async function recordRazorpayAttemptFailure(
  client: TypedSupabaseClient,
  input: { readonly razorpayOrderId: string; readonly reason: string }
): Promise<void> {
  const safeReason = input.reason.trim().slice(0, 300) || "Payment attempt failed at gateway.";
  const { error } = await client
    .from("payments")
    .update({
      failure_reason: safeReason,
      verification_note: safeReason,
    })
    .eq("razorpay_order_id", input.razorpayOrderId)
    .in("status", ["initiated", "submitted"]);

  if (error) throw mapPostgresError(error, "Unable to log failed gateway attempt.");
}
