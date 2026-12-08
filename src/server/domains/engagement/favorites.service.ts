// src/server/domains/engagement/favorites.service.ts
// Authenticated customer favorite kitchen lookup and toggle workflows with rate limiting.
import "server-only";

import { cache } from "react";

import { AppError } from "@/lib/errors/app-error";
import { toggleFavoriteKitchenSchema } from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import { getOptionalSessionUser } from "@/server/auth/session";
import {
  getApprovedKitchenById,
  listUserFavoriteKitchenIdsRepo,
  listUserFavoriteKitchensRepo,
  toggleFavoriteKitchenRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";
import { enforceActionRateLimit } from "@/server/security/rate-limit";

import type { FavoriteKitchenSummary } from "@/lib/domain/engagement.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const loadOptionalFavoriteKitchenIds = cache(async (): Promise<string[]> => {
  try {
    const session = await getOptionalSessionUser();
    if (!session) return [];
    const db = await createServerSupabaseClient();
    return await listUserFavoriteKitchenIdsRepo(db, session.userId);
  } catch {
    return [];
  }
});

/** Returns the current visitor's saved kitchen IDs, or `[]` when signed out (React.cache memoized). */
export async function listOptionalUserFavoriteKitchenIds(
  client?: TypedSupabaseClient
): Promise<string[]> {
  if (!client) {
    return loadOptionalFavoriteKitchenIds();
  }
  try {
    const session = await getOptionalSessionUser();
    if (!session) return [];
    return await listUserFavoriteKitchenIdsRepo(client, session.userId);
  } catch {
    return [];
  }
}

/** Returns the authenticated caller's saved approved kitchens ordered most recently saved first. */
export async function listCallerFavoriteKitchens(
  client?: TypedSupabaseClient
): Promise<FavoriteKitchenSummary[]> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  return listUserFavoriteKitchensRepo(db, actor.userId);
}

/** Toggles saved favorite state for an approved kitchen on behalf of the authenticated caller. */
export async function toggleFavoriteKitchen(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<{ readonly kitchenId: string; readonly favorited: boolean }> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  await enforceActionRateLimit(
    { key: `favorites:toggle:user:${actor.userId}`, limit: 30, windowSeconds: 60 },
    "Too many favorite updates. Please pause briefly and try again."
  );

  const parsed = toggleFavoriteKitchenSchema.parse(input);
  const kitchen = await getApprovedKitchenById(db, parsed.kitchenId);
  if (!kitchen) {
    throw new AppError("NOT_FOUND", "Approved kitchen not found.");
  }

  const res = await toggleFavoriteKitchenRepo(db, actor.userId, kitchen.id);
  return { kitchenId: kitchen.id, favorited: res.favorited };
}
