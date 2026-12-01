// src/features/orders/manual-upi-panel.tsx
// Stage-1 Manual UPI instruction, QR helper & strict 12-digit numeric UTR submission panel.
// UTR submission records a pending reference only; never auto-verifies payment.
"use client";

import { Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { MoneyDisplay } from "@/components/patterns";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  StatusIndicator,
  toast,
} from "@/components/ui";
import { UpiQrCard } from "@/features/orders/upi-qr-card";
import { UpiUtrForm } from "@/features/orders/upi-utr-form";
import { createIdempotencyKey } from "@/lib/utils/idempotency";
import { submitManualUpiUtrSchema } from "@/lib/validation";
import { submitManualUpiUtrAction } from "@/server/actions/payments.actions";

import type { ManualUpiPaymentStatus, OrderStatus } from "@/lib/domain/state-machines";

export interface ManualUpiPanelProps {
  readonly orderId: string;
  readonly paymentId: string;
  readonly orderStatus: OrderStatus;
  readonly paymentStatus: ManualUpiPaymentStatus;
  readonly amountPaise: number;
  readonly orderNumber?: string | null | undefined;
  readonly submittedUtr?: string | null | undefined;
  readonly verificationNote?: string | null | undefined;
  readonly merchantVpa?: string | null | undefined;
  readonly merchantPayeeName?: string | null | undefined;
}

/**
 * Displays Stage-1 manual UPI instructions + local QR code helper, validates 12-digit UTRs,
 * surfaces DUPLICATE_UTR errors inline, and reflects pending verification status cleanly.
 */
export function ManualUpiPanel({
  orderId,
  paymentId,
  orderStatus,
  paymentStatus,
  amountPaise,
  orderNumber,
  submittedUtr,
  verificationNote,
  merchantVpa,
  merchantPayeeName,
}: ManualUpiPanelProps) {
  const router = useRouter();
  const [status, setStatus] = useState<ManualUpiPaymentStatus>(paymentStatus);
  const [recordedUtr, setRecordedUtr] = useState<string | null>(submittedUtr ?? null);
  const [utrInput, setUtrInput] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedVpa, setCopiedVpa] = useState(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  useEffect(() => {
    idempotencyKeyRef.current ??= createIdempotencyKey();
  }, []);

  async function handleCopyVpa() {
    if (!merchantVpa) {
      return;
    }
    try {
      await navigator.clipboard.writeText(merchantVpa);
      setCopiedVpa(true);
      toast.success("UPI ID copied.");
      window.setTimeout(() => setCopiedVpa(false), 2500);
    } catch {
      toast.error("Copy failed. Please copy the UPI ID manually.");
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const idempotencyKey = (idempotencyKeyRef.current ??= createIdempotencyKey());
    const parsed = submitManualUpiUtrSchema.safeParse({
      orderId,
      paymentId,
      utr: utrInput.trim(),
      idempotencyKey,
    });

    if (!parsed.success) {
      const msg =
        parsed.error.issues[0]?.message ?? "UTR must be an exact 12-digit numeric reference.";
      setFieldError(msg);
      return;
    }

    setFieldError(null);
    setIsSubmitting(true);

    try {
      const result = await submitManualUpiUtrAction(parsed.data);
      if (!result.ok) {
        setSubmitError(result.error.message);
        toast.error(result.error.message);
        return;
      }

      setStatus("submitted");
      setRecordedUtr(result.data.submitted_utr);
      setUtrInput("");
      toast.success("UTR submitted! Pending admin verification.");
      router.refresh();
    } catch {
      const fallback = "Unable to submit UTR right now. Please try again.";
      setSubmitError(fallback);
      toast.error(fallback);
    } finally {
      setIsSubmitting(false);
    }
  }

  if (status === "submitted" || status === "under_review") {
    return (
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="text-base">UTR Submitted — Pending Admin Verification</CardTitle>
            <CardDescription>
              Your payment reference has been recorded and awaits independent verification.
            </CardDescription>
          </div>
          <StatusIndicator label="Pending verification" tone="info" />
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-text-secondary">
            Payable amount: <MoneyDisplay amountPaise={amountPaise} size="sm" />
          </p>
          {recordedUtr ? (
            <p className="text-text-primary">
              Submitted 12-digit UTR:{" "}
              <code className="tabular-nums-currency font-mono font-semibold">{recordedUtr}</code>
            </p>
          ) : null}
          <p className="text-text-tertiary text-xs">
            Orders advance automatically once an authorised reviewer verifies bank settlement.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (orderStatus !== "awaiting_payment" || (status !== "initiated" && status !== "rejected")) {
    return null;
  }

  return (
    <Card>
      <CardHeader className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Smartphone aria-hidden="true" className="text-primary size-5" />
            <CardTitle className="text-base">Complete Manual UPI Payment</CardTitle>
          </div>
          <StatusIndicator
            label={status === "rejected" ? "Previous UTR rejected" : "Awaiting UTR"}
            tone={status === "rejected" ? "danger" : "warning"}
          />
        </div>
        <CardDescription>
          Pay the exact amount via your UPI app, then enter your 12-digit numeric UTR reference.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        {status === "rejected" ? (
          <div
            role="alert"
            className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2.5 text-sm font-medium"
          >
            {verificationNote
              ? `Previous submission was rejected: ${verificationNote}`
              : "Your previous UTR could not be verified. Please check your receipt and re-submit."}
          </div>
        ) : null}

        <UpiQrCard
          amountPaise={amountPaise}
          merchantVpa={merchantVpa}
          merchantPayeeName={merchantPayeeName}
          orderNumber={orderNumber}
          copiedVpa={copiedVpa}
          onCopyVpa={() => void handleCopyVpa()}
        />

        <UpiUtrForm
          inputId="manual-upi-utr"
          label="12-digit UPI UTR reference"
          value={utrInput}
          onDigitChange={(digits) => {
            if (digits !== utrInput) idempotencyKeyRef.current = createIdempotencyKey();
            setUtrInput(digits);
            if (fieldError) setFieldError(null);
            if (submitError) setSubmitError(null);
          }}
          onSubmit={handleSubmit}
          errorMessage={fieldError}
          bannerError={submitError}
          isSubmitting={isSubmitting}
          submitLabel="Submit 12-digit UTR"
          submittingLabel="Submitting UTR..."
        />
      </CardContent>
    </Card>
  );
}
