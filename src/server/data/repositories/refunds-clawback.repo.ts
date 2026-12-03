// src/server/data/repositories/refunds-clawback.repo.ts
// Post-payout refund clawback lookup and batch adjustment persistence helpers.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface SettledPayoutLink {
  readonly payoutId: string;
  readonly payoutStatus: string;
  readonly kitchenId: string;
  readonly settledKitchenNetPaise: number;
}

/** Checks whether an order or subscription has already been included in an approved/paid kitchen payout batch. */
export async function getSettledPayoutLink(
  svc: TypedSupabaseClient,
  target: { readonly targetType: "order" | "subscription"; readonly targetId: string }
): Promise<SettledPayoutLink | null> {
  if (target.targetType === "order") {
    const { data, error } = await svc
      .from("kitchen_payout_orders")
      .select("payout_id, kitchen_net_paise, kitchen_payouts(status, kitchen_id)")
      .eq("order_id", target.targetId)
      .maybeSingle();
    if (error) throw mapPostgresError(error, "Unable to check order payout settlement status.");
    if (!data || !data.kitchen_payouts || data.kitchen_payouts.status === "cancelled") return null;
    return {
      payoutId: data.payout_id,
      payoutStatus: data.kitchen_payouts.status,
      kitchenId: data.kitchen_payouts.kitchen_id,
      settledKitchenNetPaise: data.kitchen_net_paise,
    };
  }

  const { data, error } = await svc
    .from("kitchen_payout_subscriptions")
    .select("payout_id, kitchen_net_paise, kitchen_payouts(status, kitchen_id)")
    .eq("subscription_id", target.targetId)
    .maybeSingle();
  if (error) throw mapPostgresError(error, "Unable to check subscription payout status.");
  if (!data || !data.kitchen_payouts || data.kitchen_payouts.status === "cancelled") return null;
  return {
    payoutId: data.payout_id,
    payoutStatus: data.kitchen_payouts.status,
    kitchenId: data.kitchen_payouts.kitchen_id,
    settledKitchenNetPaise: data.kitchen_net_paise,
  };
}

/** Attaches a post-payout refund clawback immediately when an open batch has headroom; otherwise returns false cleanly. */
export async function tryAttachOpenBatchClawback(
  svc: TypedSupabaseClient,
  input: {
    readonly kitchenId: string;
    readonly adminId: string;
    readonly refundId: string;
    readonly referenceLabel: string;
    readonly clawbackPaise: number;
  }
): Promise<boolean> {
  if (input.clawbackPaise <= 0) return false;

  const { data: openBatches, error } = await svc
    .from("kitchen_payouts")
    .select("*")
    .eq("kitchen_id", input.kitchenId)
    .in("status", ["pending", "approved"])
    .order("created_at", { ascending: false })
    .limit(1);
  if (error) throw mapPostgresError(error, "Unable to inspect open payout batches for clawback.");

  const batch = openBatches?.[0];
  if (!batch || batch.net_payout_paise < input.clawbackPaise) {
    return false;
  }

  const tag = `refund:${input.refundId}`;
  const { data: existingAdj } = await svc
    .from("kitchen_payout_adjustments")
    .select("id")
    .eq("kitchen_id", input.kitchenId)
    .ilike("reason", `%${tag}%`)
    .maybeSingle();
  if (existingAdj) return true;

  const { error: adjErr } = await svc.from("kitchen_payout_adjustments").insert({
    payout_id: batch.id,
    kitchen_id: input.kitchenId,
    amount_paise: -input.clawbackPaise,
    reason: `Post-payout refund clawback [${tag}] for ${input.referenceLabel}`,
    created_by: input.adminId,
  });
  if (adjErr) throw mapPostgresError(adjErr, "Unable to insert refund clawback adjustment.");

  const nextAdjustments = batch.adjustments_paise - input.clawbackPaise;
  const nextNet = Math.max(0, batch.gross_paise - batch.commission_paise + nextAdjustments);
  const { error: updErr } = await svc
    .from("kitchen_payouts")
    .update({ adjustments_paise: nextAdjustments, net_payout_paise: nextNet })
    .eq("id", batch.id);
  if (updErr) throw mapPostgresError(updErr, "Unable to update payout batch net total.");

  return true;
}
