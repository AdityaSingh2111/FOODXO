// src/lib/domain/chef-verification.types.ts
// Pure client-safe TypeScript contracts shared across chef verification UI, admin queue, and server mappers.

export interface ChefPrivateProfileView {
  readonly userId: string;
  readonly kitchenId: string | null;
  readonly legalFullName: string;
  readonly gender: string;
  readonly dateOfBirth: string;
  readonly privatePhone: string;
  readonly kycDocKey: string | null;
  readonly fssaiDocKey: string | null;
  readonly kitchenPhotoKey: string | null;
  readonly kycVerifiedAt: string | null;
  readonly fssaiVerifiedAt: string | null;
  readonly verifiedBy: string | null;
  readonly updatedAt: string;
}

export interface ChefVerificationRequestView {
  readonly id: string;
  readonly kitchenId: string;
  readonly userId: string;
  readonly status: string;
  readonly proposedLegalFullName: string | null;
  readonly proposedGender: string | null;
  readonly proposedDateOfBirth: string | null;
  readonly proposedPrivatePhone: string | null;
  readonly proposedKycDocKey: string | null;
  readonly proposedFssaiDocKey: string | null;
  readonly proposedKitchenPhotoKey: string | null;
  readonly publishKitchenPhoto: boolean;
  readonly adminNotes: string | null;
  readonly reviewedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ChefVerificationStateResponse {
  readonly kitchen: {
    readonly id: string;
    readonly displayName: string;
    readonly slug: string;
    readonly status: string;
    readonly isVerifiedChef: boolean;
    readonly coverImageUrl: string | null;
  };
  readonly privateProfile: ChefPrivateProfileView | null;
  readonly pendingRequest: ChefVerificationRequestView | null;
  readonly latestRejectedRequest: ChefVerificationRequestView | null;
}

export interface AdminVerificationRequestItem {
  readonly id: string;
  readonly kitchenId: string;
  readonly kitchenDisplayName: string;
  readonly kitchenSlug: string;
  readonly kitchenVerified: boolean;
  readonly currentCoverImageUrl: string | null;
  readonly userId: string;
  readonly applicantEmail: string | null;
  readonly status: string;
  readonly publishKitchenPhoto: boolean;
  readonly updatedAt: string;
  readonly currentProfile: ChefPrivateProfileView | null;
  readonly proposed: {
    readonly legalFullName: string | null;
    readonly gender: string | null;
    readonly dateOfBirth: string | null;
    readonly privatePhone: string | null;
    readonly kycDocKey: string | null;
    readonly fssaiDocKey: string | null;
    readonly kitchenPhotoKey: string | null;
  };
  readonly previews: {
    readonly kycDocUrl: string | null;
    readonly fssaiDocUrl: string | null;
    readonly kitchenPhotoUrl: string | null;
  };
}
