// src/features/admin/payout-batch-card.tsx
// Focused AAL2 Admin payout batch card with NEFT/IMPS/UPI UTR input and SubmitButton lock.
"use client";

import { CheckCircle2, IndianRupee } from "lucide-react";
import { useState } from "react";

import { MoneyDisplay } from "@/components/patterns";
import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  StatusIndicator,
  SubmitButton,
  toast,
} from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";
import { markKitchenPayoutPaidSchema } from "@/lib/validation";
import { markKitchenPayoutPaidAction } from "@/server/actions/payouts.actions";

import type { PayoutBatchHistoryItemView } from "@/lib/domain/payouts.types";

export interface PayoutBatchCardProps {
  readonly batch: PayoutBatchHistoryItemView;
  readonly onMarkedPaid: (updated: PayoutBatchHistoryItemView) => void;
}

/** Renders an approved or paid kitchen settlement batch with a Bank UTR payment form. */
export function PayoutBatchCard({ batch, onMarkedPaid }: PayoutBatchCardProps) {
  const [bankReference, setBankReference] = useState("");
  const [notes, setNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isPaid = batch.status === "paid";
  const isSettled = isPaid || batch.status === "cancelled";

  async function handleMarkPaid() {
    setErrorMsg(null);
    const parsed = markKitchenPayoutPaidSchema.safeParse({
      payoutId: batch.id,
      bankReference,
      notes: notes.trim() || undefined,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? "Enter a valid bank UTR (4–64 characters).");
      return;
    }

    const res = await markKitchenPayoutPaidAction(parsed.data);
    if (!res.ok) {
      setErrorMsg(res.error.message);
      toast.error(res.error.message);
      return;
    }
    toast.success(`Payout marked paid (${res.data.utrReference ?? ""}). Chef notified.`);
    onMarkedPaid(res.data);
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2 pb-3">
        <div className="space-y-0.5">
          <CardTitle className="text-base">{batch.kitchenName}</CardTitle>
          <CardDescription>
            Period: {batch.periodStart} → {batch.periodEnd}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MoneyDisplay amountPaise={batch.netPayoutPaise} size="md" />
          <StatusIndicator
            label={batch.status}
            tone={isPaid ? "success" : batch.status === "approved" ? "info" : "warning"}
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-3 text-sm">
        <dl className="border-border-subtle bg-surface-muted/50 grid grid-cols-3 gap-2 rounded-[var(--radius-md)] border p-2.5 text-xs tabular-nums">
          <div>
            <dt className="text-text-tertiary">Gross</dt>
            <dd className="text-text-primary font-semibold">
              {formatInrFromPaise(batch.grossPaise)}
            </dd>
          </div>
          <div>
            <dt className="text-text-tertiary">Commission</dt>
            <dd className="text-text-primary font-semibold">
              {formatInrFromPaise(batch.commissionPaise)}
            </dd>
          </div>
          <div>
            <dt className="text-text-tertiary">Clawbacks</dt>
            <dd className="text-text-primary font-semibold">
              {formatInrFromPaise(Math.abs(batch.adjustmentsPaise))}
            </dd>
          </div>
        </dl>

        {isSettled ? (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {batch.utrReference ? (
              <Badge variant="success" className="gap-1 font-mono">
                <CheckCircle2 aria-hidden="true" className="size-3.5" />
                <span>UTR: {batch.utrReference}</span>
              </Badge>
            ) : null}
            {batch.paidAt ? (
              <span className="text-text-tertiary">Paid {formatIstDateTime(batch.paidAt)}</span>
            ) : null}
          </div>
        ) : (
          <form action={() => void handleMarkPaid()} className="space-y-2.5 pt-1">
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <label
                  htmlFor={`utr-${batch.id}`}
                  className="text-text-primary block text-xs font-medium"
                >
                  Bank UTR / NEFT Ref
                </label>
                <Input
                  id={`utr-${batch.id}`}
                  value={bankReference}
                  onChange={(e) => setBankReference(e.target.value)}
                  placeholder="NEFT/IMPS/UPI UTR"
                  className="min-h-[44px]"
                />
              </div>
              <div className="space-y-1">
                <label
                  htmlFor={`notes-${batch.id}`}
                  className="text-text-primary block text-xs font-medium"
                >
                  Settlement Note (optional)
                </label>
                <Input
                  id={`notes-${batch.id}`}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Weekly settlement payout"
                  className="min-h-[44px]"
                />
              </div>
            </div>

            {errorMsg ? (
              <p role="alert" className="text-error text-xs font-medium">
                {errorMsg}
              </p>
            ) : null}

            <SubmitButton pendingLabel="Recording UTR…" size="md" className="min-h-[48px]">
              <IndianRupee aria-hidden="true" className="size-4" />
              <span>Mark Paid (UTR)</span>
            </SubmitButton>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
