// src/server/data/repositories/refunds-context.repo.ts
// Resolves verified order or subscription payment + refund history context for refund execution.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface RefundExecutionContext {
  readonly targetType: "order" | "subscription";
  readonly targetId: string;
  readonly referenceNumber: string;
  readonly customerId: string;
  readonly kitchenId: string;
  readonly totalOrderOrSubPaise: number;
  readonly walletReversedPaise?: number | undefined;
  readonly payment: Tables<"payments">;
  readonly existingRefunds: readonly Tables<"refunds">[];
}

/** Computes total integer paise already credited back to wallet via `order_reversal` for an order. */
export async function getOrderWalletReversedPaise(
  client: TypedSupabaseClient,
  orderId: string
): Promise<number> {
  const { data, error } = await client
    .from("wallet_transactions")
    .select("amount_paise")
    .eq("order_id", orderId)
    .eq("direction", "credit")
    .eq("source_type", "order_reversal");

  if (error) {
    throw mapPostgresError(error, "Unable to inspect order wallet reversals.");
  }

  return (data ?? []).reduce((sum, row) => sum + Math.max(0, row.amount_paise), 0);
}

/** Resolves verified payment + existing refunds context for an order or subscription target. */
export async function getRefundTargetContext(
  svc: TypedSupabaseClient,
  target: { readonly targetType: "order" | "subscription"; readonly targetId: string }
): Promise<RefundExecutionContext | null> {
  const isOrder = target.targetType === "order";
  let header: {
    readonly id: string;
    readonly ref: string;
    readonly customerId: string;
    readonly kitchenId: string;
    readonly totalPaise: number;
  } | null = null;

  if (isOrder) {
    const { data, error } = await svc
      .from("orders")
      .select("id, order_number, customer_id, kitchen_id, grand_total_paise")
      .eq("id", target.targetId)
      .maybeSingle();
    if (error) throw mapPostgresError(error, "Unable to load order refund target.");
    if (data) {
      header = {
        id: data.id,
        ref: data.order_number,
        customerId: data.customer_id,
        kitchenId: data.kitchen_id,
        totalPaise: data.grand_total_paise,
      };
    }
  } else {
    const { data, error } = await svc
      .from("tiffin_subscriptions")
      .select("id, subscription_number, customer_id, kitchen_id, total_paise")
      .eq("id", target.targetId)
      .maybeSingle();
    if (error) throw mapPostgresError(error, "Unable to load subscription refund target.");
    if (data) {
      header = {
        id: data.id,
        ref: data.subscription_number,
        customerId: data.customer_id,
        kitchenId: data.kitchen_id,
        totalPaise: data.total_paise,
      };
    }
  }
  if (!header) return null;

  const { data: pay, error: payErr } = await svc
    .from("payments")
    .select("*")
    .eq(isOrder ? "order_id" : "subscription_id", header.id)
    .eq("status", "verified")
    .maybeSingle();
  if (payErr) throw mapPostgresError(payErr, "Unable to load verified payment for refund.");
  if (!pay) return null;

  const [{ data: refs, error: refErr }, walletReversedPaise] = await Promise.all([
    svc
      .from("refunds")
      .select("*")
      .eq("payment_id", pay.id)
      .order("created_at", { ascending: false }),
    isOrder ? getOrderWalletReversedPaise(svc, header.id) : Promise.resolve(0),
  ]);
  if (refErr) throw mapPostgresError(refErr, "Unable to load existing refunds.");

  return {
    targetType: target.targetType,
    targetId: header.id,
    referenceNumber: header.ref,
    customerId: header.customerId,
    kitchenId: header.kitchenId,
    totalOrderOrSubPaise: header.totalPaise,
    walletReversedPaise,
    payment: pay,
    existingRefunds: refs ?? [],
  };
}
