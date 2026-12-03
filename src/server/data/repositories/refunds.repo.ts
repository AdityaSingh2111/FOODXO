// src/server/data/repositories/refunds.repo.ts
// Thin typed repository wrapping the manual 4-state refund workflow RPC and read queries.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type ManageManualRefundInput =
  | {
      readonly action: "request";
      readonly orderId: string;
      readonly amountPaise: number;
      readonly reasonCode: string;
      readonly reasonNote: string;
      readonly idempotencyKey: string;
    }
  | {
      readonly action: "approve";
      readonly refundId: string;
      readonly adminNotes?: string | undefined;
    }
  | {
      readonly action: "process";
      readonly refundId: string;
      readonly externalRefundReference: string;
      readonly adminNotes: string;
    }
  | {
      readonly action: "reject";
      readonly refundId: string;
      readonly adminNotes: string;
    };

const manageManualRefundSchema = z.object({
  refund_id: z.string(),
  order_id: z.string(),
  payment_id: z.string(),
  status: z.string(),
  amount_paise: z.number(),
  journal_id: z.string().nullable(),
  external_refund_reference: z.string().optional(),
  idempotent_replay: z.boolean().optional(),
});

export type ManageManualRefundResult = z.infer<typeof manageManualRefundSchema>;

/**
 * Invokes `rpc_manage_manual_refund` to create or transition a manual refund
 * strictly across `requested -> approved -> processed` or `requested -> rejected`.
 */
export async function manageManualRefund(
  client: TypedSupabaseClient,
  input: ManageManualRefundInput
): Promise<ManageManualRefundResult> {
  const rpcArgs = (() => {
    switch (input.action) {
      case "request":
        return {
          p_action: input.action,
          p_order_id: input.orderId,
          p_amount_paise: input.amountPaise,
          p_reason_code: input.reasonCode,
          p_reason_note: input.reasonNote,
          p_idempotency_key: input.idempotencyKey,
        };
      case "approve":
        return {
          p_action: input.action,
          p_refund_id: input.refundId,
          ...(input.adminNotes !== undefined ? { p_admin_notes: input.adminNotes } : {}),
        };
      case "process":
        return {
          p_action: input.action,
          p_refund_id: input.refundId,
          p_external_refund_reference: input.externalRefundReference,
          p_admin_notes: input.adminNotes,
        };
      case "reject":
        return {
          p_action: input.action,
          p_refund_id: input.refundId,
          p_admin_notes: input.adminNotes,
        };
    }
  })();

  const { data, error } = await client.rpc("rpc_manage_manual_refund", rpcArgs);

  if (error) {
    throw mapPostgresError(error, "Unable to process manual refund action.");
  }

  return manageManualRefundSchema.parse(data);
}

/**
 * Lists all manual refund records associated with `orderId`.
 */
export async function listRefundsByOrderId(
  client: TypedSupabaseClient,
  orderId: string
): Promise<Tables<"refunds">[]> {
  const { data, error } = await client
    .from("refunds")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false });

  if (error) {
    throw mapPostgresError(error, "Unable to list refunds for order.");
  }

  return data ?? [];
}

/**
 * Lists refunds awaiting admin approval or manual bank execution (`requested` / `approved`).
 */
export async function listPendingManualRefunds(
  client: TypedSupabaseClient,
  limit = 50
): Promise<Tables<"refunds">[]> {
  const { data, error } = await client
    .from("refunds")
    .select("*")
    .in("status", ["requested", "approved"])
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to list pending manual refunds.");
  }

  return data ?? [];
}

export type PendingManualRefundWithOrder = Tables<"refunds"> & {
  readonly orders: {
    readonly order_number: string;
    readonly status: string;
  } | null;
  readonly payments: {
    readonly submitted_utr: string | null;
    readonly amount_paise: number;
  } | null;
};

/**
 * Lists `requested` and `approved` manual refunds joined with order/payment references for admin review.
 */
export async function listPendingManualRefundsWithOrders(
  client: TypedSupabaseClient,
  limit = 50
): Promise<PendingManualRefundWithOrder[]> {
  const { data, error } = await client
    .from("refunds")
    .select("*, orders(order_number, status), payments(submitted_utr, amount_paise)")
    .not("order_id", "is", null)
    .in("status", ["requested", "approved"])
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to list pending manual refund queue.");
  }

  return data ?? [];
}
