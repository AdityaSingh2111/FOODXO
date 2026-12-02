// src/server/domains/kitchens/kitchens.service.ts
// Kitchen discovery queries, chef operational status toggle, and Admin-gated cover photo submissions.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { slugSchema, uuidSchema } from "@/lib/validation";
import {
  stripImageMetadata,
  verifyKycMagicBytes,
} from "@/server/adapters/storage/kyc-upload-security";
import { isR2StorageConfigured } from "@/server/adapters/storage/r2-read.adapter";
import {
  DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
  DISH_PHOTO_ALLOWED_MIME_TYPES,
  MAX_DISH_PHOTO_BYTES,
  buildChefDocumentObjectKey,
  createR2PresignedPutUrl,
} from "@/server/adapters/storage/r2.adapter";
import { authorize } from "@/server/auth/authorize";
import {
  getApprovedKitchenById as getApprovedKitchenByIdRepo,
  listActiveKitchensByLocality as listActiveKitchensByLocalityRepo,
  listApprovedKitchens as listApprovedKitchensRepo,
  getKitchenByOwnerId,
  getKitchenBySlug,
  updateKitchenOperationalStatus,
} from "@/server/data/repositories";
import { createPublicSupabaseClient } from "@/server/data/supabase/public";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { submitChefVerificationUpdate } from "@/server/domains/kitchens/chef-verification.service";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/** Lists approved, order-accepting kitchens operating inside `localityId`. */
export async function listActiveKitchensByLocality(
  localityId: string,
  client?: TypedSupabaseClient
): Promise<Tables<"kitchens">[]> {
  const db = client ?? (await createServerSupabaseClient());
  return listActiveKitchensByLocalityRepo(db, uuidSchema.parse(localityId));
}

/** Fetches an approved kitchen by public URL slug or throws `NOT_FOUND`. */
export async function getActiveKitchenBySlug(
  slug: string,
  client?: TypedSupabaseClient
): Promise<Tables<"kitchens">> {
  const db = client ?? (await createServerSupabaseClient());
  const kitchen = await getKitchenBySlug(db, slugSchema.parse(slug));
  if (!kitchen || kitchen.status !== "approved") {
    throw new AppError("NOT_FOUND", "Kitchen not found.");
  }
  return kitchen;
}

/** Resolves the authenticated chef's own kitchen after live `'chef'` role verification. */
export async function getChefOwnKitchen(client?: TypedSupabaseClient): Promise<Tables<"kitchens">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });
  const kitchen = await getKitchenByOwnerId(db, actor.userId);
  if (!kitchen) {
    throw new AppError("NOT_FOUND", "No kitchen profile is registered for this chef account.");
  }
  return kitchen;
}

/** Enables or pauses incoming orders for the authenticated chef's approved kitchen. */
export async function toggleChefAcceptingOrders(
  isAcceptingOrders: boolean,
  client?: TypedSupabaseClient
): Promise<Tables<"kitchens">> {
  const db = client ?? (await createServerSupabaseClient());
  const accepting = z.boolean().parse(isAcceptingOrders);
  const kitchen = await getChefOwnKitchen(db);
  if (kitchen.status !== "approved") {
    throw new AppError("FORBIDDEN", "Only approved kitchens can toggle order acceptance.");
  }
  return updateKitchenOperationalStatus(db, kitchen.id, accepting);
}

/**
 * Direct cover photo mutation is disabled for chefs: all public cover updates require `aal2` Admin approval.
 */
export async function updateChefKitchenCoverImage(
  _coverImageUrl: string | null,
  client?: TypedSupabaseClient
): Promise<Tables<"kitchens">> {
  const db = client ?? (await createServerSupabaseClient());
  await getChefOwnKitchen(db);
  throw new AppError(
    "FORBIDDEN",
    "Kitchen workspace photos require Admin verification before publishing or removal."
  );
}

export type ChefCoverUploadOutcome =
  | {
      readonly ok: true;
      readonly pendingApproval: true;
      readonly objectKey: string;
      readonly kitchen: Tables<"kitchens">;
    }
  | { readonly ok: false; readonly reasonCode: string; readonly error: string };

/**
 * Validates, strips EXIF/GPS metadata, stores the kitchen photo in private `kyc/<userId>/kitchen_photo/`,
 * and stages a pending `chef_verification_requests` row for mandatory Admin approval.
 */
