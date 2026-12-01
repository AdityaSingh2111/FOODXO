// src/features/subscriptions/subscription-upi-panel.tsx
// Upfront manual UPI QR and 12-digit UTR capture panel for tiffin subscription activation.
"use client";

import { CheckCircle2, Clock, ShieldAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { Button, Input, toast } from "@/components/ui";
import { UpiQrCard } from "@/features/orders/upi-qr-card";
import { createIdempotencyKey } from "@/lib/utils/idempotency";
import { submitSubscriptionUtrSchema } from "@/lib/validation";
import { submitSubscriptionUtrAction } from "@/server/actions/subscriptions.actions";

import type { TiffinSubscriptionStatus } from "@/lib/validation";

export interface SubscriptionUpiPanelProps {
  readonly subscriptionId: string;
  readonly subscriptionNumber: string;
  readonly status: TiffinSubscriptionStatus;
  readonly amountPaise: number;
  readonly merchantVpa: string | null;
  readonly merchantPayeeName: string | null;
  readonly submittedUtr: string | null;
  readonly adminNote: string | null;
}

/** Handles upfront manual UPI QR payment display and 12-digit UTR verification submission. */
export function SubscriptionUpiPanel({
  subscriptionId,
  subscriptionNumber,
  status,
  amountPaise,
  merchantVpa,
  merchantPayeeName,
  submittedUtr,
  adminNote,
}: SubscriptionUpiPanelProps) {
  const router = useRouter();
  const [utrInput, setUtrInput] = useState("");
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    idempotencyKeyRef.current ??= createIdempotencyKey();
  }, []);

  async function handleCopyVpa() {
    if (!merchantVpa) return;
    try {
      await navigator.clipboard.writeText(merchantVpa);
      setCopiedVpa(true);
      toast.success("Merchant UPI ID copied.");
      window.setTimeout(() => setCopiedVpa(false), 2000);
    } catch {
      toast.error("Copy failed. Please copy the UPI ID manually.");
    }
  }

  async function handleSubmitUtr(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const idempotencyKey = (idempotencyKeyRef.current ??= createIdempotencyKey());
    const parsed = submitSubscriptionUtrSchema.safeParse({
      subscriptionId,
      utr: utrInput,
      idempotencyKey,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? "Enter a valid 12-digit numeric UTR.");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const result = await submitSubscriptionUtrAction(parsed.data);
      if (!result.ok) {
        setErrorMsg(result.error.message);
        toast.error(result.error.message);
        return;
      }
      toast.success("12-digit UTR submitted. Admin verification activates your plan.");
      setUtrInput("");
      router.refresh();
    } catch {
      setErrorMsg("Unable to record UTR right now. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (status === "active" || status === "completed") {
    return (
      <section className="border-success/30 bg-success-bg space-y-1.5 rounded-[var(--card-radius)] border p-4">
        <div className="text-success flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 aria-hidden="true" className="size-4" />
          <span>Upfront UPI payment verified</span>
        </div>
        {submittedUtr ? (
          <p className="text-text-secondary text-xs">
            Verified 12-digit UTR: <span className="font-mono font-semibold">{submittedUtr}</span>
          </p>
        ) : null}
      </section>
    );
  }

  if (status === "payment_submitted") {
    return (
      <section className="border-border-subtle bg-surface space-y-2 rounded-[var(--card-radius)] border p-5">
        <div className="text-info flex items-center gap-2 text-sm font-semibold">
          <Clock aria-hidden="true" className="size-4" />
          <span>UTR Submitted — Pending Admin Verification</span>
        </div>
        <p className="text-text-secondary text-sm">
          Reference{" "}
          <span className="text-text-primary font-mono font-semibold">{submittedUtr}</span> is in
          the verification queue. Once approved, skip/restore controls unlock automatically.
        </p>
      </section>
    );
  }

  if (status !== "awaiting_payment") {
    return null;
  }

  return (
    <section aria-labelledby="sub-upi-heading" className="space-y-4">
      <h2 id="sub-upi-heading" className="font-display text-text-primary text-lg font-bold">
        Complete upfront UPI payment
      </h2>

      {adminNote ? (
        <div
          role="alert"
          className="border-error/30 bg-error-bg text-error flex items-start gap-2 rounded-[var(--radius-md)] border p-3 text-sm"
        >
          <ShieldAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">Previous UTR could not be verified</p>
            <p className="text-text-secondary text-xs">{adminNote}</p>
          </div>
        </div>
      ) : null}

      {merchantVpa && merchantPayeeName ? (
        <UpiQrCard
          amountPaise={amountPaise}
          merchantVpa={merchantVpa}
          merchantPayeeName={merchantPayeeName}
          orderNumber={subscriptionNumber}
          copiedVpa={copiedVpa}
          onCopyVpa={() => void handleCopyVpa()}
        />
      ) : (
        <div className="border-warning/30 bg-warning-bg rounded-[var(--radius-md)] border p-4 text-sm">
          Merchant UPI instructions are not configured yet. Contact support to complete payment.
        </div>
      )}

      <form
        onSubmit={(e) => void handleSubmitUtr(e)}
        className="border-border-subtle bg-surface space-y-3 rounded-[var(--card-radius)] border p-5"
      >
        <div className="space-y-1.5">
          <label htmlFor="subscription-utr" className="text-text-primary text-sm font-medium">
            Enter 12-digit UPI UTR number
          </label>
          <Input
            id="subscription-utr"
            inputMode="numeric"
            pattern="\d{12}"
            maxLength={12}
            placeholder="e.g. 412398765432"
            value={utrInput}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 12);
              if (digits !== utrInput) idempotencyKeyRef.current = createIdempotencyKey();
              setUtrInput(digits);
            }}
            required
          />
          <p className="text-text-secondary text-xs">
            Submit your 12-digit transaction reference after paying. Verification happens manually
            before activation.
          </p>
        </div>

        {errorMsg ? (
          <p role="alert" className="text-error text-xs font-medium">
            {errorMsg}
          </p>
        ) : null}

        <Button type="submit" size="md" isLoading={submitting} disabled={utrInput.length !== 12}>
          {submitting ? "Submitting UTR…" : "Submit 12-Digit UTR"}
        </Button>
      </form>
    </section>
  );
}
