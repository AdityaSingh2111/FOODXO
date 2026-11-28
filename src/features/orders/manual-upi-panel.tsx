// src/features/orders/manual-upi-panel.tsx
// Stage-1 Manual UPI instruction & strict 12-digit numeric UTR submission panel.
// UTR submission records a pending reference only; never auto-verifies payment.
"use client";

import { Check, Copy, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { MoneyDisplay } from "@/components/patterns";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  StatusIndicator,
  toast,
} from "@/components/ui";
import { submitManualUpiUtrSchema } from "@/lib/validation";
import { submitManualUpiUtrAction } from "@/server/actions/payments.actions";

import type { ManualUpiPaymentStatus, OrderStatus } from "@/lib/domain/state-machines";

export interface ManualUpiPanelProps {
  readonly orderId: string;
  readonly paymentId: string;
  readonly orderStatus: OrderStatus;
  readonly paymentStatus: ManualUpiPaymentStatus;
  readonly amountPaise: number;
  readonly submittedUtr?: string | null | undefined;
  readonly verificationNote?: string | null | undefined;
  readonly merchantVpa?: string | null | undefined;
  readonly merchantPayeeName?: string | null | undefined;
}

/**
 * Displays neutral Stage-1 UPI payment instructions, validates 12-digit UTR entries strictly,
 * surfaces DUPLICATE_UTR errors inline, and reflects pending verification state clearly.
 */
export function ManualUpiPanel({
  orderId,
  paymentId,
  orderStatus,
  paymentStatus,
  amountPaise,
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

    const parsed = submitManualUpiUtrSchema.safeParse({
      orderId,
      paymentId,
      utr: utrInput.trim(),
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

        <div className="border-border-subtle bg-surface space-y-2 rounded-[var(--radius-lg)] border p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-text-secondary font-medium">Exact amount to pay</span>
            <MoneyDisplay amountPaise={amountPaise} size="lg" />
          </div>

          {merchantVpa ? (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div>
                <p className="text-text-secondary text-xs">Merchant UPI ID</p>
                <p className="text-text-primary font-mono text-sm font-semibold">
                  {merchantVpa}
                  {merchantPayeeName ? ` (${merchantPayeeName})` : ""}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => void handleCopyVpa()}
              >
                {copiedVpa ? (
                  <Check aria-hidden="true" className="size-4" />
                ) : (
                  <Copy aria-hidden="true" className="size-4" />
                )}
                <span>{copiedVpa ? "Copied" : "Copy UPI ID"}</span>
              </Button>
            </div>
          ) : (
            <p className="text-text-secondary text-xs">
              Complete the transfer using the official merchant UPI payee instructions provided for
              your neighbourhood desk, then record the 12-digit UTR reference below.
            </p>
          )}
        </div>

        <form noValidate onSubmit={handleSubmit} className="space-y-3">
          {submitError ? (
            <div
              role="alert"
              className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2 text-sm font-medium"
            >
              {submitError}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label htmlFor="manual-upi-utr" className="text-text-primary block text-sm font-medium">
              12-digit UPI UTR reference
            </label>
            <Input
              id="manual-upi-utr"
              name="utr"
              type="text"
              inputMode="numeric"
              maxLength={12}
              value={utrInput}
              onChange={(event) => {
                const digits = event.target.value.replace(/\D/g, "").slice(0, 12);
                setUtrInput(digits);
                if (fieldError) {
                  setFieldError(null);
                }
              }}
              error={Boolean(fieldError)}
              aria-describedby={fieldError ? "manual-upi-utr-error" : undefined}
              placeholder="123456789012"
              className="tabular-nums-currency font-mono tracking-wider"
            />
            {fieldError ? (
              <p id="manual-upi-utr-error" role="alert" className="text-error text-xs font-medium">
                {fieldError}
              </p>
            ) : null}
          </div>

          <Button type="submit" size="lg" isLoading={isSubmitting} className="w-full sm:w-auto">
            {isSubmitting ? "Submitting UTR..." : "Submit 12-digit UTR"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
