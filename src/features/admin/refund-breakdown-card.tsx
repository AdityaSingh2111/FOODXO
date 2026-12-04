// src/features/admin/refund-breakdown-card.tsx
// Presentational breakdown panel & atomic 2-step cancellation controls for subscription refunds.
"use client";

import { AlertTriangle, Calculator } from "lucide-react";

import { Button, Card, CardContent, CardHeader, CardTitle, Textarea } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { RefundDestination } from "@/lib/domain/wallet.types";
import type { ProRataRefundResult } from "@/lib/subscriptions/prorata-refund";

export interface RefundBreakdownCardProps {
  readonly calculation: ProRataRefundResult;
  readonly isManualMode: boolean;
  readonly hasSelectedSubscription: boolean;
  readonly subscriptionLabel: string | null;
  readonly adminNote: string;
  readonly destination?: RefundDestination | undefined;
  readonly confirmOpen: boolean;
  readonly submitting: boolean;
  readonly errorMsg: string | null;
  readonly onAdminNoteChange: (val: string) => void;
  readonly onDestinationChange?: ((dest: RefundDestination) => void) | undefined;
  readonly onRequestConfirm: () => void;
  readonly onCancelConfirm: () => void;
  readonly onExecuteCancel: () => void;
}

/** Displays Total Paid, Deduction/Consumed Value, Refundable UPI Amount, and 2-step execution. */
export function RefundBreakdownCard({
  calculation,
  isManualMode,
  hasSelectedSubscription,
  subscriptionLabel,
  adminNote,
  destination = "original_source",
  confirmOpen,
  submitting,
  errorMsg,
  onAdminNoteChange,
  onDestinationChange,
  onRequestConfirm,
  onCancelConfirm,
  onExecuteCancel,
}: RefundBreakdownCardProps) {
  return (
    <Card className="border-border-subtle bg-surface-muted/60">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Calculator aria-hidden="true" className="text-primary size-4" />
          <span>Live Pro-Rata Refund Breakdown</span>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4">
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="border-border-subtle bg-bg rounded-[var(--radius-md)] border p-3">
            <dt className="text-text-secondary text-xs">Total Paid</dt>
            <dd className="font-display text-text-primary mt-0.5 text-lg font-bold tabular-nums">
              {formatInrFromPaise(calculation.totalPaidPaise)}
            </dd>
          </div>

          <div className="border-border-subtle bg-bg rounded-[var(--radius-md)] border p-3">
            <dt className="text-text-secondary text-xs">
              {calculation.mode === "pre_start"
                ? "Processing Fee"
                : calculation.mode === "kitchen_failure"
                  ? "Consumed Value (Pro-Rata)"
                  : "Consumed Value Deduction"}
            </dt>
            <dd className="font-display text-text-primary mt-0.5 text-lg font-bold tabular-nums">
              {formatInrFromPaise(calculation.deductionPaise)}
            </dd>
          </div>

          <div className="border-success/35 bg-success-bg rounded-[var(--radius-md)] border p-3">
            <dt className="text-success text-xs font-semibold">Refundable UPI Amount</dt>
            <dd
              data-testid="refundable-upi-amount"
              className="font-display text-success mt-0.5 text-xl font-extrabold tabular-nums"
            >
              {formatInrFromPaise(calculation.refundablePaise)}
            </dd>
          </div>
        </dl>

        <p
          data-testid="refund-formula-summary"
          className="border-border-subtle bg-bg text-text-secondary rounded-[var(--radius-md)] border px-3 py-2 text-xs leading-relaxed"
        >
          <span className="text-text-primary font-semibold">Formula:</span>{" "}
          {calculation.formulaSummary}
        </p>

        {!isManualMode && hasSelectedSubscription ? (
          <div className="border-border-subtle space-y-3 border-t pt-4">
            {onDestinationChange ? (
              <div className="space-y-1.5" role="group" aria-label="Refund destination">
                <p className="text-text-primary text-xs font-medium">Refund destination</p>
                <div className="flex flex-wrap gap-2">
                  {(["original_source", "wallet_credits"] as const).map((dest) => (
                    <Button
                      key={dest}
                      type="button"
                      size="sm"
                      variant={destination === dest ? "primary" : "outline"}
                      aria-pressed={destination === dest}
                      onClick={() => onDestinationChange(dest)}
                      className="min-h-[44px]"
                    >
                      {dest === "wallet_credits"
                        ? `Instant ${brandConfig.name} Credits (No Expiry)`
                        : "Original Payment Source (UPI / Razorpay)"}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor="sub-cancel-note" className="text-text-primary text-sm font-medium">
                Admin cancellation &amp; refund note
              </label>
              <Textarea
                id="sub-cancel-note"
                rows={2}
                value={adminNote}
                onChange={(e) => onAdminNoteChange(e.target.value)}
                placeholder="Reason details, UPI payout instructions, or partner outage reference..."
              />
            </div>

            {errorMsg ? (
              <p role="alert" className="text-error text-xs font-medium">
                {errorMsg}
              </p>
            ) : null}

            {!confirmOpen ? (
              <Button
                type="button"
                variant="destructive"
                size="md"
                onClick={onRequestConfirm}
                className="min-h-[var(--control-hit-size)]"
              >
                Cancel Plan &amp; Record Refund
              </Button>
            ) : (
              <div className="border-error/30 bg-error-bg space-y-3 rounded-[var(--radius-md)] border p-3.5">
                <p className="text-text-primary flex items-start gap-2 text-xs font-medium">
                  <AlertTriangle aria-hidden="true" className="text-error mt-0.5 size-4 shrink-0" />
                  <span>
                    Confirm cancelling <strong>{subscriptionLabel}</strong> and{" "}
                    {destination === "wallet_credits" ? (
                      <>
                        crediting <strong>{formatInrFromPaise(calculation.refundablePaise)}</strong>{" "}
                        instantly to customer&apos;s {brandConfig.name} Credits wallet
                      </>
                    ) : (
                      <>
                        recording <strong>{formatInrFromPaise(calculation.refundablePaise)}</strong>{" "}
                        refundable to original payment source
                      </>
                    )}
                    ? Scheduled upcoming meals will be cancelled immediately.
                  </span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="destructive"
                    size="md"
                    isLoading={submitting}
                    onClick={onExecuteCancel}
                    className="min-h-[var(--control-hit-size)]"
                  >
                    {submitting ? "Cancelling plan…" : "Confirm Cancel & Record Refund"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    disabled={submitting}
                    onClick={onCancelConfirm}
                    className="min-h-[var(--control-hit-size)]"
                  >
                    Back
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <p className="text-text-tertiary text-xs">
            Manual estimate mode is read-only. Switch off Manual Estimate and select an active
            subscription to record an atomic cancellation.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
