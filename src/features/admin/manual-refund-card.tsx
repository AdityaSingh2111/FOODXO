// src/features/admin/manual-refund-card.tsx
// Focused AAL2 manual refund review card exposing valid 4-state transitions.
"use client";

import { CheckCircle2, Send, XCircle } from "lucide-react";

import { MoneyDisplay } from "@/components/patterns";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  StatusIndicator,
} from "@/components/ui";
import { canTransitionManualRefund } from "@/lib/domain/state-machines";
import { formatIstDateTime } from "@/lib/utils/ist-format";

import type { ManualRefundStatus } from "@/lib/domain/state-machines";

export interface PendingManualRefundItemView {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly paymentId: string;
  readonly paymentUtr: string | null;
  readonly amountPaise: number;
  readonly status: ManualRefundStatus;
  readonly reasonCode: string;
  readonly reasonNote: string;
  readonly createdAt: string;
}

export interface ManualRefundCardProps {
  readonly refund: PendingManualRefundItemView;
  readonly onApprove: () => void;
  readonly onReject: () => void;
  readonly onProcess: () => void;
}

/**
 * Displays a pending manual refund item with only allowed `MANUAL_REFUND_TRANSITION_MAP` actions.
 */
export function ManualRefundCard({
  refund,
  onApprove,
  onReject,
  onProcess,
}: ManualRefundCardProps) {
  const canApprove = canTransitionManualRefund(refund.status, "approved", "admin");
  const canReject = canTransitionManualRefund(refund.status, "rejected", "admin");
  const canProcess = canTransitionManualRefund(refund.status, "processed", "admin");

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <CardTitle className="tabular-nums-currency text-base">{refund.orderNumber}</CardTitle>
          <CardDescription>
            Requested {formatIstDateTime(refund.createdAt)} · Reason:{" "}
            {refund.reasonCode.replaceAll("_", " ")}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MoneyDisplay amountPaise={refund.amountPaise} size="md" />
          <StatusIndicator
            label={refund.status}
            tone={refund.status === "approved" ? "info" : "warning"}
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-2 text-sm">
        <p className="text-text-primary">{refund.reasonNote}</p>
        <div className="flex flex-wrap gap-2">
          <Badge variant="neutral">Payment: {refund.paymentId.slice(0, 8)}…</Badge>
          {refund.paymentUtr ? <Badge variant="neutral">UTR: {refund.paymentUtr}</Badge> : null}
        </div>
      </CardContent>

      <CardFooter className="border-border-subtle bg-surface flex-wrap justify-end gap-2 border-t pt-3">
        {canReject ? (
          <Button type="button" variant="destructive" size="md" onClick={onReject}>
            <XCircle aria-hidden="true" className="size-4" />
            <span>Reject</span>
          </Button>
        ) : null}
        {canApprove ? (
          <Button type="button" size="md" onClick={onApprove}>
            <CheckCircle2 aria-hidden="true" className="size-4" />
            <span>Approve</span>
          </Button>
        ) : null}
        {canProcess ? (
          <Button type="button" size="md" onClick={onProcess}>
            <Send aria-hidden="true" className="size-4" />
            <span>Mark Processed</span>
          </Button>
        ) : null}
      </CardFooter>
    </Card>
  );
}
