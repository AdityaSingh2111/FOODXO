// src/server/domains/kitchens/kitchens.service.ts
// Kitchen discovery queries, chef operational status toggle, and re-exported chef media upload workflows.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { slugSchema, uuidSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import { revalidatePublicKitchens } from "@/server/cache/catalog-cache";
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

import type { Tables } from "@/server/data/database.types";
import type { PublicKitchenRow } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export { uploadChefDishPhotoBytes, uploadChefKitchenCoverBytes } from "./kitchen-media.service";
export type { ChefCoverUploadOutcome, ChefDishPhotoUploadOutcome } from "./kitchen-media.service";

/** Lists approved, order-accepting kitchens operating inside `localityId`. */
export async function listActiveKitchensByLocality(
  localityId: string,
  client?: TypedSupabaseClient
): Promise<PublicKitchenRow[]> {
  const db = client ?? (await createServerSupabaseClient());
  return listActiveKitchensByLocalityRepo(db, uuidSchema.parse(localityId));
}

/** Fetches an approved kitchen by public URL slug or throws `NOT_FOUND`. */
export async function getActiveKitchenBySlug(
  slug: string,
  client?: TypedSupabaseClient
): Promise<PublicKitchenRow> {
  const db = client ?? (await createServerSupabaseClient());
  const kitchen = await getKitchenBySlug(db, slugSchema.parse(slug));
  if (!kitchen || kitchen.status !== "approved") {
    throw new AppError("NOT_FOUND", "Kitchen not found.");
  }
  return kitchen;
}

/** Resolves the authenticated chef's own kitchen after live `'chef'` role verification. */
export async function getChefOwnKitchen(client?: TypedSupabaseClient): Promise<PublicKitchenRow> {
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
  const updated = await updateKitchenOperationalStatus(db, kitchen.id, accepting);
  revalidatePublicKitchens(updated.slug);
  return updated;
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

/** Lists approved public kitchens across active localities (or narrowed to a specific locality UUID). */
export async function listPublicKitchens(
  localityId?: string | undefined,
  client?: TypedSupabaseClient
): Promise<PublicKitchenRow[]> {
  const db = client ?? (await createServerSupabaseClient());
  return listApprovedKitchensRepo(db, localityId ? uuidSchema.parse(localityId) : undefined);
}

/** Fetches an approved kitchen by UUID or throws `NOT_FOUND`. */
export async function getApprovedKitchenById(
  kitchenId: string,
  client?: TypedSupabaseClient
): Promise<PublicKitchenRow> {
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
