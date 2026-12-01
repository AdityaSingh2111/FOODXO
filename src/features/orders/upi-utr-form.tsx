// src/features/orders/upi-utr-form.tsx
// Shared 12-digit numeric UPI UTR input form with live digit counter and UPI app help guide.
"use client";

import { Button, Input } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

export interface UpiUtrFormProps {
  readonly inputId: string;
  readonly label: string;
  readonly value: string;
  readonly onDigitChange: (digits: string) => void;
  readonly onSubmit: (event: React.FormEvent<HTMLFormElement>) => void;
  readonly errorMessage?: string | null | undefined;
  readonly bannerError?: string | null | undefined;
  readonly isSubmitting: boolean;
  readonly submitLabel: string;
  readonly submittingLabel: string;
  readonly disableUntilComplete?: boolean | undefined;
  readonly className?: string | undefined;
}

/**
 * Reusable 12-digit UTR form with monospace numeric entry, live counter, and instructions guide.
 */
export function UpiUtrForm({
  inputId,
  label,
  value,
  onDigitChange,
  onSubmit,
  errorMessage,
  bannerError,
  isSubmitting,
  submitLabel,
  submittingLabel,
  disableUntilComplete = false,
  className,
}: UpiUtrFormProps) {
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-guide`;
  const digitCount = value.length;

  return (
    <form noValidate onSubmit={onSubmit} className={cn("space-y-3", className)}>
      {bannerError ? (
        <div
          role="alert"
          className="border-error/30 bg-error-bg text-error rounded-[var(--radius-md)] border px-3 py-2 text-sm font-medium"
        >
          {bannerError}
        </div>
      ) : null}

      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={inputId} className="text-text-primary block text-sm font-medium">
            {label}
          </label>
          <span
            className={cn(
              "font-mono text-xs tabular-nums",
              digitCount === 12 ? "text-success font-semibold" : "text-text-secondary"
            )}
          >
            {digitCount} / 12 digits
          </span>
        </div>

        <Input
          id={inputId}
          name="utr"
          type="text"
          inputMode="numeric"
          pattern="\d{12}"
          maxLength={12}
          value={value}
          onChange={(event) => onDigitChange(event.target.value.replace(/\D/g, "").slice(0, 12))}
          error={Boolean(errorMessage)}
          aria-describedby={errorMessage ? `${errorId} ${hintId}` : hintId}
          placeholder="123456789012"
          className="tabular-nums-currency font-mono text-base tracking-[0.2em]"
        />

        {errorMessage ? (
          <p id={errorId} role="alert" className="text-error text-xs font-medium">
            {errorMessage}
          </p>
        ) : null}

        <details
          id={hintId}
          className="border-border-subtle bg-surface-muted/40 rounded-[var(--radius-md)] border px-3 py-2 text-xs"
        >
          <summary className="text-text-primary flex min-h-8 cursor-pointer items-center font-medium">
            Where do I find my 12-digit UTR?
          </summary>
          <ul className="text-text-secondary mt-1.5 list-disc space-y-1 pl-4">
            <li>
              <strong>GPay:</strong> Open your payment receipt and copy the{" "}
              <em>UPI transaction ID</em>.
            </li>
            <li>
              <strong>PhonePe:</strong> Open History, tap the transfer, and copy the <em>UTR</em>{" "}
              number.
            </li>
            <li>
              <strong>Paytm:</strong> Open Balance &amp; History and copy the <em>UPI Ref No.</em>
            </li>
          </ul>
        </details>
      </div>

      <Button
        type="submit"
        size="lg"
        isLoading={isSubmitting}
        loadingText={submittingLabel}
        disabled={isSubmitting || (disableUntilComplete && digitCount !== 12)}
        className="w-full sm:w-auto"
      >
        {submitLabel}
      </Button>
    </form>
  );
}
