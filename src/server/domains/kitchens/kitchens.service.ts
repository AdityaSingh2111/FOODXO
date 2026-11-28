// src/server/domains/kitchens/kitchens.service.ts
// Kitchen discovery queries and chef-authorised operational acceptance toggle.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { slugSchema, uuidSchema } from "@/lib/validation";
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

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Lists approved, order-accepting kitchens operating inside `localityId`.
 */
export async function listActiveKitchensByLocality(
  localityId: string,
  client?: TypedSupabaseClient
): Promise<Tables<"kitchens">[]> {
  const db = client ?? (await createServerSupabaseClient());
  const validatedId = uuidSchema.parse(localityId);
  return listActiveKitchensByLocalityRepo(db, validatedId);
}

/**
 * Fetches an approved kitchen by public URL slug or throws `NOT_FOUND`.
 */
export async function getActiveKitchenBySlug(
  slug: string,
  client?: TypedSupabaseClient
): Promise<Tables<"kitchens">> {
  const db = client ?? (await createServerSupabaseClient());
  const validatedSlug = slugSchema.parse(slug);
  const kitchen = await getKitchenBySlug(db, validatedSlug);

  if (!kitchen || kitchen.status !== "approved") {
    throw new AppError("NOT_FOUND", "Kitchen not found.");
  }

  return kitchen;
}

/**
 * Resolves the authenticated chef's own kitchen after live `'chef'` role verification.
 */
export async function getChefOwnKitchen(client?: TypedSupabaseClient): Promise<Tables<"kitchens">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "chef", client: db });

  const kitchen = await getKitchenByOwnerId(db, actor.userId);
  if (!kitchen) {
    throw new AppError("NOT_FOUND", "No kitchen profile is registered for this chef account.");
  }

  return kitchen;
}

/**
 * Enables or pauses incoming orders for the authenticated chef's approved kitchen.
 */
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
 * Lists approved public kitchens across active localities (or narrowed to a specific locality UUID).
 */
export async function listPublicKitchens(
  localityId?: string | undefined,
  client?: TypedSupabaseClient
): Promise<Tables<"kitchens">[]> {
  const db = client ?? (await createServerSupabaseClient());
  const validatedLocalityId = localityId ? uuidSchema.parse(localityId) : undefined;
  return listApprovedKitchensRepo(db, validatedLocalityId);
}

/**
 * Fetches an approved kitchen by UUID or throws `NOT_FOUND`.
 */
export async function getApprovedKitchenById(
  kitchenId: string,
  client?: TypedSupabaseClient
): Promise<Tables<"kitchens">> {
  const db = client ?? (await createServerSupabaseClient());
  const validatedId = uuidSchema.parse(kitchenId);
  const kitchen = await getApprovedKitchenByIdRepo(db, validatedId);

  if (!kitchen) {
    throw new AppError("NOT_FOUND", "Kitchen not found.");
  }

  return kitchen;
}

/**
 * Lists approved kitchen slugs & timestamps via the cookie-free anonymous client for `/sitemap.xml`.
 */
export async function listPublicSitemapKitchenSlugs(): Promise<
  readonly { readonly slug: string; readonly updatedAt: string }[]
> {
  try {
    const db = createPublicSupabaseClient();
    if (!db) {
      return [];
    }
    const kitchens = await listApprovedKitchensRepo(db);
    return kitchens.map((kitchen) => ({
      slug: kitchen.slug,
      updatedAt: kitchen.updated_at,
    }));
  } catch {
    return [];
  }
}
