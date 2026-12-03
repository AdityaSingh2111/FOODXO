// src/server/data/repositories/refunds-gateway.repo.ts
// Typed repository for unified Razorpay/Manual UPI refund queues and gateway refund persistence.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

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
      "*, orders(id, order_number, status, kitchen_id), payments(id, payment_method, submitted_utr, razorpay_payment_id, amount_paise)"
    )
    .or("status.in.(requested,approved),provider_refund_status.in.(pending,failed)")
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) throw mapPostgresError(error, "Unable to list unified refund queue.");
  const refundRows = rows ?? [];
  if (refundRows.length === 0) return [];

  const paymentIds = [...new Set(refundRows.map((r) => r.payment_id))];
  const subIds = [
    ...new Set(refundRows.flatMap((r) => (r.subscription_id ? [r.subscription_id] : []))),
  ];

  const [sibRes, subsRes] = await Promise.all([
    client
      .from("refunds")
      .select("id, payment_id, amount_paise, status")
      .in("payment_id", paymentIds)
      .neq("status", "rejected"),
    subIds.length > 0
      ? client.from("tiffin_subscriptions").select("id, subscription_number").in("id", subIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (sibRes.error)
    throw mapPostgresError(sibRes.error, "Unable to compute refunded balance capacity.");
  if (subsRes.error)
    throw mapPostgresError(subsRes.error, "Unable to load subscription refund labels.");

  const usedByPayment = new Map<string, number>();
  for (const s of sibRes.data ?? []) {
    usedByPayment.set(s.payment_id, (usedByPayment.get(s.payment_id) ?? 0) + s.amount_paise);
  }
  const subNumById = new Map<string, string>();
  for (const sub of subsRes.data ?? []) {
    subNumById.set(sub.id, sub.subscription_number);
  }

  return refundRows.flatMap((row) => {
    const isSub = row.subscription_id !== null && row.order_id === null;
    const targetId = isSub ? row.subscription_id : row.order_id;
    if (!targetId) return [];

    const paidAmountPaise = row.payments?.amount_paise ?? row.amount_paise;
    const totalUsedIncludingThis = usedByPayment.get(row.payment_id) ?? row.amount_paise;
    const alreadyRefundedPaise = Math.max(0, totalUsedIncludingThis - row.amount_paise);
    const refundableRemainingPaise = Math.max(0, paidAmountPaise - totalUsedIncludingThis);
    const targetNumber = isSub
      ? (subNumById.get(targetId) ?? targetId.slice(0, 8))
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

/** Creates and approves a refund row via service role (`requested -> approved`). */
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
  const { data: existing, error: exErr } = await svc
    .from("refunds")
    .select("*")
    .eq("idempotency_key", input.idempotencyKey)
    .maybeSingle();
  if (exErr) throw mapPostgresError(exErr, "Unable to inspect refund idempotency key.");

  let targetRow = existing;
  if (!targetRow) {
    const { data: inserted, error: insErr } = await svc
      .from("refunds")
      .insert({
        order_id: input.targetType === "order" ? input.targetId : null,
        subscription_id: input.targetType === "subscription" ? input.targetId : null,
        payment_id: input.paymentId,
        amount_paise: input.amountPaise,
        reason_code: input.reasonCode,
        reason_note: input.reasonNote,
        status: "requested",
        idempotency_key: input.idempotencyKey,
        requested_by: input.adminId,
      })
      .select("*")
      .single();
    if (insErr) throw mapPostgresError(insErr, "Unable to create refund record.");
    targetRow = inserted;
  }

  if (targetRow.status === "requested") {
    const { data: approved, error: appErr } = await svc
      .from("refunds")
      .update({
        status: "approved",
        approved_by: input.adminId,
        approved_at: new Date().toISOString(),
        ...(input.adminNotes ? { admin_notes: input.adminNotes } : {}),
      })
      .eq("id", targetRow.id)
      .select("*")
      .single();
    if (appErr) throw mapPostgresError(appErr, "Unable to approve refund record.");
    return approved;
  }
  return targetRow;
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
