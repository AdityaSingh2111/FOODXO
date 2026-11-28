// src/server/data/repositories/localities.repo.ts
// Thin typed repository for querying database-driven service localities.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Lists all currently active service localities sorted alphabetically by display name.
 */
export async function listActiveLocalities(
  client: TypedSupabaseClient
): Promise<Tables<"localities">[]> {
  const { data, error } = await client
    .from("localities")
    .select("*")
    .eq("is_active", true)
    .order("name", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to fetch active localities.");
  }

  return data ?? [];
}

/**
 * Fetches a single locality matching `slug`, or `null` if unavailable under current RLS.
 */
export async function getLocalityBySlug(
  client: TypedSupabaseClient,
  slug: string
): Promise<Tables<"localities"> | null> {
  const { data, error } = await client
    .from("localities")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch locality by slug.");
  }

  return data;
}

/**
 * Fetches a single locality matching `id`, or `null` if unavailable under current RLS.
 */
export async function getLocalityById(
  client: TypedSupabaseClient,
  id: string
): Promise<Tables<"localities"> | null> {
  const { data, error } = await client.from("localities").select("*").eq("id", id).maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch locality.");
  }

  return data;
}
