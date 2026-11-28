// src/features/admin/manual-refund-modal.tsx
// Responsive modal capturing mandatory external bank/UPI refund reference to mark refund processed.
"use client";

import { useState } from "react";

import { Button, Input, ResponsiveModal, Textarea, toast } from "@/components/ui";
import { formatInrFromPaise } from "@/lib/utils/money";
import { adminProcessManualRefundSchema } from "@/lib/validation";
import { processManualRefundAction } from "@/server/actions/refunds.actions";

export interface ManualRefundProcessModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly refundId: string;
  readonly orderNumber: string;
  readonly amountPaise: number;
  readonly onProcessed: (refundId: string) => void;
}

/**
 * Transitions an `approved` manual refund strictly to `processed` after recording
 * an external bank/UPI transfer reference (`approved -> processed`).
 */
export function ManualRefundProcessModal({
  open,
  onOpenChange,
  refundId,
  orderNumber,
  amountPaise,
  onProcessed,
}: ManualRefundProcessModalProps) {
  const [externalReference, setExternalReference] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const resolvedNotes =
      adminNotes.trim().length > 0 ? adminNotes.trim() : "Manual bank refund completed";

    const parsed = adminProcessManualRefundSchema.safeParse({
      refundId,
      externalRefundReference: externalReference,
      adminNotes: resolvedNotes,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check refund payout details and try again.");
      return;
    }

    setIsSaving(true);
    try {
      const result = await processManualRefundAction(parsed.data);
      if (!result.ok) {
        setError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      toast.success(`Refund processed for ${orderNumber}.`);
      onOpenChange(false);
      onProcessed(refundId);
    } catch {
      const fallback = "Unable to mark refund processed right now.";
      setError(fallback);
      toast.error(fallback);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title={`Mark refund processed (${orderNumber})`}
      description={`Confirm manual bank/UPI transfer of ${formatInrFromPaise(amountPaise)}.`}
    >
      <form noValidate onSubmit={handleSubmit} className="space-y-3">
        {error ? (
          <div
            role="alert"
            className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2 text-sm font-medium"
          >
            {error}
          </div>
        ) : null}

        <div className="space-y-1">
          <label htmlFor="refund-ext-ref" className="text-text-primary block text-sm font-medium">
            External bank / UPI transfer reference
          </label>
          <Input
            id="refund-ext-ref"
            value={externalReference}
            onChange={(e) => setExternalReference(e.target.value)}
            placeholder="NEFT/UPI/IMPS reference ID"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="refund-process-notes"
            className="text-text-primary block text-sm font-medium"
          >
            Admin audit note (optional)
          </label>
          <Textarea
            id="refund-process-notes"
            value={adminNotes}
            onChange={(e) => setAdminNotes(e.target.value)}
            placeholder="Sent via corporate UPI disbursement"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="md" isLoading={isSaving}>
            {isSaving ? "Recording..." : "Confirm & Mark Processed"}
          </Button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
