// src/server/data/repositories/payouts.repo.ts
// Write repositories creating kitchen settlement batches and marking payouts paid with ledger entries.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { mapPostgresError } from "@/server/data/pg-error";
import { insertAuditLog } from "@/server/data/repositories/operations.repo";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface CreateKitchenPayoutBatchRepoInput {
  readonly kitchenId: string;
  readonly adminId: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly grossPaise: number;
  readonly commissionPaise: number;
  readonly adjustmentsPaise: number;
  readonly netPayoutPaise: number;
  readonly notes?: string | undefined;
  readonly orders: readonly { readonly orderId: string; readonly kitchenNetPaise: number }[];
  readonly subscriptions: readonly {
    readonly subscriptionId: string;
    readonly kitchenNetPaise: number;
  }[];
  readonly clawbacks: readonly {
    readonly refundId: string;
    readonly referenceLabel: string;
    readonly amountPaise: number;
  }[];
}

/** Atomically creates an `approved` payout batch, join links, clawback adjustments, and audit log. */
export async function createKitchenPayoutBatchRepo(
  svc: TypedSupabaseClient,
  input: CreateKitchenPayoutBatchRepoInput
): Promise<Tables<"kitchen_payouts">> {
  if (input.orders.length > 0) {
    const { data: dupOrd } = await svc
      .from("kitchen_payout_orders")
      .select("order_id")
      .in(
        "order_id",
        input.orders.map((o) => o.orderId)
      );
    if ((dupOrd ?? []).length > 0) {
      throw new AppError("CONFLICT", "One or more selected orders are already in a payout batch.");
    }
  }
  if (input.subscriptions.length > 0) {
    const { data: dupSub } = await svc
      .from("kitchen_payout_subscriptions")
      .select("subscription_id")
      .in(
        "subscription_id",
        input.subscriptions.map((s) => s.subscriptionId)
      );
    if ((dupSub ?? []).length > 0) {
      throw new AppError(
        "CONFLICT",
        "One or more selected subscriptions are already in a payout batch."
      );
    }
  }

  const { data: batch, error: batchErr } = await svc
    .from("kitchen_payouts")
    .insert({
      kitchen_id: input.kitchenId,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      gross_paise: input.grossPaise,
      commission_paise: input.commissionPaise,
      adjustments_paise: input.adjustmentsPaise,
      net_payout_paise: input.netPayoutPaise,
      status: "approved",
      ...(input.notes ? { notes: input.notes } : {}),
    })
    .select("*")
    .single();
  if (batchErr) throw mapPostgresError(batchErr, "Unable to create kitchen payout batch.");

  if (input.orders.length > 0) {
    const { error: ordErr } = await svc.from("kitchen_payout_orders").insert(
      input.orders.map((o) => ({
        payout_id: batch.id,
        order_id: o.orderId,
        kitchen_net_paise: o.kitchenNetPaise,
      }))
    );
    if (ordErr) throw mapPostgresError(ordErr, "Unable to link settled orders to payout batch.");
  }

  if (input.subscriptions.length > 0) {
    const { error: subErr } = await svc.from("kitchen_payout_subscriptions").insert(
      input.subscriptions.map((s) => ({
        payout_id: batch.id,
        subscription_id: s.subscriptionId,
        kitchen_net_paise: s.kitchenNetPaise,
      }))
    );
    if (subErr) throw mapPostgresError(subErr, "Unable to link settled tiffins to payout batch.");
  }

  if (input.clawbacks.length > 0) {
    const { error: adjErr } = await svc.from("kitchen_payout_adjustments").insert(
      input.clawbacks.map((c) => ({
        payout_id: batch.id,
        kitchen_id: input.kitchenId,
        amount_paise: -c.amountPaise,
        reason: `Post-payout refund clawback [refund:${c.refundId}] for ${c.referenceLabel}`,
        created_by: input.adminId,
      }))
    );
    if (adjErr) throw mapPostgresError(adjErr, "Unable to record payout clawback adjustment.");
  }

  await insertAuditLog(svc, {
    actorId: input.adminId,
    actorRole: "admin",
    action: "payout.batch_created",
    entityType: "kitchen_payouts",
    entityId: batch.id,
    metadata: {
      kitchen_id: input.kitchenId,
      order_count: input.orders.length,
      subscription_count: input.subscriptions.length,
      gross_paise: input.grossPaise,
      commission_paise: input.commissionPaise,
      adjustments_paise: input.adjustmentsPaise,
      net_payout_paise: input.netPayoutPaise,
    },
  });

  return batch;
}

/** Marks an approved/pending payout batch `paid` atomically via `mark_kitchen_payout_paid` RPC. */
export async function markKitchenPayoutPaidRepo(
  svc: TypedSupabaseClient,
  input: {
    readonly payoutId: string;
    readonly adminId: string;
    readonly bankReference: string;
    readonly notes?: string | undefined;
  }
): Promise<{
  readonly batch: Tables<"kitchen_payouts">;
  readonly kitchenOwnerProfileId: string | null;
  readonly kitchenName: string;
}> {
  const { data: updated, error: rpcErr } = await svc.rpc("mark_kitchen_payout_paid", {
    p_payout_id: input.payoutId,
    p_actor_id: input.adminId,
    p_bank_reference: input.bankReference,
    ...(input.notes ? { p_notes: input.notes } : {}),
  });
  if (rpcErr) throw mapPostgresError(rpcErr, "Unable to mark kitchen payout paid.");

  const { data: kitchenMeta } = await svc
    .from("kitchens")
    .select("owner_profile_id, display_name")
    .eq("id", updated.kitchen_id)
    .maybeSingle();

  return {
    batch: updated,
    kitchenOwnerProfileId: kitchenMeta?.owner_profile_id ?? null,
    kitchenName: kitchenMeta?.display_name ?? "Kitchen",
  };
}
