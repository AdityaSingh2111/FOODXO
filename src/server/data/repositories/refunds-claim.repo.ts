// src/server/data/repositories/refunds-claim.repo.ts
// Atomic gateway-execution claim locks and requested subscription refund inserts.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Atomically claims an unexecuted gateway refund row (`initiating`) so concurrent workers cannot double-call Razorpay. */
export async function claimGatewayRefundAttempt(
  svc: TypedSupabaseClient,
  refundId: string
): Promise<Tables<"refunds"> | null> {
  const { data, error } = await svc
    .from("refunds")
    .update({ provider_refund_status: "initiating" })
    .eq("id", refundId)
    .in("status", ["requested", "approved"])
    .is("provider_refund_id", null)
    .or("provider_refund_status.is.null,provider_refund_status.eq.failed")
    .select("*")
    .maybeSingle();

  if (error) throw mapPostgresError(error, "Unable to lock refund record for gateway execution.");
  return data;
}

/** Reloads a single `public.refunds` row by ID via service role. */
export async function reloadRefundById(
  svc: TypedSupabaseClient,
  refundId: string
): Promise<Tables<"refunds"> | null> {
  const { data, error } = await svc.from("refunds").select("*").eq("id", refundId).maybeSingle();

  if (error) throw mapPostgresError(error, "Unable to reload refund record.");
  return data;
}

/** Idempotently queues a `requested` Manual UPI refund record for a cancelled tiffin subscription. */
export async function createRequestedSubscriptionRefundRow(
  svc: TypedSupabaseClient,
  input: {
    readonly subscriptionId: string;
    readonly paymentId: string;
    readonly amountPaise: number;
    readonly requestedBy: string;
    readonly reasonCode: string;
    readonly reasonNote: string;
    readonly idempotencyKey: string;
  }
): Promise<Tables<"refunds">> {
  const { data: existing, error: exErr } = await svc
    .from("refunds")
    .select("*")
    .eq("idempotency_key", input.idempotencyKey)
    .maybeSingle();

  if (exErr) throw mapPostgresError(exErr, "Unable to verify subscription refund idempotency.");
  if (existing) return existing;

  const { data: inserted, error: insErr } = await svc
    .from("refunds")
    .insert({
      order_id: null,
      subscription_id: input.subscriptionId,
      payment_id: input.paymentId,
      amount_paise: input.amountPaise,
      reason_code: input.reasonCode,
      reason_note: input.reasonNote,
      status: "requested",
      idempotency_key: input.idempotencyKey,
      requested_by: input.requestedBy,
    })
    .select("*")
    .single();

  if (insErr) throw mapPostgresError(insErr, "Unable to queue Manual UPI subscription refund.");
  return inserted;
}
