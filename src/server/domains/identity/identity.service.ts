// src/server/domains/identity/identity.service.ts
// Authorised profile and customer delivery address management with +91 phone normalisation.
import "server-only";

import { AppError } from "@/lib/errors/app-error";
import {
  addressInputSchema,
  normalizeIndianPhone,
  updateProfileSchema,
  uuidSchema,
} from "@/lib/validation";
import { authorize } from "@/server/auth/authorize";
import {
  createAddress,
  deleteAddress,
  getProfileById,
  listAddresses,
  updateAddress,
  updateOwnProfile,
} from "@/server/data/repositories";
import { createServerSupabaseClient } from "@/server/data/supabase/server";

import type { Tables } from "@/server/data/database.types";
import type { AddressRow } from "@/server/data/repositories";
import type { TypedSupabaseClient } from "@/server/data/supabase/types";

function withNormalizedPhone(raw: unknown, key: string): unknown {
  if (typeof raw !== "object" || raw === null || !(key in raw)) {
    return raw;
  }
  const record = raw as Record<string, unknown>; // Safe: runtime guard verified non-null object containing key.
  const value = record[key];
  if (typeof value !== "string") {
    return raw;
  }
  return { ...record, [key]: normalizeIndianPhone(value) };
}

/**
 * Returns the authenticated active user's profile row from live DB.
 */
export async function getCurrentUserProfile(
  client?: TypedSupabaseClient
): Promise<Tables<"profiles">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });

  const profile = await getProfileById(db, actor.userId);
  if (!profile) {
    throw new AppError("NOT_FOUND", "User profile not found.");
  }

  return profile;
}

/**
 * Normalises `+91` phone input, validates profile fields, and updates the caller's profile.
 */
export async function updateCurrentUserProfile(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<Tables<"profiles">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });

  const normalized = withNormalizedPhone(input, "phone");
  const parsed = updateProfileSchema.parse(normalized);

  return updateOwnProfile(db, actor.userId, {
    fullName: parsed.fullName,
    phoneE164: parsed.phone && parsed.phone.length > 0 ? parsed.phone : null,
  });
}

/**
 * Lists saved delivery addresses belonging to the authenticated caller.
 */
export async function listCurrentUserAddresses(
  client?: TypedSupabaseClient
): Promise<AddressRow[]> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });

  return listAddresses(db, actor.userId);
}

/**
 * Validates and creates a new delivery address owned by the authenticated caller.
 */
export async function createCurrentUserAddress(
  input: unknown,
  client?: TypedSupabaseClient
): Promise<Tables<"addresses">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });

  const normalized = withNormalizedPhone(input, "recipientPhone");
  const parsed = addressInputSchema.parse(normalized);

  return createAddress(db, actor.userId, {
    localityId: parsed.localityId,
    label: parsed.label,
    recipientName: parsed.recipientName,
    recipientPhone: parsed.recipientPhone,
    line1: parsed.line1,
    landmark: parsed.landmark,
    pincode: parsed.pincode,
    ...(parsed.line2 !== undefined ? { line2: parsed.line2 } : {}),
  });
}

/**
 * Validates partial address fields and updates an address owned by the caller.
 */
export async function updateCurrentUserAddress(
  addressId: string,
  input: unknown,
  client?: TypedSupabaseClient
): Promise<Tables<"addresses">> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });

  const validatedId = uuidSchema.parse(addressId);
  const normalized = withNormalizedPhone(input, "recipientPhone");
  const parsed = addressInputSchema.partial().parse(normalized);

  return updateAddress(db, actor.userId, validatedId, {
    ...(parsed.localityId !== undefined ? { localityId: parsed.localityId } : {}),
    ...(parsed.label !== undefined ? { label: parsed.label } : {}),
    ...(parsed.recipientName !== undefined ? { recipientName: parsed.recipientName } : {}),
    ...(parsed.recipientPhone !== undefined ? { recipientPhone: parsed.recipientPhone } : {}),
    ...(parsed.line1 !== undefined ? { line1: parsed.line1 } : {}),
    ...(parsed.line2 !== undefined ? { line2: parsed.line2 } : {}),
    ...(parsed.landmark !== undefined ? { landmark: parsed.landmark } : {}),
    ...(parsed.pincode !== undefined ? { pincode: parsed.pincode } : {}),
  });
}

/**
 * Deletes an address owned by the caller, returning its deleted UUID.
 */
export async function deleteCurrentUserAddress(
  addressId: string,
  client?: TypedSupabaseClient
): Promise<string> {
  const db = client ?? (await createServerSupabaseClient());
  const actor = await authorize({ client: db });
  const validatedId = uuidSchema.parse(addressId);

  return deleteAddress(db, actor.userId, validatedId);
}
