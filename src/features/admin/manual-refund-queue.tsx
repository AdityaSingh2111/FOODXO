// src/features/admin/manual-refund-queue.tsx
// Strict 4-state Admin manual refund review queue (requested -> approved / rejected -> processed).
"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmDialog, EmptyState, Textarea, toast } from "@/components/ui";
import { ManualRefundCard } from "@/features/admin/manual-refund-card";
import { ManualRefundProcessModal } from "@/features/admin/manual-refund-modal";
import { formatInrFromPaise } from "@/lib/utils/money";
import { adminRejectManualRefundSchema } from "@/lib/validation";
import {
  approveManualRefundAction,
  rejectManualRefundAction,
} from "@/server/actions/refunds.actions";

import type { PendingManualRefundItemView } from "@/features/admin/manual-refund-card";

export type { PendingManualRefundItemView };

export interface ManualRefundQueueProps {
  readonly initialRefunds: readonly PendingManualRefundItemView[];
}

/**
 * Displays pending manual refunds in `requested` / `approved` states with atomic
 * `Approve`, `Reject`, and `Mark Processed` manual controls.
 */
export function ManualRefundQueue({ initialRefunds }: ManualRefundQueueProps) {
  const router = useRouter();
  const [refunds, setRefunds] = useState<readonly PendingManualRefundItemView[]>(initialRefunds);
  const [reviewTarget, setReviewTarget] = useState<{
    item: PendingManualRefundItemView;
    action: "approve" | "reject";
  } | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [processTarget, setProcessTarget] = useState<PendingManualRefundItemView | null>(null);

  function openReview(item: PendingManualRefundItemView, action: "approve" | "reject") {
    setReviewTarget({ item, action });
    setReviewNote("");
    setReviewError(null);
  }

  async function handleConfirmReview() {
    if (!reviewTarget) {
      return;
    }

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
          Manual refund queue
        </h1>
        <p className="text-text-secondary hidden text-sm sm:block">
          Four-state manual workflow only (requested → approved → processed or requested →
          rejected).
        </p>
      </div>

      <section aria-labelledby="admin-refund-queue-heading">
        <h2 id="admin-refund-queue-heading" className="sr-only">
          Pending refund requests and approved disbursements
        </h2>

        {refunds.length === 0 ? (
          <EmptyState
            icon={<RotateCcw className="size-5" />}
            title="No pending manual refunds"
            description="All refund requests have been processed or resolved."
          />
        ) : (
          <div className="space-y-4">
            {refunds.map((refund) => (
              <ManualRefundCard
                key={refund.id}
                refund={refund}
                onApprove={() => openReview(refund, "approve")}
                onReject={() => openReview(refund, "reject")}
                onProcess={() => setProcessTarget(refund)}
              />
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={reviewTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setReviewTarget(null);
            setReviewError(null);
          }
        }}
        title={
          reviewTarget?.action === "approve"
            ? `Approve refund for ${reviewTarget.item.orderNumber}?`
            : `Reject refund for ${reviewTarget?.item.orderNumber ?? ""}?`
        }
        description={
          reviewTarget
            ? reviewTarget.action === "approve"
              ? `Approve ${formatInrFromPaise(reviewTarget.item.amountPaise)} for subsequent manual bank disbursement.`
              : `Reject this refund request and restore refundable balance capacity.`
            : undefined
        }
        confirmLabel={reviewTarget?.action === "approve" ? "Approve Refund" : "Reject Refund"}
        tone={reviewTarget?.action === "reject" ? "destructive" : "default"}
        isLoading={isSubmitting}
        onConfirm={() => {
          void handleConfirmReview();
        }}
      >
        <div className="space-y-2">
          <label
            htmlFor="admin-refund-note"
            className="text-text-primary block text-sm font-medium"
          >
            {reviewTarget?.action === "reject"
              ? "Rejection notes (required, min 5 characters)"
              : "Admin notes (optional)"}
          </label>
          <Textarea
            id="admin-refund-note"
            value={reviewNote}
            onChange={(e) => {
              setReviewNote(e.target.value);
              if (reviewError) setReviewError(null);
            }}
            error={Boolean(reviewError)}
          />
          {reviewError ? (
            <p role="alert" className="text-error text-xs font-medium">
              {reviewError}
            </p>
          ) : null}
        </div>
      </ConfirmDialog>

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
