// src/features/partner/chef-onboarding-wizard.tsx
// 4-step self-serve home chef onboarding wizard coordinating location, private PII, diet mode, guidelines, and KYC.
"use client";

import { useState } from "react";

import { TurnstileWidget, toast } from "@/components/ui";
import { chefApplicationSchema } from "@/lib/validation";
import { submitChefApplicationAction } from "@/server/actions/partner.actions";

import { PartnerGuidelinesStep, PartnerReviewStep } from "./partner-guidelines-step";
import { PartnerKitchenStep } from "./partner-kitchen-step";
import { PartnerKycStep } from "./partner-kyc-step";
import {
  buildSubmittedApplicationView,
  createInitialKitchenState,
  createInitialPersonalDetails,
  validatePartnerStep1,
} from "./partner-wizard-helpers";
import { PartnerWizardFooter, PartnerWizardProgress } from "./partner-wizard-progress";
import { EMPTY_GUIDELINES_CHECKLIST, PARTNER_GUIDELINES } from "./types";

import type { PartnerPersonalFieldKey } from "./partner-personal-fields";
import type {
  PartnerKitchenStateValue,
  PartnerPersonalDetailsValue,
  PartnerStep1FieldErrors,
  PartnerStep1FieldKey,
} from "./partner-wizard-helpers";
import type { ChefApplicationView, PartnerLocalityOption } from "./types";
import type { GuidelinesChecklist, KycDocKeys } from "@/lib/validation";

export interface ChefOnboardingWizardProps {
  readonly initialApplication: ChefApplicationView | null;
  readonly storageAvailable?: boolean | undefined;
  readonly localities: readonly PartnerLocalityOption[];
  readonly onSubmitted: (submitted: ChefApplicationView) => void;
}

