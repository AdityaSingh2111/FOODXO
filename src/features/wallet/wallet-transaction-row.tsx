// src/features/wallet/wallet-transaction-row.tsx
// Presentational row rendering an immutable Platform Credits passbook debit or credit entry.
"use client";

import { ArrowDownLeft, ArrowUpRight, Clock } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui";
import { routes } from "@/config/routes";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { WalletSourceType, WalletTransactionItem } from "@/lib/domain/wallet.types";

const SOURCE_LABELS: Record<WalletSourceType, string> = {
  instant_refund: "Instant Refund",
  referral_reward: "Referral Reward",
  cashback: "Cashback Credit",
  admin_goodwill: "Goodwill Credit",
  order_redemption: "Order Payment",
  order_reversal: "Order Reversal",
  promo_expiry: "Promo Expired",
};

export interface WalletTransactionRowProps {
  readonly transaction: WalletTransactionItem;
}

/** Renders a single append-only wallet passbook entry with bucket, balance, and expiry cues. */
export function WalletTransactionRow({ transaction: tx }: WalletTransactionRowProps) {
  const isCredit = tx.direction === "credit";
  const signedAmount = `${isCredit ? "+" : "−"}${formatInrFromPaise(tx.amountPaise)}`;

  return (
    <li className="border-border-subtle flex flex-col gap-2 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden="true"
          className={`mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full ${
            isCredit ? "bg-success-bg text-success" : "bg-surface-muted text-text-secondary"
          }`}
        >
          {isCredit ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
        </span>
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-text-primary text-sm font-semibold">
              {SOURCE_LABELS[tx.sourceType]}
            </span>
            <Badge variant={tx.bucket === "refund" ? "info" : "neutral"}>
              {tx.bucket === "refund" ? "Refund · No Expiry" : "Promo"}
            </Badge>
          </div>
          <p className="text-text-secondary text-xs leading-relaxed break-words">
            {tx.description}
          </p>
          <div className="text-text-tertiary flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
            <span>{formatIstDateTime(tx.createdAt)}</span>
            {tx.bucket === "promo" && tx.expiresAt ? (
              <span className="inline-flex items-center gap-1">
                <Clock aria-hidden="true" className="size-3" />
                Expires {formatIstDateTime(tx.expiresAt)}
              </span>
            ) : null}
            {tx.orderId ? (
              <Link
                href={routes.customer.orderDetail(tx.orderId)}
                className="text-primary font-medium underline-offset-2 hover:underline"
              >
                View order
              </Link>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-baseline justify-between gap-2 pl-11 tabular-nums sm:flex-col sm:items-end sm:pl-0">
        <span className={`text-sm font-bold ${isCredit ? "text-success" : "text-text-primary"}`}>
          {signedAmount}
        </span>
        <span className="text-text-tertiary text-xs">
          Bal: {formatInrFromPaise(tx.balanceAfterPaise)}
        </span>
      </div>
    </li>
  );
}
