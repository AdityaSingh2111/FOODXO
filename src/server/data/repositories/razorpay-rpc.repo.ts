// src/server/data/repositories/razorpay-rpc.repo.ts
// Service-role RPC invocations and reconciliation queries for Stage-2 Razorpay payments & refunds.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const applyPaymentVerifiedSchema = z.object({
  applied: z.boolean(),
  alreadyProcessed: z.boolean(),
  paymentId: z.string().optional(),
  targetType: z.enum(["order", "subscription"]).optional(),
  targetId: z.string().optional(),
  orderNumber: z.string().optional(),
  subscriptionNumber: z.string().optional(),
  invoiceNumber: z.string().nullable().optional(),
  kitchenId: z.string().optional(),
  customerId: z.string().optional(),
  journalId: z.string().optional(),
});

const applyRefundProcessedSchema = z.object({
  applied: z.boolean(),
  alreadyProcessed: z.boolean().optional(),
  reason: z.string().optional(),
  refundId: z.string().optional(),
  status: z.string().optional(),
  targetType: z.enum(["order", "subscription"]).optional(),
  targetId: z.string().optional(),
  customerId: z.string().optional(),
  amountPaise: z.number().optional(),
});

export type ApplyRazorpayPaymentVerifiedResult = z.infer<typeof applyPaymentVerifiedSchema>;
export type ApplyRazorpayRefundProcessedResult = z.infer<typeof applyRefundProcessedSchema>;

/** Invokes atomic `apply_razorpay_payment_verified` RPC via service role. */
export async function applyRazorpayPaymentVerifiedRpc(
  client: TypedSupabaseClient,
  input: {
    readonly razorpayOrderId: string;
    readonly razorpayPaymentId: string;
    readonly amountPaise: number;
    readonly currency: string;
    readonly gatewayFeePaise?: number | undefined;
    readonly gatewayTaxPaise?: number | undefined;
    readonly eventId?: string | undefined;
  }
): Promise<ApplyRazorpayPaymentVerifiedResult> {
  const { data, error } = await client.rpc("apply_razorpay_payment_verified", {
    p_razorpay_order_id: input.razorpayOrderId,
    p_razorpay_payment_id: input.razorpayPaymentId,
    p_amount_paise: input.amountPaise,
    p_currency: input.currency,
    p_gateway_fee_paise: input.gatewayFeePaise ?? 0,
    p_gateway_tax_paise: input.gatewayTaxPaise ?? 0,
    ...(input.eventId ? { p_event_id: input.eventId } : {}),
  });

  if (error) throw mapPostgresError(error, "Unable to apply verified Razorpay payment.");
  return applyPaymentVerifiedSchema.parse(data);
}

/** Invokes atomic `apply_razorpay_refund_processed` RPC via service role. */
export async function applyRazorpayRefundProcessedRpc(
  client: TypedSupabaseClient,
  input: {
    readonly razorpayPaymentId: string;
    readonly razorpayRefundId: string;
    readonly amountPaise: number;
    readonly status: "processed" | "failed";
  }
): Promise<ApplyRazorpayRefundProcessedResult> {
  const { data, error } = await client.rpc("apply_razorpay_refund_processed", {
    p_razorpay_payment_id: input.razorpayPaymentId,
    p_razorpay_refund_id: input.razorpayRefundId,
    p_amount_paise: input.amountPaise,
    p_status: input.status,
  });

  if (error) throw mapPostgresError(error, "Unable to reconcile Razorpay refund.");
  return applyRefundProcessedSchema.parse(data);
}

/** Lists pending Razorpay payments in bounded order + subscription slices to avoid starvation. */
export async function listStalePendingRazorpayPayments(
  client: TypedSupabaseClient,
  input: {
    readonly minAgeMinutes?: number | undefined;
    readonly maxAgeHours?: number | undefined;
    readonly limit?: number | undefined;
  } = {}
): Promise<Tables<"payments">[]> {
  const nowMs = Date.now();
  const minMs = (input.minAgeMinutes ?? 5) * 60_000;
  const maxMs = (input.maxAgeHours ?? 24) * 3_600_000;
  const maxCreatedIso = new Date(nowMs - minMs).toISOString();
  const minCreatedIso = new Date(nowMs - maxMs).toISOString();
  const totalLimit = Math.min(25, Math.max(1, input.limit ?? 25));
  const orderSliceLimit = Math.max(1, Math.ceil(totalLimit * 0.6));

  const { data: orderRows, error: ordErr } = await client
    .from("payments")
    .select("*")
    .eq("payment_method", "razorpay")
    .in("status", ["initiated", "submitted"])
    .not("razorpay_order_id", "is", null)
    .not("order_id", "is", null)
    .gte("created_at", minCreatedIso)
    .lte("created_at", maxCreatedIso)
    .order("created_at", { ascending: true })
    .limit(orderSliceLimit);

  if (ordErr) throw mapPostgresError(ordErr, "Unable to list pending Razorpay order payments.");
  const orders = orderRows ?? [];
  const remainingSlots = totalLimit - orders.length;
  if (remainingSlots <= 0) return orders;

  const { data: subRows, error: subErr } = await client
    .from("payments")
    .select("*")
    .eq("payment_method", "razorpay")
    .in("status", ["initiated", "submitted"])
    .not("razorpay_order_id", "is", null)
    .not("subscription_id", "is", null)
    .gte("created_at", minCreatedIso)
    .lte("created_at", maxCreatedIso)
    .order("created_at", { ascending: false })
    .limit(remainingSlots);

  if (subErr)
    throw mapPostgresError(subErr, "Unable to list pending Razorpay subscription payments.");
  return [...orders, ...(subRows ?? [])];
}
