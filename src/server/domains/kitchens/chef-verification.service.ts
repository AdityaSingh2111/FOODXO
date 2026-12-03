// src/server/domains/kitchens/chef-verification.service.ts
// Domain workflows for chef private PII vault reads, staged verification updates, and AAL2 admin review.
import "server-only";

import { routes } from "@/config/routes";
import { AppError } from "@/lib/errors/app-error";
import {
  adminVerificationDecisionSchema,
  chefVerificationRequestInputSchema,
} from "@/lib/validation";
import { promotePrivateKycPhotoToPublicCover } from "@/server/adapters/storage/kitchen-cover-storage";
import {
  isR2StorageConfigured,
  tryCreateR2PresignedGetUrl,
} from "@/server/adapters/storage/r2-read.adapter";
import { authorize } from "@/server/auth/authorize";
import { revalidatePublicKitchens } from "@/server/cache/catalog-cache";
import {
  getChefPrivateProfileByUserId,
  getChefVerificationRequestById,
  getKitchenByOwnerId,
  getKitchenSlugById,
  listChefVerificationRequestsByKitchen,
  listPendingAdminVerificationRequests,
  reviewChefVerificationRequestRpc,
  upsertPendingChefVerificationRequest,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import {
  notifyVerificationRequestReviewed,
  notifyVerificationRequestSubmitted,
} from "@/server/domains/kitchens/partner-notifications";
import { recordKycDocumentAccessAudit } from "@/server/domains/operations/kyc-audit";

import { assertOwnedKycKeys, safeRevalidate } from "./chef-verification.helpers";
import {
  mapAdminVerificationQueueItem,
  mapPrivateProfileRow,
  mapVerificationRequestRow,
} from "./chef-verification.mappers";

import type {
  AdminVerificationRequestItem,
  ChefVerificationRequestView,
  ChefVerificationStateResponse,
} from "./chef-verification.mappers";
import type { ReviewVerificationRpcResult } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export type {
  AdminVerificationRequestItem,
  ChefPrivateProfileView,
  ChefVerificationRequestView,
  ChefVerificationStateResponse,
} from "./chef-verification.mappers";

/** Loads the authenticated chef's private PII profile, kitchen verification status, and active/rejected requests. */
export async function getChefPrivateProfileAndPendingRequest(
  client?: TypedSupabaseClient
): Promise<ChefVerificationStateResponse> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });
  const kitchen = await getKitchenByOwnerId(db, actor.userId);
  if (!kitchen) {
    throw new AppError("NOT_FOUND", "No kitchen profile is registered for this chef account.");
  }

  const [privateProfileRow, recentRequests] = await Promise.all([
    getChefPrivateProfileByUserId(db, actor.userId),
    listChefVerificationRequestsByKitchen(db, kitchen.id, 10),
  ]);
  const pending = recentRequests.find((r) => r.status === "pending") ?? null;
  const rejected = recentRequests.find((r) => r.status === "rejected") ?? null;

  return {
    kitchen: {
      id: kitchen.id,
      displayName: kitchen.display_name,
      slug: kitchen.slug,
      status: kitchen.status,
      isVerifiedChef: Boolean(kitchen.is_verified_chef),
      coverImageUrl: kitchen.cover_image_url,
    },
    privateProfile: privateProfileRow ? mapPrivateProfileRow(privateProfileRow) : null,
    pendingRequest: pending ? mapVerificationRequestRow(pending) : null,
    latestRejectedRequest: rejected ? mapVerificationRequestRow(rejected) : null,
  };
}

/** Validates and stages a chef personal-details, KYC, or workspace-photo update for Admin approval. */
export async function submitChefVerificationUpdate(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<ChefVerificationRequestView> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });
  const parsed = chefVerificationRequestInputSchema.parse(input);
  const kitchen = await getKitchenByOwnerId(db, actor.userId);
  if (!kitchen) {
    throw new AppError("NOT_FOUND", "No kitchen profile is registered for this chef account.");
  }
  if (kitchen.status === "archived") {
    throw new AppError("FORBIDDEN", "Archived kitchens cannot submit verification updates.");
  }

  assertOwnedKycKeys(actor.userId, [parsed.kycDocKey, parsed.fssaiDocKey, parsed.kitchenPhotoKey]);
  const saved = await upsertPendingChefVerificationRequest(db, {
    kitchenId: kitchen.id,
    userId: actor.userId,
    legalFullName: parsed.legalFullName,
    gender: parsed.gender,
    dateOfBirth: parsed.dateOfBirth,
    privatePhone: parsed.privatePhone,
    kycDocKey: parsed.kycDocKey,
    fssaiDocKey: parsed.fssaiDocKey,
    kitchenPhotoKey: parsed.kitchenPhotoKey,
    publishKitchenPhoto: parsed.publishKitchenPhoto,
  });
  await notifyVerificationRequestSubmitted({
    requestId: saved.id,
    userId: actor.userId,
    kitchenDisplayName: kitchen.display_name,
  });
  await notifyVerificationRequestSubmitted({
    requestId: saved.id,
    userId: actor.userId,
    kitchenDisplayName: kitchen.display_name,
  });
  return mapVerificationRequestRow(saved);
}

