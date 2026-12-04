// src/server/data/repositories/wallet.repo.ts
// Typed repository for Platform Credits Wallet accounts, immutable passbook entries, and RPCs.
// Enforces service_role execution for atomic wallet mutations and live-DB RLS reads for users.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type {
  WalletApplyResult,
  WalletBucket,
  WalletDirection,
  WalletSourceType,
} from "@/lib/domain/wallet.types";
import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type WalletAccountRow = Tables<"wallet_accounts">;
export type WalletTransactionRow = Tables<"wallet_transactions">;

/** Reads the customer's wallet balance split; returns null if no wallet account row exists yet. */
export async function getWalletAccountByUserId(
  client: TypedSupabaseClient,
  userId: string
): Promise<WalletAccountRow | null> {
  const { data, error } = await client
    .from("wallet_accounts")
    .select("*")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw mapPostgresError(error, "Unable to load wallet account balance.");
  return data;
}

/** Lists append-only wallet passbook transactions ordered newest first for a customer. */
export async function listWalletTransactionsByUserId(
  client: TypedSupabaseClient,
  userId: string,
  options?: {
    readonly direction?: WalletDirection | undefined;
    readonly limit?: number | undefined;
  }
): Promise<WalletTransactionRow[]> {
  let query = client
    .from("wallet_transactions")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(Math.min(Math.max(options?.limit ?? 50, 1), 100));

  if (options?.direction) {
    query = query.eq("direction", options.direction);
  }
  const { data, error } = await query;
  if (error) throw mapPostgresError(error, "Unable to load wallet transactions.");
  return data ?? [];
}

