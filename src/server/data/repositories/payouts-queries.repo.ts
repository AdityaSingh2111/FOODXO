// src/server/data/repositories/payouts-queries.repo.ts
// Read-only aggregation queries computing unsettled orders, subscriptions, clawbacks, and payout history.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";
import {
  buildKitchenPayoutComputedState,
  type KitchenPayoutComputedState,
  type PendingClawbackCandidate,
  type UnsettledOrderCandidate,
  type UnsettledSubscriptionCandidate,
} from "@/server/data/repositories/payouts.helpers";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type {
  KitchenPayoutComputedState,
  PendingClawbackCandidate,
  UnsettledOrderCandidate,
  UnsettledSubscriptionCandidate,
};

/** Computes exact unsettled earnings, clawbacks, and historical batches for one kitchen. */
export async function fetchKitchenPayoutStateRepo(
  svc: TypedSupabaseClient,
  kitchenId: string,
  periodWindow?: { readonly periodStart: string; readonly periodEnd: string }
): Promise<KitchenPayoutComputedState | null> {
  const { data: kitchen, error: kitErr } = await svc
    .from("kitchens")
    .select("id, display_name, owner_profile_id, commission_bps")
    .eq("id", kitchenId)
    .maybeSingle();
  if (kitErr) throw mapPostgresError(kitErr, "Unable to load kitchen payout profile.");
  if (!kitchen) return null;

  const [ordersRes, subsRes, batchesRes, adjRes] = await Promise.all([
    svc
      .from("orders")
      .select(
        "id, order_number, subtotal_paise, packaging_fee_paise, platform_fee_paise, kitchen_net_paise, grand_total_paise, created_at"
      )
      .eq("kitchen_id", kitchen.id)
      .in("status", ["delivered", "completed"])
      .order("created_at", { ascending: true }),
    svc
      .from("tiffin_subscriptions")
      .select("id, subscription_number, total_paise, start_date, status")
      .eq("kitchen_id", kitchen.id)
      .in("status", ["active", "completed", "cancelled"])
      .order("created_at", { ascending: true }),
    svc
      .from("kitchen_payouts")
      .select("*")
      .eq("kitchen_id", kitchen.id)
      .order("period_end", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50),
    svc
      .from("kitchen_payout_adjustments")
      .select("id, reason, amount_paise, payout_id")
      .eq("kitchen_id", kitchen.id),
  ]);

  if (ordersRes.error) throw mapPostgresError(ordersRes.error, "Unable to load kitchen orders.");
  if (subsRes.error) throw mapPostgresError(subsRes.error, "Unable to load kitchen subscriptions.");
  if (batchesRes.error) throw mapPostgresError(batchesRes.error, "Unable to load payout batches.");
  if (adjRes.error) throw mapPostgresError(adjRes.error, "Unable to load payout adjustments.");

  const candidateOrders = ordersRes.data ?? [];
  const candidateSubs = subsRes.data ?? [];
  const orderIds = candidateOrders.map((o) => o.id);
  const subIds = candidateSubs.map((s) => s.id);

  const [paidOrdPayRes, paidSubPayRes, settledOrdRes, settledSubRes, ordRefRes, subRefRes] =
    await Promise.all([
      orderIds.length > 0
        ? svc.from("payments").select("order_id").in("order_id", orderIds).eq("status", "verified")
        : Promise.resolve({ data: [], error: null }),
      subIds.length > 0
        ? svc
            .from("payments")
            .select("subscription_id")
            .in("subscription_id", subIds)
            .eq("status", "verified")
        : Promise.resolve({ data: [], error: null }),
      orderIds.length > 0
        ? svc
            .from("kitchen_payout_orders")
            .select("order_id, kitchen_net_paise")
            .in("order_id", orderIds)
        : Promise.resolve({ data: [], error: null }),
      subIds.length > 0
        ? svc
            .from("kitchen_payout_subscriptions")
            .select("subscription_id, kitchen_net_paise")
            .in("subscription_id", subIds)
        : Promise.resolve({ data: [], error: null }),
      orderIds.length > 0
        ? svc
            .from("refunds")
            .select("id, order_id, amount_paise")
            .in("order_id", orderIds)
            .in("status", ["approved", "processed"])
        : Promise.resolve({ data: [], error: null }),
      subIds.length > 0
        ? svc
            .from("refunds")
            .select("id, subscription_id, amount_paise")
            .in("subscription_id", subIds)
            .in("status", ["approved", "processed"])
        : Promise.resolve({ data: [], error: null }),
    ]);

  const verifiedOrderIds = new Set(
    (paidOrdPayRes.data ?? []).flatMap((p) => (p.order_id ? [p.order_id] : []))
  );
  const verifiedSubIds = new Set(
    (paidSubPayRes.data ?? []).flatMap((p) => (p.subscription_id ? [p.subscription_id] : []))
  );

  const settledOrdMap = new Map<string, number>();
  for (const so of settledOrdRes.data ?? []) {
    settledOrdMap.set(so.order_id, so.kitchen_net_paise);
  }
  const settledSubMap = new Map<string, number>();
  for (const ss of settledSubRes.data ?? []) {
    settledSubMap.set(ss.subscription_id, ss.kitchen_net_paise);
  }

  const absorbedRefundTags = new Set<string>();
  for (const adj of adjRes.data ?? []) {
    const match = /refund:([0-9a-f-]+)/i.exec(adj.reason);
    if (match?.[1]) absorbedRefundTags.add(match[1]);
  }

  return buildKitchenPayoutComputedState({
    kitchen,
    candidateOrders,
    candidateSubs,
    verifiedOrderIds,
    verifiedSubIds,
    settledOrdMap,
    settledSubMap,
    absorbedRefundTags,
    orderRefunds: ordRefRes.data ?? [],
    subRefunds: subRefRes.data ?? [],
    batches: batchesRes.data ?? [],
    periodWindow,
  });
}

/** Lists payout settlement states across all approved kitchens + recent batches for admin ops. */
export async function listAllKitchenPayoutStatesRepo(svc: TypedSupabaseClient): Promise<{
  readonly states: KitchenPayoutComputedState[];
  readonly recentBatches: (Tables<"kitchen_payouts"> & { readonly kitchenName: string })[];
}> {
  const { data: kitchens, error } = await svc
    .from("kitchens")
    .select("id, display_name")
    .eq("status", "approved")
    .order("display_name", { ascending: true })
    .limit(50);

  if (error) throw mapPostgresError(error, "Unable to list kitchens for payout calculation.");
  const kitchenList = kitchens ?? [];
  const states = (
    await Promise.all(kitchenList.map((k) => fetchKitchenPayoutStateRepo(svc, k.id)))
  ).filter((s): s is KitchenPayoutComputedState => s !== null);

  const nameById = new Map(kitchenList.map((k) => [k.id, k.display_name]));
  const recentBatches = states
    .flatMap((s) =>
      s.batches.map((b) => ({ ...b, kitchenName: nameById.get(b.kitchen_id) ?? s.kitchenName }))
    )
    .sort((a, b) => (a.created_at > b.created_at ? -1 : 1))
    .slice(0, 30);

  return { states, recentBatches };
}
