// src/features/admin/manual-upi-card.tsx
// High-throughput AAL2 pending manual UPI submission row on desktop and clean stacked card on mobile.
"use client";

import { Check, CheckCircle2, Copy, XCircle } from "lucide-react";

import { MoneyDisplay } from "@/components/patterns";
import { Button, Card, StatusIndicator } from "@/components/ui";
import { formatIstDateTime } from "@/lib/utils/ist-format";

import type { ManualUpiPaymentStatus } from "@/lib/domain/state-machines";

export interface PendingManualUpiItemView {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly amountPaise: number;
  readonly status: ManualUpiPaymentStatus;
  readonly submittedUtr: string | null;
  readonly utrSubmittedAt: string | null;
}

export interface ManualUpiCardProps {
  readonly payment: PendingManualUpiItemView;
  readonly copied: boolean;
  readonly onCopyUtr: () => void;
  readonly onVerify: () => void;
  readonly onReject: () => void;
}

/**
 * Displays an individual pending UPI payment submission in a compact horizontal reconciliation row on
 * `md+` screens and stacked layout on mobile for independent AAL2 verification.
 */
export function ManualUpiCard({
  payment,
  copied,
  onCopyUtr,
  onVerify,
  onReject,
}: ManualUpiCardProps) {
  return (
    <Card className="p-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-4">
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 md:flex-nowrap md:justify-start md:gap-4">
          <div className="min-w-[8.5rem] space-y-0.5">
            <p className="tabular-nums-currency text-text-primary font-mono text-sm font-bold uppercase sm:text-base">
              {payment.orderNumber}
            </p>
            <p className="text-text-tertiary text-xs">
              {payment.utrSubmittedAt
                ? formatIstDateTime(payment.utrSubmittedAt)
                : "Timestamp unavailable"}
            </p>
          </div>

          <div className="flex items-center gap-2 md:min-w-[9rem]">
            <MoneyDisplay amountPaise={payment.amountPaise} size="md" />
            <StatusIndicator label={payment.status.replaceAll("_", " ")} tone="info" />
          </div>

          <div className="border-border-subtle bg-surface-muted/40 flex w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border px-3 py-1.5 md:w-auto md:min-w-[14rem]">
            <div className="min-w-0">
              <p className="text-text-tertiary text-[11px]">12-digit UTR</p>
              <code className="tabular-nums-currency text-text-primary font-mono text-sm font-semibold">
                {payment.submittedUtr ?? "Missing UTR"}
              </code>
            </div>
            {payment.submittedUtr ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onCopyUtr}
                aria-label={`Copy UTR for ${payment.orderNumber}`}
                className="min-h-[var(--control-hit-size)] shrink-0"
              >
                {copied ? (
                  <Check aria-hidden="true" className="size-4" />
                ) : (
                  <Copy aria-hidden="true" className="size-4" />
                )}
                <span>{copied ? "Copied" : "Copy UTR"}</span>
              </Button>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="destructive" size="md" onClick={onReject}>
            <XCircle aria-hidden="true" className="size-4" />
            <span>Reject Payment</span>
          </Button>
          <Button type="button" size="md" onClick={onVerify}>
            <CheckCircle2 aria-hidden="true" className="size-4" />
            <span>Verify Payment</span>
          </Button>
        </div>
      </div>
    </Card>
  );
}
