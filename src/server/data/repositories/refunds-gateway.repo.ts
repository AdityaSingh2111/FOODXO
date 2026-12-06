// src/server/data/repositories/refunds-gateway.repo.ts
// Typed repository for unified Razorpay/Manual UPI refund queues and gateway refund persistence.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";
import { invokePostgresRpc } from "@/server/data/rpc-client";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const refundRowRpcSchema = z.object({
  id: z.string().uuid(),
  order_id: z.string().nullable(),
  subscription_id: z.string().nullable(),
  payment_id: z.string().uuid(),
  amount_paise: z.number(),
  reason_code: z.string(),
  reason_note: z.string(),
  status: z.enum(["requested", "approved", "processed", "rejected"]),
  refund_destination: z.string(),
  idempotency_key: z.string(),
  requested_by: z.string(),
  approved_by: z.string().nullable(),
  approved_at: z.string().nullable(),
  processed_by: z.string().nullable(),
  processed_at: z.string().nullable(),
  external_refund_reference: z.string().nullable(),
  provider_refund_id: z.string().nullable(),
  provider_refund_status: z.string().nullable(),
  failure_reason: z.string().nullable(),
  admin_notes: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
});

export type RefundPaymentRail = "manual_upi" | "razorpay";

export interface UnifiedRefundQueueRow {
  readonly id: string;
  readonly targetType: "order" | "subscription";
  readonly targetId: string;
  readonly targetNumber: string;
  readonly paymentId: string;
  readonly paymentRail: RefundPaymentRail;
  readonly paymentUtr: string | null;
  readonly razorpayPaymentId: string | null;
  readonly paidAmountPaise: number;
  readonly alreadyRefundedPaise: number;
  readonly refundableRemainingPaise: number;
  readonly amountPaise: number;
  readonly status: Tables<"refunds">["status"];
  readonly providerRefundId: string | null;
  readonly providerRefundStatus: string | null;
  readonly failureReason: string | null;
  readonly reasonCode: string;
  readonly reasonNote: string;
  readonly createdAt: string;
}

