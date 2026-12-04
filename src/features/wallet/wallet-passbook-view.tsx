// src/features/wallet/wallet-passbook-view.tsx
// Accessible customer `/wallet` passbook displaying segregated Refund & Promo buckets and filter tabs.
"use client";

import { RefreshCw, ShieldCheck, UtensilsCrossed, Wallet } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { MoneyDisplay } from "@/components/patterns";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
} from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { routes } from "@/config/routes";
import { WalletTransactionRow } from "@/features/wallet/wallet-transaction-row";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { getMyWalletPassbookAction } from "@/server/actions/wallet.actions";

import type { WalletPassbookData } from "@/lib/domain/wallet.types";
import type { WalletFilterTab } from "@/lib/validation/wallet.schema";

export interface WalletPassbookViewProps {
  readonly initialData: WalletPassbookData;
}

const FILTER_TABS: readonly { readonly id: WalletFilterTab; readonly label: string }[] = [
  { id: "all", label: "All" },
  { id: "credits", label: "Credits" },
  { id: "spent", label: "Spent" },
];

/** Renders authenticated `${brandConfig.name} Credits` balance buckets and passbook ledger. */
export function WalletPassbookView({ initialData }: WalletPassbookViewProps) {
  const [data, setData] = useState<WalletPassbookData>(initialData);
  const [activeTab, setActiveTab] = useState<WalletFilterTab>("all");
  const [isRefreshing, setIsRefreshing] = useState(false);

  const visibleTransactions = data.transactions.filter((tx) => {
    if (activeTab === "credits") return tx.direction === "credit";
    if (activeTab === "spent") return tx.direction === "debit";
    return true;
  });

  async function handleRefresh() {
    setIsRefreshing(true);
    try {
      const res = await getMyWalletPassbookAction({ tab: "all", limit: 50 });
      if (res.ok) setData(res.data);
    } finally {
      setIsRefreshing(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="font-display text-text-primary text-2xl font-bold tracking-tight sm:text-3xl">
            {brandConfig.name} Credits
          </h1>
          <p className="text-text-secondary text-sm">
            Instant store-credit passbook across non-expiring refund credits and promotional
            rewards.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="md"
            isLoading={isRefreshing}
            onClick={() => void handleRefresh()}
            className="min-h-[44px]"
          >
            <RefreshCw aria-hidden="true" className="size-4" />
            <span>Refresh</span>
          </Button>
          <Button asChild size="lg" className="min-h-[48px]">
            <Link href={routes.public.kitchens}>
              <UtensilsCrossed aria-hidden="true" className="size-4" />
              <span>Order Food</span>
            </Link>
          </Button>
        </div>
      </div>

      <section aria-labelledby="wallet-summary-heading" className="grid gap-3 sm:grid-cols-3">
        <h2 id="wallet-summary-heading" className="sr-only">
          Balance summary
        </h2>
        <Card className="border-primary/25 bg-primary-subtle/25">
          <CardHeader className="pb-2">
            <CardDescription className="text-text-secondary text-xs font-medium">
              Total Available Credits
            </CardDescription>
            <CardTitle className="tabular-nums">
              <MoneyDisplay amountPaise={data.summary.availableBalancePaise} size="lg" />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-text-secondary text-xs">
            Auto-redeemed promo credits first at checkout.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardDescription className="text-text-secondary text-xs font-medium">
                Refund Credits
              </CardDescription>
              <Badge variant="info">No Expiry</Badge>
            </div>
            <CardTitle className="tabular-nums">
              <MoneyDisplay amountPaise={data.summary.refundBalancePaise} size="lg" />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-text-secondary text-xs">
            Voluntary instant order &amp; tiffin refunds never expire.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between gap-2">
              <CardDescription className="text-text-secondary text-xs font-medium">
                Promo &amp; Referral Credits
              </CardDescription>
              <Badge variant="neutral">Valid {data.promoExpiryDays}d</Badge>
            </div>
            <CardTitle className="tabular-nums">
              <MoneyDisplay amountPaise={data.summary.promoBalancePaise} size="lg" />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-text-secondary text-xs">
            {data.summary.nextPromoExpiryAt
              ? `Next expiry: ${formatIstDateTime(data.summary.nextPromoExpiryAt)}`
              : `Promotional grants expire after ${data.promoExpiryDays} days.`}
          </CardContent>
        </Card>
      </section>

      <div
        role="note"
        className="border-border-subtle bg-surface-muted/60 text-text-secondary flex items-start gap-2.5 rounded-[var(--radius-md)] border px-3.5 py-2.5 text-xs"
      >
        <ShieldCheck aria-hidden="true" className="text-primary mt-0.5 size-4 shrink-0" />
        <span>
          Closed-loop store credits valid exclusively for food &amp; tiffin orders on{" "}
          {brandConfig.name}. Cannot be topped up via UPI/card, withdrawn to a bank account, or
          transferred to another user.
        </span>
      </div>

      <section aria-labelledby="wallet-ledger-heading">
        <h2 id="wallet-ledger-heading" className="sr-only">
          Passbook history
        </h2>
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base">Passbook ledger</CardTitle>
              <CardDescription>
                Immutable chronological record of every credit &amp; debit.
              </CardDescription>
            </div>
            <div role="tablist" aria-label="Filter passbook entries" className="flex gap-1.5">
              {FILTER_TABS.map((tab) => (
                <Button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab.id}
                  size="sm"
                  variant={activeTab === tab.id ? "primary" : "outline"}
                  onClick={() => setActiveTab(tab.id)}
                  className="min-h-[44px]"
                >
                  {tab.label}
                </Button>
              ))}
            </div>
          </CardHeader>

          <CardContent>
            {visibleTransactions.length === 0 ? (
              <EmptyState
                icon={<Wallet className="size-5" />}
                title="No passbook entries yet"
                description="Voluntary instant refunds and referral rewards appear here automatically."
              />
            ) : (
              <ul aria-label="Wallet transactions" className="divide-border-subtle divide-y">
                {visibleTransactions.map((tx) => (
                  <WalletTransactionRow key={tx.id} transaction={tx} />
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
