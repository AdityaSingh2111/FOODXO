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

const IN_CLAUSE_CHUNK_SIZE = 150;

interface AdjustmentRow {
  readonly id: string;
  readonly reason: string;
  readonly amount_paise: number;
  readonly payout_id: string | null;
}

interface OrderRefundRow {
  readonly id: string;
  readonly order_id: string | null;
  readonly amount_paise: number;
}

interface SubRefundRow {
  readonly id: string;
  readonly subscription_id: string | null;
  readonly amount_paise: number;
}

async function fetchInChunks<Row>(
  ids: readonly string[],
  fallbackMessage: string,
  queryChunk: (
    chunk: readonly string[]
  ) => PromiseLike<{ readonly data: Row[] | null; readonly error: unknown }>
): Promise<Row[]> {
  if (ids.length === 0) return [];
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IN_CLAUSE_CHUNK_SIZE) {
    chunks.push(ids.slice(i, i + IN_CLAUSE_CHUNK_SIZE));
  }
  const responses = await Promise.all(chunks.map((chunk) => queryChunk(chunk)));
  const rows: Row[] = [];
  for (const res of responses) {
    if (res.error) throw mapPostgresError(res.error, fallbackMessage);
    for (const row of res.data ?? []) {
      rows.push(row);
    }
  }
  return rows;
}

function groupByKitchen<T extends { readonly kitchen_id: string }>(
  rows: readonly T[]
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.kitchen_id) ?? [];
    list.push(row);
    map.set(row.kitchen_id, list);
  }
  return map;
}

async function fetchPayoutRelationsForIds(
  svc: TypedSupabaseClient,
  orderIds: readonly string[],
  subIds: readonly string[]
) {
  const [verifiedOrdRows, verifiedSubRows, settledOrdRows, settledSubRows, ordRefRows, subRefRows] =
    await Promise.all([
      fetchInChunks<{ readonly order_id: string | null }>(
        orderIds,
        "Unable to load verified order payments.",
        (chunk) =>
          svc.from("payments").select("order_id").in("order_id", chunk).eq("status", "verified")
      ),
      fetchInChunks<{ readonly subscription_id: string | null }>(
        subIds,
        "Unable to load verified subscription payments.",
        (chunk) =>
          svc
            .from("payments")
            .select("subscription_id")
            .in("subscription_id", chunk)
            .eq("status", "verified")
      ),
      fetchInChunks<{ readonly order_id: string; readonly kitchen_net_paise: number }>(
        orderIds,
        "Unable to load settled order links.",
        (chunk) =>
          svc
            .from("kitchen_payout_orders")
            .select("order_id, kitchen_net_paise")
            .in("order_id", chunk)
      ),
      fetchInChunks<{ readonly subscription_id: string; readonly kitchen_net_paise: number }>(
        subIds,
        "Unable to load settled subscription links.",
        (chunk) =>
          svc
            .from("kitchen_payout_subscriptions")
            .select("subscription_id, kitchen_net_paise")
            .in("subscription_id", chunk)
      ),
      fetchInChunks<OrderRefundRow>(orderIds, "Unable to load order refund clawbacks.", (chunk) =>
        svc
          .from("refunds")
          .select("id, order_id, amount_paise")
          .in("order_id", chunk)
          .in("status", ["approved", "processed"])
      ),
      fetchInChunks<SubRefundRow>(
        subIds,
        "Unable to load subscription refund clawbacks.",
        (chunk) =>
          svc
            .from("refunds")
            .select("id, subscription_id, amount_paise")
            .in("subscription_id", chunk)
            .in("status", ["approved", "processed"])
      ),
    ]);

  const verifiedOrderIds = new Set(
    verifiedOrdRows.flatMap((p) => (p.order_id ? [p.order_id] : []))
  );
  const verifiedSubIds = new Set(
    verifiedSubRows.flatMap((p) => (p.subscription_id ? [p.subscription_id] : []))
  );
  const settledOrdMap = new Map<string, number>();
  for (const so of settledOrdRows) {
    settledOrdMap.set(so.order_id, so.kitchen_net_paise);
  }
  const settledSubMap = new Map<string, number>();
  for (const ss of settledSubRows) {
    settledSubMap.set(ss.subscription_id, ss.kitchen_net_paise);
  }

  return {
    verifiedOrderIds,
    verifiedSubIds,
    settledOrdMap,
    settledSubMap,
    ordRefRows,
    subRefRows,
  };
}