/** Returns the earliest non-expired promotional tranche expiry timestamp, if any. */
export async function getNextExpiringPromoAt(
  client: TypedSupabaseClient,
  userId: string
): Promise<string | null> {
  const { data, error } = await client
    .from("wallet_transactions")
    .select("expires_at")
    .eq("user_id", userId)
    .eq("direction", "credit")
    .eq("bucket", "promo")
    .gt("remaining_paise", 0)
    .not("expires_at", "is", null)
    .gt("expires_at", new Date().toISOString())
    .order("expires_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw mapPostgresError(error, "Unable to inspect upcoming promo credit expiry.");
  return data?.expires_at ?? null;
}

/** Atomically credits a customer's wallet bucket and posts balanced double-entry ledger lines. */
export async function creditWalletRpc(
  serviceClient: TypedSupabaseClient,
  input: {
    readonly userId: string;
    readonly bucket: WalletBucket;
    readonly sourceType: WalletSourceType;
    readonly amountPaise: number;
    readonly description: string;
    readonly idempotencyKey: string;
    readonly orderId?: string | null | undefined;
    readonly subscriptionId?: string | null | undefined;
    readonly refundId?: string | null | undefined;
    readonly expiresAt?: string | null | undefined;
    readonly actorId?: string | null | undefined;
  }
): Promise<Record<string, unknown>> {
  const { data: raw, error } = await serviceClient.rpc("rpc_credit_wallet", {
    p_user_id: input.userId,
    p_bucket: input.bucket,
    p_source_type: input.sourceType,
    p_amount_paise: input.amountPaise,
    p_description: input.description,
    p_idempotency_key: input.idempotencyKey,
    ...(input.orderId ? { p_order_id: input.orderId } : {}),
    ...(input.subscriptionId ? { p_subscription_id: input.subscriptionId } : {}),
    ...(input.refundId ? { p_refund_id: input.refundId } : {}),
    ...(input.expiresAt ? { p_expires_at: input.expiresAt } : {}),
    ...(input.actorId ? { p_actor_id: input.actorId } : {}),
  });
  if (error) throw mapPostgresError(error, "Unable to credit wallet account.");
  return (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
}

/** Atomically applies promo-first wallet credits to an awaiting_payment order via service role. */
export async function applyWalletToOrderRpc(
  serviceClient: TypedSupabaseClient,
  input: {
    readonly orderId: string;
    readonly userId: string;
    readonly requestedPaise?: number | null | undefined;
  }
): Promise<WalletApplyResult> {
  const { data: raw, error } = await serviceClient.rpc("rpc_apply_wallet_to_order", {
    p_order_id: input.orderId,
    p_user_id: input.userId,
    ...(input.requestedPaise !== undefined && input.requestedPaise !== null
      ? { p_requested_paise: input.requestedPaise }
      : {}),
  });
  if (error) throw mapPostgresError(error, "Unable to apply wallet credits to order.");
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    appliedPaise: Number(data.appliedPaise ?? 0),
    promoAppliedPaise: Number(data.promoAppliedPaise ?? 0),
    refundAppliedPaise: Number(data.refundAppliedPaise ?? 0),
    netPayablePaise: Number(data.netPayablePaise ?? 0),
    remainingRefundBalancePaise: Number(data.remainingRefundBalancePaise ?? 0),
    remainingPromoBalancePaise: Number(data.remainingPromoBalancePaise ?? 0),
    settledByWallet: Boolean(data.orderPlacedImmediately ?? data.settledByWallet),
    idempotentReplay: Boolean(data.idempotentReplay),
  };
}

/** Atomically releases any reserved/applied wallet credits back to the customer on cancel/expiry. */
export async function releaseOrderWalletRpc(
  serviceClient: TypedSupabaseClient,
  orderId: string
): Promise<Record<string, unknown>> {
  const { data: raw, error } = await serviceClient.rpc("rpc_release_order_wallet", {
    p_order_id: orderId,
  });
  if (error) throw mapPostgresError(error, "Unable to release order wallet credits.");
  return (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
}

/** Creates a `requested` refund row destined for `wallet_credits` idempotently. */
export async function createPendingWalletRefundRow(
  serviceClient: TypedSupabaseClient,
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
  const { data: existing, error: exErr } = await serviceClient
    .from("refunds")
    .select("*")
    .eq("idempotency_key", input.idempotencyKey)
    .maybeSingle();
  if (exErr) throw mapPostgresError(exErr, "Unable to check wallet refund idempotency key.");
  if (existing) return existing;

  const { data: inserted, error: insErr } = await serviceClient
    .from("refunds")
    .insert({
      order_id: input.targetType === "order" ? input.targetId : null,
      subscription_id: input.targetType === "subscription" ? input.targetId : null,
      payment_id: input.paymentId,
      amount_paise: input.amountPaise,
      reason_code: input.reasonCode,
      reason_note: input.reasonNote,
      refund_destination: "wallet_credits",
      status: "requested",
      idempotency_key: input.idempotencyKey,
      requested_by: input.adminId,
      ...(input.adminNotes ? { admin_notes: input.adminNotes } : {}),
    })
    .select("*")
    .single();
  if (insErr) throw mapPostgresError(insErr, "Unable to create wallet refund record.");
  return inserted;
}

/** Atomically settles a refund into non-expiring customer wallet credits in one PG transaction. */
export async function issueInstantWalletRefundRpc(
  serviceClient: TypedSupabaseClient,
  input: { readonly refundId: string; readonly actorId: string }
): Promise<Record<string, unknown>> {
  const { data: raw, error } = await serviceClient.rpc("rpc_issue_instant_wallet_refund", {
    p_refund_id: input.refundId,
    p_actor_id: input.actorId,
  });
  if (error) throw mapPostgresError(error, "Unable to issue instant wallet refund.");
  return (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
}

/** Sweeps due FIFO promotional wallet credit tranches and posts expiry ledger entries. */
export async function expireWalletPromoCreditsRpc(
  serviceClient: TypedSupabaseClient,
  batchLimit = 100
): Promise<{ readonly expiredCount: number; readonly expiredPaise: number }> {
  const { data: raw, error } = await serviceClient.rpc("rpc_expire_wallet_promo_credits", {
    p_batch_limit: batchLimit,
  });
  if (error) throw mapPostgresError(error, "Unable to expire due promo wallet credits.");
  const data = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    expiredCount: Number(data.expiredCount ?? 0),
    expiredPaise: Number(data.expiredPaise ?? 0),
  };
}
