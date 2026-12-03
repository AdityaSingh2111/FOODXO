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

/** Marks an approved/pending kitchen payout batch `paid`, posts balanced ledger entries & audit. */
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
  const { data: batch, error: findErr } = await svc
    .from("kitchen_payouts")
    .select("*, kitchens(owner_profile_id, display_name)")
    .eq("id", input.payoutId)
    .maybeSingle();
  if (findErr) throw mapPostgresError(findErr, "Unable to locate kitchen payout batch.");
  if (!batch) throw new AppError("NOT_FOUND", "Kitchen payout batch not found.");
  if (batch.status === "paid" || batch.status === "cancelled") {
    throw new AppError("CONFLICT", `Payout batch is already ${batch.status}.`);
  }

  if (batch.net_payout_paise > 0) {
    const idemKey = `ledger:payout_paid:${batch.id}`;
    const { data: existingJournal } = await svc
      .from("ledger_journals")
      .select("id")
      .eq("idempotency_key", idemKey)
      .maybeSingle();
    if (!existingJournal) {
      const { data: journal, error: jErr } = await svc
        .from("ledger_journals")
        .insert({
          reference_type: "kitchen_payout_paid",
          reference_id: batch.id,
          idempotency_key: idemKey,
          description: `Kitchen payout UTR ${input.bankReference} (${batch.period_start}..${batch.period_end})`,
          created_by: input.adminId,
        })
        .select("id")
        .single();
      if (jErr) throw mapPostgresError(jErr, "Unable to record payout ledger journal.");

      const { error: eErr } = await svc.from("ledger_entries").insert([
        {
          journal_id: journal.id,
          account_code: "KITCHEN_PAYABLE",
          direction: "debit",
          amount_paise: batch.net_payout_paise,
          kitchen_id: batch.kitchen_id,
        },
        {
          journal_id: journal.id,
          account_code: "PLATFORM_BANK",
          direction: "credit",
          amount_paise: batch.net_payout_paise,
          kitchen_id: batch.kitchen_id,
        },
      ]);
      if (eErr) throw mapPostgresError(eErr, "Unable to record balanced payout ledger entries.");
    }
  }

  const { data: updated, error: updErr } = await svc
    .from("kitchen_payouts")
    .update({
      status: "paid",
      utr_reference: input.bankReference,
      paid_by: input.adminId,
      paid_at: new Date().toISOString(),
      ...(input.notes ? { notes: input.notes } : {}),
    })
    .eq("id", batch.id)
    .select("*")
    .single();
  if (updErr) throw mapPostgresError(updErr, "Unable to mark kitchen payout paid.");

  await insertAuditLog(svc, {
    actorId: input.adminId,
    actorRole: "admin",
    action: "payout.marked_paid",
    entityType: "kitchen_payouts",
    entityId: updated.id,
    metadata: {
      kitchen_id: updated.kitchen_id,
      net_payout_paise: updated.net_payout_paise,
      utr_reference: input.bankReference,
    },
  });

  return {
    batch: updated,
    kitchenOwnerProfileId: batch.kitchens?.owner_profile_id ?? null,
    kitchenName: batch.kitchens?.display_name ?? "Kitchen",
  };
}
