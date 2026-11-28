// src/server/domains/localities/localities.service.ts
// Public and server-side reads for active service localities.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import { slugSchema } from "@/lib/validation";
import {
  listActiveLocalities as listActiveLocalitiesRepo,
  getLocalityBySlug,
} from "@/server/data/repositories";
import { createPublicSupabaseClient } from "@/server/data/supabase/public";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Lists currently active service localities ordered alphabetically.
 */
export async function listActiveLocalities(
  client?: TypedSupabaseClient
): Promise<Tables<"localities">[]> {
  const db = client ?? (await createServerSupabaseClient());
  return listActiveLocalitiesRepo(db);
}

/**
 * Fetches an active locality by URL slug or throws `NOT_FOUND`.
 */
export async function getActiveLocalityBySlug(
  slug: string,
  client?: TypedSupabaseClient
): Promise<Tables<"localities">> {
  const db = client ?? (await createServerSupabaseClient());
  const validatedSlug = slugSchema.parse(slug);
  const locality = await getLocalityBySlug(db, validatedSlug);

  if (!locality || !locality.is_active) {
    throw new AppError("NOT_FOUND", "Locality not found or not currently active.");
  }

  return locality;
}

/**
 * Lists active localities using the cookie-free anonymous client, falling back to `[]`
 * cleanly during unconfigured static/build execution.
 */
export async function listPublicSitemapLocalities(): Promise<Tables<"localities">[]> {
  try {
    const db = createPublicSupabaseClient();
    if (!db) {
      return [];
    }
    return await listActiveLocalitiesRepo(db);
  } catch {
    return [];
  }
}
