// src/server/data/repositories/kitchens.repo.ts
// Thin typed repository for kitchens and chef KYC document metadata queries.
import "server-only";

import { mapPostgresError } from "@/server/data/pg-error";

import type { Tables } from "@/server/data/database.types";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

const PUBLIC_KITCHEN_COLUMNS =
  "id, owner_profile_id, locality_id, slug, display_name, description, fssai_number, status, is_accepting_orders, is_pure_veg, is_verified_chef, delivery_radius_km, commission_bps, latitude, longitude, cover_image_url, avg_rating, review_count, reliability_score, created_at, updated_at";

export type PublicKitchenRow = Omit<
  Tables<"kitchens">,
  "location" | "approved_at" | "approved_by" | "suspension_reason"
>;

/**
 * Lists approved kitchens currently accepting orders inside `localityId`.
 */
export async function listActiveKitchensByLocality(
  client: TypedSupabaseClient,
  localityId: string
): Promise<PublicKitchenRow[]> {
  const { data, error } = await client
    .from("kitchens")
    .select(PUBLIC_KITCHEN_COLUMNS)
    .eq("locality_id", localityId)
    .eq("status", "approved")
    .eq("is_accepting_orders", true)
    .order("display_name", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to fetch active kitchens.");
  }

  return data ?? [];
}

/**
 * Fetches a single kitchen by public URL slug, or `null` when absent/unapproved under RLS.
 */
export async function getKitchenBySlug(
  client: TypedSupabaseClient,
  slug: string
): Promise<PublicKitchenRow | null> {
  const { data, error } = await client
    .from("kitchens")
    .select(PUBLIC_KITCHEN_COLUMNS)
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch kitchen.");
  }

  return data;
}

/**
 * Fetches the kitchen owned by `ownerProfileId`, or `null` if none exists.
 */
export async function getKitchenByOwnerId(
  client: TypedSupabaseClient,
  ownerProfileId: string
): Promise<PublicKitchenRow | null> {
  const { data, error } = await client
    .from("kitchens")
    .select(PUBLIC_KITCHEN_COLUMNS)
    .eq("owner_profile_id", ownerProfileId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch chef kitchen.");
  }

  return data;
}

/**
 * Toggles `is_accepting_orders` on an approved kitchen (sensitive status/commission columns remain guarded by DB trigger).
 */
export async function updateKitchenOperationalStatus(
  client: TypedSupabaseClient,
  kitchenId: string,
  isAcceptingOrders: boolean
): Promise<Tables<"kitchens">> {
  const { data, error } = await client
    .from("kitchens")
    .update({ is_accepting_orders: isAcceptingOrders })
    .eq("id", kitchenId)
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to update kitchen order acceptance status.");
  }

  return data;
}

/**
 * Updates `cover_image_url` on a kitchen (allowed for owning active chef and AAL2 admins).
 */
export async function updateKitchenCoverImageUrl(
  client: TypedSupabaseClient,
  kitchenId: string,
  coverImageUrl: string | null
): Promise<Tables<"kitchens">> {
  const { data, error } = await client
    .from("kitchens")
    .update({ cover_image_url: coverImageUrl })
    .eq("id", kitchenId)
    .select("*")
    .single();

  if (error) {
    throw mapPostgresError(error, "Unable to update kitchen workspace photo.");
  }

  return data;
}

/**
 * Lists private KYC compliance document metadata rows for `kitchenId`.
 */
export async function listChefDocuments(
  client: TypedSupabaseClient,
  kitchenId: string
): Promise<Tables<"chef_documents">[]> {
  const { data, error } = await client
    .from("chef_documents")
    .select("*")
    .eq("kitchen_id", kitchenId)
    .order("created_at", { ascending: false });

  if (error) {
    throw mapPostgresError(error, "Unable to list chef compliance documents.");
  }

  return data ?? [];
}

/**
 * Lists approved kitchens visible under public RLS, optionally filtered by `localityId`.
 */
export async function listApprovedKitchens(
  client: TypedSupabaseClient,
  localityId?: string | undefined
): Promise<PublicKitchenRow[]> {
  let query = client.from("kitchens").select(PUBLIC_KITCHEN_COLUMNS).eq("status", "approved");

  if (localityId) {
    query = query.eq("locality_id", localityId);
  }

  const { data, error } = await query
    .order("is_accepting_orders", { ascending: false })
    .order("display_name", { ascending: true });

  if (error) {
    throw mapPostgresError(error, "Unable to list approved kitchens.");
  }

  return data ?? [];
}

/**
 * Fetches an approved kitchen by primary UUID, or `null` when absent or inaccessible.
 */
export async function getApprovedKitchenById(
  client: TypedSupabaseClient,
  kitchenId: string
): Promise<PublicKitchenRow | null> {
  const { data, error } = await client
    .from("kitchens")
    .select(PUBLIC_KITCHEN_COLUMNS)
    .eq("id", kitchenId)
    .eq("status", "approved")
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to fetch kitchen.");
  }

  return data;
}

/**
 * Fetches `owner_profile_id` for a kitchen UUID using caller/service client, or `null` when absent.
 */
export async function getKitchenOwnerProfileId(
  client: TypedSupabaseClient,
  kitchenId: string
): Promise<{ readonly ownerProfileId: string; readonly displayName: string } | null> {
  const { data, error } = await client
    .from("kitchens")
    .select("owner_profile_id, display_name")
    .eq("id", kitchenId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to resolve kitchen owner.");
  }

  if (!data) return null;
  return { ownerProfileId: data.owner_profile_id, displayName: data.display_name };
}

/**
 * Fetches strictly public kitchen billing metadata (`display_name`, `fssai_number`, `locality_id`)
 * for tax invoice rendering without exposing private chef contact details.
 */
export async function getKitchenPublicInvoiceProfile(
  client: TypedSupabaseClient,
  kitchenId: string
): Promise<{
  readonly id: string;
  readonly displayName: string;
  readonly fssaiNumber: string | null;
  readonly localityId: string;
} | null> {
  const { data, error } = await client
    .from("kitchens")
    .select("id, display_name, fssai_number, locality_id")
    .eq("id", kitchenId)
    .maybeSingle();

  if (error) {
    throw mapPostgresError(error, "Unable to load kitchen billing details.");
  }
  if (!data) return null;
  return {
    id: data.id,
    displayName: data.display_name,
    fssaiNumber: data.fssai_number,
    localityId: data.locality_id,
  };
}
