// src/lib/domain/wallet.types.ts
// Client-safe domain contracts for Platform Credits Wallet balances, passbook rows, and splits.
// Kept pure TypeScript with zero server, React, or Supabase runtime imports.

/** Two segregated wallet credit buckets per RBI closed-loop store-credit accounting. */
export type WalletBucket = "refund" | "promo";

/** Entry direction on the append-only wallet passbook ledger. */
export type WalletDirection = "credit" | "debit";

/** Validated immutable transaction source taxonomy. */
export type WalletSourceType =
  | "instant_refund"
  | "referral_reward"
  | "cashback"
  | "admin_goodwill"
  | "order_redemption"
  | "order_reversal"
  | "promo_expiry";

/** Voluntary refund settlement destination (Original Source always remains available). */
export type RefundDestination = "original_source" | "wallet_credits";

/** Current customer wallet balance split shown on Checkout and `/wallet`. */
export interface WalletBalanceSummary {
  readonly walletEnabled: boolean;
  readonly refundBalancePaise: number;
  readonly promoBalancePaise: number;
  readonly availableBalancePaise: number;
  readonly nextPromoExpiryAt: string | null;
}

/** Single append-only transaction row displayed in the `/wallet` passbook. */
export interface WalletTransactionItem {
  readonly id: string;
  readonly direction: WalletDirection;
  readonly bucket: WalletBucket;
  readonly sourceType: WalletSourceType;
  readonly amountPaise: number;
  readonly remainingPaise: number;
  readonly balanceAfterPaise: number;
  readonly orderId: string | null;
  readonly subscriptionId: string | null;
  readonly refundId: string | null;
  readonly description: string;
  readonly expiresAt: string | null;
  readonly createdAt: string;
}

/** Complete SSR payload returned for the authenticated `/wallet` passbook view. */
export interface WalletPassbookData {
  readonly summary: WalletBalanceSummary;
  readonly promoExpiryDays: number;
  readonly transactions: readonly WalletTransactionItem[];
}

/** Pure FIFO split of an order total against available promo and refund wallet balances. */
export interface WalletCheckoutSplit {
  readonly walletAppliedPaise: number;
  readonly walletPromoAppliedPaise: number;
  readonly walletRefundAppliedPaise: number;
  readonly netPayablePaise: number;
  readonly coversFullOrder: boolean;
}

/** Structured server response from atomic `rpc_apply_wallet_to_order`. */
export interface WalletApplyResult {
  readonly appliedPaise: number;
  readonly promoAppliedPaise: number;
  readonly refundAppliedPaise: number;
  readonly netPayablePaise: number;
  readonly remainingRefundBalancePaise: number;
  readonly remainingPromoBalancePaise: number;
  readonly settledByWallet: boolean;
  readonly idempotentReplay: boolean;
}
