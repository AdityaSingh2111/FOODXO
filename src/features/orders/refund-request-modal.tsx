// src/features/orders/refund-request-modal.tsx
// Accessible customer manual refund request modal capped to remaining verified payment capacity.
"use client";

import { useRef, useState } from "react";

import {
  Button,
  Input,
  ResponsiveModal,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
  toast,
} from "@/components/ui";
import { formatInrFromPaise } from "@/lib/utils/money";
import { MANUAL_REFUND_REASON_CODES, createManualRefundRequestSchema } from "@/lib/validation";
import { requestManualRefundAction } from "@/server/actions/refunds.actions";

import type { ManualRefundReasonCode } from "@/lib/validation";

export interface RefundRequestModalProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly orderId: string;
  readonly paymentId: string;
  readonly remainingRefundablePaise: number;
  readonly onSubmitted: () => void;
}

const REASON_LABELS: Record<ManualRefundReasonCode, string> = {
  customer_cancelled: "Order cancelled",
  chef_rejected: "Chef rejected order",
  item_unavailable: "Item unavailable",
  quality_issue: "Food quality issue",
  duplicate_payment: "Duplicate payment",
  delivery_failed: "Delivery failed",
  other: "Other reason",
};

/**
 * Validates and submits a Stage-1 manual refund request via `requestManualRefundAction`.
 */
export function RefundRequestModal({
  open,
  onOpenChange,
  orderId,
  paymentId,
  remainingRefundablePaise,
  onSubmitted,
}: RefundRequestModalProps) {
  const [reasonCode, setReasonCode] = useState<ManualRefundReasonCode>("other");
  const [amountRupees, setAmountRupees] = useState(() =>
    remainingRefundablePaise > 0 ? String((remainingRefundablePaise / 100).toFixed(2)) : ""
  );
  const [reasonNote, setReasonNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const idempotencyRef = useRef<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const parsedNumber = Number(amountRupees);
    const amountPaise = Number.isFinite(parsedNumber) ? Math.round(parsedNumber * 100) : 0;

    if (amountPaise <= 0 || amountPaise > remainingRefundablePaise) {
      setError(
        `Amount must be greater than ₹0 and within remaining refundable limit (${formatInrFromPaise(remainingRefundablePaise)}).`
      );
      return;
    }

    if (!idempotencyRef.current) {
      idempotencyRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `ref-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }

    const parsed = createManualRefundRequestSchema.safeParse({
      orderId,
      paymentId,
      amountPaise,
      reasonCode,
      reasonNote: reasonNote.trim(),
      idempotencyKey: idempotencyRef.current,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check refund details and try again.");
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await requestManualRefundAction(parsed.data);
      if (!result.ok) {
        setError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      idempotencyRef.current = null;
      toast.success("Refund request submitted for manual review.");
      onOpenChange(false);
      onSubmitted();
    } catch {
      const fallback = "Unable to submit refund request right now.";
      setError(fallback);
      toast.error(fallback);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title="Request manual refund"
      description={`Up to ${formatInrFromPaise(remainingRefundablePaise)} available for refund review.`}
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
          <label
            id="refund-reason-code-label"
            className="text-text-primary block text-sm font-medium"
          >
            Reason category
          </label>
          <Select
            value={reasonCode}
            onValueChange={(value) => setReasonCode(value as ManualRefundReasonCode)}
          >
            <SelectTrigger aria-labelledby="refund-reason-code-label">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MANUAL_REFUND_REASON_CODES.map((code) => (
                <SelectItem key={code} value={code}>
                  {REASON_LABELS[code]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor="refund-amount-inr"
            className="text-text-primary block text-sm font-medium"
          >
            Refund amount (₹)
          </label>
          <Input
            id="refund-amount-inr"
            inputMode="decimal"
            value={amountRupees}
            onChange={(event) => setAmountRupees(event.target.value)}
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="refund-reason-note"
            className="text-text-primary block text-sm font-medium"
          >
            Details for reviewer
          </label>
          <Textarea
            id="refund-reason-note"
            value={reasonNote}
            onChange={(event) => setReasonNote(event.target.value)}
            placeholder="Explain what happened clearly (min 5 characters)"
          />
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          <Button type="button" variant="outline" size="md" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="md" isLoading={isSubmitting}>
            {isSubmitting ? "Submitting..." : "Submit refund request"}
          </Button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
