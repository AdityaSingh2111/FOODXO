// src/features/admin/manual-refund-queue.tsx
// Strict 4-state & Stage-2 Razorpay automated Admin refund review queue.
"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { EmptyState, toast } from "@/components/ui";
import { ManualRefundCard } from "@/features/admin/manual-refund-card";
import { ManualRefundConfirmDialog } from "@/features/admin/manual-refund-confirm-dialog";
import { ManualRefundProcessModal } from "@/features/admin/manual-refund-modal";
import { adminRejectManualRefundSchema } from "@/lib/validation";
import {
  approveManualRefundAction,
  executeRazorpayRefundAction,
  rejectManualRefundAction,
} from "@/server/actions/refunds.actions";

import type { PendingManualRefundItemView } from "@/features/admin/manual-refund-card";
import type { RefundReviewAction } from "@/features/admin/manual-refund-confirm-dialog";

export type { PendingManualRefundItemView };

export interface ManualRefundQueueProps {
  readonly initialRefunds: readonly PendingManualRefundItemView[];
}

/** Displays pending & failed refunds across Manual UPI and Automated Razorpay rails. */
export function ManualRefundQueue({ initialRefunds }: ManualRefundQueueProps) {
  const router = useRouter();
  const [refunds, setRefunds] = useState<readonly PendingManualRefundItemView[]>(initialRefunds);
  const [reviewTarget, setReviewTarget] = useState<{
    item: PendingManualRefundItemView;
    action: RefundReviewAction;
  } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [processTarget, setProcessTarget] = useState<PendingManualRefundItemView | null>(null);

  function openReview(item: PendingManualRefundItemView, action: RefundReviewAction) {
    setReviewTarget({ item, action });
    setReviewNote("");
    setReviewError(null);
  }

  async function handleConfirmReview() {
    if (!reviewTarget) return;
    const { item, action } = reviewTarget;

    if (action === "reject") {
      const parsed = adminRejectManualRefundSchema.safeParse({
        refundId: item.id,
        adminNotes: reviewNote,
      });
      if (!parsed.success) {
        setReviewError(parsed.error.issues[0]?.message ?? "Rejection notes require 5+ characters.");
        return;
      }
      setReviewError(null);
      setIsSubmitting(true);
      try {
        const result = await rejectManualRefundAction(parsed.data);
        if (!result.ok) {
          setReviewError(result.error.message);
          toast.error(result.error.message);
          return;
        }
        setRefunds((prev) => prev.filter((entry) => entry.id !== item.id));
        toast.success(`Refund rejected for ${item.orderNumber}.`);
        setReviewTarget(null);
        router.refresh();
      } catch {
        setReviewError("Unable to reject refund right now.");
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (action === "razorpay" || action === "wallet") {
      setReviewError(null);
      setIsSubmitting(true);
      try {
        const res = await executeRazorpayRefundAction({
          refundId: item.id,
          targetType: item.targetType ?? "order",
          targetId: item.orderId,
          ...(action === "wallet" ? { destination: "wallet_credits" as const } : {}),
          adminNotes: reviewNote.trim() || undefined,
        });
        if (!res.ok) {
          setReviewError(res.error.message);
          toast.error(res.error.message);
          return;
        }
        if (res.data.status === "processed") {
          setRefunds((prev) => prev.filter((entry) => entry.id !== item.id));
        } else {
          setRefunds((prev) =>
            prev.map((entry) =>
              entry.id === item.id
                ? {
                    ...entry,
                    status: res.data.status,
                    providerRefundId: res.data.providerRefundId,
                    providerRefundStatus: res.data.providerRefundStatus,
                    failureReason: null,
                  }
                : entry
            )
          );
        }
        toast.success(
          action === "wallet"
            ? `Credited wallet refund for ${item.orderNumber}.`
            : `Razorpay refund ${res.data.providerRefundId ?? ""} ${res.data.status} for ${item.orderNumber}.`
        );
        setReviewTarget(null);
        router.refresh();
      } catch {
        setReviewError(
          action === "wallet"
            ? "Unable to issue wallet refund right now."
            : "Unable to execute Razorpay refund right now."
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setReviewError(null);
    setIsSubmitting(true);
    try {
      const trimmedNote = reviewNote.trim();
      const result = await approveManualRefundAction(item.id, trimmedNote || undefined);
      if (!result.ok) {
        setReviewError(result.error.message);
        toast.error(result.error.message);
        return;
      }
      setRefunds((prev) =>
        prev.map((entry) => (entry.id === item.id ? { ...entry, status: "approved" } : entry))
      );
      toast.success(`Refund approved for ${item.orderNumber}. Ready for manual transfer.`);
      setReviewTarget(null);
      router.refresh();
    } catch {
      setReviewError("Unable to approve refund right now.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-3 sm:space-y-5">
      <div>
        <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
          Refund &amp; cancellation queue
        </h1>
        <p className="text-text-secondary hidden text-sm sm:block">
          Execute automated Razorpay gateway refunds (aal2 MFA) or approve and settle Manual UPI
          disbursements across single orders and daily tiffins.
        </p>
      </div>

      <section aria-labelledby="admin-refund-queue-heading">
        <h2 id="admin-refund-queue-heading" className="sr-only">
          Pending refund requests and approved disbursements
        </h2>
        {refunds.length === 0 ? (
          <EmptyState
            icon={<RotateCcw className="size-5" />}
            title="No pending refunds"
            description="All refund requests across Razorpay and Manual UPI have been resolved."
          />
        ) : (
          <div className="space-y-4">
            {refunds.map((refund) => (
              <ManualRefundCard
                key={refund.id}
                refund={refund}
                isGatewayBusy={isSubmitting && reviewTarget?.item.id === refund.id}
                onApprove={() => openReview(refund, "approve")}
                onReject={() => openReview(refund, "reject")}
                onProcess={() => setProcessTarget(refund)}
                onIssueRazorpay={() => openReview(refund, "razorpay")}
                onIssueWalletRefund={() => openReview(refund, "wallet")}
              />
            ))}
          </div>
        )}
      </section>

      <ManualRefundConfirmDialog
        target={reviewTarget}
        reviewNote={reviewNote}
        reviewError={reviewError}
        isSubmitting={isSubmitting}
        onReviewNoteChange={(val) => {
          setReviewNote(val);
          if (reviewError) setReviewError(null);
        }}
        onClose={() => {
          setReviewTarget(null);
          setReviewError(null);
        }}
        onConfirm={() => void handleConfirmReview()}
      />

      {processTarget ? (
        <ManualRefundProcessModal
          open={processTarget !== null}
          onOpenChange={(open) => {
            if (!open) setProcessTarget(null);
          }}
          refundId={processTarget.id}
          orderNumber={processTarget.orderNumber}
          amountPaise={processTarget.amountPaise}
          onProcessed={(id) => {
            setRefunds((prev) => prev.filter((entry) => entry.id !== id));
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
