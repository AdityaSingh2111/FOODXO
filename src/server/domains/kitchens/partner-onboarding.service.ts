// src/server/domains/kitchens/partner-onboarding.service.ts
// Domain workflows for self-serve chef partner onboarding, guidelines sign-off, and R2 availability checks.
import "server-only";

import {
  CHEF_APPLICATION_STATUSES,
  CHEF_GENDERS,
  chefApplicationSchema,
  guidelinesChecklistSchema,
  kycDocKeysSchema,
} from "@/lib/validation";
import { isR2StorageConfigured } from "@/server/adapters/storage/r2-read.adapter";
import { authorize } from "@/server/auth/authorize";
import {
  getChefApplicationByUserId,
  getOwnedKitchenSummaryByUserId,
  upsertAndSubmitChefApplicationRpc,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { assertOwnedKycKeys } from "@/server/domains/kitchens/chef-verification.helpers";
import { notifyChefApplicationSubmitted } from "@/server/domains/kitchens/partner-notifications";

import type {
  ChefApplicationStatus,
  ChefGender,
  GuidelinesChecklist,
  KycDocKeys,
} from "@/lib/validation";
import type {
  ChefApplicationRow,
  UpsertChefApplicationRpcResult,
} from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface ChefApplicationDomainView {
  readonly id: string;
  readonly kitchenName: string;
  readonly localityId: string;
  readonly localityName: string | null;
  readonly addressLine: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly deliveryRadiusKm: number;
  readonly fssaiNumber: string;
  readonly cuisineSummary: string;
  readonly isPureVeg: boolean;
  readonly legalFullName: string | null;
  readonly gender: ChefGender | null;
  readonly dateOfBirth: string | null;
  readonly privatePhone: string | null;
  readonly guidelinesChecklist: GuidelinesChecklist;
  readonly kycDocKeys: KycDocKeys;
  readonly status: ChefApplicationStatus;
  readonly adminNote: string | null;
  readonly createdKitchenId: string | null;
  readonly updatedAt: string;
}

export interface OwnedKitchenSummaryView {
  readonly id: string;
  readonly displayName: string;
  readonly status: string;
}

/** Returns whether private KYC object storage credentials are validly configured on the server. */
export function isPartnerKycStorageConfigured(): boolean {
  return isR2StorageConfigured();
}

const DEFAULT_CHECKLIST: GuidelinesChecklist = {
  kitchenHygiene: false,
  fssaiCompliance: false,
  leakProofPackaging: false,
  slotReadiness: false,
  freshCookedOnly: false,
};

function mapApplicationRow(row: ChefApplicationRow): ChefApplicationDomainView {
  const checklist = guidelinesChecklistSchema.safeParse(row.guidelines_checklist);
  const docs = kycDocKeysSchema.safeParse(row.kyc_doc_keys);
  const status = (CHEF_APPLICATION_STATUSES as readonly string[]).includes(row.status)
    ? (row.status as ChefApplicationStatus)
    : "draft";
  const gender = (CHEF_GENDERS as readonly string[]).includes(row.gender ?? "")
    ? (row.gender as ChefGender)
    : null;

  return {
    id: row.id,
    kitchenName: row.kitchen_name,
    localityId: row.locality_id,
    localityName: row.localities?.name ?? null,
    addressLine: row.address_line,
    latitude: row.latitude,
    longitude: row.longitude,
    deliveryRadiusKm: Number(row.delivery_radius_km),
    fssaiNumber: row.fssai_number,
    cuisineSummary: row.cuisine_summary,
    isPureVeg: Boolean(row.is_pure_veg),
    legalFullName: row.legal_full_name,
    gender,
    dateOfBirth: row.date_of_birth,
    privatePhone: row.private_phone,
    guidelinesChecklist: checklist.success ? checklist.data : DEFAULT_CHECKLIST,
    kycDocKeys: docs.success ? docs.data : {},
    status,
    adminNote: row.admin_note,
    createdKitchenId: row.created_kitchen_id,
    updatedAt: row.updated_at,
  };
}

/** Returns the signed-in user's chef onboarding application status record, or null if untouched. */
export async function getCurrentUserChefApplication(
  client?: TypedSupabaseClient
): Promise<ChefApplicationDomainView | null> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const row = await getChefApplicationByUserId(db, actor.userId);
  return row ? mapApplicationRow(row) : null;
}

/** Returns the signed-in user's active owned kitchen summary when already onboarded, or null. */
export async function getCurrentUserOwnedKitchen(
  client?: TypedSupabaseClient
): Promise<OwnedKitchenSummaryView | null> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const row = await getOwnedKitchenSummaryByUserId(db, actor.userId);
  return row ? { id: row.id, displayName: row.display_name, status: row.status } : null;
}

/** Validates guidelines checklist, personal details & 14-digit FSSAI, then saves draft or submits. */
export async function submitCurrentUserChefApplication(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<UpsertChefApplicationRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const parsed = chefApplicationSchema.parse(input);
  const { fssaiCertKey, govIdKey, kitchenPhotoKey, publishKitchenPhoto } = parsed.kycDocKeys;
  assertOwnedKycKeys(actor.userId, [fssaiCertKey, govIdKey, kitchenPhotoKey]);

  const result = await upsertAndSubmitChefApplicationRpc(db, {
    kitchenName: parsed.kitchenName,
    localityId: parsed.localityId,
    addressLine: parsed.addressLine,
    latitude: parsed.latitude,
    longitude: parsed.longitude,
    deliveryRadiusKm: parsed.deliveryRadiusKm,
    fssaiNumber: parsed.fssaiNumber,
    cuisineSummary: parsed.cuisineSummary,
    isPureVeg: parsed.isPureVeg,
    legalFullName: parsed.legalFullName,
    gender: parsed.gender,
    dateOfBirth: parsed.dateOfBirth,
    privatePhone: parsed.privatePhone,
    guidelinesChecklist: parsed.guidelinesChecklist,
    kycDocKeys: {
      ...(fssaiCertKey ? { fssaiCertKey } : {}),
      ...(govIdKey ? { govIdKey } : {}),
      ...(kitchenPhotoKey ? { kitchenPhotoKey } : {}),
      ...(typeof publishKitchenPhoto === "boolean" ? { publishKitchenPhoto } : {}),
    },
    submit: parsed.submit,
  });

  if (parsed.submit) {
    await notifyChefApplicationSubmitted({
      applicationId: result.application_id,
      applicantUserId: actor.userId,
      kitchenName: parsed.kitchenName,
    });
  }

  return result;
}
