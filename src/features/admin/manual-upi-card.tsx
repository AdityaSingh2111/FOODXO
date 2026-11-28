// src/features/admin/manual-upi-card.tsx
// Focused AAL2 pending manual UPI submission card with UTR copy and Verify/Reject triggers.
"use client";

import { Check, CheckCircle2, Copy, XCircle } from "lucide-react";

import { MoneyDisplay } from "@/components/patterns";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  StatusIndicator,
} from "@/components/ui";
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
 * Displays an individual pending UPI payment submission for independent admin verification.
 */
export function ManualUpiCard({
  payment,
  copied,
  onCopyUtr,
  onVerify,
  onReject,
}: ManualUpiCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <CardTitle className="tabular-nums-currency text-base">{payment.orderNumber}</CardTitle>
          <CardDescription>
            Submitted:{" "}
            {payment.utrSubmittedAt
              ? formatIstDateTime(payment.utrSubmittedAt)
              : "Timestamp unavailable"}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MoneyDisplay amountPaise={payment.amountPaise} size="md" />
          <StatusIndicator label={payment.status.replaceAll("_", " ")} tone="info" />
        </div>
      </CardHeader>

      <CardContent>
        <div className="border-border-subtle bg-surface flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border px-3 py-2.5">
          <div>
            <p className="text-text-secondary text-xs">12-digit customer UTR</p>
            <code className="tabular-nums-currency text-text-primary font-mono text-sm font-semibold">
              {payment.submittedUtr ?? "Missing UTR"}
            </code>
          </div>

          {payment.submittedUtr ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={onCopyUtr}
              aria-label={`Copy UTR for ${payment.orderNumber}`}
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
      </CardContent>

      <CardFooter className="border-border-subtle bg-surface flex-wrap justify-end gap-2 border-t pt-3">
        <Button type="button" variant="destructive" size="md" onClick={onReject}>
          <XCircle aria-hidden="true" className="size-4" />
          <span>Reject Payment</span>
        </Button>
        <Button type="button" size="md" onClick={onVerify}>
          <CheckCircle2 aria-hidden="true" className="size-4" />
          <span>Verify Payment</span>
        </Button>
      </CardFooter>
    </Card>
  );
}