/** Multi-step self-serve chef partner onboarding wizard rendered on `/partner/apply`. */
export function ChefOnboardingWizard({
  initialApplication,
  storageAvailable = true,
  localities,
  onSubmitted,
}: ChefOnboardingWizardProps) {
  const [step, setStep] = useState<number>(1);
  const [kitchen, setKitchen] = useState<PartnerKitchenStateValue>(() =>
    createInitialKitchenState(initialApplication, localities[0]?.id ?? "")
  );
  const [personalDetails, setPersonalDetails] = useState<PartnerPersonalDetailsValue>(() =>
    createInitialPersonalDetails(initialApplication)
  );
  const [checklist, setChecklist] = useState<GuidelinesChecklist>(
    initialApplication?.guidelinesChecklist ?? EMPTY_GUIDELINES_CHECKLIST
  );
  const [kycDocKeys, setKycDocKeys] = useState<KycDocKeys>(() => ({
    ...(initialApplication?.kycDocKeys ?? {}),
    publishKitchenPhoto: initialApplication?.kycDocKeys.publishKitchenPhoto ?? true,
  }));
  const [step1Errors, setStep1Errors] = useState<PartnerStep1FieldErrors>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const allGuidelinesChecked = PARTNER_GUIDELINES.every((item) => checklist[item.key]);
  const selectedLocality = localities.find((l) => l.id === kitchen.localityId);

  function clearStep1FieldError(field: PartnerStep1FieldKey) {
    setStep1Errors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function updateKitchenField<K extends keyof PartnerKitchenStateValue>(
    key: K,
    value: PartnerKitchenStateValue[K],
    errorKey?: PartnerStep1FieldKey
  ) {
    setKitchen((prev) => ({ ...prev, [key]: value }));
    if (errorKey) clearStep1FieldError(errorKey);
  }

  function handlePersonalDetailChange(field: PartnerPersonalFieldKey, value: string) {
    setPersonalDetails((prev) => ({ ...prev, [field]: value }));
    clearStep1FieldError(field);
  }

  function validateStep1AndAdvance() {
    const errors = validatePartnerStep1({ ...kitchen, ...personalDetails });
    setStep1Errors(errors);
    if (Object.keys(errors).length > 0) {
      setErrorMsg("Please review the highlighted kitchen and personal details above.");
      return;
    }
    setErrorMsg(null);
    setStep(2);
  }

  async function handleFinalSubmit() {
    const parsed = chefApplicationSchema.safeParse({
      ...kitchen,
      deliveryRadiusKm: Number(kitchen.radiusKm),
      ...personalDetails,
      guidelinesChecklist: checklist,
      kycDocKeys,
      submit: true,
    });
    if (!parsed.success) {
      setErrorMsg(parsed.error.issues[0]?.message ?? "Please review all required fields.");
      return;
    }

    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await submitChefApplicationAction({
        ...parsed.data,
        ...(turnstileToken ? { turnstileToken } : {}),
      });
      if (!res.ok) {
        setErrorMsg(res.error.message);
        setTurnstileResetKey((k) => k + 1);
        setTurnstileToken("");
        toast.error(res.error.message);
        return;
      }
      toast.success("Chef partner application submitted for verification!");
      onSubmitted(
        buildSubmittedApplicationView({
          applicationId: res.data.application_id,
          rawStatus: res.data.status,
          input: parsed.data,
          localityName: selectedLocality?.name ?? null,
          createdKitchenId: initialApplication?.createdKitchenId ?? null,
        })
      );
    } catch {
      setErrorMsg("Unable to submit chef application right now.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="onboarding-wizard-title"
      className="sm:border-border-subtle sm:bg-surface space-y-3 sm:space-y-5 sm:rounded-[var(--card-radius)] sm:border sm:p-6 sm:shadow-[var(--shadow-sm)]"
    >
      <header className="space-y-0 sm:space-y-3">
        <h1
          id="onboarding-wizard-title"
          className="font-display text-text-primary sr-only text-xl font-bold tracking-tight sm:not-sr-only sm:text-2xl"
        >
          Home Chef Onboarding Application
        </h1>
        <PartnerWizardProgress step={step} />
      </header>

      <div className="space-y-4 sm:space-y-5">
        {step === 1 ? (
          <PartnerKitchenStep
            {...kitchen}
            personalDetails={personalDetails}
            localities={localities}
            fieldErrors={step1Errors}
            onKitchenNameChange={(v) => updateKitchenField("kitchenName", v, "kitchenName")}
            onLocalityIdChange={(v) => updateKitchenField("localityId", v, "localityId")}
            onAddressLineChange={(v) => updateKitchenField("addressLine", v, "addressLine")}
            onCoordinatesChange={(coords) =>
              setKitchen((prev) => ({ ...prev, latitude: coords.lat, longitude: coords.lng }))
            }
            onRadiusKmChange={(v) => updateKitchenField("radiusKm", v)}
            onFssaiChange={(v) => updateKitchenField("fssaiNumber", v, "fssaiNumber")}
            onCuisineChange={(v) => updateKitchenField("cuisineSummary", v, "cuisineSummary")}
            onIsPureVegChange={(v) => updateKitchenField("isPureVeg", v)}
            onPersonalDetailChange={handlePersonalDetailChange}
          />
        ) : step === 2 ? (
          <PartnerGuidelinesStep
            checklist={checklist}
            onToggle={(key, checked) => setChecklist((prev) => ({ ...prev, [key]: checked }))}
          />
        ) : step === 3 ? (
          <PartnerKycStep
            kycDocKeys={kycDocKeys}
            storageAvailable={storageAvailable}
            onUpdateKey={(field, key) => setKycDocKeys((prev) => ({ ...prev, [field]: key }))}
            onTogglePublishPhoto={(publish) =>
              setKycDocKeys((prev) => ({ ...prev, publishKitchenPhoto: publish }))
            }
          />
        ) : (
          <PartnerReviewStep
            kitchenName={kitchen.kitchenName}
            fssaiNumber={kitchen.fssaiNumber}
            localityName={selectedLocality?.name ?? "Locality"}
            radiusKm={kitchen.radiusKm}
            addressLine={kitchen.addressLine}
            cuisineSummary={kitchen.cuisineSummary}
            isPureVeg={kitchen.isPureVeg}
            personalDetails={personalDetails}
          />
        )}

        {step === 4 ? (
          <TurnstileWidget
            action="partner_apply"
            resetKey={turnstileResetKey}
            onToken={setTurnstileToken}
            onExpire={() => setTurnstileToken("")}
            onError={() => setErrorMsg("Security check could not load. Please retry.")}
          />
        ) : null}

        {errorMsg ? (
          <p role="alert" className="text-error text-xs font-medium">
            {errorMsg}
          </p>
        ) : null}

        <PartnerWizardFooter
          step={step}
          submitting={submitting}
          canAdvanceFromStep2={allGuidelinesChecked}
          onBack={() => {
            setErrorMsg(null);
            setStep1Errors({});
            setStep((s) => Math.max(1, s - 1));
          }}
          onNext={() => {
            if (step === 1) validateStep1AndAdvance();
            else {
              setErrorMsg(null);
              setStep((s) => Math.min(4, s + 1));
            }
          }}
          onSubmit={() => void handleFinalSubmit()}
        />
      </div>
    </section>
  );
}
