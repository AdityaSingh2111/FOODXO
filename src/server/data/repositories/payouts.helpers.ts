// src/server/data/repositories/payouts.helpers.ts
// Pure mappers assembling unsettled earnings, clawback deductions, and summary metrics from DB rows.
import "server-only";

import {
  calculateKitchenSettlementSummary,
  computeKitchenClawbackSharePaise,
} from "@/lib/domain/settlement.engine";
import { getIstDateString } from "@/lib/utils/time";

import type { KitchenSettlementSummary } from "@/lib/domain/settlement.engine";
import type { Tables } from "@/server/data/database.types";

export interface UnsettledOrderCandidate {
  readonly id: string;
  readonly orderNumber: string;
  readonly subtotalPaise: number;
  readonly packagingFeePaise: number;
  readonly platformFeePaise: number;
  readonly kitchenNetPaise: number;
  readonly createdAt: string;
}

export interface UnsettledSubscriptionCandidate {
  readonly id: string;
  readonly subscriptionNumber: string;
  readonly totalPaise: number;
  readonly startDate: string;
  readonly kitchenNetPaise: number;
}

export interface PendingClawbackCandidate {
  readonly refundId: string;
  readonly referenceLabel: string;
  readonly clawbackPaise: number;
}

export interface KitchenPayoutComputedState {
  readonly kitchenId: string;
  readonly kitchenName: string;
  readonly ownerProfileId: string;
  readonly commissionBps: number;
  readonly orders: readonly UnsettledOrderCandidate[];
  readonly subscriptions: readonly UnsettledSubscriptionCandidate[];
  readonly clawbacks: readonly PendingClawbackCandidate[];
  readonly summary: KitchenSettlementSummary;
  readonly totalPaidOutPaise: number;
  readonly batches: readonly Tables<"kitchen_payouts">[];
}

function toIstDateString(isoTimestamp: string): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return isoTimestamp.slice(0, 10);
  return getIstDateString(dt);
}

