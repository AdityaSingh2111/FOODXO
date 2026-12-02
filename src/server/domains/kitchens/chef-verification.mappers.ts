// src/server/domains/kitchens/chef-verification.mappers.ts
// View types and pure mappers for private chef verification profiles and Admin review queues.
import "server-only";

import type {
  AdminVerificationRequestItem,
  ChefPrivateProfileView,
  ChefVerificationRequestView,
} from "@/lib/domain/chef-verification.types";
import type {
  AdminChefVerificationJoinedRow,
  ChefPrivateProfileRow,
  ChefVerificationRequestRow,
} from "@/server/data/repositories";

export type {
  AdminVerificationRequestItem,
  ChefPrivateProfileView,
  ChefVerificationRequestView,
  ChefVerificationStateResponse,
} from "@/lib/domain/chef-verification.types";

/** Maps a `chef_private_profiles` DB row into a typed view object. */
export function mapPrivateProfileRow(row: ChefPrivateProfileRow): ChefPrivateProfileView {
  return {
    userId: row.user_id,
    kitchenId: row.kitchen_id,
    legalFullName: row.legal_full_name,
    gender: row.gender,
    dateOfBirth: row.date_of_birth,
    privatePhone: row.private_phone,
    kycDocKey: row.kyc_doc_key,
    fssaiDocKey: row.fssai_doc_key,
    kitchenPhotoKey: row.kitchen_photo_key,
    kycVerifiedAt: row.kyc_verified_at,
    fssaiVerifiedAt: row.fssai_verified_at,
    verifiedBy: row.verified_by,
    updatedAt: row.updated_at,
  };
}

/** Maps a `chef_verification_requests` DB row into a typed view object. */
export function mapVerificationRequestRow(
  row: ChefVerificationRequestRow
): ChefVerificationRequestView {
  return {
    id: row.id,
    kitchenId: row.kitchen_id,
    userId: row.user_id,
    status: row.status,
    proposedLegalFullName: row.proposed_legal_full_name,
    proposedGender: row.proposed_gender,
    proposedDateOfBirth: row.proposed_date_of_birth,
    proposedPrivatePhone: row.proposed_private_phone,
    proposedKycDocKey: row.proposed_kyc_doc_key,
    proposedFssaiDocKey: row.proposed_fssai_doc_key,
    proposedKitchenPhotoKey: row.proposed_kitchen_photo_key,
    publishKitchenPhoto: row.publish_kitchen_photo,
    adminNotes: row.admin_notes,
    reviewedAt: row.reviewed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/** Maps a joined pending verification request row with optional signed preview URLs. */
export function mapAdminVerificationQueueItem(
  joined: AdminChefVerificationJoinedRow,
  signUrl: (key: string | null) => string | null
): AdminVerificationRequestItem {
  const { request, ...meta } = joined;
  return {
    id: request.id,
    kitchenId: request.kitchen_id,
    kitchenDisplayName: meta.kitchenDisplayName,
    kitchenSlug: meta.kitchenSlug,
    kitchenVerified: meta.kitchenVerified,
    currentCoverImageUrl: meta.currentCoverImageUrl,
    userId: request.user_id,
    applicantEmail: meta.applicantEmail,
    status: request.status,
    publishKitchenPhoto: request.publish_kitchen_photo,
    updatedAt: request.updated_at,
    currentProfile: meta.currentPrivateProfile
      ? mapPrivateProfileRow(meta.currentPrivateProfile)
      : null,
    proposed: {
      legalFullName: request.proposed_legal_full_name,
      gender: request.proposed_gender,
      dateOfBirth: request.proposed_date_of_birth,
      privatePhone: request.proposed_private_phone,
      kycDocKey: request.proposed_kyc_doc_key,
      fssaiDocKey: request.proposed_fssai_doc_key,
      kitchenPhotoKey: request.proposed_kitchen_photo_key,
    },
    previews: {
      kycDocUrl: signUrl(
        request.proposed_kyc_doc_key ?? meta.currentPrivateProfile?.kyc_doc_key ?? null
      ),
      fssaiDocUrl: signUrl(
        request.proposed_fssai_doc_key ?? meta.currentPrivateProfile?.fssai_doc_key ?? null
      ),
      kitchenPhotoUrl: signUrl(
        request.proposed_kitchen_photo_key ?? meta.currentPrivateProfile?.kitchen_photo_key ?? null
      ),
    },
  };
}
