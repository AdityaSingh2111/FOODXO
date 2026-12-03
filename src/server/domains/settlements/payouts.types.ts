// src/server/domains/settlements/payouts.types.ts
// Re-exports client-safe payout settlement DTO interfaces for settlement domain consumers.
export type {
  AdminPayoutOverviewView,
  ChefPayoutSummaryView,
  KitchenUnsettledSummaryView,
  PayoutBatchHistoryItemView,
} from "@/lib/domain/payouts.types";