/** Computes unsettled orders, subscriptions, and unabsorbed refund clawbacks from raw query sets. */
export function buildKitchenPayoutComputedState(params: {
  readonly kitchen: {
    readonly id: string;
    readonly display_name: string;
    readonly owner_profile_id: string;
    readonly commission_bps: number;
  };
  readonly candidateOrders: readonly {
    readonly id: string;
    readonly order_number: string;
    readonly subtotal_paise: number;
    readonly packaging_fee_paise: number;
    readonly platform_fee_paise: number;
    readonly kitchen_net_paise: number;
    readonly grand_total_paise: number;
    readonly created_at: string;
  }[];
  readonly candidateSubs: readonly {
    readonly id: string;
    readonly subscription_number: string;
    readonly total_paise: number;
    readonly start_date: string;
    readonly status?: string | undefined;
  }[];
  readonly verifiedOrderIds: ReadonlySet<string>;
  readonly verifiedSubIds: ReadonlySet<string>;
  readonly settledOrdMap: ReadonlyMap<string, number>;
  readonly settledSubMap: ReadonlyMap<string, number>;
  readonly absorbedRefundTags: ReadonlySet<string>;
  readonly orderRefunds: readonly {
    readonly id: string;
    readonly order_id: string | null;
    readonly amount_paise: number;
  }[];
  readonly subRefunds: readonly {
    readonly id: string;
    readonly subscription_id: string | null;
    readonly amount_paise: number;
  }[];
  readonly batches: readonly Tables<"kitchen_payouts">[];
  readonly periodWindow?: { readonly periodStart: string; readonly periodEnd: string } | undefined;
}): KitchenPayoutComputedState {
  const { kitchen, periodWindow } = params;
  const eligibleOrders: UnsettledOrderCandidate[] = params.candidateOrders
    .filter((o) => {
      if (!params.verifiedOrderIds.has(o.id) || params.settledOrdMap.has(o.id)) return false;
      if (!periodWindow) return true;
      const dt = toIstDateString(o.created_at);
      return dt >= periodWindow.periodStart && dt <= periodWindow.periodEnd;
    })
    .map((o) => ({
      id: o.id,
      orderNumber: o.order_number,
      subtotalPaise: o.subtotal_paise,
      packagingFeePaise: o.packaging_fee_paise,
      platformFeePaise: o.platform_fee_paise,
      kitchenNetPaise: o.kitchen_net_paise + o.packaging_fee_paise,
      createdAt: o.created_at,
    }));

  const unsettledSubRefundById = new Map<string, number>();
  for (const r of params.subRefunds) {
    if (!r.subscription_id || params.settledSubMap.has(r.subscription_id)) continue;
    unsettledSubRefundById.set(
      r.subscription_id,
      (unsettledSubRefundById.get(r.subscription_id) ?? 0) + r.amount_paise
    );
  }

  const eligibleSubs: UnsettledSubscriptionCandidate[] = params.candidateSubs
    .filter((s) => {
      if (!params.verifiedSubIds.has(s.id) || params.settledSubMap.has(s.id)) return false;
      if (!periodWindow) return true;
      return s.start_date >= periodWindow.periodStart && s.start_date <= periodWindow.periodEnd;
    })
    .flatMap((s) => {
      const refundedBeforeSettle =
        s.status === "cancelled" ? (unsettledSubRefundById.get(s.id) ?? 0) : 0;
      const effectiveTotalPaise = Math.max(0, s.total_paise - refundedBeforeSettle);
      if (effectiveTotalPaise === 0) return [];
      const fee = Math.round((effectiveTotalPaise * kitchen.commission_bps) / 10_000);
      return [
        {
          id: s.id,
          subscriptionNumber: s.subscription_number,
          totalPaise: effectiveTotalPaise,
          startDate: s.start_date,
          kitchenNetPaise: Math.max(0, effectiveTotalPaise - fee),
        },
      ];
    });

  const orderMap = new Map(params.candidateOrders.map((o) => [o.id, o]));
  const subMap = new Map(params.candidateSubs.map((s) => [s.id, s]));
  const clawbacks: PendingClawbackCandidate[] = [];

  for (const r of params.orderRefunds) {
    if (!r.order_id || params.absorbedRefundTags.has(r.id)) continue;
    const settledShare = params.settledOrdMap.get(r.order_id);
    const ord = orderMap.get(r.order_id);
    if (!settledShare || !ord) continue;
    const share = computeKitchenClawbackSharePaise({
      refundAmountPaise: r.amount_paise,
      paidTotalPaise: ord.grand_total_paise,
      settledKitchenNetPaise: settledShare,
    });
    if (share > 0) {
      clawbacks.push({ refundId: r.id, referenceLabel: ord.order_number, clawbackPaise: share });
    }
  }

  for (const r of params.subRefunds) {
    if (!r.subscription_id || params.absorbedRefundTags.has(r.id)) continue;
    const settledShare = params.settledSubMap.get(r.subscription_id);
    const sub = subMap.get(r.subscription_id);
    if (!settledShare || !sub) continue;
    const share = computeKitchenClawbackSharePaise({
      refundAmountPaise: r.amount_paise,
      paidTotalPaise: sub.total_paise,
      settledKitchenNetPaise: settledShare,
    });
    if (share > 0) {
      clawbacks.push({
        refundId: r.id,
        referenceLabel: sub.subscription_number,
        clawbackPaise: share,
      });
    }
  }

  const totalPendingClawback = clawbacks.reduce((s, c) => s + c.clawbackPaise, 0);
  const summary = calculateKitchenSettlementSummary({
    orders: eligibleOrders,
    subscriptions: eligibleSubs,
    commissionBps: kitchen.commission_bps,
    pendingClawbackPaise: totalPendingClawback,
  });

  const totalPaidOutPaise = params.batches
    .filter((b) => b.status === "paid")
    .reduce((sum, b) => sum + b.net_payout_paise, 0);

  return {
    kitchenId: kitchen.id,
    kitchenName: kitchen.display_name,
    ownerProfileId: kitchen.owner_profile_id,
    commissionBps: kitchen.commission_bps,
    orders: eligibleOrders,
    subscriptions: eligibleSubs,
    clawbacks,
    summary,
    totalPaidOutPaise,
    batches: params.batches,
  };
}