function collectAbsorbedRefundTags(adjustments: readonly AdjustmentRow[]): Set<string> {
  const tags = new Set<string>();
  for (const adj of adjustments) {
    const match = /refund:([0-9a-f-]+)/i.exec(adj.reason);
    if (match?.[1]) tags.add(match[1]);
  }
  return tags;
}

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
        "id, kitchen_id, order_number, subtotal_paise, packaging_fee_paise, platform_fee_paise, kitchen_net_paise, grand_total_paise, created_at"
      )
      .eq("kitchen_id", kitchen.id)
      .in("status", ["delivered", "completed"])
      .order("created_at", { ascending: true }),
    svc
      .from("tiffin_subscriptions")
      .select("id, kitchen_id, subscription_number, total_paise, start_date, status")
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
      .select("id, kitchen_id, reason, amount_paise, payout_id")
      .eq("kitchen_id", kitchen.id),
  ]);

  if (ordersRes.error) throw mapPostgresError(ordersRes.error, "Unable to load kitchen orders.");
  if (subsRes.error) throw mapPostgresError(subsRes.error, "Unable to load kitchen subscriptions.");
  if (batchesRes.error) throw mapPostgresError(batchesRes.error, "Unable to load payout batches.");
  if (adjRes.error) throw mapPostgresError(adjRes.error, "Unable to load payout adjustments.");

  const candidateOrders = ordersRes.data ?? [];
  const candidateSubs = subsRes.data ?? [];
  const relations = await fetchPayoutRelationsForIds(
    svc,
    candidateOrders.map((o) => o.id),
    candidateSubs.map((s) => s.id)
  );

  return buildKitchenPayoutComputedState({
    kitchen,
    candidateOrders,
    candidateSubs,
    verifiedOrderIds: relations.verifiedOrderIds,
    verifiedSubIds: relations.verifiedSubIds,
    settledOrdMap: relations.settledOrdMap,
    settledSubMap: relations.settledSubMap,
    absorbedRefundTags: collectAbsorbedRefundTags(adjRes.data ?? []),
    orderRefunds: relations.ordRefRows,
    subRefunds: relations.subRefRows,
    batches: batchesRes.data ?? [],
    periodWindow,
  });
}

/**
 * Lists payout settlement states across all approved kitchens + recent batches using bulk
 * multi-kitchen queries instead of N+1 per-kitchen fan-outs.
 */
