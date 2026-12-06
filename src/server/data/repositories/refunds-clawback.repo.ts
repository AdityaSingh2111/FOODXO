// src/server/data/repositories/refunds-clawback.repo.ts
// Post-payout refund clawback lookup and batch adjustment persistence helpers.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";
import { invokePostgresRpc } from "@/server/data/rpc-client";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const attachClawbackResultSchema = z.object({
  attached: z.boolean(),
});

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

/** Atomically attaches a post-payout refund clawback when an open batch has headroom via `service_role` RPC. */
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

  const { data, error } = await invokePostgresRpc(svc, "rpc_attach_open_batch_clawback", {
    p_kitchen_id: input.kitchenId,
    p_admin_id: input.adminId,
    p_refund_id: input.refundId,
    p_reference_label: input.referenceLabel,
    p_clawback_paise: input.clawbackPaise,
  });

  if (error) throw mapPostgresError(error, "Unable to attach refund clawback adjustment.");
  return attachClawbackResultSchema.parse(data).attached;
}