/** Lists pending/failed order and subscription refunds enriched with rail and remaining capacity. */
export async function listUnifiedAdminRefundQueue(
  client: TypedSupabaseClient,
  limit = 60
): Promise<UnifiedRefundQueueRow[]> {
  const { data: rows, error } = await client
    .from("refunds")
    .select(
      "*, orders(id, order_number, status, kitchen_id, grand_total_paise), payments(id, payment_method, submitted_utr, razorpay_payment_id, amount_paise)"
    )
    .or("status.in.(requested,approved),provider_refund_status.in.(pending,failed)")
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) throw mapPostgresError(error, "Unable to list unified refund queue.");
  const refundRows = rows ?? [];
  if (refundRows.length === 0) return [];

  const paymentIds = [...new Set(refundRows.map((r) => r.payment_id))];
  const orderIds = [...new Set(refundRows.flatMap((r) => (r.order_id ? [r.order_id] : [])))];
  const subIds = [
    ...new Set(refundRows.flatMap((r) => (r.subscription_id ? [r.subscription_id] : []))),
  ];

  const [sibRes, subsRes, revRes] = await Promise.all([
    client
      .from("refunds")
      .select("id, payment_id, amount_paise, status")
      .in("payment_id", paymentIds)
      .neq("status", "rejected"),
    subIds.length > 0
      ? client
          .from("tiffin_subscriptions")
          .select("id, subscription_number, total_paise")
          .in("id", subIds)
      : Promise.resolve({ data: [], error: null }),
    orderIds.length > 0
      ? client
          .from("wallet_transactions")
          .select("order_id, amount_paise")
          .in("order_id", orderIds)
          .eq("direction", "credit")
          .eq("source_type", "order_reversal")
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (sibRes.error)
    throw mapPostgresError(sibRes.error, "Unable to compute refunded balance capacity.");
  if (subsRes.error)
    throw mapPostgresError(subsRes.error, "Unable to load subscription refund labels.");
  if (revRes.error) throw mapPostgresError(revRes.error, "Unable to load wallet reversal amounts.");

  const usedByPayment = new Map<string, number>();
  for (const s of sibRes.data ?? []) {
    usedByPayment.set(s.payment_id, (usedByPayment.get(s.payment_id) ?? 0) + s.amount_paise);
  }
  const subInfoById = new Map<string, { readonly number: string; readonly totalPaise: number }>();
  for (const sub of subsRes.data ?? []) {
    subInfoById.set(sub.id, { number: sub.subscription_number, totalPaise: sub.total_paise });
  }
  const reversedByOrder = new Map<string, number>();
  for (const rev of revRes.data ?? []) {
    if (!rev.order_id) continue;
    reversedByOrder.set(rev.order_id, (reversedByOrder.get(rev.order_id) ?? 0) + rev.amount_paise);
  }

  return refundRows.flatMap((row) => {
    const isSub = row.subscription_id !== null && row.order_id === null;
    const targetId = isSub ? row.subscription_id : row.order_id;
    if (!targetId) return [];

    const cashPaid = row.payments?.amount_paise ?? row.amount_paise;
    const subInfo = isSub ? subInfoById.get(targetId) : undefined;
    const orderTotal =
      row.orders &&
      "grand_total_paise" in row.orders &&
      typeof row.orders.grand_total_paise === "number"
        ? row.orders.grand_total_paise
        : cashPaid;
    const grossCeiling = isSub
      ? Math.max(cashPaid, subInfo?.totalPaise ?? cashPaid)
      : Math.max(cashPaid, orderTotal);
    const reversedPaise = !isSub ? (reversedByOrder.get(targetId) ?? 0) : 0;
    const paidAmountPaise = Math.max(0, grossCeiling - reversedPaise);
    const totalUsedIncludingThis = usedByPayment.get(row.payment_id) ?? row.amount_paise;
    const alreadyRefundedPaise = Math.max(0, totalUsedIncludingThis - row.amount_paise);
    const refundableRemainingPaise = Math.max(0, paidAmountPaise - totalUsedIncludingThis);
    const targetNumber = isSub
      ? (subInfo?.number ?? targetId.slice(0, 8))
      : (row.orders?.order_number ?? targetId.slice(0, 8));

    return [
      {
        id: row.id,
        targetType: isSub ? "subscription" : "order",
        targetId,
        targetNumber,
        paymentId: row.payment_id,
        paymentRail: row.payments?.payment_method === "razorpay" ? "razorpay" : "manual_upi",
        paymentUtr: row.payments?.submitted_utr ?? null,
        razorpayPaymentId: row.payments?.razorpay_payment_id ?? null,
        paidAmountPaise,
        alreadyRefundedPaise,
        refundableRemainingPaise,
        amountPaise: row.amount_paise,
        status: row.status,
        providerRefundId: row.provider_refund_id,
        providerRefundStatus: row.provider_refund_status,
        failureReason: row.failure_reason,
        reasonCode: row.reason_code,
        reasonNote: row.reason_note,
        createdAt: row.created_at,
      },
    ];
  });
}

/** Atomically creates and approves a refund row with its balanced ledger journal via `service_role` RPC. */
export async function createAndApproveRefundRow(
  svc: TypedSupabaseClient,
  input: {
    readonly targetType: "order" | "subscription";
    readonly targetId: string;
    readonly paymentId: string;
    readonly amountPaise: number;
    readonly reasonCode: string;
    readonly reasonNote: string;
    readonly idempotencyKey: string;
    readonly adminId: string;
    readonly adminNotes?: string | undefined;
  }
): Promise<Tables<"refunds">> {
  const { data, error } = await invokePostgresRpc(svc, "rpc_create_and_approve_refund", {
    p_target_type: input.targetType,
    p_target_id: input.targetId,
    p_payment_id: input.paymentId,
    p_amount_paise: input.amountPaise,
    p_reason_code: input.reasonCode,
    p_reason_note: input.reasonNote,
    p_idempotency_key: input.idempotencyKey,
    p_admin_id: input.adminId,
    p_admin_notes: input.adminNotes ?? null,
  });

  if (error) throw mapPostgresError(error, "Unable to create and approve refund record.");
  return refundRowRpcSchema.parse(data);
}

/** Updates Razorpay gateway tracking fields on a `public.refunds` row. */
export async function updateRefundGatewayTracking(
  svc: TypedSupabaseClient,
  input: {
    readonly refundId: string;
    readonly providerRefundId?: string | null | undefined;
    readonly providerRefundStatus?: string | null | undefined;
    readonly failureReason?: string | null | undefined;
  }
): Promise<Tables<"refunds">> {
  const { data, error } = await svc
    .from("refunds")
    .update({
      ...(input.providerRefundId !== undefined
        ? { provider_refund_id: input.providerRefundId }
        : {}),
      ...(input.providerRefundStatus !== undefined
        ? { provider_refund_status: input.providerRefundStatus }
        : {}),
      ...(input.failureReason !== undefined ? { failure_reason: input.failureReason } : {}),
    })
    .eq("id", input.refundId)
    .select("*")
    .single();
  if (error) throw mapPostgresError(error, "Unable to update refund gateway tracking.");
  return data;
}
