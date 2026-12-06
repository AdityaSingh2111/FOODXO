// src/server/data/repositories/location.repo.ts
// Typed repository for PostGIS nearby kitchen discovery and deduplicated waitlist RPCs.
import "server-only";

import { z } from "zod";

import { mapPostgresError } from "@/server/data/pg-error";

import type { TypedSupabaseClient } from "@/server/data/supabase/types";

export interface NearbyActiveKitchenRow {
  readonly id: string;
  readonly slug: string;
  readonly display_name: string;
  readonly description: string;
  readonly locality_id: string;
  readonly locality_name: string;
  readonly is_accepting_orders: boolean;
  readonly is_pure_veg: boolean;
  readonly fssai_number: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly delivery_radius_km: number;
  readonly distance_km: number;
}

export interface InsertLocationWaitlistInput {
  readonly userId: string | null;
  readonly contactEmail: string | null;
  readonly latitude: number;
  readonly longitude: number;
  readonly areaLabel: string;
  readonly postalCode: string | null;
}

/**
 * Calls the PostGIS `list_nearby_active_kitchens` RPC returning approved kitchens inside
 * each kitchen's `delivery_radius_km`, ordered nearest-first by `distance_km ASC`.
 */
export async function listNearbyActiveKitchens(
  client: TypedSupabaseClient,
  lat: number,
  lng: number,
  limit = 30
): Promise<NearbyActiveKitchenRow[]> {
  const { data, error } = await client.rpc("list_nearby_active_kitchens", {
    p_lat: lat,
    p_lng: lng,
    p_limit: limit,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to query nearby kitchens.");
  }

  return (data ?? []).map((row) => ({
    id: row.id,
    slug: row.slug,
    display_name: row.display_name,
    description: row.description,
    locality_id: row.locality_id,
    locality_name: row.locality_name,
    is_accepting_orders: row.is_accepting_orders,
    is_pure_veg: Boolean(row.is_pure_veg),
    fssai_number: row.fssai_number || null,
    latitude: typeof row.latitude === "number" ? row.latitude : null,
    longitude: typeof row.longitude === "number" ? row.longitude : null,
    delivery_radius_km: Number(row.delivery_radius_km),
    distance_km: Number(row.distance_km),
  }));
}

const waitlistRpcSchema = z.object({
  id: z.string().uuid(),
  area_label: z.string(),
});

/**
 * Inserts a waitlist entry via atomic `submit_location_demand_waitlist` RPC enforcing
 * one request per account/email per normalized area while preserving strict SELECT RLS.
 */
export async function insertLocationDemandWaitlist(
  client: TypedSupabaseClient,
  input: InsertLocationWaitlistInput
): Promise<{ readonly id: string; readonly areaLabel: string }> {
  const { data, error } = await client.rpc("submit_location_demand_waitlist", {
    p_latitude: input.latitude,
    p_longitude: input.longitude,
    p_area_label: input.areaLabel,
    ...(input.postalCode ? { p_postal_code: input.postalCode } : {}),
    ...(input.contactEmail ? { p_contact_email: input.contactEmail } : {}),
  });

  if (error) {
    throw mapPostgresError(error, "Unable to save your area demand request.");
  }

  const parsed = waitlistRpcSchema.parse(data);
  return { id: parsed.id, areaLabel: parsed.area_label };
}

/**
 * Returns whether the signed-in caller already submitted a waitlist request for the target area.
 */
export async function hasLocationDemandWaitlistRequest(
  client: TypedSupabaseClient,
  areaLabel: string,
  postalCode?: string | null | undefined
): Promise<boolean> {
  const cleanPin = postalCode?.trim();
  const { data, error } = await client.rpc("has_location_demand_waitlist_request", {
    p_area_label: areaLabel,
    ...(cleanPin ? { p_postal_code: cleanPin } : {}),
  });

  if (error) {
    throw mapPostgresError(error, "Unable to verify area waitlist request status.");
  }

  return Boolean(data);
}

/**
 * Counts recorded waitlist pings for a postal code or area label (requires service-role client).
 */
export async function countDemandWaitlistForArea(
  client: TypedSupabaseClient,
  input: { readonly areaLabel: string; readonly postalCode?: string | null | undefined }
): Promise<number> {
  const cleanPin = input.postalCode?.trim();
  let query = client.from("location_demand_waitlist").select("id", { count: "exact", head: true });
  if (cleanPin) {
    query = query.eq("postal_code", cleanPin);
  } else {
    query = query.ilike("area_label", input.areaLabel.trim());
  }
  const { count, error } = await query;
  if (error) {
    throw mapPostgresError(error, "Unable to count area demand requests.");
  }
  return count ?? 0;
}
