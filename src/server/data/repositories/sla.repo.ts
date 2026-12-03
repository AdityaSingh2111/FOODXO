// src/server/data/repositories/sla.repo.ts
// Service-role repository queries and atomic RPCs for Chef acceptance SLA escalation & auto-cancellation.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface OverduePlacedOrderRow {
  readonly id: string;
  readonly order_number: string;
  readonly customer_id: string;
  readonly kitchen_id: string;
  readonly placed_at: string | null;
  readonly created_at: string;
  readonly chef_sla_escalated_at: string | null;
  readonly kitchens: {
    readonly display_name: string;
    readonly owner_profile_id: string;
  } | null;
}

const systemCancelResultSchema = z.object({
  cancelled: z.boolean(),
  order_id: z.string().optional(),
  order_number: z.string().optional(),
  customer_id: z.string().optional(),
  kitchen_id: z.string().optional(),
  reason: z.string().optional(),
});

export type SystemCancelOrderResult = z.infer<typeof systemCancelResultSchema>;

/** Lists bounded `placed` orders whose age has crossed the escalation cutoff, oldest first. */
export async function listOverduePlacedOrdersForSlaRepo(
  svc: TypedSupabaseClient,
  escalationCutoffIso: string,
  limit = 30
): Promise<OverduePlacedOrderRow[]> {
  const safeLimit = Math.max(1, Math.min(limit, 50));
  const { data, error } = await svc
    .from("orders")
    .select(
      "id, order_number, customer_id, kitchen_id, placed_at, created_at, chef_sla_escalated_at, kitchens(display_name, owner_profile_id)"
    )
    .eq("status", "placed")
    .or(
      `placed_at.lte.${escalationCutoffIso},and(placed_at.is.null,created_at.lte.${escalationCutoffIso})`
    )
    .order("created_at", { ascending: true })
    .limit(safeLimit);

  if (error) {
    throw mapPostgresError(error, "Unable to query placed orders for SLA enforcement.");
  }

  return data ?? [];
}

/** Atomically claims 10m SLA escalation ownership so concurrent cron runs never double-alert. */
export async function claimOrderSlaEscalationRepo(
  svc: TypedSupabaseClient,
  orderId: string
): Promise<boolean> {
  const { data, error } = await svc
    .from("orders")
    .update({ chef_sla_escalated_at: new Date().toISOString() })
    .eq("id", orderId)
    .eq("status", "placed")
    .is("chef_sla_escalated_at", null)
    .select("id")
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to record order SLA escalation timestamp.");
  }

  return data !== null;
}

/** Invokes `rpc_system_cancel_unaccepted_order` to cancel placed orders and release stock atomically. */
export async function systemCancelUnacceptedOrderRepo(
  svc: TypedSupabaseClient,
  orderId: string,
  reason: string
): Promise<SystemCancelOrderResult> {
  const { data, error } = await svc.rpc("rpc_system_cancel_unaccepted_order", {
    p_order_id: orderId,
    p_reason: reason,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to auto-cancel timed-out order.");
  }

  return systemCancelResultSchema.parse(data);
}

/** Idempotently records a `requested` refund entry when Manual UPI SLA auto-cancellation occurs. */
export async function createRequestedRefundRowRepo(
  svc: TypedSupabaseClient,
  input: {
    readonly orderId: string;
    readonly paymentId: string;
    readonly amountPaise: number;
    readonly requestedBy: string;
    readonly reasonNote: string;
    readonly idempotencyKey: string;
  }
): Promise<Tables<"refunds">> {
  const { data: existing, error: exErr } = await svc
    .from("refunds")
    .select("*")
    .eq("idempotency_key", input.idempotencyKey)
    .maybeSingle();

  if (exErr) {
    throw mapPostgresError(exErr, "Unable to verify SLA refund idempotency.");
  }
  if (existing) {
    return existing;
  }

  const { data: inserted, error: insErr } = await svc
    .from("refunds")
    .insert({
      order_id: input.orderId,
      payment_id: input.paymentId,
      amount_paise: input.amountPaise,
      reason_code: "chef_rejected",
      reason_note: input.reasonNote,
      status: "requested",
      idempotency_key: input.idempotencyKey,
      requested_by: input.requestedBy,
    })
    .select("*")
    .single();

  if (insErr) {
    throw mapPostgresError(insErr, "Unable to queue Manual UPI refund for timed-out order.");
  }

  return inserted;
}
