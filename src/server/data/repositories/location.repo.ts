// src/server/data/repositories/location.repo.ts
// Typed repository for PostGIS nearby kitchen discovery and unserviceable-area waitlist inserts.
import "server-only";

import crypto from "node:crypto";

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

/**
 * Inserts an unserviceable-area demand alert entry under RLS without reading back rows.
 */
export async function insertLocationDemandWaitlist(
  client: TypedSupabaseClient,
  input: InsertLocationWaitlistInput
): Promise<{ readonly id: string; readonly areaLabel: string }> {
  const id = crypto.randomUUID();
  const { error } = await client.from("location_demand_waitlist").insert({
    id,
    user_id: input.userId,
    contact_email: input.contactEmail,
    latitude: input.latitude,
    longitude: input.longitude,
    area_label: input.areaLabel,
    postal_code: input.postalCode,
  });

  if (error) {
    throw mapPostgresError(error, "Unable to save your area demand request.");
  }

  return { id, areaLabel: input.areaLabel };
}
