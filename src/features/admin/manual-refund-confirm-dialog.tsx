// src/features/admin/manual-refund-confirm-dialog.tsx
// Accessible confirmation & admin note dialog for approving, rejecting, or triggering Razorpay refunds.
"use client";

import { ConfirmDialog, Textarea } from "@/components/ui";
import { brandConfig } from "@/config/brand";
import { formatInrFromPaise } from "@/lib/utils/money";

import type { PendingManualRefundItemView } from "@/features/admin/manual-refund-card";

export type RefundReviewAction = "approve" | "reject" | "razorpay" | "wallet";

export interface ManualRefundConfirmDialogProps {
  readonly target: {
    readonly item: PendingManualRefundItemView;
    readonly action: RefundReviewAction;
  } | null;
  readonly reviewNote: string;
  readonly reviewError: string | null;
  readonly isSubmitting: boolean;
  readonly onReviewNoteChange: (value: string) => void;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}

/** Confirmation & audit note dialog for Manual UPI and Razorpay refund execution actions. */
export function ManualRefundConfirmDialog({
  target,
  reviewNote,
  reviewError,
  isSubmitting,
  onReviewNoteChange,
  onClose,
  onConfirm,
}: ManualRefundConfirmDialogProps) {
  const title =
    target?.action === "wallet"
      ? `Issue instant ${brandConfig.name} Credits for ${target.item.orderNumber}?`
      : target?.action === "razorpay"
        ? `Issue Razorpay refund for ${target.item.orderNumber}?`
        : target?.action === "approve"
          ? `Approve refund for ${target.item.orderNumber}?`
          : `Reject refund for ${target?.item.orderNumber ?? ""}?`;

  const description = target
    ? target.action === "wallet"
      ? `Instantly credit ${formatInrFromPaise(target.item.amountPaise)} to the customer's non-expiring ${brandConfig.name} Credits wallet.`
      : target.action === "razorpay"
        ? `Trigger instant Razorpay refund of ${formatInrFromPaise(target.item.amountPaise)} to customer source payment.`
        : target.action === "approve"
          ? `Approve ${formatInrFromPaise(target.item.amountPaise)} for subsequent manual bank disbursement.`
          : "Reject this refund request and restore refundable balance capacity."
    : undefined;

  const confirmLabel =
    target?.action === "wallet"
      ? "Confirm Wallet Credit"
      : target?.action === "razorpay"
        ? "Confirm Razorpay Refund"
        : target?.action === "approve"
          ? "Approve Refund"
          : "Reject Refund";

  return (
    <ConfirmDialog
      open={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      tone={target?.action === "reject" ? "destructive" : "default"}
      isLoading={isSubmitting}
      onConfirm={onConfirm}
    >
      <div className="space-y-2">
        <label htmlFor="admin-refund-note" className="text-text-primary block text-sm font-medium">
          {target?.action === "reject"
            ? "Rejection notes (required, min 5 characters)"
            : "Admin notes (optional)"}
        </label>
        <Textarea
          id="admin-refund-note"
          value={reviewNote}
          onChange={(e) => onReviewNoteChange(e.target.value)}
          error={Boolean(reviewError)}
        />
        {reviewError ? (
          <p role="alert" className="text-error text-xs font-medium">
            {reviewError}
          </p>
        ) : null}
      </div>
    </ConfirmDialog>
  );
}