export async function uploadChefKitchenCoverBytes(
  bytes: Uint8Array,
  client?: TypedSupabaseClient
): Promise<ChefCoverUploadOutcome> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });
  const kitchen = await getChefOwnKitchen(db);
  if (kitchen.status !== "approved") {
    throw new AppError("FORBIDDEN", "Only approved kitchens can submit workspace photos.");
  }

  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_DISH_PHOTO_BYTES) {
    throw new AppError("VALIDATION_ERROR", "Upload a JPG, PNG, or WebP kitchen photo under 5 MB.");
  }
  const verifiedMime = verifyKycMagicBytes(bytes);
  if (
    verifiedMime !== "image/jpeg" &&
    verifiedMime !== "image/png" &&
    verifiedMime !== "image/webp"
  ) {
    throw new AppError("VALIDATION_ERROR", "Upload a JPG, PNG, or WebP kitchen photo under 5 MB.");
  }

  if (!isR2StorageConfigured()) {
    return {
      ok: false,
      reasonCode: "NOT_CONFIGURED",
      error: "Online photo submission is temporarily unavailable. Please try again shortly.",
    };
  }

  const sanitizedBytes = stripImageMetadata(bytes, verifiedMime);
  const objectKey = buildChefDocumentObjectKey(actor.userId, "kitchen_photo", verifiedMime);
  let uploadUrl: string;
  try {
    uploadUrl = createR2PresignedPutUrl({
      objectKey,
      contentType: verifiedMime,
      fileSizeBytes: sanitizedBytes.byteLength,
      allowedMimeTypes: DISH_PHOTO_ALLOWED_MIME_TYPES,
      maxSizeBytes: MAX_DISH_PHOTO_BYTES,
      expiresInSeconds: DEFAULT_R2_PRESIGN_EXPIRES_SECONDS,
    }).uploadUrl;
  } catch {
    return {
      ok: false,
      reasonCode: "NOT_CONFIGURED",
      error: "Online photo submission is temporarily unavailable. Please try again shortly.",
    };
  }

  try {
    const bodyCopy = new Uint8Array(sanitizedBytes);
    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      headers: { "Content-Type": verifiedMime, "Content-Length": String(bodyCopy.byteLength) },
      body: bodyCopy,
    });
    if (!putRes.ok) {
      return {
        ok: false,
        reasonCode: "STORAGE_UNREACHABLE",
        error: "Online photo submission is temporarily unavailable. Please try again shortly.",
      };
    }
  } catch {
    return {
      ok: false,
      reasonCode: "STORAGE_UNREACHABLE",
      error: "Online photo submission is temporarily unavailable. Please try again shortly.",
    };
  }

  await submitChefVerificationUpdate({ kitchenPhotoKey: objectKey, publishKitchenPhoto: true }, db);
  return { ok: true, pendingApproval: true, objectKey, kitchen };
}

/** Lists approved public kitchens across active localities (or narrowed to a specific locality UUID). */
export async function listPublicKitchens(
  localityId?: string | undefined,
  client?: TypedSupabaseClient
): Promise<Tables<"kitchens">[]> {
  const db = client ?? (await createServerSupabaseClient());
  return listApprovedKitchensRepo(db, localityId ? uuidSchema.parse(localityId) : undefined);
}

/** Fetches an approved kitchen by UUID or throws `NOT_FOUND`. */
export async function getApprovedKitchenById(
  kitchenId: string,
  client?: TypedSupabaseClient
): Promise<Tables<"kitchens">> {
  const db = client ?? (await createServerSupabaseClient());
  const kitchen = await getApprovedKitchenByIdRepo(db, uuidSchema.parse(kitchenId));
  if (!kitchen) throw new AppError("NOT_FOUND", "Kitchen not found.");
  return kitchen;
}

/** Lists approved kitchen slugs & timestamps via the cookie-free anonymous client for `/sitemap.xml`. */
export async function listPublicSitemapKitchenSlugs(): Promise<
  readonly { readonly slug: string; readonly updatedAt: string }[]
> {
  try {
    const db = createPublicSupabaseClient();
    if (!db) return [];
    const kitchens = await listApprovedKitchensRepo(db);
    return kitchens.map((kitchen) => ({ slug: kitchen.slug, updatedAt: kitchen.updated_at }));
  } catch {
    return [];
  }
}
