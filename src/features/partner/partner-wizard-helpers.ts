// src/features/partner/partner-wizard-helpers.ts
// Pure Step 1 validation helpers, initial state builders, and field error types for ChefOnboardingWizard.
import { validateFssaiStructure } from "@/lib/domain/fssai";
import {
  CHEF_APPLICATION_STATUSES,
  chefDobSchema,
  chefGenderSchema,
  chefLegalNameSchema,
  chefPrivatePhoneSchema,
} from "@/lib/validation";

import type { ChefApplicationView } from "./types";
import type { ChefApplicationInput } from "@/lib/validation";

export interface PartnerPersonalDetailsValue {
  readonly legalFullName: string;
  readonly gender: string;
  readonly dateOfBirth: string;
  readonly privatePhone: string;
}

export interface PartnerKitchenStateValue {
  readonly kitchenName: string;
  readonly localityId: string;
  readonly addressLine: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly radiusKm: string;
  readonly fssaiNumber: string;
  readonly cuisineSummary: string;
  readonly isPureVeg: boolean;
}

export type PartnerStep1FieldKey =
  | "kitchenName"
  | "localityId"
  | "addressLine"
  | "fssaiNumber"
  | "cuisineSummary"
  | keyof PartnerPersonalDetailsValue;

export type PartnerKitchenFieldKey = PartnerStep1FieldKey;
export type PartnerStep1FieldErrors = Readonly<Partial<Record<PartnerStep1FieldKey, string>>>;
export type PartnerKitchenFieldErrors = PartnerStep1FieldErrors;

export interface PartnerStep1Fields extends PartnerPersonalDetailsValue {
  readonly kitchenName: string;
  readonly localityId: string;
  readonly addressLine: string;
  readonly fssaiNumber: string;
  readonly cuisineSummary: string;
}

/** Builds initial Step 1 kitchen state from an existing draft/resubmission or defaults. */
export function createInitialKitchenState(
  initialApplication: ChefApplicationView | null,
  defaultLocalityId: string
): PartnerKitchenStateValue {
  return {
    kitchenName: initialApplication?.kitchenName ?? "",
    localityId: initialApplication?.localityId ?? defaultLocalityId,
    addressLine: initialApplication?.addressLine ?? "",
    latitude: initialApplication?.latitude ?? 28.6139,
    longitude: initialApplication?.longitude ?? 77.209,
    radiusKm: String(initialApplication?.deliveryRadiusKm ?? 5),
    fssaiNumber: initialApplication?.fssaiNumber ?? "",
    cuisineSummary: initialApplication?.cuisineSummary ?? "",
    isPureVeg: initialApplication?.isPureVeg ?? false,
  };
}

/** Builds initial personal detail values when resuming a draft or changes-requested application. */
export function createInitialPersonalDetails(
  initialApplication: ChefApplicationView | null
): PartnerPersonalDetailsValue {
  return {
    legalFullName: initialApplication?.legalFullName ?? "",
    gender: initialApplication?.gender ?? "",
    dateOfBirth: initialApplication?.dateOfBirth ?? "",
    privatePhone: initialApplication?.privatePhone ?? "",
  };
}

/** Validates Step 1 kitchen and private personal fields and returns per-field inline error messages. */
export function validatePartnerStep1(fields: PartnerStep1Fields): PartnerStep1FieldErrors {
  const errors: Partial<Record<PartnerStep1FieldKey, string>> = {};
  if (fields.kitchenName.trim().length < 2) {
    errors.kitchenName = "Kitchen name must be at least 2 characters.";
  }
  if (!fields.localityId) {
    errors.localityId = "Select a service locality.";
  }
  if (fields.addressLine.trim().length < 5) {
    errors.addressLine = "Enter your complete street address.";
  }
  const fssaiRes = validateFssaiStructure(fields.fssaiNumber);
  if (!fssaiRes.valid) {
    errors.fssaiNumber = fssaiRes.reason ?? "Enter a valid 14-digit FSSAI registration number.";
  }
  if (fields.cuisineSummary.trim().length < 5) {
    errors.cuisineSummary = "Describe your specialty home dishes (at least 5 characters).";
  }

  const legalNameRes = chefLegalNameSchema.safeParse(fields.legalFullName);
  if (!legalNameRes.success) {
    errors.legalFullName = legalNameRes.error.issues[0]?.message ?? "Enter your full legal name.";
  }

  const genderRes = chefGenderSchema.safeParse(fields.gender);
  if (!genderRes.success) {
    errors.gender = "Select a gender option.";
  }

  const dobRes = chefDobSchema.safeParse(fields.dateOfBirth);
  if (!dobRes.success) {
    errors.dateOfBirth = dobRes.error.issues[0]?.message ?? "Enter a valid date of birth (18+).";
  }

  const phoneRes = chefPrivatePhoneSchema.safeParse(fields.privatePhone);
  if (!phoneRes.success) {
    errors.privatePhone =
      phoneRes.error.issues[0]?.message ?? "Enter a valid 10-digit Indian mobile number.";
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
