// src/lib/domain/payouts.types.ts
// Client-safe TypeScript interfaces for Chef earnings and Admin settlement payout views.

export interface PayoutBatchHistoryItemView {
  readonly id: string;
  readonly kitchenId: string;
  readonly kitchenName: string;
  readonly periodStart: string;
  readonly periodEnd: string;
  readonly grossPaise: number;
  readonly commissionPaise: number;
  readonly adjustmentsPaise: number;
  readonly netPayoutPaise: number;
  readonly status: string;
  readonly utrReference: string | null;
  readonly paidAt: string | null;
  readonly notes: string | null;
  readonly createdAt: string;
}

export interface KitchenUnsettledSummaryView {
  readonly kitchenId: string;
  readonly kitchenName: string;
  readonly commissionBps: number;
  readonly eligibleOrderCount: number;
  readonly eligibleSubscriptionCount: number;
  readonly grossPaise: number;
  readonly commissionPaise: number;
  readonly gatewayFeeSharePaise: number;
  readonly pendingClawbackPaise: number;
  readonly netPayablePaise: number;
}

export interface ChefPayoutSummaryView {
  readonly kitchenId: string;
  readonly kitchenName: string;
  readonly commissionBps: number;
  readonly totalPaidOutPaise: number;
  readonly unsettled: KitchenUnsettledSummaryView;
  readonly batches: readonly PayoutBatchHistoryItemView[];
}

export interface AdminPayoutOverviewView {
  readonly kitchens: readonly KitchenUnsettledSummaryView[];
  readonly batches: readonly PayoutBatchHistoryItemView[];
}
