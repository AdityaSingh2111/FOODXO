// src/features/partner/partner-wizard-helpers.ts
// Pure Step 1 validation helpers and field error types for ChefOnboardingWizard.

import { CHEF_APPLICATION_STATUSES } from "@/lib/validation";

import type { ChefApplicationView } from "./types";
import type { ChefApplicationInput } from "@/lib/validation";

export type PartnerKitchenFieldKey =
  "kitchenName" | "localityId" | "addressLine" | "fssaiNumber" | "cuisineSummary";

export type PartnerKitchenFieldErrors = Readonly<Partial<Record<PartnerKitchenFieldKey, string>>>;

export interface PartnerStep1Fields {
  readonly kitchenName: string;
  readonly localityId: string;
  readonly addressLine: string;
  readonly fssaiNumber: string;
  readonly cuisineSummary: string;
}

/** Validates Step 1 kitchen fields and returns per-field inline error messages. */
export function validatePartnerStep1(fields: PartnerStep1Fields): PartnerKitchenFieldErrors {
  const errors: Partial<Record<PartnerKitchenFieldKey, string>> = {};
  if (fields.kitchenName.trim().length < 2) {
    errors.kitchenName = "Kitchen name must be at least 2 characters.";
  }
  if (!fields.localityId) {
    errors.localityId = "Select a service locality.";
  }
  if (fields.addressLine.trim().length < 5) {
    errors.addressLine = "Enter your complete street address.";
  }
  if (!/^\d{14}$/.test(fields.fssaiNumber.trim())) {
    errors.fssaiNumber = "Enter a valid 14-digit FSSAI registration number.";
  }
  if (fields.cuisineSummary.trim().length < 5) {
    errors.cuisineSummary = "Describe your specialty home dishes (at least 5 characters).";
  }
  return errors;
}

/** Builds the typed `ChefApplicationView` snapshot emitted upon submission. */
export function buildSubmittedApplicationView(params: {
  readonly applicationId: string;
  readonly rawStatus: string;
  readonly input: ChefApplicationInput;
  readonly localityName: string | null;
  readonly createdKitchenId: string | null;
}): ChefApplicationView {
  const status =
    CHEF_APPLICATION_STATUSES.find((entry) => entry === params.rawStatus) ?? "submitted";
  return {
    id: params.applicationId,
    ...params.input,
    localityName: params.localityName,
    status,
    adminNote: null,
    createdKitchenId: params.createdKitchenId,
    updatedAt: new Date().toISOString(),
  };
}
