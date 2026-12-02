// src/server/domains/kitchens/partner-onboarding.service.ts
// Domain workflows for self-serve chef partner onboarding, guidelines sign-off, and R2 KYC presigning.
import "server-only";

import { ZodError } from "zod";

import { AppError } from "@/lib/errors/app-error";
import {
  CHEF_APPLICATION_STATUSES,
  CHEF_GENDERS,
  chefApplicationSchema,
  guidelinesChecklistSchema,
  kycDocKeysSchema,
  partnerKycUploadRequestSchema,
} from "@/lib/validation";
import { isR2StorageConfigured } from "@/server/adapters/storage/r2-read.adapter";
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

export type PartnerKycStorageReasonCode = "NOT_CONFIGURED" | "INVALID_CONFIG" | "PRESIGN_FAILED";

export interface PartnerKycUploadUrlResponse {
  readonly configured: boolean;
  readonly storageUnavailable: boolean;
  readonly uploadUrl: string | null;
  readonly objectKey: string | null;
  readonly expiresInSeconds: number;
  readonly reasonCode?: PartnerKycStorageReasonCode | undefined;
}

/** Returns whether private KYC object storage credentials are validly configured on the server. */
export function isPartnerKycStorageConfigured(): boolean {
  return isR2StorageConfigured();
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
  await authorize({ client: db });
  const parsed = chefApplicationSchema.parse(input);
  const { fssaiCertKey, govIdKey, kitchenPhotoKey, publishKitchenPhoto } = parsed.kycDocKeys;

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
}

function unavailableKycResponse(
  reasonCode: PartnerKycStorageReasonCode,
  documentType: string
): PartnerKycUploadUrlResponse {
  if (typeof process !== "undefined" && typeof process.stderr?.write === "function") {
    process.stderr.write(
      `${JSON.stringify({ level: "warn", event: "partner_kyc_upload_unavailable", reasonCode, documentType })}\n`
    );
  }
  return {
    configured: false,
    storageUnavailable: true,
    uploadUrl: null,
    objectKey: null,
    expiresInSeconds: 0,
    reasonCode,
  };
}

/** Issues a 120s presigned private R2 PUT URL for KYC docs, or typed storage-unavailable fallback. */
export async function requestPartnerKycUploadUrl(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<PartnerKycUploadUrlResponse> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const parsed = partnerKycUploadRequestSchema.parse(input);

  if (!isR2StorageConfigured())
    return unavailableKycResponse("NOT_CONFIGURED", parsed.documentType);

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
      storageUnavailable: false,
      uploadUrl: presigned.uploadUrl,
      objectKey: presigned.objectKey,
      expiresInSeconds: presigned.expiresInSeconds,
    };
  } catch (err: unknown) {
    const reasonCode: PartnerKycStorageReasonCode =
      err instanceof AppError && err.message.includes("not configured")
        ? "NOT_CONFIGURED"
        : (err instanceof AppError && err.code === "VALIDATION_ERROR") || err instanceof ZodError
          ? "INVALID_CONFIG"
          : "PRESIGN_FAILED";
    return unavailableKycResponse(reasonCode, parsed.documentType);
  }
}
