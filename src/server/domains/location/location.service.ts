// src/server/domains/location/location.service.ts
// Coordinates validation, PostGIS nearby kitchen queries, and demand waitlist submissions.
import "server-only";

import { z } from "zod";

import { AppError } from "@/lib/errors/app-error";
import { coordinatesSchema, submitLocationWaitlistSchema } from "@/lib/validation/location.schema";
import { authorize } from "@/server/auth/authorize";
import {
  hasLocationDemandWaitlistRequest,
  insertLocationDemandWaitlist,
  listNearbyActiveKitchens as listNearbyActiveKitchensRepo,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import type { NearbyActiveKitchenRow } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

/**
 * Validates WGS-84 coordinates and lists active approved kitchens within delivery radius.
 */
export async function listNearbyActiveKitchens(
  lat: number,
  lng: number,
  limit = 30,
  client?: TypedSupabaseClient
): Promise<NearbyActiveKitchenRow[]> {
  const parsed = coordinatesSchema.parse({ lat, lng });
  const validatedLimit = z.number().int().min(1).max(100).parse(limit);
  const db = client ?? (await createServerSupabaseClient());

  return listNearbyActiveKitchensRepo(db, parsed.lat, parsed.lng, validatedLimit);
}

/**
 * Validates and persists a demand waitlist request for an unserviceable area.
 * Supports both signed-in users (with optional pre-filled email) and guest email submissions.
 */
export async function submitLocationDemandWaitlist(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<{ readonly id: string; readonly areaLabel: string }> {
  const parsed = submitLocationWaitlistSchema.parse(input);
  const db = client ?? (await createServerSupabaseClient());

  let userId: string | null = null;
  let sessionEmail: string | null = null;

  try {
    const actor = await authorize({ client: db });
    userId = actor.userId;
    const { data: userData } = await db.auth.getUser();
    sessionEmail = userData.user?.email ?? null;
  } catch (error: unknown) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      userId = null;
    } else {
      throw error;
    }
  }

  const normalizedEmail =
    parsed.contactEmail?.trim().toLowerCase() || sessionEmail?.trim().toLowerCase() || null;

  if (!userId && !normalizedEmail) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Please enter a valid email address so we can notify you."
    );
  }

  return insertLocationDemandWaitlist(db, {
    userId,
    contactEmail: normalizedEmail,
    latitude: parsed.latitude,
    longitude: parsed.longitude,
    areaLabel: parsed.areaLabel,
    postalCode: parsed.postalCode?.trim() || null,
  });
}

/**
 * Checks whether the active signed-in caller has already submitted a demand waitlist request for an area.
 */
export async function hasUserRequestedLocationWaitlist(
  input: {
    readonly areaLabel: string;
    readonly postalCode?: string | null | undefined;
  },
  client?: TypedSupabaseClient
): Promise<boolean> {
  const cleanArea = input.areaLabel.trim();
  if (!cleanArea) {
    return false;
  }

  const db = client ?? (await createServerSupabaseClient());
  const { data, error } = await db.auth.getUser();
  if (error || !data.user) {
    return false;
  }

  return hasLocationDemandWaitlistRequest(db, cleanArea, input.postalCode);
}
