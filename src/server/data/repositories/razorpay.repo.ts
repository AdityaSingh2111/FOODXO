// src/server/data/repositories/razorpay.repo.ts
// Typed repository for Razorpay order/subscription payment record initiation and failure logging.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Atomically attaches a Razorpay order ID if unassigned, or re-reads the concurrent winner cleanly. */
export async function attachRazorpayOrderToOrderPayment(
  client: TypedSupabaseClient,
  input: {
    readonly paymentId: string;
    readonly razorpayOrderId: string;
  }
): Promise<Tables<"payments">> {
  const { data: claimed, error: claimErr } = await client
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
    .is("razorpay_order_id", null)
    .select("*")
    .maybeSingle();

  if (claimErr) throw mapPostgresError(claimErr, "Unable to attach Razorpay order to payment.");
  if (claimed) return claimed;

  // Another concurrent request won or row was already assigned; preserve winning gateway order ID.
  const { data: existing, error: readErr } = await client
    .from("payments")
    .select("*")
    .eq("id", input.paymentId)
    .single();

  if (readErr) throw mapPostgresError(readErr, "Unable to inspect existing Razorpay payment.");
  if (existing.status !== "initiated" && existing.status !== "rejected") {
    throw new AppError("CONFLICT", "Payment is already verified or submitted.");
  }

  if (existing.razorpay_order_id) {
    if (existing.payment_method !== "razorpay" || existing.method_type !== "gateway") {
      const { data: switched, error: swErr } = await client
        .from("payments")
        .update({
          method_type: "gateway",
          payment_method: "razorpay",
          provider_reference: existing.razorpay_order_id,
          failure_reason: null,
        })
        .eq("id", existing.id)
        .eq("razorpay_order_id", existing.razorpay_order_id)
        .select("*")
        .single();
      if (swErr) throw mapPostgresError(swErr, "Unable to resume existing Razorpay payment.");
      return switched;
    }
    return existing;
  }

  throw new AppError("CONFLICT", "Unable to reserve Razorpay order on payment.");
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
    if (existing.razorpay_order_id) {
      const { data: updated, error: updErr } = await client
        .from("payments")
        .update({
          method_type: "gateway",
          payment_method: "razorpay",
          amount_paise: input.amountPaise,
          provider_reference: existing.razorpay_order_id,
          failure_reason: null,
        })
        .eq("id", existing.id)
        .eq("razorpay_order_id", existing.razorpay_order_id)
        .select("*")
        .single();
      if (updErr) throw mapPostgresError(updErr, "Unable to update Razorpay subscription payment.");
      paymentRow = updated;
    } else {
      const { data: claimed, error: claimErr } = await client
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
        .is("razorpay_order_id", null)
        .select("*")
        .maybeSingle();

      if (claimErr)
        throw mapPostgresError(claimErr, "Unable to update Razorpay subscription payment.");
      if (claimed) {
        paymentRow = claimed;
      } else {
        const { data: winner, error: winErr } = await client
          .from("payments")
          .select("*")
          .eq("id", existing.id)
          .single();
        if (winErr)
          throw mapPostgresError(winErr, "Unable to reload Razorpay subscription payment.");
        paymentRow = winner;
      }
    }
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

  const winningOrderId = paymentRow.razorpay_order_id ?? input.razorpayOrderId;
  const { error: subErr } = await client
    .from("tiffin_subscriptions")
    .update({
      payment_method: "razorpay",
      razorpay_order_id: winningOrderId,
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
