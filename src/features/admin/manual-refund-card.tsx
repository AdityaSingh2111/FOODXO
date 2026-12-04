// src/features/admin/manual-refund-card.tsx
// Focused AAL2 refund review card supporting Manual UPI 4-state transitions and Razorpay auto-refunds.
"use client";

import { AlertCircle, CheckCircle2, Send, Sparkles, Wallet, XCircle } from "lucide-react";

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
import { formatInrFromPaise } from "@/lib/utils/money";

import type { ManualRefundStatus } from "@/lib/domain/state-machines";

export interface PendingManualRefundItemView {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: string;
  readonly targetType?: "order" | "subscription" | undefined;
  readonly paymentId: string;
  readonly paymentRail?: "manual_upi" | "razorpay" | undefined;
  readonly paymentUtr: string | null;
  readonly razorpayPaymentId?: string | null | undefined;
  readonly paidAmountPaise?: number | undefined;
  readonly alreadyRefundedPaise?: number | undefined;
  readonly refundableRemainingPaise?: number | undefined;
  readonly amountPaise: number;
  readonly status: ManualRefundStatus;
  readonly providerRefundId?: string | null | undefined;
  readonly providerRefundStatus?: string | null | undefined;
  readonly failureReason?: string | null | undefined;
  readonly reasonCode: string;
  readonly reasonNote: string;
  readonly createdAt: string;
}

export interface ManualRefundCardProps {
  readonly refund: PendingManualRefundItemView;
  readonly onApprove: () => void;
  readonly onReject: () => void;
  readonly onProcess: () => void;
  readonly onIssueRazorpay?: (() => void) | undefined;
  readonly onIssueWalletRefund?: (() => void) | undefined;
  readonly isGatewayBusy?: boolean | undefined;
}

/**
 * Displays a pending refund item across Manual UPI, Automated Razorpay, and Instant Wallet Credits.
 */
export function ManualRefundCard({
  refund,
  onApprove,
  onReject,
  onProcess,
  onIssueRazorpay,
  onIssueWalletRefund,
  isGatewayBusy = false,
}: ManualRefundCardProps) {
  const isRazorpay = refund.paymentRail === "razorpay";
  const canApprove = !isRazorpay && canTransitionManualRefund(refund.status, "approved", "admin");
  const canReject = canTransitionManualRefund(refund.status, "rejected", "admin");
  const canProcess = !isRazorpay && canTransitionManualRefund(refund.status, "processed", "admin");
  const canIssueRazorpay =
    isRazorpay &&
    Boolean(onIssueRazorpay) &&
    refund.status !== "processed" &&
    refund.status !== "rejected" &&
    refund.providerRefundStatus !== "pending";
  const canIssueWallet =
    Boolean(onIssueWalletRefund) && refund.status !== "processed" && refund.status !== "rejected";

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="tabular-nums-currency text-base">{refund.orderNumber}</CardTitle>
            {refund.paymentRail ? (
              <Badge variant={isRazorpay ? "info" : "neutral"}>
                {isRazorpay ? "Razorpay Automated" : "Manual UPI"}
              </Badge>
            ) : null}
            {refund.targetType === "subscription" ? (
              <Badge variant="neutral">Tiffin Plan</Badge>
            ) : null}
          </div>
          <CardDescription>
            Requested {formatIstDateTime(refund.createdAt)} · Reason:{" "}
            {refund.reasonCode.replaceAll("_", " ")}
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MoneyDisplay amountPaise={refund.amountPaise} size="md" />
          <StatusIndicator
            label={
              refund.providerRefundStatus
                ? `gateway: ${refund.providerRefundStatus}`
                : refund.status
            }
            tone={
              refund.providerRefundStatus === "failed"
                ? "danger"
                : refund.status === "processed"
                  ? "success"
                  : refund.status === "approved" || refund.providerRefundStatus === "pending"
                    ? "info"
                    : "warning"
            }
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5 text-sm">
        <p className="text-text-primary">{refund.reasonNote}</p>
        <div className="flex flex-wrap gap-2">
          <Badge variant="neutral">Payment: {refund.paymentId.slice(0, 8)}…</Badge>
          {refund.paymentUtr ? <Badge variant="neutral">UTR: {refund.paymentUtr}</Badge> : null}
          {refund.razorpayPaymentId ? (
            <Badge variant="neutral">RZP: {refund.razorpayPaymentId}</Badge>
          ) : null}
          {refund.providerRefundId ? (
            <Badge variant="success">Refund Ref: {refund.providerRefundId}</Badge>
          ) : null}
        </div>

        {refund.paidAmountPaise !== undefined ? (
          <dl className="border-border-subtle bg-surface-muted/60 grid grid-cols-3 gap-2 rounded-[var(--radius-md)] border p-2.5 text-xs tabular-nums">
            <div>
              <dt className="text-text-tertiary">Paid</dt>
              <dd className="text-text-primary font-semibold">
                {formatInrFromPaise(refund.paidAmountPaise)}
              </dd>
            </div>
            <div>
              <dt className="text-text-tertiary">Prior Refunded</dt>
              <dd className="text-text-primary font-semibold">
                {formatInrFromPaise(refund.alreadyRefundedPaise ?? 0)}
              </dd>
            </div>
            <div>
              <dt className="text-text-tertiary">Remaining Cap</dt>
              <dd className="text-success font-semibold">
                {formatInrFromPaise(refund.refundableRemainingPaise ?? 0)}
              </dd>
            </div>
          </dl>
        ) : null}

        {refund.failureReason ? (
          <p
            role="alert"
            className="border-error/35 bg-error-bg text-error flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-xs"
          >
            <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>{refund.failureReason}</span>
          </p>
        ) : null}
      </CardContent>

      <CardFooter className="border-border-subtle bg-surface flex-wrap justify-end gap-2 border-t pt-3">
        {canReject ? (
          <Button
            type="button"
            variant="destructive"
            size="md"
            onClick={onReject}
            className="min-h-[44px]"
          >
            <XCircle aria-hidden="true" className="size-4" />
            <span>Reject</span>
          </Button>
        ) : null}
        {canApprove ? (
          <Button type="button" size="md" onClick={onApprove} className="min-h-[44px]">
            <CheckCircle2 aria-hidden="true" className="size-4" />
            <span>Approve</span>
          </Button>
        ) : null}
        {canProcess ? (
          <Button type="button" size="md" onClick={onProcess} className="min-h-[44px]">
            <Send aria-hidden="true" className="size-4" />
            <span>Mark Processed</span>
          </Button>
        ) : null}
        {canIssueWallet ? (
          <Button
            type="button"
            variant="outline"
            size="md"
            isLoading={isGatewayBusy}
            onClick={onIssueWalletRefund}
            className="min-h-[44px]"
          >
            <Wallet aria-hidden="true" className="size-4" />
            <span>Credit to Wallet</span>
          </Button>
        ) : null}
        {canIssueRazorpay ? (
          <Button
            type="button"
            size="md"
            isLoading={isGatewayBusy}
            onClick={onIssueRazorpay}
            className="min-h-[48px]"
          >
            <Sparkles aria-hidden="true" className="size-4" />
            <span>
              {refund.providerRefundStatus === "failed"
                ? "Retry Razorpay Refund"
                : "Issue Razorpay Refund"}
            </span>
          </Button>
        ) : null}
      </CardFooter>
    </Card>
  );
}
