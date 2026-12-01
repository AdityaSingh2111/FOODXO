// src/server/domains/kitchens/partner-onboarding.service.ts
// Domain workflows for self-serve chef partner onboarding, guidelines sign-off, and R2 KYC presigning.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import {
  CHEF_APPLICATION_STATUSES,
  chefApplicationSchema,
  guidelinesChecklistSchema,
  kycDocKeysSchema,
  partnerKycUploadRequestSchema,
} from "@/lib/validation";
import {
  DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
  KYC_DOCUMENT_ALLOWED_MIME_TYPES,
  MAX_KYC_DOCUMENT_BYTES,
  buildChefDocumentObjectKey,
  createR2PresignedPutUrl,
} from "@/server/adapters/storage/r2.adapter";
import { authorize } from "@/server/auth/authorize";
import {
  getChefApplicationByUserId,
  getOwnedKitchenSummaryByUserId,
  upsertAndSubmitChefApplicationRpc,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import type { ChefApplicationStatus, GuidelinesChecklist, KycDocKeys } from "@/lib/validation";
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
  readonly guidelinesChecklist: GuidelinesChecklist;
  readonly kycDocKeys: KycDocKeys;
  readonly status: ChefApplicationStatus;
  readonly adminNote: string | null;
  readonly createdKitchenId: string | null;
  readonly updatedAt: string;
}

export interface PartnerKycUploadUrlResponse {
  readonly configured: boolean;
  readonly uploadUrl: string | null;
  readonly objectKey: string | null;
  readonly expiresInSeconds: number;
}

export interface OwnedKitchenSummaryView {
  readonly id: string;
  readonly displayName: string;
  readonly status: string;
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
  if (!row) return null;
  return {
    id: row.id,
    displayName: row.display_name,
    status: row.status,
  };
}

/** Validates guidelines checklist & 14-digit FSSAI, then saves draft or submits for admin review. */
export async function submitCurrentUserChefApplication(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<UpsertChefApplicationRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ client: db });
  const parsed = chefApplicationSchema.parse(input);

  return upsertAndSubmitChefApplicationRpc(db, {
    kitchenName: parsed.kitchenName,
    localityId: parsed.localityId,
    addressLine: parsed.addressLine,
    latitude: parsed.latitude,
    longitude: parsed.longitude,
    deliveryRadiusKm: parsed.deliveryRadiusKm,
    fssaiNumber: parsed.fssaiNumber,
    cuisineSummary: parsed.cuisineSummary,
    isPureVeg: parsed.isPureVeg,
    guidelinesChecklist: parsed.guidelinesChecklist,
    kycDocKeys: {
      ...(parsed.kycDocKeys.fssaiCertKey ? { fssaiCertKey: parsed.kycDocKeys.fssaiCertKey } : {}),
      ...(parsed.kycDocKeys.govIdKey ? { govIdKey: parsed.kycDocKeys.govIdKey } : {}),
      ...(parsed.kycDocKeys.kitchenPhotoKey
        ? { kitchenPhotoKey: parsed.kycDocKeys.kitchenPhotoKey }
        : {}),
    },
    submit: parsed.submit,
  });
}

/** Issues a 120s presigned private R2 PUT URL for KYC docs, or clean unconfigured notice locally. */
export async function requestPartnerKycUploadUrl(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<PartnerKycUploadUrlResponse> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const parsed = partnerKycUploadRequestSchema.parse(input);

  const objectKey = buildChefDocumentObjectKey(
    actor.userId,
    parsed.documentType,
    parsed.contentType
  );

  try {
    const presigned = createR2PresignedPutUrl({
      objectKey,
      contentType: parsed.contentType,
      fileSizeBytes: parsed.fileSizeBytes,
      allowedMimeTypes: KYC_DOCUMENT_ALLOWED_MIME_TYPES,
      maxSizeBytes: MAX_KYC_DOCUMENT_BYTES,
      expiresInSeconds: DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
    });
    return {
      configured: true,
      uploadUrl: presigned.uploadUrl,
      objectKey: presigned.objectKey,
      expiresInSeconds: presigned.expiresInSeconds,
    };
  } catch (err) {
    if (err instanceof AppError && err.message.includes("not configured")) {
      return {
        configured: false,
        uploadUrl: null,
        objectKey: null,
        expiresInSeconds: 0,
      };
    }
    throw err;
  }
}
