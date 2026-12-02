// src/features/admin/subscription-upi-queue.tsx
// AAL2 Admin verification queue for upfront manual UPI payments on recurring tiffin subscriptions.
"use client";

import { CalendarDays } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { ConfirmDialog, EmptyState, Textarea, toast } from "@/components/ui";
import { SubscriptionUpiCard } from "@/features/admin/subscription-upi-card";
import { formatInrFromPaise } from "@/lib/utils/money";
import { verifySubscriptionPaymentSchema } from "@/lib/validation";
import { verifySubscriptionPaymentAction } from "@/server/actions/subscriptions.actions";

import type { AdminPendingSubscriptionItem } from "@/features/subscriptions/types";

export interface SubscriptionUpiQueueProps {
  readonly initialSubscriptions: readonly AdminPendingSubscriptionItem[];
  /** Hides the queue heading block when rendered inside `AdminPaymentsTabs` on mobile. */
  readonly hideHeader?: boolean | undefined;
}

interface PendingDecision {
  readonly item: AdminPendingSubscriptionItem;
  readonly approve: boolean;
}

/** Displays submitted tiffin subscription UTR entries for AAL2 admin verification or rejection. */
export function SubscriptionUpiQueue({
  initialSubscriptions,
  hideHeader = false,
}: SubscriptionUpiQueueProps) {
  const router = useRouter();
  const [items, setItems] = useState<readonly AdminPendingSubscriptionItem[]>(initialSubscriptions);
  const [pendingDecision, setPendingDecision] = useState<PendingDecision | null>(null);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function handleCopyUtr(item: AdminPendingSubscriptionItem) {
    if (!item.upiUtr) return;
    try {
      await navigator.clipboard.writeText(item.upiUtr);
      setCopiedId(item.id);
      toast.success("12-digit subscription UTR copied.");
      window.setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error("Copy failed. Please copy UTR manually.");
    }
  }

  function openDecision(item: AdminPendingSubscriptionItem, approve: boolean) {
    setPendingDecision({ item, approve });
    setNote("");
    setNoteError(null);
  }

  async function handleConfirm() {
    if (!pendingDecision) return;
    const { item, approve } = pendingDecision;
    const trimmed = note.trim();
    const payload = approve
      ? {
          subscriptionId: item.id,
          approve: true as const,
          note: trimmed.length > 0 ? trimmed : "Verified against UPI settlement feed",
        }
      : {
          subscriptionId: item.id,
          approve: false as const,
          note: trimmed,
        };

    const parsed = verifySubscriptionPaymentSchema.safeParse(payload);
    if (!parsed.success) {
      setNoteError(parsed.error.issues[0]?.message ?? "Enter at least 3 characters.");
      return;
    }

    setNoteError(null);
    setProcessing(true);
    try {
      const result = await verifySubscriptionPaymentAction(parsed.data);
      if (!result.ok) {
        setNoteError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      setItems((prev) => prev.filter((entry) => entry.id !== item.id));
      toast.success(
        approve
          ? `Tiffin subscription ${item.subscriptionNumber} activated.`
          : `UTR rejected for ${item.subscriptionNumber}.`
      );
      setPendingDecision(null);
      router.refresh();
    } catch {
      const fallback = "Unable to verify subscription payment right now.";
      setNoteError(fallback);
      toast.error(fallback);
    } finally {
      setProcessing(false);
    }
  }

  return (
    <section
      aria-labelledby="admin-subscription-upi-queue-heading"
      className="space-y-3 sm:space-y-4"
    >
      {!hideHeader ? (
        <div>
          <h2
            id="admin-subscription-upi-queue-heading"
            className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-2xl"
          >
            Tiffin Plans
          </h2>
          <p className="text-text-secondary hidden text-sm sm:block">
            Verify upfront 12-digit subscription UTR payments to activate customer Mon–Sat
            schedules.
          </p>
        </div>
      ) : (
        <h2 id="admin-subscription-upi-queue-heading" className="sr-only">
          Tiffin Plans UPI verification queue
        </h2>
      )}

      {items.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-5" />}
          title="No pending subscription UTRs"
          description="Submitted tiffin subscription UPI payments will appear here for activation."
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <SubscriptionUpiCard
              key={item.id}
              item={item}
              copied={copiedId === item.id}
              onCopyUtr={() => void handleCopyUtr(item)}
              onReject={() => openDecision(item, false)}
              onVerify={() => openDecision(item, true)}
            />
          ))}
        </div>
      )}

      <ConfirmDialog
        open={pendingDecision !== null}
        onOpenChange={(open) => {
          if (!open && !processing) {
            setPendingDecision(null);
            setNoteError(null);
          }
        }}
        title={
          pendingDecision?.approve
            ? `Activate subscription ${pendingDecision.item.subscriptionNumber}?`
            : `Reject UTR for ${pendingDecision?.item.subscriptionNumber ?? ""}?`
        }
        description={
          pendingDecision
            ? `${formatInrFromPaise(pendingDecision.item.totalPaise)} · UTR ${pendingDecision.item.upiUtr ?? "N/A"}`
            : ""
        }
        confirmLabel={pendingDecision?.approve ? "Confirm activation" : "Reject UTR"}
        tone={pendingDecision?.approve ? "default" : "destructive"}
        isLoading={processing}
        onConfirm={() => void handleConfirm()}
      >
        <div className="space-y-1.5">
          <label htmlFor="sub-verify-note" className="text-text-primary text-xs font-medium">
            {pendingDecision?.approve
              ? "Verification note (optional)"
              : "Rejection reason (required — shown to customer)"}
          </label>
          <Textarea
            id="sub-verify-note"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={
              pendingDecision?.approve
                ? "Verified against bank UPI settlement feed"
                : "Explain why this UTR could not be verified"
            }
          />
          {noteError ? (
            <p role="alert" className="text-error text-xs font-medium">
              {noteError}
            </p>
          ) : null}
        </div>
      </ConfirmDialog>
    </section>
  );
}
