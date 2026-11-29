// src/features/admin/subscription-upi-queue.tsx
// AAL2 Admin verification queue for upfront manual UPI payments on recurring tiffin subscriptions.
"use client";

import { CalendarDays, Check, Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Badge, Button, ConfirmDialog, EmptyState, Textarea, toast } from "@/components/ui";
import { formatIstDateTime, formatIstServiceDate } from "@/lib/utils/ist-format";
import { formatInrFromPaise } from "@/lib/utils/money";
import { verifySubscriptionPaymentSchema } from "@/lib/validation";
import { verifySubscriptionPaymentAction } from "@/server/actions/subscriptions.actions";

import type { AdminPendingSubscriptionItem } from "@/features/subscriptions/types";

export interface SubscriptionUpiQueueProps {
  readonly initialSubscriptions: readonly AdminPendingSubscriptionItem[];
}

interface PendingDecision {
  readonly item: AdminPendingSubscriptionItem;
  readonly approve: boolean;
}

/** Displays submitted tiffin subscription UTR entries for AAL2 admin verification or rejection. */
export function SubscriptionUpiQueue({ initialSubscriptions }: SubscriptionUpiQueueProps) {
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
    <section aria-labelledby="admin-subscription-upi-queue-heading" className="space-y-4">
      <div>
        <h2
          id="admin-subscription-upi-queue-heading"
          className="font-display text-text-primary text-xl font-bold tracking-tight sm:text-2xl"
        >
          Tiffin Plans
        </h2>
        <p className="text-text-secondary text-sm">
          Verify upfront 12-digit subscription UTR payments to activate customer Mon–Sat schedules.
        </p>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-5" />}
          title="No pending subscription UTRs"
          description="Submitted tiffin subscription UPI payments will appear here for activation."
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div
              key={item.id}
              data-subscription-id={item.id}
              className="border-border-subtle bg-surface flex flex-col justify-between gap-4 rounded-[var(--card-radius)] border p-5 sm:flex-row sm:items-center"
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
                  {item.customerName} · {item.kitchenName} · Starts{" "}
                  {formatIstServiceDate(item.startDate)}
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
                      onClick={() => void handleCopyUtr(item)}
                    >
                      <span>UTR: {item.upiUtr}</span>
                      {copiedId === item.id ? (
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
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => openDecision(item, false)}
                >
                  Reject UTR
                </Button>
                <Button type="button" size="md" onClick={() => openDecision(item, true)}>
                  Verify & Activate
                </Button>
              </div>
            </div>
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
