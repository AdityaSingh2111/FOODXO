// src/features/partner/partner-wizard-progress.tsx
// Compact mobile bar + desktop 4-step indicator for the Chef Partner Onboarding wizard.
"use client";

import { Button } from "@/components/ui";

const STEP_META = [
  { shortLabel: "1. Kitchen", title: "Kitchen details & pin" },
  { shortLabel: "2. Guidelines", title: "Hygiene & safety sign-off" },
  { shortLabel: "3. KYC Docs", title: "KYC document upload" },
  { shortLabel: "4. Review", title: "Review & submit" },
] as const;

export interface PartnerWizardProgressProps {
  readonly step: number;
}

/** Displays a slim mobile header + terracotta bar and 4-column desktop steps. */
export function PartnerWizardProgress({ step }: PartnerWizardProgressProps) {
  const clampedStep = Math.min(STEP_META.length, Math.max(1, step));
  const currentMeta = STEP_META[clampedStep - 1] ?? STEP_META[0];
  const progressPercent = Math.round((clampedStep / STEP_META.length) * 100);

  return (
    <div className="space-y-0 sm:space-y-2.5">
      <div className="space-y-1 py-0.5 sm:hidden">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-text-primary truncate text-xs font-semibold">
            Step {clampedStep} of {STEP_META.length} · {currentMeta.title}
          </p>
          <span className="text-text-secondary shrink-0 text-[11px] font-medium tabular-nums">
            {progressPercent}%
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Onboarding progress"
          aria-valuemin={1}
          aria-valuemax={STEP_META.length}
          aria-valuenow={clampedStep}
          aria-valuetext={`Step ${clampedStep} of ${STEP_META.length}: ${currentMeta.title}`}
          className="bg-surface-muted h-1.5 w-full overflow-hidden rounded-full"
        >
          <div
            className="bg-primary h-full rounded-full transition-all duration-200 ease-[var(--ease-standard)]"
            style={{ width: `${String(progressPercent)}%` }}
          />
        </div>
      </div>

      <ol aria-label="Onboarding steps" className="hidden gap-2 sm:grid sm:grid-cols-4">
        {STEP_META.map((item, idx) => {
          const stepNum = idx + 1;
          const isCurrent = clampedStep === stepNum;
          const isDone = clampedStep > stepNum;
          return (
            <li
              key={item.shortLabel}
              aria-current={isCurrent ? "step" : undefined}
              className={`rounded-[var(--radius-md)] border px-3 py-2 text-xs font-semibold ${
                isCurrent
                  ? "border-primary bg-primary-subtle text-primary"
                  : isDone
                    ? "border-success/30 bg-success-bg text-success"
                    : "border-border-subtle bg-surface-muted text-text-secondary"
              }`}
            >
              {item.shortLabel}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export interface PartnerWizardFooterProps {
  readonly step: number;
  readonly submitting: boolean;
  readonly canAdvanceFromStep2: boolean;
  readonly onBack: () => void;
  readonly onNext: () => void;
  readonly onSubmit: () => void;
}

/** Sticky mobile / inline desktop Back + Continue/Submit bar for `ChefOnboardingWizard`. */
export function PartnerWizardFooter({
  step,
  submitting,
  canAdvanceFromStep2,
  onBack,
  onNext,
  onSubmit,
}: PartnerWizardFooterProps) {
  const nextStepLabel =
    step === 1
      ? "Continue to Guidelines"
      : step === 2
        ? "Continue to KYC Upload"
        : "Review Application";

  return (
    <div className="border-border-subtle bg-surface/95 sticky bottom-0 z-[var(--z-sticky)] -mx-4 flex flex-wrap items-center justify-between gap-2 border-t px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0 sm:pt-2 sm:backdrop-blur-none">
      {step > 1 ? (
        <Button type="button" variant="outline" size="md" onClick={onBack} disabled={submitting}>
          Back
        </Button>
      ) : (
        <span />
      )}

      {step < 4 ? (
        <Button
          type="button"
          size="md"
          disabled={step === 2 && !canAdvanceFromStep2}
          onClick={onNext}
        >
          {nextStepLabel}
        </Button>
      ) : (
        <Button
          type="button"
          size="md"
          isLoading={submitting}
          loadingText="Submitting…"
          onClick={onSubmit}
        >
          Submit Application
        </Button>
      )}
    </div>
  );
}
