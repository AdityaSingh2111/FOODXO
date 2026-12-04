// src/server/domains/localities/localities.service.ts
// Public reads and aal2-admin management for database-driven service localities.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import {
  createLocalitySchema,
  slugSchema,
  toggleLocalityActiveSchema,
  updateLocalitySchema,
} from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import { getCachedActiveLocalities, revalidateLocalitiesCache } from "@/server/cache/catalog-cache";
import {
  createLocality as createLocalityRepo,
  getLocalityById,
  getLocalityBySlug,
  listActiveLocalities as listActiveLocalitiesRepo,
  listAllLocalities as listAllLocalitiesRepo,
  setLocalityActive as setLocalityActiveRepo,
  updateLocality as updateLocalityRepo,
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
 * Lists active service localities from Next.js `unstable_cache` (cookie-free public RLS).
 */
export async function listCachedActiveLocalities(): Promise<readonly Tables<"localities">[]> {
  return getCachedActiveLocalities();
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

/**
 * Lists all service localities (active and inactive) for `aal2`-verified admin management.
 */
export async function listAdminLocalities(
  client?: TypedSupabaseClient
): Promise<Tables<"localities">[]> {
  const db = client ?? (await createServerSupabaseClient());
  await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  return listAllLocalitiesRepo(db);
}

/**
 * Validates and creates a new service locality as an `aal2`-verified admin.
 */
export async function createAdminLocality(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<Tables<"localities">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const parsed = createLocalitySchema.parse(input);

  const created = await createLocalityRepo(db, {
    slug: parsed.slug,
    name: parsed.name,
    city: parsed.city,
    stateName: parsed.stateName,
    pincodes: parsed.pincodes,
    isActive: parsed.isActive,
    actorId: actor.userId,
  });
  revalidateLocalitiesCache();
  return created;
}

/**
 * Validates and updates an existing service locality as an `aal2`-verified admin.
 */
export async function updateAdminLocality(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<Tables<"localities">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const parsed = updateLocalitySchema.parse(input);

  const existing = await getLocalityById(db, parsed.id);
  if (!existing) {
    throw new AppError("NOT_FOUND", "Locality not found.");
  }

  const updated = await updateLocalityRepo(db, {
    id: parsed.id,
    slug: parsed.slug,
    name: parsed.name,
    city: parsed.city,
    stateName: parsed.stateName,
    pincodes: parsed.pincodes,
    isActive: parsed.isActive,
    actorId: actor.userId,
    before: existing,
  });
  revalidateLocalitiesCache();
  return updated;
}

/**
 * Activates or deactivates an existing service locality as an `aal2`-verified admin.
 */
export async function toggleAdminLocalityActive(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<Tables<"localities">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ requiredRole: "admin", requireAdminAal2: true, client: db });
  const parsed = toggleLocalityActiveSchema.parse(input);

  const existing = await getLocalityById(db, parsed.id);
  if (!existing) {
    throw new AppError("NOT_FOUND", "Locality not found.");
  }

  const updated = await setLocalityActiveRepo(db, {
    id: parsed.id,
    isActive: parsed.isActive,
    actorId: actor.userId,
    before: existing,
  });
  revalidateLocalitiesCache();
  return updated;
}
