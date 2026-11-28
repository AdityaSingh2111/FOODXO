// src/server/domains/kitchens/kitchens.service.ts
// Kitchen discovery queries and chef-authorised operational acceptance toggle.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { slugSchema, uuidSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  listActiveKitchensByLocality as listActiveKitchensByLocalityRepo,
  getKitchenByOwnerId,
  getKitchenBySlug,
  updateKitchenOperationalStatus,
} from "@/server/data/repositories";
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
