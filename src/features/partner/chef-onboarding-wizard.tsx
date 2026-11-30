// src/features/partner/chef-onboarding-wizard.tsx
// 4-step self-serve home chef onboarding wizard coordinating location, diet mode, guidelines, and KYC.
"use client";

import { useState } from "react";

import { Button, Card, CardContent, CardHeader, CardTitle, toast } from "@/components/ui";
import { CHEF_APPLICATION_STATUSES, chefApplicationSchema } from "@/lib/validation";
import { submitChefApplicationAction } from "@/server/actions/partner.actions";

import { PartnerGuidelinesStep, PartnerReviewStep } from "./partner-guidelines-step";
import { PartnerKitchenStep } from "./partner-kitchen-step";
import { PartnerKycStep } from "./partner-kyc-step";
import { PartnerWizardProgress } from "./partner-wizard-progress";
import { EMPTY_GUIDELINES_CHECKLIST, PARTNER_GUIDELINES } from "./types";

import type { ChefApplicationView, PartnerLocalityOption } from "./types";
import type { GuidelinesChecklist, KycDocKeys } from "@/lib/validation";

export interface ChefOnboardingWizardProps {
  readonly initialApplication: ChefApplicationView | null;
  readonly localities: readonly PartnerLocalityOption[];
  readonly onSubmitted: (submitted: ChefApplicationView) => void;
}

/** Multi-step self-serve chef partner onboarding wizard rendered on `/partner/apply`. */
export function ChefOnboardingWizard({
  initialApplication,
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
  const [kycDocKeys, setKycDocKeys] = useState<KycDocKeys>(initialApplication?.kycDocKeys ?? {});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const allGuidelinesChecked = PARTNER_GUIDELINES.every((item) => checklist[item.key]);
  const selectedLocality = localities.find((l) => l.id === localityId);

  function validateStep1AndAdvance() {
    setErrorMsg(null);
    if (kitchenName.trim().length < 2) {
      return setErrorMsg("Kitchen name must be at least 2 characters.");
    }
    if (!localityId) return setErrorMsg("Select a service locality.");
    if (addressLine.trim().length < 5) return setErrorMsg("Enter your complete street address.");
    if (!/^\d{14}$/.test(fssaiNumber.trim())) {
      return setErrorMsg("Enter a valid 14-digit FSSAI registration number.");
    }
    if (cuisineSummary.trim().length < 5) {
      return setErrorMsg("Describe your specialty home dishes (at least 5 characters).");
    }
    setStep(2);
    return undefined;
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
      const localityName = selectedLocality?.name ?? null;
      const createdKitchenId = initialApplication?.createdKitchenId ?? null;
      const resolvedStatus =
        CHEF_APPLICATION_STATUSES.find((entry) => entry === res.data.status) ?? "submitted";
      onSubmitted({
        id: res.data.application_id,
        ...parsed.data,
        localityName,
        status: resolvedStatus,
        adminNote: null,
        createdKitchenId,
        updatedAt: new Date().toISOString(),
      });
    } catch {
      setErrorMsg("Unable to submit chef application right now.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card>
      <CardHeader className="space-y-3">
        <CardTitle className="text-xl">Home Chef Onboarding Application</CardTitle>
        <PartnerWizardProgress step={step} />
      </CardHeader>

      <CardContent className="space-y-5">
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
            onKitchenNameChange={setKitchenName}
            onLocalityIdChange={setLocalityId}
            onAddressLineChange={setAddressLine}
            onCoordinatesChange={(coords) => {
              setLatitude(coords.lat);
              setLongitude(coords.lng);
            }}
            onRadiusKmChange={setRadiusKm}
            onFssaiChange={setFssaiNumber}
            onCuisineChange={setCuisineSummary}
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
            onUpdateKey={(field, key) => setKycDocKeys((prev) => ({ ...prev, [field]: key }))}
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          {step > 1 ? (
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => {
                setErrorMsg(null);
                setStep((s) => Math.max(1, s - 1));
              }}
              disabled={submitting}
            >
              Back
            </Button>
          ) : (
            <span />
          )}

          {step === 1 ? (
            <Button type="button" size="md" onClick={validateStep1AndAdvance}>
              Continue to Guidelines
            </Button>
          ) : step === 2 ? (
            <Button
              type="button"
              size="md"
              disabled={!allGuidelinesChecked}
              onClick={() => {
                setErrorMsg(null);
                setStep(3);
              }}
            >
              Continue to KYC Upload
            </Button>
          ) : step === 3 ? (
            <Button
              type="button"
              size="md"
              onClick={() => {
                setErrorMsg(null);
                setStep(4);
              }}
            >
              Review Application
            </Button>
          ) : (
            <Button
              type="button"
              size="md"
              isLoading={submitting}
              onClick={() => void handleFinalSubmit()}
            >
              {submitting ? "Submitting…" : "Submit Application"}
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
