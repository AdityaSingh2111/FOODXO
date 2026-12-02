// src/features/chef/chef-profile-helpers.ts
// Pure baseline, pending-change summary, and patch validation helpers for ChefProfileEditor.
import {
  chefDobSchema,
  chefGenderSchema,
  chefLegalNameSchema,
  chefPrivatePhoneSchema,
  normalizeIndianPhone,
} from "@/lib/validation";

import type { ChefDocKeysPatch } from "./chef-doc-upload-panel";
import type {
  PartnerPersonalDetailsValue,
  PartnerStep1FieldErrors,
} from "@/features/partner/partner-wizard-helpers";
import type { ChefVerificationStateResponse } from "@/lib/domain/chef-verification.types";

/** Derives baseline form inputs prioritizing an active pending request over live private PII. */
export function buildChefProfileBaseline(
  state: ChefVerificationStateResponse
): PartnerPersonalDetailsValue {
  return {
    legalFullName:
      state.pendingRequest?.proposedLegalFullName ?? state.privateProfile?.legalFullName ?? "",
    gender: state.pendingRequest?.proposedGender ?? state.privateProfile?.gender ?? "",
    dateOfBirth:
      state.pendingRequest?.proposedDateOfBirth ?? state.privateProfile?.dateOfBirth ?? "",
    privatePhone:
      state.pendingRequest?.proposedPrivatePhone ?? state.privateProfile?.privatePhone ?? "",
  };
}

/** Summarizes queued fields inside an active pending verification request for display. */
export function listPendingProfileItems(
  req: ChefVerificationStateResponse["pendingRequest"]
): string[] {
  if (!req) return [];
  const items: string[] = [];
  if (req.proposedLegalFullName) items.push("Legal Name");
  if (req.proposedGender) items.push("Gender");
  if (req.proposedDateOfBirth) items.push("Date of Birth");
  if (req.proposedPrivatePhone) items.push("Private Mobile");
  if (req.proposedKycDocKey) items.push("Govt ID");
  if (req.proposedFssaiDocKey) items.push("FSSAI Certificate");
  if (req.proposedKitchenPhotoKey) items.push("Workspace Photo");
  return items;
}

/** Validates modified personal fields + staged doc keys into a typed update payload or inline errors. */
export function buildChefProfileUpdatePayload(params: {
  readonly personal: PartnerPersonalDetailsValue;
  readonly baseline: PartnerPersonalDetailsValue;
  readonly uploadedKeys: ChefDocKeysPatch;
  readonly publishKitchenPhoto: boolean;
}): {
  readonly errors: PartnerStep1FieldErrors;
  readonly hasChanges: boolean;
  readonly payload: Record<string, unknown>;
} {
  const { personal, baseline, uploadedKeys, publishKitchenPhoto } = params;
  const errors: Partial<Record<keyof PartnerPersonalDetailsValue, string>> = {};
  const payload: Record<string, unknown> = { publishKitchenPhoto };
  let hasChanges = Boolean(
    uploadedKeys.kycDocKey || uploadedKeys.fssaiDocKey || uploadedKeys.kitchenPhotoKey
  );

  if (uploadedKeys.kycDocKey) payload.kycDocKey = uploadedKeys.kycDocKey;
  if (uploadedKeys.fssaiDocKey) payload.fssaiDocKey = uploadedKeys.fssaiDocKey;
  if (uploadedKeys.kitchenPhotoKey) payload.kitchenPhotoKey = uploadedKeys.kitchenPhotoKey;

  if (personal.legalFullName.trim() !== baseline.legalFullName.trim()) {
    const res = chefLegalNameSchema.safeParse(personal.legalFullName);
    if (!res.success) errors.legalFullName = res.error.issues[0]?.message ?? "Enter legal name.";
    else {
      payload.legalFullName = res.data;
      hasChanges = true;
    }
  }
  if (personal.gender !== baseline.gender) {
    const res = chefGenderSchema.safeParse(personal.gender);
    if (!res.success) errors.gender = "Select a gender option.";
    else {
      payload.gender = res.data;
      hasChanges = true;
    }
  }
  if (personal.dateOfBirth !== baseline.dateOfBirth) {
    const res = chefDobSchema.safeParse(personal.dateOfBirth);
    if (!res.success) errors.dateOfBirth = res.error.issues[0]?.message ?? "Enter valid 18+ DOB.";
    else {
      payload.dateOfBirth = res.data;
      hasChanges = true;
    }
  }
  if (
    normalizeIndianPhone(personal.privatePhone) !== normalizeIndianPhone(baseline.privatePhone) &&
    (personal.privatePhone.trim() !== "" || baseline.privatePhone !== "")
  ) {
    const res = chefPrivatePhoneSchema.safeParse(personal.privatePhone);
    if (!res.success) errors.privatePhone = res.error.issues[0]?.message ?? "Enter valid mobile.";
    else {
      payload.privatePhone = res.data;
      hasChanges = true;
    }
  }

  return { errors, hasChanges, payload };
}
