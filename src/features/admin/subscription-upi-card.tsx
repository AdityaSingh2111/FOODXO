// src/features/admin/subscription-upi-card.tsx
// FIFO card presenting a submitted tiffin subscription UPI UTR entry for atomic AAL2 verification.
"use client";

import { Check, Copy } from "lucide-react";

import { Badge, Button } from "@/components/ui";
import { formatIstDateTime, formatIstServiceDate } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { AdminPendingSubscriptionItem } from "@/features/subscriptions/types";

export interface SubscriptionUpiCardProps {
  /** Subscription UTR item pending AAL2 admin verification. */
  readonly item: AdminPendingSubscriptionItem;
  /** True right after copying this item's 12-digit UTR. */
  readonly copied: boolean;
  /** Copies the 12-digit UTR to the clipboard. */
  readonly onCopyUtr: () => void;
  /** Opens rejection confirmation dialog. */
  readonly onReject: () => void;
  /** Opens activation confirmation dialog. */
  readonly onVerify: () => void;
}

/** Renders a single pending subscription UPI verification card with 1-click Copy UTR and Verify/Reject controls. */
export function SubscriptionUpiCard({
  item,
  copied,
  onCopyUtr,
  onReject,
  onVerify,
}: SubscriptionUpiCardProps) {
  return (
    <div
      data-subscription-id={item.id}
      className="border-border-subtle bg-surface flex flex-col justify-between gap-3 rounded-[var(--card-radius)] border p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5"
    >
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-text-primary font-mono text-sm font-bold">
            {item.subscriptionNumber}
          </span>
          <Badge variant="info">{item.planName}</Badge>
          <Badge variant="neutral">{item.totalCredits} meals</Badge>
        </div>
        <p className="text-text-secondary text-sm">
          {item.customerName} · {item.kitchenName} · Starts {formatIstServiceDate(item.startDate)}
        </p>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-text-primary font-semibold">
            {formatInrFromPaise(item.totalPaise)}
          </span>
          {item.upiUtr ? (
            <Button
              type="button"
              variant="ghost"
              size="md"
              className="h-auto min-h-[var(--control-hit-size)] px-2 font-mono text-xs"
              onClick={onCopyUtr}
            >
              <span>UTR: {item.upiUtr}</span>
              {copied ? (
                <Check aria-hidden="true" className="text-success size-3.5" />
              ) : (
                <Copy aria-hidden="true" className="size-3.5" />
              )}
            </Button>
          ) : null}
          {item.paymentSubmittedAt ? (
            <span className="text-text-tertiary">
              Submitted {formatIstDateTime(item.paymentSubmittedAt)}
            </span>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" size="md" onClick={onReject}>
          Reject UTR
        </Button>
        <Button type="button" size="md" onClick={onVerify}>
          Verify &amp; Activate
        </Button>
      </div>
    </div>
  );
}
