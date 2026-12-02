// src/features/partner/chef-onboarding-wizard.tsx
// 4-step self-serve home chef onboarding wizard coordinating location, diet mode, guidelines, and KYC.
"use client";

import { useState } from "react";

import { toast } from "@/components/ui";
import { chefApplicationSchema } from "@/lib/validation";
import { submitChefApplicationAction } from "@/server/actions/partner.actions";

import { PartnerGuidelinesStep, PartnerReviewStep } from "./partner-guidelines-step";
import { PartnerKitchenStep } from "./partner-kitchen-step";
import { PartnerKycStep } from "./partner-kyc-step";
import { buildSubmittedApplicationView, validatePartnerStep1 } from "./partner-wizard-helpers";
import { PartnerWizardFooter, PartnerWizardProgress } from "./partner-wizard-progress";
import { EMPTY_GUIDELINES_CHECKLIST, PARTNER_GUIDELINES } from "./types";

import type { PartnerKitchenFieldErrors, PartnerKitchenFieldKey } from "./partner-wizard-helpers";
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
  const [kitchenName, setKitchenName] = useState(initialApplication?.kitchenName ?? "");
  const [localityId, setLocalityId] = useState(
    initialApplication?.localityId ?? localities[0]?.id ?? ""
  );
  const [addressLine, setAddressLine] = useState(initialApplication?.addressLine ?? "");
  const [latitude, setLatitude] = useState(initialApplication?.latitude ?? 28.6139);
  const [longitude, setLongitude] = useState(initialApplication?.longitude ?? 77.209);
  const [radiusKm, setRadiusKm] = useState(String(initialApplication?.deliveryRadiusKm ?? 5));
  const [fssaiNumber, setFssaiNumber] = useState(initialApplication?.fssaiNumber ?? "");
  const [cuisineSummary, setCuisineSummary] = useState(initialApplication?.cuisineSummary ?? "");
  const [isPureVeg, setIsPureVeg] = useState(initialApplication?.isPureVeg ?? false);
  const [checklist, setChecklist] = useState<GuidelinesChecklist>(
    initialApplication?.guidelinesChecklist ?? EMPTY_GUIDELINES_CHECKLIST
  );
  const [kycDocKeys, setKycDocKeys] = useState<KycDocKeys>(() => ({
    ...(initialApplication?.kycDocKeys ?? {}),
    publishKitchenPhoto: initialApplication?.kycDocKeys.publishKitchenPhoto ?? true,
  }));
  const [step1Errors, setStep1Errors] = useState<PartnerKitchenFieldErrors>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const allGuidelinesChecked = PARTNER_GUIDELINES.every((item) => checklist[item.key]);
  const selectedLocality = localities.find((l) => l.id === localityId);

  function clearStep1FieldError(field: PartnerKitchenFieldKey) {
    setStep1Errors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  }

  function validateStep1AndAdvance() {
    const errors = validatePartnerStep1({
      kitchenName,
      localityId,
      addressLine,
      fssaiNumber,
      cuisineSummary,
    });
    setStep1Errors(errors);
    if (Object.keys(errors).length > 0) {
      setErrorMsg("Please review the highlighted kitchen fields above.");
      return;
    }
    setErrorMsg(null);
    setStep(2);
  }

  async function handleFinalSubmit() {
    const parsed = chefApplicationSchema.safeParse({
      kitchenName,
      localityId,
      addressLine,
      latitude,
      longitude,
      deliveryRadiusKm: Number(radiusKm),
      fssaiNumber,
      cuisineSummary,
      isPureVeg,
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
      const res = await submitChefApplicationAction(parsed.data);
      if (!res.ok) {
        setErrorMsg(res.error.message);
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

  const bindStep1Field =
    (setter: (val: string) => void, field: PartnerKitchenFieldKey) => (val: string) => {
      setter(val);
      clearStep1FieldError(field);
    };

  function handleNextStepClick() {
    if (step === 1) {
      validateStep1AndAdvance();
      return;
    }
    setErrorMsg(null);
    setStep((s) => Math.min(4, s + 1));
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
            kitchenName={kitchenName}
            localityId={localityId}
            addressLine={addressLine}
            latitude={latitude}
            longitude={longitude}
            radiusKm={radiusKm}
            fssaiNumber={fssaiNumber}
            cuisineSummary={cuisineSummary}
            isPureVeg={isPureVeg}
            localities={localities}
            fieldErrors={step1Errors}
            onKitchenNameChange={bindStep1Field(setKitchenName, "kitchenName")}
            onLocalityIdChange={bindStep1Field(setLocalityId, "localityId")}
            onAddressLineChange={bindStep1Field(setAddressLine, "addressLine")}
            onCoordinatesChange={(coords) => {
              setLatitude(coords.lat);
              setLongitude(coords.lng);
            }}
            onRadiusKmChange={setRadiusKm}
            onFssaiChange={bindStep1Field(setFssaiNumber, "fssaiNumber")}
            onCuisineChange={bindStep1Field(setCuisineSummary, "cuisineSummary")}
            onIsPureVegChange={setIsPureVeg}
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
            kitchenName={kitchenName}
            fssaiNumber={fssaiNumber}
            localityName={selectedLocality?.name ?? "Locality"}
            radiusKm={radiusKm}
            addressLine={addressLine}
            cuisineSummary={cuisineSummary}
            isPureVeg={isPureVeg}
          />
        )}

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
          onNext={handleNextStepClick}
          onSubmit={() => void handleFinalSubmit()}
        />
      </div>
    </section>
  );
}
