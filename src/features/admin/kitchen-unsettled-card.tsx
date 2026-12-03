// src/features/admin/kitchen-unsettled-card.tsx
// Unsettled kitchen balance card with period range inputs and SubmitButton batch creation form.
"use client";

import { Landmark } from "lucide-react";
import { useState } from "react";

import { MoneyDisplay } from "@/components/patterns";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  SubmitButton,
  toast,
} from "@/components/ui";
import { formatInrFromPaise } from "@/lib/utils/money";
import { createKitchenPayoutBatchSchema } from "@/lib/validation";
import { createKitchenPayoutBatchAction } from "@/server/actions/payouts.actions";

import type {
  KitchenUnsettledSummaryView,
  PayoutBatchHistoryItemView,
} from "@/lib/domain/payouts.types";

export interface KitchenUnsettledCardProps {
  readonly kitchen: KitchenUnsettledSummaryView;
  readonly defaultPeriodStart: string;
  readonly defaultPeriodEnd: string;
  readonly onBatchCreated: (batch: PayoutBatchHistoryItemView) => void;
}

/** Displays one kitchen's unsettled earnings breakdown and creates an approved payout batch. */
export function KitchenUnsettledCard({
  kitchen,
  defaultPeriodStart,
  defaultPeriodEnd,
  onBatchCreated,
}: KitchenUnsettledCardProps) {
  const [periodStart, setPeriodStart] = useState(defaultPeriodStart);
  const [periodEnd, setPeriodEnd] = useState(defaultPeriodEnd);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const hasEligible = kitchen.eligibleOrderCount > 0 || kitchen.eligibleSubscriptionCount > 0;

  async function handleCreateBatch() {
    setErrorMsg(null);
    const parsed = createKitchenPayoutBatchSchema.safeParse({
      kitchenId: kitchen.kitchenId,
      periodStart,
      periodEnd,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? "Check settlement period dates.");
      return;
    }
    const res = await createKitchenPayoutBatchAction(parsed.data);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      toast.error(res.error.message);
      return;
    }
    toast.success(`Settlement batch created for ${kitchen.kitchenName}.`);
    onBatchCreated(res.data);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-3">
        <div>
          <CardTitle className="text-base">{kitchen.kitchenName}</CardTitle>
          <CardDescription>
            Commission: {(kitchen.commissionBps / 100).toFixed(2).replace(/\.00$/, "")}% ·{" "}
            {kitchen.eligibleOrderCount} orders · {kitchen.eligibleSubscriptionCount} tiffins
          </CardDescription>
        </div>
        <MoneyDisplay amountPaise={kitchen.netPayablePaise} size="md" />
      </CardHeader>

      <CardContent className="space-y-3 text-sm">
        <dl className="border-border-subtle bg-surface-muted/50 grid grid-cols-2 gap-2 rounded-[var(--radius-md)] border p-2.5 text-xs tabular-nums sm:grid-cols-4">
          <div>
            <dt className="text-text-tertiary">Gross</dt>
            <dd className="text-text-primary font-semibold">
              {formatInrFromPaise(kitchen.grossPaise)}
            </dd>
          </div>
          <div>
            <dt className="text-text-tertiary">Commission</dt>
            <dd className="text-text-primary font-semibold">
              {formatInrFromPaise(kitchen.commissionPaise)}
            </dd>
          </div>
          <div>
            <dt className="text-text-tertiary">Clawbacks</dt>
            <dd className="text-text-primary font-semibold">
              {formatInrFromPaise(kitchen.pendingClawbackPaise)}
            </dd>
          </div>
          <div>
            <dt className="text-text-tertiary">Net Payable</dt>
            <dd className="text-success font-bold">
              {formatInrFromPaise(kitchen.netPayablePaise)}
            </dd>
          </div>
        </dl>

        {hasEligible ? (
          <form action={() => void handleCreateBatch()} className="space-y-2.5 pt-1">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor={`pstart-${kitchen.kitchenId}`}
                  className="text-text-primary block text-xs font-medium"
                >
                  Period Start
                </label>
                <Input
                  id={`pstart-${kitchen.kitchenId}`}
                  type="date"
                  value={periodStart}
                  onChange={(e) => setPeriodStart(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor={`pend-${kitchen.kitchenId}`}
                  className="text-text-primary block text-xs font-medium"
                >
                  Period End
                </label>
                <Input
                  id={`pend-${kitchen.kitchenId}`}
                  type="date"
                  value={periodEnd}
                  onChange={(e) => setPeriodEnd(e.target.value)}
                  className="min-h-[44px]"
                />
              </div>
            </div>

            {errorMsg ? (
              <p role="alert" className="text-error text-xs font-medium">
                {errorMsg}
              </p>
            ) : null}

            <SubmitButton pendingLabel="Creating batch…" size="md" className="min-h-[48px]">
              <Landmark aria-hidden="true" className="size-4" />
              <span>Create Settlement Batch</span>
            </SubmitButton>
          </form>
        ) : (
          <p className="text-text-tertiary text-xs">No unsettled orders or tiffin plans pending.</p>
        )}
      </CardContent>
    </Card>
  );
}