/** Lists pending chef verification requests with signed private R2 preview URLs for `aal2` admins. */
export async function listAdminVerificationRequests(
  client?: TypedSupabaseClient,
  auditClient?: TypedSupabaseClient
): Promise<{
  readonly storageConfigured: boolean;
  readonly requests: readonly AdminVerificationRequestItem[];
}> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });

  const storageConfigured = isR2StorageConfigured();
  const rows = await listPendingAdminVerificationRequests(db);
  const signUrl = (key: string | null) =>
    storageConfigured && key ? tryCreateR2PresignedGetUrl(key, 180) : null;

  const requests = rows.map((row) => mapAdminVerificationQueueItem(row, signUrl));

  await recordKycDocumentAccessAudit({
    actorId: actor?.userId ?? null,
    entityType: "chef_verification_requests",
    targets: requests.map((item) => {
      const slots: string[] = [];
      if (item.previews.kycDocUrl) slots.push("identity_proof");
      if (item.previews.fssaiDocUrl) slots.push("fssai_certificate");
      if (item.previews.kitchenPhotoUrl) slots.push("kitchen_photo");
      return { entityId: item.id, slots };
    }),
    auditClient,
  });

  return {
    storageConfigured,
    requests,
  };
}

/** Approves (promoting sanitized cover photo when opted in) or rejects a verification request under `aal2`. */
export async function reviewChefVerificationRequest(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<ReviewVerificationRpcResult> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const parsed = adminVerificationDecisionSchema.parse(input);

  const reqRow = await getChefVerificationRequestById(db, parsed.requestId);
  if (!reqRow) throw new AppError("NOT_FOUND", "Verification request not found.");
  if (reqRow.status !== "pending") {
    throw new AppError(
      "INVALID_STATE_TRANSITION",
      "Verification request has already been reviewed."
    );
  }

  const kitchenSlug = await getKitchenSlugById(db, reqRow.kitchen_id);
  let coverImageUrl: string | undefined;
  if (
    parsed.decision === "approved" &&
    parsed.approveKitchenPhoto &&
    reqRow.proposed_kitchen_photo_key &&
    reqRow.publish_kitchen_photo !== false
  ) {
    try {
      const promoted = await promotePrivateKycPhotoToPublicCover({
        sourceKey: reqRow.proposed_kitchen_photo_key,
        kitchenId: reqRow.kitchen_id,
      });
      if (promoted) coverImageUrl = promoted;
    } catch {
      // Non-blocking: storage/network failure must never block verification approval.
    }
  }

  const result = await reviewChefVerificationRequestRpc(db, {
    requestId: parsed.requestId,
    decision: parsed.decision,
    grantVerifiedBadge: parsed.decision === "approved" ? parsed.grantVerifiedBadge : false,
    fssaiVerified: parsed.decision === "approved" ? parsed.fssaiVerified : false,
    ...(coverImageUrl ? { coverImageUrl } : {}),
    ...(parsed.adminNotes ? { adminNotes: parsed.adminNotes } : {}),
  });
  await notifyVerificationRequestReviewed({
    requestId: parsed.requestId,
    userId: reqRow.user_id,
    decision: parsed.decision,
    adminNotes: parsed.adminNotes,
  });
  if (parsed.decision === "approved") {
    revalidatePublicKitchens(kitchenSlug ?? undefined);
  }
  safeRevalidate(
    parsed.decision === "approved"
      ? [
          routes.public.home,
          routes.public.kitchens,
          ...(kitchenSlug ? [routes.public.kitchen(kitchenSlug)] : []),
          routes.chef.dashboard,
          routes.admin.partners,
        ]
      : [routes.chef.dashboard, routes.admin.partners]
  );
  return result;
}
