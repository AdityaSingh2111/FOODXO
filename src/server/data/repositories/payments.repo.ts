// src/server/data/repositories/payments.repo.ts
// Thin typed repository wrapping Stage-1 manual UPI queries and UTR/verification RPCs.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";
import { invokePostgresRpc } from "@/server/data/rpc-client";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface SubmitManualUpiUtrInput {
  readonly paymentId: string;
  readonly utr: string;
  readonly idempotencyKey?: string | undefined;
}

const submitManualUpiUtrSchema = z.object({
  payment_id: z.string(),
  order_id: z.string(),
  payment_status: z.string(),
  order_status: z.string(),
  submitted_utr: z.string(),
  utr_submitted_at: z.string().nullable(),
});

export type SubmitManualUpiUtrResult = z.infer<typeof submitManualUpiUtrSchema>;

export interface VerifyManualUpiPaymentInput {
  readonly paymentId: string;
  readonly decision: "verified" | "rejected";
  readonly note: string;
}

const verifyManualUpiPaymentSchema = z.object({
  payment_id: z.string(),
  order_id: z.string(),
  payment_status: z.string(),
  order_status: z.string(),
  journal_id: z.string().nullable(),
});

export type VerifyManualUpiPaymentResult = z.infer<typeof verifyManualUpiPaymentSchema>;

/**
 * Submits a customer 12-digit UPI UTR via `rpc_submit_manual_upi_utr`.
 * Records a `submitted` reference only; never auto-verifies payment.
 */
export async function submitManualUpiUtr(
  client: TypedSupabaseClient,
  input: SubmitManualUpiUtrInput
): Promise<SubmitManualUpiUtrResult> {
  const { data, error } = input.idempotencyKey
    ? await invokePostgresRpc(client, "rpc_submit_manual_upi_utr", {
        p_payment_id: input.paymentId,
        p_utr: input.utr,
        p_idempotency_key: input.idempotencyKey,
      })
    : await client.rpc("rpc_submit_manual_upi_utr", {
        p_payment_id: input.paymentId,
        p_utr: input.utr,
      });

  if (error) {
    throw mapPostgresError(error, "Unable to submit manual UPI UTR.");
  }

  return submitManualUpiUtrSchema.parse(data);
}

/**
 * Executes atomic `aal2` admin verification or rejection via `rpc_verify_manual_upi_payment`.
 */
export async function verifyManualUpiPayment(
  client: TypedSupabaseClient,
  input: VerifyManualUpiPaymentInput
): Promise<VerifyManualUpiPaymentResult> {
  const { data, error } = await client.rpc("rpc_verify_manual_upi_payment", {
    p_payment_id: input.paymentId,
    p_decision: input.decision,
    p_note: input.note,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to verify manual UPI payment.");
  }

  return verifyManualUpiPaymentSchema.parse(data);
}

/**
 * Fetches the latest payment record associated with `orderId`.
 */
export async function getPaymentByOrderId(
  client: TypedSupabaseClient,
  orderId: string
): Promise<Tables<"payments"> | null> {
  const { data, error } = await client
    .from("payments")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch payment record.");
  }

  return data;
}

/**
 * Lists submitted and under-review manual UPI payments ordered FIFO for admin verification.
 */
export async function listPendingManualUpiPayments(
  client: TypedSupabaseClient,
  limit = 50
): Promise<Tables<"payments">[]> {
  const { data, error } = await client
    .from("payments")
    .select("*")
    .eq("payment_method", "manual_upi")
    .not("order_id", "is", null)
    .in("status", ["submitted", "under_review"])
    .order("utr_submitted_at", { ascending: true })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to list pending manual UPI payments.");
  }

  return data ?? [];
}

export type PendingManualUpiPaymentWithOrder = Tables<"payments"> & {
  readonly orders: {
    readonly order_number: string;
    readonly status: string;
    readonly grand_total_paise: number;
  } | null;
};

/**
 * Lists submitted and under-review manual UPI payments joined with order numbers FIFO for admin verification.
 */
export async function listPendingManualUpiPaymentsWithOrders(
  client: TypedSupabaseClient,
  limit = 50
): Promise<PendingManualUpiPaymentWithOrder[]> {
  const { data, error } = await client
    .from("payments")
    .select("*, orders(order_number, status, grand_total_paise)")
    .eq("payment_method", "manual_upi")
    .not("order_id", "is", null)
    .in("status", ["submitted", "under_review"])
    .order("utr_submitted_at", { ascending: true })
    .limit(limit);

  if (error) {
    throw mapPostgresError(error, "Unable to list pending manual UPI queue.");
  }

  return data ?? [];
}
