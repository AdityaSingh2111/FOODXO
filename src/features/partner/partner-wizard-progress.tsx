// src/features/partner/partner-wizard-progress.tsx
// Accessible 4-step progress indicator for the Chef Partner Onboarding wizard.
"use client";

const STEP_LABELS = ["1. Kitchen", "2. Guidelines", "3. KYC Docs", "4. Review"] as const;

export interface PartnerWizardProgressProps {
  readonly step: number;
}

/** Displays step completion indicators across the 4-stage home chef onboarding flow. */
export function PartnerWizardProgress({ step }: PartnerWizardProgressProps) {
  return (
    <ol aria-label="Onboarding steps" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {STEP_LABELS.map((label, idx) => {
        const stepNum = idx + 1;
        const isCurrent = step === stepNum;
        const isDone = step > stepNum;
        return (
          <li
            key={label}
            aria-current={isCurrent ? "step" : undefined}
            className={`rounded-[var(--radius-md)] border px-3 py-2 text-xs font-semibold ${
              isCurrent
                ? "border-primary bg-primary-subtle text-primary"
                : isDone
                  ? "border-success/30 bg-success-bg text-success"
                  : "border-border-subtle bg-surface-muted text-text-secondary"
            }`}
          >
            {label}
          </li>
        );
      })}
    </ol>
  );
}
