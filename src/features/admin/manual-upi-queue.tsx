// src/features/admin/manual-upi-queue.tsx
// AAL2 Admin manual UPI verification queue supporting atomic Verify / Reject confirmation dialogs.
"use client";

import { CreditCard } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmDialog, EmptyState, Textarea, toast } from "@/components/ui";
import { ManualUpiCard } from "@/features/admin/manual-upi-card";
import { formatInrFromPaise } from "@/lib/utils/money";
import { adminVerifyManualUpiSchema } from "@/lib/validation";
import { verifyManualUpiPaymentAction } from "@/server/actions/payments.actions";

import type { PendingManualUpiItemView } from "@/features/admin/manual-upi-card";

export type { PendingManualUpiItemView };

export interface ManualUpiQueueProps {
  readonly initialPayments: readonly PendingManualUpiItemView[];
  /** Hides the queue heading block when wrapped inside `AdminPaymentsTabs` on mobile. */
  readonly hideHeader?: boolean | undefined;
}

interface PendingDecisionState {
  readonly item: PendingManualUpiItemView;
  readonly decision: "verified" | "rejected";
}

/**
 * Displays pending manual UPI UTR submissions FIFO and routes atomic AAL2 verification
 * decisions via `ConfirmDialog` and `verifyManualUpiPaymentAction`.
 */
export function ManualUpiQueue({ initialPayments, hideHeader = false }: ManualUpiQueueProps) {
  const router = useRouter();
  const [payments, setPayments] = useState<readonly PendingManualUpiItemView[]>(initialPayments);
  const [pendingDecision, setPendingDecision] = useState<PendingDecisionState | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function handleCopyUtr(payment: PendingManualUpiItemView) {
    if (!payment.submittedUtr) {
      return;
    }
    try {
      await navigator.clipboard.writeText(payment.submittedUtr);
      setCopiedId(payment.id);
      toast.success("12-digit UTR copied.");
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error("Copy failed. Copy UTR manually.");
    }
  }

  function openDecision(item: PendingManualUpiItemView, decision: "verified" | "rejected") {
    setPendingDecision({ item, decision });
    setNote("");
    setNoteError(null);
  }

  async function handleConfirmDecision() {
    if (!pendingDecision) {
      return;
    }

    const { item, decision } = pendingDecision;
    const trimmed = note.trim();
    const resolvedNote =
      decision === "verified" && trimmed.length === 0
        ? "Verified against bank UPI settlement feed"
        : trimmed;

    const parsed = adminVerifyManualUpiSchema.safeParse({
      paymentId: item.id,
      decision,
      verificationNote: resolvedNote,
    });

    if (!parsed.success) {
      setNoteError(
        parsed.error.issues[0]?.message ?? "Verification note must be at least 3 chars."
      );
      return;
    }

    setNoteError(null);
    setIsProcessing(true);

    try {
      const result = await verifyManualUpiPaymentAction(parsed.data);
      if (!result.ok) {
        setNoteError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      setPayments((prev) => prev.filter((entry) => entry.id !== item.id));
      toast.success(
        decision === "verified"
          ? `Payment verified for ${item.orderNumber}.`
          : `Payment rejected for ${item.orderNumber}.`
      );
      setPendingDecision(null);
      router.refresh();
    } catch {
      const fallback = "Unable to record UPI verification right now.";
      setNoteError(fallback);
      toast.error(fallback);
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <div className="space-y-3 sm:space-y-5">
      {!hideHeader ? (
        <div>
          <h1 className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-3xl">
            Manual UPI verification queue
          </h1>
          <p className="text-text-secondary hidden text-sm sm:block">
            Verify settled 12-digit UTR entries independently before orders release to home
            kitchens.
          </p>
        </div>
      ) : null}

      <section aria-labelledby="admin-upi-queue-heading">
        <h2 id="admin-upi-queue-heading" className="sr-only">
          Submitted manual UPI payments awaiting verification
        </h2>

        {payments.length === 0 ? (
          <EmptyState
            icon={<CreditCard className="size-5" />}
            title="All UPI submissions reconciled"
            description="No pending 12-digit UTR entries require verification right now."
          />
        ) : (
          <div className="space-y-4">
            {payments.map((payment) => (
              <ManualUpiCard
                key={payment.id}
                payment={payment}
                copied={copiedId === payment.id}
                onCopyUtr={() => void handleCopyUtr(payment)}
                onVerify={() => openDecision(payment, "verified")}
                onReject={() => openDecision(payment, "rejected")}
              />
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={pendingDecision !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingDecision(null);
            setNoteError(null);
          }
        }}
        title={
          pendingDecision?.decision === "verified"
            ? `Confirm settlement for ${pendingDecision.item.orderNumber}?`
            : `Reject UTR for ${pendingDecision?.item.orderNumber ?? ""}?`
        }
        description={
          pendingDecision
            ? pendingDecision.decision === "verified"
              ? `Confirm ${formatInrFromPaise(pendingDecision.item.amountPaise)} received against UTR ${pendingDecision.item.submittedUtr ?? ""}. This posts ledger journals and places the order.`
              : `Reject UTR ${pendingDecision.item.submittedUtr ?? ""} so the customer can review and resubmit.`
            : undefined
        }
        confirmLabel={
          pendingDecision?.decision === "verified" ? "Confirm & Verify" : "Confirm Rejection"
        }
        tone={pendingDecision?.decision === "rejected" ? "destructive" : "default"}
        isLoading={isProcessing}
        onConfirm={() => {
          void handleConfirmDecision();
        }}
      >
        <div className="space-y-2">
          <label
            htmlFor="admin-upi-decision-note"
            className="text-text-primary block text-sm font-medium"
          >
            {pendingDecision?.decision === "rejected"
              ? "Rejection reason (required)"
              : "Verification note (optional)"}
          </label>
          <Textarea
            id="admin-upi-decision-note"
            value={note}
            onChange={(e) => {
              setNote(e.target.value);
              if (noteError) setNoteError(null);
            }}
            error={Boolean(noteError)}
            placeholder={
              pendingDecision?.decision === "rejected"
                ? "UTR not present on bank statement"
                : "Matched against UPI bank statement"
            }
          />
          {noteError ? (
            <p role="alert" className="text-error text-xs font-medium">
              {noteError}
            </p>
          ) : null}
        </div>
      </ConfirmDialog>
    </div>
  );
}
