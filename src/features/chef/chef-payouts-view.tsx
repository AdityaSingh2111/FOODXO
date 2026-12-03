// src/features/chef/chef-payouts-view.tsx
// Responsive Chef earnings KPI cards and historical payout ledger (/chef/payouts).
import { IndianRupee, Receipt } from "lucide-react";

import { MoneyDisplay } from "@/components/patterns";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  StatusIndicator,
} from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { ChefPayoutSummaryView } from "@/lib/domain/payouts.types";

export interface ChefPayoutsViewProps {
  readonly summary: ChefPayoutSummaryView;
}

function getBatchTone(status: string): "success" | "info" | "warning" | "danger" {
  if (status === "paid") return "success";
  if (status === "approved") return "info";
  if (status === "cancelled") return "danger";
  return "warning";
}

/** Displays Chef unsettled payout balance, effective commission %, and settled batch ledger. */
export function ChefPayoutsView({ summary }: ChefPayoutsViewProps) {
  const commissionPct = (summary.commissionBps / 100).toFixed(2).replace(/\.00$/, "");

  return (
    <div className="space-y-4 sm:space-y-6">
      <header className="space-y-1">
        <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
          Earnings &amp; Payouts
        </h1>
        <p className="text-text-secondary text-sm">
          Track settled earnings and upcoming payout batches for{" "}
          <strong className="text-text-primary">{summary.kitchenName}</strong>.
        </p>
      </header>

      <section aria-labelledby="chef-payout-kpis-heading" className="grid gap-3 sm:grid-cols-3">
        <h2 id="chef-payout-kpis-heading" className="sr-only">
          Payout KPIs
        </h2>
        <Card className="border-primary/25 bg-primary/5">
          <CardHeader className="pb-2">
            <CardDescription>Unsettled Payable Balance</CardDescription>
            <CardTitle className="tabular-nums-currency text-2xl sm:text-3xl">
              <MoneyDisplay amountPaise={summary.unsettled.netPayablePaise} size="lg" />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-text-secondary text-xs tabular-nums">
            {summary.unsettled.eligibleOrderCount} orders ·{" "}
            {summary.unsettled.eligibleSubscriptionCount} tiffin plans awaiting settlement
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Total Paid Out</CardDescription>
            <CardTitle className="tabular-nums-currency text-2xl sm:text-3xl">
              <MoneyDisplay amountPaise={summary.totalPaidOutPaise} size="lg" />
            </CardTitle>
          </CardHeader>
          <CardContent className="text-text-secondary text-xs">
            Cumulative bank/UPI settlements transferred
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Platform Commission Rate</CardDescription>
            <CardTitle className="tabular-nums-currency text-2xl sm:text-3xl">
              {commissionPct}%
            </CardTitle>
          </CardHeader>
          <CardContent className="text-text-secondary text-xs tabular-nums">
            Gross unsettled: {formatInrFromPaise(summary.unsettled.grossPaise)} · Clawbacks:{" "}
            {formatInrFromPaise(summary.unsettled.pendingClawbackPaise)}
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="chef-payout-history-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="chef-payout-history-heading"
            className="font-display text-text-primary flex items-center gap-2 text-lg font-bold"
          >
            <Receipt aria-hidden="true" className="text-primary size-4" />
            <span>Settlement History</span>
          </h2>
          <Badge variant="neutral" className="tabular-nums">
            {summary.batches.length} batches
          </Badge>
        </div>

        {summary.batches.length === 0 ? (
          <EmptyState
            icon={<IndianRupee className="size-5" />}
            title="No payout batches settled yet"
            description="Verified orders and daily tiffin subscriptions accumulate in your unsettled balance until ops releases your periodic payout batch."
          />
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {summary.batches.map((b) => (
                <Card key={b.id}>
                  <CardContent className="space-y-2 p-4 text-xs tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-text-primary font-semibold">
                        {b.periodStart} → {b.periodEnd}
                      </span>
                      <StatusIndicator label={b.status} tone={getBatchTone(b.status)} />
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <span className="text-text-secondary">
                        Gross: {formatInrFromPaise(b.grossPaise)}
                      </span>
                      <span className="text-text-secondary">
                        Comm: {formatInrFromPaise(b.commissionPaise)}
                      </span>
                      <span className="text-text-secondary">
                        Clawbacks: {formatInrFromPaise(Math.abs(b.adjustmentsPaise))}
                      </span>
                      <span className="text-text-primary font-bold">
                        Net: {formatInrFromPaise(b.netPayoutPaise)}
                      </span>
                    </div>
                    {b.utrReference ? (
                      <p className="text-text-secondary font-mono">Bank UTR: {b.utrReference}</p>
                    ) : null}
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="border-border-subtle bg-surface hidden overflow-x-auto rounded-[var(--card-radius)] border md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-border-subtle text-text-secondary border-b text-xs uppercase">
                    <th className="px-4 py-3 font-semibold">Period</th>
                    <th className="px-3 py-3 text-right font-semibold">Gross</th>
                    <th className="px-3 py-3 text-right font-semibold">Commission</th>
                    <th className="px-3 py-3 text-right font-semibold">Clawbacks</th>
                    <th className="px-3 py-3 text-right font-semibold">Net Paid</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Bank UTR</th>
                  </tr>
                </thead>
                <tbody className="divide-border-subtle divide-y tabular-nums">
                  {summary.batches.map((b) => (
                    <tr key={b.id}>
                      <td className="text-text-primary px-4 py-3 font-medium">
                        {b.periodStart} → {b.periodEnd}
                      </td>
                      <td className="px-3 py-3 text-right">{formatInrFromPaise(b.grossPaise)}</td>
                      <td className="text-text-secondary px-3 py-3 text-right">
                        {formatInrFromPaise(b.commissionPaise)}
                      </td>
                      <td className="text-text-secondary px-3 py-3 text-right">
                        {formatInrFromPaise(Math.abs(b.adjustmentsPaise))}
                      </td>
                      <td className="text-text-primary px-3 py-3 text-right font-semibold">
                        {formatInrFromPaise(b.netPayoutPaise)}
                      </td>
                      <td className="px-3 py-3">
                        <StatusIndicator label={b.status} tone={getBatchTone(b.status)} />
                      </td>
                      <td className="text-text-secondary px-4 py-3 font-mono text-xs">
                        {b.utrReference
                          ? `${b.utrReference}${b.paidAt ? ` (${formatIstDateTime(b.paidAt)})` : ""}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