export async function listAllKitchenPayoutStatesRepo(svc: TypedSupabaseClient): Promise<{
  readonly states: KitchenPayoutComputedState[];
  readonly recentBatches: (Tables<"kitchen_payouts"> & { readonly kitchenName: string })[];
}> {
  const { data: kitchens, error } = await svc
    .from("kitchens")
    .select("id, display_name, owner_profile_id, commission_bps")
    .eq("status", "approved")
    .order("display_name", { ascending: true })
    .limit(50);

  if (error) throw mapPostgresError(error, "Unable to list kitchens for payout calculation.");
  const kitchenList = kitchens ?? [];
  if (kitchenList.length === 0) {
    return { states: [], recentBatches: [] };
  }

  const kitchenIds = kitchenList.map((k) => k.id);

  // Batch all approved kitchens' base financial tables in one parallel wave.
  const [ordersRes, subsRes, batchesRes, adjRes] = await Promise.all([
    svc
      .from("orders")
      .select(
        "id, kitchen_id, order_number, subtotal_paise, packaging_fee_paise, platform_fee_paise, kitchen_net_paise, grand_total_paise, created_at"
      )
      .in("kitchen_id", kitchenIds)
      .in("status", ["delivered", "completed"])
      .order("created_at", { ascending: true }),
    svc
      .from("tiffin_subscriptions")
      .select("id, kitchen_id, subscription_number, total_paise, start_date, status")
      .in("kitchen_id", kitchenIds)
      .in("status", ["active", "completed", "cancelled"])
      .order("created_at", { ascending: true }),
    svc
      .from("kitchen_payouts")
      .select("*")
      .in("kitchen_id", kitchenIds)
      .order("period_end", { ascending: false })
      .order("created_at", { ascending: false }),
    svc
      .from("kitchen_payout_adjustments")
      .select("id, kitchen_id, reason, amount_paise, payout_id")
      .in("kitchen_id", kitchenIds),
  ]);

  if (ordersRes.error) throw mapPostgresError(ordersRes.error, "Unable to load kitchen orders.");
  if (subsRes.error) throw mapPostgresError(subsRes.error, "Unable to load kitchen subscriptions.");
  if (batchesRes.error) throw mapPostgresError(batchesRes.error, "Unable to load payout batches.");
  if (adjRes.error) throw mapPostgresError(adjRes.error, "Unable to load payout adjustments.");

  const allOrders = ordersRes.data ?? [];
  const allSubs = subsRes.data ?? [];
  const allBatches = batchesRes.data ?? [];
  const allAdjustments = adjRes.data ?? [];

  const relations = await fetchPayoutRelationsForIds(
    svc,
    allOrders.map((o) => o.id),
    allSubs.map((s) => s.id)
  );

  const ordersByKitchen = groupByKitchen(allOrders);
  const subsByKitchen = groupByKitchen(allSubs);
  const batchesByKitchen = groupByKitchen(allBatches);
  const adjByKitchen = groupByKitchen(allAdjustments);

  const orderKitchenById = new Map(allOrders.map((o) => [o.id, o.kitchen_id] as const));
  const subKitchenById = new Map(allSubs.map((s) => [s.id, s.kitchen_id] as const));

  const ordRefByKitchen = new Map<string, OrderRefundRow[]>();
  for (const r of relations.ordRefRows) {
    if (!r.order_id) continue;
    const kId = orderKitchenById.get(r.order_id);
    if (!kId) continue;
    const list = ordRefByKitchen.get(kId) ?? [];
    list.push(r);
    ordRefByKitchen.set(kId, list);
  }

  const subRefByKitchen = new Map<string, SubRefundRow[]>();
  for (const r of relations.subRefRows) {
    if (!r.subscription_id) continue;
    const kId = subKitchenById.get(r.subscription_id);
    if (!kId) continue;
    const list = subRefByKitchen.get(kId) ?? [];
    list.push(r);
    subRefByKitchen.set(kId, list);
  }

  const states: KitchenPayoutComputedState[] = kitchenList.map((kitchen) =>
    buildKitchenPayoutComputedState({
      kitchen,
      candidateOrders: ordersByKitchen.get(kitchen.id) ?? [],
      candidateSubs: subsByKitchen.get(kitchen.id) ?? [],
      verifiedOrderIds: relations.verifiedOrderIds,
      verifiedSubIds: relations.verifiedSubIds,
      settledOrdMap: relations.settledOrdMap,
      settledSubMap: relations.settledSubMap,
      absorbedRefundTags: collectAbsorbedRefundTags(adjByKitchen.get(kitchen.id) ?? []),
      orderRefunds: ordRefByKitchen.get(kitchen.id) ?? [],
      subRefunds: subRefByKitchen.get(kitchen.id) ?? [],
      batches: (batchesByKitchen.get(kitchen.id) ?? []).slice(0, 50),
    })
  );

  const nameById = new Map(kitchenList.map((k) => [k.id, k.display_name] as const));
  const recentBatches = states
    .flatMap((s) =>
      s.batches.map((b) => ({ ...b, kitchenName: nameById.get(b.kitchen_id) ?? s.kitchenName }))
    )
    .sort((a, b) => (a.created_at > b.created_at ? -1 : 1))
    .slice(0, 30);

  return { states, recentBatches };
}
